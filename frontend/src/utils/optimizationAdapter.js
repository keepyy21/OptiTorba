import {
  bestCombination, bestSingleStore, savings, summarizeChainTable,
} from './pricing';
import { bestVisitOrder, routeLengthKm } from './geo';

const idKey = (value) => String(value).toLowerCase();

const storeSignature = (groups) => groups.map((group) => idKey(group.store.id)).sort().join(',');

const orderGroups = (groups, routeOrder, origin, storeById) => {
  const byStore = new Map(groups.map((group) => [idKey(group.store.id), group]));
  if (Array.isArray(routeOrder) && routeOrder.length > 0) {
    const ordered = [];
    routeOrder.forEach((storeId) => {
      const match = byStore.get(idKey(storeId));
      if (match && !ordered.includes(match)) ordered.push(match);
    });
    groups.forEach((group) => { if (!ordered.includes(group)) ordered.push(group); });
    return ordered;
  }
  if (origin) {
    const storesOrder = bestVisitOrder(origin, groups.map((group) => group.store));
    return storesOrder.map((store) => byStore.get(idKey(store.id)) || (storeById && byStore.get(idKey(store.id)))).filter(Boolean);
  }
  return groups;
};

/**
 * Перетворює відповідь OptimizationService у структуру аналізу кошика, з якою працюють компоненти UI.
 */
export function mapServerOptimizeResponse(response, items, stores = [], origin = null) {
  const productById = new Map(items.map(({ product }) => [idKey(product.id), product]));
  const storeById = new Map(stores.map((store) => [idKey(store.id), store]));

  const resolveProduct = (productId) => productById.get(idKey(productId)) || {
    id: String(productId),
    name: String(productId),
  };

  const resolveStore = (serverStore) => {
    const local = storeById.get(idKey(serverStore.id));
    // Локальні дані каталогу (назва, регістр id/chainId) мають пріоритет: сервер віддає id у нижньому регістрі, name може бути null.
    return local ? { ...serverStore, ...local } : { ...serverStore };
  };

  const mapResult = (serverResult) => {
    if (!serverResult || !Array.isArray(serverResult.groups) || serverResult.groups.length === 0) return null;

    const groups = serverResult.groups.map((group) => ({
      store: resolveStore(group.store),
      items: group.items.map((line) => ({
        product: resolveProduct(line.productId),
        count: line.count,
        price: line.price,
      })),
      total: group.total,
    }));

    const ordered = orderGroups(groups, serverResult.route?.order, origin, storeById);
    const missing = (serverResult.missing || []).map(resolveProduct);

    const combo = {
      groups,
      ordered,
      total: serverResult.total,
      covered: serverResult.covered ?? (items.length - missing.length),
      missing,
      exact: Boolean(serverResult.exact),
      solver: serverResult.solver,
      elapsedMs: serverResult.elapsedMs,
      route: serverResult.route ?? null,
      // вартість дороги (грн), null — коли сервер її не рахував (немає точки A чи даних про пальне)
      travelCost: serverResult.travelCost ?? null,
    };

    const single = serverResult.singleStore
      ? {
        store: resolveStore(serverResult.singleStore.store),
        total: serverResult.singleStore.total,
        travelCost: serverResult.singleStore.travelCost ?? null,
      }
      : null;

    const lengthKm = serverResult.route ? serverResult.route.lengthKm : null;

    return {
      combo,
      single,
      savings: serverResult.savings ?? null,
      ordered,
      lengthKm,
    };
  };

  const main = mapResult(response?.result);
  const seen = new Set();
  const variants = [];

  [...(response?.variants || [])]
    .sort((left, right) => left.maxShops - right.maxShops)
    .forEach((entry) => {
      const mapped = mapResult(entry.result);
      if (!mapped) return;
      const signature = storeSignature(mapped.combo.groups);
      if (seen.has(signature)) return;
      seen.add(signature);
      variants.push({
        limit: entry.maxShops,
        combo: mapped.combo,
        ordered: mapped.ordered,
        lengthKm: mapped.lengthKm,
        savings: mapped.savings,
      });
    });

  return {
    single: main?.single || null,
    combo: main?.combo || null,
    savings: main?.savings || null,
    variants,
    // сирі дані include: ["chainTable", "bestPrices"]; на поточний кошик їх переводять mapServerChainTable/mapServerBestPrices
    chainTable: response?.chainTable ?? null,
    bestPrices: response?.bestPrices ?? null,
  };
}

/** Усі магазини, що є у відповіді сервера: основний розподіл, «один магазин» і варіанти маршруту. */
export function serverResultStoreIds(data) {
  const ids = new Set();
  const addCombo = (combo) => combo?.groups.forEach((group) => ids.add(String(group.store.id)));
  addCombo(data?.combo);
  if (data?.single?.store) ids.add(String(data.single.store.id));
  (data?.variants || []).forEach((variant) => addCombo(variant.combo));
  return [...ids].sort();
}

/**
 * Таблиця «товар × мережа» з відповіді сервера (chainTable) у форматі utils/pricing.chainTable, перерахована на
 * поточний кошик: ціна товару в мережі від кількості не залежить, тож зміна кількості чи прибраний товар не потребують
 * нового запиту. null — якщо для якогось товару кошика сервер ще не рахував ціни (товар щойно додали).
 */
export function mapServerChainTable(serverTable, items, chains = []) {
  if (!serverTable) return null;
  const rowById = new Map((serverTable.rows || []).map((row) => [idKey(row.productId), row]));
  if (items.some(({ product }) => !rowById.has(idKey(product.id)))) return null;

  // Мережі беремо з локального довідника (там повна назва й id у тому ж регістрі, що й у магазинів) і в його порядку;
  // мережу, якої в довіднику немає, не показуємо — як і chainTable у браузері.
  const localById = new Map(chains.map((chain, position) => [idKey(chain.id), { chain, position }]));
  const usedChains = (serverTable.chains || [])
    .map((entry) => (entry?.chain?.id == null ? null : localById.get(idKey(entry.chain.id))))
    .filter(Boolean)
    .sort((left, right) => left.position - right.position)
    .map(({ chain }) => chain);

  const rows = items.map(({ product, count }) => {
    const serverPrices = new Map(
      Object.entries(rowById.get(idKey(product.id)).prices || {}).map(([chainId, price]) => [idKey(chainId), price]),
    );
    const prices = {};
    usedChains.forEach((chain) => {
      const price = serverPrices.get(idKey(chain.id));
      prices[chain.id] = price === null || price === undefined ? null : Number(price);
    });
    return { product, count, prices };
  });
  return summarizeChainTable(rows, usedChains, items.length);
}

/** Найнижча ціна кожного товару кошика з відповіді сервера (bestPrices): Map(productId → ціна). */
export function mapServerBestPrices(serverBestPrices, items) {
  const byId = new Map(Object.entries(serverBestPrices || {})
    .filter(([, price]) => price !== null && price !== undefined)
    .map(([productId, price]) => [idKey(productId), Number(price)]));
  const map = new Map();
  items.forEach(({ product }) => {
    const price = byId.get(idKey(product.id));
    if (price !== undefined && Number.isFinite(price)) map.set(String(product.id), price);
  });
  return map;
}

/**
 * Локальний fallback у браузері на випадок недоступності OptimizationService або гостьової сесії.
 * Перша ітерація обмежує пошук 1–3 магазинами; якщо передано більше — позначає результат як наближений.
 */
export function computeClientOptimization({
  items, stores, index, maxShops, origin, distanceOf, includeVariants = false,
}) {
  if (!items.length || !stores.length) {
    return { single: null, combo: null, savings: null, variants: [] };
  }

  const requested = Number(maxShops) || 2;
  const clampedLimit = Math.min(3, Math.max(1, requested));
  const wasClamped = requested > 3;
  const distFn = origin ? distanceOf : undefined;

  const enrich = (raw, { forceApprox = false } = {}) => {
    if (!raw || !Array.isArray(raw.groups) || raw.groups.length === 0) return null;
    const storeOrder = origin
      ? bestVisitOrder(origin, raw.groups.map((group) => group.store))
      : raw.groups.map((group) => group.store);
    const ordered = storeOrder
      .map((store) => raw.groups.find((group) => group.store.id === store.id))
      .filter(Boolean);
    return {
      combo: {
        ...raw,
        ordered,
        exact: forceApprox ? false : Boolean(raw.exact),
      },
      ordered,
      lengthKm: origin ? routeLengthKm(origin, storeOrder) : null,
    };
  };

  const single = bestSingleStore(items, stores, index);
  const rawMain = bestCombination(items, stores, index, { maxShops: clampedLimit, distanceOf: distFn });
  const main = enrich(rawMain, { forceApprox: wasClamped });
  const computedSavings = single && main && main.combo.missing.length === 0
    ? savings(single.total, main.combo.total)
    : null;

  const variants = [];
  if (includeVariants) {
    const seen = new Set();
    [1, 2, 3].forEach((limit) => {
      const raw = bestCombination(items, stores, index, { maxShops: limit, distanceOf: distFn });
      const entry = enrich(raw);
      if (!entry) return;
      const signature = storeSignature(entry.combo.groups);
      if (seen.has(signature)) return;
      seen.add(signature);
      variants.push({
        limit,
        combo: entry.combo,
        ordered: entry.ordered,
        lengthKm: entry.lengthKm,
      });
    });
  }

  return {
    single,
    combo: main?.combo || null,
    savings: computedSavings,
    variants,
  };
}
