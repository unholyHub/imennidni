// Общо за страницата и service worker-а.
// Данните са шаблон по дати (data/events.json) - без значение от годината.
// Подвижните събития се смятат по правила (отместване от Великден, n-ти ден от седмицата в месеца).
// "moves": празници с обичайна дата md, които БПЦ мести – ако денят от седмицата е в w (0 = неделя),
// или ако отместването от Великден е в ea. Тогава отиват на md + to дни или на Великден + toE дни.
// "last": "ММ-ДД" на събитие – показва се само до тази дата в годината (напр. Петровите пости).
const CATS = { imen: 'Именни дни', prazn: 'Празници и обичаи', prav: 'Църковни празници', svet: 'Световни и професионални дни', uch: 'Ученически', drugi: 'Други' };
const sofiaDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sofia' }).format(new Date());
const label = e => e.names ? 'Имен ден: ' + e.names.join(', ') : e.title;
const pad2 = n => String(n).padStart(2, '0');

// Православен Великден (юлианско изчисление + 13 дни).
function easter(y) {
  const d = (19 * (y % 19) + 15) % 30;
  const e = (2 * (y % 4) + 4 * (y % 7) - d + 34) % 7;
  const m = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1;
  return Date.UTC(y, m - 1, day + 13);
}

const getJson = async url => { const r = await fetch(url); if (!r.ok) throw new Error('Липсва ' + url); return r.json(); };
let templateP;
const template = () => templateP ??= getJson('data/events.json').catch(err => { templateP = null; throw err; });

// Събитията за един ден по шаблона. Връща [{cat,title,names?,f?,d?}].
function eventsOn(tpl, day) {
  const [y, m, d] = day.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d), md = `${pad2(m)}-${pad2(d)}`;
  const found = [];
  const push = (list, f) => (list || []).forEach(e => { if (!(e.last && md > e.last)) found.push({ cat: e.c, title: e.t, names: e.n, d: e.d, f }); });
  push(tpl.fixed[md], pad2(m));
  const ey = easter(y);
  push(tpl.easter[Math.round((t - ey) / 864e5)], 'm');
  const dow = new Date(t).getUTCDay();
  for (const r of tpl.nth) if (r.m === m && r.w === dow && r.n === Math.ceil(d / 7)) push(r.e, 'm');
  for (const r of tpl.moves || []) {
    const [bm, bd] = r.md.split('-').map(Number), base = Date.UTC(y, bm - 1, bd);
    let at = base;
    if (r.w?.includes(new Date(base).getUTCDay()) || r.ea?.includes(Math.round((base - ey) / 864e5)))
      at = r.toE != null ? ey + r.toE * 864e5 : base + r.to * 864e5;
    if (at === t) push(r.e, pad2(bm));
  }
  // Всички имена за деня - в един запис.
  const names = [...new Set(found.filter(e => e.names).flatMap(e => e.names))].sort((a, b) => a.localeCompare(b, 'bg'));
  const rest = found.filter(e => !e.names);
  return names.length ? [{ cat: 'imen', title: 'Имен ден', names }, ...rest] : rest;
}

// Официални почивни дни: записани по години в data/holidays/<година>.json (теглят се от build/holidays.mjs).
// Ако годината я няма, се ползва вграден списък с постоянните почивни дни.
const offCache = {};
function offDays(year) {
  return offCache[year] ??= getJson(`data/holidays/${year}.json`).then(j => j.days).catch(() => {
    const days = {};
    for (const [md, t] of [['01-01', 'Нова година'], ['03-03', 'Ден на Освобождението'], ['05-01', 'Ден на труда'], ['05-06', 'Гергьовден'],
      ['05-24', 'Ден на светите братя Кирил и Методий'], ['09-06', 'Съединението'], ['09-22', 'Ден на независимостта'],
      ['12-24', 'Коледа'], ['12-25', 'Коледа'], ['12-26', 'Коледа']]) days[`${year}-${md}`] = t;
    const e = easter(year);
    for (let o = -2; o <= 1; o++) days[new Date(e + o * 864e5).toISOString().slice(0, 10)] = 'Великден';
    return days;
  });
}

// Ученически ваканции и неучебни дни (data/school.json): { "ГГГГ-ММ-ДД": [заглавия] }, периодите са включително.
let schoolP;
const schoolDays = () => schoolP ??= getJson('data/school.json').then(j => {
  const days = {};
  for (const p of j.periods)
    for (let t = Date.parse(p.from); t <= Date.parse(p.to); t += 864e5) (days[new Date(t).toISOString().slice(0, 10)] ??= []).push(p.title);
  return days;
}).catch(() => { schoolP = null; return {}; });

// Всички дни на годината: { "ГГГГ-ММ-ДД": [събития] }.
async function yearEvents(year) {
  const [tpl, off, school] = await Promise.all([template(), offDays(year), schoolDays()]);
  const res = {};
  for (let t = Date.UTC(year, 0, 1); new Date(t).getUTCFullYear() === year; t += 864e5) {
    const day = new Date(t).toISOString().slice(0, 10);
    const list = eventsOn(tpl, day);
    if (off[day]) list.unshift({ cat: 'prazn', title: off[day] === 'Почивен ден' ? off[day] : 'Почивен ден: ' + off[day], off: true });
    for (const title of school[day] || []) list.push({ cat: 'uch', title });
    if (list.length) res[day] = list;
  }
  return res;
}

// Описание на събитие (data/desc/<месец|m>.json), зарежда се при отваряне.
const descCache = {};
async function description(e) {
  if (!e.d) return '';
  try { return (await (descCache[e.f] ??= getJson(`data/desc/${e.f}.json`)))[e.d] || ''; } catch { return ''; }
}

// Настройките са в Cache Storage - достъпно и от service worker-а.
// "known" са категориите, съществували при записа: добавените след това са включени, докато не бъдат изключени.
async function getEnabled() {
  const c = await caches.open('settings'), r = await c.match('enabled');
  if (!r) return Object.keys(CATS);
  const k = await c.match('known'), known = k ? await k.json() : ['imen', 'prazn', 'prav', 'svet', 'drugi'];
  return [...await r.json(), ...Object.keys(CATS).filter(key => !known.includes(key))];
}
async function setEnabled(v) {
  const c = await caches.open('settings');
  await c.put('enabled', new Response(JSON.stringify(v)));
  await c.put('known', new Response(JSON.stringify(Object.keys(CATS))));
}

// Час на известието (локална настройка; влиза в абонамента, който се копира в GitHub).
async function getNotifyAt() {
  const r = await (await caches.open('settings')).match('notifyAt');
  return r ? r.json() : '09:00';
}
const setNotifyAt = async v => (await caches.open('settings')).put('notifyAt', new Response(JSON.stringify(v)));

async function notifyToday(registration) {
  const day = sofiaDay();
  let body;
  try {
    const events = await yearEvents(+day.slice(0, 4));
    const enabled = await getEnabled();
    body = (events[day] || []).filter(e => e.off || enabled.includes(e.cat)).map(label).join('\n') || 'Няма събития за днес.';
  } catch { body = 'Събитията не можаха да се заредят. Отвори приложението.'; }
  const [y, m, d] = day.split('-');
  await registration.showNotification(`Днес, ${d}.${m}.${y}`, { body, icon: 'icon-192.png', tag: day, data: { day } });
}
