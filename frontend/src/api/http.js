import { TOKEN_KEY } from './config';
import { authErrorMessage } from '../utils/authErrors';
import { localizeError } from '../utils/httpErrors';

export class ApiError extends Error {
  constructor(message, { status = 0, fields = [], data = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fields = fields;
    this.data = data;
    // машинний код помилки UserService (напр. google_token_invalid), якщо сервер його надіслав
    this.code = data?.code ?? null;
  }
}

const REQUEST_TIMEOUT_MS = 20000;

export const getToken =() => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

let unauthorizedHandler = null;

/** Викликається, коли сервер відповів 401 на запит із токеном (токен протермінований або відкликаний). */
export const setUnauthorizedHandler = (handler) => {
  unauthorizedHandler = handler;
};

// Формати помилок бекенду:
//  - UserService:    ProblemDetail { detail, fields: ['поле', ...], code? }
//  - CatalogService: { detail, errors: [{ field, message }] }
//  - .NET-сервіси:   { title, errors: { Поле: ['повідомлення'] } }
function readError(data, status) {
  let messages = [];
  let fields = Array.isArray(data?.fields) ? data.fields.map(String) : [];

  if (Array.isArray(data?.errors)) {
    messages = data.errors.map((entry) => entry?.message).filter(Boolean);
    if (!fields.length) fields = data.errors.map((entry) => entry?.field).filter(Boolean).map(String);
  } else if (data?.errors && typeof data.errors === 'object') {
    messages = Object.values(data.errors).flat().filter((entry) => typeof entry === 'string');
    if (!fields.length) fields = Object.keys(data.errors);
  }

  // Відомий код помилки, відомий англійський detail і будь-який 5xx мають український текст:
  // англійський текст бекенду в інтерфейс не потрапляє.
  const message = authErrorMessage(data?.code)
    || localizeError(status, data)
    || data?.detail || data?.message || messages[0] || data?.title || 'Щось пішло не так. Спробуйте ще раз.';
  return new ApiError(message, { status, fields, data });
}

/**
 * @param options.auth            надсилати Bearer-токен (за замовчуванням так)
 * @param options.endsSessionOn401  чи вважати 401 ознакою недійсного токена. Вимикається для запитів, де 401
 *                                 означає «невірний пароль» (наприклад, видалення акаунта).
 */
export async function request(url, {
  auth = true, endsSessionOn401 = true, headers, signal, ...options
} = {}) {
  const token = auth ? getToken() : null;
  const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const requestSignal = signal && typeof AbortSignal.any === 'function'
    ? AbortSignal.any([signal, timeoutSignal])
    : (signal ?? timeoutSignal); // старі браузери без AbortSignal.any: лише зовнішнє скасування
  let response;
  try {
    response = await fetch(url, {
      // Без таймауту мовчазний сервер лишав би інтерфейс у вічному «Завантаження...».
      ...options,
      signal: requestSignal,
      headers: {
        // Content-Type лише для запитів із тілом: на GET він змушував би браузер слати зайвий preflight (CORS).
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });
  } catch (err) {
    if (signal?.aborted && !timeoutSignal.aborted) throw err;
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError' || timeoutSignal.aborted) {
      throw new ApiError('Сервер не відповідає. Спробуйте ще раз трохи пізніше.');
    }
    throw new ApiError('Не вдалося зв’язатися із сервером. Перевірте з’єднання.');
  }

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    // Виходимо лише якщо відхилено ПОТОЧНИЙ токен: відповідь на запит зі старим токеном не повинна
    // розлогінювати користувача, який уже встиг увійти знову.
    if (response.status === 401 && endsSessionOn401 && token && token === getToken() && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw readError(data, response.status);
  }
  if (response.status === 204) return null;
  try {
    return await response.json();
  } catch (err) {
    if (signal?.aborted && !timeoutSignal.aborted) throw err;
    // Таймаут під час читання тіла або порожня/не-JSON відповідь: показуємо зрозумілу помилку, а не технічну.
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError' || timeoutSignal.aborted) {
      throw new ApiError('Сервер не відповідає. Спробуйте ще раз трохи пізніше.');
    }
    throw new ApiError('Не вдалося завантажити дані. Спробуйте ще раз.', { status: response.status });
  }
}

export const asList = (value) => {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.content)) return value.content;
  if (Array.isArray(value?.items)) return value.items;
  return [];
};
