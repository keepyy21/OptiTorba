import { asList } from './http';
import { getBrands, getProducts, lookupProducts } from './catalog';
import { fuzzyFilter, searchProducts } from '../utils/fuzzySearch';
import { sortByPopularity } from '../utils/popularity';
import { groupProducts, sortVariants } from '../utils/productGroups';
import { getPriceOffers } from './pricing';

const UK_COLLATOR = new Intl.Collator('uk');
const byNameUk = (left, right) => UK_COLLATOR.compare(left.name, right.name);

// Ціна — скінченне невід'ємне число або числовий рядок (та сама перевірка, що в utils/pricing.js).
const isUsablePrice = ({ price }) => (typeof price === 'number' || (typeof price === 'string' && price.trim() !== ''))
  && Number.isFinite(Number(price)) && Number(price) >= 0;

/** Лише доступні пропозиції з коректною ціною, від найдешевшої. */
export const availableOffers = (offers) =>
  offers
    .filter((offer) => offer.isAvailable !== false && isUsablePrice(offer))
    .sort((left, right) => Number(left.price) - Number(right.price));

/** Додає до товарів пропозиції (priceOffers) та найнижчу ціну (price). Збій цін не валить каталог. */
async function attachOffers(productList, stores) {
  let offers = [];
  let pricingError = null;
  if (productList.length && stores.length) {
    try {
      offers = asList(await getPriceOffers(
        productList.map((product) => product.id),
        stores.map((store) => store.id),
      ));
    } catch (error) {
      pricingError = error.message;
    }
  }

  // одним проходом групуємо пропозиції за товаром: на тисячах магазинів filter на кожен товар був би квадратичним
  const offersByProduct = new Map();
  for (const offer of offers) {
    const key = String(offer.productId);
    if (!offersByProduct.has(key)) offersByProduct.set(key, []);
    offersByProduct.get(key).push(offer);
  }

  const content = productList.map((product) => {
    const priceOffers = availableOffers(offersByProduct.get(String(product.id)) || []);
    return {
      ...product,
      priceOffers,
      price: priceOffers.length ? Number(priceOffers[0].price) : null,
    };
  });
  return { content, pricingError };
}

// Усі активні товари для нечіткого пошуку: вантажимо один раз і тримаємо в пам'яті кілька хвилин.
const INDEX_TTL_MS = 5 * 60 * 1000;
const INDEX_PAGE_SIZE = 100;
const INDEX_MAX_PAGES = 60; // стеля 6000 товарів: далі нечіткий пошук їх не бачить (точний працює з усім каталогом)
const INDEX_CONCURRENCY = 5; // скільки сторінок каталогу вантажимо одночасно: без залпу з десятків запитів
let productIndex = null;

/** Виконує task(0..count-1) не більш ніж по `limit` одночасно; результати в порядку індексів. Перша помилка зупиняє решту. */
async function mapLimited(count, limit, task) {
  const results = new Array(count);
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < count) {
      const index = next;
      next += 1;
      try {
        results[index] = await task(index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, count) }, worker));
  return results;
}

function loadProductIndex() {
  if (productIndex && Date.now() - productIndex.at < INDEX_TTL_MS) return productIndex.promise;
  const promise = (async () => {
    const first = await getProducts(0, INDEX_PAGE_SIZE);
    const totalPages = first.totalPages || 1;
    const pages = Math.min(totalPages, INDEX_MAX_PAGES);
    const rest = await mapLimited(pages - 1, INDEX_CONCURRENCY, (index) => getProducts(index + 1, INDEX_PAGE_SIZE));
    // complete: каталог поміщається в індекс повністю, тож можна групувати й пагінувати на клієнті
    // Catalog сортує за name, id, тож сторінки стабільні; дедуплікація за id лише захищає від дубля, якщо каталог
    // змінився між запитами сторінок
    const unique = new Map();
    for (const product of [first, ...rest].flatMap((part) => asList(part))) unique.set(product.id, product);
    const products = [...unique.values()];
    const complete = totalPages <= INDEX_MAX_PAGES;
    return {
      products,
      complete,
      allGroups: null,
      popularGroups: null,
      brands: null,
    };
  })();
  const entry = { at: Date.now(), promise };
  productIndex = entry;
  // збій не кешуємо; скидаємо лише власний запис, а не новіший
  promise.catch(() => { if (productIndex === entry) productIndex = null; });
  return promise;
}

/** Сторінка схожих товарів; порядок — за влучністю збігу; fuzzy: true каже сторінці, що це не точний збіг. */
async function fuzzyPage(page, size, { query, categoryId = '', brandId = '' }) {
  const { products: all } = await loadProductIndex();
  const scoped = all
    .filter((product) => !categoryId || product.categoryId === categoryId)
    .filter((product) => !brandId || product.brandId === brandId);
  const found = fuzzyFilter(scoped, query);
  return {
    content: found.slice(page * size, (page + 1) * size),
    page,
    size,
    totalElements: found.length,
    totalPages: Math.ceil(found.length / size),
    fuzzy: true,
  };
}

/**
 * Сторінка каталогу з цінами: товари + пропозиції в переданих магазинах.
 * @param stores  магазини, у яких шукаємо ціни (їх визначає місто або геолокація)
 */
export async function getPricedProducts(page, size, stores, filters = {}) {
  let catalogData = await getProducts(page, size, filters);
  // Точного збігу немає: шукаємо схожі назви («молокв» → «Молоко»).
  if (filters.query?.trim() && !(catalogData.totalElements > 0)) {
    try {
      catalogData = await fuzzyPage(page, size, filters);
    } catch {
      // індекс не завантажився: лишаємо чесну відповідь «нічого не знайдено», а не помилку каталогу
    }
  }
  return { ...catalogData, ...(await attachOffers(asList(catalogData), stores)) };
}

/**
 * Сторінка каталогу, де марки одного товару зведено в одну групу (картку).
 * Групуємо по повному індексу (кеш на кілька хвилин) і пагінуємо вже групи, щоб марки не розривалися межею
 * сторінки; ціни вантажимо лише для видимих груп. Якщо індекс недоступний чи каталог більший за його стелю,
 * працює звичайна серверна сторінка, згрупована в межах цієї сторінки.
 * @returns {{content: Array<{key, name, categoryId, variants: Array}>, totalElements, totalPages, fuzzy, pricingError}}
 */
export async function getPricedGroups(page, size, stores, filters = {}) {
  const { query = '', categoryId = '', brandId = '', popular = false } = filters;
  let index = null;
  try {
    index = await loadProductIndex();
  } catch {
    // індекс не завантажився: нижче піде серверна сторінка
  }
  if (!index?.complete) {
    const flat = await getPricedProducts(page, size, stores, { query, categoryId, brandId, sort: filters.sort || 'name,asc' });
    return { ...flat, content: groupProducts(asList(flat), { keepOrder: Boolean(flat.fuzzy) }) };
  }

  const trimmedQuery = query.trim();
  let groups;
  let fuzzy = false;
  if (!categoryId && !brandId && !trimmedQuery) {
    // Повний перелік груп і «популярний» порядок кешуються на індексі, щоб не перераховувати при кожному поверненні в каталог
    if (!index.allGroups) index.allGroups = groupProducts(index.products, { keepOrder: false });
    if (popular) {
      if (!index.popularGroups) index.popularGroups = sortByPopularity(index.allGroups);
      groups = index.popularGroups;
    } else {
      groups = index.allGroups;
    }
  } else {
    let list = index.products;
    if (categoryId) list = list.filter((product) => product.categoryId === categoryId);
    if (brandId) list = list.filter((product) => product.brandId === brandId);
    const found = searchProducts(list, query);
    fuzzy = found.fuzzy;
    groups = groupProducts(found.items, { keepOrder: found.fuzzy });
    // «Популярні» впорядковують лише огляд каталогу; у пошуку порядок задає влучність збігу
    if (popular && !trimmedQuery) groups = sortByPopularity(groups);
  }

  const pageGroups = groups.slice(page * size, (page + 1) * size);
  const { content, pricingError } = await attachOffers(pageGroups.flatMap((group) => group.variants), stores);
  const priced = new Map(content.map((product) => [product.id, product]));
  return {
    content: pageGroups.map((group) => ({
      ...group,
      variants: sortVariants(group.variants.map((variant) => priced.get(variant.id))),
    })),
    pricingError,
    page,
    size,
    totalElements: groups.length,
    totalPages: Math.ceil(groups.length / size),
    fuzzy,
  };
}

/**
 * Марки для фільтра: лише ті, що є в каталозі (з закешованого індексу), за назвою. Якщо індекс недоступний чи неповний,
 * беремо перелік марок Catalog.
 * @returns {Promise<Array<{id: string, name: string}>>}
 */
export async function getProductBrands() {
  try {
    const index = await loadProductIndex();
    if (index.complete) {
      if (!index.brands) {
        const brands = new Map();
        for (const product of index.products) {
          if (product.brandId && product.brandName) brands.set(product.brandId, { id: product.brandId, name: product.brandName });
        }
        index.brands = [...brands.values()].sort(byNameUk);
      }
      return index.brands;
    }
  } catch {
    // індекс недоступний: нижче беремо перелік марок Catalog
  }
  return asList(await getBrands(0, 100)).sort(byNameUk);
}

/** Вибрані товари (наприклад, «Улюблене») з цінами, без пагінації. */
export async function getPricedByIds(ids, stores) {
  const { products = [] } = ids.length ? await lookupProducts(ids) : {};
  const sorted = [...products].sort(byNameUk);
  const { content, pricingError } = await attachOffers(sorted, stores);
  return {
    content, pricingError, page: 0, size: content.length, totalElements: content.length, totalPages: 1,
  };
}
