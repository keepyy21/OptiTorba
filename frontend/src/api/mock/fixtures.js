// Демо-дані. Форма об'єктів збігається з реальними відповідями бекенду:
//  - Catalog:   ProductResponse / CategoryResponse / BrandResponse (одиниці G | ML | PCS)
//  - Logistics: ChainResponse / StoreResponse
//  - Pricing:   PriceOfferResponse (unit: 0 = Pack, 1 = Kilogram, 2 = Liter)
// Ідентифікатори стабільні (виводяться з назви), тому збережені замовлення не «ламаються» після перезавантаження.

const hash32 = (text, seed = 0) => {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

export const uuidFrom = (text) => {
  const hex = [0, 1, 2, 3].map((n) => hash32(text, n * 7919).toString(16).padStart(8, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

const FIXED_DATE = '2026-11-01T08:00:00Z';

export const categories = ['Молочка', "М'ясо", 'Овочі та фрукти', 'Хліб', 'Бакалія'].map((name) => ({
  id: uuidFrom(`category:${name}`),
  name,
  parentId: null,
}));

const categoryId = (name) => uuidFrom(`category:${name}`);

export const brands = ['Яготинське', 'Галичина', 'Наша Ряба', 'Хліб Львова', 'Власний бренд', 'Хуторок', 'Жменька'].map((name) => ({
  id: uuidFrom(`brand:${name}`),
  name,
}));

// [назва, категорія, бренд, кількість, одиниця, базова ціна, опис]
const PRODUCT_ROWS = [
  ['Молоко 2.5%', 'Молочка', 'Яготинське', 900, 'ML', 40, 'пастеризоване'],
  ['Молоко 3.2%', 'Молочка', 'Яготинське', 900, 'ML', 46, 'пастеризоване'],
  ['Молоко 1%', 'Молочка', 'Галичина', 950, 'ML', 43, 'ультрапастеризоване'],
  ['Молоко безлактозне 2.5%', 'Молочка', 'Галичина', 950, 'ML', 59, 'ультрапастеризоване'],
  ['Молоко 2.6%', 'Молочка', 'Власний бренд', 1000, 'ML', 48, 'пастеризоване'],
  ['Молоко 3.5%', 'Молочка', 'Власний бренд', 1000, 'ML', 62, 'фермерське'],
  ['Кефір 1%', 'Молочка', 'Галичина', 900, 'ML', 38, null],
  ['Сир твердий', 'Молочка', 'Галичина', 200, 'G', 85, null],
  ['Йогурт натуральний', 'Молочка', 'Яготинське', 350, 'G', 32, null],
  ['Масло вершкове', 'Молочка', 'Яготинське', 180, 'G', 78, null],
  ['Сметана 15%', 'Молочка', 'Галичина', 350, 'G', 36, null],
  ['Куряче філе', "М'ясо", 'Наша Ряба', 1000, 'G', 165, 'охолоджене'],
  ['Свинина лопатка', "М'ясо", 'Власний бренд', 1000, 'G', 195, 'охолоджена'],
  ['Фарш яловичий', "М'ясо", 'Власний бренд', 500, 'G', 140, null],
  ['Ковбаса варена', "М'ясо", 'Наша Ряба', 400, 'G', 95, null],
  ['Картопля', 'Овочі та фрукти', 'Власний бренд', 1000, 'G', 18, null],
  ['Томати', 'Овочі та фрукти', 'Власний бренд', 1000, 'G', 75, null],
  ['Огірки', 'Овочі та фрукти', 'Власний бренд', 1000, 'G', 55, null],
  ['Яблука', 'Овочі та фрукти', 'Власний бренд', 1000, 'G', 40, null],
  ['Банани', 'Овочі та фрукти', 'Власний бренд', 1000, 'G', 55, null],
  ['Цибуля', 'Овочі та фрукти', 'Власний бренд', 1000, 'G', 14, null],
  ['Хліб пшеничний', 'Хліб', 'Хліб Львова', 450, 'G', 25, null],
  ['Батон нарізний', 'Хліб', 'Хліб Львова', 400, 'G', 24, null],
  ['Багет', 'Хліб', 'Хліб Львова', 250, 'G', 22, null],
  ['Хліб житній', 'Хліб', 'Хліб Львова', 500, 'G', 28, null],
  ['Рис довгозернистий', 'Бакалія', 'Власний бренд', 1000, 'G', 75, null],
  ['Гречка', 'Бакалія', 'Власний бренд', 1000, 'G', 62, null],
  ['Макарони', 'Бакалія', 'Власний бренд', 400, 'G', 28, null],
  ['Цукор', 'Бакалія', 'Власний бренд', 1000, 'G', 38, null],
  ['Олія соняшникова', 'Бакалія', 'Власний бренд', 850, 'ML', 68, null],
  ['Сік яблучний', 'Бакалія', 'Власний бренд', 1000, 'ML', 45, null],
  ['Яйця курячі', 'Бакалія', 'Наша Ряба', 10, 'PCS', 50, 'категорія С1'],
  ['Торт бісквітний', 'Бакалія', 'Власний бренд', 500, 'G', 180, null],
  // той самий товар в інших марках: у каталозі вони зводяться в одну картку з вибором марки
  ['Молоко 2.6%', 'Молочка', 'Яготинське', 1000, 'ML', 52, 'пастеризоване'],
  ['Молоко 2.6%', 'Молочка', 'Галичина', 1000, 'ML', 45, 'пастеризоване'],
  ['Гречка', 'Бакалія', 'Хуторок', 1000, 'G', 74, null],
  ['Гречка', 'Бакалія', 'Жменька', 1000, 'G', 81, null],
  ['Макарони', 'Бакалія', 'Хуторок', 400, 'G', 35, null],
  ['Яйця курячі', 'Бакалія', 'Власний бренд', 10, 'PCS', 44, 'категорія С1'],
];

const basePrices = new Map();

export const products = PRODUCT_ROWS.map(([name, category, brand, quantity, unit, basePrice, description]) => {
  const id = uuidFrom(`product:${name}:${brand}`);
  basePrices.set(id, basePrice);
  return {
    id,
    name,
    brandId: uuidFrom(`brand:${brand}`),
    brandName: brand,
    categoryId: categoryId(category),
    categoryName: category,
    description,
    gtin: null,
    quantityType: 'FIXED',
    quantity,
    unit,
    attributes: {},
    imageUrl: null,
    active: true,
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
    version: 0,
  };
});

export const chains = [
  { name: 'АТБ', code: 'ATB', factor: 1.0 },
  { name: 'Сільпо', code: 'SILPO', factor: 1.1 },
  { name: 'Близенько', code: 'BLYZENKO', factor: 1.05 },
].map((chain) => ({
  id: uuidFrom(`chain:${chain.code}`),
  name: chain.name,
  code: chain.code,
  isActive: true,
  createdAt: FIXED_DATE,
  updatedAt: FIXED_DATE,
  factor: chain.factor,
}));

// [мережа, місто, адреса, широта, довгота]
const STORE_ROWS = [
  ['ATB', 'Львів', 'вул. Княгині Ольги, 100', 49.8123, 24.0172],
  ['ATB', 'Львів', 'вул. Стрийська, 45', 49.8004, 24.0233],
  ['ATB', 'Львів', 'вул. Городоцька, 120', 49.8318, 23.9712],
  ['SILPO', 'Львів', 'вул. Шевченка, 60', 49.842957, 24.031111],
  ['SILPO', 'Львів', 'вул. Під Дубом, 7', 49.8217, 24.0346],
  ['SILPO', 'Львів', 'вул. Зелена, 115', 49.8219, 24.0583],
  ['BLYZENKO', 'Львів', 'вул. Наукова, 12', 49.8201, 24.0214],
  ['BLYZENKO', 'Львів', 'вул. Антоновича, 80', 49.8277, 24.002],
  ['BLYZENKO', 'Львів', 'вул. Липинського, 3', 49.8445, 24.017],
  // Інші міста Львівської області
  ['ATB', 'Дрогобич', 'вул. Івана Франка, 20', 49.3549, 23.5059],
  ['SILPO', 'Дрогобич', 'вул. Самбірська, 25', 49.347, 23.512],
  ['ATB', 'Стрий', 'вул. Шевченка, 35', 49.2612, 23.8554],
  ['BLYZENKO', 'Стрий', 'вул. Грушевського, 10', 49.259, 23.852],
];

// Товари, яких поки немає в жодному магазині: у демо видно стан «Ціна ще не надійшла».
const NO_OFFERS = new Set(['Банани', 'Торт бісквітний']);

export const stores = STORE_ROWS.map(([code, city, address, latitude, longitude]) => {
  const chain = chains.find((entry) => entry.code === code);
  return {
    id: uuidFrom(`store:${code}:${address}`),
    chainId: chain.id,
    externalStoreId: `${code.toLowerCase()}-${hash32(address) % 1000}`,
    name: `${chain.name}, ${address}`,
    city,
    address,
    latitude,
    longitude,
    isActive: true,
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
  };
});

const PRICE_UNIT = { PCS: 0, G: 1, ML: 2 };

const CATEGORY_BIAS = {
  ATB: { Молочка: 0.88, Бакалія: 1.0, Хліб: 1.15, "М'ясо": 0.95 },
  SILPO: { 'Овочі та фрукти': 0.92, Хліб: 0.9 },
  BLYZENKO: { Хліб: 0.78, Бакалія: 0.85, Молочка: 1.1 },
};

/** Детермінована пропозиція «товар × магазин» або null, якщо магазин цей товар не продає. */
export function offerFor(product, store) {
  if (NO_OFFERS.has(product.name)) return null;
  const roll = hash32(`${store.id}|${product.id}`) % 100;
  if (roll >= 7 && roll < 17) return null; // ~10% асортименту в магазині немає

  const chain = chains.find((entry) => entry.id === store.chainId);
  const jitter = 0.97 + (hash32(`${store.id}|${product.id}|j`) % 7) / 100; // 0.97 … 1.03
  // Мережі мають «сильні» категорії: тому розподіл кошика між кількома магазинами реально економить.
  const bias = CATEGORY_BIAS[chain.code]?.[product.categoryName] ?? 1;
  const price = Math.round(basePrices.get(product.id) * chain.factor * bias * jitter * 2) / 2;

  const isWeighted = product.unit !== 'PCS';
  return {
    storeId: store.id,
    mappingId: uuidFrom(`mapping:${chain.id}:${product.id}`),
    productId: product.id,
    externalProductId: `${chain.code.toLowerCase()}-${hash32(product.id) % 100000}`,
    price,
    unit: PRICE_UNIT[product.unit],
    quantity: isWeighted ? product.quantity / 1000 : product.quantity,
    isAvailable: roll >= 7, // ~7% — є в мережі, але тимчасово відсутні
    updatedAt: FIXED_DATE,
  };
}
