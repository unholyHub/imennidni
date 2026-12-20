importScripts('config.js', 'common.js');
const CACHE = 'imennidni-v15';
const FILES = ['./', 'index.html', 'style.css', 'config.js', 'common.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'data/events.json', 'data/school.json'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'settings').map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Първо мрежата, кешът е за офлайн.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    try {
      const res = await fetch(e.request);
      if (res.ok) (await caches.open(CACHE)).put(e.request, res.clone());
      return res;
    } catch (err) {
      const hit = await caches.match(e.request);
      if (hit) return hit;
      throw err;
    }
  })());
});
self.addEventListener('push', e => e.waitUntil(notifyToday(self.registration)));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.openWindow('./#d=' + e.notification.data.day));
});
