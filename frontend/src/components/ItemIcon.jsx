import { useState } from 'react';
import { categoryEmoji, productEmojiExact } from '../utils/emoji';
import { stickerForCategory, stickerForProduct } from '../utils/stickerRules';
import { stickerUrl } from '../utils/stickers';

/**
 * Значок товару або категорії: власний стікер, якщо він є, інакше емодзі.
 * Для товару порядок такий, щоб значок категорії не перекрив точне емодзі самого товару:
 * стікер товару → емодзі за назвою товару → стікер категорії → емодзі категорії → 🛒.
 *
 * Якщо в товару є фото (imageUrl з каталогу), показуємо його, а при помилці завантаження повертаємось до стікера/емодзі.
 *
 * kind: 'product' | 'category'; variant: 'tile' (у плитці-контейнері, розмір задає CSS) | 'inline' (у рядку тексту).
 */
export default function ItemIcon({ name, category, kind = 'product', variant = 'tile', imageUrl = null }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const exact = kind === 'product' ? productEmojiExact(name) : null;
  const key = kind === 'product'
    ? stickerForProduct(name) || (exact ? null : stickerForCategory(category))
    : stickerForCategory(name);
  const url = stickerUrl(key);

  if (kind === 'product' && imageUrl && failedUrl !== imageUrl) {
    return (
      <img
        className={`item-photo item-photo--${variant}`}
        src={imageUrl}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        draggable="false"
        onError={() => setFailedUrl(imageUrl)}
      />
    );
  }

  if (url) {
    return <img className={`item-sticker item-sticker--${variant}`} src={url} alt="" aria-hidden="true" decoding="async" draggable="false" />;
  }
  return <>{exact || categoryEmoji(kind === 'product' ? category : name)}</>;
}
