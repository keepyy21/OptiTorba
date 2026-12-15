import { useState } from 'react';
import { formatCount, isByWeight } from '../utils/weight';

/**
 * Рядок «У кошику · ×N» з кнопкою «Прибрати з кошика» в картці товару.
 * Місце під нього зарезервоване завжди (поки товару в кошику немає, рядок лише прихований),
 * тому картка не міняє висоту, а сусідні картки не «тікають» з-під курсора.
 *
 * others: підсумок по інших марках цієї картки («Хуторок ×2»). Якщо обрана марка в кошику не лежить, а інша лежить,
 * показуємо лише його («У кошику: Хуторок ×2»), щоб підсвічена картка не виглядала як помилка.
 */
export default function CardBasketNote({ count, onRemove, others = '', product = null }) {
  // під час згасання (count вже 0) показуємо останню кількість, а не «×0»
  const [shown, setShown] = useState(count);
  if (count > 0 && count !== shown) setShown(count);
  const on = count > 0;

  if (!on && others) {
    return (
      <div className="catalog-card__basket catalog-card__basket--other">
        <span className="catalog-card__basket-text">У кошику: {others}</span>
        {/* невидимий двійник кнопки, щоб висота рядка не відрізнялась від станів «є» і «немає» */}
        <button type="button" className="catalog-card__remove" tabIndex={-1} aria-hidden="true" style={{ visibility: 'hidden' }}>
          Прибрати з кошика
        </button>
      </div>
    );
  }

  return (
    <div className={`catalog-card__basket${on ? '' : ' catalog-card__basket--off'}`} aria-hidden={!on}>
      <span className="catalog-card__basket-text">
        ✓ У кошику · {product && isByWeight(product) ? formatCount(product, shown) : `×${shown}`}
        {on && others ? <span className="catalog-card__basket-more"> · ще: {others}</span> : null}
      </span>
      <button type="button" className="catalog-card__remove" tabIndex={on ? 0 : -1} onClick={onRemove}>
        Прибрати з кошика
      </button>
    </div>
  );
}
