import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { api, asList, USE_MOCKS } from '../api';
import {
  BASKET_KEY_PREFIX, readSavedLines, readSavedTemplate, writeSavedTemplate,
} from './basketStorage';
import { useAuth } from './authContext';
import { useAsync } from '../hooks/useAsync';
import { bestSingleStore, chainTable, indexOffers } from '../utils/pricing';
import {
  computeClientOptimization, mapServerBestPrices, mapServerChainTable, mapServerOptimizeResponse, serverResultStoreIds,
} from '../utils/optimizationAdapter';
import { BasketContext } from './basketContext';
import { useShopLocation } from './locationContext';
import { useFuelPrice } from '../utils/fuelPrice';
import {
  MAX_COUNT, isByWeight, minCount, roundCount, stepOf,
} from '../utils/weight';

const NO_PRICES = 'Не можна зберегти замовлення без актуальної ціни для кожного товару. Оновіть порівняння та спробуйте знову.';
const OPTIMIZE_DEBOUNCE_MS = 280;
// найбільший ліміт пішої дистанції, який приймає OptimizationService (метри): з ним дорога вважається пішою
const WALK_ANYWAY_M = 100000;
const EMPTY = [];
const PRICE_REFRESH_MS = 5 * 60 * 1000;
const REFRESH_MIN_GAP_MS = 60 * 1000;

export default function BasketProvider({ children }) {
  const {
    city, stores, storesLoading, storesError, reloadStores, chains, origin, radiusKm, distanceOf,
  } = useShopLocation();
  const { user } = useAuth();
  const storageKey = user ? `${BASKET_KEY_PREFIX}${user.id}` : null;

  // Зберігаємо лише id та кількості: ціни й назви завжди свіжі з бекенду.
  const [savedLines] = useState(() => readSavedLines(storageKey));
  // items: [{ product, count }]
  const [items, setItems] = useState([]);
  const [hydrated, setHydrated] = useState(savedLines.length === 0);
  // Збережені позиції, які не вдалося відновити (збій каталогу): їх не можна стирати зі сховища.
  const unrestoredRef = useRef([]);
  // Користувач сам змінив кошик (очистив, замінив) до завершення відновлення: пізня відповідь каталогу його не змінює.
  const restoreSupersededRef = useRef(false);
  // Ліміт магазинів береться з профілю (оптимізатор рахує 1–3), за замовчуванням 2.
  // Вибір у картці оптимізатора діє, доки в профілі не змінили ліміт: тоді береться нове значення з профілю.
  const profileMaxShops = Math.min(3, Math.max(1, Number(user?.maxShops) || 2));
  const [maxShopsPick, setMaxShops] = useState(null);
  const [seenProfileMaxShops, setSeenProfileMaxShops] = useState(profileMaxShops);
  if (seenProfileMaxShops !== profileMaxShops) {
    // Ліміт у профілі змінився: ручний вибір з картки більше не актуальний (скидаємо під час рендеру, без ефекту).
    setSeenProfileMaxShops(profileMaxShops);
    setMaxShops(null);
  }
  const maxShops = maxShopsPick ?? profileMaxShops;
  // Вартість дороги: лише з точкою A та витратою пального з профілю (0 л/100 км теж чинне значення, дорога тоді 0).
  // Ціна пального живе в браузері. Усе це примітиви, тож залежності ефекту нижче стабільні.
  const fuelPrice = useFuelPrice();
  const carFuelConsumption = Number.isFinite(user?.carFuelConsumption) ? user.carFuelConsumption : null;
  const maxDistanceOnFoot = Number.isFinite(user?.maxDistanceOnFoot) ? user.maxDistanceOnFoot : null; // метри
  // Шаблон, із якого завантажено кошик: { id, name } (для підпису «На тиждень» і кнопки «Оновити шаблон»).
  const [activeTemplate, setActiveTemplateState] = useState(() => readSavedTemplate(user?.id));

  const setActiveTemplate = useCallback((template) => {
    setActiveTemplateState(template);
    writeSavedTemplate(user?.id, template);
  }, [user?.id]);

  // Відновлення кошика після перезавантаження сторінки.
  useEffect(() => {
    if (savedLines.length === 0) return undefined;
    let cancelled = false;
    api.lookupProducts(savedLines.map((line) => line.id))
      .then(({ products = [] }) => {
        if (cancelled || restoreSupersededRef.current) return;
        const restored = savedLines
          .map((line) => {
            const product = products.find((entry) => String(entry.id) === String(line.id));
            return product ? { product, count: line.count } : null;
          })
          .filter(Boolean);
        // Товари, додані користувачем, поки йшло відновлення, не затираємо.
        setItems((current) => [...restored.filter((line) => !current.some((item) => item.product.id === line.product.id)), ...current]);
      })
      .then(() => { unrestoredRef.current = []; })
      .catch(() => {
        // Каталог тимчасово недоступний: збережені позиції не губимо, вони відновляться при наступному відкритті.
        if (!cancelled && !restoreSupersededRef.current) unrestoredRef.current = savedLines;
      })
      .finally(() => { if (!cancelled) setHydrated(true); });
    return () => { cancelled = true; };
  }, [savedLines]);

  useEffect(() => {
    if (!hydrated || !storageKey) return;
    try {
      const lines = items.map((item) => ({ id: item.product.id, count: item.count }));
      // Позиції, які не вдалося відновити через збій мережі, лишаються у сховищі поруч із новими.
      const kept = unrestoredRef.current.filter((saved) => !lines.some((line) => String(line.id) === String(saved.id)));
      const all = [...lines, ...kept];
      if (all.length === 0) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify(all));
    } catch { /* сховище недоступне: кошик живе лише в цій сесії */ }
  }, [hydrated, items, storageKey]);

  const ids = items.map((item) => item.product.id).sort();
  const storeIds = stores.map((store) => store.id);

  const storesKey = `${city}|${storeIds.join(',')}`;
  const locationKey = origin
    ? `origin:${origin.latitude}:${origin.longitude}:${radiusKm}`
    : `city:${city}`;

  const [optState, setOptState] = useState(null);
  // Порожній кошик більше не має «попереднього результату»: інакше після нового додавання з'явився б видалений розподіл.
  if (items.length === 0 && optState !== null) setOptState(null);

  const canOptimize = items.length > 0
    && !storesLoading
    && !storesError
    && stores.length > 0
    && (Boolean(origin) || Boolean(city?.trim()));
  const useServerOptimization = Boolean(user) || USE_MOCKS;
  // Серверний режим: таблицю мереж і найнижчі ціни повертає сам /optimize (include), тож ціни всіх магазинів міста
  // браузер не запитує. Прямий запит цін усіх магазинів лишається для гостя й для fallback, коли сервіс не відповів.
  const serverPricing = useServerOptimization && canOptimize && optState?.mode !== 'fallback';
  // Останній серверний результат у цій самій локації (поточний або попередній, поки рахується новий).
  const serverData = optState?.mode === 'server' && optState.locationKey === locationKey ? optState.data : null;
  // У серверному режимі ціни вантажимо лише в магазинах із відповіді (1–7 магазинів): з них береться час перевірки цін
  // («перевірено о …») і тихе оновлення, яке перезапускає розрахунок, коли ціни змінились.
  let priceStoreIds = storeIds;
  if (serverPricing) priceStoreIds = serverData ? serverResultStoreIds(serverData) : EMPTY;

  // Ціни кошика підтягуються самі, коли в кошику з'являється новий товар або змінюються магазини; кількість у ключ
  // не входить, бо ціни від неї не залежать. Коли товар прибрали, ціни решти вже завантажені: повторний запит не потрібен,
  // і сторінка не «блимає» станом «Рахуємо ціни…». Застаріла відповідь відкидається самим хуком.
  // covered.ids — завжди рівно товари кошика: при видаленні, очищенні чи заміні кошика список зменшується без нового
  // запиту (generation не змінюється), а «Оновити порівняння» й тихе оновлення питають ціни лише того, що є в кошику.
  // generation росте лише тоді, коли з'явився товар без цін або змінились магазини: тоді й потрібен новий запит.
  const offersStoresKey = `${serverPricing ? 'result' : city}|${priceStoreIds.join(',')}`;
  const [covered, setCovered] = useState({ storesKey: offersStoresKey, ids, generation: 0 });
  let coverage = covered;
  const needsFetch = covered.storesKey !== offersStoresKey || ids.some((id) => !covered.ids.includes(id));
  if (needsFetch || covered.ids.length !== ids.length) {
    coverage = { storesKey: offersStoresKey, ids, generation: covered.generation + (needsFetch ? 1 : 0) };
    setCovered(coverage);
  }
  const coveredIds = coverage.ids;
  const offersQuery = useAsync(
    async () => (coveredIds.length && priceStoreIds.length
      ? asList(await api.getPriceOffers(coveredIds, priceStoreIds))
      : []),
    `offers:${offersStoresKey}|${coverage.generation}`,
    !storesLoading && (!serverPricing || priceStoreIds.length > 0),
  );
  const idsKey = ids.join(',');
  const offers = useMemo(() => {
    const wanted = new Set(idsKey.split(','));
    return (offersQuery.data || EMPTY).filter((offer) => wanted.has(String(offer.productId)));
  }, [offersQuery.data, idsKey]);
  const index = useMemo(() => indexOffers(offers), [offers]);
  const { reload: reloadOffers, refresh: refreshOffers } = offersQuery;

  // Коли ціни було оновлено востаннє (за найсвіжішою з пропозицій кошика).
  const pricesUpdatedAt = useMemo(() => offers.reduce((latest, offer) => {
    const time = Date.parse(offer.updatedAt);
    return Number.isFinite(time) && time > latest ? time : latest;
  }, 0) || null, [offers]);


  // Таблиця мереж із відповіді сервера на поточний кошик; null, поки для якогось товару сервер ще не рахував ціни.
  const serverTable = useMemo(
    () => (serverPricing && serverData ? mapServerChainTable(serverData.chainTable, items, chains) : null),
    [serverPricing, serverData, items, chains],
  );

  const pricingLoading = storesLoading || (serverPricing ? serverTable === null : offersQuery.loading);
  const pricingError = storesError || (serverPricing ? '' : offersQuery.error?.message || '');

  // Найнижча доступна ціна кожного товару серед усіх магазинів міста: Map(productId → ціна).
  const bestPrices = useMemo(() => {
    if (serverPricing) return mapServerBestPrices(serverData?.bestPrices, items);
    const map = new Map();
    index.forEach((offer) => {
      const price = Number(offer.price);
      const current = map.get(String(offer.productId));
      if (current === undefined || price < current) map.set(String(offer.productId), price);
    });
    return map;
  }, [serverPricing, serverData, items, index]);

  const [needsVariantsCount, setNeedsVariantsCount] = useState(0);
  const wantsVariants = needsVariantsCount > 0;
  const registerVariants = useCallback(() => {
    setNeedsVariantsCount((count) => count + 1);
    return () => setNeedsVariantsCount((count) => Math.max(0, count - 1));
  }, []);

  const [refreshTick, setRefreshTick] = useState(0);
  // Тихий перерахунок (раз на 5 хв у серверному режимі): новий /optimize, але без стану «Рахуємо ціни…».
  const [silentTick, setSilentTick] = useState(0);
  // Ціни на сайтах мереж змінюються, імпортер оновлює їх у Pricing кожні півгодини: підтягуємо їх самі, поки вкладка
  // відкрита, і ще раз, коли користувач повертається на вкладку. Тихо: без стану «Рахуємо ціни…».
  // Якщо ціни справді змінились, розподіл по магазинах (його рахує сервер) перераховується.
  const latestPricesAt = useRef(null);
  const wantedIds = useRef(new Set());
  const serverPricingRef = useRef(serverPricing);
  const lastTickAt = useRef(0);
  useEffect(() => {
    latestPricesAt.current = pricesUpdatedAt;
    wantedIds.current = new Set(idsKey.split(','));
    serverPricingRef.current = serverPricing;
  });
  useEffect(() => {
    if (items.length === 0) return undefined;
    let alive = true;
    const tick = async () => {
      if (document.visibilityState !== 'visible') return;
      // часте перемикання вкладок не повинно щоразу запускати розрахунок
      if (Date.now() - lastTickAt.current < REFRESH_MIN_GAP_MS) return;
      lastTickAt.current = Date.now();
      const data = await refreshOffers();
      if (!alive) return;
      // У серверному режимі браузер бачить ціни лише магазинів результату: зміну в будь-якому іншому магазині помітить
      // тільки новий /optimize. Тож перераховуємо щоразу; поки він рахує, видно попередній результат.
      if (serverPricingRef.current) {
        setSilentTick((count) => count + 1);
        return;
      }
      if (!Array.isArray(data)) return;
      const newest = data
        .filter((offer) => wantedIds.current.has(String(offer.productId)))
        .reduce((latest, offer) => Math.max(latest, Date.parse(offer.updatedAt) || 0), 0) || null;
      if (newest !== latestPricesAt.current) setRefreshTick((count) => count + 1);
    };
    const timer = window.setInterval(tick, PRICE_REFRESH_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [items.length, refreshOffers]);

  const itemLines = useMemo(
    () => [...items]
      .sort((left, right) => String(left.product.id).localeCompare(String(right.product.id)))
      .map((item) => ({ productId: String(item.product.id), count: item.count })),
    [items],
  );
  const basketKey = itemLines.map((line) => `${line.productId}:${line.count}`).join(',');
  const roadOn = Boolean(origin) && carFuelConsumption !== null && fuelPrice > 0;
  // «Все одно піду пішки» на сторінці маршруту: діє лише для цього кошика й цієї точки A (змінили щось — знову як у профілі).
  // Сервер вважає маршрут пішим, якщо він не довший за maxDistanceOnFoot, тож найбільше дозволене значення = пального немає.
  const walkRouteKey = `${locationKey}|${basketKey}`;
  const [walkAnywayKey, setWalkAnywayKey] = useState(null);
  const walkAnyway = walkAnywayKey === walkRouteKey;
  const setWalkAnyway = useCallback((on) => setWalkAnywayKey(on ? walkRouteKey : null), [walkRouteKey]);
  const footLimit = walkAnyway ? WALK_ANYWAY_M : maxDistanceOnFoot;
  const roadKey = roadOn ? `road:${carFuelConsumption}:${fuelPrice}:${footLimit ?? ''}` : 'road:off';
  const restOptKey = `${refreshTick}|${storesKey}|${locationKey}|${roadKey}|${maxShops}|${basketKey}`;
  const baseOptKey = `${silentTick}|${restOptKey}`;

  const hasCurrentOpt = optState !== null
    && optState.baseKey === baseOptKey
    && (!wantsVariants || optState.hasVariants);
  const shouldFetchOptimization = canOptimize && useServerOptimization && !hasCurrentOpt;

  useEffect(() => {
    if (!shouldFetchOptimization) return undefined;
    const controller = new AbortController();
    // На /route варіанти 1–3 потрібні одразу; на зміни кошика в кабінеті чекаємо 280 мс для об'єднання частих кліків.
    const delayMs = wantsVariants ? 0 : OPTIMIZE_DEBOUNCE_MS;

    const timer = setTimeout(() => {
      const payload = {
        items: itemLines,
        ...(origin
          ? { origin: { latitude: origin.latitude, longitude: origin.longitude }, radiusKm }
          : { city: city.trim() }),
        maxShops,
        variants: wantsVariants,
        // таблиця мереж і найнижчі ціни для кабінету й каталогу: окремий запит цін усіх магазинів не потрібен
        include: ['chainTable', 'bestPrices'],
        ...(roadOn
          ? { carFuelConsumption, fuelPrice, ...(footLimit !== null ? { maxDistanceOnFoot: footLimit } : {}) }
          : {}),
      };
      api.optimizeBasket(payload, { signal: controller.signal })
        .then((response) => {
          if (controller.signal.aborted) return;
          // Без таблиці мереж чи найнижчих цін кабінету нічого показати: рахуємо в браузері, як при збої сервісу.
          if (!response?.chainTable || !response?.bestPrices) throw new Error('Неповна відповідь сервісу оптимізації');
          setOptState({
            baseKey: baseOptKey,
            restKey: restOptKey,
            locationKey,
            hasVariants: wantsVariants,
            mode: 'server',
            data: mapServerOptimizeResponse(response, items, stores, origin),
          });
        })
        .catch((err) => {
          if (controller.signal.aborted || err?.name === 'AbortError') return;
          // Тихий перерахунок не вдався (503 від перевантаженого солвера, мережа): лишаємо попередній серверний результат
          // до наступного тику, а не перемикаємо користувача в браузерний розрахунок без жодної його дії.
          // Інакше OptimizationService недоступний або відхилив запит: переходимо на клієнтський fallback без переривання UX.
          // Попередній результат без варіантів не годиться, коли їх уже чекають (перейшли з кабінету на маршрут): тоді теж
          // fallback, інакше сторінка маршруту так і лишилась би на «Рахуємо ціни…».
          setOptState((prev) => (prev?.mode === 'server' && prev.restKey === restOptKey && prev.locationKey === locationKey
            && (!wantsVariants || prev.hasVariants)
            ? { ...prev, baseKey: baseOptKey }
            : {
              baseKey: baseOptKey,
              restKey: restOptKey,
              locationKey,
              hasVariants: wantsVariants,
              mode: 'fallback',
              data: null,
            }));
        });
    }, delayMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    shouldFetchOptimization, wantsVariants, itemLines, origin, radiusKm, city,
    maxShops, baseOptKey, restOptKey, locationKey, items, stores, roadOn, carFuelConsumption, fuelPrice, footLimit,
  ]);

  // Поки триває новий запит, показуємо попередній серверний результат (stale-while-revalidate), але лише в тій
  // самій локації: магазини іншого міста чи радіуса не мають з'являтися навіть на мить.
  const isStaleServer = items.length > 0 && !hasCurrentOpt && optState !== null && optState.mode === 'server'
    && optState.locationKey === locationKey;
  const isServerSuccess = canOptimize && useServerOptimization && (hasCurrentOpt || isStaleServer)
    && optState.mode === 'server';
  // Якщо сервіс щойно не відповів, у тій самій локації одразу рахуємо в браузері, а не показуємо скелетон до 20 с.
  const isStaleFallback = items.length > 0 && !hasCurrentOpt && optState !== null && optState.mode === 'fallback'
    && optState.locationKey === locationKey;
  const isFallbackActive = !useServerOptimization
    || ((hasCurrentOpt || isStaleFallback) && optState.mode === 'fallback');

  const fallbackResult = useMemo(() => {
    if (!isFallbackActive || items.length === 0 || pricingLoading || pricingError) return null;
    return computeClientOptimization({
      items,
      stores,
      index,
      maxShops,
      origin,
      distanceOf,
      includeVariants: wantsVariants,
    });
  }, [isFallbackActive, items, stores, index, maxShops, origin, distanceOf, wantsVariants, pricingLoading, pricingError]);

  // відрізняється лише тихий лічильник: показуємо попередній результат, як і раніше, без «Рахуємо ціни…»
  // (варіантів у попередньому результаті має вистачати: перехід з кабінету на маршрут — це не тихе оновлення)
  const silentRevalidate = isStaleServer && optState.restKey === restOptKey && (!wantsVariants || optState.hasVariants);
  const optimizing = canOptimize && useServerOptimization && !hasCurrentOpt && !isStaleFallback && !silentRevalidate;
  const variantsLoaded = canOptimize && !pricingLoading && !pricingError && (
    (isServerSuccess && Boolean(optState.hasVariants))
    || (isFallbackActive && wantsVariants && fallbackResult !== null)
  );

  const table = useMemo(() => {
    if (items.length === 0 || pricingLoading || pricingError) return null;
    return serverPricing ? serverTable : chainTable(items, stores, chains, index);
  }, [serverPricing, serverTable, items, stores, chains, index, pricingLoading, pricingError]);

  // Попередній «один магазин» у браузері — лише коли є ціни всіх магазинів (гість, fallback).
  const prelimSingle = useMemo(() => {
    if (serverPricing || items.length === 0 || pricingLoading || pricingError) return null;
    return bestSingleStore(items, stores, index);
  }, [serverPricing, items, stores, index, pricingLoading, pricingError]);

  const analysis = useMemo(() => {
    if (items.length === 0 || pricingLoading || pricingError) return null;
    if (isServerSuccess) {
      return {
        table,
        single: optState.data.single,
        combo: optState.data.combo,
        savings: optState.data.savings,
      };
    }
    if (isFallbackActive && fallbackResult) {
      return {
        table,
        single: fallbackResult.single,
        combo: fallbackResult.combo,
        savings: fallbackResult.savings,
      };
    }
    return {
      table,
      // Пока сервер не відповів, найдешевший магазин рахується в браузері без дороги: позначаємо це, щоб цифри не «стрибали».
      single: prelimSingle && roadOn ? { ...prelimSingle, roadPending: true } : prelimSingle,
      combo: null,
      savings: null,
    };
  }, [
    items.length, pricingLoading, pricingError, table, isServerSuccess, optState,
    isFallbackActive, fallbackResult, prelimSingle, roadOn,
  ]);

  // Хто рахує: 'server' | 'fallback' (браузер, бо сервіс недоступний) | 'guest' (гостю сервер не викликається);
  // null, поки перша відповідь ще не прийшла, щоб під час початкового скелетона не блимав бейдж.
  let optimizationMode = null;
  if (!useServerOptimization) optimizationMode = 'guest';
  else if (isServerSuccess) optimizationMode = 'server';
  else if (isFallbackActive) optimizationMode = 'fallback';

  const variants = useMemo(() => {
    if (items.length === 0 || pricingLoading || pricingError) return EMPTY;
    if (isServerSuccess) return optState.data.variants;
    if (isFallbackActive && fallbackResult) return fallbackResult.variants;
    return EMPTY;
  }, [items.length, pricingLoading, pricingError, isServerSuccess, optState, isFallbackActive, fallbackResult]);

  // amount: скільки додати (кг для товару на вагу); без нього одна штука або 1 кг
  const add = useCallback((product, amount = 1) => {
    const extra = Math.min(MAX_COUNT, Math.max(minCount(product), roundCount(amount)));
    setItems((current) => (current.some((item) => item.product.id === product.id)
      ? current.map((item) => (item.product.id === product.id
        ? { ...item, count: Math.min(MAX_COUNT, roundCount(item.count + extra)) }
        : item))
      : [...current, { product, count: extra }]));
  }, []);

  /** Кнопки «−»/«+»: крок штука або 100 г. Нижче мінімуму кількість не опускається (прибрати товар можна окремо). */
  const updateCount = useCallback((id, delta) => {
    setItems((current) => current.map((item) => {
      if (item.product.id !== id) return item;
      const next = roundCount(item.count + delta * stepOf(item.product));
      return next >= minCount(item.product) ? { ...item, count: Math.min(MAX_COUNT, next) } : item;
    }));
  }, []);

  /** Точна кількість, введена користувачем (наприклад, 0,35 кг). */
  const setCount = useCallback((id, count) => {
    setItems((current) => current.map((item) => {
      if (item.product.id !== id) return item;
      const next = roundCount(count);
      return next >= minCount(item.product) && next <= MAX_COUNT ? { ...item, count: next } : item;
    }));
  }, []);

  const remove = useCallback((id) => {
    setItems((current) => current.filter((item) => item.product.id !== id));
  }, []);

  const clear = useCallback(() => {
    unrestoredRef.current = [];
    restoreSupersededRef.current = true;
    setItems([]);
    setActiveTemplate(null);
    setOptState(null);
  }, [setActiveTemplate, setOptState]);

  /** Підміняє вміст кошика (наприклад, товарами шаблону чи минулого замовлення). */
  const replace = useCallback((next, template = null) => {
    unrestoredRef.current = [];
    restoreSupersededRef.current = true;
    setItems(next);
    setActiveTemplate(template);
    setOptState(null);
  }, [setActiveTemplate, setOptState]);

  /** Перезапитує магазини міста та ціни кошика. */
  const refreshPricing = () => {
    setRefreshTick((tick) => tick + 1);
    setOptState(null);
    reloadStores();
    reloadOffers();
  };

  /** Зберігає кошик як замовлення зі свіжими цінами. Кидає Error, якщо для якогось товару ціни немає. */
  const saveOrder = async () => {
    if (items.length === 0) return;
    if (storesLoading) throw new Error('Магазини міста ще завантажуються. Спробуйте за мить.');
    if (storesError) throw new Error(`Не вдалося завантажити магазини: ${storesError}`);
    if (stores.length === 0) throw new Error('Для цього міста не знайдено магазинів для порівняння.');

    const fresh = indexOffers(asList(await api.getPriceOffers(ids, storeIds)));
    const prices = new Map();
    fresh.forEach((offer) => {
      const price = Number(offer.price);
      const current = prices.get(String(offer.productId));
      if (current === undefined || price < current) prices.set(String(offer.productId), price);
    });
    if (items.some((item) => !prices.has(String(item.product.id)))) throw new Error(NO_PRICES);

    await api.createOrder({
      items: items.map((item) => ({
        productId: item.product.id,
        quantity: item.count,
        buyPrice: prices.get(String(item.product.id)),
      })),
    });
  };

  const value = {
    items,
    // товар на вагу — одна позиція, скільки б кілограмів не було
    totalUnits: items.reduce((sum, item) => sum + (isByWeight(item.product) ? 1 : item.count), 0),
    add,
    updateCount,
    setCount,
    remove,
    clear,
    replace,
    activeTemplate,
    setActiveTemplate,
    maxShops,
    setMaxShops,
    registerVariants,
    walkAnyway,
    setWalkAnyway,
    pricing: {
      loading: pricingLoading,
      error: pricingError,
      optimizing,
      canOptimize,
      variantsLoaded,
      bestPrices,
      updatedAt: pricesUpdatedAt,
      analysis,
      variants,
      optimizationMode,
      roadOn,
      refresh: refreshPricing,
    },
    saveOrder,
  };

  return <BasketContext.Provider value={value}>{children}</BasketContext.Provider>;
}
