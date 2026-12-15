// Добавя събития от ръчно запазени месечни страници (Ctrl+S) в build/src/bgzona.json.
// Не прави никакви заявки към сайта.  Пускане:  node build/import.mjs   после  node build/build.mjs
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
const dir = new URL('saved/', import.meta.url);
const out = new URL('src/bgzona.json', import.meta.url);
const sofia = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sofia' });

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', bdquo: '„', ldquo: '“', rdquo: '”' };
const clean = s => s.replace(/<[^>]*>/g, ' ')
  .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => e[0] === '#'
    ? String.fromCodePoint(Number(e[1].toLowerCase() === 'x' ? '0' + e.slice(1) : e.slice(1)))
    : entities[e] ?? m)
  .replace(/\s+/g, ' ').trim();
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? m[1] ?? m[2] ?? m[3] : '';
};
const category = icon => /podarak/i.test(icon) ? 'imen' : /pravoslav/i.test(icon) ? 'prav'
  : /glob/i.test(icon) ? 'svet' : /star|praznik|obicha/i.test(icon) ? 'prazn' : 'drugi';

function read(file) {
  const bytes = readFileSync(new URL(encodeURIComponent(file), dir));
  const charset = bytes.toString('latin1').match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ?? 'utf-8';
  return new TextDecoder(charset).decode(bytes);
}

export function parse(html) {
  const found = [];
  let icon = '';
  for (const [tag, open, inner] of html.matchAll(/(<a\b[^>]*>)([\s\S]*?)<\/a>|<img\b[^>]*>/gi)) {
    if (!open) { icon = attr(tag, 'src'); continue; }
    const own = inner.match(/<img\b[^>]*>/i);
    const m = attr(open, 'href').match(/event\.php\?(\d+)\.event\.(\d+)/);
    if (m) {
      const title = [clean(attr(open, 'title')), clean(inner)].sort((a, b) => b.length - a.length)[0];
      if (title) found.push({ day: sofia.format(new Date(m[1] * 1000)), id: m[2], title, cat: category(own ? attr(own[0], 'src') : icon) });
    }
    icon = '';
  }
  return found;
}

const files = existsSync(dir) ? readdirSync(dir).filter(f => /\.html?$/i.test(f)) : [];
if (!files.length) { console.log('Няма .html файлове в build/saved/'); process.exit(1); }
const data = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
for (const file of files) {
  const events = parse(read(file));
  const count = {};
  for (const e of events) {
    count[e.cat] = (count[e.cat] ?? 0) + 1;
    (data[e.day] ??= {})[e.id] = e.cat === 'imen'
      ? { cat: e.cat, names: e.title.replace(/^.*?празнуват:?\s*/i, '').split(/[,;]| и /).map(n => n.replace(/[.…]+/g, '').trim()).filter(Boolean) }
      : { cat: e.cat, title: e.title };
  }
  console.log(file, events.length ? count : 'НЯМА намерени събития');
}
writeFileSync(out, JSON.stringify(data, null, 1));
