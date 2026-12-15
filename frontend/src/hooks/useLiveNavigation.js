import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { getRoute, routingEnabled } from '../api/routing';
import {
  bearingDeg, buildLiveRoute, describeManeuver, haversineM, pointAt, snapToPath,
} from '../utils/navigation';

// Скільки метрів до магазину вважаємо «прибули» (з урахуванням похибки GPS, але не більше 100 м)
const ARRIVE_M = 40;
// Відійшли від магазину, куди прибули: підказка «Ви на місці» зникає
const LEAVE_M = 100;
// Далі від лінії маршруту ніж на стільки (або 1,5 похибки GPS) вважаємо, що збилися зі шляху
const OFF_ROUTE_M = 50;
// Не частіше ніж раз на стільки мс просимо в маршрутизатора новий шлях
const REROUTE_GAP_MS = 8000;
// Маршрутизатор не відповідає (збій, 429, таймаут): після кожного збою чекаємо вдвічі довше, але не більше хвилини
const REROUTE_MAX_GAP_MS = 60000;

const INITIAL = {
  key: '',
  active: false,
  source: null, // 'gps' | 'sim'
  mode: 'walk',
  error: '',
  signalLost: false,
  fix: null,
  snap: null,
  next: 0, // індекс зупинки, до якої прямуємо
  arrived: null, // індекс зупинки, де ми зараз (поки не відійшли)
  manualArrive: false, // прибуття позначено кнопкою «Я вже тут»: картку прибираємо лише кнопкою «Рушаємо далі»
  done: false,
  route: null,
  offCount: 0,
  reroute: null, // запит нового шляху: { id, from, base }
  seq: 0,
  lastRerouteAt: 0,
  rerouteFails: 0, // скільки запитів нового шляху поспіль не вдалися
};

const stopPoint = (stop) => [stop.latitude, stop.longitude];

function reducer(state, action) {
  switch (action.type) {
    case 'START':
      return {
        ...INITIAL, key: action.key, active: true, source: action.source, mode: action.mode, route: action.route,
      };
    case 'STOP':
      return INITIAL;
    case 'ERROR':
      return { ...INITIAL, error: action.message };
    case 'SIGNAL':
      if (!state.active) return state;
      // GPS не дав жодної позиції (недоступний, у приміщенні, таймаут): чекати далі марно, показуємо причину й
      // кнопки «Почати навігацію» / «Демо-режим». Якщо позиція вже була, лишаємо останню відому з позначкою.
      if (state.fix === null) return { ...INITIAL, error: action.message };
      return { ...state, signalLost: true };
    case 'ARRIVE': {
      // «Я вже тут»: вручну, коли GPS неточний або магазин далеко від дороги. У демо прибуття фіксує сама симуляція.
      if (!state.active || state.done || state.source === 'sim') return state;
      const last = state.next >= action.stops.length - 1;
      return {
        ...state, arrived: state.next, manualArrive: true, done: last, next: last ? state.next : state.next + 1, offCount: 0,
      };
    }
    case 'LEAVE':
      return state.arrived === null ? state : { ...state, arrived: null, manualArrive: false };
    case 'FIX': {
      if (!state.active || state.done) return state;
      const { fix, stops } = action;
      const here = [fix.latitude, fix.longitude];
      let { next, arrived, done, manualArrive } = state;
      const radius = fix.arriveM ?? Math.max(ARRIVE_M, Math.min(fix.accuracy || 0, 100));
      const target = stops[next];
      if (arrived === null) {
        if (target && haversineM(here, stopPoint(target)) <= radius) {
          arrived = next;
          if (next >= stops.length - 1) done = true;
          else next += 1;
        }
      } else if (!manualArrive && stops[arrived] && haversineM(here, stopPoint(stops[arrived])) > LEAVE_M) {
        // Поки картка «Ви на місці» відкрита, сусідній магазин (той самий ТРЦ, через дорогу) її не перебиває: наступне
        // прибуття фіксуємо, лише коли відійшли або натиснули «Рушаємо далі». Ручне прибуття («Я вже тут») GPS не скидає:
        // кнопку натискають саме тоді, коли пін магазину далеко від того місця, де людина стоїть.
        arrived = null;
      }
      if (arrived === null) manualArrive = false;

      // курс: з датчика, а без нього з напрямку останнього руху
      let heading = Number.isFinite(fix.heading) ? fix.heading : state.fix?.heading ?? null;
      if (!Number.isFinite(fix.heading) && state.fix && haversineM([state.fix.latitude, state.fix.longitude], here) > 6) {
        heading = bearingDeg([state.fix.latitude, state.fix.longitude], here);
      }

      let { route } = state;
      let snap = route ? snapToPath(route.path, here, state.snap?.idx ?? 0) : null;
      const limit = Math.max(OFF_ROUTE_M, (fix.accuracy || 0) * 1.5);
      let offCount = snap && snap.dist <= limit ? 0 : state.offCount + 1;
      // Маршрутизацію вимкнено: пряму до наступних магазинів будуємо самі, без мережі, від того місця, де людина є
      // (а не від точки A: її може не бути, і людина рідко стоїть рівно в ній). Відійшли від прямої — будуємо нову.
      // Дійшли до магазину — теж нову: інакше позиція прилипала б до вже пройденого відрізка.
      if (!routingEnabled && state.source === 'gps' && !done
        && (!route || route.base !== next || (arrived === null && offCount >= 2))) {
        route = buildLiveRoute(null, here, stops, next, state.mode);
        snap = snapToPath(route.path, here, 0);
        offCount = 0;
      }
      let { reroute, seq, lastRerouteAt } = state;
      const gap = Math.min(REROUTE_GAP_MS * 2 ** Math.max(0, state.rerouteFails - 1), REROUTE_MAX_GAP_MS);
      const wantReroute = routingEnabled && !done && arrived === null && !reroute && offCount >= (route ? 2 : 1)
        && fix.t - lastRerouteAt >= gap;
      if (wantReroute) {
        seq += 1;
        reroute = { id: seq, from: here, base: next };
        lastRerouteAt = fix.t;
      }
      return {
        ...state,
        fix: { ...fix, heading },
        signalLost: false,
        route,
        snap,
        next,
        arrived,
        manualArrive,
        done,
        offCount,
        reroute,
        seq,
        lastRerouteAt,
      };
    }
    case 'ROUTE': {
      if (!state.reroute || state.reroute.id !== action.id) return state;
      // за час запиту ми вже прибули до наступної зупинки: цей шлях застарів, за потреби попросимо новий
      if (action.route.base !== state.next) return { ...state, reroute: null };
      const snap = state.fix ? snapToPath(action.route.path, [state.fix.latitude, state.fix.longitude], 0) : null;
      // пряма замість шляху по вулицях: маршрутизатор не відповів. Наступну спробу відкладаємо (8 → 16 → 32 → 60 с),
      // рахуючи від кінця цього запиту, щоб таймаут не з'їдав паузу
      const failed = action.route.straight;
      return {
        ...state,
        route: action.route,
        reroute: null,
        offCount: 0,
        snap,
        rerouteFails: failed ? state.rerouteFails + 1 : 0,
        lastRerouteAt: failed ? (action.t ?? state.lastRerouteAt) : state.lastRerouteAt,
      };
    }
    default:
      return state;
  }
}

const GEO_ERRORS = {
  1: 'Доступ до геолокації заборонено. Дозвольте його в налаштуваннях браузера або спробуйте демо-режим.',
  2: 'Не вдалося визначити місцезнаходження. Спробуйте ще раз просто неба.',
  3: 'Геолокація довго не відповідає. Спробуйте ще раз.',
};

/**
 * Живий шлях: стежить за позицією (GPS або умовний рух для демо), показує, скільки лишилось до магазину й що робити далі,
 * сам фіксує «прибули» і, якщо збилися зі шляху, просить маршрутизатор новий.
 * @param stops        [{ id, latitude, longitude, title }] у порядку обходу
 * @param mode         'walk' | 'car'
 * @param plannedRoute маршрут по вулицях від точки A через усі зупинки (або null)
 * @param origin       { latitude, longitude } | null
 */
export function useLiveNavigation({ stops, mode, plannedRoute, origin }) {
  const key = `${mode}|${stops.map((stop) => stop.id).join(',')}`;
  const [state, dispatch] = useReducer(reducer, INITIAL);
  // інший режим або інший набір магазинів: навігація, що йшла, більше не діє
  const active = state.active && state.key === key;
  const simAlong = useRef(0);
  // Ефекти й колбеки читають зупинки через ref: після фонового оновлення цін масив новий, хоча магазини ті самі,
  // і через нього не варто перезапускати watchPosition чи запит нового шляху (зміну набору магазинів ловить key)
  const stopsRef = useRef(stops);
  useEffect(() => { stopsRef.current = stops; });
  const { source, route, next, arrived, done } = state;

  const start = useCallback((nextSource) => {
    if (stops.length === 0) return;
    const from = origin ? [origin.latitude, origin.longitude] : stopPoint(stops[0]);
    simAlong.current = 0;
    dispatch({
      type: 'START',
      key,
      source: nextSource,
      mode,
      route: plannedRoute || nextSource === 'sim' ? buildLiveRoute(plannedRoute, from, stops, 0, mode) : null,
    });
  }, [key, stops, origin, plannedRoute, mode]);
  const stop = useCallback(() => dispatch({ type: 'STOP' }), []);
  const leave = useCallback(() => dispatch({ type: 'LEAVE' }), []);
  const arrive = useCallback(() => dispatch({ type: 'ARRIVE', stops: stopsRef.current }), []);

  // Змінили режим чи набір магазинів: стару навігацію скидаємо, щоб вона не «воскресла» після повернення до тих самих налаштувань
  const stale = state.active && state.key !== key;
  useEffect(() => {
    if (stale) dispatch({ type: 'STOP' });
  }, [stale]);

  // Справжній GPS
  useEffect(() => {
    if (!active || source !== 'gps' || done) return undefined;
    if (!navigator.geolocation) {
      dispatch({ type: 'ERROR', message: 'Цей браузер не дає доступу до геолокації. Спробуйте демо-режим.' });
      return undefined;
    }
    const id = navigator.geolocation.watchPosition(
      (position) => dispatch({
        type: 'FIX',
        stops: stopsRef.current,
        fix: {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          heading: position.coords.heading,
          speed: position.coords.speed,
          t: Date.now(),
        },
      }),
      (error) => {
        if (error.code === 1) dispatch({ type: 'ERROR', message: GEO_ERRORS[1] });
        else dispatch({ type: 'SIGNAL', message: GEO_ERRORS[error.code] || GEO_ERRORS[2] });
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [active, source, done]);

  // Демо: умовний рух по маршруту (швидше за справжній), біля кожного магазину коротка зупинка
  useEffect(() => {
    if (!active || source !== 'sim' || done || arrived !== null || !route) return undefined;
    const speed = mode === 'car' ? 45 : 28; // м/с умовні
    const timer = setInterval(() => {
      const stops = stopsRef.current;
      const target = route.stopAlong[next - route.base];
      simAlong.current = Math.min(route.path.total, simAlong.current + speed * 0.4);
      const atStop = target !== undefined && simAlong.current >= target - 1;
      const point = atStop ? stopPoint(stops[next]) : pointAt(route.path, simAlong.current);
      const ahead = pointAt(route.path, Math.min(route.path.total, simAlong.current + 10));
      if (atStop) simAlong.current = target;
      dispatch({
        type: 'FIX',
        stops,
        fix: {
          latitude: point[0], longitude: point[1], accuracy: 6, heading: bearingDeg(point, ahead), arriveM: 30, t: Date.now(),
        },
      });
    }, 400);
    return () => clearInterval(timer);
  }, [active, source, done, arrived, route, next, mode]);

  useEffect(() => {
    if (!active || source !== 'sim' || done || arrived === null) return undefined;
    const timer = setTimeout(() => dispatch({ type: 'LEAVE' }), 2600);
    return () => clearTimeout(timer);
  }, [active, source, done, arrived]);

  // Новий шлях від поточної позиції, коли збилися зі шляху
  const { reroute } = state;
  useEffect(() => {
    if (!active || !reroute) return undefined;
    const controller = new AbortController();
    const stops = stopsRef.current;
    const points = [{ latitude: reroute.from[0], longitude: reroute.from[1] }, ...stops.slice(reroute.base)];
    // шлях від випадкової точки GPS вдруге не знадобиться: не кешуємо; зупинили навігацію чи пішли зі сторінки — обриваємо
    getRoute(points, mode, { signal: controller.signal, cache: false }).then((raw) => {
      if (!controller.signal.aborted) {
        dispatch({
          type: 'ROUTE', id: reroute.id, route: buildLiveRoute(raw, reroute.from, stops, reroute.base, mode), t: Date.now(),
        });
      }
    });
    return () => controller.abort();
  }, [active, reroute, mode]);

  // Не даємо екрану згаснути, поки йде навігація (після останнього магазину вже не тримаємо)
  useEffect(() => {
    if (!active || done || !navigator.wakeLock) return undefined;
    let lock = null;
    let pending = false; // запит ще не відповів: другий не робимо, інакше перший sentinel загубиться й не звільниться
    let released = false;
    const acquire = () => {
      if (pending || (lock && !lock.released)) return;
      pending = true;
      navigator.wakeLock.request('screen').then((sentinel) => {
        pending = false;
        if (released) sentinel.release().catch(() => {});
        else lock = sentinel;
      }).catch(() => { pending = false; });
    };
    const onVisible = () => { if (document.visibilityState === 'visible') acquire(); };
    acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      released = true;
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release().catch(() => {});
    };
  }, [active, done]);

  const view = useMemo(() => {
    if (!active) return null;
    const { fix, snap } = state;
    const target = stops[Math.min(state.next, stops.length - 1)];
    if (!fix) return { waiting: true, target };
    const here = [fix.latitude, fix.longitude];
    const straightM = target ? haversineM(here, stopPoint(target)) : 0;
    if (!state.route || !snap) {
      return {
        waiting: false, target, toNextM: straightM, toEndM: null, etaS: null, instruction: null, trail: null, off: false, straight: true,
      };
    }
    const { path, stopAlong, maneuvers, secPerM } = state.route;
    const k = Math.min(Math.max(state.next - state.route.base, 0), stopAlong.length - 1);
    const stopAt = stopAlong[k];
    const toNextM = state.done ? 0 : Math.max(0, stopAt - snap.along);
    const toEndM = Math.max(0, path.total - snap.along);
    const upcoming = maneuvers.find((step) => step.along > snap.along + 8 && step.along < stopAt - 8 && step.type !== 'arrive' && step.type !== 'depart');
    let instruction;
    if (upcoming) {
      instruction = { ...describeManeuver(upcoming, mode), distanceM: upcoming.along - snap.along };
    } else {
      const bearing = target ? bearingDeg(here, stopPoint(target)) : 0;
      instruction = {
        text: `Прямуйте до «${target?.title ?? 'магазину'}»`,
        angle: state.route.straight ? bearing - (fix.heading ?? 0) : 0,
        distanceM: toNextM,
        toStop: true,
      };
    }
    return {
      waiting: false,
      target,
      toNextM,
      toEndM,
      etaS: toEndM * secPerM,
      instruction,
      trail: { done: [...path.coords.slice(0, snap.idx + 1), snap.point], rest: [snap.point, ...path.coords.slice(snap.idx + 1)] },
      // «Шукаємо новий маршрут» лише коли його справді можна шукати: маршрутизацію ввімкнено, а на прямій (маршрутизатор
      // не відповів) лише поки запит іде, а не всю паузу між спробами
      off: routingEnabled && (!state.route.straight || Boolean(state.reroute)) && snap.dist > OFF_ROUTE_M && state.offCount > 0,
      straight: state.route.straight,
    };
  }, [active, state, stops, mode]);

  return {
    active,
    source,
    error: state.error,
    signalLost: active && state.signalLost,
    fix: active ? state.fix : null,
    next,
    arrived: active ? arrived : null,
    done: active && done,
    view,
    start,
    stop,
    leave,
    arrive,
  };
}
