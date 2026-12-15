import { useState } from 'react';
import BrandChips from './BrandChips';
import CardBasketNote from './CardBasketNote';
import QtyValue from './QtyValue';
import WeightControl from './WeightControl';
import ItemIcon from './ItemIcon';
import { formatMoney, productSubtitle } from '../utils/format';
import { formatCount, isByWeight } from '../utils/weight';

const MAX_CHIPS = 4;

/**
 * Картка каталогу: один товар, а якщо в нього кілька марок, то ще й вибір марки (чіпси).
 * Усі дії (додати, кількість, улюблене) стосуються обраної марки — `active`.
 */
export default function CatalogCard({
  group, active, categoryName, countOf, user, favorites, flash, leaving,
  onSelectVariant, onOpen, onAdd, onChangeCount, onSetCount, onRemove,
}) {
  const product = active;
  const count = countOf(product.id);
  const byWeight = isByWeight(product);
  // скільки додати, поки товару ще немає в кошику (кг); у кошику кількість редагується прямо тут
  const [pending, setPending] = useState(1);
  const others = group.variants
    .filter((variant) => variant.id !== product.id)
    .map((variant) => ({ variant, count: countOf(variant.id) }))
    .filter((entry) => entry.count > 0);
  const othersText = others.map(({ variant, count: n }) => `${variant.brandName || 'без марки'} ${isByWeight(variant) ? formatCount(variant, n) : `×${n}`}`).join(', ');
  const multiBrand = group.variants.length > 1;
  const isFlashed = flash?.id === product.id;
  const isLeaving = leaving.has(product.id);
  const className = [
    'catalog-card',
    // «в кошику» (і сховане на телефоні «+ Додати») лише коли в кошику саме обрана марка;
    // якщо лежить інша марка, картка лише підсвічена, а «+ Додати» лишається
    count > 0 ? 'catalog-card--in-basket' : (others.length > 0 ? 'catalog-card--other-in-basket' : ''),
    isFlashed ? (flash.kind === 'added' ? 'catalog-card--fresh' : 'catalog-card--returned') : '',
    isLeaving ? 'catalog-card--leaving' : '',
  ].filter(Boolean).join(' ');
  // Одна марка: показуємо її в підписі; кілька: марка видна на чіпсах
  const subtitle = [productSubtitle(product), multiBrand ? '' : product.brandName].filter(Boolean).join(' · ');

  return (
    <div inert={isLeaving} className={className}>
      <div className="catalog-card__info">
        <span className={`catalog-card__emoji${product.imageUrl ? ' catalog-card__emoji--photo' : ''}`} aria-hidden="true">
          <ItemIcon name={group.name} category={categoryName} imageUrl={product.imageUrl} />
        </span>
        <div>
          <h4 role="heading" aria-level="3">
            <button type="button" className="link-button" onClick={onOpen}>{group.name}</button>
          </h4>
          <p className="catalog-card__sub">{subtitle}</p>
        </div>
      </div>

      {multiBrand && (
        <BrandChips
          variants={group.variants}
          activeId={product.id}
          onSelect={onSelectVariant}
          countOf={countOf}
          limit={MAX_CHIPS}
          onMore={onOpen}
        />
      )}

      <div className="catalog-card__row">
        <div className={`catalog-card__price${product.price === null ? ' catalog-card__price--none' : ''}`}>
          {product.price !== null
            ? `Від ${formatMoney(product.price)}${byWeight ? ' за кг' : ''}`
            : 'Ціна ще не надійшла'}
        </div>
        <div className="catalog-card__actions">
          {user && (
            <button
              type="button"
              className={`star-button ${favorites.ids.has(product.id) ? 'star-button--on' : ''}`}
              aria-label={favorites.ids.has(product.id) ? 'Прибрати з улюбленого' : 'Додати в улюблене'}
              aria-pressed={favorites.ids.has(product.id)}
              onClick={() => favorites.toggle(product.id)}
            >
              {favorites.ids.has(product.id) ? '★' : '☆'}
            </button>
          )}
          {!byWeight && count > 0 && (
            <div className="catalog-card__stepper" role="group" aria-label={`Кількість: ${product.name}`}>
              <button
                type="button"
                className="qty-btn"
                aria-label={count > 1 ? 'Менше' : 'Прибрати з кошика'}
                onClick={() => (count > 1 ? onChangeCount(product.id, -1) : onRemove(product.id))}
              >
                −
              </button>
              <QtyValue value={count} aria-live="polite" />
              <button type="button" className="qty-btn" aria-label="Більше" onClick={() => onChangeCount(product.id, 1)}>+</button>
            </div>
          )}
          <button className="btn btn--outline catalog-card__add" onClick={() => onAdd(product, byWeight ? pending : 1)}>+ Додати</button>
        </div>
      </div>
      {byWeight && product.price !== null && (
        <div className="catalog-card__weight">
          <WeightControl
            product={product}
            value={count > 0 ? count : pending}
            onChange={(kg) => (count > 0 ? onSetCount(product.id, kg) : setPending(kg))}
            price={product.price}
            presets={count === 0}
            compact
          />
        </div>
      )}
      <CardBasketNote count={count} others={othersText} product={product} onRemove={() => onRemove(product.id)} />
    </div>
  );
}
