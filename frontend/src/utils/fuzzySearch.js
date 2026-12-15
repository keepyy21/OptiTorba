// Нечіткий пошук товарів за назвою: стерпний до друкарських помилок («молокв» → «Молоко»),
// неповних слів, зайвих/пропущених букв і неправильної розкладки клавіатури («vjkjrj» → «молоко»).
//
// Чому не «різати слово по 3 букви»: триграми добре ловлять схожість, але плутають короткі слова
// й дають багато хибних збігів. Тут порівнюємо кожне слово запиту з кожним словом назви за
// відстанню Дамерау–Левенштейна (одна помилка = пропуск, зайва буква, заміна, перестановка сусідніх
// букв) з порогом, що росте з довжиною слова. Усі слова запиту мусять знайтися (порядок неважливий).

// Українська розкладка: що вводить користувач на латинській.
const LAYOUT = {
  q: 'й', w: 'ц', e: 'у', r: 'к', t: 'е', y: 'н', u: 'г', i: 'ш', o: 'щ', p: 'з', '[': 'х', ']': 'ї',
  a: 'ф', s: 'і', d: 'в', f: 'а', g: 'п', h: 'р', j: 'о', k: 'л', l: 'д', ';': 'ж', "'": 'є',
  z: 'я', x: 'ч', c: 'с', v: 'м', b: 'и', n: 'т', m: 'ь', ',': 'б', '.': 'ю', '`': 'ґ',
};

const CYRILLIC = /[а-яіїєґё]/i;
const LATIN = /[a-z]/i;

/** Нижній регістр, без розділових знаків; ґ→г, ё→е, ы→и, щоб різні написання збігались. */
export function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/ґ/g, 'г')
    .replace(/ё/g, 'е')
    .replace(/ы/g, 'и')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** «vjkjrj» → «молоко»; якщо в запиті вже є кирилиця або немає латиниці — повертає null. */
export function fromWrongLayout(raw) {
  const text = String(raw ?? '').toLowerCase();
  if (CYRILLIC.test(text) || !LATIN.test(text)) return null;
  return [...text].map((char) => LAYOUT[char] ?? char).join('');
}

/** Відстань Дамерау–Левенштейна (OSA); `limit` дозволяє зупинитися раніше. */
export function editDistance(left, right, limit = Infinity) {
  if (Math.abs(left.length - right.length) > limit) return limit + 1;
  let previous2 = [];
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      let value = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + cost);
      if (i > 1 && j > 1 && left[i - 1] === right[j - 2] && left[i - 2] === right[j - 1]) {
        value = Math.min(value, previous2[j - 2] + 1);
      }
      row[j] = value;
      if (value < best) best = value;
    }
    if (best > limit) return limit + 1;
    previous2 = previous;
    previous = row;
  }
  return previous[right.length];
}

// Скільки помилок допустимо в слові: короткі слова — лише точно, довші — з запасом.
const allowedErrors = (length) => {
  if (length < 4) return 0;
  if (length < 7) return 1;
  return 2;
};

/**
 * Наскільки слово `word` з назви підходить до слова запиту `token` (0 — не підходить, 1 — ідеально).
 * Точний збіг > початок слова > входження > слово з помилками.
 */
export function wordScore(token, word) {
  if (word === token) return 1;
  if (word.startsWith(token)) return 0.95;
  if (token.length >= 3 && word.includes(token)) return 0.85;
  const max = allowedErrors(token.length);
  if (max === 0) return 0;
  // слово цілком і початок слова тієї ж довжини (користувач міг не дописати)
  const whole = editDistance(token, word, max);
  const prefix = word.length > token.length ? editDistance(token, word.slice(0, token.length), max) : max + 1;
  const wholeScore = whole <= max ? 0.8 - 0.12 * whole : 0;
  const prefixScore = prefix <= max ? 0.7 - 0.12 * prefix : 0;
  return Math.max(wholeScore, prefixScore);
}

/** Оцінка вже нормалізованих слів назви для запиту (усі слова запиту мусять знайтися); 0 — не підходить. */
function wordsScore(queryTokens, words) {
  if (!queryTokens.length || !words.length) return 0;
  let total = 0;
  for (const token of queryTokens) {
    let best = 0;
    for (const word of words) {
      const score = wordScore(token, word);
      if (score > best) best = score;
      if (best === 1) break;
    }
    if (best === 0) return 0;
    total += best;
  }
  return total / queryTokens.length;
}

// Шукаємо за назвою разом із маркою: «хуторок» знаходить гречку Хуторок.
const searchText = (product) => `${product.name} ${product.brandName ?? ''}`;

// Нормалізований текст і слова кожного товару рахуємо один раз: товари індексу каталогу живуть у кеші кілька хвилин,
// а пошук виконується на кожне введення. WeakMap не тримає товари, які вже випали з індексу.
const prepared = new WeakMap();
function preparedText(product) {
  let entry = prepared.get(product);
  if (!entry) {
    const text = normalize(searchText(product));
    entry = { text, words: text.split(' ').filter(Boolean) };
    prepared.set(product, entry);
  }
  return entry;
}

/**
 * Нечіткий пошук: повертає підходящі товари від найвлучніших до найслабших.
 * Якщо запит набрано не тією розкладкою, пробує й виправлений варіант.
 */
export function fuzzyFilter(products, query) {
  const variants = [normalize(query), normalize(fromWrongLayout(query) || '')].filter(Boolean);
  if (!variants.length) return [];
  const tokenSets = [...new Set(variants)].map((variant) => variant.split(' '));
  return products
    .map((product) => ({
      product,
      score: Math.max(...tokenSets.map((tokens) => wordsScore(tokens, preparedText(product).words))),
    }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || left.product.name.localeCompare(right.product.name, 'uk'))
    .map((entry) => entry.product);
}

/**
 * Пошук для списку, уже завантаженого в пам'ять: спершу точне входження (як раніше),
 * а якщо його немає — нечіткий збіг. `fuzzy` каже, чи показали схожі, а не точні товари.
 */
export function searchProducts(products, query) {
  if (!String(query ?? '').trim()) return { items: products, fuzzy: false };
  const needle = normalize(query);
  if (!needle) return { items: [], fuzzy: false }; // лише розділові знаки: як і на сервері, нічого не знайдено
  // усі слова запиту мусять бути в назві або марці: «гречка хуторок» знаходить «Гречка 800 г» марки Хуторок
  const tokens = needle.split(' ').filter(Boolean);
  const exact = products.filter((product) => {
    const haystack = preparedText(product).text;
    return tokens.every((token) => haystack.includes(token));
  });
  if (exact.length) return { items: exact, fuzzy: false };
  return { items: fuzzyFilter(products, query), fuzzy: true };
}
