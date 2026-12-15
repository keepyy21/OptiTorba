// Демо-версія UserService: акаунти, профіль і замовлення живуть у localStorage цього браузера.
// Використовується ЛИШЕ в демо-збірці (VITE_DEMO_BUILD=true), коли справжнього бекенду немає.
// Паролі зберігаються відкритим текстом, бо це локальна демонстрація, а не безпечне сховище.
import { ApiError, getToken } from '../http';

const USERS_KEY = 'demo:users:v1';
const ordersKey = (userId) => `demo:orders:v1:${userId}`;
const delay = (ms = 180) => new Promise((resolve) => { setTimeout(resolve, ms); });

const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* сховище недоступне: дані живуть до перезавантаження */ }
};

const newId = () => (globalThis.crypto?.randomUUID?.() ?? `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
const digits = (value) => String(value || '').replace(/\D/g, '');
const utf8Bytes = (text) => new TextEncoder().encode(text).length;

const invalid = (message, fields = []) => new ApiError(message, { status: 400, fields });
const conflict = (message, fields = []) => new ApiError(message, { status: 409, fields });
const unauthorized = (message) => new ApiError(message, { status: 401 });

const publicProfile = (user) => ({
  id: user.id,
  name: user.name,
  username: user.username,
  email: user.email,
  phoneNumber: user.phoneNumber,
  address: user.address || '',
  carFuelConsumption: user.carFuelConsumption ?? null,
  maxShops: user.maxShops ?? null,
  maxDistanceOnFoot: user.maxDistanceOnFoot ?? null,
});

const tokenFor = (user) => `demo.${user.id}.${user.tokenVersion}`;

/** Користувач за поточним токеном; 401, якщо токен чужий або застарів (як при зміні пароля на справжньому бекенді). */
function currentUser() {
  const token = getToken() || '';
  const [prefix, id, version] = token.split('.');
  const user = prefix === 'demo' ? read(USERS_KEY, []).find((entry) => entry.id === id) : null;
  if (!user || String(user.tokenVersion) !== version) throw unauthorized('Bearer token is invalid or expired');
  return user;
}

const saveUser = (user) => write(USERS_KEY, read(USERS_KEY, []).map((entry) => (entry.id === user.id ? user : entry)));

function checkEmailPhonePassword({ email, phoneNumber, password }, users, selfId = null) {
  if (email !== undefined) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalid('Некоректна електронна пошта', ['email']);
    if (users.some((entry) => entry.id !== selfId && entry.email.toLowerCase() === email.toLowerCase())) {
      throw conflict('Користувач із такою поштою вже існує', ['email']);
    }
  }
  if (phoneNumber !== undefined && phoneNumber !== '') {
    const length = digits(phoneNumber).length;
    if (length < 7 || length > 15) throw invalid('Телефон: від 7 до 15 цифр', ['phoneNumber']);
    if (users.some((entry) => entry.id !== selfId && digits(entry.phoneNumber) === digits(phoneNumber))) {
      throw conflict('Користувач із таким телефоном вже існує', ['phoneNumber']);
    }
  }
  if (password !== undefined) {
    if (!/\S/.test(password) || [...password].length < 8) {
      throw invalid('Пароль має містити щонайменше 8 символів', ['password']);
    }
    if (utf8Bytes(password) > 72) {
      throw invalid('Пароль занадто довгий. Скоротіть його', ['password']);
    }
  }
}

export async function register(data) {
  await delay();
  const users = read(USERS_KEY, []);
  const name = String(data.name || '').trim();
  if (!name) throw invalid('Вкажіть ім’я', ['name']);
  const email = String(data.email || '').trim();
  const phoneNumber = String(data.phoneNumber || '').trim();
  checkEmailPhonePassword({ email, phoneNumber, password: String(data.password ?? '') }, users);
  const user = {
    id: newId(),
    name,
    username: data.username || email.split('@')[0],
    email,
    phoneNumber,
    password: data.password,
    address: '',
    carFuelConsumption: null,
    maxShops: null,
    maxDistanceOnFoot: null,
    tokenVersion: 1,
  };
  write(USERS_KEY, [...users, user]);
  return publicProfile(user);
}

export async function login({ login: loginValue, password }) {
  await delay();
  const needle = String(loginValue || '').trim().toLowerCase();
  const user = read(USERS_KEY, []).find((entry) => entry.email.toLowerCase() === needle
    || (digits(needle) && digits(entry.phoneNumber) === digits(needle)));
  if (!user || user.password !== password) throw unauthorized('Невірний логін або пароль');
  return { token: tokenFor(user) };
}

export async function getProfile() {
  await delay(80);
  return publicProfile(currentUser());
}

const intIn = (value, min, max, field, label) => {
  if (!Number.isInteger(value) || value < min || value > max) throw invalid(`${label}: ціле число від ${min} до ${max}`, [field]);
  return value;
};

export async function updateProfile(patch) {
  await delay();
  const user = { ...currentUser() };
  const users = read(USERS_KEY, []);
  if ('newEmail' in patch || 'newPhoneNumber' in patch || 'newPassword' in patch) {
    checkEmailPhonePassword({ email: patch.newEmail, phoneNumber: patch.newPhoneNumber, password: patch.newPassword }, users, user.id);
  }
  if (patch.newName !== undefined) {
    if (!String(patch.newName).trim()) throw invalid('Вкажіть ім’я', ['newName']);
    user.name = String(patch.newName).trim();
  }
  if (patch.newEmail !== undefined) user.email = patch.newEmail;
  if (patch.newPhoneNumber !== undefined) user.phoneNumber = patch.newPhoneNumber;
  if (patch.newAddress !== undefined) user.address = patch.newAddress;
  if (patch.newCarFuelConsumption !== undefined) user.carFuelConsumption = intIn(patch.newCarFuelConsumption, 0, 100, 'newCarFuelConsumption', 'Витрата палива');
  if (patch.newMaxDistanceOnFoot !== undefined) user.maxDistanceOnFoot = intIn(patch.newMaxDistanceOnFoot, 0, 100000, 'newMaxDistanceOnFoot', 'Піша дистанція');
  if (patch.newMaxShops !== undefined) user.maxShops = intIn(patch.newMaxShops, 1, 100, 'newMaxShops', 'Кількість магазинів');
  if (patch.newPassword !== undefined) {
    user.password = patch.newPassword;
    user.tokenVersion += 1; // старі токени більше не діють
  }
  saveUser(user);
  return publicProfile(user);
}

export async function deleteAccount(password) {
  await delay();
  const user = currentUser();
  if (user.password !== password) throw unauthorized('Невірний логін або пароль');
  write(USERS_KEY, read(USERS_KEY, []).filter((entry) => entry.id !== user.id));
  try { localStorage.removeItem(ordersKey(user.id)); } catch { /* сховище недоступне */ }
  return null;
}

// ---------- Історія покупок ----------
export async function getSavedBaskets(page = 0, size = 20) {
  await delay();
  const user = currentUser();
  const all = [...read(ordersKey(user.id), [])].sort((left, right) => String(right.purchaseTime).localeCompare(String(left.purchaseTime)));
  return {
    content: all.slice(page * size, page * size + size),
    page,
    size,
    totalElements: all.length,
    totalPages: Math.ceil(all.length / size),
  };
}

export async function getSavedBasketById(id) {
  await delay(80);
  const order = read(ordersKey(currentUser().id), []).find((entry) => entry.id === id);
  if (!order) throw new ApiError('Замовлення не знайдено', { status: 404 });
  return order;
}

export async function createOrder(order) {
  await delay();
  const user = currentUser();
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length === 0) throw invalid('У замовленні немає товарів', ['items']);
  if (items.some((item) => !(Number(item.quantity) > 0) || !(Number(item.buyPrice) > 0))) {
    throw invalid('Кількість і ціна мають бути додатними', ['items']);
  }
  const saved = {
    id: newId(),
    purchaseTime: new Date().toISOString(),
    items: items.map((item) => ({ productId: item.productId, quantity: Number(item.quantity), buyPrice: Number(item.buyPrice) })),
  };
  write(ordersKey(user.id), [...read(ordersKey(user.id), []), saved]);
  return saved;
}
