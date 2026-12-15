// Изпраща празен push. Работи в GitHub Actions (на всеки 30 минути) или от crontab на твой сървър.
// Часът на известието идва от приложението: в абонамента има поле "notifyAt" (напр. "08:30").
const webpush = require('web-push');
const { due } = require('./due');
const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_SUBSCRIPTION, VAPID_SUBJECT, FORCE } = process.env;
if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !PUSH_SUBSCRIPTION) {
  console.error('Липсва VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY или PUSH_SUBSCRIPTION');
  process.exit(1);
}
const { notifyAt, ...subscription } = JSON.parse(PUSH_SUBSCRIPTION);
if (!FORCE && !due(notifyAt)) { console.log(`Не е времето (избран час ${notifyAt || '09:00'}, София).`); process.exit(0); }
webpush.setVapidDetails(VAPID_SUBJECT || 'https://github.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
webpush.sendNotification(subscription, null, { TTL: 12 * 3600, urgency: 'high' })
  .then(r => console.log('Изпратено, HTTP', r.statusCode))
  .catch(e => { console.error('Грешка', e.statusCode || '', e.body || e.message); process.exit(1); });
