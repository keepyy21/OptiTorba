// Шаблони кошиків («збережені списки для повторних покупок») та «Улюблене».
//
// UserService поки не має для цього API (`/orders` — це історія покупок із фіксованими цінами).
// Тому дані зберігаються локально в браузері, окремо для кожного користувача. Контракт функцій
// (асинхронні, повертають прості об'єкти) навмисно повторює майбутній REST-ендпоінт: коли
// Володимир додасть сутність у UserService, достатньо замінити реалізацію цього файлу.
//
// Шаблон: { id, name, description, city, favorite, updatedAt, items: [{ productId, quantity }] }

const templatesKey = (userId) => `templates:v1:${userId}`;
const favoritesKey = (userId) => `favorites:v1:${userId}`;

const read = (key) => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new Error('Не вдалося зберегти зміни на цьому пристрої.');
  }
};

const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`);

const normalizeItems = (items = []) => items
  .filter((item) => item && item.productId && Number(item.quantity) > 0)
  .map((item) => ({ productId: String(item.productId), quantity: Number(item.quantity) }));

export async function listTemplates(userId) {
  return read(templatesKey(userId))
    .filter((template) => template && template.id)
    .sort((left, right) => (Number(right.favorite) - Number(left.favorite))
      || String(right.updatedAt).localeCompare(String(left.updatedAt)));
}

/** Створює шаблон (без id) або оновлює наявний (з id). Повертає збережений шаблон. */
export async function saveTemplate(userId, template) {
  const name = String(template.name || '').trim();
  if (!name) throw new Error('Вкажіть назву кошика.');
  if (name.length > 80) throw new Error('Назва не може бути довшою за 80 символів.');
  const items = normalizeItems(template.items);
  if (items.length === 0) throw new Error('У кошику немає товарів для збереження.');

  const all = read(templatesKey(userId));
  const existing = template.id ? all.find((entry) => entry.id === template.id) : null;
  const saved = {
    id: existing?.id ?? newId(),
    name,
    description: String(template.description ?? existing?.description ?? '').trim().slice(0, 200),
    city: template.city ?? existing?.city ?? '',
    favorite: Boolean(template.favorite ?? existing?.favorite),
    updatedAt: new Date().toISOString(),
    items,
  };
  write(templatesKey(userId), existing ? all.map((entry) => (entry.id === saved.id ? saved : entry)) : [...all, saved]);
  return saved;
}

export async function setTemplateFavorite(userId, id, favorite) {
  const all = read(templatesKey(userId));
  write(templatesKey(userId), all.map((entry) => (entry.id === id ? { ...entry, favorite: Boolean(favorite) } : entry)));
}

export async function deleteTemplate(userId, id) {
  write(templatesKey(userId), read(templatesKey(userId)).filter((entry) => entry.id !== id));
}

/** Прибирає локальні дані користувача (шаблони, улюблене) — наприклад, після видалення акаунта. */
export function clearLocalUserData(userId) {
  try {
    localStorage.removeItem(templatesKey(userId));
    localStorage.removeItem(favoritesKey(userId));
  } catch { /* сховище недоступне */ }
}

// ---------- Улюблені товари ----------

export function readFavoriteProductIds(userId) {
  return new Set(read(favoritesKey(userId)).map(String));
}

export function writeFavoriteProductIds(userId, ids) {
  write(favoritesKey(userId), [...ids]);
}
