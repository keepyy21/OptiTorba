import { URLS, USE_MOCKS } from './config';
import { request } from './http';

/** Серверний розрахунок оптимального розподілу кошика й альтернативних варіантів маршруту. */
export const optimizeBasket = async (payload, { signal } = {}) => {
  if (USE_MOCKS) return (await import('./mock/handlers.js')).optimizeBasket(payload, { signal });
  // 401 від оптимізатора не має завершувати сесію: у користувача є запасний клієнтський розрахунок.
  return request(`${URLS.optimization}/optimize`, {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
    endsSessionOn401: false,
  });
};
