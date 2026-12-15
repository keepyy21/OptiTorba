import { formatCount } from '../utils/weight';
import { useEffect, useState } from 'react';
import BrandChips from './BrandChips';
import ItemIcon from './ItemIcon';
import { useShopLocation } from '../context/locationContext';
import { formatMoney, productSubtitle, productTitle } from '../utils/format';
import { storeLabel } from '../utils/storeLabel';

/**
 * Картка товару: опис, характеристики та ціни у магазинах міста.
 * variants: усі марки цього товару (якщо їх кілька, угорі є перемикач); product: обрана марка.
 */
// Магазинів може бути сотні: спершу показуємо найдешевші, решту за кнопкою.
const TOP_ROWS = 8;

export default function ProductDetails({
  product, variants = [], onSelectVariant, countOf, inBasketCount, isFavorite, onToggleFavorite, onAdd, onClose,
}) {
  const { stores, chains } = useShopLocation();
  // розкриття прив'язане до марки: при перемиканні марки список знову згортається
  const [expandedFor, setExpandedFor] = useState(null);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rows = (product.priceOffers || []).map((offer) => {
    const store = stores.find((entry) => entry.id === offer.storeId);
    return {
      id: `${offer.storeId}-${offer.mappingId}`,
      chain: store ? storeLabel(store, chains) : 'Мережа',
      address: store ? store.address : '',
      price: Number(offer.price),
    };
  });

  const expanded = expandedFor === product.id;
  const shownRows = expanded ? rows : rows.slice(0, TOP_ROWS);

  return (
    <div className="modal-overlay modal-overlay--sheet" onClick={onClose}>
      <div
        className="modal-content product-details"
        role="dialog"
        aria-modal="true"
        aria-label={productTitle(product)}
        onClick={(event) => event.stopPropagation()}
      >
        <button className="modal-close" aria-label="Закрити" onClick={onClose}>✕</button>

        <div className="product-details__body">
        {product.imageUrl && (
          <div className="product-details__photo">
            <ItemIcon name={product.name} category={product.categoryName} imageUrl={product.imageUrl} variant="large" />
          </div>
        )}
        <h3>{product.name}</h3>
        <p className="product-details__sub">{productSubtitle(product)}</p>
        {variants.length > 1 && onSelectVariant && (
          <BrandChips
            className="brand-pills--details"
            variants={variants}
            activeId={product.id}
            onSelect={onSelectVariant}
            countOf={countOf}
            limit={variants.length}
          />
        )}
        <div className="product-details__tags">
          {product.categoryName && <span className="category-badge">{product.categoryName}</span>}
          {product.brandName && <span className="category-badge category-badge--brand">Бренд: {product.brandName}</span>}
        </div>
        {product.gtin && <p className="product-details__gtin">Штрихкод: {product.gtin}</p>}

        <h4>Ціни в магазинах</h4>
        {rows.length === 0 ? (
          <p className="hint-text">Ціни для цього товару в магазинах міста ще не надійшли.</p>
        ) : (
          <table className="price-table">
            <tbody>
              {shownRows.map((row, index) => (
                <tr key={row.id} className={index === 0 ? 'price-table__best' : ''}>
                  <td>{row.chain}</td>
                  <td className="price-table__address">{row.address}</td>
                  <td className="price-table__price">{formatMoney(row.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows.length > TOP_ROWS && (
          <button
            type="button"
            className="btn-text product-details__more"
            aria-expanded={expanded}
            onClick={() => setExpandedFor(expanded ? null : product.id)}
          >
            {expanded ? 'Показати найдешевші' : `Показати всі магазини (${rows.length})`}
          </button>
        )}

        </div>

        <div className="product-details__actions">
        <button className="btn btn--primary btn--full" onClick={() => onAdd(product)}>
          {inBasketCount > 0 ? `Додати ще (у кошику: ${formatCount(product, inBasketCount)})` : `+ Додати до кошика${variants.length > 1 && product.brandName ? ` (${product.brandName})` : ''}`}
        </button>
        {isFavorite !== null && isFavorite !== undefined && (
          <button className="btn btn--outline btn--full" aria-pressed={isFavorite} onClick={onToggleFavorite}>
            {isFavorite ? '★ В улюбленому' : '☆ Додати в улюблене'}
          </button>
        )}
        </div>
      </div>
    </div>
  );
}
