import { formatDuration, productTitle } from '../utils/format';
import { formatMeters } from '../utils/navigation';
import { formatCount } from '../utils/weight';
import './navigation.css';

const timeOf = (timestamp) => new Date(timestamp).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });

function Arrow({ angle }) {
  return (
    <span className="nav-turn__arrow" style={{ '--a': `${Math.round(angle)}deg` }} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 20V5M12 5l-6 6M12 5l6 6" />
      </svg>
    </span>
  );
}

/** Старт живого шляху: справжній GPS або демо-режим з умовним рухом (для комп’ютера без GPS). */
export function NavigationStart({ onStart, error, busy = false }) {
  return (
    <div className="nav-start">
      <div className="nav-start__text">
        <strong>Живий шлях</strong>
        <span>Покажемо, куди йти далі, відстань до магазину й перерахуємо маршрут, якщо збилися зі шляху.</span>
      </div>
      <div className="nav-start__actions">
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => onStart('gps')}>Почати навігацію</button>
        <button type="button" className="btn btn--outline" disabled={busy} onClick={() => onStart('sim')}>Демо-режим</button>
      </div>
      {error && <p className="nav-start__error" role="alert">{error}</p>}
    </div>
  );
}

/**
 * Панель навігації над картою: наступний маневр, відстань до магазину, скільки лишилось, перелік зупинок.
 * @param nav     результат useLiveNavigation
 * @param groups  магазини за порядком обходу: [{ store, items: [{ product, count }] }]
 * @param stops   [{ title }] за тим самим порядком
 */
export default function NavigationPanel({
  nav, groups, stops, following, onCenter,
}) {
  const {
    view, fix, next, arrived, done, source,
  } = nav;
  const demo = source === 'sim';
  const instruction = view?.instruction;

  let body;
  if (done) {
    const lastGroup = groups[stops.length - 1];
    body = (
      <div className="nav-card nav-card--done" role="status">
        <strong>Ви на місці: {stops[stops.length - 1]?.title}. Маршрут завершено</strong>
        <span>Тут потрібно взяти:</span>
        <ul className="nav-card__items">
          {lastGroup?.items.map((line) => (
            <li key={line.product.id}>{productTitle(line.product)} × {formatCount(line.product, line.count)}</li>
          ))}
        </ul>
      </div>
    );
  } else if (arrived !== null) {
    const group = groups[arrived];
    body = (
      <div className="nav-card nav-card--arrived" role="status">
        <strong>Ви на місці: {stops[arrived]?.title}</strong>
        <span>Тут потрібно взяти:</span>
        <ul className="nav-card__items">
          {group?.items.map((line) => (
            <li key={line.product.id}>{productTitle(line.product)} × {formatCount(line.product, line.count)}</li>
          ))}
        </ul>
        {next < stops.length && <span className="nav-card__next">Далі: {stops[next].title}{view?.toNextM ? ` · ${formatMeters(view.toNextM)}` : ''}</span>}
        {!demo && <button type="button" className="btn btn--primary" onClick={nav.leave}>Рушаємо далі</button>}
      </div>
    );
  } else if (!view || view.waiting) {
    body = (
      <div className="nav-card" role="status">
        <span className="nav-spinner" aria-hidden="true" />
        <span>Визначаємо ваше місцезнаходження…</span>
      </div>
    );
  } else {
    body = (
      <>
        {instruction ? (
          <div className="nav-turn">
            <Arrow angle={instruction.angle} />
            <div className="nav-turn__text">
              <span className="nav-turn__dist">{instruction.toStop ? formatMeters(instruction.distanceM) : `Через ${formatMeters(instruction.distanceM)}`}</span>
              <strong>{instruction.text}</strong>
            </div>
          </div>
        ) : (
          <div className="nav-turn">
            <Arrow angle={0} />
            <div className="nav-turn__text">
              <span className="nav-turn__dist">{formatMeters(view.toNextM)}</span>
              <strong>Прямуйте до «{view.target?.title}»</strong>
            </div>
          </div>
        )}
        <dl className="nav-stats">
          <div><dt>До «{view.target?.title}»</dt><dd>{formatMeters(view.toNextM)}</dd></div>
          {view.toEndM !== null && <div><dt>Лишилось</dt><dd>{formatMeters(view.toEndM)} · ≈ {formatDuration(view.etaS / 60)}</dd></div>}
          {view.etaS !== null && fix && !demo && <div><dt>Прибуття</dt><dd>{timeOf(fix.t + view.etaS * 1000)}</dd></div>}
        </dl>
        {!demo && <button type="button" className="btn btn--outline nav-panel__btn nav-panel__here" onClick={nav.arrive}>Я вже тут</button>}
        {view.off && <p className="nav-note nav-note--warn" role="status">Ви збилися зі шляху. Шукаємо новий маршрут…</p>}
        {nav.signalLost && <p className="nav-note nav-note--warn" role="status">Слабкий сигнал GPS. Показуємо останнє відоме місце.</p>}
        {!view.off && !nav.signalLost && fix?.accuracy > 100 && (
          <p className="nav-note nav-note--warn">Низька точність GPS (≈ {formatMeters(fix.accuracy)}). Підказки можуть бути неточними.</p>
        )}
        {view.straight && <p className="nav-note">Маршрут по вулицях недоступний, тому показано напрямок по прямій.</p>}
      </>
    );
  }

  return (
    <section className={`nav-panel${done ? ' nav-panel--done' : ''}`} aria-label="Живий шлях">
      <div className="nav-panel__head">
        <span className="nav-panel__badge">{demo ? 'Демо: умовний рух по маршруту' : 'Живий шлях'}</span>
        <div className="nav-panel__buttons">
          {!following && !done && <button type="button" className="btn btn--outline nav-panel__btn" onClick={onCenter}>До мене</button>}
          <button type="button" className="btn btn--outline nav-panel__btn" onClick={nav.stop}>{done ? 'Закрити' : 'Завершити'}</button>
        </div>
      </div>
      {/* одна постійна «жива» ділянка: підказка про наступний маневр озвучується, коли змінюється */}
      <p className="sr-only" aria-live="polite">
        {!done && arrived === null && view && !view.waiting ? (instruction?.text ?? `Прямуйте до ${view.target?.title ?? 'магазину'}`) : ''}
      </p>
      {body}
      <ol className="nav-stops" aria-label="Зупинки">
        {stops.map((stop, i) => {
          const state = done || i < next ? 'done' : (i === next ? 'current' : 'todo');
          return (
            <li key={stop.id} className={`nav-stops__item nav-stops__item--${state}`} aria-current={state === 'current' ? 'step' : undefined}>
              <span className="nav-stops__dot" aria-hidden="true">{state === 'done' ? '✓' : i + 1}</span>
              <span>{stop.title}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
