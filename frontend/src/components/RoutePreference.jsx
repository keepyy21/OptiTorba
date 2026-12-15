import { formatDuration, formatMoney, pluralize } from '../utils/format';
import './route-preference.css';

const shopsLabel = (count) => `${count} ${pluralize(count, 'магазин', 'магазини', 'магазинів')}`;

function stopName(stop, index, fastest) {
  if (stop.pinned) return 'Ваш ліміт магазинів';
  if (index === 0) return 'Найдешевше';
  if (index === fastest) return 'Найшвидше';
  return 'Золота середина';
}

/**
 * Вибір «що важливіше: ціна чи час»: ряд кнопок однакового розміру.
 * `stops` — варіанти маршруту від найдешевшого до найшвидшого (без «гірших за всіма ознаками»), вирахувані в RoutePage;
 * варіант за лімітом магазинів з кабінету (`pinned`) є завжди, навіть якщо випадає з цього ряду, і підписаний окремо.
 */
export default function RoutePreference({ stops, selectedLimit, onSelect, hasOrigin }) {
  const fastest = stops.findLastIndex((stop) => !stop.pinned);
  const index = Math.max(0, stops.findIndex((stop) => stop.limit === selectedLimit));
  const cheapest = stops[0];

  return (
    <section className="route-pref" aria-labelledby="route-pref-title">
      <h3 id="route-pref-title">Що для вас важливіше?</h3>

      <ul className="route-pref__stops" style={{ '--n': stops.length, '--i': index }}>
        {stops.map((stop, i) => {
          const dPrice = stop.price - cheapest.price;
          const dTime = stop.minutes - cheapest.minutes;
          let delta = 'найнижча ціна';
          if (i > 0) {
            let money = 'без доплати';
            if (dPrice > 0.005) money = `+${formatMoney(dPrice)}`;
            else if (dPrice < -0.005) money = `−${formatMoney(-dPrice)}`;
            let time = 'час той самий';
            if (dTime < -0.5) time = `${formatDuration(-dTime)} економії часу`;
            else if (dTime > 0.5) time = `на ${formatDuration(dTime)} довше`;
            delta = `${money} · ${time}`;
          }
          return (
            <li key={stop.limit}>
              <button
                type="button"
                className={`route-pref__stop${i === index ? ' route-pref__stop--active' : ''}`}
                aria-pressed={i === index}
                onClick={() => onSelect(stop.limit)}
              >
                <span className="route-pref__stop-name">{stopName(stop, i, fastest)}</span>
                <strong className="route-pref__stop-price">{formatMoney(stop.price)}</strong>
                <span className="route-pref__stop-meta">{shopsLabel(stop.shops)} · ≈ {formatDuration(stop.minutes)}</span>
                <span className="route-pref__stop-delta">{delta}</span>
                {stop.missingItems?.length > 0 && (
                  <span className="route-pref__gone">
                    <span className="route-pref__gone-title">Немає в цьому варіанті</span>
                    {stop.missingItems.map((name, n) => <span key={`${n}-${name}`} className="route-pref__gone-item">{name}</span>)}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <p className="route-pref__hint">
        {stops.length < 2 ? 'Вибору немає: найдешевший маршрут водночас і найшвидший. ' : ''}
        {hasOrigin ? 'Час — дорога обраним способом' : 'Точку A не задано, тож час — лише магазини'} і ≈ 5 хв на кожен магазин. Ціна — з урахуванням пального, якщо його рахували.
      </p>
    </section>
  );
}
