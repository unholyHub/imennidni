// Прави шаблона по дати (без година) в web/data/ от build/src/.
//   node build/build.mjs
// Резултат: web/data/events.json  и  web/data/desc/<ММ>.json, web/data/desc/m.json (описания).
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = new URL('.', import.meta.url);
const read = f => JSON.parse(readFileSync(new URL('src/' + f, here), 'utf8'));
const out = fileURLToPath(new URL('../web/data/', here));

const bg = read('bgzona.json'), rules = read('bgzona_rules.json'), details = read('bgzona_details.json');
const names = { fixed: read('bg_static.json'), easter: read('bg_movable.json') };

// Латински букви, подменени вместо кирилски (напр. "Иванкa").
const LAT = { A: 'А', a: 'а', B: 'В', C: 'С', c: 'с', E: 'Е', e: 'е', H: 'Н', K: 'К', k: 'к', M: 'М', O: 'О', o: 'о', P: 'Р', p: 'р', T: 'Т', X: 'Х', x: 'х', y: 'у' };
const fixScript = s => s.replace(/[A-Za-zЀ-ӿ]+/g, w => /[A-Za-z]/.test(w) && /[Ѐ-ӿ]/.test(w) ? w.replace(/[A-Za-z]/g, c => LAT[c] ?? c) : w);

// Чисти име/имена от остатъци от текст около тях.
function cleanNames(list) {
  const res = [];
  for (let n of list) {
    n = fixScript(n).replace(/^.*:\s*/, '').replace(/^Имен ден\s+/i, '').split(/\s+-\s+/)[0].trim();
    if (!n) continue;
    const m = n.match(/^(\p{L}+)\((\p{L}+)\)$/u);            // Христин(а)
    for (const part of m ? [m[1], m[1] + m[2]] : /\s/.test(n) ? n.split(/\s+/) : [n]) {
      if (/^\p{Lu}[\p{L}'’]*$/u.test(part)) res.push(part); // само думи с главна буква
    }
  }
  return res;
}
const sortNames = a => [...new Set(a)].sort((x, y) => x.localeCompare(y, 'bg'));

// Правила по номер на събитие (за двегодишните двойки "826/827" - и двата номера).
const ruleOf = new Map();
for (const r of rules) for (const id of String(r.id).split('/')) ruleOf.set(id, r);

const T = { fixed: {}, easter: {}, nth: [] };     // шаблонът
const nameSets = { fixed: {}, easter: {}, nth: {} };
const add = (bucket, key, ev) => {
  const list = ((bucket[key] ??= []));
  if (!list.some(e => e.c === ev.c && e.t === ev.t)) list.push(ev);
};
const seen = new Set();
const descOwner = [];                              // [описание-ид, файл]
let warn = 0;

for (const [date, evs] of Object.entries(bg).sort()) {
  for (const [id, e] of Object.entries(evs)) {
    const rule = ruleOf.get(id);
    if (!rule) { warn++; console.warn('Без правило:', date, id); continue; }
    const r = rule.rule;
    const bucket = r.type === 'fixed' ? 'fixed' : r.type === 'easter' ? 'easter' : 'nth';
    const key = r.type === 'fixed' ? r.date : r.type === 'easter' ? String(r.offset) : `${r.month}-${r.weekday}-${r.nth}`;
    // Грешно класифицирани "именни" записи, които всъщност са световни дни.
    let cat = e.cat, title = e.title, nm = e.names;
    if (cat === 'imen' && nm?.length === 1 && /^Световен ден/.test(nm[0])) { cat = 'svet'; title = nm[0]; nm = null; }
    if (cat === 'imen') { (nameSets[bucket][key] ??= []).push(...cleanNames(nm)); continue; }
    const uid = bucket + key + '|' + cat + '|' + title;
    if (seen.has(uid)) continue;
    seen.add(uid);
    const ev = { c: cat, t: fixScript(title).trim() };
    // описание: нашият или съседния (двегодишен) номер
    const text = [...String(rule.id).split('/').reverse()].map(i => descText(details[i]?.text)).find(Boolean);
    if (text) { ev.d = id; descOwner.push([id, bucket === 'fixed' ? key.slice(0, 2) : 'm', text]); }
    if (bucket === 'nth') {
      let o = T.nth.find(x => x.m === r.month && x.w === r.weekday && x.n === r.nth);
      if (!o) T.nth.push(o = { m: r.month, w: r.weekday, n: r.nth, e: [] });
      o.e.push(ev);
    } else add(T[bucket], key, ev);
  }
}

function descText(raw) {
  if (!raw || /Enable JavaScript and cookies|Ray ID/.test(raw)) return '';
  const lines = raw.split('\n');
  const k = lines.findIndex(l => l.includes('/ Категория:'));
  if (k < 0) return '';
  const body = [];
  for (const l of lines.slice(k + 1)) {
    if (/^Събития за следващ месец/.test(l) || l.trim() === 'Сподели') break;
    body.push(l.trim());
  }
  const text = fixScript(body.join('\n')).replace(/\n{3,}/g, '\n\n').trim();
  return text.length < 25 || /^Именници/.test(text) ? '' : text;
}

// Имената: bg_static (ММ-ДД), bg_movable (отместване от Великден) + внесените от bgzona.
for (const kind of ['fixed', 'easter']) {
  const keys = new Set([...Object.keys(names[kind]), ...Object.keys(nameSets[kind])]);
  for (const key of keys) {
    const all = sortNames(cleanNames([...(names[kind][key] ?? []), ...(nameSets[kind][key] ?? [])]));
    if (all.length) (T[kind][key] ??= []).unshift({ c: 'imen', n: all });
  }
}
for (const key of Object.keys(nameSets.nth)) {
  const [m, w, n] = key.split('-').map(Number);
  const o = T.nth.find(x => x.m === m && x.w === w && x.n === n);
  o.e.unshift({ c: 'imen', n: sortNames(nameSets.nth[key]) });
}
T.fixed = Object.fromEntries(Object.entries(T.fixed).sort());
T.easter = Object.fromEntries(Object.entries(T.easter).sort((a, b) => a[0] - b[0]));

// Описания по месеци (+ "m" за подвижните).
const files = {};
for (const [id, f, text] of descOwner) (files[f] ??= {})[id] = text;
rmSync(out + 'desc', { recursive: true, force: true });
mkdirSync(out + 'desc', { recursive: true });
writeFileSync(out + 'events.json', JSON.stringify(T));
let total = 0;
for (const [f, data] of Object.entries(files)) { const s = JSON.stringify(data); total += s.length; writeFileSync(`${out}desc/${f}.json`, s); }
const cnt = o => Object.values(o).reduce((a, l) => a + l.length, 0);
console.log(`events.json: ${(JSON.stringify(T).length / 1024).toFixed(0)} КБ; фиксирани дни ${Object.keys(T.fixed).length}, събития ${cnt(T.fixed)}; Великден-отмествания ${Object.keys(T.easter).length}; правила nth ${T.nth.length}`);
console.log(`описания: ${descOwner.length} в ${Object.keys(files).length} файла, ${(total / 1024).toFixed(0)} КБ общо; предупреждения: ${warn}`);
