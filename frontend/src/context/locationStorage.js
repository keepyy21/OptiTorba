// Налаштування місця (точка A, місто, радіус) зберігаються окремо для кожного користувача, а для гостя — під 'anon'.
// Домашня адреса — персональні дані: при виході та видаленні акаунта вона зникає з цього браузера.

const scopeOf = (userId) => userId ?? 'anon';

export const locationKeys = (userId) => ({
  city: `selectedCity:v1:${scopeOf(userId)}`,
  origin: `origin:v1:${scopeOf(userId)}`,
  radius: `radiusKm:v1:${scopeOf(userId)}`,
});

// Старі глобальні ключі (до розділення за користувачами): більше не читаємо, але прибираємо.
const LEGACY_KEYS = ['selectedCity', 'origin:v1', 'radiusKm'];

export const readStorage = (key) => {
  try { return localStorage.getItem(key); } catch { return null; }
};

export const writeStorage = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* сховище недоступне: налаштування діють лише в цій сесії */ }
};

/** Стирає місце користувача (і застарілі глобальні ключі) з цього браузера. */
export function clearLocationData(userId) {
  const keys = locationKeys(userId);
  [keys.city, keys.origin, keys.radius, ...LEGACY_KEYS].forEach((key) => writeStorage(key, null));
}
