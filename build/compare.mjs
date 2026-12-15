// Сравнява годините в build/src/bgzona.json и определя кои събития са подвижни.
// Не прави никакви заявки.  Пускане:  node build/compare.mjs [входен.json] [изходен.json]
// Записва правилата в build/src/bgzona_rules.json и печата справка.
import { readFileSync, writeFileSync } from 'node:fs';

const here = new URL('.', import.meta.url);
const inFile = process.argv[2] ?? new URL('src/bgzona.json', here);
const outFile = process.argv[3] ?? new URL('src/bgzona_rules.json', here);
const DAY = 86400000;

// Православен Великден (юлианско изчисление + 13 дни; вярно за 1900-2099).
function easterMs(y) {
  const d = (19 * (y % 19) + 15) % 30;
  const e = (2 * (y % 4) + 4 * (y % 7) - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1;
  return Date.UTC(y, month - 1, day + 13);
}
const norm = s => s.toLocaleLowerCase('bg').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const labelOf = e => e.names ? e.names.join(', ') : e.title;
const keyOf = e => e.names ? 'i:' + e.names.map(norm).sort().join('|') : norm(e.title);

const data = JSON.parse(readFileSync(inFile, 'utf8'));
const months = {}, items = [];
for (const [date, events] of Object.entries(data)) {
  const year = +date.slice(0, 4);
  (months[year] ??= new Set()).add(+date.slice(5, 7));
  for (const [id, e] of Object.entries(events))
    items.push({ id, date, year, cat: e.cat, label: labelOf(e), key: keyOf(e) });
}
const years = Object.keys(months).map(Number).sort();
console.log('Години в данните:', years.map(y => `${y} (${months[y].size}/12 месеца)`).join(', ') || 'няма');
for (const y of years) if (months[y].size < 12) {
  const miss = [...Array(12).keys()].map(i => i + 1).filter(m => !months[y].has(m));
  console.log(`  ВНИМАНИЕ: за ${y} липсват месеци: ${miss.join(', ')}`);
}
if (years.length < 2) { console.log('Трябват поне две години за сравнение.'); process.exit(1); }

// 1) Свързване по номер на събитието.
const byId = new Map();
for (const it of items) byId.set(it.id, [...(byId.get(it.id) ?? []), it]);
const groups = [], rest = [];
for (const [id, list] of byId) {
  const ys = list.map(x => x.year);
  if (new Set(ys).size < 2) rest.push(...list);                     // само в една година
  else if (new Set(ys).size !== ys.length) groups.push({ id, list, multi: true }); // няколко дати в годината
  else groups.push({ id, list });
}
// 2) Останалите се опитват да се свържат по заглавие/имена (ако е по едно на година).
const byKey = new Map();
for (const it of rest) byKey.set(it.key, [...(byKey.get(it.key) ?? []), it]);
const unmatched = [];
for (const list of byKey.values()) {
  const ys = list.map(x => x.year);
  if (new Set(ys).size >= 2 && new Set(ys).size === ys.length)
    groups.push({ id: list.map(x => x.id).join('/'), list, byTitle: true });
  else unmatched.push(...list);
}

function classify(list) {
  const md = list.map(x => x.date.slice(5));
  if (new Set(md).size === 1) return { type: 'fixed', date: md[0] };
  const off = list.map(x => Math.round((Date.parse(x.date) - easterMs(x.year)) / DAY));
  if (new Set(off).size === 1) return { type: 'easter', offset: off[0] };
  const w = list.map(x => {
    const d = new Date(x.date + 'T00:00:00Z'), dom = d.getUTCDate();
    const dim = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    return { month: d.getUTCMonth() + 1, weekday: d.getUTCDay(), nth: Math.ceil(dom / 7), last: dom + 7 > dim };
  });
  if (w.every(x => x.month === w[0].month && x.weekday === w[0].weekday)) {
    // Последна седмица в месеца (4-тата е двусмислена: може да е и "4-та", и "последна").
    if (w.every(x => x.last)) return { type: 'last-weekday', month: w[0].month, weekday: w[0].weekday,
      ...(w.every(x => x.nth === 4) && { ambiguous: '4-та или последна' }) };
    if (w.every(x => x.nth === w[0].nth)) return { type: 'nth-weekday', month: w[0].month, weekday: w[0].weekday, nth: w[0].nth };
  }
  return { type: 'unresolved', dates: list.map(x => x.date) };
}

const rules = groups.map(g => {
  const first = g.list[0];
  const rule = g.multi ? { type: 'multi', dates: g.list.map(x => x.date) } : classify(g.list);
  return { id: g.id, cat: first.cat, label: first.label, ...(g.byTitle && { matchedBy: 'title' }), rule };
});
writeFileSync(outFile, JSON.stringify(rules, null, 1));

const count = {};
for (const r of rules) count[r.rule.type] = (count[r.rule.type] ?? 0) + 1;
console.log('\nСъбития в двете години:', rules.length, count);
const weekdays = ['неделя', 'понеделник', 'вторник', 'сряда', 'четвъртък', 'петък', 'събота'];
const show = r => {
  const x = r.rule;
  const how = x.type === 'easter' ? `Великден ${x.offset >= 0 ? '+' : ''}${x.offset} дни`
    : x.type === 'nth-weekday' ? `${x.nth}. ${weekdays[x.weekday]} на месец ${x.month}`
    : x.type === 'last-weekday' ? `последна ${weekdays[x.weekday]} на месец ${x.month}${x.ambiguous ? ' (' + x.ambiguous + ')' : ''}`
    : `${x.type}: ${x.dates.join(', ')}`;
  return `  [${r.cat}] ${r.label.slice(0, 70)} → ${how}`;
};
const moving = rules.filter(r => r.rule.type !== 'fixed');
console.log(`\nПодвижни или неясни (${moving.length}):`);
for (const r of moving) console.log(show(r));
if (unmatched.length) {
  console.log(`\nСамо в една година, без двойка (${unmatched.length}) - може да липсват месеци:`);
  for (const u of unmatched.slice(0, 25)) console.log(`  ${u.date} [${u.cat}] ${u.label.slice(0, 60)}`);
  if (unmatched.length > 25) console.log(`  ... и още ${unmatched.length - 25}`);
}
console.log('\nЗаписано в', outFile.pathname ?? outFile);
