import { ApiError } from '../http';
import { brands, categories, chains, offerFor, products, stores } from './fixtures';
import {
  bestCombination, bestSingleStore, chainTable, indexOffers, savings,
} from '../../utils/pricing';
import { bestVisitOrder, routeLengthKm } from '../../utils/geo';

// Імітація мережевої затримки, щоб стани завантаження були помітні.
const delay = (ms = 220, signal = null) => new Promise((resolve, reject) => {
  if (signal?.aborted) {
    reject(new DOMException('Aborted', 'AbortError'));
    return;
  }
  let timer;
  const onAbort = () => {
    clearTimeout(timer);
    reject(new DOMException('Aborted', 'AbortError'));
  };
  timer = setTimeout(() => {
    signal?.removeEventListener('abort', onAbort);
    resolve();
  }, ms);
  signal?.addEventListener('abort', onAbort, { once: true });
});

const clone = (value) => JSON.parse(JSON.stringify(value));
const publicChain = ({ id, name, code, isActive, createdAt, updatedAt }) => ({
  id, name, code, isActive, createdAt, updatedAt,
});

const invalid = (message, fields = []) => new ApiError(message, { status: 400, fields });

const pageOf = (items, page, size) => {
  if (!Number.isInteger(page) || page < 0) throw invalid('Request validation failed', ['page']);
  if (!Number.isInteger(size) || size < 1) throw invalid('Request validation failed', ['size']);
  if (size > 100) throw invalid('Page size must not exceed 100', ['size']);
  const start = page * size;
  return {
    content: items.slice(start, start + size),
    page,
    size,
    totalElements: items.length,
    totalPages: Math.ceil(items.length / size),
  };
};

const byName = (left, right) => left.name.localeCompare(right.name, 'uk');
const sameText = (left, right) => left.trim().toLowerCase() === right.trim().toLowerCase();

// ---------- Catalog ----------
export async function getProducts(page, size, { query = '', categoryId = '', brandId = '', sort = '' } = {}) {
  await delay();
  const needle = query.trim().toLowerCase();
  const direction = sort === 'name,desc' ? -1 : 1;
  const found = products
    .filter((product) => product.active)
    .filter((product) => !needle || product.name.toLowerCase().includes(needle))
    .filter((product) => !categoryId || product.categoryId === categoryId)
    .filter((product) => !brandId || product.brandId === brandId)
    .sort((left, right) => direction * byName(left, right) || left.brandName.localeCompare(right.brandName, 'uk'));
  return clone(pageOf(found, page, size));
}

export async function getProduct(id) {
  await delay(120);
  const product = products.find((entry) => entry.id === id);
  if (!product) throw new ApiError('Product not found', { status: 404 });
  return clone(product);
}

export async function getCategories(page, size) {
  await delay(120);
  return clone(pageOf([...categories].sort(byName), page, size));
}

export async function getBrands(page, size) {
  await delay(120);
  return clone(pageOf([...brands].sort(byName), page, size));
}

export async function lookupProducts(ids) {
  await delay(150);
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100) throw invalid('Request validation failed', ['ids']);
  const unique = [...new Set(ids)];
  const byId = new Map(products.map((product) => [product.id, product]));
  return clone({
    products: unique.map((id) => byId.get(id)).filter(Boolean), // порядок як у запиті
    missingIds: unique.filter((id) => !byId.has(id)),
  });
}

// ---------- Logistics ----------
export async function getAvailableCities() {
  await delay(120);
  return [...new Set(stores.filter((store) => store.isActive).map((store) => store.city))]
    .sort((left, right) => left.localeCompare(right, 'uk'));
}

export async function getStoresByCity(city) {
  await delay(150);
  if (!city || !city.trim()) throw invalid('One or more validation errors occurred.', ['city']);
  return clone(
    stores
      .filter((store) => store.isActive && sameText(store.city, city))
      .sort((left, right) => left.address.localeCompare(right.address, 'uk')),
  );
}

export async function getChains(onlyActive = true) {
  await delay(120);
  return clone(chains.filter((chain) => !onlyActive || chain.isActive).map(publicChain));
}

const toRadians = (degrees) => (degrees * Math.PI) / 180;

// Та сама формула, що в LogisticsService (StoreQueries.CalculateDistanceInKm).
const distanceInKm = (lat1, lon1, lat2, lon2) => {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 100) / 100;
};

export async function getNearbyStores(latitude, longitude, radiusInKm = 5) {
  await delay(180);
  if (!(latitude >= -90 && latitude <= 90)) throw invalid('Широта повинна бути числом від -90 до 90', ['latitude']);
  if (!(longitude >= -180 && longitude <= 180)) throw invalid('Довгота повинна бути числом від -180 до 180', ['longitude']);
  if (!(radiusInKm > 0)) throw invalid('Радіус пошуку повинен бути більшим за нуль', ['radiusInKm']);
  if (radiusInKm > 200) throw invalid('Радіус пошуку не може перевищувати 200 км', ['radiusInKm']);
  return clone(
    stores
      .filter((store) => store.isActive)
      .map((store) => ({ store, distanceInKm: distanceInKm(latitude, longitude, store.latitude, store.longitude) }))
      .filter((entry) => entry.distanceInKm <= radiusInKm)
      .sort((left, right) => left.distanceInKm - right.distanceInKm),
  );
}

// ---------- Геокодування (замість Nominatim у демо-режимі) ----------
const KNOWN_STREETS = [
  ['володимира великого', 49.817, 24.015],
  ['княгині ольги', 49.8123, 24.0172],
  ['шевченка', 49.843, 24.03],
  ['городоцька', 49.835, 23.98],
  ['стрийська', 49.803, 24.02],
  ['зелена', 49.8225, 24.056],
  ['наукова', 49.8205, 24.021],
];

export async function geocode(address) {
  await delay(300);
  const text = address.trim().toLowerCase();
  if (text.length < 3 || /^[^a-zа-яіїєґ0-9]+$/i.test(text)) return null;
  if (text.includes('qwerty')) return null; // умовна «адреса, якої не існує»
  const known = KNOWN_STREETS.find(([street]) => text.includes(street));
  if (known) return { latitude: known[1], longitude: known[2], label: `${address.trim()}, Львів` };
  // Невідома вулиця: детерміновано поруч із центром, щоб демо не залежало від зовнішнього сервісу.
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return {
    latitude: 49.8397 + ((h % 200) - 100) / 10000,
    longitude: 24.0297 + (((h >> 8) % 200) - 100) / 10000,
    label: `${address.trim()}, Львів`,
  };
}

// ---------- Pricing ----------
export async function getPriceOffers(productIds, storeIds) {
  await delay(260);
  if (!Array.isArray(productIds) || productIds.length === 0) throw invalid('Необхідно вказати хоча б один ProductId', ['ProductIds']);
  if (!Array.isArray(storeIds) || storeIds.length === 0) throw invalid('Необхідно вказати хоча б один StoreId', ['StoreIds']);
  const offers = [];
  stores.filter((store) => storeIds.includes(store.id)).forEach((store) => {
    products.filter((product) => productIds.includes(product.id)).forEach((product) => {
      const offer = offerFor(product, store);
      if (offer) offers.push(offer);
    });
  });
  return clone(offers);
}

// ---------- Optimization ----------
export async function optimizeBasket(body, { signal } = {}) {
  const started = performance.now();
  await delay(200, signal);

  const rawItems = Array.isArray(body?.items) ? body.items : [];
  if (rawItems.length === 0) throw invalid('Необхідно додати хоча б один товар у кошик', ['items']);

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (rawItems.some((entry) => !UUID.test(String(entry?.productId)))) {
    throw invalid('Некоректний ідентифікатор товару', ['items']);
  }
  // штуки або кілограми (0,35 = 350 г): число більше 0 і до 10000 з точністю до 0,001
  if (rawItems.some((entry) => typeof entry?.count !== 'number' || !Number.isFinite(entry.count) || entry.count <= 0
    || entry.count > 10000 || Math.abs(entry.count * 1000 - Math.round(entry.count * 1000)) > 1e-6)) {
    throw invalid('Кількість товару має бути числом від 0,001 до 10000', ['items']);
  }

  const origin = body?.origin ?? null;
  const radiusKm = body?.radiusKm ?? 5;
  const city = typeof body?.city === 'string' ? body.city.trim() : '';
  if (origin && (!Number.isFinite(origin.latitude) || Math.abs(origin.latitude) > 90
    || !Number.isFinite(origin.longitude) || Math.abs(origin.longitude) > 180)) {
    throw invalid('Некоректні координати точки.', ['origin']);
  }
  if (!(typeof radiusKm === 'number' && radiusKm > 0 && radiusKm <= 200)) throw invalid('Радіус має бути в межах 0–200 км.', ['radiusKm']);
  if (city.length > 100) throw invalid('Назва міста задовга.', ['city']);
  if (body?.maxShops !== undefined && !(Number.isInteger(body.maxShops) && body.maxShops >= 1 && body.maxShops <= 10)) {
    throw invalid('maxShops має бути від 1 до 10.', ['maxShops']);
  }
  if (!origin && !city) throw invalid('Вкажіть точку на карті або місто.', ['city']);

  // Вартість дороги (як у OptimizationService): потрібні точка A і обидва поля пального; піші метри — за бажанням.
  const roadField = (name, valid, message) => {
    const value = body?.[name];
    if (value === undefined || value === null) return null;
    if (typeof value !== 'number' || !Number.isFinite(value) || !valid(value)) throw invalid(message, [name]);
    return value;
  };
  const consumption = roadField('carFuelConsumption', (v) => v >= 0 && v <= 100, 'carFuelConsumption: від 0 до 100 л/100 км.');
  const fuelPrice = roadField('fuelPrice', (v) => v > 0 && v <= 1000, 'fuelPrice: більше 0 і не більше 1000.');
  const footMeters = roadField('maxDistanceOnFoot', (v) => v >= 0 && v <= 100000, 'maxDistanceOnFoot: від 0 до 100000 метрів.');
  const road = origin && consumption !== null && fuelPrice !== null
    ? { consumption, fuelPrice, footMeters: footMeters ?? 0 }
    : null;
  // Демо не перепідбирає магазини під дорогу (клієнтський bestCombination про неї не знає): дорога лише додається
  // до знайденого розподілу. Справжній вибір з урахуванням дороги робить OptimizationService.
  const travelCostFor = (lengthKm) => {
    if (!road || lengthKm === null) return null;
    if (lengthKm * 1000 <= road.footMeters) return 0;
    return Math.round(lengthKm * (road.consumption / 100) * road.fuelPrice * 10000) / 10000;
  };

  let activeStores = [];
  const distanceByStoreId = new Map();
  if (origin) {
    activeStores = stores
      .filter((store) => store.isActive)
      .map((store) => ({
        store,
        km: distanceInKm(origin.latitude, origin.longitude, store.latitude, store.longitude),
      }))
      .filter((entry) => entry.km <= radiusKm)
      .sort((left, right) => left.km - right.km)
      .map(({ store, km }) => {
        distanceByStoreId.set(store.id, km);
        return store;
      });
  } else {
    activeStores = stores
      .filter((store) => store.isActive && sameText(store.city, city))
      .sort((left, right) => left.address.localeCompare(right.address, 'uk'));
  }

  const productById = new Map(products.map((product) => [product.id.toLowerCase(), product]));
  const merged = new Map();
  rawItems.forEach((entry) => {
    const pid = String(entry.productId).toLowerCase();
    const count = Number(entry.count) || 0;
    if (count <= 0) return;
    merged.set(pid, (merged.get(pid) || 0) + count);
  });
  const basketItems = [...merged.entries()].map(([pid, count]) => ({
    product: productById.get(pid) || { id: pid, name: pid },
    count,
  }));

  const include = Array.isArray(body?.include) ? body.include : [];
  const activeChains = chains.filter((chain) => chain.isActive);

  if (activeStores.length === 0) {
    return clone({
      result: null,
      variants: [],
      chainTable: include.includes('chainTable')
        ? {
          chains: [],
          rows: basketItems.map(({ product, count }) => ({ productId: product.id, count, prices: {} })),
          cheapestChainId: null,
        }
        : null,
      bestPrices: include.includes('bestPrices') ? {} : null,
    });
  }

  const offers = [];
  activeStores.forEach((store) => {
    basketItems.forEach(({ product }) => {
      if (!productById.has(product.id.toLowerCase())) return;
      const offer = offerFor(product, store);
      if (offer) offers.push(offer);
    });
  });

  const index = indexOffers(offers);
  const distanceOf = origin ? (store) => distanceByStoreId.get(store.id) ?? 0 : undefined;
  const single = bestSingleStore(basketItems, activeStores, index);

  const toStoreOut = (store) => ({
    id: store.id,
    chainId: store.chainId,
    name: store.name ?? null,
    address: store.address,
    city: store.city,
    latitude: store.latitude,
    longitude: store.longitude,
    distanceKm: distanceByStoreId.get(store.id) ?? null,
  });

  const toResultOut = (limit) => {
    const combo = bestCombination(basketItems, activeStores, index, { maxShops: limit, distanceOf });
    if (!combo || combo.groups.length === 0) return null;

    let route = null;
    if (origin) {
      const ordered = bestVisitOrder(origin, combo.groups.map((group) => group.store));
      route = {
        order: ordered.map((store) => store.id),
        lengthKm: routeLengthKm(origin, ordered),
      };
    }

    const comboTravel = travelCostFor(route ? route.lengthKm : null);
    const singleTravel = single && origin ? travelCostFor(routeLengthKm(origin, [single.store])) : null;
    const singleOut = single
      ? { store: toStoreOut(single.store), total: single.total, travelCost: singleTravel }
      : null;
    const resultSavings = single && combo.missing.length === 0 && single.total > 0
      ? savings(single.total + (singleTravel ?? 0), combo.total + (comboTravel ?? 0))
      : null;

    return {
      groups: combo.groups.map((group) => ({
        store: toStoreOut(group.store),
        items: group.items.map((line) => ({
          productId: line.product.id,
          count: line.count,
          price: line.price,
        })),
        total: group.total,
      })),
      total: combo.total,
      covered: combo.covered,
      missing: combo.missing.map((product) => product.id),
      route,
      travelCost: comboTravel,
      savings: resultSavings,
      singleStore: singleOut,
      exact: Boolean(combo.exact),
      solver: 'enumeration',
      elapsedMs: Math.max(1, Math.round(performance.now() - started)),
    };
  };

  const maxShops = Math.min(10, Math.max(1, Number(body?.maxShops) || 2));
  const limits = body?.variants ? [...new Set([maxShops, 1, 2, 3])].sort((a, b) => a - b) : [maxShops];
  const outputs = new Map();
  limits.forEach((limit) => {
    const out = toResultOut(limit);
    if (out) outputs.set(limit, out);
  });

  const mainResult = outputs.get(maxShops) ?? null;
  const variantsOut = body?.variants && mainResult
    ? [...outputs.entries()].sort((a, b) => a[0] - b[0]).map(([k, out]) => ({ maxShops: k, result: out }))
    : [];

  let chainTableOut = null;
  if (include.includes('chainTable')) {
    const table = chainTable(basketItems, activeStores, activeChains, index);
    chainTableOut = {
      chains: table.chains.map((entry) => ({
        chain: { id: entry.chain.id, name: entry.chain.name },
        total: entry.total,
        covered: entry.covered,
        complete: entry.complete,
      })),
      rows: table.rows.map((row) => ({
        productId: row.product.id,
        count: row.count,
        prices: row.prices,
      })),
      cheapestChainId: table.cheapestChainId,
    };
  }

  let bestPricesOut = null;
  if (include.includes('bestPrices')) {
    bestPricesOut = {};
    basketItems.forEach(({ product }) => {
      const prices = activeStores
        .map((store) => index.get(`${store.id}|${product.id}`)?.price)
        .filter((value) => value !== undefined)
        .map(Number);
      if (prices.length > 0) bestPricesOut[product.id] = Math.min(...prices);
    });
  }

  return clone({
    result: mainResult,
    variants: variantsOut,
    chainTable: chainTableOut,
    bestPrices: bestPricesOut,
  });
}
