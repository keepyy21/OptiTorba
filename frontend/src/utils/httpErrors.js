// Українські тексти для HTTP-помилок усіх сервісів без власного `code`: відомі англійські `detail`, 429 і 5xx.
// Тексти за кодами входу лишаються в authErrors.js.

// Англійські `detail`, які UserService реально відправляє (GlobalExceptionHandler, SecurityConfig,
// JWTAuthenticationFilter, LoginIdentifiers). Внутрішні тексти винятків туди не доходять: handler підміняє їх
// узагальненими, тому «User not found» чи «Order not found» браузер бачить як «Resource not found».
const KNOWN_DETAILS = {
  'Invalid login or password': 'Невірна пошта, телефон чи пароль.',
  'Login identifier is already in use': 'Пошта, логін або телефон уже зайняті іншим акаунтом.',
  'A unique value is already in use': 'Пошта, логін або телефон уже зайняті іншим акаунтом.',
  'Login identifier is ambiguous': 'Цей логін збігається з кількома акаунтами. Увійдіть за поштою або телефоном.',
  'Too many login attempts; retry later': 'Забагато спроб входу. Спробуйте трохи пізніше.',
  'Resource not found': 'Запис не знайдено.',
  'User not found': 'Користувача не знайдено.',
  'Order not found': 'Замовлення не знайдено.',
  'Access is forbidden': 'Немає доступу.',
  'Resource was changed concurrently; retry the operation': 'Дані щойно змінилися. Спробуйте ще раз.',
  'Bearer token is invalid or expired': 'Час входу вийшов. Увійдіть знову.',
  'A valid Bearer token is required': 'Час входу вийшов. Увійдіть знову.',
  'Request validation failed': 'Перевірте введені дані.',
  'Invalid request': 'Перевірте введені дані та спробуйте ще раз.',
};

const HAS_CYRILLIC = /[А-Яа-яІіЇїЄєҐґ]/;

/**
 * Український текст для помилки без власного коду або null, якщо відповідь не впізнано.
 * Спершу статус: для будь-якого 5xx (навіть коли тіла немає, як у HTML-відповіді проксі) англійські
 * «Internal Server Error» чи «Service Unavailable» не показуємо. Деталь, що вже українська, лишаємо.
 */
export function localizeError(status, data) {
  const detail = typeof data?.detail === 'string' ? data.detail : '';
  if (status >= 500) {
    if (HAS_CYRILLIC.test(detail)) return detail;
    return status === 500 ? 'Помилка сервера. Спробуйте пізніше.' : 'Сервіс тимчасово недоступний. Спробуйте пізніше.';
  }
  // відомий detail точніший за загальний текст статусу: 429 при вході має своє формулювання
  if (Object.hasOwn(KNOWN_DETAILS, detail)) return KNOWN_DETAILS[detail];
  if (status !== 429) return null;
  // сервіс міг сам пояснити українською, чому саме забагато (OptimizationService), тоді лишаємо його текст
  return HAS_CYRILLIC.test(detail) ? detail : 'Забагато запитів. Спробуйте трохи пізніше.';
}
