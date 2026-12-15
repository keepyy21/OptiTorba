// Українські тексти для кодів помилок UserService (поле `code` у problem+json).
// Англійський `detail` бекенду в інтерфейс не потрапляє: http.js підставляє текст звідси.
export const AUTH_ERROR_MESSAGES = {
  google_not_configured: 'Вхід через Google тимчасово недоступний.',
  google_unavailable: 'Вхід через Google тимчасово недоступний.',
  google_token_invalid: 'Google не підтвердив вхід. Спробуйте ще раз.',
  google_email_unverified: 'Пошта в Google-акаунті не підтверджена. Підтвердіть її в Google або увійдіть паролем.',
  account_exists_link_required: 'Акаунт з цією поштою вже є. Увійдіть паролем і підключіть Google у профілі.',
  password_required: 'Введіть поточний пароль.',
  google_reauth_stale: 'Підтвердіть дію ще раз через Google.',
  google_already_linked: 'Google уже підключено до цього акаунта.',
  google_linked_elsewhere: 'Цей Google-акаунт уже підключено до іншого користувача.',
  password_required_to_unlink: 'Спершу встановіть пароль, інакше після відключення Google ви не зможете увійти.',
  google_not_linked: 'Google не підключено до цього акаунта.',
  google_account_mismatch: 'Це інший Google-акаунт. Виберіть той, що підключений до профілю.',
};

/** Текст для коду помилки або null, якщо код невідомий. */
export const authErrorMessage = (code) => (code && Object.hasOwn(AUTH_ERROR_MESSAGES, code) ? AUTH_ERROR_MESSAGES[code] : null);

/**
 * Текст помилки для дій через Google. Відомі коди вже перекладено в http.js; решту (429, 400, збій профілю)
 * не показуємо англійським detail бекенду.
 */
export function googleErrorText(error, fallback = 'Не вдалося увійти через Google. Спробуйте ще раз.') {
  if (authErrorMessage(error?.code)) return error.message;
  if (error?.status === 429) return 'Забагато спроб. Спробуйте трохи пізніше.';
  if (!error?.status && error?.message) return error.message; // збій мережі чи таймаут: текст уже український
  return fallback;
}
