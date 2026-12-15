// Збирає демо без бекенду в ОДИН HTML-фрагмент (dist-demo/optitorba-demo.html):
// CSS і JS вбудовані всередину. Дані мокаються, але карта на сторінці маршруту все одно ходить у мережу:
// за тайлами OpenStreetMap і за маршрутом по вулицях (VITE_ROUTING_URL). Запуск: npm run build:demo
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'dist-demo';
const vite = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '-c', 'vite.demo.config.js'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_DEMO_BUILD: 'true' },
});
if (vite.status !== 0) process.exit(vite.status ?? 1);

const files = readdirSync(join(OUT, 'assets'));
const js = files.filter((name) => name.endsWith('.js'));
const css = files.filter((name) => name.endsWith('.css'));
if (js.length !== 1) throw new Error(`Очікувався один JS-файл, а знайдено: ${js.join(', ') || 'жодного'}`);

const read = (name) => readFileSync(join(OUT, 'assets', name), 'utf8');
// У вбудованому <script>/<style> не повинно бути послідовностей, що закривають тег або відкривають коментар.
// Бекслеш подвоєний: у рядку має лишитися саме `<\/script`, а не `</script` (у JS `\/` дорівнює `/`); $1 зберігає регістр.
// `<!--` стає `\x3C!--`: так само означає `<` і в рядку, і в regex (зокрема з прапором u, де `\!` — помилка).
const safeJs = read(js[0]).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '\\x3C!--');
const safeCss = css.map(read).join('\n').replace(/<\/(style)/gi, '<\\/$1');

const html = `<title>OptiTorba</title>
<style>${safeCss}</style>
<style>body{background:var(--bg);color:var(--ink)}</style>
<div id="root"></div>
<script type="module">${safeJs}</script>
`;
const target = join(OUT, 'optitorba-demo.html');
// Без кодування браузер читає фрагмент із file:// як windows-1252, і кириличні ключі в бандлі стають SyntaxError.
// У сам html рядок не додаємо: у site/index.html нижче свій meta, а першим рядком там має бути <title>.
writeFileSync(target, `<meta charset="utf-8">\n${html}`);
console.log(`Готово: ${target} (${(html.length / 1024 / 1024).toFixed(2)} МБ)`);

// Той самий вміст як звичайний сайт (dist-demo/site/index.html) для власного хостингу: GitHub Pages, Netlify, Vercel тощо.
const siteDir = join(OUT, 'site');
mkdirSync(siteDir, { recursive: true });
const favicon = readFileSync('public/favicon.svg', 'base64');
const head = [
  '<!doctype html>',
  '<html lang="uk">',
  '<head>',
  '<meta charset="UTF-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
  '<meta name="description" content="OptiTorba — складай кошик, порівнюй ціни та плануй покупки у Львові та області.">',
  `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${favicon}">`,
].join('\n');
const [titleTag, ...rest] = html.split('\n');
writeFileSync(join(siteDir, 'index.html'), `${head}\n${titleTag}\n</head>\n<body>\n${rest.join('\n')}</body>\n</html>\n`);
console.log('Сайт для хостингу: ' + join(siteDir, 'index.html'));
