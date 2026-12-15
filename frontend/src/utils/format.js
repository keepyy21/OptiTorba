const trimZeros = (value) => String(Number(value.toFixed(2)));

/** 1234.5 → «1 234,50 ₴»; 40 → «40,00 ₴». Один формат на весь сайт, щоб суми в колонках не стрибали. */
export function formatMoney(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const number = Number(value);
  const text = new Intl.NumberFormat('uk-UA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(number);
  return `${text}\u00A0₴`; // нерозривний пробіл: «₴» не відривається від суми
}

/** Розмір упаковки з поля каталогу: 900 ML → «900 мл», 1000 ML → «1 л», 450 G → «450 г», 10 PCS → «10 шт.». */
export function formatQuantity(product) {
  const quantity = Number(product?.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) return '';
  switch (product.unit) {
    case 'G': return quantity >= 1000 ? `${trimZeros(quantity / 1000)} кг` : `${trimZeros(quantity)} г`;
    case 'ML': return quantity >= 1000 ? `${trimZeros(quantity / 1000)} л` : `${trimZeros(quantity)} мл`;
    case 'PCS': return `${trimZeros(quantity)} шт.`;
    default: return `${trimZeros(quantity)}`;
  }
}

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// марка є в назві окремим словом (а не частиною іншого слова: «Фер» не входить у «Ферма»)
const hasWord = (text, word) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(word)}($|[^\\p{L}\\p{N}])`, 'iu').test(text);

/** Назва з маркою: «Гречка 800 г · Хуторок». Марку не дублюємо, якщо вона вже є в назві. */
export function productTitle(product) {
  const name = String(product?.name ?? '');
  const brand = String(product?.brandName ?? '').trim();
  if (!brand || hasWord(name, brand)) return name;
  return `${name} · ${brand}`;
}

/** Короткий опис під назвою: «900 мл · пастеризоване». */
export function productSubtitle(product) {
  return [formatQuantity(product), product?.description].filter(Boolean).join(' · ');
}

/** Радіус зони без зайвого нуля й з комою: 1,5 (а не 1.5), 5 (а не 5.0). */
export const formatRadius = (km) => String(km).replace('.', ',');

export function formatDistance(km) {
  if (km === null || km === undefined || Number.isNaN(Number(km))) return '';
  const value = Number(km);
  if (value < 1) return `${Math.round(value * 1000)} м`;
  return `${value.toFixed(1).replace('.', ',')} км`;
}

/** Година й хвилини для оцінки часу в дорозі. */
export function formatDuration(minutes) {
  const total = Math.max(1, Math.round(minutes));
  if (total < 60) return `${total} хв`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${hours} год ${rest} хв` : `${hours} год`;
}

export const pluralize = (count, one, few, many) => {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
};

/** Коли ціни перевірено: «сьогодні о 14:35», «вчора о 09:10» або «19.11 о 22:00». */
export function formatPriceTime(timestamp) {
  const time = Number(timestamp);
  if (!Number.isFinite(time) || time <= 0) return '';
  const date = new Date(time);
  const clock = date.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
  const startOfDay = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000);
  if (days === 0) return `сьогодні о ${clock}`;
  if (days === 1) return `вчора о ${clock}`;
  return `${date.toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' })} о ${clock}`;
}
