export const BASKET_KEY_PREFIX = 'basket:v1:';

/** Рядки збереженого кошика [{ id, count }]; пошкоджені дані ігноруються. */
export function readSavedLines(storageKey) {
  if (!storageKey) return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return Array.isArray(parsed)
      ? parsed.filter((line) => line && typeof line.id === 'string' && Number(line.count) > 0)
        .map((line) => ({ id: line.id, count: Number(line.count) }))
      : [];
  } catch {
    return [];
  }
}

const templateKey = (userId) => `${BASKET_KEY_PREFIX}tpl:${userId}`;

/** Активний шаблон кошика { id, name } або null. */
export function readSavedTemplate(userId) {
  if (!userId) return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(templateKey(userId)) || 'null');
    return parsed && typeof parsed.id === 'string' && typeof parsed.name === 'string' ? { id: parsed.id, name: parsed.name } : null;
  } catch {
    return null;
  }
}

export function writeSavedTemplate(userId, template) {
  if (!userId) return;
  try {
    if (template) localStorage.setItem(templateKey(userId), JSON.stringify({ id: template.id, name: template.name }));
    else localStorage.removeItem(templateKey(userId));
  } catch { /* сховище недоступне */ }
}

/** Видаляє збережені кошики всіх користувачів цього браузера (явний вихід з акаунта). */
export function clearSavedBaskets() {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(BASKET_KEY_PREFIX))
      .forEach((key) => localStorage.removeItem(key));
  } catch { /* сховище недоступне */ }
}
