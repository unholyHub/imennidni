// Вади текста на описанията от записаните страници build/saved/details/<номер>.html.
// Не прави никакви заявки.  Пускане:  node build/details.mjs [папка] [изходен.json]
// Резултат: build/src/bgzona_details.json  { "<номер>": { "text": "..." } }
// ВНИМАНИЕ: правилата за изрязване са предположение (страниците още не са виждани);
// скриптът печата примери, за да се види дали текстът е чист.
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = new URL('.', import.meta.url);
const dir = process.argv[2] ?? fileURLToPath(new URL('saved/details/', here));
const outFile = process.argv[3] ?? fileURLToPath(new URL('src/bgzona_details.json', here));
if (!existsSync(dir)) { console.log('Няма папка build/saved/details/ - първо пусни crawler.'); process.exit(1); }

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', bdquo: '„', ldquo: '“', rdquo: '”' };
const decode = s => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => e[0] === '#'
  ? String.fromCodePoint(Number(e[1].toLowerCase() === 'x' ? '0' + e.slice(1) : e.slice(1)))
  : entities[e] ?? m);

function extract(html) {
  const start = html.search(/id=['"]centercontent['"]/i);
  let part = start >= 0 ? html.slice(html.indexOf('>', start) + 1) : html;
  const end = part.search(/id=['"]footer['"]/i);
  if (end > 0) part = part.slice(0, part.lastIndexOf('<', end));
  const text = decode(part
    .replace(/<(script|style|marquee)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d|table)>/gi, '\n')
    .replace(/<[^>]*>/g, ' '))
    .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  // Заглавното меню "Преглед на Календара" и подобни служебни редове не са описание.
  return text.filter(l => !/^Преглед на Календара$/i.test(l)).join('\n');
}

const result = {};
const empty = [];
for (const file of readdirSync(dir).filter(f => /\.html?$/i.test(f))) {
  const id = file.replace(/\.html?$/i, '');
  const text = extract(readFileSync(join(dir, file), 'utf8'));
  if (text) result[id] = { text }; else empty.push(id);
}
writeFileSync(outFile, JSON.stringify(result, null, 1));
const ids = Object.keys(result);
console.log(`Описания: ${ids.length}, празни: ${empty.length}${empty.length ? ' (' + empty.slice(0, 10).join(', ') + ')' : ''}`);
for (const id of ids.slice(0, 3)) console.log(`\n--- ${id} ---\n${result[id].text.slice(0, 500)}`);
