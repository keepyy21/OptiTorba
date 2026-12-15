// Клієнтські перевірки, узгоджені з правилами UserService (CreateUserRequest, PasswordPolicyValidator).
// Спільні для вікна входу/реєстрації і сторінки профілю.

/**
 * Телефон у нормалізованому вигляді. Бекенд приймає `\+?[0-9]{7,15}`, а ми вимагаємо код країни:
 * український номер — рівно `+380` і 9 цифр, номер іншої країни — «+», перша цифра не нуль, 7–15 цифр.
 * Усе, що тут проходить, проходить і на бекенді.
 */
export const PHONE_UA = /^\+380[0-9]{9}$/;
export const PHONE_INTERNATIONAL = /^\+[1-9][0-9]{6,14}$/;
export const PHONE_RULE = 'Телефон: +380XXXXXXXXX або 0XXXXXXXXX; номер іншої країни — з «+» і кодом країни.';

export const PASSWORD_MIN_CHARS = 8;
export const PASSWORD_MAX_BYTES = 72;

export const utf8Bytes = (text) => new TextEncoder().encode(text).length;

/**
 * Прибирає з номера пробіли, дужки й дефіси, щоб «+380 (50) 111-22-33» стало «+380501112233», і зводить
 * українські записи до одного: «0501112233» і «380501112233» стають «+380501112233».
 * Будь-які інші символи не чіпаємо — їх відхилить isValidPhone.
 */
export const normalizePhone = (value) => {
  const compact = String(value ?? '').replace(/[\s()-]/g, '');
  if (/^0[0-9]{9}$/.test(compact)) return `+380${compact.slice(1)}`;
  if (/^380[0-9]{9}$/.test(compact)) return `+${compact}`;
  return compact;
};

/** Чи підійде номер після нормалізації: український `+380` і 9 цифр або міжнародний `+` і 7–15 цифр. */
export const isValidPhone = (value) => {
  const phone = normalizePhone(value);
  return phone.startsWith('+380') ? PHONE_UA.test(phone) : PHONE_INTERNATIONAL.test(phone);
};

/**
 * Пароль: щонайменше 8 символів (кодових точок, як рахує бекенд), не більше 72 байтів у UTF-8 (межа bcrypt)
 * і не лише з пробілів (бекенд вимагає @NotBlank).
 */
export const passwordError = (text, { isNew = false } = {}) => {
  const value = String(text ?? '');
  const label = isNew ? 'Новий пароль' : 'Пароль';
  if (!/\S/.test(value) || [...value].length < PASSWORD_MIN_CHARS) {
    return `${label} має містити щонайменше ${PASSWORD_MIN_CHARS} символів.`;
  }
  if (utf8Bytes(value) > PASSWORD_MAX_BYTES) {
    return `${label} занадто довгий. Скоротіть його.`;
  }
  return null;
};

export const isValidPassword = (text) => passwordError(text) === null;
