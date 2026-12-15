import { DEMO, URLS } from './config';
import { ApiError, request } from './http';

// UserService працює завжди зі справжнім бекендом, навіть у режимі моків.
// Єдиний виняток — самодостатня демо-збірка (DEMO): там акаунти й замовлення емулюються в браузері.
const demo = () => import('./mock/demoUser.js');

export const register = async (data) => (DEMO ? (await demo()).register(data) : request(`${URLS.user}/users`, {
  method: 'POST',
  auth: false,
  body: JSON.stringify(data),
}));

export const login = async (data) => (DEMO ? (await demo()).login(data) : request(`${URLS.user}/users/login`, {
  method: 'POST',
  auth: false,
  body: JSON.stringify(data),
}));

export const getProfile = async () => (DEMO ? (await demo()).getProfile() : request(`${URLS.user}/users/me`));

/**
 * Часткове оновлення профілю: надсилаємо лише змінені поля (бекенд відхиляє null).
 * Дозволені ключі: newName, newEmail, newPhoneNumber, newAddress, newCarFuelConsumption,
 * newMaxDistanceOnFoot, newMaxShops, newPassword. Повертає оновлений профіль.
 */
export const updateProfile = async (patch) => (DEMO ? (await demo()).updateProfile(patch) : request(`${URLS.user}/users/me`, {
  method: 'PATCH',
  body: JSON.stringify(patch),
}));

/**
 * Видаляє акаунт. credentials — рівно одне з двох: { password } або { googleIdToken }
 * (свіжий вхід у прив'язаний Google; для акаунта без пароля).
 */
export const deleteAccount = async (credentials) => (DEMO
  // у демо Google вимкнено, мок перевіряє лише пароль-рядок
  ? (await demo()).deleteAccount(credentials?.password)
  : request(`${URLS.user}/users`, {
    method: 'DELETE',
    endsSessionOn401: false, // 401 тут означає «невірний пароль» або «не той Google-акаунт», а не «недійсний токен»
    body: JSON.stringify(credentials?.googleIdToken
      ? { googleIdToken: credentials.googleIdToken }
      : { password: credentials?.password }),
  }));

// ---------- Вхід через Google ----------
// У демо-збірці Google вимкнено (googleIdentity.js), тож ці запити там не викликаються.
const googleDisabledInDemo = () => Promise.reject(new ApiError('Вхід через Google у демо недоступний.', { status: 503 }));

/** Вхід або реєстрація за ID-токеном Google. Повертає { token, tokenType }. */
export const loginWithGoogle = async (idToken) => (DEMO ? googleDisabledInDemo() : request(`${URLS.user}/users/oauth/google`, {
  method: 'POST',
  auth: false,
  body: JSON.stringify({ idToken }),
}));

/** Підключає Google до поточного акаунта; password обов'язковий, якщо в акаунта є пароль. Повертає профіль. */
export const linkGoogle = async ({ idToken, password }) => (DEMO ? googleDisabledInDemo() : request(`${URLS.user}/users/me/oauth/google`, {
  method: 'POST',
  endsSessionOn401: false, // 401 означає хибний пароль або застарілий вхід у Google
  body: JSON.stringify(password ? { idToken, password } : { idToken }),
}));

/** Відключає Google від акаунта; потрібен пароль. */
export const unlinkGoogle = async ({ password }) => (DEMO ? googleDisabledInDemo() : request(`${URLS.user}/users/me/oauth/google`, {
  method: 'DELETE',
  endsSessionOn401: false, // 401 тут означає хибний пароль
  body: JSON.stringify({ password }),
}));

export const getSavedBaskets = async (page = 0, size = 20) => (DEMO
  ? (await demo()).getSavedBaskets(page, size)
  : request(`${URLS.user}/orders?page=${page}&size=${size}`));

export const getSavedBasketById = async (id) => (DEMO
  ? (await demo()).getSavedBasketById(id)
  : request(`${URLS.user}/orders/${encodeURIComponent(id)}`));

export const createOrder = async (order) => (DEMO ? (await demo()).createOrder(order) : request(`${URLS.user}/orders`, {
  method: 'POST',
  body: JSON.stringify(order),
}));
