import { useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBasket } from '../context/basketContext';
import ItemIcon from './ItemIcon';
import { formatMoney, pluralize, productSubtitle, productTitle } from '../utils/format';
import { enterRowAnimated, removeRowAnimated } from '../utils/rowAnimation';
import QtyValue from './QtyValue';
import SaveTemplateModal from './SaveTemplateModal';
import SmoothHeight from './SmoothHeight';
import WeightControl from './WeightControl';
import { isByWeight } from '../utils/weight';
import { useNarrow } from '../hooks/useNarrow';

/**
 * Компактний кошик збоку каталогу: склад, кількості й оцінка суми в одному магазині.
 * ref: { element() — вузол кошика, open() — розкрити згорнутий кошик } для нижньої панелі каталогу.
 */
export default function MiniBasket({ ref }) {
  const navigate = useNavigate();
  const { items, totalUnits, updateCount, setCount, remove, pricing, activeTemplate } = useBasket();
  const [saving, setSaving] = useState(false);
  const narrow = useNarrow();
  const [open, setOpen] = useState(false);
  const collapsed = narrow && !open;

  const asideRef = useRef(null);
  // нижня панель каталогу розкриває кошик і стежить, чи він на екрані
  useImperativeHandle(ref, () => ({
    element: () => asideRef.current,
    open: () => setOpen(true),
  }), []);
  const single = pricing.analysis?.single;

  // Новий товар з'являється плавно (а не різко): анімуємо єдиний щойно доданий рядок.
  const bodyRef = useRef(null);
  const knownIds = useRef(null);
  useLayoutEffect(() => {
    const ids = items.map((item) => String(item.product.id));
    const previous = knownIds.current;
    knownIds.current = new Set(ids);
    if (!previous) return;
    const added = ids.filter((id) => !previous.has(id));
    if (added.length !== 1) return;
    enterRowAnimated(bodyRef.current?.querySelector(`[data-row-id="${CSS.escape(added[0])}"]`));
  }, [items]);

  let totalLine = 'Додайте товари, щоб побачити суму';
  if (items.length > 0) {
    if (pricing.loading) totalLine = 'Рахуємо ціни…';
    else if (pricing.error) totalLine = 'Ціни недоступні';
    else if (single) totalLine = `В одному магазині, від ${formatMoney(single.total)}`;
    else totalLine = 'Немає повного кошика в одному магазині';
  }

  return (
    <aside ref={asideRef} className={`card mini-basket${collapsed ? ' mini-basket--collapsed' : ''}`} aria-label="Мій кошик">
      {narrow ? (
        <h3>
          <button type="button" className="mini-basket__toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
            <span>Мій кошик</span>
            <span className="mini-basket__summary">
              {items.length === 0
                ? 'порожній'
                : `${items.length} ${pluralize(items.length, 'товар', 'товари', 'товарів')}${single ? ` · від ${formatMoney(single.total)}` : ''}`}
            </span>
            <svg className="mini-basket__chevron" viewBox="0 0 12 12" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2.5 4.5L6 8l3.5-3.5" />
            </svg>
          </button>
        </h3>
      ) : (
        <h3>Мій кошик</h3>
      )}
      <div className="mini-basket__body" ref={bodyRef}>
      <p className="mini-basket__meta">
        {activeTemplate ? `«${activeTemplate.name}» · ` : ''}
        {items.length} {pluralize(items.length, 'товар', 'товари', 'товарів')} · {totalUnits}{' '}
        {pluralize(totalUnits, 'одиниця', 'одиниці', 'одиниць')}
      </p>

      <div className="mini-basket__empty" data-hidden={items.length > 0} aria-hidden={items.length > 0}>
        <div className="mini-basket__empty-inner">
          <div className="empty-state">Кошик порожній</div>
        </div>
      </div>

      {items.length > 0 && (
        <div className="cart-list">
          {items.map(({ product, count }) => (
            <div key={product.id} className={`cart-row${isByWeight(product) ? ' cart-row--weight' : ''}`} data-row-id={product.id}>
              <div>
                <div className="cart-item-title"><ItemIcon variant="inline" name={product.name} category={product.categoryName} imageUrl={product.imageUrl} /> {productTitle(product)}</div>
                <div className="cart-item-price">{productSubtitle(product)}</div>
              </div>
              <div className="cart-controls">
                {isByWeight(product) ? (
                  <WeightControl
                    product={product}
                    value={count}
                    onChange={(kg) => setCount(product.id, kg)}
                    price={pricing.bestPrices.get(String(product.id)) ?? null}
                    compact
                  />
                ) : (
                  <>
                    <button
                      className="qty-btn"
                      aria-label={count > 1 ? 'Менше' : 'Прибрати з кошика'}
                      onClick={(event) => (count > 1 ? updateCount(product.id, -1) : removeRowAnimated(event, () => remove(product.id)))}
                    >
                      -
                    </button>
                    <QtyValue value={count} />
                    <button className="qty-btn" aria-label="Більше" onClick={() => updateCount(product.id, 1)}>+</button>
                  </>
                )}
                <button className="remove-btn" aria-label="Видалити з кошика" onClick={(event) => removeRowAnimated(event, () => remove(product.id))}>✕</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <SmoothHeight className="mini-basket__total">{totalLine}</SmoothHeight>
      <button
        className="btn btn--primary btn--full"
        disabled={items.length === 0}
        onClick={() => navigate('/cabinet')}
      >
        Порівняти кошик
      </button>
      <button
        className="btn btn--outline btn--full"

        disabled={items.length === 0}
        onClick={() => setSaving(true)}
      >
        Зберегти як шаблон
      </button>
      </div>
      {saving && <SaveTemplateModal onClose={() => setSaving(false)} />}
    </aside>
  );
}
