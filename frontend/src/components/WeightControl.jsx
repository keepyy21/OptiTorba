import { useLayoutEffect, useRef, useState } from 'react';
import { formatMoney } from '../utils/format';
import { MAX_COUNT, formatCount, lineTotal, minCount, parseAmount, roundCount, stepOf } from '../utils/weight';

const PRESETS = [0.25, 0.5, 1];

/**
 * Скільки взяти товару на вагу: кнопки на 100 г, поле з довільною кількістю («350», «0,5 кг») і ціна за обрану кількість.
 * Керований: значення (кг) і зміни приходять ззовні (локальний вибір на картці або кількість у кошику).
 */
export default function WeightControl({ product, value, onChange, price, presets = false, compact = false, label }) {
  const [draft, setDraft] = useState(null); // текст, поки користувач друкує
  const cancelled = useRef(false); // Escape: blur не повинен застосувати набране
  const inputRef = useRef(null);
  const selectOnDraft = useRef(false); // фокус: виділити «1000» після того, як React підставить його замість «1 кг»
  const mouseFocus = useRef(false); // фокус кліком: mouseup після фокусу не повинен зняти виділення
  const shown = draft ?? formatCount(product, value);

  // Виділення в onFocus стосувалося б старого тексту «1 кг», а заміна value на «1000» його скидає,
  // і набране дописувалося до «1000» (0,125 → 100,125 кг). Тому виділяємо вже новий текст.
  useLayoutEffect(() => {
    if (draft !== null && selectOnDraft.current) {
      selectOnDraft.current = false;
      inputRef.current?.select();
    }
  }, [draft]);

  const commit = () => {
    if (draft === null) return;
    if (cancelled.current) {
      cancelled.current = false;
      setDraft(null);
      return;
    }
    const parsed = parseAmount(draft);
    setDraft(null);
    if (parsed !== null && parsed !== value) onChange(parsed);
  };
  const step = (direction) => {
    const next = roundCount(value + direction * stepOf(product));
    onChange(Math.min(MAX_COUNT, Math.max(minCount(product), next)));
  };

  return (
    <div className={`weight-control${compact ? ' weight-control--compact' : ''}`} role="group" aria-label={label || `Кількість: ${product.name}`}>
      {presets && (
        <div className="weight-control__presets">
          {PRESETS.map((kg) => (
            <button
              key={kg}
              type="button"
              className={`weight-chip${value === kg ? ' weight-chip--on' : ''}`}
              onClick={() => onChange(kg)}
            >
              {formatCount(product, kg)}
            </button>
          ))}
        </div>
      )}
      <div className="weight-control__row">
        <button type="button" className="qty-btn" aria-label="Менше на 100 г" disabled={value <= minCount(product)} onClick={() => step(-1)}>−</button>
        <input
          className="weight-control__input"
          inputMode="decimal"
          aria-label="Кількість у грамах або кілограмах"
          ref={inputRef}
          value={shown}
          onMouseDown={(event) => { mouseFocus.current = document.activeElement !== event.currentTarget; }}
          onMouseUp={(event) => {
            if (mouseFocus.current) { mouseFocus.current = false; event.preventDefault(); }
          }}
          onFocus={() => { selectOnDraft.current = true; setDraft(String(Math.round(value * 1000))); }}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') { cancelled.current = true; event.currentTarget.blur(); }
          }}
        />
        <button type="button" className="qty-btn" aria-label="Більше на 100 г" onClick={() => step(1)}>+</button>
        {price !== null && price !== undefined && (
          <span className="weight-control__sum" aria-live="polite">≈ {formatMoney(lineTotal(price, value))}</span>
        )}
      </div>
    </div>
  );
}
