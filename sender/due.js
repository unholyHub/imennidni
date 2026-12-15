// Дали сега е времето за известието? at = "ЧЧ:ММ" по софийско време (по подразбиране 09:00).
// Workflow-ът тече на всеки 30 минути, затова се праща в получасовия прозорец, започващ от избрания час.
const SLOT = 30;
function sofiaMinutes(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Sofia', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map(x => [x.type, x.value]));
  return +p.hour * 60 + +p.minute;
}
function due(at, now = new Date()) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(at || '09:00');
  if (!m) return true;                       // неразпознат час - по-добре да се прати
  const target = +m[1] * 60 + +m[2];
  return (sofiaMinutes(now) - target + 1440) % 1440 < SLOT;
}
module.exports = { due, sofiaMinutes };
