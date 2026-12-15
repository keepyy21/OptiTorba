import { URLS, USE_MOCKS } from './config';
import { request } from './http';

const mock = () => import('./mock/handlers.js');
const PUBLIC = { auth: false };

export const getAvailableCities = async () => {
  if (USE_MOCKS) return (await mock()).getAvailableCities();
  return request(`${URLS.logistics}/api/Stores/cities`, PUBLIC);
};

export const getStoresByCity = async (city) => {
  if (USE_MOCKS) return (await mock()).getStoresByCity(city);
  return request(`${URLS.logistics}/api/Stores?city=${encodeURIComponent(city)}`, PUBLIC);
};

/** Повертає [{ store: {...}, distanceInKm }], відсортовано за відстанню (радіус до 200 км). */
export const getNearbyStores = async (latitude, longitude, radiusInKm = 5) => {
  if (USE_MOCKS) return (await mock()).getNearbyStores(latitude, longitude, radiusInKm);
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    radiusInKm: String(radiusInKm),
  });
  return request(`${URLS.logistics}/api/Stores/nearby?${params}`, PUBLIC);
};

export const getChains = async (onlyActive = true) => {
  if (USE_MOCKS) return (await mock()).getChains(onlyActive);
  return request(`${URLS.logistics}/api/Chains?onlyActive=${onlyActive}`, PUBLIC);
};
