/**
 * Які товари мають власний стікер замість емодзі. Тут лише чисті правила (без Vite), щоб їх можна було перевірити
 * звичайним node-скриптом; самі картинки підключає stickers.js. Ключ збігається з іменем файлу в assets/stickers.
 * Стікер потрібен там, де Unicode-емодзі немає або воно хибне (буряк, гречка, сало, ікра, вареники…).
 */
const W = '(^|[^а-яіїєґ])';

const PRODUCT_STICKERS = [
  // Порядок важливий, як в emoji.js: конкретніше вище за загальне («ікра баклажанна» раніше за «ікра»).
  [/буряк/i, 'beetroot'],
  [/гречк/i, 'buckwheat'],
  [/пшоно/i, 'millet'],
  [/перловк/i, 'barley'],
  [/борошно/i, 'flour'],
  [/пластівц/i, 'oats'],
  [/кисломолочн|творог/i, 'curd'],
  [/плавлен/i, 'cheese-processed'],
  [/згущен/i, 'condensed'],
  [/сметан/i, 'sour-cream'],
  [/кефір|ряжан|йогурт/i, 'kefir'],
  [/олі[яї]\s+оливк|оливков\S*\s+олі/i, 'oil-olive'],
  [/^олі[яї]/i, 'oil'], // лише початок назви: «шпроти в олії» не олія
  [/цукор/i, 'sugar'],
  [new RegExp(`${W}сало`, 'i'), 'salo'],
  [/ковбас/i, 'sausage'],
  [/шинк/i, 'ham'],
  [/фарш/i, 'mince'],
  [/філе\s+куряч/i, 'chicken-fillet'],
  [/баклажан/i, 'caviar-eggplant'],
  [new RegExp(`${W}ікр`, 'i'), 'caviar'],
  [/шпрот/i, 'sprats'],
  [/оселед/i, 'herring'],
  [/тунец|тунц/i, 'tuna'],
  [/крабов/i, 'crab-sticks'],
  [/вареник/i, 'vareniki'],
  [/пельмен/i, 'dumplings'],
  [/сухарик|крекер/i, 'crackers'],
  [/халв/i, 'halva'],
  [/лаваш/i, 'lavash'],
  [/морозив|пломбір/i, 'ice-cream'],
  [/горошок/i, 'peas'],
  [/майонез/i, 'mayo'],
  [/кетчуп/i, 'ketchup'],
  [/джем|варенн/i, 'jam'],
  [new RegExp(`${W}кола|газований\\s+напій`, 'i'), 'soda'],
  [/вода/i, 'water'],
];

// Категорії поки обходяться емодзі (вони точні); сюди можна додати стікер категорії так само, як для товарів.
const CATEGORY_STICKERS = [];

function firstKey(rules, text) {
  const hit = rules.find(([pattern]) => pattern.test(text || ''));
  return hit ? hit[1] : null;
}

/** Ключ стікера для назви товару або null. */
export const stickerForProduct = (productName) => firstKey(PRODUCT_STICKERS, productName);

/** Ключ стікера для назви категорії або null. */
export const stickerForCategory = (categoryName) => firstKey(CATEGORY_STICKERS, categoryName);

export const ALL_PRODUCT_STICKER_KEYS = [...new Set(PRODUCT_STICKERS.map(([, key]) => key))];
