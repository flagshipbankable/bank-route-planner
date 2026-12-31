// Dates are plain text (2027-01-12) and times are minutes after midnight, so
// nothing shifts when a phone changes time zone.
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const OFFICE_ZONE = 'America/Indiana/Indianapolis';

const parse = (s) => new Date(`${s}T12:00:00Z`);
const text = (d) => d.toISOString().slice(0, 10);
export const addDays = (s, n) => text(new Date(parse(s).getTime() + n * 864e5));
export const addMonths = (s, n) => {
  const d = parse(s);
  const day = d.getUTCDate();
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0, 12));
  return text(new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(day, last.getUTCDate()), 12)));
};
export const weekday = (s) => parse(s).getUTCDay();
export const month = (s) => parse(s).getUTCMonth();
export const year = (s) => parse(s).getUTCFullYear();
export const dayNumber = (s) => parse(s).getUTCDate();
export const monday = (s) => addDays(s, -((weekday(s) + 6) % 7));
export const longDate = (s) => `${DAYS[weekday(s)]}, ${MONTHS[month(s)]}\u00a0${dayNumber(s)}`;
export const shortDate = (s) => `${MONTHS[month(s)].slice(0, 3)}\u00a0${dayNumber(s)}`;
export const dayDate = (s) => `${DAYS[weekday(s)].slice(0, 3)}, ${shortDate(s)}`;

// Today and the current time at the office (Eastern), wherever the phone is.
export function officeNow(at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: OFFICE_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
export const toMinutes = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };
export const clock = (t) => { const n = ((Math.round(t) % 1440) + 1440) % 1440; const h = Math.floor(n / 60); return `${((h + 11) % 12) + 1}:${String(n % 60).padStart(2, '0')}\u00a0${h < 12 ? 'AM' : 'PM'}`; };
export const clockShort = (t) => clock(t).replace(/\u00a0.*/, '');
export const duration = (m) => { const n = Math.max(0, Math.round(m)); const h = Math.floor(n / 60); return h ? `${h} hr${n % 60 ? ` ${n % 60} min` : ''}` : `${n} min`; };

// Bank holidays: the Federal Reserve's list. One that lands on a Sunday is
// taken on Monday. One that lands on a Saturday isn't moved to Friday.
const cache = {};
export function holidays(y) {
  if (cache[y]) return cache[y];
  const nth = (m, wd, n) => { const first = new Date(Date.UTC(y, m, 1, 12)); return text(new Date(Date.UTC(y, m, 1 + ((wd - first.getUTCDay() + 7) % 7) + (n - 1) * 7, 12))); };
  const lastMonday = (m) => { const end = new Date(Date.UTC(y, m + 1, 0, 12)); return text(new Date(end.getTime() - ((end.getUTCDay() + 6) % 7) * 864e5)); };
  const out = {};
  const fixed = (m, d, name) => { const s = text(new Date(Date.UTC(y, m, d, 12))); const w = weekday(s); if (w === 0) out[addDays(s, 1)] = name; else out[s] = name; };
  fixed(0, 1, 'New Year’s Day');
  out[nth(0, 1, 3)] = 'Martin Luther King Jr. Day';
  out[nth(1, 1, 3)] = 'Presidents’ Day';
  out[lastMonday(4)] = 'Memorial Day';
  fixed(5, 19, 'Juneteenth');
  fixed(6, 4, 'Independence Day');
  out[nth(8, 1, 1)] = 'Labor Day';
  out[nth(9, 1, 2)] = 'Columbus Day';
  fixed(10, 11, 'Veterans Day');
  out[nth(10, 4, 4)] = 'Thanksgiving';
  fixed(11, 25, 'Christmas');
  cache[y] = out;
  return out;
}
export const holiday = (s) => holidays(year(s))[s] || '';
export const isWeekend = (s) => weekday(s) === 0 || weekday(s) === 6;
export const isWorkday = (s) => !isWeekend(s) && !holiday(s);
