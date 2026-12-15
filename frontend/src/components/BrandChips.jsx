import { formatCount } from '../utils/weight';
import { formatMoney } from '../utils/format';

/**
 * Вибір марки товару: ряд кнопок «Хуторок · 56,00 ₴». Кнопки ніколи не вимикаються: марка без цін поруч лише
 * приглушена з підписом «немає поруч», але її можна вибрати (як і зараз для товару без цін).
 * @param limit  скільки марок показати одразу, решта ховається за «Ще +N» (обрана марка завжди видима)
 */
export default function BrandChips({
  variants, activeId, onSelect, countOf, limit = 4, onMore, className = '',
}) {
  const head = variants.slice(0, limit);
  const active = variants.find((variant) => variant.id === activeId);
  const shown = active && !head.includes(active) ? [...head.slice(0, Math.max(limit - 1, 0)), active] : head;
  const more = variants.length - shown.length;
  // якщо цін немає в жодної марки (магазини не завантажені або збій цін), не підписуємо «немає поруч» усім
  const anyPrice = variants.some((variant) => variant.price !== null && variant.price !== undefined);

  return (
    <div className={`brand-pills ${className}`.trim()} role="group" aria-label="Марка">
      {shown.map((variant) => {
        const on = variant.id === activeId;
        const count = countOf ? countOf(variant.id) : 0;
        const hasPrice = variant.price !== null && variant.price !== undefined;
        return (
          <button
            key={variant.id}
            type="button"
            className={`brand-pill${on ? ' brand-pill--active' : ''}${anyPrice && !hasPrice ? ' brand-pill--none' : ''}`}
            aria-pressed={on}
            onClick={() => onSelect(variant.id)}
          >
            <span className="brand-pill__name">{variant.brandName || 'Без марки'}</span>
            {anyPrice && (
              <span className="brand-pill__price">{hasPrice ? formatMoney(variant.price) : 'немає поруч'}</span>
            )}
            {count > 0 && <span className="brand-pill__count" aria-label={`У кошику: ${formatCount(variant, count)}`}>{formatCount(variant, count)}</span>}
          </button>
        );
      })}
      {more > 0 && onMore && (
        <button type="button" className="brand-pill brand-pill--more" onClick={onMore}>Ще +{more}</button>
      )}
    </div>
  );
}
