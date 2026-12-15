const EVENT = 'optitorba:toast';

/** Показує коротке сповіщення в куті сторінки (замість браузерного alert). kind: 'info' | 'success' | 'error'. */
export function notify(message, kind = 'info') {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { message: String(message), kind: ['success', 'error'].includes(kind) ? kind : 'info' } }));
}

export const TOAST_EVENT = EVENT;
