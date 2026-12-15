import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBasket } from '../context/basketContext';
import { useShopLocation } from '../context/locationContext';
import {
  formatDistance, formatMoney, formatPriceTime, pluralize, productTitle,
} from '../utils/format';
import { useSmoothHeight } from '../hooks/useSmoothHeight';
import { copyText } from '../utils/clipboard';
import { bestVisitOrder, distanceKm } from '../utils/geo';
import { buildShoppingText } from '../utils/shoppingList';
import { storeLabel } from '../utils/storeLabel';
import { formatCount, isByWeight, unitPriceLabel } from '../utils/weight';

const SHOP_LIMITS = [1, 2, 3];

/**
 * Розподіл кошика між кількома магазинами з найменшою сумою. Вартість дороги входить у розрахунок, коли сервіс її
 * порахував (є точка A і дані про пальне); у розрахунку в браузері чи для гостя вона не враховується.
 */
export default function OptimizerCard() {
  const cardRef = useSmoothHeight();
  const navigate = useNavigate();
  const { chains, origin, city } = useShopLocation();
  const { items, maxShops, setMaxShops, pricing } = useBasket();
  const [copyState, setCopyState] = useState('idle'); // idle | done | error
  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  const analysis = pricing.analysis;
  const combo = analysis?.combo;
  const single = analysis?.single;

  const chainName = (store) => storeLabel(store, chains);
  // Рахуємо за самим розподілом, а не за поточним кошиком: під час перерахунку на екрані ще попередній результат.
  const comboLines = combo ? combo.groups.reduce((sum, group) => sum + group.items.length, 0) : 0;
  const covered = combo?.covered ?? comboLines;
  const comboTotalItems = covered + (combo?.missing.length ?? 0);
  const refreshing = Boolean(combo) && pricing.optimizing;
  const travel = combo?.travelCost ?? null; // грн, null: дорогу не рахували
  const singleAll = single ? single.total + (single.travelCost ?? 0) : null;
  const browserCalc = pricing.optimizationMode === 'fallback' || pricing.optimizationMode === 'guest';

  // Порядок обходу й довжина кожного відрізка (від дому, далі — від попередньої зупинки).
  const stops = [];
  if (combo) {
    const orderedGroups = combo.ordered || (
      origin
        ? bestVisitOrder(origin, combo.groups.map((group) => group.store))
          .map((store) => combo.groups.find((entry) => entry.store.id === store.id))
          .filter(Boolean)
        : combo.groups
    );
    let previous = origin;
    orderedGroups.forEach((group, index) => {
      const leg = previous ? distanceKm(previous, group.store) : null;
      let legLabel = '';
      if (leg !== null) legLabel = index === 0 ? `${formatDistance(leg)} від дому` : `ще ${formatDistance(leg)}`;
      stops.push({ group, legLabel });
      previous = group.store;
    });
  }

  const handleCopy = async () => {
    const text = buildShoppingText({
      city,
      stops: stops.map(({ group, legLabel }) => ({
        name: chainName(group.store),
        address: group.store.address,
        legLabel,
        items: group.items.map((line) => ({
          name: productTitle(line.product),
          count: line.count,
          price: line.price,
          amountText: isByWeight(line.product) ? formatCount(line.product, line.count) : null,
        })),
        total: group.total,
      })),
      total: combo.total,
      singleTotal: singleAll ?? undefined,
      travelCost: travel,
      saved: analysis.savings ? Math.max(0, analysis.savings.amount) : 0,
      missing: combo.missing.map(productTitle),
    });
    try {
      await copyText(text);
      setCopyState('done');
    } catch {
      setCopyState('error');
    }
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopyState('idle'), 2500);
  };

  return (
    <div className="card card--highlight" ref={cardRef}>
      <div className="card-header">
        <h3>
          Оптимізатор кошика
          {browserCalc && <span className="badge-pill" style={{ marginLeft: 8 }} title="Спрощений підбір за цінами товарів без урахування витрат на дорогу">Без урахування дороги</span>}
        </h3>
        <label className="inline-select">
          Магазинів не більше
          <select value={maxShops} onChange={(event) => setMaxShops(Number(event.target.value))}>
            {SHOP_LIMITS.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
      </div>

      {items.length > 0 && pricing.updatedAt && (
        <p className="hint-text price-checked">
          Ціни з сайтів мереж, перевірено {formatPriceTime(pricing.updatedAt)}. Сторінка підтягує нові ціни сама.
        </p>
      )}

      {items.length === 0 ? (
        <p className="hint-text">Додайте товари в кошик, щоб побачити, як найвигідніше їх розподілити по магазинах.</p>
      ) : !combo && pricing.error ? (
        <p className="hint-text">Не вдалося отримати ціни. Спробуйте оновити сторінку пізніше.</p>
      ) : !combo && (pricing.loading || pricing.optimizing) ? (
        <div className="catalog-skeleton" aria-busy="true" aria-label="Шукаємо найкращий розподіл кошика…" />
      ) : !combo ? (
        <p className="hint-text">Для обраних товарів не знайдено доступних пропозицій у вибраних магазинах.</p>
      ) : (
        <div aria-busy={refreshing}>
          <p className="hint-text" style={{ marginBottom: '12px' }}>
            {refreshing ? 'Оновлюємо розподіл… ' : ''}Кожен товар береться там, де він дешевший, у межах {maxShops} {pluralize(maxShops, 'магазину', 'магазинів', 'магазинів')}.
          </p>

          <div className="optimizer-stores">
            {stops.map(({ group, legLabel }) => (
              <div key={group.store.id} className="optimizer-store">
                <h4>{chainName(group.store)}{legLabel ? ` · ${legLabel}` : ''}</h4>
                <p className="optimizer-store__address">{group.store.address}</p>
                <ul>
                  {group.items.map((line) => (
                    <li key={line.product.id}>
                      {productTitle(line.product)} · {formatCount(line.product, line.count)} × {unitPriceLabel(line.product, formatMoney(line.price))}
                    </li>
                  ))}
                </ul>
                <strong>Разом: {formatMoney(group.total)}</strong>
              </div>
            ))}
          </div>

          <div className="optimizer-totals">
            <div>
              <span>Разом у {combo.groups.length} {pluralize(combo.groups.length, 'магазині', 'магазинах', 'магазинах')}</span>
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
            {analysis.savings && (
              <div>
                <span>Економія від {formatMoney(singleAll)}</span>
                <strong className="optimizer-totals__save">
                  {formatMoney(Math.max(0, analysis.savings.amount))} ·{' '}
                  {Math.max(0, analysis.savings.percent).toFixed(1).replace('.', ',')}%
                </strong>
              </div>
            )}
          </div>

          <p className="hint-text" style={{ margin: '10px 0' }}>
            {analysis.savings
              ? `${formatMoney(singleAll)} − ${formatMoney(combo.total + (travel ?? 0))} = ${formatMoney(Math.max(0, analysis.savings.amount))}${travel !== null ? ' (з дорогою)' : ''}. `
              : ''}
            {covered} з {comboTotalItems} {pluralize(comboTotalItems, 'товару', 'товарів', 'товарів')}
            {combo.missing.length ? `, немає в обраних магазинах: ${combo.missing.map(productTitle).join(', ')}` : ', без замін'}.
            {travel === null ? ' Витрати на дорогу не враховані.' : ''}
            {combo.exact === false ? ' Результат наближений (розрахунок обмежено за часом або кількістю магазинів).' : ''}
          </p>

          <div className="optimizer-actions">
            <button className="btn btn--primary" onClick={() => navigate('/route')}>Переглянути маршрут</button>
            <button
              type="button"
              className={`btn btn--outline optimizer-copy${copyState === 'done' ? ' optimizer-copy--done' : ''}`}
              onClick={handleCopy}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {copyState === 'done' ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : (
                  <>
                    <rect x="9" y="9" width="11" height="11" rx="2" />
                    <path d="M5 15V6a2 2 0 0 1 2-2h9" />
                  </>
                )}
              </svg>
              {copyState === 'done' ? 'Скопійовано' : copyState === 'error' ? 'Не вдалося скопіювати' : 'Скопіювати список'}
            </button>
            <span className="sr-only" role="status">{copyState === 'done' ? 'Список скопійовано в буфер обміну' : ''}</span>
          </div>
        </div>
      )}
    </div>
  );
}
