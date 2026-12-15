// Позначка мережі для карти: логотип, а для мереж без логотипу кольоровий бейдж зі скороченням назви.
// Логотипи лежать у src/assets/chains/ (SVG, джерела в SOURCES.md; «Кошик», «АЗС» і «Магазини поруч» авторські).
// Новий логотип: додайте SVG і впишіть його назву в LOGO_FILES нижче.

// Темні насичені кольори: білий текст на них читається (контраст понад 4.5 : 1).
const PALETTE = ['#1d4e9b', '#c2410c', '#0f766e', '#9d174d', '#6d28d9', '#a16207', '#be123c', '#0369a1', '#4d7c0f', '#7c2d12'];

// Скорочення для відомих мереж: однакові літери в двох різних мереж виглядали б як помилка.
const KNOWN = {
  'атб': 'АТБ',
  'сільпо': 'СП',
  'сім23': '23',
  'spar': 'SP',
  'ашан': 'АШ',
  'метро': 'М',
  'рукавичка': 'Р',
  'близенько': 'БЛ',
  'кошик': 'К',
  'свій маркет': 'СМ',
  'арсен': 'АР',
  'азс': 'АЗС',
  'магазини поруч': 'МП',
};

const LOGOS = import.meta.glob('../assets/chains/*.svg', { eager: true, query: '?url', import: 'default' });

// назва мережі (нижнім регістром) → ім'я файлу без розширення
const LOGO_FILES = {
  'атб': 'atb',
  'сільпо': 'silpo',
  'ашан': 'auchan',
  'метро': 'metro',
  'spar': 'spar',
  'рукавичка': 'rukavychka',
  'близенько': 'blyzenko',
  'сім23': 'sim23',
  'свій маркет': 'sviy_market',
  'арсен': 'arsen',
  'кошик': 'koshyk',
  'азс': 'fuel_station',
  'магазини поруч': 'nearby_shops',
};

// Окремі кольори відомих мереж, щоб їх не плутати за хешем (на малому масштабі видно лише колір).
const KNOWN_COLORS = {
  'атб': '#1d4e9b',
  'сільпо': '#c2410c',
  'сім23': '#6b2c91',
  'spar': '#15803d',
  'ашан': '#b91c1c',
  'метро': '#1e3a8a',
  'рукавичка': '#d97706',
  'близенько': '#0f766e',
  'кошик': '#9d174d',
  'свій маркет': '#4d7c0f',
  'арсен': '#6d28d9',
  'азс': '#475569',
  'магазини поруч': '#0369a1',
};

const hash = (text) => [...text].reduce((sum, char) => (sum * 31 + char.codePointAt(0)) >>> 0, 7);

export function chainAbbreviation(name) {
  const clean = String(name ?? '').trim();
  if (!clean) return '?';
  const known = KNOWN[clean.toLowerCase()];
  if (known) return known;
  // Array.from ділить за символами, а не за UTF-16: емодзі в назві не дає «половинки» символу
  const words = clean.split(/\s+/);
  if (words.length > 1) return words.slice(0, 2).map((word) => Array.from(word)[0]).join('').toUpperCase();
  return Array.from(clean).slice(0, 2).join('').toUpperCase();
}

export function chainColor(name) {
  const known = KNOWN_COLORS[String(name ?? '').trim().toLowerCase()];
  if (known) return known;
  return PALETTE[hash(String(name ?? '').trim().toLowerCase()) % PALETTE.length];
}

/** URL логотипа мережі або null, якщо його немає. */
export function chainLogo(name) {
  const file = LOGO_FILES[String(name ?? '').trim().toLowerCase()];
  if (!file) return null;
  const key = Object.keys(LOGOS).find((path) => path.includes(`/${file}.`));
  return key ? LOGOS[key] : null;
}

/** «Магазини поруч»: загальна група дрібних магазинів (їх більшість), на карті вона лише тло для справжніх мереж. */
export const isLocalChain = (name) => String(name ?? '').trim().toLowerCase() === 'магазини поруч';
