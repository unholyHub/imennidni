// Тегли ученическите ваканции и неучебни дни от https://xn--b1aekbb1acci5f.com/ и ги обновява в web/data/school.json.
// Взима текущата година (задължително) и следващата (ако вече я има на сайта).
// Завършва с грешка и не пипа файла, ако страницата не изглежда както очакваме или няма данни за текущата година.
//   node build/school.mjs           тегли и обновява
//   node build/school.mjs --check   само проверява дали във файла има данни за текущата година
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toText } from './holidays.mjs';

const BASE = 'https://xn--b1aekbb1acci5f.com/';
const SITE = 'ваканции.com';
const FILE = fileURLToPath(new URL('../web/data/school.json', import.meta.url));
const DAY = 864e5;
const pad = n => String(n).padStart(2, '0');
const shift = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
const sofiaYear = () => +new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sofia', year: 'numeric' }).format(new Date());

function isoDay(y, m, d, line) {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) throw new Error(`невалидна дата в реда „${line}“`);
  return t.toISOString().slice(0, 10);
}

// Вид на периода - по него решаваме кои стари записи се заменят с тези от сайта.
const kind = title => title.match(/Коледна|Междусрочна|Пролетна|Есенна|Лятна/i)?.[0].toLowerCase() ?? 'неучебен';

// Връща { year, periods } или null, ако на страницата няма раздел за ученическите ваканции. Хвърля грешка при непознат ред.
export function parse(html) {
  const text = toText(html.replace(/\s+/g, ' ')); // новите редове в HTML са само интервали, истинските са <br>
  const head = text.match(/Ученически ваканции и неучебни дни\s+(\d{4})\s*г?\.?\s*:?/i);
  if (!head) return null;
  const year = +head[1], rest = text.slice(head.index + head[0].length);
  const end = rest.search(/Легенда/i);
  if (end < 0) throw new Error('не намирам края на раздела („Легенда“)');

  const D = '\\d{1,2}\\.\\d{1,2}(?:\\.\\d{4})?', one = /(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?/;
  const lineRe = new RegExp(`^(${D})(?:\\s*[–—-]\\s*(${D})|((?:\\s*,\\s*${D})+))?\\.?\\s*[–—-]\\s*(\\D.*)$`);
  const periods = [];
  for (const raw of rest.slice(0, end).split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const m = line.match(lineRe);
    if (!m) {
      if (/\d/.test(line)) throw new Error(`непознат ред „${line}“`);
      continue;
    }
    const toDay = (s, y) => { const [, d, mo, yy] = s.match(one); return isoDay(yy ? +yy : y, +mo, +d, line); };
    const title = m[4].replace(/[.\s]+$/, '');
    const from = toDay(m[1], year);
    if (!from.startsWith(year)) throw new Error(`началото не е през ${year}: „${line}“`);
    if (m[2]) {
      let to = toDay(m[2], year);
      if (to < from && !/\.\d{4}$/.test(m[2])) to = toDay(m[2], year + 1); // 24.12 – 03.01
      if (to < from || Date.parse(to) - Date.parse(from) > 110 * DAY) throw new Error(`невъзможен период „${line}“`);
      periods.push({ from, to, title });
    } else for (const s of [m[1], ...(m[3] || '').split(',').filter(x => x.trim())]) {
      const day = toDay(s, year);
      periods.push({ from: day, to: day, title });
    }
  }
  if (!periods.some(p => kind(p.title) === 'пролетна')) throw new Error(`в раздела за ${year} няма пролетна ваканция`);
  return { year, periods: tidy(periods, year) };
}

// Привежда заглавията в нашия вид и слива редовете за различни класове.
function tidy(list, year) {
  const out = [];
  const spring = list.filter(p => /Пролетна/i.test(p.title));
  const xii = spring.find(p => /(за|–|-)\s*XII\s*клас/i.test(p.title) && !/I\s*[-–—]\s*XI\s/i.test(p.title));
  const main = spring.find(p => p !== xii && /I\s*[-–—]\s*XI\s*клас/i.test(p.title));
  for (const p of list) {
    let { from, to, title } = p;
    if (xii && main && spring.includes(p) && [xii.title, main.title].includes(title)) {
      if (p !== main) continue;
      const dm = day => day.slice(8) + '.' + day.slice(5, 7);
      title = `Пролетна ваканция за I–XI клас (за XII клас: ${dm(xii.from)}–${dm(xii.to)})`;
    } else if (/^Последен неучебен ден от Коледната/i.test(title)) {
      from = `${year}-01-01`; title = 'Коледна ваканция';
    } else if (/будители/i.test(title) && from !== to) title = 'Есенна ваканция';
    else if (/^Неучебн?(ен|и)\s+(ден|дни)/i.test(title)) {
      const why = title.replace(/^Неучебн?(ен|и)\s+(ден|дни)/i, '').replace(/\)/g, ' ').replace(/(\S)\s*\(/g, '$1, ').replace('(', ' ')
        .replace(/^\s*(заради\s|[–—-])\s*/i, '').replace(/\s+/g, ' ').trim();
      title = why ? `Неучебен ден (${why})` : 'Неучебен ден';
    } else title = title.replace(/\b([IVX]+)\s*[-–—]\s*([IVX]+)\b/g, '$1–$2');
    if (!out.some(o => o.from === from && o.to === to && o.title === title)) out.push({ from, to, title });
  }
  return out;
}

// Заменя периодите от годината на сайта. Запазва: другите години; видовете, които сайтът не дава за тази година (напр. лятната
// ваканция); по-подробното старо заглавие на неучебен ден, ако датата е същата.
export function merge(data, { year, periods }) {
  const inYear = p => p.from.startsWith(year);
  const old = data.periods.filter(inYear), others = data.periods.filter(p => !inYear(p));
  const kinds = new Set(periods.map(p => kind(p.title)));
  const fresh = [];
  for (const p of periods) {
    let { from, to, title } = p;
    if (from === `${year}-01-01`) {                    // краят на Коледната ваканция може вече да е в записа от миналата година
      const prev = others.find(o => o.from < from && o.to >= from && kind(o.title) === 'коледна');
      if (prev) from = shift(prev.to, 1);
      if (from > to) continue;
    }
    if (kind(title) === 'неучебен') title = old.find(o => o.from === from && o.to === to && kind(o.title) === 'неучебен')?.title ?? title;
    fresh.push({ from, to, title });
  }
  // Коледната през януари и през декември са различни ваканции: сайтът често дава само едната.
  const half = p => kind(p.title) + (kind(p.title) === 'коледна' ? p.from.slice(5, 7) : '');
  const halves = new Set(periods.map(half));
  const kept = old.filter(p => !(kind(p.title) === 'коледна' ? halves.has(half(p)) : kinds.has(kind(p.title))));

  const src = new Map((data._source || '').split(/;\s*(?=\d{4}:)/).filter(Boolean).map(s => [s.slice(0, 4), s.slice(5).trim()]));
  const was = src.get(String(year));
  if (!was?.includes(SITE)) src.set(String(year), was && old.length ? `${SITE}, допълнено от: ${was}` : SITE);
  return {
    ...data,
    _source: [...src].sort(([a], [b]) => a.localeCompare(b)).map(([y, s]) => `${y}: ${s}`).join('; '),
    periods: [...others, ...kept, ...fresh].sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.title.localeCompare(b.title))
  };
}

export function check(data, year) {
  const n = data.periods.filter(p => p.from.startsWith(year)).length;
  if (!n) throw new Error(`в web/data/school.json няма ученически ваканции за ${year}`);
  return n;
}

async function load(page) {
  const res = await fetch(BASE + page, { headers: { 'User-Agent': 'imennidni-personal-app' }, signal: AbortSignal.timeout(30000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${page}: HTTP ${res.status}`);
  try { return parse(await res.text()); } catch (err) { throw new Error(`${page}: ${err.message}`); }
}

async function main() {
  const now = sofiaYear();
  let data = JSON.parse(readFileSync(FILE, 'utf8'));
  if (!process.argv.includes('--check')) {
    const before = JSON.stringify(data);
    // Началната страница е най-актуалната; страницата на самата година е резервен вариант (в нея може да липсва есента).
    const index = await load('index.html');
    for (const year of [now, now + 1]) {
      let got = index?.year === year ? index : null;
      try {
        got ??= await load(`pochivnidni${year}.html`);
        if (got && got.year !== year) throw new Error(`pochivnidni${year}.html е за ${got.year}`);
      } catch (err) {
        if (year === now) throw err;
        console.log(`::warning::${year}: ${err.message}`); // следващата година не бива да спира текущата
        continue;
      }
      if (!got) {
        if (year === now) throw new Error(`на сайта няма раздел с ученически ваканции за ${year}`);
        console.log(`${year}: още я няма на сайта`);
        continue;
      }
      console.log(`${year}: от сайта (${got === index ? 'начална страница' : `pochivnidni${year}.html`})`);
      for (const p of got.periods) console.log(`  ${p.from} – ${p.to}  ${p.title}`);
      data = merge(data, got);
    }
    check(data, now);
    if (JSON.stringify(data) === before) console.log('Няма нищо ново.');
    else { writeFileSync(FILE, JSON.stringify(data, null, 1) + '\n'); console.log('Обнових web/data/school.json'); }
  }
  console.log(`Проверка: ${check(data, now)} периода за ${now}.`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { await main(); } catch (err) {
    console.error(`::error::Ученически ваканции: ${err.message}`);
    process.exitCode = 1;
  }
}
