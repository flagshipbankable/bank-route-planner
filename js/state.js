// What's on screen (S), what's saved (D), and the questions the screens ask.
import { SETTINGS } from '../settings.js';
import * as store from './store.js';
import { DATA } from './data.js';
import { addDays, addMonths, isWorkday, month, officeNow, shortDate, toMinutes, weekday } from './dates.js';
import { planner, townsOf, routeName, walk, choose } from './engine.js';

const DRAFT = 'routes-draft';
export const S = {
  screen: 'today', date: null, region: null, near: null, ill: false,
  leave: toMinutes(SETTINGS.leave), back: toMinutes(SETTINGS.back),
  sel: 0, more: 0, via: '', want: null, later: null, picked: null, miss: '', list: null, open: null, msg: '',
  mode: 'routes', reach: 'near', drive: false, town: null, trip: null, visit: null, branch: null, from: 'today',
  view: 'v', county: 'Madison', logMonth: null, logTrip: null, logTab: 'm', who: false, find: null, update: false,
};
export let D = { trips: [], visits: [], partners: [], prefs: [] };

const watchers = new Set();
export const onRender = (fn) => watchers.add(fn);
export function redraw() { watchers.forEach((fn) => fn()); }
export function set(patch) { Object.assign(S, patch); keepDraft(); redraw(); }
export function go(screen, patch = {}) {
  const same = S.screen === screen;
  if (screen === 'branch' && patch.from && patch.from !== 'branch') S.origin = patch.from;
  Object.assign(S, { msg: '', open: null, later: null, find: null }, patch, { screen });
  keepDraft();
  if (!same) history.pushState(null, '', `#${screen}`);
  redraw();
  if (!same) document.querySelector('main')?.scrollTo(0, 0);
}
addEventListenerSafe('popstate', () => { const s = location.hash.slice(1); Object.assign(S, { screen: SCREENS.includes(s) ? s : 'today', find: null }); fixScreen(); redraw(); });
function addEventListenerSafe(name, fn) { if (typeof window !== 'undefined') window.addEventListener(name, fn); }
export const SCREENS = ['today', 'plan', 'towns', 'day', 'trip', 'take', 'note', 'branch', 'partners', 'map', 'year', 'log', 'settings'];

// A screen that needs something that's gone falls back to a safe one.
export function fixScreen() {
  if ((S.screen === 'trip' || S.screen === 'take') && !trip(S.trip)) S.screen = 'today';
  if (S.screen === 'note' && !D.visits.some((v) => v.id === S.visit)) S.screen = 'today';
  if (S.screen === 'branch' && !S.branch) S.screen = 'partners';
  if (S.screen === 'day' && !S.list) S.screen = 'plan';
}

// The day being planned survives closing the app.
function keepDraft() {
  try {
    const { screen, date, region, near, ill, leave, back, picked, reach, drive, trip: t, visit, branch, from, road } = S;
    localStorage.setItem(DRAFT, JSON.stringify({ saved: today(), screen, date, region, near, ill, leave, back, picked, reach, drive, trip: t, visit, branch, from, road, list: S.list && S.list.map(stopOut) }));
  } catch { /* storage is off: nothing to keep */ }
}
export function restoreDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT) || 'null');
    if (!d || d.saved !== today()) return;
    const { saved, list, ...rest } = d;
    Object.assign(S, rest, { list: list && list.map(stopIn) });
  } catch { /* start fresh */ }
}

export async function reload() {
  D = await store.readAll();
  redraw();
}

export const today = () => officeNow().date;
export const pref = (id) => D.prefs.find((p) => p.id === id) || null;
export const focus = () => (pref('focus') && pref('focus').months) || SETTINGS.focus;
export const hidden = () => !!pref('hide') && pref('hide').date === today();
export const setHidden = (on) => { Object.assign(S, { want: null, sel: 0, more: 0, later: null }); return store.saveOne('prefs', { id: 'hide', date: on ? today() : '' }); };

export function nextUsualDay(after = today()) {
  const taken = new Set(D.trips.map((t) => t.date));
  for (let i = 1; i < 60; i += 1) { const d = addDays(after, i); if (isWorkday(d) && SETTINGS.usualDays.includes(weekday(d)) && !taken.has(d)) return d; }
  return addDays(after, 1);
}
export const planDate = () => S.date || nextUsualDay();

// ---- Branches and stops

// A saved stop keeps its own copy of the name and address, so old trips read
// right even after a branch closes.
export const stopOut = (s) => ({ id: s.b.id, name: s.b.name, addr: s.b.addr, city: s.b.city, town: s.b.t.n, len: s.len || SETTINGS.visitMinutes, ...(s.time != null ? { time: s.time } : {}), ...(s.state ? { state: s.state, at: s.at } : {}), ...(s.planned !== undefined ? { planned: s.planned } : {}) });
export function stopIn(o) {
  const found = DATA.byId.get(o.id);
  if (found) return { ...o, b: found };
  const t = DATA.townByName.get(o.town) || DATA.towns[0];
  const hub = DATA.branches[t.hub];
  return { ...o, b: { ...hub, id: o.id, name: o.name, addr: o.addr, city: o.city, gone: true } };
}
export const branchCopy = (b) => ({ id: b.id, name: b.name, addr: b.addr, city: b.city, town: b.t.n, region: b.t.r, county: b.county });
export const placeText = (b) => `${b.addr}, ${b.city}`;

// ---- Visits

// Ways of being in touch. Everything is kept as a visit record with a "how".
export const HOW = { visit: 'In person', call: 'Phone call', video: 'Video call', halfway: 'Halfway meeting' };
export const howOf = (v) => v.how || 'visit';
export const isMeeting = (v) => howOf(v) !== 'call';
export const visitsTo = (id) => D.visits.filter((v) => v.branch.id === id).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.createdAt < b.createdAt ? 1 : -1));
export const pastWith = (id) => { const now = today(); return visitsTo(id).filter((v) => v.date <= now); };
// Video calls and halfway meetings still ahead
export const comingUp = () => { const now = today(); return D.visits.filter((v) => (howOf(v) === 'video' || howOf(v) === 'halfway') && (v.date > now || (v.date === now && !v.talk && !v.who && !v.tags.length))).sort((a, b) => (`${a.date}${a.time}` < `${b.date}${b.time}` ? -1 : 1)); };
const latest = (keep) => { const now = today(); const m = new Map(); for (const v of D.visits) if (v.date <= now && keep(v) && !(m.get(v.branch.id) > v.date)) m.set(v.branch.id, v.date); return m; };
// Branches you've met with: in person, by video, or halfway. A phone call alone doesn't count.
export const visitedMap = () => latest(isMeeting);
// For partner reminders a real conversation by phone counts too, but not a message left.
const reachedMap = () => latest((v) => isMeeting(v) || !v.tags.includes('Left a message'));
export const trip = (date) => D.trips.find((t) => t.date === date) || null;
// Branches on days still ahead, so they aren't suggested twice.
export function plannedIds(except) {
  const now = today();
  const ids = new Set();
  for (const t of D.trips) if (t.date !== except && t.date >= now && t.status !== 'done') t.stops.forEach((s) => { if (s.state !== 'skipped') ids.add(s.id); });
  return ids;
}

// ---- Partners

export const EVERY = [[0, 'Don’t remind me'], [2, 'Every 2 months'], [3, 'Every 3 months'], [4, 'Every 4 months'], [6, 'Every 6 months'], [12, 'Once a year']].map(([v, l]) => ({ v: String(v), l }));
export const partnerId = (branchId) => `p-${branchId}`;
export const partnerOf = (branchId) => D.partners.find((p) => p.id === partnerId(branchId)) || null;

export function partners(date = planDate(), region = null) {
  const now = today();
  const seen = reachedMap();
  const ahead = comingUp();
  const limit = addDays(date > now ? date : now, SETTINGS.partnerNoticeDays);
  return D.partners.map((p) => {
    const b = DATA.byId.get(p.branch.id) || stopIn({ ...p.branch }).b;
    const last = [p.last || '', seen.get(p.branch.id) || ''].sort().pop();
    const clockFrom = last || p.since || '';
    const when = p.every ? (clockFrom ? addMonths(clockFrom, p.every) : now) : '';
    const on = D.trips.find((t) => t.date >= now && t.status !== 'done' && t.stops.some((s) => s.id === p.branch.id && !s.state)) || ahead.find((v) => v.branch.id === p.branch.id);
    const home = b.t.r;
    const rest = p.snooze === 'region' ? region !== home || p.skip === date : !!p.snooze && p.snooze > (date > now ? date : now);
    const soon = !!when && !on && when <= limit;
    const status = on ? (on.stops ? `On your ${shortDate(on.date)} route` : `${HOW[howOf(on)]} ${shortDate(on.date)}`) : rest && soon ? (p.snooze === 'region' ? `Waiting for ${home}` : `Snoozed to ${shortDate(p.snooze)}`)
      : !when ? 'No reminder set' : when < now ? `Due since ${shortDate(when)}` : `Due ${shortDate(when)}`;
    return { ...p, b, last, when, on, region: home, far: b.t.far, rest, isDue: soon && !rest, wouldBe: soon, status };
  }).sort((a, b) => ((a.when || '9') < (b.when || '9') ? -1 : 1));
}
export function snooze(p, value) {
  Object.assign(S, { later: null, want: S.want === p.id ? null : S.want, sel: 0 });
  const { b, last, when, on, region, far, rest, isDue, wouldBe, status, ...record } = p;
  const planning = S.screen === 'plan';
  return store.saveOne('partners', { ...record, snooze: value, skip: value === 'region' && planning ? planDate() : '' });
}
export function setPartner(b, patch) {
  const old = partnerOf(b.id);
  return store.saveOne('partners', { every: 6, snooze: '', skip: '', last: '', since: today(), ...(old || {}), ...patch, id: partnerId(b.id), branch: branchCopy(b) });
}

// ---- Planning

const memo = new Map();
export function base() {
  const date = planDate();
  const region = S.region || focus()[month(date)];
  const known = partners(date, region);
  const ready = known.filter((p) => p.isDue);
  const due = hidden() ? [] : ready;
  // Only partners close enough to drive to pull routes toward them.
  const goFar = S.reach === 'far';
  const dueIds = new Set(due.filter((p) => goFar || !p.far).map((p) => p.b.id));
  const meetings = new Set(comingUp().map((v) => v.branch.id));
  const planned = plannedIds(date);
  const again = addMonths(date, -SETTINGS.revisitMonths);
  const seen = visitedMap();
  const mine = new Set(D.partners.map((p) => p.branch.id));
  const open = (b) => (dueIds.has(b.id) ? true : !SETTINGS.leaveOut.includes(b.name) && !planned.has(b.id) && !meetings.has(b.id) && !mine.has(b.id) && !(seen.get(b.id) > again));
  const every = DATA.towns.map((t) => {
    const ix = [];
    const d = [];
    for (let i = 0; i < t.total; i += 1) { const b = DATA.branches[t.first + i]; if (open(b)) { ix.push(i); if (dueIds.has(b.id)) d.push(i); } }
    return { t, ix, due: d };
  }).filter((x) => x.ix.length);
  const here = DATA.towns.filter((t) => t.r === region);
  const hasFar = here.some((t) => t.far);
  const far = hasFar && (goFar || here.every((t) => t.far));
  const whole = every.filter((x) => x.t.r === region);
  const all = whole.filter((x) => x.t.far === far);
  const line = SETTINGS.illinoisLine[region];
  const ill = S.ill && line ? line : null;
  const pool = ill ? all.filter((x) => ill.includes(x.t.k) || x.due.length) : all;
  const o = { leave: S.leave, back: S.back };
  const want = S.want && due.find((p) => p.id === S.want && p.region === region);
  const inCounty = (t) => { for (let i = 0; i < t.total; i += 1) if (DATA.branches[t.first + i].county === S.near) return true; return false; };
  const first = want ? (a) => a.stops0().some((s) => s.b.id === want.b.id) : S.via ? (a) => a.r.some((y) => y.x.t.n === S.via) : S.near ? (a) => a.r.some((y) => inCounty(y.x.t)) : null;
  const wrap = first && ((a) => first({ ...a, stops0: () => a.stops || a.r.flatMap((y) => choose(y.x, y.k).map((p) => ({ b: DATA.branches[y.x.t.first + p] }))) }));
  const key = [DATA.version.version, date, region, !!ill, S.leave, S.back, want ? want.id : '', S.via, S.near, pool.map((x) => `${x.t.i}:${x.ix.join('.')}:${x.due}`).join()].join('|');
  return {
    date, region, every, whole, all, pool, o, ill, line: !!line, due, ready, want, hasFar, far,
    plan() { if (!memo.has(key)) { if (memo.size > 12) memo.clear(); memo.set(key, planner(pool, o, wrap)); } return memo.get(key); },
  };
}
export const shown = (p = base()) => p.plan().ensure(3 + S.more).slice(0, 3 + S.more);
export const chosen = (p = base()) => { const a = shown(p); return a[Math.min(S.sel, a.length - 1)] || null; };

export const tripName = (stops) => routeName(townsOf(stops));

// Writes the planned arrival into each stop, then saves the day.
export function saveTrip(date, stops, extra = {}) {
  const w = walk(stops, S.leave);
  const old = trip(date);
  return store.saveOne('trips', { status: 'planned', ...(old || {}), ...extra, id: date, date, name: tripName(stops), leave: S.leave, back: S.back, stops: stops.map((s, i) => stopOut({ ...s, planned: Math.round(w.at[i]) })) });
}
