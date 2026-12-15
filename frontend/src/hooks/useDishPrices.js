import { api, asList } from '../api';
import { useAsync } from './useAsync';
import { availableOffers } from '../api/priced';
import { storeLabel } from '../utils/storeLabel';
import { isByWeight, lineTotal } from '../utils/weight';

/**
 * Набори для страв на головній: складники беруться з каталогу, ціни живі, з пропозицій мереж. Нічого не вигадано:
 * для кожного складника обираємо найдешевший товар, назва якого підходить (`match`), а кількість береться з рецепта.
 * kg — скільки кілограмів потрібно (для товару на вагу), інакше беремо одну упаковку.
 */
export const DISHES = [
  {
    id: 'borsch',
    title: 'Борщ',
    note: '4 порції',
    items: [
      { query: 'свинина', match: /^свинина.*кістц/i, kg: 0.5 },
      { query: 'буряк', match: /^буряк/i, kg: 0.5 },
      { query: 'капуста', match: /^капуста( білоголова)?$/i, kg: 0.5 },
      { query: 'морква', match: /^морква/i, kg: 0.3 },
      { query: 'картопля', match: /^картопля/i, kg: 0.6 },
      { query: 'сметана', match: /^сметана.* (2\d\d|3\d\d) ?г/i },
    ],
  },
  {
    id: 'varenyky',
    title: 'Вареники з картоплею',
    note: '4 порції',
    items: [
      { query: 'борошно', match: /^борошно 1 ?кг/i },
      { query: 'картопля', match: /^картопля/i, kg: 1.5 },
      { query: 'цибуля', match: /^цибуля/i, kg: 0.3 },
      { query: 'яйця', match: /^яйця.*10 ?шт/i },
      { query: 'олія', match: /^олія 0,85/i },
    ],
  },
  {
    id: 'syrnyky',
    title: 'Сирники',
    note: '12 штук',
    items: [
      { query: 'сир кисломолочний', match: /^сир кисломолочний/i },
      { query: 'яйця', match: /^яйця.*10 ?шт/i },
      { query: 'борошно', match: /^борошно 1 ?кг/i },
      { query: 'цукор', match: /^цукор 1 ?кг/i },
      { query: 'сметана', match: /^сметана.* (2\d\d|3\d\d) ?г/i },
    ],
  },
];

const MIN_LINES = 3;

/** Кандидати для складника: товари з каталогу, назва яких підходить (`match`), до 12 штук. */
async function candidatesFor(item, searches) {
  // один пошук на слово: «картопля» чи «яйця» зустрічаються в кількох стравах
  if (!searches.has(item.query)) searches.set(item.query, api.getProducts(0, 100, { query: item.query }));
  const found = asList(await searches.get(item.query));
  const wantsWeight = item.kg !== undefined;
  return found
    .filter((product) => item.match.test(product.name) && isByWeight(product) === wantsWeight)
    .slice(0, 12);
}

/** Найдешевший кандидат складника за вже завантаженими пропозиціями (offersByProduct: productId → пропозиції). */
function pickItem(item, candidates, offersByProduct, stores, chains) {
  let best = null;
  for (const product of candidates) {
    const offer = availableOffers(offersByProduct.get(String(product.id)) || [])[0];
    if (offer && (!best || Number(offer.price) < Number(best.offer.price))) best = { product, offer };
  }
  if (!best) return null;
  const wantsWeight = item.kg !== undefined;
  const store = stores.find((entry) => String(entry.id) === String(best.offer.storeId));
  const amount = wantsWeight ? item.kg : 1;
  return {
    product: best.product,
    shop: store ? storeLabel(store, chains) : '',
    amount,
    byWeight: wantsWeight,
    unitPrice: Number(best.offer.price),
    total: lineTotal(best.offer.price, amount),
    updatedAt: Date.parse(best.offer.updatedAt) || 0,
  };
}

/**
 * Живі набори: { dishes: [{ ...dish, lines, total, shops }], updatedAt, unavailable }. Порожній список означає, що цін немає;
 * unavailable: true — це не «немає цін», а збій каталогу чи сервісу цін.
 */
export function useDishPrices(stores, chains, enabled) {
  const storeKey = stores.map((store) => store.id).join(',');
  const chainKey = chains.map((chain) => chain.id).join(',');
  return useAsync(async () => {
    const searches = new Map();
    let searchFailures = 0;
    const candidates = await Promise.all(DISHES.map((dish) => Promise.all(
      dish.items.map((item) => candidatesFor(item, searches).catch(() => {
        searchFailures += 1;
        return [];
      })),
    )));
    // каталог недоступний, якщо не вдався жоден пошук; якщо вдалися не всі, показуємо ті набори, що вийшли
    const catalogDown = searchFailures === DISHES.reduce((sum, dish) => sum + dish.items.length, 0);
    // Ціни всіх кандидатів усіх страв — одним запитом: однакові складники («картопля», «яйця») питаються один раз.
    const allIds = [...new Set(candidates.flat(2).map((product) => String(product.id)))];
    let offers = [];
    let pricingDown = false;
    if (allIds.length) {
      try {
        offers = asList(await api.getPriceOffers(allIds, stores.map((store) => store.id)));
      } catch {
        // ціни недоступні: страв без цін не показуємо, а головна пояснює чому (unavailable)
        pricingDown = true;
      }
    }
    const offersByProduct = new Map();
    for (const offer of offers) {
      const key = String(offer.productId);
      if (!offersByProduct.has(key)) offersByProduct.set(key, []);
      offersByProduct.get(key).push(offer);
    }
    const resolved = DISHES.map((dish, dishIndex) => ({
      dish,
      lines: dish.items
        .map((item, itemIndex) => pickItem(item, candidates[dishIndex][itemIndex], offersByProduct, stores, chains))
        .filter(Boolean),
    }));
    const dishes = resolved
      .filter(({ lines }) => lines.length >= MIN_LINES)
      .map(({ dish, lines }) => ({
        ...dish,
        lines,
        total: lines.reduce((sum, line) => sum + line.total, 0),
        shops: new Set(lines.map((line) => line.shop).filter(Boolean)).size || 1,
      }));
    const updatedAt = Math.max(0, ...dishes.flatMap((dish) => dish.lines.map((line) => line.updatedAt)));
    // частковий збій каталогу видно лише тоді, коли через нього не вийшло жодного набору: інакше показуємо ті, що вийшли
    const unavailable = catalogDown || pricingDown || (searchFailures > 0 && dishes.length === 0);
    return { dishes, updatedAt: updatedAt || null, unavailable };
  }, `dishes:${storeKey}|${chainKey}`, enabled && stores.length > 0 && chains.length > 0);
}
