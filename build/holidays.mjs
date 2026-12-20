// Тегли официалните почивни дни от https://xn--b1aekbb1acci5f.com/ и ги записва в web/data/holidays/<година>.json.
// Година, която вече е записана, НЕ се тегли отново (освен с --force).
//   node build/holidays.mjs [--force]
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = 'https://xn--b1aekbb1acci5f.com/';
const outDir = fileURLToPath(new URL('../web/data/holidays/', import.meta.url));
const MONTHS = ['януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];

// Православен Великден (юлианско изчисление + 13 дни).
export function easter(y) {
  const d = (19 * (y % 19) + 15) % 30;
  const e = (2 * (y % 4) + 4 * (y % 7) - d + 34) % 7;
  const m = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1;
  return new Date(Date.UTC(y, m - 1, day + 13));
}
const iso = d => d.toISOString().slice(0, 10);
const pad = n => String(n).padStart(2, '0');

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', ndash: '–', mdash: '—' };
export function toText(html) {
  return html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\s*(br|\/p|\/div|\/li|\/h\d|\/tr)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(+e.slice(1)) : entities[e.toLowerCase()] ?? m)
    .replace(/[ \t ]+/g, ' ');
}

// Връща { year, days: { "ГГГГ-ММ-ДД": "Име" } } или null.
export function parse(html) {
  const text = toText(html);
  const year = +text.match(/почивни дни през (\d{4})/i)?.[1];
  const start = text.indexOf('Накратко');
  if (!year || start < 0) return null;
  const end = text.indexOf('Ученически', start);
  const block = text.slice(start, end < 0 ? start + 3000 : end);
  const days = {};
  const re = new RegExp(`(\\d{1,2}(?:\\s*,\\s*\\d{1,2})*)\\s+(${MONTHS.join('|')})(?:\\s+(\\d{4}))?\\s*[–—-]\\s*([^\\n]+)`, 'gi');
  for (const m of block.matchAll(re)) {
    const month = MONTHS.indexOf(m[2].toLowerCase()) + 1;
    let title = m[4].replace(/[.\s]+$/, '').trim();
    if (/^Обявен/i.test(title)) title = 'Почивен ден';
    const nums = m[1].split(',').map(s => +s.trim());
    if (/^Великден(?!\p{L})/iu.test(title)) {                   // Велики петък - Великденски понеделник
      const e = easter(year).getTime();
      for (let o = -2; o <= 1; o++) days[iso(new Date(e + o * 864e5))] = 'Великден';
    } else {
      for (const d of nums) days[`${year}-${pad(month)}-${pad(d)}`] = title;
    }
  }
  return Object.keys(days).length ? { year, days: Object.fromEntries(Object.entries(days).sort()) } : null;
}

async function main() {
  const force = process.argv.includes('--force');
  mkdirSync(outDir, { recursive: true });
  const now = new Date().getFullYear();
  const pages = ['index.html', ...[0, 1, 2, 3].map(i => `pochivnidni${now + i}.html`)];
  let saved = 0;
  for (const page of pages) {
    // Не е нужно да теглим страница за година, която вече е записана.
    const m = page.match(/(\d{4})/);
    if (m && existsSync(outDir + m[1] + '.json') && !force) { console.log(page, '- годината вече е записана'); continue; }
    try {
      const res = await fetch(BASE + page, { headers: { 'User-Agent': 'imennidni-personal-app' } });
      if (!res.ok) { console.log(page, '- HTTP', res.status); continue; }
      const data = parse(await res.text());
      if (!data) { console.log(page, '- не намерих списък с празници'); continue; }
      const file = `${outDir}${data.year}.json`;
      if (existsSync(file) && !force) { console.log(page, `- ${data.year} вече е записана`); continue; }
      writeFileSync(file, JSON.stringify(data, null, 1));
      console.log(page, `- записах ${data.year}: ${Object.keys(data.days).length} дни`);
      saved++;
    } catch (err) { console.log(page, '- грешка:', err.message); }
  }
  console.log(saved ? `Нови файлове: ${saved}` : 'Няма нищо ново.');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
