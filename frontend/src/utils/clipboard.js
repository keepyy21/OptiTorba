/** Копіює текст у буфер обміну; на небезпечному контексті (http, file://) використовує запасний спосіб. */
export async function copyText(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // нижче спробуємо запасний спосіб
    }
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '-1000px';
  document.body.appendChild(area);
  area.select();
  try {
    if (!document.execCommand('copy')) throw new Error('Копіювання не підтримується.');
  } finally {
    document.body.removeChild(area);
  }
}
