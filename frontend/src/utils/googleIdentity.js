// Google Identity Services (кнопка «Увійти через Google»).
// Скрипт GIS вантажиться лише тоді, коли на сторінці з'являється кнопка, і лише якщо задано Client ID.
// У демо-збірці Google вимкнено: бекенду, який перевірив би токен, там немає.
import { DEMO } from '../api/config';

export const GOOGLE_CLIENT_ID = DEMO ? '' : (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

export const googleEnabled = () => Boolean(GOOGLE_CLIENT_ID);

const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

let loading = null; // проміс завантаження скрипта; після помилки скидається, щоб наступна кнопка спробувала знову
let initialized = false;
let activeHandler = null; // обробник кнопки, що зараз змонтована

const identityApi = () => window.google?.accounts?.id ?? null;

function loadScript() {
  if (identityApi()) return Promise.resolve(identityApi());
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SCRIPT_SRC;
      script.async = true;
      const fail = () => {
        script.remove();
        loading = null;
        reject(new Error('Не вдалося завантажити вхід через Google.'));
      };
      script.onload = () => (identityApi() ? resolve(identityApi()) : fail());
      script.onerror = fail;
      document.head.appendChild(script);
    });
  }
  return loading;
}

/**
 * Завантажує GIS і один раз ініціалізує його. Відповідь Google (ID-токен) отримує той обробник,
 * що зареєстрований через setCredentialHandler: initialize можна викликати лише раз на сторінку.
 */
export async function loadGoogleIdentity() {
  if (!googleEnabled()) throw new Error('Вхід через Google вимкнено.');
  const id = await loadScript();
  if (!initialized) {
    id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      ux_mode: 'popup',
      callback: (response) => {
        if (response?.credential && activeHandler) activeHandler(response.credential);
      },
    });
    initialized = true;
  }
  return id;
}

/** Робить обробник активним; повертає функцію, що знімає його (якщо його ще не замінив інший). */
export function setCredentialHandler(handler) {
  activeHandler = handler;
  return () => {
    if (activeHandler === handler) activeHandler = null;
  };
}
