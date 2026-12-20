const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? '', className: cls ?? '' });
const today = sofiaDay();
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const animate = (node, frames, ms = 240) => { if (!reduce.matches && node.animate) node.animate(frames, { duration: ms, easing: 'cubic-bezier(.2,.8,.2,1)' }); };
const fadeUp = [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }];
const slideIn = dir => [{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'none' }];
let slide = 0, shown = '';
let selected = location.hash.match(/^#d=(\d{4}-\d\d-\d\d)$/)?.[1] || today;
let [year, month] = selected.split('-').map(Number);
let events = {}, enabled = Object.keys(CATS), view = 'cal', request = 0;

const visible = (all, day) => (all[day] || []).filter(e => e.off || enabled.includes(e.cat));
const longDate = day => new Date(day + 'T12:00').toLocaleDateString('bg-BG', { day: 'numeric', month: 'long', year: 'numeric' });

const catOf = e => e.off ? 'off' : e.cat;
const chip = e => e.off ? 'Почивен ден' : e.cat === 'uch' && /ваканция/i.test(e.title) ? 'Ученическа ваканция' : CATS[e.cat];
const dots = cats => { const s = el('s', null, 'dots'); cats.forEach(c => s.append(el('i', null, 'c-' + c))); return s; };

function row(day, text, right, cats = []) {
  const li = el('li');
  const a = el('a');
  a.href = '#d=' + day;
  a.append(...(cats.length ? [dots(cats)] : []), el('span', text), el('b', right ?? '›'));
  li.append(a);
  return li;
}

function render() {
  $('month').textContent = new Date(year, month - 1).toLocaleDateString('bg-BG', { month: 'long', year: 'numeric' });
  $('cal').hidden = view !== 'cal';
  $('list').hidden = view !== 'list';
  $('dayList').hidden = view !== 'cal';
  $('tabCal').classList.toggle('on', view === 'cal');
  $('tabList').classList.toggle('on', view === 'list');

  const cells = [];
  for (let i = (new Date(year, month - 1, 1).getDay() + 6) % 7; i > 0; i--) cells.push(el('span'));
  const rows = [];
  for (let d = 1, n = new Date(year, month, 0).getDate(); d <= n; d++) {
    const day = `${year}-${pad(month)}-${pad(d)}`;
    const list = visible(events, day);
    const b = el('button', d);
    const cats = [...new Set(list.map(catOf))];
    if (cats.length) b.append(dots(cats));
    if (list.some(e => e.cat === 'uch')) b.classList.add('uch');
    if (list.some(e => e.off)) b.classList.add('off');
    if (day === today) b.classList.add('today');
    if (day === selected) b.classList.add('sel');
    b.onclick = () => { selected = day; render(); animate($('dayList'), fadeUp, 180); };
    cells.push(b);
    if (list.length) rows.push(row(day, list.map(label).join(' · '), d, cats));
  }
  $('grid').replaceChildren(...cells);
  $('dayList').replaceChildren(...visible(events, selected).map(e => row(selected, label(e), undefined, [catOf(e)])));
  $('list').replaceChildren(...rows);
  if (slide) { const d = slide; slide = 0; [$('cal'), $('list'), $('dayList')].forEach(n => animate(n, slideIn(d))); }
}

async function load() {
  const mine = ++request;
  events = {};
  $('msg').textContent = '';
  render();
  try {
    const data = await yearEvents(year);
    if (mine !== request) return;
    events = data;
  } catch (err) {
    if (mine !== request) return;
    $('msg').textContent = err.message;
  }
  render();
}

function step(delta) {
  const d = new Date(year, month - 1 + delta);
  year = d.getFullYear(); month = d.getMonth() + 1;
  selected = `${year}-${pad(month)}-01`;
  slide = delta;
  load();
}
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('tabCal').onclick = () => { view = 'cal'; render(); animate($('cal'), fadeUp, 180); };
$('tabList').onclick = () => { view = 'list'; render(); animate($('list'), fadeUp, 180); };
// Плъзгане наляво/надясно сменя месеца.
let touchX = null;
$('main').addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, { passive: true });
$('main').addEventListener('touchend', e => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  touchX = null;
  if (Math.abs(dx) > 70) step(dx < 0 ? 1 : -1);
}, { passive: true });

// Търсене по начало на име (отделен екран #q), в текущата година.
$('search').oninput = async () => {
  const q = $('search').value.trim().toLocaleLowerCase('bg');
  if (q.length < 2) { $('results').replaceChildren(el('li', 'Въведи поне две букви.', 'hint')); return; }
  let all;
  try { all = await yearEvents(+today.slice(0, 4)); } catch (err) { $('results').replaceChildren(el('li', err.message, 'hint')); return; }
  if (q !== $('search').value.trim().toLocaleLowerCase('bg')) return;
  const found = [];
  for (const [day, list] of Object.entries(all))
    for (const e of list) {
      const hits = (e.names || []).filter(n => n.toLocaleLowerCase('bg').startsWith(q));
      if (hits.length) found.push(row(day, `${hits.join(', ')} - ${longDate(day)}`, undefined, ['imen']));
    }
  $('results').replaceChildren(...(found.length ? found : [el('li', 'Няма такова име.', 'hint')]));
};

// Екрани: календар, търсене (#q), подробности за ден (#d=...), настройки (#s)
async function route() {
  const day = location.hash.match(/^#d=(\d{4}-\d\d-\d\d)$/)?.[1];
  const screen = day ? 'detail' : location.hash === '#s' ? 'settings' : location.hash === '#q' ? 'search' : 'main';
  $('main').hidden = screen !== 'main';
  $('searchPage').hidden = screen !== 'search';
  $('detail').hidden = screen !== 'detail';
  $('settings').hidden = screen !== 'settings';
  $('back').hidden = screen !== 'detail';
  for (const [id, name] of [['tabHome', 'main'], ['tabSearch', 'search'], ['tabSettings', 'settings']])
    $(id).classList.toggle('on', name === screen || (screen === 'detail' && name === 'main'));
  if (screen === 'settings') refreshSub();
  if (screen !== shown) {
    const node = { main: $('main'), search: $('searchPage'), detail: $('detail'), settings: $('settings') }[screen];
    animate(node, screen === 'detail' ? slideIn(1) : fadeUp);
    shown = screen;
  }
  if (screen === 'search' && !$('results').children.length) $('search').oninput();
  if (!day) return;
  const box = $('detail');
  try {
    const list = (await yearEvents(+day.slice(0, 4)))[day] || [];
    if (location.hash !== '#d=' + day) return;
    const cards = list.map(e => {
      const card = el('div', null, 'card c-' + catOf(e));
      card.append(el('small', chip(e), 'chip'), el('h3', e.title));
      if (e.names) card.append(el('p', e.names.join(', ')));
      if (e.d) {
        const more = document.createElement('details');
        more.append(el('summary', 'Подробности'));
        more.ontoggle = async () => {
          if (!more.open || more.dataset.loaded) return;
          more.dataset.loaded = 1;
          const text = await description(e);
          more.append(...(text ? text.split(/\n+/).map(p => el('p', p)) : [el('p', 'Няма повече информация.')]));
        };
        card.append(more);
      }
      return card;
    });
    box.replaceChildren(el('h2', longDate(day)), ...(cards.length ? cards : [el('p', 'Няма събития.')]));
  } catch (err) { box.replaceChildren(el('p', err.message)); }
}
window.onhashchange = route;
$('back').onclick = () => { history.length > 1 ? history.back() : (location.hash = ''); };
// Второ натискане на „Календар“ (когато календарът вече е отворен) връща на днешния ден.
function goToday() {
  const [y, m] = today.split('-').map(Number);
  const delta = (y - year) * 12 + (m - month);
  selected = today;
  scrollTo({ top: 0, behavior: reduce.matches ? 'auto' : 'smooth' });
  if (delta) { year = y; month = m; slide = Math.sign(delta); load(); }
  else { render(); animate($('dayList'), fadeUp, 180); }
}
$('tabHome').onclick = () => { if (shown === 'main') goToday(); else location.hash = ''; };
$('tabSearch').onclick = () => { location.hash = 'q'; };
$('tabSettings').onclick = () => { location.hash = 's'; };

// Свои иконки за категориите (24x24, линии).
const ICONS = {
  imen: '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M3 7h18v3H3zM12 7v13M12 7c-1-3-5-3-5-1s3 1 5 1c2 0 5 1 5-1s-4-2-5 1"/>',
  prazn: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
  prav: '<path d="M12 3v18M7 8h10M9 21h6"/>',
  svet: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  uch: '<path d="M2 9l10-5 10 5-10 5zM6 11.5V16c2 2.5 10 2.5 12 0v-4.5M22 9v6"/>',
  drugi: '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>'
};
const svg = (body, cls) => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

function renderFilters() {
  $('filters').replaceChildren(...Object.entries(CATS).map(([key, name]) => {
    const l = el('label', null, 'opt');
    l.style.setProperty('--c', `var(--c-${key})`);
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: enabled.includes(key) });
    box.onchange = async () => {
      enabled = box.checked ? [...enabled, key] : enabled.filter(k => k !== key);
      await setEnabled(enabled);
      render();
    };
    const ico = el('span', null, 'ico');
    ico.innerHTML = svg(ICONS[key], '');
    const tick = el('span', null, 'tick');
    tick.innerHTML = svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', '');
    l.append(box, ico, el('span', name), tick);
    return l;
  }));
}

const status = t => { $('status').textContent = t; };
const allowed = async () => await Notification.requestPermission() === 'granted' || (status('Известията не са разрешени.'), false);
const keyBytes = s => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

// Абонаментът + избраният час (чете се от sender/send.js).
async function subJson() {
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  return sub && JSON.stringify({ ...sub.toJSON(), notifyAt: $('at').value || '09:00' });
}
async function refreshSub() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  const json = await subJson();
  $('sub').hidden = $('copy').hidden = !json;
  if (json) $('sub').value = json;
  return json;
}

$('subscribe').onclick = async () => {
  if (!VAPID_PUBLIC_KEY) return status('Първо сложи публичния ключ в config.js (виж README).');
  try {
    if (!await allowed()) return;
    const reg = await navigator.serviceWorker.ready;
    await reg.pushManager.getSubscription()
      || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
    await refreshSub();
    status('Копирай абонамента в GitHub secret PUSH_SUBSCRIPTION.');
  } catch (err) { status('Грешка: ' + err.message); }
};
$('at').onchange = async () => {
  await setNotifyAt($('at').value || '09:00');
  status(await refreshSub() ? 'Часът е запазен. Копирай абонамента отново в secret PUSH_SUBSCRIPTION.' : 'Часът е запазен.');
};
$('copy').onclick = () => navigator.clipboard.writeText($('sub').value).then(() => status('Копирано.'));
$('test').onclick = async () => { if (await allowed()) await notifyToday(await navigator.serviceWorker.ready); };

// Предложение за инсталиране.
let deferred;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone;
const noInstall = () => { try { return localStorage.getItem('noInstall'); } catch { return ''; } };
function showInstall() {
  const can = !standalone && (deferred || ios);
  $('install').hidden = !can || !!noInstall();
  $('install2').hidden = !can;
  $('installText').textContent = ios && !deferred ? 'Инсталирай: натисни „Споделяне“, после „Добави към началния екран“.' : 'Инсталирай приложението на телефона си.';
  $('installBtn').hidden = !deferred;
}
async function doInstall() {
  if (!deferred) return status('Натисни „Споделяне“ в браузъра, после „Добави към началния екран“.');
  deferred.prompt();
  await deferred.userChoice;
  deferred = null;
  showInstall();
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; showInstall(); });
addEventListener('appinstalled', () => { deferred = null; showInstall(); });
$('installBtn').onclick = $('install2').onclick = doInstall;
$('installX').onclick = () => { try { localStorage.setItem('noInstall', '1'); } catch {} showInstall(); };

(async () => {
  showInstall();
  enabled = await getEnabled();
  $('at').value = await getNotifyAt();
  renderFilters();
  route();
  load();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
})();
