import { USE_MOCKS } from './config';
import { ApiError } from './http';
import { SERVICE_AREA } from '../utils/geo';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';

/**
 * Адреса → координати. Реальний режим використовує OpenStreetMap Nominatim (безкоштовно, без ключа,
 * ліміт ≈ 1 запит/с), тому викликаємо лише за явною дією користувача, а не під час набору.
 * Адреса користувача передається стороннім сервісом: це треба згадати в інтерфейсі.
 *
 * @returns { latitude, longitude, label } або null, якщо адресу не знайдено
 */
export async function geocodeAddress(address, city = '') {
  const text = address.trim();
  if (!text) throw new ApiError('Введіть адресу', { status: 400 });

  if (USE_MOCKS) return (await import('./mock/handlers.js')).geocode(text);

  // Шукаємо лише у Львівській області: viewbox (захід, північ, схід, південь) + bounded=1.
  const params = new URLSearchParams({
    format: 'jsonv2',
    q: city ? `${text}, ${city}` : text,
    limit: '1',
    countrycodes: 'ua',
    'accept-language': 'uk',
    viewbox: `${SERVICE_AREA.minLon},${SERVICE_AREA.maxLat},${SERVICE_AREA.maxLon},${SERVICE_AREA.minLat}`,
    bounded: '1',
  });
  let response;
  try {
    response = await fetch(`${NOMINATIM}?${params}`);
  } catch {
    throw new ApiError('Не вдалося зв’язатися зі службою пошуку адрес. Перевірте з’єднання.');
  }
  if (!response.ok) throw new ApiError('Служба пошуку адрес тимчасово недоступна.', { status: response.status });

  const results = await response.json().catch(() => null);
  const hit = Array.isArray(results) ? results[0] : null;
  if (!hit) return null;
  return {
    latitude: Number(hit.lat),
    longitude: Number(hit.lon),
    label: String(hit.display_name || text).split(',').slice(0, 3).join(',').trim(),
  };
}
