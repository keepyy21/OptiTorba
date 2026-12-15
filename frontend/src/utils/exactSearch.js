// Точний пошук найкращого набору з k магазинів (k ≤ 3) для кошика. Чиста функція над простими даними
// (масиви чисел), без Map і функцій, тож її можна віддати у Web Worker без змін.
//
// Ціль — та сама, що в bestCombination: спершу більше покритих товарів, потім менша сума.
// Метод: плоский перебір усіх наборів із бітовими масками покриття. Набір, що покриває менше товарів, ніж найкращий
// знайдений, відкидається однією операцією над масками (без підсумовування цін), а підсумовування цін для набору
// переривається, щойно часткова сума перевищує найкращу.

const popcount32 = (value) => {
  let v = value - ((value >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24;
};

const EPSILON = 1e-9;
const KEEP_TIES = 64;

/**
 * @param {object}   problem
 * @param {Float64Array[]} problem.rows     rows[s][t] — ціна товару t у магазині s, Infinity якщо немає
 * @param {number[]} problem.counts         кількість кожного товару
 * @param {number}   problem.k              скільки магазинів (1–3)
 * @param {{covered:number,total:number}|null} problem.incumbent  відомий результат (початкова межа)
 * @param {number}   problem.deadline       момент (performance.now()), після якого пошук зупиняється
 * @returns {{ exact: boolean, covered: number, total: number, subsets: number[][] }}
 *   subsets — індекси магазинів найкращих (і рівних за покриттям та сумою) наборів; exact=false, якщо вийшов час.
 */
export function exactSearch({
  rows: allRows, counts, k, incumbent, deadline, distances = [],
}) {
  const itemCount = counts.length;
  const distanceOf = (s) => (Number.isFinite(distances[s]) ? distances[s] : 0);

  // Точна редукція: магазин, у якому на кожен товар не дешевше, ніж в іншому (і покриває не більше) ТА який не
  // ближчий за той інший, ніколи не потрібен — його завжди можна замінити без втрат (ані за ціною, ані за відстанню).
  // Ідентичні магазини лишаються по одному — найближчий. Для великих списків пропускаємо: O(S²·n).
  let alive = allRows.map((_, s) => s);
  if (allRows.length <= 700) {
    const kept = [];
    for (let a = 0; a < allRows.length; a += 1) {
      const rowA = allRows[a];
      const isDominated = kept.some((b) => {
        if (distanceOf(b) > distanceOf(a)) return false;
        const rowB = allRows[b];
        for (let t = 0; t < itemCount; t += 1) if (rowB[t] > rowA[t]) return false;
        return true;
      });
      if (!isDominated) {
        const survivors = kept.filter((b) => {
          if (distanceOf(a) > distanceOf(b)) return true;
          const rowB = allRows[b];
          for (let t = 0; t < itemCount; t += 1) if (rowA[t] > rowB[t]) return true;
          return false;
        });
        kept.length = 0;
        kept.push(...survivors, a);
      }
    }
    alive = kept.sort((left, right) => left - right);
  }
  const rows = alive.map((a) => allRows[a]);
  const storeCount = rows.length;
  const size = Math.max(1, Math.min(k, 3, storeCount));
  const words = Math.max(1, Math.ceil(itemCount / 32));

  // Маски покриття та порядок перебору: спочатку магазини з найбільшим покриттям, щоб швидко отримати хорошу межу.
  const masks = rows.map((row) => {
    const mask = new Uint32Array(words);
    for (let t = 0; t < itemCount; t += 1) if (row[t] !== Infinity) mask[t >> 5] |= 1 << (t & 31);
    return mask;
  });
  const coverage = masks.map((mask) => {
    let total = 0;
    for (let w = 0; w < words; w += 1) total += popcount32(mask[w]);
    return total;
  });
  const order = rows.map((_, s) => s).sort((left, right) => coverage[right] - coverage[left]);
  const orderedRows = order.map((s) => rows[s]);
  const orderedMasks = order.map((s) => masks[s]);

  let bestCovered = incumbent ? incumbent.covered : -1;
  let bestTotal = incumbent ? incumbent.total : Infinity;
  let subsets = [];
  let exact = true;
  let ticks = 0;

  // Ключ розв'язання нічиїх (як у bestCombination): менше магазинів, потім менша сумарна відстань.
  const tieKey = (entry) => ({ entry, size: entry.length, dist: entry.reduce((sum, s) => sum + distanceOf(s), 0) });
  const worseTie = (left, right) => left.size > right.size || (left.size === right.size && left.dist > right.dist);

  const record = (covered, total, indexes) => {
    if (covered > bestCovered || (covered === bestCovered && total < bestTotal - EPSILON)) {
      bestCovered = covered;
      bestTotal = total;
      subsets = [tieKey(indexes.map((position) => alive[order[position]]))];
    } else if (covered === bestCovered && Math.abs(total - bestTotal) <= EPSILON) {
      // Рівні за покриттям і сумою: зберігаємо до KEEP_TIES найкращих за ключем нічиїх.
      const candidate = tieKey(indexes.map((position) => alive[order[position]]));
      if (subsets.length < KEEP_TIES) subsets.push(candidate);
      else {
        let worst = 0;
        for (let q = 1; q < subsets.length; q += 1) if (worseTie(subsets[q], subsets[worst])) worst = q;
        if (worseTie(subsets[worst], candidate)) subsets[worst] = candidate;
      }
    }
  };

  // Сума цін набору: для кожного товару мінімум по магазинах набору; перериваємо, коли вона вже гірша за найкращу.
  const priceTotal = (rowsOfSet, covered) => {
    let total = 0;
    for (let t = 0; t < itemCount; t += 1) {
      let min = Infinity;
      for (let r = 0; r < rowsOfSet.length; r += 1) if (rowsOfSet[r][t] < min) min = rowsOfSet[r][t];
      if (min !== Infinity) {
        total += min * counts[t];
        if (covered === bestCovered && total > bestTotal + EPSILON) return Infinity;
      }
    }
    return total;
  };

  const timeIsUp = () => {
    ticks += 1;
    if ((ticks & 127) === 0 && performance.now() > deadline) {
      exact = false;
      return true;
    }
    return false;
  };

  // Окремі магазини розглядаємо завжди: набір з меншої кількості магазинів за рівної суми кращий (менше зупинок).
  for (let i = 0; i < storeCount; i += 1) {
    const total = priceTotal([orderedRows[i]], coverage[order[i]]);
    if (total !== Infinity) record(coverage[order[i]], total, [i]);
  }

  if (size === 1) {
    // вже розглянуто вище
  } else if (size === 2) {
    for (let i = 0; i < storeCount && !timeIsUp(); i += 1) {
      for (let j = i + 1; j < storeCount; j += 1) {
        let covered = 0;
        for (let w = 0; w < words; w += 1) covered += popcount32(orderedMasks[i][w] | orderedMasks[j][w]);
        if (covered < bestCovered) continue;
        const total = priceTotal([orderedRows[i], orderedRows[j]], covered);
        if (total !== Infinity) record(covered, total, [i, j]);
      }
    }
  } else {
    const pairRow = new Float64Array(itemCount);
    const pairMask = new Uint32Array(words);
    for (let i = 0; i < storeCount && exact; i += 1) {
      for (let j = i + 1; j < storeCount; j += 1) {
        if (timeIsUp()) break;
        for (let w = 0; w < words; w += 1) pairMask[w] = orderedMasks[i][w] | orderedMasks[j][w];
        const rowI = orderedRows[i];
        const rowJ = orderedRows[j];
        for (let t = 0; t < itemCount; t += 1) pairRow[t] = rowI[t] < rowJ[t] ? rowI[t] : rowJ[t];
        // Сама пара теж кандидат (за рівної суми з трійкою вона кращою: на одну зупинку менше).
        let pairCovered = 0;
        for (let w = 0; w < words; w += 1) pairCovered += popcount32(pairMask[w]);
        if (pairCovered >= bestCovered) {
          const pairTotal = priceTotal([rowI, rowJ], pairCovered);
          if (pairTotal !== Infinity) record(pairCovered, pairTotal, [i, j]);
        }
        for (let l = j + 1; l < storeCount; l += 1) {
          const maskL = orderedMasks[l];
          let covered = 0;
          for (let w = 0; w < words; w += 1) covered += popcount32(pairMask[w] | maskL[w]);
          if (covered < bestCovered) continue;
          const rowL = orderedRows[l];
          let total = 0;
          let abandoned = false;
          for (let t = 0; t < itemCount; t += 1) {
            const m = pairRow[t] < rowL[t] ? pairRow[t] : rowL[t];
            if (m !== Infinity) {
              total += m * counts[t];
              if (covered === bestCovered && total > bestTotal + EPSILON) { abandoned = true; break; }
            }
          }
          if (!abandoned) record(covered, total, [i, j, l]);
        }
      }
    }
  }

  return {
    exact, covered: bestCovered, total: bestTotal, subsets: subsets.map((tie) => tie.entry),
  };
}
