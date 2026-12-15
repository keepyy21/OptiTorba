// Картинки стікерів: Vite збирає їх з теки assets/stickers (будь-який svg/png/webp; ключ = ім'я файлу без розширення).
// Правила, який стікер до якого товару, лежать у stickerRules.js, бо цей файл працює лише під Vite.
const files = import.meta.glob('../assets/stickers/*.{svg,png,webp}', { eager: true, query: '?url', import: 'default' });

const urls = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.split('/').pop().replace(/\.[^.]+$/, ''), url]),
);

/** Адреса картинки стікера за ключем або null, якщо такого файлу немає. */
export const stickerUrl = (key) => (key ? urls[key] ?? null : null);
