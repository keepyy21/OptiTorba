import { useSyncExternalStore } from 'react';

/**
 * Ціна пального, грн за літр. UserService цього поля не має, тому воно живе лише в цьому браузері (localStorage)
 * і разом з витратою пального з профілю вмикає вартість дороги в оптимізаторі.
 */
export const FUEL_PRICE_KEY = 'optitorba.fuelPrice';
export const DEFAULT_FUEL_PRICE = 55;
export const MAX_FUEL_PRICE = 1000;
const CHANGE_EVENT = 'optitorba:fuel-price';

export const isValidFuelPrice = (value) => Number.isFinite(value) && value > 0 && value <= MAX_FUEL_PRICE;

export function readFuelPrice() {
  try {
    const raw = localStorage.getItem(FUEL_PRICE_KEY);
    const value = raw === null ? Number.NaN : Number(raw);
    return isValidFuelPrice(value) ? value : DEFAULT_FUEL_PRICE;
  } catch {
    return DEFAULT_FUEL_PRICE; // сховище недоступне (приватне вікно): працюємо зі значенням за замовчуванням
  }
}

/** Зберігає ціну (округлену до копійок); повертає збережене значення, або null, якщо воно некоректне. */
export function saveFuelPrice(value) {
  const rounded = Math.round(Number(value) * 100) / 100;
  if (!isValidFuelPrice(rounded)) return null;
  try {
    localStorage.setItem(FUEL_PRICE_KEY, String(rounded));
  } catch { /* лишається в межах цієї сесії завдяки події нижче лише якщо сховище працює; інакше дефолт */ }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return rounded;
}

const subscribe = (onChange) => {
  const onStorage = (event) => { if (event.key === null || event.key === FUEL_PRICE_KEY) onChange(); };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage); // інші вкладки
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
};

/** Актуальна ціна пального; компоненти перерендерюються, коли її змінили в профілі (у цьому чи іншому вікні). */
export function useFuelPrice() {
  return useSyncExternalStore(subscribe, readFuelPrice, () => DEFAULT_FUEL_PRICE);
}
