/**
 * Товари на вагу: у каталозі це «1 кг» (одиниця G, кількість 1000), а ціна в магазинах — за кілограм.
 * Кількість такого товару в кошику — кілограми, дробове число (0,35 = 350 г), решта товарів — цілі штуки.
 */
export const MAX_COUNT = 10_000;
const MIN_KG = 0.01; // 10 г
const STEP_KG = 0.1; // кнопки «−» і «+» міняють на 100 г

export const isByWeight = (product) => product?.unit === 'G' && Number(product?.quantity) === 1000;

/** Кількість із точністю до грама, без «хвостів» плаваючої крапки. */
export const roundCount = (value) => Math.round(Number(value) * 1000) / 1000;

/** На скільки міняє одне натискання «−»/«+». */
export const stepOf = (product) => (isByWeight(product) ? STEP_KG : 1);

/** Найменша кількість, нижче якої товар прибирають з кошика кнопкою «−». */
export const minCount = (product) => (isByWeight(product) ? MIN_KG : 1);

const kgFormat = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 3 });

/** «350 г», «1,2 кг» для товару на вагу; для штучного — просто число. */
export function formatCount(product, count) {
  if (!isByWeight(product)) return String(count);
  const grams = Math.round(Number(count) * 1000);
  return grams >= 1000 ? `${kgFormat.format(grams / 1000)} кг` : `${grams} г`;
}

/** Вартість рядка: ціна за одиницю (за кг) × кількість, з точністю до копійки. */
export const lineTotal = (price, count) => Math.round(Number(price) * Number(count) * 100) / 100;

/**
 * Розбір того, що ввів користувач: «350» і «350 г» — грами, «0,5 кг» і «1.2» — кілограми; ціле число менше 10
 * без одиниці («2») — теж кілограми, бо менше 10 г ніхто не купує.
 * @returns {number|null} кілограми (>= 0,01 і <= MAX_COUNT) або null, якщо це не кількість
 */
export function parseAmount(text) {
  const match = String(text).trim().toLowerCase().replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*(кг|kg|г|g)?$/);
  if (!match) return null;
  const number = Number(match[1]);
  const unit = match[2];
  const wholeKg = !unit && !match[1].includes('.') && number < 10;
  const kg = unit === 'кг' || unit === 'kg' || (!unit && match[1].includes('.')) || wholeKg ? number : number / 1000;
  if (!Number.isFinite(kg) || kg < MIN_KG) return null;
  return Math.min(roundCount(kg), MAX_COUNT);
}

/** «169,95 ₴» для штучного і «169,95 ₴/кг» для товару на вагу. */
export const unitPriceLabel = (product, formattedPrice) => (isByWeight(product) ? `${formattedPrice}/кг` : formattedPrice);
