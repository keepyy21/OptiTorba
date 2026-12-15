// Чиста аналітика цін кошика (без React і без мережі), легко тестується.
//
//  items   — [{ product, count }]
//  stores  — [{ id, chainId, ... }]
//  offers  — PriceOfferResponse[]  ({ storeId, productId, price, isAvailable })
//  chains  — [{ id, name }]
//
// Ціна в пропозиції — ціна позиції (упаковки) в магазині; сума позиції = price × count.
// Одиниці виміру між магазинами тут не нормалізуються (відкритий дефект F18).

import { exactSearch } from './exactSearch.js';

const offerKey = (storeId, productId) => `${storeId}|${productId}`;

/** Індекс лише доступних пропозицій: «магазин|товар» → пропозиція. */
export function indexOffers(offers) {
  const index = new Map();
  offers.forEach((offer) => {
    if (offer.isAvailable === false || offer.productId == null) return;
    // Ціна — число або числовий рядок; порожній рядок, булеві та від'ємні значення відкидаємо.
    if (typeof offer.price !== 'number' && typeof offer.price !== 'string') return;
    if (typeof offer.price === 'string' && offer.price.trim() === '') return;
    if (!Number.isFinite(Number(offer.price)) || Number(offer.price) < 0) return;
    const key = offerKey(offer.storeId, offer.productId);
    const existing = index.get(key);
    if (!existing || Number(offer.price) < Number(existing.price)) index.set(key, offer);
  });
  return index;
}

const priceOf = (index, storeId, productId) => {
  const offer = index.get(offerKey(storeId, productId));
  return offer ? Number(offer.price) : null;
};

/** Скільки позицій кошика є в магазині і на яку суму. */
export function storeSummary(items, store, index) {
  let total = 0;
  let covered = 0;
  items.forEach(({ product, count }) => {
    const price = priceOf(index, store.id, product.id);
    if (price !== null) {
      total += price * count;
      covered += 1;
    }
  });
  return { store, total, covered, complete: items.length > 0 && covered === items.length };
}

/** Найдешевший магазин, у якому є ВЕСЬ кошик; null, якщо такого немає. */
export function bestSingleStore(items, stores, index) {
  const complete = stores
    .map((store) => storeSummary(items, store, index))
    .filter((summary) => summary.complete)
    .sort((left, right) => left.total - right.total);
  return complete[0] || null;
}

/**
 * Таблиця «товар × мережа»: у кожній мережі для кожного товару береться найдешевший магазин цієї мережі.
 * @returns { chains: [{ chain, total, covered, complete }], rows: [{ product, count, prices: { [chainId]: number|null } }], cheapestChainId }
 */
export function chainTable(items, stores, chains, index) {
  const usedChains = chains.filter((chain) => stores.some((store) => store.chainId === chain.id));

  const rows = items.map(({ product, count }) => {
    const prices = {};
    usedChains.forEach((chain) => {
      const candidates = stores
        .filter((store) => store.chainId === chain.id)
        .map((store) => priceOf(index, store.id, product.id))
        .filter((price) => price !== null);
      prices[chain.id] = candidates.length ? Math.min(...candidates) : null;
    });
    return { product, count, prices };
  });

  return summarizeChainTable(rows, usedChains, items.length);
}

/**
 * Підсумки таблиці «товар × мережа» за готовими рядками ({ product, count, prices: { [chainId]: number|null } }).
 * Спільна для розрахунку в браузері й для таблиці з відповіді сервісу оптимізації.
 */
export function summarizeChainTable(rows, usedChains, itemsCount) {
  const totals = usedChains.map((chain) => {
    let total = 0;
    let covered = 0;
    rows.forEach((row) => {
      const price = row.prices[chain.id];
      if (price !== null) {
        total += price * row.count;
        covered += 1;
      }
    });
    return { chain, total, covered, complete: itemsCount > 0 && covered === itemsCount };
  });

  const cheapest = totals.filter((entry) => entry.complete).sort((left, right) => left.total - right.total)[0];
  // мережу, де немає жодного товару з кошика (наприклад АЗС), у порівнянні не показуємо: її «0 ₴» вводить в оману
  const shown = itemsCount > 0 ? totals.filter((entry) => entry.covered > 0) : totals;
  return { chains: shown, rows, cheapestChainId: cheapest ? cheapest.chain.id : null };
}

// Скільки мілісекунд відводимо на точний пошук (до 3 магазинів); не вклались — працює евристика нижче.
const EXACT_TIME_MS = 300;

// Бюджет перебору = кількість наборів магазинів × кількість товарів. Невеликі задачі перебираються повністю,
// для великих (сотні магазинів) перебір обмежується найперспективнішими кандидатами.
const SEARCH_BUDGET = 400000;

// Скільки перспективних магазинів використовуємо як «зерно» жадібного добудовування набору.
const SEED_COUNT = 150;
// Межа точного пошуку покриття по різних складах товарів (кількість наборів) і скільки найкращих наборів оцінювати за ціною.
const EXACT_COVER_BUDGET = 2500000;
const EXACT_COVER_KEEP = 2000;
// Від скількох найкращих результатів жадібного добудовування запускається локальний пошук обміном.
const REFINE_STARTS = 12;

/** Скільки наборів із 1..k магазинів існує серед n кандидатів. */
const subsetCount = (n, k) => {
  let total = 0;
  let choose = 1;
  for (let size = 1; size <= k; size += 1) {
    choose = (choose * (n - size + 1)) / size;
    total += choose;
  }
  return total;
};

function* combinations(list, size, start = 0, current = []) {
  if (current.length === size) {
    yield current;
    return;
  }
  for (let i = start; i < list.length; i += 1) {
    yield* combinations(list, size, i + 1, [...current, list[i]]);
  }
}

/**
 * Найкращий розподіл кошика не більш ніж між `maxShops` магазинами: кожен товар купується там, де дешевше.
 * Перевага: більше покритих позицій → менша сума → менше магазинів → менша сумарна відстань.
 * Витрати на дорогу тут НЕ враховані (їх додасть сервіс оптимізації).
 *
 * @param opts.maxShops   1–3 (за замовчуванням 2)
 * @param opts.distanceOf (store) => км від початкової точки; необов'язково
 *
 * Кандидати впорядковані за перспективністю: найдешевший магазин із повним кошиком (тому результат не гірший за
 * bestSingleStore), магазини жадібного покриття (щоб не губити покриття кошика), магазини, що найчастіше є серед
 * двох найдешевших для товарів, і решта за покриттям та відстанню. Перебирається стільки перших кандидатів,
 * скільки вкладається у SEARCH_BUDGET.
 */
export function bestCombination(items, stores, index, { maxShops = 2, distanceOf } = {}) {
  if (items.length === 0 || stores.length === 0) return null;

  const single = bestSingleStore(items, stores, index);
  const votes = new Map();
  items.forEach(({ product }) => {
    stores
      .map((store) => ({ store, price: priceOf(index, store.id, product.id) }))
      .filter((entry) => entry.price !== null)
      .sort((left, right) => left.price - right.price)
      .slice(0, 2)
      .forEach((entry) => votes.set(entry.store.id, {
        store: entry.store, count: (votes.get(entry.store.id)?.count || 0) + 1,
      }));
  });

  // Жадібне покриття: щоразу магазин, що додає найбільше ще не покритих позицій. Саме воно знаходить «широкі» магазини,
  // які нічим не виграють за ціною окремих товарів, але разом закривають увесь кошик.
  const covering = [];
  const uncovered = new Set(items.map(({ product }) => product.id));
  for (let round = 0; round < Math.max(maxShops, 1) * 2 && uncovered.size > 0; round += 1) {
    let pick = null;
    stores.forEach((store) => {
      if (covering.includes(store)) return;
      const gain = items.filter(({ product }) => uncovered.has(product.id) && priceOf(index, store.id, product.id) !== null).length;
      if (gain > 0 && (!pick || gain > pick.gain)) pick = { store, gain };
    });
    if (!pick) break;
    covering.push(pick.store);
    items.forEach(({ product }) => { if (priceOf(index, pick.store.id, product.id) !== null) uncovered.delete(product.id); });
  }

  const ordered = new Map();
  if (single) ordered.set(single.store.id, single.store);
  covering.forEach((store) => { if (!ordered.has(store.id)) ordered.set(store.id, store); });
  [...votes.values()]
    .sort((left, right) => right.count - left.count)
    .forEach((entry) => ordered.set(entry.store.id, entry.store));
  [...stores]
    .filter((store) => !ordered.has(store.id))
    .sort((left, right) => {
      const byCoverage = storeSummary(items, right, index).covered - storeSummary(items, left, index).covered;
      if (byCoverage !== 0) return byCoverage;
      return distanceOf ? distanceOf(left) - distanceOf(right) : 0;
    })
    .forEach((store) => ordered.set(store.id, store));

  let limit = ordered.size;
  while (limit > Math.min(ordered.size, Math.max(maxShops, 8)) && subsetCount(limit, maxShops) * items.length > SEARCH_BUDGET) {
    limit -= 1;
  }
  const candidates = [...ordered.values()].slice(0, limit);

  // Ціни всіх магазинів по товарах кошика рахуємо один раз: далі пошук працює з масивами, а не з рядковими ключами.
  const rows = new Map(stores.map((store) => [store.id, items.map(({ product }) => priceOf(index, store.id, product.id))]));

  const evaluate = (subset) => {
    const assignments = new Map(subset.map((store) => [store.id, { store, items: [], total: 0 }]));
    const missing = [];
    items.forEach(({ product, count }, position) => {
      let pick = null;
      subset.forEach((store) => {
        const price = rows.get(store.id)[position];
        if (price !== null && (pick === null || price < pick.price)) pick = { store, price };
      });
      if (!pick) {
        missing.push(product);
        return;
      }
      const group = assignments.get(pick.store.id);
      group.items.push({ product, count, price: pick.price });
      group.total += pick.price * count;
    });

    const groups = [...assignments.values()].filter((group) => group.items.length > 0);
    const total = groups.reduce((sum, group) => sum + group.total, 0);
    const covered = items.length - missing.length;
    const distance = distanceOf ? groups.reduce((sum, group) => sum + distanceOf(group.store), 0) : 0;
    return { groups, total, covered, missing, distance, subset };
  };

  const isBetter = (candidate, current) => !current
    || candidate.covered > current.covered
    || (candidate.covered === current.covered && candidate.total < current.total - 1e-9)
    || (candidate.covered === current.covered && Math.abs(candidate.total - current.total) < 1e-9
      && (candidate.groups.length < current.groups.length
        || (candidate.groups.length === current.groups.length && candidate.distance < current.distance)));

  // Точний пошук для до 3 магазинів: плоский перебір усіх наборів з масками покриття (див. exactSearch.js).
  // Дає найкращий можливий результат; якщо не вклався в час — нижче працює перебір вікна та евристика.
  if (maxShops >= 1 && maxShops <= 3) {
    // Ближчі магазини першими: з ідентичних за цінами лишається найближчий (так само, як у розв'язанні нічиїх).
    const searchStores = distanceOf ? [...stores].sort((left, right) => distanceOf(left) - distanceOf(right)) : stores;
    const flatRows = searchStores.map((store) => Float64Array.from(rows.get(store.id), (price) => (price === null ? Infinity : price)));
    const found = exactSearch({
      rows: flatRows,
      counts: items.map(({ count }) => count),
      distances: searchStores.map((store) => (distanceOf ? distanceOf(store) : 0)),
      k: maxShops,
      incumbent: single ? { covered: items.length, total: single.total } : null,
      deadline: performance.now() + EXACT_TIME_MS,
    });
    if (found.exact && found.subsets.length > 0) {
      let exactBest = null;
      found.subsets.forEach((indexes) => {
        const candidate = evaluate(indexes.map((position) => searchStores[position]));
        if (isBetter(candidate, exactBest)) exactBest = candidate;
      });
      if (!exactBest || exactBest.groups.length === 0) return null;
      const exactResult = { ...exactBest, exact: true };
      delete exactResult.subset;
      return exactResult;
    }
  }

  let best = null;
  for (let size = 1; size <= Math.min(maxShops, candidates.length); size += 1) {
    for (const subset of combinations(candidates, size)) {
      const candidate = evaluate(subset);
      if (isBetter(candidate, best)) best = candidate;
    }
  }

  // Якщо перебір обмежено бюджетом, уточнюємо результат пошуком по ВСІХ магазинах (див. нижче).
  if (stores.length > candidates.length) {
    const grown = [];
    // 0) Точне максимальне покриття: перебираємо набори магазинів з РІЗНИМ складом покритих товарів (однакові за
    //    складом магазини взаємозамінні для покриття), використовуючи бітові маски. Кількість різних складів
    //    зазвичай невелика. Точний, поки різних складів не більше ~245 (при k=3; межа EXACT_COVER_BUDGET): далі пул
    //    обрізається за покриттям і покриття теоретично можна втратити. Ціну уточнюють наступні кроки.
    {
      const words = Math.ceil(items.length / 32);
      const bySignature = new Map();
      stores.forEach((store) => {
        const row = rows.get(store.id);
        const signature = row.map((price) => (price === null ? 0 : 1)).join('');
        if (!signature.includes('1')) return;
        let cost = 0;
        const mask = new Uint32Array(words);
        row.forEach((price, position) => {
          if (price === null) return;
          mask[position >> 5] |= 1 << (position & 31);
          cost += price * items[position].count;
        });
        const known = bySignature.get(signature);
        if (!known || cost < known.cost) bySignature.set(signature, { store, mask, cost });
      });
      const popcount = (array) => {
        let total = 0;
        for (let w = 0; w < array.length; w += 1) {
          let v = array[w];
          v -= (v >>> 1) & 0x55555555;
          v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
          total += (((v + (v >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24;
        }
        return total;
      };
      const reps = [...bySignature.values()].sort((left, right) => popcount(right.mask) - popcount(left.mask));
      const depthLimit = Math.max(1, Math.min(maxShops, 3));
      let size = reps.length;
      while (size > depthLimit && subsetCount(size, depthLimit) > EXACT_COVER_BUDGET) size -= 1;
      const pool = reps.slice(0, size);
      const accumulators = Array.from({ length: depthLimit + 1 }, () => new Uint32Array(words));
      const chosen = new Array(depthLimit);
      let bestCoverage = -1;
      let bestSets = [];
      const walk = (start, depth) => {
        if (depth > 0) {
          const coverage = popcount(accumulators[depth]);
          if (coverage > bestCoverage) { bestCoverage = coverage; bestSets = []; }
          if (coverage === bestCoverage && bestSets.length < EXACT_COVER_KEEP) bestSets.push(chosen.slice(0, depth));
        }
        if (depth === depthLimit) return;
        for (let i = start; i < pool.length; i += 1) {
          for (let w = 0; w < words; w += 1) accumulators[depth + 1][w] = accumulators[depth][w] | pool[i].mask[w];
          chosen[depth] = i;
          walk(i + 1, depth + 1);
        }
      };
      walk(0, 0);
      bestSets.forEach((indexes) => {
        const candidate = evaluate(indexes.map((position) => pool[position].store));
        grown.push(candidate);
        if (isBetter(candidate, best)) best = candidate;
      });
    }

    // 1) Жадібне добудовування від «зерен» — магазинів з різним набором покритих товарів (однакові магазини однієї
    //    мережі дублювати не варто). Щоразу додаємо магазин, що покриває найбільше ще не покритих товарів
    //    (за рівних — дає найбільшу економію на вже покритих). Знаходить пари, які разом закривають кошик,
    //    хоча окремо поступаються десяткам «приманок».
    const seen = new Set();
    const seeds = [];
    [...ordered.values()].forEach((store) => {
      const signature = rows.get(store.id).map((price) => (price === null ? 0 : 1)).join('');
      if (seeds.length >= SEED_COUNT || seen.has(signature)) return;
      seen.add(signature);
      seeds.push(store);
    });
    seeds.forEach((seed) => {
      const set = [seed];
      const bestPrice = [...rows.get(seed.id)];
      while (set.length < maxShops) {
        let pick = null;
        stores.forEach((store) => {
          if (set.includes(store)) return;
          const row = rows.get(store.id);
          let gain = 0;
          let saving = 0;
          for (let position = 0; position < row.length; position += 1) {
            const price = row[position];
            if (price !== null) {
              if (bestPrice[position] === null) gain += 1;
              else if (price < bestPrice[position]) saving += (bestPrice[position] - price) * items[position].count;
            }
          }
          if (gain === 0 && saving <= 0) return;
          if (!pick || gain > pick.gain || (gain === pick.gain && saving > pick.saving)) pick = { store, gain, saving };
        });
        if (!pick) break;
        set.push(pick.store);
        rows.get(pick.store.id).forEach((price, position) => {
          if (price !== null && (bestPrice[position] === null || price < bestPrice[position])) bestPrice[position] = price;
        });
      }
      const candidate = evaluate(set);
      grown.push(candidate);
      if (isBetter(candidate, best)) best = candidate;
    });

    // 2) Локальний пошук обміном: по черзі замінюємо (або додаємо) один магазин набору, поки це покращує результат.
    //    Стартуємо з найкращого набору та з жадібного покриття.
    const refineFrom = [...grown].sort((left, right) => (isBetter(left, right) ? -1 : (isBetter(right, left) ? 1 : 0)))
      .slice(0, stores.length > 400 ? 3 : REFINE_STARTS).map((candidate) => candidate.subset);
    [best?.subset, covering.slice(0, maxShops), ...refineFrom].filter((start) => start && start.length > 0).forEach((start) => {
      let currentSet = start;
      let current = evaluate(currentSet);
      for (let round = 0, improved = true; improved && round < 5; round += 1) {
        improved = false;
        const trials = [];
        currentSet.forEach((_, position) => stores.forEach((store) => {
          if (!currentSet.includes(store)) trials.push(currentSet.map((entry, i) => (i === position ? store : entry)));
        }));
        if (currentSet.length < maxShops) stores.forEach((store) => { if (!currentSet.includes(store)) trials.push([...currentSet, store]); });
        trials.forEach((trial) => {
          const candidate = evaluate(trial);
          if (isBetter(candidate, current)) { current = candidate; currentSet = trial; improved = true; }
        });
      }
      if (isBetter(current, best)) best = current;
    });
  }

  // Жоден товар кошика не має цін у жодному магазині: розподілу немає.
  if (!best || best.groups.length === 0) return null;
  const result = { ...best, exact: stores.length <= candidates.length };
  delete result.subset;
  return result;
}

/** Економія розподілу порівняно з найдешевшим одним магазином. */
export function savings(baseTotal, splitTotal) {
  if (!Number.isFinite(baseTotal) || !Number.isFinite(splitTotal) || !(baseTotal > 0)) return null;
  const amount = baseTotal - splitTotal;
  return { amount, percent: (amount / baseTotal) * 100 };
}
