/**
 * Групування товарів каталогу за маркою: «Гречка 800 г» у трьох марках буде однією карткою з трьома варіантами.
 * У Catalog кожна пара (товар + марка) — окремий товар зі своїм id і цінами, тож групуємо на клієнті.
 */

const norm = (value) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Один і той самий товар у різних марках: та сама категорія, назва, розмір і одиниця. */
export const groupKey = (product) => [
  product.categoryId ?? '',
  norm(product.name),
  Number(product.quantity) || 0,
  product.unit ?? '',
].join('|');

const UK_COLLATOR = new Intl.Collator('uk');
const hasPrice = (product) => product.price !== null && product.price !== undefined;
const brandOrder = (left, right) => UK_COLLATOR.compare(String(left.brandName ?? ''), String(right.brandName ?? ''));

/** Від найдешевшої марки; марки без ціни (або без пропозицій поруч) — у кінці, далі за назвою марки. */
export function sortVariants(variants) {
  return [...variants].sort((left, right) => {
    if (hasPrice(left) !== hasPrice(right)) return hasPrice(left) ? -1 : 1;
    if (hasPrice(left) && left.price !== right.price) return left.price - right.price;
    return brandOrder(left, right);
  });
}

/**
 * Групи за groupKey. За замовчуванням групи йдуть за назвою; keepOrder зберігає порядок першої появи
 * (потрібно для нечіткого пошуку, де порядок означає влучність збігу).
 */
export function groupProducts(products, { keepOrder = false } = {}) {
  const groups = new Map();
  for (const product of products) {
    const key = groupKey(product);
    if (!groups.has(key)) groups.set(key, { key, name: product.name, categoryId: product.categoryId, variants: [] });
    groups.get(key).variants.push(product);
  }
  const list = [...groups.values()].map((group) => ({ ...group, variants: sortVariants(group.variants) }));
  if (!keepOrder) list.sort((left, right) => UK_COLLATOR.compare(left.name, right.name) || (left.key < right.key ? -1 : (left.key > right.key ? 1 : 0)));
  return list;
}

/** Група з одного товару (наприклад, для «Улюбленого», де марки не об'єднуємо). */
export const singleGroup = (product) => ({
  key: product.id, name: product.name, categoryId: product.categoryId, variants: [product],
});

/** Найнижча ціна групи (варіанти вже відсортовано), або null, якщо цін поруч немає. */
export const groupPrice = (group) => group.variants.find(hasPrice)?.price ?? null;
