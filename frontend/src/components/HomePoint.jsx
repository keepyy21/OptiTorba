import { useState } from 'react';
import Icon from './Icon';
import { useSmoothHeight } from '../hooks/useSmoothHeight';
import { useAuth } from '../context/authContext';
import { useShopLocation } from '../context/locationContext';
import { RADIUS_OPTIONS } from '../utils/geo';
import { formatRadius, pluralize } from '../utils/format';
import { LOCAL_CHAIN_CODE } from '../utils/storeLabel';

const GROUPED_CHAIN_CODES = [LOCAL_CHAIN_CODE, 'azs'];

// «, 4 мережі»: скільки різних мереж серед магазинів у зоні
const chainsText = (list, chains) => {
  // «Магазини поруч» і «АЗС» збірні, це не мережі
  const grouped = new Set(chains.filter((chain) => GROUPED_CHAIN_CODES.includes(chain.code)).map((chain) => chain.id));
  const count = new Set(list.map((store) => store.chainId).filter((id) => !grouped.has(id))).size;
  return count > 0 ? `, ${count} ${pluralize(count, 'мережа', 'мережі', 'мереж')}` : '';
};

/** Початкова точка A: геолокація браузера або адреса (Nominatim), місто та радіус пошуку магазинів. */
export default function HomePoint() {
  const {
    city, cities, selectCity, origin, radiusKm, setRadiusKm, locate, findAddress, clearOrigin, stores, storesLoading, chains,
    storesError, noCoverage, reloadStores,
  } = useShopLocation();
  const { user } = useAuth();
  // Підказка: адреса з профілю (її лишається лише натиснути «Знайти»).
  const [address, setAddress] = useState(() => (origin?.source === 'address' ? origin.label : (user?.address || '')));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  // Коли точку вказано, блок стискається до одного рядка; «Змінити» розкриває форму
  const [editing, setEditing] = useState(false);
  const cardRef = useSmoothHeight();
  const collapsed = Boolean(origin) && !editing && !error;

  const run = async (kind, action) => {
    setBusy(kind);
    setError('');
    try {
      await action();
      setEditing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const handleFind = (event) => {
    event.preventDefault();
    run('address', () => findAddress(address));
  };

  const handleClear = () => {
    setEditing(false);
    clearOrigin();
    setAddress('');
    setError('');
  };

  let status = 'Без точки A показуємо всі магазини міста, відстані недоступні.';
  if (storesError) {
    status = `Не вдалося завантажити магазини: ${storesError.replace(/[.!\s]+$/, '')}.`;
  } else if (!origin && noCoverage) {
    status = 'Поки що в базі немає жодного магазина у Львові та Львівській області, тому порівняти ціни не вийде.';
  }
  if (origin && !storesError) {
    status = storesLoading
      ? 'Шукаємо магазини поруч…'
      : `Точка A: ${origin.label}. У радіусі ${formatRadius(radiusKm)} км: ${stores.length} ${pluralize(stores.length, 'магазин', 'магазини', 'магазинів')}${chainsText(stores, chains)}.`;
  }

  const statusClass = `home-point__status ${
    origin && !storesLoading && stores.length === 0 ? 'home-point__status--warn' : origin && !storesLoading && !storesError ? 'home-point__status--ok' : ''
  }`;

  if (collapsed) {
    return (
      <div className="card home-point home-point--compact" ref={cardRef}>
        <span className="home-point__icon" aria-hidden="true"><Icon name="pin" size={22} /></span>
        <p className={statusClass}>
          <span className="home-point__dot" aria-hidden="true" />
          {status}
          {!storesError && !storesLoading && stores.length === 0 ? ' Збільште зону пошуку.' : ''}
          {storesError && (
            <>
              {' '}
              <button type="button" className="btn-text" onClick={reloadStores}>Спробувати ще</button>
            </>
          )}
        </p>
        <button type="button" className="btn btn--outline home-point__edit" onClick={() => setEditing(true)}>Змінити</button>
      </div>
    );
  }

  return (
    <div className="card home-point" ref={cardRef}>
      <div className="home-point__head">
        <span className="home-point__icon" aria-hidden="true"><Icon name="pin" size={22} /></span>
        <div>
          <h3>Звідки починаємо?</h3>
          <p>Вкажіть точку A: покажемо відстані до магазинів і розрахуємо маршрут.</p>
        </div>
      </div>

      <div className="home-point__grid">
        <div className="form-group">
          <label htmlFor="home-city">Місто</label>
          {cities.length > 1 ? (
            <select id="home-city" value={city} onChange={(event) => selectCity(event.target.value)}>
              {cities.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          ) : (
            <input id="home-city" value={city || '—'} readOnly />
          )}
        </div>

        <form className="form-group home-point__address" onSubmit={handleFind}>
          <label htmlFor="home-address">Адреса дому · точка A</label>
          <div className="home-point__row">
            <input
              id="home-address"
              type="text"
              placeholder="Наприклад, вул. Володимира Великого, 20"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
            <button type="submit" className="btn btn--secondary" disabled={busy !== '' || !address.trim()}>
              {busy === 'address' ? 'Шукаємо…' : 'Знайти'}
            </button>
          </div>
        </form>

        <div className="home-point__actions">
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy !== ''}
            onClick={() => run('locate', locate)}
          >
            <svg className="btn__icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11-6.5 11z" />
              <circle cx="12" cy="10" r="2.4" />
            </svg>
            {busy === 'locate' ? 'Визначаємо…' : 'Визначити моє місце'}
          </button>
          {origin && (
            <label className="inline-select">
              Зона
              <select value={radiusKm} onChange={(event) => setRadiusKm(Number(event.target.value))}>
                {RADIUS_OPTIONS.map((value) => <option key={value} value={value}>{formatRadius(value)} км</option>)}
              </select>
            </label>
          )}
          {origin && (
            <button type="button" className="btn btn--outline home-point__done" onClick={() => { setError(''); setEditing(false); }}>Готово</button>
          )}
          {origin && (
            <button type="button" className="btn btn--outline home-point__reset" onClick={handleClear}>
              <svg className="btn__icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
              Скинути точку
            </button>
          )}
        </div>
      </div>

      {error && <p className="home-point__error" role="alert">{error}</p>}
      <p className={statusClass}>
        <span className="home-point__dot" aria-hidden="true" />
        {status}
        {origin && !storesError && !storesLoading && stores.length === 0 ? ' Збільште зону пошуку.' : ''}
        {storesError && (
          <>
            {' '}
            <button type="button" className="btn-text" onClick={reloadStores}>Спробувати ще</button>
          </>
        )}
      </p>
    </div>
  );
}
