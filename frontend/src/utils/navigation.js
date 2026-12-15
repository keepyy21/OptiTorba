import { CAR_KMH, WALK_KMH } from './geo';

/* Математика «живого шляху»: прив’язка позиції до лінії маршруту, підказки про маневри, прямування на пряму. Усі відстані в метрах. */

const EARTH_M = 6371000;
const rad = (degrees) => (degrees * Math.PI) / 180;

/** Відстань між [lat, lon] і [lat, lon], м. */
export function haversineM(a, b) {
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Курс з точки a в точку b, градуси за годинниковою від півночі. */
export function bearingDeg(a, b) {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
  const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Лінія маршруту з накопиченою довжиною в кожній вершині. */
export function buildPath(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i += 1) cum.push(cum[i - 1] + haversineM(coords[i - 1], coords[i]));
  return { coords, cum, total: cum[cum.length - 1] || 0 };
}

/** Точка на лінії за пройденою відстанню `along`. */
export function pointAt(path, along) {
  const { coords, cum, total } = path;
  if (coords.length === 0) return null;
  if (along <= 0) return coords[0];
  if (along >= total) return coords[coords.length - 1];
  let low = 0;
  let high = cum.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (cum[mid] <= along) low = mid;
    else high = mid;
  }
  const span = cum[high] - cum[low] || 1;
  const t = (along - cum[low]) / span;
  return [coords[low][0] + (coords[high][0] - coords[low][0]) * t, coords[low][1] + (coords[high][1] - coords[low][1]) * t];
}

function snapOnRange(path, point, from, to) {
  const { coords, cum } = path;
  const cosLat = Math.cos(rad(point[0]));
  let best = null;
  for (let i = from; i < to; i += 1) {
    // локальна пласка проєкція в метрах: на відстанях кварталу похибка зникома
    const ax = (coords[i][1] - point[1]) * cosLat * rad(1) * EARTH_M;
    const ay = (coords[i][0] - point[0]) * rad(1) * EARTH_M;
    const bx = (coords[i + 1][1] - point[1]) * cosLat * rad(1) * EARTH_M;
    const by = (coords[i + 1][0] - point[0]) * rad(1) * EARTH_M;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const px = ax + dx * t;
    const py = ay + dy * t;
    const dist = Math.hypot(px, py);
    if (!best || dist < best.dist) {
      best = {
        idx: i,
        t,
        dist,
        along: cum[i] + (cum[i + 1] - cum[i]) * t,
        point: [coords[i][0] + (coords[i + 1][0] - coords[i][0]) * t, coords[i][1] + (coords[i + 1][1] - coords[i][1]) * t],
      };
    }
  }
  return best;
}

/**
 * Найближча точка лінії до позиції. Спершу шукаємо поблизу попереднього місця (щоб маршрут, що двічі проходить
 * поряд, не «перескочив» на інший відрізок), і лише якщо там далеко, по всій лінії.
 */
export function snapToPath(path, point, fromIdx = 0) {
  const segments = path.coords.length - 1;
  if (segments < 1) return { idx: 0, t: 0, dist: path.coords[0] ? haversineM(path.coords[0], point) : 0, along: 0, point: path.coords[0] || point };
  const start = Math.max(0, Math.min(segments - 1, fromIdx - 3));
  const near = snapOnRange(path, point, start, Math.min(segments, start + 400));
  if (near && near.dist <= 80) return near;
  const all = snapOnRange(path, point, 0, segments);
  return all && (!near || all.dist < near.dist) ? all : near;
}

const SECONDS_PER_M = (kmh) => 3.6 / kmh;
export const secondsPerMeter = (mode) => SECONDS_PER_M(mode === 'car' ? CAR_KMH : WALK_KMH);

/**
 * Маршрут для навігації з відповіді маршрутизатора (або пряма, якщо відповіді нема).
 * `base` — індекс першої зупинки, до якої веде цей маршрут; stopAlong[k] — відстань вздовж лінії до зупинки base + k.
 */
export function buildLiveRoute(raw, from, stops, base, mode) {
  const targets = stops.slice(base);
  if (raw && raw.coords?.length > 1 && raw.legs?.length === targets.length) {
    const path = buildPath(raw.coords);
    const scale = raw.distanceM > 0 ? path.total / raw.distanceM : 1;
    const stopAlong = [];
    const maneuvers = [];
    let acc = 0;
    raw.legs.forEach((leg) => {
      if (leg.steps?.length) {
        leg.steps.forEach((step) => {
          maneuvers.push({ ...step, along: acc * scale });
          acc += step.distanceM || 0;
        });
      } else {
        acc += leg.distanceM || 0;
      }
      stopAlong.push(acc * scale);
    });
    return {
      path, stopAlong, maneuvers, base, straight: false, secPerM: raw.durationS > 0 && raw.distanceM > 0 ? raw.durationS / raw.distanceM : secondsPerMeter(mode),
    };
  }
  const coords = [[from[0], from[1]], ...targets.map((stop) => [stop.latitude, stop.longitude])];
  const path = buildPath(coords);
  return { path, stopAlong: path.cum.slice(1), maneuvers: [], base, straight: true, secPerM: secondsPerMeter(mode) };
}

const TURNS = {
  'sharp right': { text: 'Різко праворуч', angle: 135 },
  right: { text: 'Поверніть праворуч', angle: 90 },
  'slight right': { text: 'Візьміть трохи праворуч', angle: 45 },
  straight: { text: 'Їдьте прямо', angle: 0 },
  'slight left': { text: 'Візьміть трохи ліворуч', angle: -45 },
  left: { text: 'Поверніть ліворуч', angle: -90 },
  'sharp left': { text: 'Різко ліворуч', angle: -135 },
  uturn: { text: 'Розверніться', angle: 180 },
};

const ordinal = (n) => `${n}-й`;

/** Підказка для маневру: текст («Поверніть праворуч на вул. Х») і кут стрілки (0 — прямо, 90 — праворуч). */
export function describeManeuver(step, mode = 'walk') {
  if (!step) return null;
  const onto = step.name ? ` на «${step.name}»` : '';
  const walking = mode !== 'car';
  const turn = TURNS[step.modifier] || TURNS.straight;
  const text = (walking && turn === TURNS.straight ? 'Прямо' : turn.text);
  switch (step.type) {
    case 'depart': return { text: `Рушайте${step.name ? ` по «${step.name}»` : ''}`, angle: 0 };
    case 'roundabout':
    case 'rotary':
    case 'roundabout turn':
      return { text: step.exit ? `На кільці з’їдьте на ${ordinal(step.exit)} з’їзд${onto}` : `Проїдьте кільце${onto}`, angle: step.modifier ? turn.angle : 0 };
    case 'merge': return { text: `Перестройтеся${onto}`, angle: turn.angle };
    case 'fork': return { text: `На розвилці ${step.modifier?.includes('left') ? 'ліворуч' : 'праворуч'}${onto}`, angle: turn.angle };
    case 'end of road': return { text: `${text}${onto}`, angle: turn.angle };
    case 'new name':
    case 'continue':
      return { text: `${walking ? 'Прямо' : 'Їдьте прямо'}${onto}`, angle: turn.angle };
    default:
      return { text: `${text}${onto}`, angle: turn.angle };
  }
}

/** Метри для підказок: до 100 м округляємо до 10, до км до 50, далі в кілометрах з комою. */
export function formatMeters(meters) {
  if (!Number.isFinite(meters)) return '';
  if (meters < 100) return `${Math.max(0, Math.round(meters / 10) * 10)} м`;
  if (meters < 1000) return `${Math.round(meters / 50) * 50} м`;
  return `${(meters / 1000).toFixed(1).replace('.', ',')} км`;
}
