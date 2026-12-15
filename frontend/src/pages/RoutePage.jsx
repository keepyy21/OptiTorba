import {
  Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import NavigationPanel, { NavigationStart } from '../components/NavigationPanel';
import RequireAuth from '../components/RequireAuth';
import RoutePreference from '../components/RoutePreference';
import { useAuth } from '../context/authContext';
import { useBasket } from '../context/basketContext';
import { useShopLocation } from '../context/locationContext';
import { useLiveNavigation } from '../hooks/useLiveNavigation';
import { useRoute } from '../hooks/useRoute';
import { notify } from '../utils/notify';
import { formatMeters } from '../utils/navigation';
import { storeLabel } from '../utils/storeLabel';
import { formatCount } from '../utils/weight';
import {
  formatDistance, formatDuration, formatMoney, formatRadius, pluralize, productTitle,
} from '../utils/format';
import { distanceKm, travelMinutes } from '../utils/geo';

// Карта підвантажується окремим чанком: Leaflet потрібен лише на цій сторінці.
const RouteMap = lazy(() => import('../components/RouteMap'));

const LETTERS = 'ABCDEFGH';
// Оцінка часу для вибору «дешевше / швидше»: дорога + умовні хвилини на кожен магазин
const SHOP_MINUTES = 5;
const BIAS_KEY = 'optitorba:route-bias';
const readBias = () => {
  try {
    const raw = localStorage.getItem(BIAS_KEY);
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null;
  } catch {
    return null;
  }
};
const saveBias = (value) => {
  try {
    localStorage.setItem(BIAS_KEY, String(value));
  } catch {
    // сховище недоступне: вибір діє лише на цій сторінці
  }
};

// справжня назва мережі (для логотипа на карті), навіть коли підпис магазину власний: «Маленька пекарня» → «Магазини поруч»
const realChainOf = (store, chains) => chains.find((entry) => entry.id === store.chainId)?.name ?? '';
const mapPoint = (store, chains) => ({
  id: store.id,
  latitude: store.latitude,
  longitude: store.longitude,
  title: storeLabel(store, chains),
  chain: realChainOf(store, chains),
  subtitle: store.address,
});

const MODES = [
  { value: 'walk', label: 'Пішки', verb: 'Пройдіть', verbMore: 'Пройдіть ще' },
  { value: 'car', label: 'Авто', verb: 'Проїдьте', verbMore: 'Проїдьте ще' },
];

export default function RoutePage() {
  const { user } = useAuth();
  const { chains, origin, city, stores, radiusKm } = useShopLocation();
  const {
    items, pricing, maxShops, registerVariants, walkAnyway, setWalkAnyway,
  } = useBasket();
  const navigate = useNavigate();
  const [mode, setMode] = useState('walk');
  const [pickedK, setPickedK] = useState(0);
  // збережену перевагу читаємо зі сховища один раз, далі тримаємо в стані (не на кожному тіку GPS)
  const [bias, setBias] = useState(readBias);
  // «Все одно піду пішки»: пальне не рахуємо для цього кошика й точки A. Діє лише пішки й лише на цій сторінці.
  const walkOk = walkAnyway && mode === 'walk';
  const changeMode = (value) => {
    setMode(value);
    if (value !== 'walk') setWalkAnyway(false);
  };

  useEffect(() => registerVariants(), [registerVariants]);
  // пішли зі сторінки: у кабінеті пальне знову рахується за лімітом з профілю
  useEffect(() => () => setWalkAnyway(false), [setWalkAnyway]);

  const chainName = (store) => storeLabel(store, chains);

  // Варіанти розподілу кошика на 1, 2 і 3 магазини (сервер повертає, адаптер прибирає дублі за набором магазинів).
  const variants = useMemo(() => pricing.variants || [], [pricing.variants]);
  // Варіант за лімітом магазинів з кабінету: з нього сторінка починає, якщо перевагу ще не зберігали
  const cabinetVariant = useMemo(
    () => [...variants].reverse().find((entry) => entry.limit <= (maxShops || Infinity)) || variants[0],
    [variants, maxShops],
  );
  // Вибір «дешевше ↔ швидше» (кнопки): повні варіанти без тих, що гірші за всіма ознаками, найшвидший неповний
  // і завжди варіант за лімітом з кабінету (інакше обраний там розподіл тут було б не знайти)
  const stops = useMemo(() => {
    const pool = variants;
    if (pool.length === 0) return [];
    const fewestMissing = Math.min(...pool.map((entry) => entry.combo.missing.length));
    const rowOf = (entry) => ({
      limit: entry.limit,
      shops: entry.combo.groups.length,
      price: entry.combo.total + (entry.combo.travelCost ?? 0),
      missing: entry.combo.missing.length - fewestMissing,
      // назви товарів, яких немає в цьому варіанті: показуємо їх на кнопці червоним
      missingItems: entry.combo.missing.map(productTitle),
      minutes: (entry.lengthKm !== null && entry.lengthKm !== undefined ? travelMinutes(entry.lengthKm, mode) : 0)
        + SHOP_MINUTES * entry.combo.groups.length,
    });
    const rows = pool
      .filter((entry) => entry.combo.missing.length === fewestMissing)
      .map(rowOf)
      .sort((a, b) => a.price - b.price || a.minutes - b.minutes);
    const frontier = [];
    let bestMinutes = Infinity;
    rows.forEach((row) => {
      if (row.minutes < bestMinutes - 0.5) {
        frontier.push(row);
        bestMinutes = row.minutes;
      }
    });
    // Найшвидший варіант із меншою кількістю магазинів, але без частини товарів: окрема крайня точка, чесно підписана
    const quick = pool
      .filter((entry) => entry.combo.missing.length > fewestMissing)
      .map(rowOf)
      .sort((a, b) => a.minutes - b.minutes || a.missing - b.missing)[0];
    if (quick && quick.minutes < bestMinutes - 0.5) frontier.push(quick);
    if (cabinetVariant && !frontier.some((row) => row.limit === cabinetVariant.limit)) {
      // не на «кривій дешевше ↔ швидше»: на кнопці підписуємо, звідки він, а не «Золота середина» / «Найшвидше»
      const pinned = { ...rowOf(cabinetVariant), pinned: true };
      // повний ставимо серед повних за ціною; неповний серед неповних, від повільнішого до швидшого
      const at = pinned.missing
        ? frontier.findIndex((row) => row.missing && row.minutes < pinned.minutes)
        : frontier.findIndex((row) => row.missing || row.price > pinned.price);
      frontier.splice(at < 0 ? frontier.length : at, 0, pinned);
    }
    return frontier;
  }, [variants, mode, cabinetVariant]);

  // Збережена перевага (0 — найдешевше, 1 — найшвидше) діє лише на повні варіанти («без товарів» обирається тільки
  // вручну) і в межах ліміту магазинів з кабінету: ліміт лишається стелею. Зберігаємо й читаємо по тому самому списку.
  const biasPool = stops.filter((stop) => !stop.missing && stop.limit <= (maxShops || Infinity));
  const chooseStop = () => {
    if (stops.length === 0) return null;
    const picked = pickedK ? stops.find((stop) => stop.limit === pickedK) : null;
    if (picked) return picked;
    if (bias !== null && biasPool.length > 1) return biasPool[Math.round(bias * (biasPool.length - 1))];
    return stops.find((stop) => stop.limit === cabinetVariant?.limit) || stops[0];
  };
  const chosenStop = chooseStop();
  const variant = chosenStop ? variants.find((entry) => entry.limit === chosenStop.limit) : variants[0];
  const keepBias = (value) => {
    setBias(value);
    saveBias(value);
  };
  const pickStop = (limit) => {
    setPickedK(limit);
    const index = biasPool.findIndex((stop) => stop.limit === limit);
    if (index >= 0) {
      if (biasPool.length > 1) keepBias(index / (biasPool.length - 1));
      return;
    }
    // поза списком: неповний варіант — це крок у бік «швидше», повний понад ліміт — у бік «дешевше»
    const stop = stops.find((entry) => entry.limit === limit);
    if (stop) keepBias(stop.missing ? 1 : 0);
  };
  const single = pricing.analysis?.single;
  const modeInfo = MODES.find((entry) => entry.value === mode);
  // Маршрут по вулицях: A → магазини в порядку обходу (хуки мають стояти до умовних return нижче)
  const routePoints = origin && variant ? [origin, ...variant.ordered.map((group) => group.store)] : null;
  const street = useRoute(routePoints, mode);

  // Живий шлях (як у навігаторі): стежимо за позицією, підказуємо маневри, фіксуємо прибуття
  const liveStops = useMemo(() => (variant ? variant.ordered.map((group) => ({
    id: group.store.id,
    latitude: group.store.latitude,
    longitude: group.store.longitude,
    title: storeLabel(group.store, chains),
  })) : []), [variant, chains]);
  const nav = useLiveNavigation({
    stops: liveStops,
    mode,
    plannedRoute: street.status === 'ok' && street.route.legs?.length === liveStops.length ? street.route : null,
    origin,
  });
  // Точки для карти рахуємо лише коли змінились магазини чи варіант, а не на кожному тіку GPS
  const nearby = useMemo(() => (origin ? stores.map((store) => mapPoint(store, chains)) : []), [origin, stores, chains]);
  const mapStops = useMemo(
    () => (variant ? variant.ordered.map((group) => mapPoint(group.store, chains)) : []),
    [variant, chains],
  );
  const [following, setFollowing] = useState(true);
  const stopFollowing = useCallback(() => setFollowing(false), []);
  const mapCardRef = useRef(null);
  const startNavigation = (source) => {
    setFollowing(true);
    nav.start(source);
    // карта лишалася нижче першого екрана: підсуваємо її, щоб навігацію було видно одразу
    mapCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  // Сповіщаємо лише про нове прибуття: після фонового оновлення цін масив зупинок новий, але це не привід вібрувати знову
  const liveStopsRef = useRef(liveStops);
  useEffect(() => { liveStopsRef.current = liveStops; });
  useEffect(() => {
    if (nav.arrived === null) return;
    notify(`Ви на місці: ${liveStopsRef.current[nav.arrived]?.title ?? 'магазин'}`, 'success');
    navigator.vibrate?.(200);
  }, [nav.arrived]);

  const renderBody = () => {
    if (items.length === 0) {
      return (
        <div className="auth-required-box">
          <h4>Кошик порожній</h4>
          <p>Додайте товари до кошика, щоб побачити магазини.</p>
          <button className="btn btn--primary" onClick={() => navigate('/catalog')}>До каталогу</button>
        </div>
      );
    }
    if (pricing.loading) return <p>Рахуємо ціни…</p>;
    if (pricing.error) {
      return (
        <div className="auth-required-box">
          <h4>Не вдалося отримати ціни</h4>
          <p>{pricing.error}</p>
          <button className="btn btn--primary" onClick={pricing.refresh}>Спробувати ще</button>
        </div>
      );
    }
    // Заглушка лише до перших варіантів. Повторний перерахунок (фонове оновлення цін, «Все одно піду пішки») не
    // розмонтовує карту й живу навігацію: поки він іде, показуємо попередні варіанти з тихою позначкою нижче.
    if (pricing.canOptimize && !pricing.variantsLoaded) return <p>Рахуємо ціни…</p>;
    if (!variant) {
      return (
        <div className="auth-required-box">
          <h4>Немає магазинів із пропозиціями</h4>
          <p>Для товарів у списку не знайдено доступних цін у магазинах поруч. Збільш зону пошуку в кабінеті.</p>
          <button className="btn btn--primary" onClick={() => navigate('/cabinet')}>До кабінету</button>
        </div>
      );
    }

    const { combo, ordered, lengthKm } = variant;
    const streetRoute = street.status === 'ok' ? street.route : null;
    // довжину й час беремо по вулицях, якщо маршрутизатор відповів, інакше оцінка за прямою
    const shownKm = streetRoute ? streetRoute.distanceM / 1000 : lengthKm;
    const totalMinutes = streetRoute ? streetRoute.durationS / 60 : (lengthKm === null ? null : travelMinutes(lengthKm, mode));
    const travel = combo.travelCost ?? null; // грн за пальне, null: дорогу не рахували
    const singleAll = single ? single.total + (single.travelCost ?? 0) : null;
    // економія з дорогою: серверне значення варіанта, а в розрахунку в браузері (дороги немає) звичайна різниця
    let saved = null;
    if (single && combo.missing.length === 0) saved = variant.savings ? variant.savings.amount : singleAll - (combo.total + (travel ?? 0));
    // сервер обнуляє дорогу за довжиною ВСЬОГО маршруту, тому й попередження про пішу дистанцію одне, на весь маршрут
    const walkLimit = user?.maxDistanceOnFoot;
    const walkTooFar = mode === 'walk' && walkLimit > 0 && lengthKm !== null && lengthKm * 1000 > walkLimit;
    // Сервер рахує пальне й ліміт пішки за ПРЯМОЮ довжиною. По вулицях може вийти довше: тоді чесно кажемо, що пальне
    // не враховано, а не вдаємо, що воно пораховано.
    const streetTooFar = mode === 'walk' && !walkTooFar && streetRoute && walkLimit > 0 && streetRoute.distanceM > walkLimit;
    let previous = origin;

    const steps = ordered.map((group, i) => {
      // відрізки маршрутизатора беремо лише коли їх стільки, скільки зупинок (інакше рахуємо по прямій)
      const streetLeg = streetRoute?.legs?.length === ordered.length ? streetRoute.legs[i] : null;
      const leg = streetLeg ? streetLeg.distanceM / 1000 : (previous ? distanceKm(previous, group.store) : null);
      const minutes = streetLeg ? streetLeg.durationS / 60 : (leg === null ? null : travelMinutes(leg, mode));
      previous = group.store;
      return { group, leg, minutes, letter: LETTERS[i + 1] || String(i + 2) };
    });

    return (
      <>
        {pricing.optimizing && <p className="hint-text" role="status">Оновлюємо розрахунок…</p>}
        <div className="route-controls">
          <div className="form-group">
            <label>Початок · A</label>
            <div className="route-origin">
              {origin ? origin.label : <>Не задано. <Link to="/cabinet">Вкажіть точку A у кабінеті</Link>, щоб бачити відстані.</>}
            </div>
          </div>
          <div className="form-group">
            <label htmlFor="route-mode">Спосіб пересування</label>
            <select id="route-mode" value={mode} onChange={(event) => changeMode(event.target.value)}>
              {MODES.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
            </select>
          </div>
        </div>

        {stops.length > 0 && (
          <RoutePreference stops={stops} selectedLimit={variant.limit} onSelect={pickStop} hasOrigin={Boolean(origin)} />
        )}

        <div className="route-layout">
          <div className="card" ref={mapCardRef}>
            <h3 style={{ marginBottom: '12px' }}>{city}{origin ? '' : ' · магазини міста'}</h3>
            {nav.active
              ? (
                <NavigationPanel nav={nav} groups={ordered} stops={liveStops} following={following} onCenter={() => setFollowing(true)} />
              )
              : <NavigationStart onStart={startNavigation} error={nav.error} busy={street.status === 'loading'} />}
            <div className={`route-map-wrap${nav.active ? ' route-map-wrap--live' : ''}`}>
              <Suspense fallback={<div className="route-map route-map--loading">Завантажуємо карту…</div>}>
                <RouteMap
                  origin={origin}
                  stops={mapStops}
                  route={streetRoute}
                  nearby={nearby}
                  radiusKm={origin ? radiusKm : null}
                  live={nav.active ? {
                    fix: nav.fix,
                    following,
                    zoom: mode === 'car' ? 16 : 17,
                    onUserMove: stopFollowing,
                    trail: nav.view?.trail ?? null,
                    straight: Boolean(nav.view?.straight),
                    visited: nav.done ? liveStops.length : nav.next,
                  } : null}
                />
              </Suspense>
            </div>
            <p className="hint-text" style={{ marginTop: '10px' }}>
              {origin ? 'A — початок, далі зупинки за порядком обходу. ' : ''}
              {{
                ok: 'Лінія йде по вулицях (дані OpenStreetMap).',
                loading: 'Будуємо маршрут по вулицях… Поки що показано пряму.',
                failed: 'Не вдалося побудувати маршрут по вулицях, показуємо по прямій.',
                off: 'Маршрут по вулицях вимкнено, показуємо по прямій.',
                idle: mapStops.length > 1 ? 'Пунктир з’єднує точки по прямій.' : '',
              }[street.status]}
              {origin && nearby.length > 0 ? ` Позначки мереж: інші магазини в зоні ${formatRadius(radiusKm)} км (${Math.max(nearby.length - mapStops.length, 0)}), логотип або скорочення вказує мережу.` : ''}
              {' '}Колесо миші змінює масштаб, карту можна тягнути лівою або середньою кнопкою.
            </p>
          </div>

          <div className="card route-steps-card">
            <h3>Кроки маршруту</h3>
            {totalMinutes !== null ? (
              <p className="route-steps-card__total">
                {modeInfo.label} · {formatDistance(shownKm)} · {streetRoute ? '' : '≈ '}{formatDuration(totalMinutes)}
                {streetRoute ? ' · по вулицях' : ' · по прямій'}
              </p>
            ) : (
              <p className="hint-text">Відстані й час з’являться, коли буде задано точку A.</p>
            )}
            {(walkTooFar || streetTooFar) && !walkOk && (
              <div className="route-step__warn-box">
                {walkTooFar && (
                  <p className="route-step__warn">
                    Увесь маршрут по прямій ({formatDistance(lengthKm)}) довший за вашу комфортну пішу дистанцію ({formatDistance(walkLimit / 1000)}): розгляньте авто.
                    {travel !== null && travel > 0 ? ' Пальне в підсумку пораховано для авто.' : ''}
                  </p>
                )}
                {streetTooFar && (
                  <p className="route-step__warn">
                    По вулицях маршрут довший за вашу пішу дистанцію ({formatDistance(streetRoute.distanceM / 1000)} проти {formatDistance(walkLimit / 1000)}); пальне не враховано, бо розрахунок іде по прямій.
                  </p>
                )}
                <div className="route-step__warn-actions">
                  <button type="button" className="btn btn--outline" onClick={() => setWalkAnyway(true)}>Все одно піду пішки</button>
                  <Link to="/profile" className="link-button">Змінити ліміт у профілі</Link>
                </div>
              </div>
            )}
            {walkOk && walkLimit > 0 && (
              <p className="hint-text">
                Ліміт пішої дистанції ({formatDistance(walkLimit / 1000)}) для цього маршруту вимкнено: вважаємо, що весь шлях ви пройдете пішки{pricing.roadOn ? ', тож пальне не рахуємо' : ''}.{' '}
                <button type="button" className="link-button" onClick={() => setWalkAnyway(false)}>Повернути ліміт</button>
              </p>
            )}

            <div className="route-steps">
              {origin && (
                <div className="route-step-item">
                  <div className="step-badge badge-a">A</div>
                  <div>
                    <strong>Ваша точка</strong>
                    <p style={{ fontSize: '12px', color: 'var(--muted)' }}>{origin.label}</p>
                    <p className="hint-text">Початок маршруту</p>
                  </div>
                </div>
              )}
              {steps.map(({ group, leg, minutes, letter }, i) => (
                <div
                  key={group.store.id}
                  className={`route-step-item${nav.active && (nav.done || i < nav.next) ? ' route-step-item--done' : ''}${nav.active && !nav.done && i === nav.next ? ' route-step-item--current' : ''}`}
                >
                  <div className="step-badge badge-b">{nav.active && (nav.done || i < nav.next) ? '✓' : (origin ? letter : i + 1)}</div>
                  <div>
                    <strong>{chainName(group.store)}</strong>
                    {nav.active && !nav.done && i === nav.next && nav.view && !nav.view.waiting && (
                      <p className="route-step__live">Ви тут · ще {formatMeters(nav.view.toNextM)}</p>
                    )}
                    <p style={{ fontSize: '12px', color: 'var(--muted)' }}>{group.store.address}, {group.store.city}</p>
                    {leg !== null && (
                      <p className="route-step__leg">
                        {i === 0 ? modeInfo.verb : modeInfo.verbMore} {formatDistance(leg)} · {streetRoute ? '' : '≈ '}{formatDuration(minutes)}
                        {streetRoute ? ' по вулицях.' : ' по прямій.'}
                      </p>
                    )}
                    <ul className="route-items-list">
                      {group.items.map((line) => (
                        <li key={line.product.id}>
                          {productTitle(line.product)} × {formatCount(line.product, line.count)} — {formatMoney(line.price * line.count)}
                        </li>
                      ))}
                    </ul>
                    <p className="new-price">Разом у магазині: {formatMoney(group.total)}</p>
                  </div>
                </div>
              ))}
            </div>

            {mode === 'car' && <p className="hint-text">{travel !== null ? 'Пальне враховано в підсумку, паркування — ні.' : 'Витрати на пальне та паркування не враховані.'}</p>}
            <button className="btn btn--outline btn--full" style={{ marginTop: '12px' }} onClick={() => navigate('/cabinet')}>
              Повернутися до кошика
            </button>
          </div>
        </div>

        <div className="card" style={{ marginTop: '24px' }}>
          <h3>Підсумок покупки</h3>
          <div className="optimizer-totals">
            <div>
              <span>{combo.groups.length} {pluralize(combo.groups.length, 'магазин', 'магазини', 'магазинів')}</span>
              <strong>{formatMoney(combo.total)}</strong>
            </div>
            {travel !== null && (
              <>
                <div>
                  <span>Дорога (пальне)</span>
                  <strong>{formatMoney(travel)}</strong>
                </div>
                <div>
                  <span>Разом з дорогою</span>
                  <strong>{formatMoney(combo.total + travel)}</strong>
                </div>
              </>
            )}
            {saved !== null && single && saved > 0.005 && (
              <div>
                <span>Замість {formatMoney(singleAll)}{single.travelCost != null ? ' з дорогою' : ''}</span>
                <strong className="optimizer-totals__save">
                  −{formatMoney(saved)}
                </strong>
              </div>
            )}
          </div>
          <p className="hint-text" style={{ marginTop: '10px' }}>
            {combo.groups.map((group) => `${chainName(group.store)} — ${group.items.map((line) => `${productTitle(line.product)} ${formatMoney(line.price * line.count)}`).join(' + ')} = ${formatMoney(group.total)}`).join('. ')}.
          </p>
          <p className="hint-text">
            {items.length - combo.missing.length} з {items.length} {pluralize(items.length, 'товару', 'товарів', 'товарів')}
            {saved !== null && single && saved > 0 ? ` · ${formatMoney(saved)} економії проти найдешевшого повного кошика в магазині «${chainName(single.store)}»` : ''}
            {combo.missing.length ? ` · немає в обраних магазинах: ${combo.missing.map(productTitle).join(', ')}` : ''}.
          </p>
        </div>
      </>
    );
  };

  return (
    <section className="section section--route">
      <PageHeader title="Маршрут до магазинів" icon="route">
        {user && 'Куди заїхати, щоб кошик вийшов дешевшим, і в якому порядку їхати.'}
      </PageHeader>

      <RequireAuth>{renderBody()}</RequireAuth>
    </section>
  );
}
