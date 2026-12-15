import { useEffect, useRef, useState } from 'react';
import { useShopLocation } from '../context/locationContext';
import Icon from './Icon';

/**
 * Жовтий ярлик із містом у шапці сторінки. Якщо доступно кілька міст,
 * по кліку відкривається список для вибору (Львів, Стрий, Дрогобич тощо).
 */
export default function CityPicker() {
  const { city, cities, selectCity } = useShopLocation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const label = city || 'Місто не обрано';
  if (cities.length < 2) {
    return <span className="page-hero__chip page-hero__chip--tag"><Icon name="pin" size={16} /> {label}</span>;
  }

  const choose = (name) => {
    setOpen(false);
    if (name !== city) selectCity(name);
    buttonRef.current?.focus();
  };

  return (
    <div className="city-picker" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="page-hero__chip page-hero__chip--tag city-picker__button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={`Місто: ${label}. Змінити місто`}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="pin" size={16} />
        {label}
        <svg className="city-picker__chevron" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2.5 4.5L6 8l3.5-3.5" />
        </svg>
      </button>
      {open && (
        <ul className="city-picker__menu" aria-label="Оберіть місто">
          {cities.map((name) => (
            <li key={name}>
              <button
                type="button"
                className={`city-picker__option${name === city ? ' city-picker__option--on' : ''}`}
                aria-current={name === city ? 'true' : undefined}
                onClick={() => choose(name)}
              >
                {name}
                {name === city && <Icon name="check" size={16} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
