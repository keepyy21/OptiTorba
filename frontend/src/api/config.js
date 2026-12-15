// Адреси сервісів. Відносні шляхи обслуговує dev-проксі Vite (vite.config.js),
// у проді їх підставить gateway / nginx.
export const URLS = {
  user: import.meta.env.VITE_USER_SERVICE_URL || '/api/user',
  pricing: import.meta.env.VITE_PRICING_SERVICE_URL || '/api/pricing',
  logistics: import.meta.env.VITE_LOGISTICS_SERVICE_URL || '/api/logistics',
  catalog: import.meta.env.VITE_CATALOG_SERVICE_URL || '/api/catalog',
  optimization: import.meta.env.VITE_OPTIMIZATION_SERVICE_URL || '/api/optimization',
};

// Самодостатня демо-збірка (npm run build:demo): УСЕ, включно з акаунтами й замовленнями, працює у браузері
// без жодного бекенду; дані лежать у localStorage відвідувача. Вмикається лише явною змінною під час збірки.
export const DEMO = import.meta.env.VITE_DEMO_BUILD === 'true';

// Демо-режим: каталог, магазини й ціни беруться з фікстур.
// Автентифікація та замовлення завжди ходять у справжній UserService.
// Вмикається в .env.development.local: VITE_USE_MOCKS=true. Працює ЛИШЕ в dev-сервері (import.meta.env.DEV):
// у production-збірці режим завжди вимкнено, навіть якщо змінну випадково задано (файл фікстур лежить у dist
// окремим чанком, але на нього ніщо не посилається й він ніколи не підвантажується).
export const USE_MOCKS = DEMO || (import.meta.env.DEV && import.meta.env.VITE_USE_MOCKS === 'true');

export const TOKEN_KEY = 'token';
