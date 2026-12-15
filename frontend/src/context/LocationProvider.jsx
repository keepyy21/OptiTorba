import { useCallback, useMemo, useState } from 'react';
import { api, asList } from '../api';
import { useAsync } from '../hooks/useAsync';
import {
  OUT_OF_AREA_MESSAGE, RADIUS_OPTIONS, distanceKm, isInServiceArea, isValidPoint,
} from '../utils/geo';
import { formatDistance } from '../utils/format';
import { useAuth } from './authContext';
import { LocationContext } from './locationContext';
import {
  locationKeys, readStorage, writeStorage,
} from './locationStorage';

const DEFAULT_CITY = 'Львів'; // стартове місто; працюємо у Львові та Львівській області
const DEFAULT_RADIUS_KM = 1.5; // пішохідна зона: на 5 км у Львові понад 1100 магазинів (≈ 9 МБ цін на сторінку каталогу, оптимізатор уже не точний)

const EMPTY = [];

const isStoreInArea = (store) => Boolean(store) && isInServiceArea(store);

const readOrigin = (key) => {
  try {
    const parsed = JSON.parse(readStorage(key) || 'null');
    return isValidPoint(parsed) && isInServiceArea(parsed) ? parsed : null;
  } catch { return null; }
};

const readRadius = (key) => {
  const value = Number(readStorage(key));
  return RADIUS_OPTIONS.includes(value) ? value : DEFAULT_RADIUS_KM;
};

// Без GPS (ноутбук, Wi-Fi/IP-позиціонування) браузер може помилитися на кілометри й «закинути» в інший район.
// Точку з похибкою більшою за цей поріг не приймаємо мовчки: краще попросити адресу, ніж рахувати відстані від хибної точки.
const MAX_GEOLOCATION_ACCURACY_M = 3000;
// Від цієї похибки позначаємо її в підписі точки.
const SHOW_ACCURACY_FROM_M = 500;

// Той самий формат, що й для відстаней в інтерфейсі (метри до 1 км, далі «1,5 км»).
const formatAccuracy = (meters) => formatDistance(meters / 1000);

const geolocationMessage = (error) => {
  switch (error?.code) {
    case 1: return 'Доступ до геолокації заборонено. Введіть адресу вручну.';
    case 2: return 'Не вдалося визначити місцезнаходження. Введіть адресу вручну.';
    case 3: return 'Визначення місцезнаходження зайняло надто багато часу. Спробуйте ще раз або введіть адресу.';
    default: return 'Не вдалося визначити місцезнаходження.';
  }
};

// Покриття: міста, де є хоча б один магазин усередині зони роботи (Львів і Львівська область), та їхні магазини.
// Бекенд може віддавати міста й магазини з інших регіонів, а сервіс їх поки не обслуговує. Магазини міст уже
// завантажені під час перевірки, тож окремого запиту на вибране місто не потрібно. Запити йдуть із обмеженою
// паралельністю, а результат на мить кешується, щоб повторні монтування провайдера не повторювали N запитів.
const COVERAGE_TTL_MS = 30000;
const COVERAGE_CONCURRENCY = 6;
let coverageCache = null;

const resetCoverageCache = () => { coverageCache = null; };

async function loadCoverage() {
  const all = asList(await api.getAvailableCities());
  const storesByCity = {};
  const failed = [];
  let next = 0;
  const worker = async () => {
    while (next < all.length) {
      const name = all[next];
      next += 1;
      try {
        const inArea = asList(await api.getStoresByCity(name)).filter(isStoreInArea);
        if (inArea.length > 0) storesByCity[name] = inArea;
      } catch {
        failed.push(name);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(COVERAGE_CONCURRENCY, all.length) }, worker));

  // Збій запиту — це не «магазинів немає»: помилка, якщо не відповіли всі міста або головне місто (Львів).
  if (failed.length > 0 && (failed.length === all.length || failed.includes(DEFAULT_CITY))) {
    throw new Error(`немає відповіді для міста ${failed.slice(0, 3).join(', ')}`);
  }
  return { cities: all.filter((name) => storesByCity[name]), storesByCity };
}

function getCoverage() {
  if (!coverageCache || Date.now() - coverageCache.at > COVERAGE_TTL_MS) {
    const promise = loadCoverage();
    coverageCache = { at: Date.now(), promise };
    promise.catch(() => { if (coverageCache?.promise === promise) coverageCache = null; });
  }
  return coverageCache.promise;
}

export default function LocationProvider({ children }) {
  const coverageQuery = useAsync(getCoverage, 'coverage');
  const cities = useMemo(() => coverageQuery.data?.cities ?? EMPTY, [coverageQuery.data]);

  // Провайдер перемонтовується при зміні користувача (Session), тож ключі фіксуються на час його життя.
  const { user } = useAuth();
  const keys = useMemo(() => locationKeys(user?.id), [user?.id]);

  const [savedCity, setSavedCity] = useState(() => readStorage(keys.city) || '');
  // Місто виводиться, а не синхронізується ефектом: збережене → Львів → перше доступне.
  const city = cities.includes(savedCity)
    ? savedCity
    : (cities.includes(DEFAULT_CITY) ? DEFAULT_CITY : (cities[0] || ''));

  // Початкова точка (дім або поточне місце) і зона пошуку магазинів навколо неї.
  const [origin, setOriginState] = useState(() => readOrigin(keys.origin));
  const [radiusKm, setRadiusState] = useState(() => readRadius(keys.radius));

  const zoneQuery = useAsync(
    () => api.getNearbyStores(origin.latitude, origin.longitude, radiusKm),
    `zone:${origin?.latitude}|${origin?.longitude}|${radiusKm}`,
    Boolean(origin),
  );

  const zoneEntries = useMemo(
    () => (zoneQuery.data ? asList(zoneQuery.data).filter((entry) => isStoreInArea(entry.store)) : EMPTY),
    [zoneQuery.data],
  );
  const cityStores = useMemo(
    () => coverageQuery.data?.storesByCity[city] ?? EMPTY,
    [coverageQuery.data, city],
  );

  const stores = useMemo(
    () => (origin ? zoneEntries.map((entry) => entry.store) : cityStores),
    [origin, zoneEntries, cityStores],
  );
  const distances = useMemo(
    () => new Map(zoneEntries.map((entry) => [entry.store.id, entry.distanceInKm])),
    [zoneEntries],
  );

  const chainsQuery = useAsync(() => api.getChains(true), 'chains');
  const chains = useMemo(() => (chainsQuery.data ? asList(chainsQuery.data) : EMPTY), [chainsQuery.data]);

  const setOrigin = useCallback((next) => {
    setOriginState(next);
    writeStorage(keys.origin, next ? JSON.stringify(next) : null);
  }, [keys]);

  // Інше місто: стара точка A (зазвичай в іншому місті) більше не має сенсу, тож скидаємо її.
  const selectCity = useCallback((next) => {
    if (next !== city) setOrigin(null);
    setSavedCity(next);
    writeStorage(keys.city, next);
  }, [city, setOrigin, keys]);

  const setRadiusKm = useCallback((next) => {
    setRadiusState(next);
    writeStorage(keys.radius, String(next));
  }, [keys]);

  /** Визначає місце через геолокацію браузера (працює на HTTPS або localhost). */
  const locate = useCallback(() => new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      reject(new Error('Браузер не підтримує геолокацію. Введіть адресу вручну.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = { latitude: position.coords.latitude, longitude: position.coords.longitude };
        const accuracy = Number(position.coords.accuracy);
        // Похибка в метрах; якщо браузер її не повернув, не вигадуємо її.
        if (Number.isFinite(accuracy) && accuracy > MAX_GEOLOCATION_ACCURACY_M) {
          reject(new Error(
            `Браузер визначив місце лише приблизно (похибка ≈ ${formatAccuracy(accuracy)}), тож точка могла б опинитися не там. `
            + 'Введіть адресу вручну.',
          ));
          return;
        }
        if (!isInServiceArea(point)) {
          reject(new Error(OUT_OF_AREA_MESSAGE));
          return;
        }
        const label = Number.isFinite(accuracy) && accuracy >= SHOW_ACCURACY_FROM_M
          ? `Моє місцезнаходження (±${formatAccuracy(accuracy)})`
          : 'Моє місцезнаходження';
        setOrigin({ ...point, label, source: 'geolocation' });
        resolve();
      },
      (error) => reject(new Error(geolocationMessage(error))),
      // Користувач натиснув кнопку свідомо, тому беремо свіжу позицію, а не закешовану браузером.
      // High accuracy вмикає GPS на телефонах; на ПК без GPS нічого не змінює, а запас часу потрібен на холодний старт GPS.
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }), [setOrigin]);

  /** Знаходить координати адреси (OpenStreetMap Nominatim) і робить її початковою точкою. */
  const findAddress = useCallback(async (address) => {
    const hit = await api.geocodeAddress(address, city);
    if (!hit) throw new Error('Адресу не знайдено у Львові чи Львівській області. Уточніть вулицю та номер будинку.');
    if (!isInServiceArea(hit)) throw new Error(OUT_OF_AREA_MESSAGE);
    setOrigin({
      latitude: hit.latitude, longitude: hit.longitude, label: hit.label || address.trim(), source: 'address',
    });
  }, [city, setOrigin]);

  const clearOrigin = useCallback(() => setOrigin(null), [setOrigin]);

  /** Відстань від початкової точки до магазину, км (null, якщо точку не задано). */
  const distanceOf = useCallback(
    (store) => distances.get(store.id) ?? (origin ? distanceKm(origin, store) : null),
    [distances, origin],
  );

  const storesQuery = origin ? zoneQuery : coverageQuery;
  const { reload: reloadActive } = storesQuery;
  // Повтор після збою: без точки A перезавантажується все покриття (скидаємо й кеш), з точкою A — лише зона.
  const { reload: reloadChains } = chainsQuery;
  const coverageFailed = Boolean(coverageQuery.error);
  const reloadStores = useCallback(() => {
    if (!origin && coverageFailed) resetCoverageCache(); // кеш скидаємо лише після збою, щоб не слати 1+N запитів щоразу
    reloadActive();
    reloadChains(); // мережі магазинів теж могли не завантажитись
  }, [origin, coverageFailed, reloadActive, reloadChains]);

  const value = useMemo(() => ({
    cities,
    city,
    selectCity,
    origin,
    radiusKm,
    setRadiusKm,
    locate,
    findAddress,
    clearOrigin,
    distanceOf,
    stores,
    storesLoading: storesQuery.loading,
    storesError: storesQuery.error?.message || '',
    // Покриття завантажилось без помилок, але в зоні роботи немає жодного магазина.
    noCoverage: !coverageQuery.loading && !coverageQuery.error && cities.length === 0,
    reloadStores,
    chains,
    chainsLoading: chainsQuery.loading,
    chainsError: chainsQuery.error?.message || '',
  }), [cities, coverageQuery.loading, coverageQuery.error, city, selectCity, origin, radiusKm, setRadiusKm, locate,
    findAddress, clearOrigin, distanceOf, stores, storesQuery.loading, storesQuery.error, reloadStores, chains,
    chainsQuery.loading, chainsQuery.error]);

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}
