import { URLS, USE_MOCKS } from './config';
import { asList, request } from './http';

// Пачки як у OptimizationService (pricing_batch_stores / pricing_batch_products): у режимі міста магазинів понад тисячу,
// і один запит на всі разом важкий для PricingService.
const STORE_BATCH = 200;
const PRODUCT_BATCH = 100;
const PARALLEL = 4;

const chunks = (list, size) => {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
};

const queryOnce = (productIds, storeIds) => request(`${URLS.pricing}/api/prices/query`, {
  auth: false,
  method: 'POST',
  body: JSON.stringify({ productIds, storeIds }),
});

// Ціни наразі читаються без авторизації (див. відкритий дефект F7 про захист записів у Pricing).
export const getPriceOffers = async (productIds, storeIds) => {
  if (USE_MOCKS) return (await import('./mock/handlers.js')).getPriceOffers(productIds, storeIds);
  const jobs = chunks(storeIds, STORE_BATCH).flatMap((stores) => chunks(productIds, PRODUCT_BATCH).map((products) => [products, stores]));
  if (jobs.length <= 1) return queryOnce(productIds, storeIds);
  // не більше PARALLEL запитів одночасно; будь-яка помилка пачки — помилка всього запиту, як і раніше
  const results = new Array(jobs.length);
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < jobs.length) {
      const index = next;
      next += 1;
      try {
        results[index] = asList(await queryOnce(...jobs[index]));
      } catch (error) {
        failed = true; // решта пачок уже не потрібна: відповідь однаково буде помилкою
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, worker));
  return results.flat();
};
