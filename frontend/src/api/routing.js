// Маршрут по вулицях. Це не наш сервіс: за замовчуванням публічний OSRM від FOSSGIS (OpenStreetMap), без гарантій і
// ключів. Координати точки A і магазинів йдуть на цей сервер. Інший сервер задає VITE_ROUTING_URL (він має віддавати
// той самий шлях /routed-foot|routed-car/route/v1/driving/...), а порожнє значення вимикає запити зовсім: тоді на
// карті лишаються прямі лінії. `??`, а не `||`, щоб порожній рядок справді вимикав, а не підміняв адресою за замовчуванням.
const BASE = (import.meta.env.VITE_ROUTING_URL ?? 'https://routing.openstreetmap.de').replace(/\/+$/, '');
const PROFILES = { walk: 'routed-foot', car: 'routed-car' };
const TIMEOUT_MS = 6000;

export const routingEnabled = BASE !== '';

// Маршрути, які вже просили (ключ: режим і точки). Обмежений: найдавніші записи витісняємо.
const CACHE_LIMIT = 50;
const cache = new Map();
const remember = (key, promise) => {
  cache.delete(key);
  cache.set(key, promise);
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
};
const round = (value) => Math.round(value * 1e5) / 1e5;

/**
 * Маршрут через усі точки по порядку: A → B → C…
 * @param points  [{ latitude, longitude }], щонайменше 2
 * @param mode    'walk' | 'car'
 * @param options.signal  AbortSignal: зупинити запит ззовні (тоді результат null і в кеш він не потрапляє). Разом із
 *                        кешем обірве й тих, хто чекає на той самий запит, тому сигнал передаємо з cache: false
 * @param options.cache   false: не брати з кешу й не класти в нього (одноразові запити, як-от новий шлях від точки GPS)
 * @returns {Promise<{coords: [number, number][], distanceM, durationS, legs: {distanceM, durationS, steps}[]} | null>}
 *   coords у порядку [lat, lon] (як чекає Leaflet); null, якщо маршрутизатор вимкнений, недоступний чи не знайшов шлях.
 */
export function getRoute(points, mode, { signal, cache: useCache = true } = {}) {
  if (!routingEnabled || !Array.isArray(points) || points.length < 2 || !PROFILES[mode]) return Promise.resolve(null);
  // OSRM чекає lon,lat
  const path = points.map((point) => `${round(point.longitude)},${round(point.latitude)}`).join(';');
  const key = `${mode}|${path}`;
  if (useCache && cache.has(key)) {
    const hit = cache.get(key);
    remember(key, hit);
    return hit;
  }
  if (signal?.aborted) return Promise.resolve(null);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const promise = fetch(`${BASE}/${PROFILES[mode]}/route/v1/driving/${path}?overview=full&geometries=geojson&steps=true`, {
    signal: controller.signal,
  })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      const route = data?.code === 'Ok' ? data.routes?.[0] : null;
      if (!route?.geometry?.coordinates?.length) return null;
      return {
        // GeoJSON дає [lon, lat], а Leaflet чекає [lat, lon]
        coords: route.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
        distanceM: route.distance,
        durationS: route.duration,
        legs: (route.legs || []).map((leg) => ({
          distanceM: leg.distance,
          durationS: leg.duration,
          // маневри для підказок «через 120 м поверніть праворуч» (живий шлях)
          steps: (leg.steps || []).map((step) => ({
            type: step.maneuver?.type,
            modifier: step.maneuver?.modifier,
            exit: step.maneuver?.exit,
            name: step.name || '',
            distanceM: step.distance,
          })),
        })),
      };
    })
    .catch(() => null)
    .finally(() => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    });
  if (!useCache) return promise;
  remember(key, promise);
  // збій не кешуємо, щоб наступна спроба (інший режим, повернення на сторінку) спробувала знову
  promise.then((route) => { if (!route && cache.get(key) === promise) cache.delete(key); });
  return promise;
}
