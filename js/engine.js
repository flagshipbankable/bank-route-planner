// Works out routes. A route is a list of towns with how many branches in each;
// a day is the full list of stops with times.
//
// A pool town: { t: town, ix: branches still open there (positions along the
// town's own short path), due: positions of partners due for a visit }.
import { SETTINGS as S } from '../settings.js';
import { DATA, road, townRoad } from './data.js';
import { toMinutes } from './dates.js';

const OPEN = toMinutes(S.doorsOpen);
const LAST = toMinutes(S.lastVisit);
const LUNCH = toMinutes(S.lunchAt);

// Walks through a day. stops: [{ b: branch, len?: minutes, time?: a set meeting
// time on that branch's own clock }]. All times come
// back in office (Eastern) time; subtract b.z for the branch's own clock.
// start: the branch you're at now, when the day is already under way.
export function walk(stops, leave, start = null) {
  let t = leave;
  let from = start;
  let miles = 0;
  let drive = 0;
  let lunch = null;
  let late = false;
  const missed = [];
  const at = [];
  const seg = [];
  const add = (k, m) => { if (m <= 0) return; const l = seg[seg.length - 1]; if (l && l[0] === k) l[1] += m; else seg.push([k, m]); };
  stops.forEach((s, i) => {
    const d = road(from, s.b);
    if (lunch === null && (i || start) && t >= LUNCH && t < LUNCH + 150) { lunch = t; add('l', S.lunchMinutes); t += S.lunchMinutes; }
    t += d + S.parkMinutes;
    add('d', d + S.parkMinutes);
    drive += d;
    miles += road(from, s.b, true);
    const opens = OPEN + s.b.z;
    if (t < opens) { add('w', opens - t); t = opens; }
    if (s.time != null) { const set = s.time + s.b.z; if (t < set) { add('w', set - t); t = set; } else if (t > set + 2) missed.push({ i, by: Math.round(t - set) }); }
    if (t - s.b.z > LAST) late = true;
    at.push(t);
    const len = s.len || S.visitMinutes;
    t += len;
    add('v', len);
    from = s.b;
  });
  const left = t;
  if (stops.length || start) { const d = road(from, null); t += d; drive += d; miles += road(from, null, true); add('d', d); }
  return { at, lunch, left, back: t, miles, drive, seg, late, missed };
}
export const fitsDay = (w, o) => w.back <= o.back + 0.5 && !w.late;

const branchAt = (t, p) => DATA.branches[t.first + p];

// The best k branches in a town: neighbors along its path, partners who are
// due included first.
export function choose(x, k) {
  if (k >= x.ix.length) return x.ix;
  x.memo = x.memo || {};
  if (x.memo[k]) return x.memo[k];
  const due = x.due.filter((p) => x.ix.includes(p));
  const cost = (i) => road(branchAt(x.t, x.ix[i]), branchAt(x.t, x.ix[i + 1]));
  let best = null;
  let low = Infinity;
  for (let i = 0; i + k <= x.ix.length; i += 1) {
    const part = x.ix.slice(i, i + k);
    let c = 0;
    for (let j = i; j < i + k - 1; j += 1) c += cost(j);
    c -= 1000 * part.filter((p) => due.includes(p)).length;
    if (c < low - 1e-9) { low = c; best = part; }
  }
  const missing = due.filter((p) => !best.includes(p)).slice(0, k);
  if (missing.length) {
    const keep = best.filter((p) => due.includes(p)).concat(missing).slice(0, k);
    best = keep.concat(best.filter((p) => !keep.includes(p)).slice(0, k - keep.length)).sort((a, b) => a - b);
  }
  x.memo[k] = best;
  return best;
}

// Towns → stops, driving each town's path from whichever end is handier.
export function expand(r) {
  const out = [];
  let from = null;
  r.forEach((x, i) => {
    let p = choose(x.x, x.k).map((q) => branchAt(x.x.t, q));
    if (p.length > 1) {
      const next = i + 1 < r.length ? DATA.branches[r[i + 1].x.t.hub] : null;
      const a = road(from, p[0]) + road(p[p.length - 1], next);
      const b = road(from, p[p.length - 1]) + road(p[0], next);
      if (b < a) p = p.slice().reverse();
    }
    p.forEach((b) => out.push({ b }));
    from = p[p.length - 1];
  });
  return out;
}

// Best loop from the office through a handful of towns.
export function orderTowns(ts) {
  if (ts.length < 2) return ts;
  const T = (x) => (x ? x.x.t : null);
  const d = (a, b) => townRoad(T(a), T(b));
  if (ts.length > 6) {
    let r = orderTowns(ts.slice(0, 6));
    for (const x of ts.slice(6)) {
      let bi = 0;
      let low = Infinity;
      for (let i = 0; i <= r.length; i += 1) { const p = r[i - 1]; const q = r[i]; const c = d(p, x) + d(x, q) - d(p, q); if (c < low) { low = c; bi = i; } }
      r = r.slice(0, bi).concat(x, r.slice(bi));
    }
    return r;
  }
  let best = ts;
  let low = Infinity;
  const go = (done, rest, cost) => {
    if (cost >= low) return;
    const last = done[done.length - 1];
    if (!rest.length) { const c = cost + d(last, null); if (c < low - 1e-9) { low = c; best = done; } return; }
    rest.forEach((x, i) => go(done.concat(x), rest.filter((_, j) => j !== i), cost + d(last, x)));
  };
  go([], ts, 0);
  return best;
}

// How many branches of a town still fit alongside the towns already picked.
export function room(r, x, o) {
  const y = { x, k: x.ix.length };
  const order = orderTowns(r.concat(y));
  const ok = (k) => { y.k = k; return fitsDay(walk(expand(order), o.leave), o); };
  let lo = 0;
  let hi = x.ix.length;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (ok(mid)) lo = mid; else hi = mid - 1; }
  return lo;
}

function build(seed, pool, o) {
  let r = [];
  const first = room(r, seed, o);
  if (!first) return null;
  r.push({ x: seed, k: first });
  while (r.length < 6) {
    const base = walk(expand(orderTowns(r)), o.leave);
    let pick = null;
    let score = 0;
    for (const x of pool) {
      if (r.some((y) => y.x.t === x.t) || !r.some((y) => townRoad(y.x.t, x.t, true) < 28)) continue;
      const k = room(r, x, o);
      if (!k) continue;
      const w = walk(expand(orderTowns(r.concat({ x, k }))), o.leave);
      const extra = w.back - base.back - k * (S.visitMinutes + 5);
      const duePicked = choose(x, k).filter((p) => x.due.includes(p)).length;
      const sc = (k + S.partnerWeight * duePicked) / ((S.visitMinutes + 5) * k + Math.max(0, extra) + 4);
      if (sc > score + 1e-9) { score = sc; pick = { x, k }; }
    }
    if (!pick) break;
    r.push(pick);
  }
  r = orderTowns(r);
  const w = walk(expand(r), o.leave);
  return { r, w, n: r.reduce((a, y) => a + y.k, 0) };
}
const dueIn = (a) => a.r.reduce((s, y) => s + choose(y.x, y.k).filter((p) => y.x.due.includes(p)).length, 0);
const worth = (a) => a.n + S.partnerWeight * dueIn(a);

// Hands out routes one at a time, best first: most stops inside the day, then
// fewest miles. Each uses branches the earlier ones left, so no two repeat.
export function planner(pool, o, first) {
  let left = pool;
  const key = (a) => (first && first(a) ? 1 : 0);
  const rank = (a, b) => key(b) - key(a) || worth(b) - worth(a) || a.w.miles - b.w.miles;
  const seeds = new Map(left.map((x) => { const b = build(x, left, o); if (b) b.seed = x.t.n; return [x.t.n, b]; }));
  const out = [];
  const part = {};
  let done = false;
  return {
    out,
    isDone: () => done,
    ensure(n) {
      while (out.length < n && !done) {
        const best = [...seeds.values()].filter(Boolean).sort(rank)[0];
        if (!best) { done = true; break; }
        if (best.old) {
          const x = left.find((y) => y.t.n === best.seed);
          const b = x && build(x, left, o);
          if (b) b.seed = best.seed;
          seeds.set(best.seed, b || null);
          continue;
        }
        best.id = out.length;
        best.part = {};
        best.stops = expand(best.r);
        best.r.forEach((y) => { part[y.x.t.n] = (part[y.x.t.n] || 0) + 1; best.part[y.x.t.n] = part[y.x.t.n]; });
        out.push(best);
        const hit = new Set(best.r.map((y) => y.x.t.n));
        left = left.map((x) => {
          const y = best.r.find((z) => z.x.t === x.t);
          if (!y) return x;
          const gone = new Set(choose(y.x, y.k));
          const ix = x.ix.filter((p) => !gone.has(p));
          return { t: x.t, ix, due: x.due.filter((p) => ix.includes(p)) };
        }).filter((x) => x.ix.length);
        const now = new Set(left.map((x) => x.t.n));
        for (const [n2, b] of [...seeds]) {
          if (!now.has(n2)) seeds.delete(n2);
          else if (b && b.r.some((y) => hit.has(y.x.t.n))) seeds.set(n2, { ...b, old: true });
        }
      }
      return out;
    },
  };
}

// Best place to slip one more branch into a day, and the extra minutes.
export function bestSpot(stops, b) {
  let at = stops.length;
  let low = Infinity;
  for (let i = 0; i <= stops.length; i += 1) {
    const p = i ? stops[i - 1].b : null;
    const q = i < stops.length ? stops[i].b : null;
    const c = road(p, b) + road(b, q) - (stops.length ? road(p, q) : 0);
    if (c < low - 1e-9) { low = c; at = i; }
  }
  return { at, extra: Math.max(0, Math.round(low)) };
}

export const townsOf = (stops) => { const r = []; stops.forEach((s) => { const y = r.find((z) => z.t === s.b.t); if (y) y.k += 1; else r.push({ t: s.b.t, k: 1 }); }); return r; };
export function routeName(towns, part) {
  const s = towns.slice().sort((a, b) => b.k - a.k).map((x, i) => x.t.n + (!i && part && part[x.t.n] > 1 ? ` part ${part[x.t.n]}` : ''));
  if (s.length < 2) return s[0] || '';
  if (s.length === 2) return `${s[0]} and ${s[1]}`;
  return `${s[0]}, ${s[1]} and ${s.length - 2} more ${s.length === 3 ? 'town' : 'towns'}`;
}
