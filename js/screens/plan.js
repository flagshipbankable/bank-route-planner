// Planning: pick a day, see routes, or pick towns, then adjust the stops.
import { SETTINGS } from '../../settings.js';
import { html, icon, Select, Segments, Back, Later, LaterButton, Finder, toast, calendarUrl } from '../ui.js';
import { S, D, set, go, base, shown, chosen, today, focus, setHidden, planDate, trip, saveTrip, partners, pastWith, stopIn, stopOut, tripName, nextUsualDay } from '../state.js';
import { DATA, road, townRoad } from '../data.js';
import { DAYS, MONTHS, addDays, clock, clockShort, dayNumber, duration, holiday, isWeekend, isWorkday, longDate, monday, month, shortDate, toMinutes, weekday, officeNow } from '../dates.js';
import { walk, fitsDay, expand, orderTowns, room, bestSpot, townsOf, routeName } from '../engine.js';
import { TownMap } from './map.js';
import { FarList } from './far.js';
import { TakeTile } from './take.js';

const LEAVES = [390, 420, 450, 480, 510, 540, 570, 600, 660, 720].map((v) => ({ v: String(v), l: clock(v) }));
const BACKS = [720, 780, 840, 900, 960, 1020, 1080, 1140].map((v) => ({ v: String(v), l: clock(v) }));
// Everything that resets when the day or region changes
const FRESH = { sel: 0, more: 0, via: '', want: null, near: null, msg: '', miss: '', list: null, picked: null };
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const branches = (n) => many(n, 'branch', 'branches');

export const regionOptions = (date) => DATA.regions.map((r) => ({ v: r, l: r + (r === focus()[month(date)] ? ` (${MONTHS[month(date)]} focus)` : '') }));

function When({ p }) {
  const date = planDate();
  const listing = p && p.far && !S.drive;
  const first = monday(date);
  const last = addDays(first, 4);
  const now = today();
  const pick = (d) => set({ ...FRESH, date: d });
  const region = S.region || focus()[month(date)];
  return html`${!listing && html`<section aria-label="Day" class="col" style="gap: 8px">
    <div class="weekbar"><button type="button" class="iconbtn" aria-label="Week before" onClick=${() => pick(addDays(date, -7))}>${icon.back()}</button><strong class="nowrap">${shortDate(first)} to ${month(first) === month(last) ? dayNumber(last) : shortDate(last)}</strong><button type="button" class="iconbtn" aria-label="Week after" onClick=${() => pick(addDays(date, 7))}>${icon.next()}</button>
      <input type="date" class="inp" aria-label="Pick any date" value=${date} onChange=${(e) => e.target.value && pick(e.target.value)} /></div>
    <div class="week">${[0, 1, 2, 3, 4].map((i) => {
    const d = addDays(first, i);
    const t = trip(d);
    const note = t ? (t.status === 'done' ? 'Done' : 'Planned') : holiday(d) ? 'Holiday' : '';
    return html`<button type="button" key=${d} class=${d === date ? 'on' : d < now ? 'past' : ''} aria-pressed=${d === date} aria-label=${longDate(d) + (note ? `, ${note}` : '')} onClick=${() => pick(d)}><span>${DAYS[weekday(d)].slice(0, 3)}</span><b>${dayNumber(d)}</b><i>${note}</i></button>`;
  })}</div></section>
  <div class="pair"><${Select} label="Leave at" value=${String(S.leave)} options=${LEAVES} onPick=${(v) => set({ leave: +v, sel: 0, list: null })} /><${Select} label="Back by" value=${String(S.back)} options=${BACKS} onPick=${(v) => set({ back: +v, sel: 0, list: null })} /></div>`}
  <div class="col tight"><${Select} label="Region" value=${region} options=${regionOptions(date)} onPick=${(r) => set({ ...FRESH, region: r, reach: 'near', drive: false, town: null })} />
    ${p && p.hasFar && html`<div style="margin-top: 6px"><${Segments} label="How far from the office" value=${p.far ? 'far' : 'near'} options=${[['near', 'Within 2 hours'], ['far', 'Over 2 hours']]} onPick=${(v) => set({ ...FRESH, reach: v, drive: false })} /></div>`}
    ${SETTINGS.illinoisLine[region] && html`<label class="tick"><input type="checkbox" checked=${S.ill} onChange=${() => set({ ill: !S.ill, sel: 0, more: 0, list: null })} />Only near the Illinois line</label>`}
    ${S.near && html`<button type="button" class="btn row" onClick=${() => set({ near: null, sel: 0, list: null })}><span>${S.near} County first</span><span>Clear</span></button>`}</div>`;
}

// Why a day can't be planned, if it can't
function notice(date) {
  const t = trip(date);
  if (t && t.status === 'done') return { text: `You went to ${t.name}: ${many(t.stops.filter((s) => s.state === 'done').length, 'visit')}.`, label: 'See the log', act: () => go('log', { logMonth: date.slice(0, 7), logTrip: date }) };
  if (t && date <= today() && t.status === 'going') return { text: `${t.name} is under way.`, label: 'Open the trip', act: () => go('trip', { trip: date }) };
  if (isWeekend(date)) return { text: `That’s a ${DAYS[weekday(date)]}. Pick a weekday, when branches keep full hours.` };
  if (holiday(date)) return { text: `Banks are closed for ${holiday(date)}.` };
  if (date < today()) return { text: t ? `${t.name} was planned but not started.` : 'That day has passed.', label: t ? 'Remove that plan' : '', act: t ? () => dropTrip(t) : null };
  if (t) return { text: `Planned: ${t.name}. ${many(t.stops.length, 'stop')}, back about ${clock(walk(t.stops.map(stopIn), t.leave).back)}.`, label: 'Open this day', act: () => openTrip(t), second: 'Plan it again', act2: () => dropTrip(t) };
  return null;
}
export function openTrip(t) { go('day', { list: t.stops.filter((s) => !s.state).map(stopIn), date: t.date, leave: t.leave, back: t.back, road: false, from: S.screen }); }
async function dropTrip(t) {
  const { remove, saveOne } = await import('../store.js');
  await remove('trips', t.id);
  toast(`${shortDate(t.date)} is open again.`, { label: 'Undo', run: () => saveOne('trips', t) });
}

export function DueAlert({ p }) {
  const n = p.due.length;
  if (hiddenNow(p)) return html`<p class="row body"><span>${many(p.ready.length, 'partner alert')} hidden for today</span><button type="button" class="link ink" onClick=${() => setHidden(false)}>Show</button></p>`;
  if (!n) return null;
  return html`<section class="alert" aria-label="Partners due for a visit" role="status"><h2 class="star">${icon.star()}<span class="grow">${many(n, 'partner')} due for a visit</span><button type="button" class="link ink" onClick=${() => setHidden(true)}>Hide today</button></h2>
    ${p.due.map((d) => html`<div key=${d.id}><div class="person"><span class="grow"><b>${d.b.name}</b><small>${d.b.city}, ${d.region}. ${d.status}${d.far ? `. ${duration(d.b.t.mins)} away` : ''}</small></span><${LaterButton} p=${d} dark />${d.far ? html`<button type="button" class="btn" onClick=${() => go('branch', { branch: d.b.id, from: 'plan' })}>Reach out</button>` : html`<button type="button" class=${`btn ${S.want === d.id ? 'on' : ''}`} aria-pressed=${S.want === d.id} onClick=${() => set(S.want === d.id ? { want: null, sel: 0, more: 0, list: null } : { ...FRESH, want: d.id, region: d.region, reach: 'near', drive: false })}>${S.want === d.id ? 'Showing' : 'Fit them in'}</button>`}</div><${Later} p=${d} /></div>`)}</section>`;
}
const hiddenNow = (p) => p.ready.length > 0 && !p.due.length;

function aheadOf(r, p) {
  const last = r.r[r.r.length - 1];
  const left = last.x.ix.length - last.k;
  if (left > 0) return `${left} more in ${last.x.t.n}`;
  const c = p.pool.filter((x) => !r.r.some((y) => y.x.t === x.t)).map((x) => ({ x, d: townRoad(last.x.t, x.t) })).sort((a, b) => a.d - b.d)[0];
  return c && c.d < 35 ? `${c.x.t.n}, ${branches(c.x.ix.length)}` : '';
}
function Bar({ w, o }) {
  const all = o.back - o.leave;
  const parts = [];
  for (const [k, m] of w.seg) { const kind = k === 'd' && m <= 9 ? 'v' : k; const l = parts[parts.length - 1]; if (l && l.kind === kind) l.m += m; else parts.push({ kind, m }); }
  const css = { d: 'k-drive', v: 'k-visit', l: 'k-lunch', w: 'k-wait' };
  return html`<span aria-hidden="true" class="bar">${parts.map((x) => html`<span class=${css[x.kind]} style=${`width: ${(x.m / all * 100).toFixed(2)}%`}></span>`)}</span><span aria-hidden="true" class="ticks"><span>${clockShort(o.leave)}</span><span>${clockShort((o.leave + o.back) / 2)}</span><span>${clockShort(o.back)}</span></span>`;
}
const totalIn = (t) => t.total;
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function Options({ p }) {
  const list = shown(p);
  const done = p.plan().isDone();
  const date = p.date;
  const n = list.length;
  const some = S.more > 0 || !!S.via;
  const word = ['No', 'One', 'Two', 'Three'][n] || n;
  const sub = n ? (some && !S.via && !p.want ? 'Best first. No two routes repeat a branch.' : p.want ? `Routes with ${p.want.b.name} in ${p.want.b.city} come first.` : S.via ? `Routes through ${S.via} come first.` : `Most branches for the drive, home by ${clock(S.back)}.`)
    : !p.pool.length ? `Every branch in ${p.region}${p.ill ? ' near the Illinois line' : ''}${p.hasFar ? (p.far ? ' over 2 hours away' : ' within 2 hours') : ''} is planned or visited. ${p.hasFar && !p.far ? 'The rest are under “Over 2 hours,” or pick another region.' : 'Pick another region.'}` : `Nothing in ${p.region} fits those hours. Try leaving earlier or getting back later.`;
  return html`<div class="col tight"><h2>${word} ${n === 1 ? 'route' : 'routes'} for ${longDate(date)}</h2><p class="body">${sub}</p></div>
    ${some && html`<${Select} label="Show routes through" value=${S.via} options=${[{ v: '', l: 'Any town' }].concat(p.pool.map((x) => x.t.n).sort().map((v) => ({ v, l: v })))} onPick=${(v) => set({ via: v, want: null, near: null, sel: 0, more: 0, list: null })} />`}
    <div class="col" style="gap: 12px">${list.map((a, i) => {
    const on = i === Math.min(S.sel, n - 1);
    const starred = a.stops.filter((s) => p.due.some((d) => d.b.id === s.b.id));
    const ahead = aheadOf(a, p);
    const out = road(null, a.stops[0].b);
    const lone = a.r.length === 1 && a.r[0].k === totalIn(a.r[0].x.t);
    return html`<button type="button" key=${a.id} class=${`option ${on ? 'on' : ''}`} aria-pressed=${on} onClick=${() => set({ sel: i, list: null })}><span class="row base"><span class="name">${routeName(a.r.map((y) => ({ t: y.x.t, k: y.k })), a.part)}</span><b class="nowrap">${Math.round(a.w.miles)} mi</b></span>
      ${(p.far || out > SETTINGS.nearMinutes) && html`<span class="farther">${p.far ? 'Over 2 hours: ' : 'About 2 hours: '}${duration(out)} to the first stop</span>`}
      ${starred.length > 0 && html`<span class="due">${icon.star()}<span>Reconnect: ${starred.map((s) => `${s.b.name}, ${s.b.city}`).join('; ')}</span></span>`}
      <span><b>${many(a.n, 'stop')}, back about ${clock(a.w.back)}</b><br />${lone ? 'Every branch in town' : a.r.map((y) => `${y.x.t.n} ${y.k}${totalIn(y.x.t) > y.k ? ` of ${totalIn(y.x.t)}` : ''}`).join(', ')}</span>
      <${Bar} w=${a.w} o=${p.o} />${ahead && html`<span class="soft">If you’re ahead: ${ahead}</span>`}</button>`;
  })}</div>
    ${n > 0 && !done && html`<button type="button" class="btn" onClick=${() => set({ more: S.more + 3 })}>Show 3 more routes</button>`}
    ${some && html`<div class="row"><b class="body">${done ? `That’s every route in ${p.region}.` : ''}</b><button type="button" class="link" onClick=${() => set({ more: 0, sel: 0, via: '', list: null })}>Back to the top 3</button></div>`}
    ${n > 0 && html`<div class="key"><span><i class="dot k-drive"></i>Driving</span><span><i class="dot k-visit"></i>Visits</span><span><i class="dot k-lunch"></i>Lunch</span></div>`}`;
}

const useRoute = (p) => go('day', { list: chosen(p).stops.map((s) => ({ ...s })), date: p.date, road: false, from: 'plan' });

export function Plan({ wide }) {
  const date = planDate();
  const stop = notice(date);
  const p = stop ? null : base();
  const box = stop && html`<div class="card col"><p style="font-size: 17px; font-weight: 700">${stop.text}</p>${stop.label && html`<button type="button" class="btn" onClick=${stop.act}>${stop.label}</button>`}${stop.second && html`<button type="button" class="link" onClick=${stop.act2}>${stop.second}</button>`}</div>`;
  const calling = p && p.far && !S.drive;
  if (wide && p) return html`<${PlanWide} p=${p} />`;
  return html`<main><div class="in"><h1>Plan a day</h1><${When} p=${p} />${p && html`<${DueAlert} p=${p} />`}${S.msg && html`<p class="good" role="status">${S.msg}</p>`}${box}${p && (calling ? html`<${FarList} p=${p} />` : html`${p.far && html`<div class="row"><p class="body">These are long days. Leaving by 6:30 or 7:00 helps.</p><button type="button" class="link nowrap" onClick=${() => set({ drive: false })}>Back to the list</button></div>`}<${Options} p=${p} />`)}</div></main>
    ${p && !calling && html`<div class="act"><div class="two"><button type="button" class="btn" onClick=${() => go('towns', { picked: [], miss: '' })}>Pick towns</button>${shown(p).length > 0 && html`<button type="button" class="main-btn" onClick=${() => useRoute(p)}>Use this route</button>`}</div></div>`}`;
}

// ---- Pick towns

function townState(p) {
  const picked = (S.picked || []).map(([n, k]) => { const x = p.every.find((y) => y.t.n === n); return x && { x, k: Math.min(k, x.ix.length) }; }).filter((y) => y && y.k > 0);
  const r = orderTowns(picked);
  const stops = expand(r);
  const w = walk(stops, S.leave);
  const save = (l) => set({ picked: l.map((y) => [y.x.t.n, y.k]), miss: '', list: null });
  const tap = (t) => {
    const have = r.find((y) => y.x.t === t);
    if (have) return save(r.filter((y) => y !== have));
    const x = p.every.find((y) => y.t === t);
    const k = x ? Math.min(8, room(r, x, p.o)) : 0;
    return k ? save(r.concat({ x, k })) : set({ miss: x ? `${t.n} won’t fit today. Take off a few branches first.` : `Every branch in ${t.n} is planned or visited.` });
  };
  return { r, stops, w, save, tap, over: stops.length > 0 && !fitsDay(w, p.o) };
}

function Picker({ p, s }) {
  const { r, save } = s;
  const gap = (x) => (r.length ? Math.min(...r.map((y) => townRoad(y.x.t, x.t))) : townRoad(null, x.t));
  const list = p.all.filter((x) => !r.some((y) => y.x.t === x.t)).map((x) => ({ x, d: gap(x) }))
    .sort((a, b) => { const u = (z) => (z.x.due.length && (!r.length || z.d < 40) ? 1 : 0); return u(b) - u(a) || (r.length ? a.d - b.d : b.x.ix.length - a.x.ix.length); }).slice(0, 12);
  return html`${r.length > 0 && html`<section aria-label="Your towns" class="col" style="gap: 6px"><h2>Your towns, in driving order</h2>${r.map((y, i) => html`<div class="townrow" key=${y.x.t.n}><span class="grow"><b>${y.x.t.n}</b><small>of ${branches(y.x.ix.length)}</small></span><button type="button" class="sq" aria-label=${`One fewer in ${y.x.t.n}`} onClick=${() => save(y.k > 1 ? r.map((z, j) => (j === i ? { ...z, k: z.k - 1 } : z)) : r.filter((_, j) => j !== i))}>−</button><b style="width: 30px; text-align: center; font-size: 18px">${y.k}</b><button type="button" class="sq" aria-label=${`One more in ${y.x.t.n}`} disabled=${y.k >= y.x.ix.length} onClick=${() => save(r.map((z, j) => (j === i ? { ...z, k: z.k + 1 } : z)))}>+</button></div>`)}
      ${s.over && html`<p class="warn" role="status">${s.w.late ? 'The last visits run past closing time.' : `That runs past ${clock(S.back)}.`} Take off a few branches.</p>`}</section>`}
    ${S.miss && html`<p class="warn" role="status">${S.miss}</p>`}
    <section aria-label="Add towns" class="col tight"><h2>${r.some((y) => y.x.t.r === p.region) ? 'Close to your towns' : r.length ? `Closest in ${p.region}` : 'Towns with the most branches'}</h2>
      ${!list.length && html`<p class="body">No more open branches in ${p.region}. Pick another region to keep going.</p>`}
      <div class="lines">${list.map(({ x, d }) => { const k = Math.min(8, room(r, x, p.o)); const stars = p.due.filter((q) => q.b.t === x.t); return html`<div class="addrow" key=${x.t.n}><span class="grow"><b>${x.t.n}</b><small>${branches(x.ix.length)}, ${duration(d)} ${r.length ? 'away' : 'from the office'}</small>${stars.length > 0 && html`<span class="due" style="margin: 5px 0 3px; display: inline-flex">${icon.star()}<span>${stars.map((q) => `${q.b.name} is due`).join(', ')}</span></span>`}</span>${k ? html`<button type="button" class="btn" aria-label=${`Add ${x.t.n}`} onClick=${() => save(r.concat({ x, k }))}>${k < x.ix.length ? `Add ${k}` : 'Add'}</button>` : html`<b class="small body">Won’t fit</b>`}</div>`; })}</div></section>`;
}
const Totals = ({ leave, w, n }) => html`<dl class="totals">${[['Leave', clockShort(leave)], ['Back', n ? clock(w.back) : ''], ['Stops', n], ['Miles', n ? Math.round(w.miles) : 0]].map(([a, b]) => html`<div><dt>${a}</dt><dd>${b}</dd></div>`)}</dl>`;

export function Towns() {
  const p = base();
  const s = townState(p);
  return html`<main><div class="in"><${Back} to=${() => go('plan')}>Routes<//><header class="col tight"><h1>Pick your towns</h1><p class="body">${longDate(p.date)}. Tap a circle or use the list. Numbers show open branches.</p></header>
    <${Select} label="Region" value=${p.region} options=${regionOptions(p.date)} onPick=${(r) => set({ region: r, near: null, want: null, via: '', sel: 0, more: 0, miss: '' })} />
    ${p.hasFar && html`<${Segments} label="How far from the office" value=${p.far ? 'far' : 'near'} options=${[['near', 'Within 2 hours'], ['far', 'Over 2 hours']]} onPick=${(v) => set({ reach: v, drive: v === 'far', miss: '' })} />`}
    <${Totals} leave=${S.leave} w=${s.w} n=${s.stops.length} />
    <${TownMap} p=${p} w=${358} h=${300} line=${s.r.map((y) => y.x.t)} tap=${s.tap} zoom />
    <${Picker} p=${p} s=${s} /></div></main>
    <div class="act"><div>${s.stops.length ? html`<button type="button" class="main-btn" onClick=${() => go('day', { list: s.stops, date: p.date, road: false, from: 'towns' })}>Review the stops</button>` : html`<p class="row" style="min-height: 52px; justify-content: center; font-weight: 700; color: var(--soft)">Add a town to start your route</p>`}</div></div>`;
}

// ---- The day's stops, with changes

export function StopList({ list, w, put, start = null }) {
  const swap = (i, d) => () => { const j = i + d; if (j < 0 || j >= list.length) return; const l = list.slice(); [l[i], l[j]] = [l[j], l[i]]; put(l); };
  const due = new Set(partners(planDate()).filter((p) => p.every && p.wouldBe).map((p) => p.b.id));
  const mine = new Set(D.partners.map((p) => p.branch.id));
  return html`<ol class="stops">${list.map((s, i) => {
    const { b } = s;
    const at = w.at[i];
    const local = at - b.z;
    const head = i === 0 || list[i - 1].b.t !== b.t;
    const lunch = w.lunch !== null && w.lunch <= at && (i === 0 || w.lunch > w.at[i - 1]);
    const open = S.open === b.id;
    const len = s.len || SETTINGS.visitMinutes;
    const long = len > SETTINGS.visitMinutes;
    const past = pastWith(b.id)[0];
    const missed = (w.missed || []).find((m) => m.i === i);
    const change = (patch) => put(list.map((x) => (x.b.id === b.id ? { ...x, ...patch } : x)));
    const tag = b.gone ? 'Not on the current list' : b.approx ? 'Check location' : long ? (s.time != null ? `${len} min, set` : `${len} min`) : due.has(b.id) ? 'Reconnect' : '';
    return html`<li key=${b.id}>${lunch && html`<div class="lunch"><span class="when">${clock(w.lunch - (i ? list[i - 1].b.z : b.z))}</span><span>Lunch, ${SETTINGS.lunchMinutes} minutes</span></div>`}
      ${head && html`<h2>${b.t.n}${b.z ? html`<small>Central Time</small>` : ''}</h2>`}
      <button type="button" class=${`stop ${open ? 'open' : ''}`} aria-expanded=${open} onClick=${() => set({ open: open ? null : b.id })}><span class="when">${clock(local)}</span><span class="grow"><b>${b.name}</b><br />${b.addr}</span>${mine.has(b.id) && icon.star()}${tag && html`<span class="tag">${tag}</span>`}</button>${missed && html`<p class="warn" style="padding: 0 14px 10px; font-size: 14px">You’d get there about ${missed.by} minutes after this meeting starts. Move it earlier, or drop a stop before it.</p>`}
      ${open && html`<div class="edit"><button type="button" class="btn" disabled=${i === 0} onClick=${swap(i, -1)}>Earlier</button><button type="button" class="btn" disabled=${i === list.length - 1} onClick=${swap(i, 1)}>Later</button><button type="button" class="btn bad" onClick=${() => put(list.filter((x) => x.b.id !== b.id))}>Remove</button><div class="full"><${Segments} label="How long" value=${len} options=${[[SETTINGS.visitMinutes, `${SETTINGS.visitMinutes} min`]].concat(SETTINGS.meetingLengths.map((m) => [m, `${m} min`]))} onPick=${(m) => change({ len: m, ...(m === SETTINGS.visitMinutes ? { time: null } : {}) })} /></div>${long && html`<label class="lab full">Meeting time, if it’s set${b.z ? ' (Central)' : ''}<input class="inp" type="time" value=${s.time != null ? hhmm(s.time) : ''} onChange=${(e) => change({ time: e.target.value ? toMinutes(e.target.value) : null })} /></label>`}${past && html`<button type="button" class="btn full" onClick=${() => go('branch', { branch: b.id, from: 'day' })}>Notes from ${shortDate(past.date)}</button>`}</div>`}</li>`;
  })}</ol>`;
}

function Extras({ list, w, put, start }) {
  const date = planDate();
  if (!list.length) return null;
  const here = new Set(list.map((s) => s.b.id));
  const near = S.road ? [] : partners(date).filter((p) => p.isDue && !p.far && !here.has(p.b.id)).map((p) => ({ p, ...bestSpot(list, p.b) })).filter((x) => x.extra <= 30).sort((a, b) => a.extra - b.extra);
  const hint = near[0];
  const insert = (b, at) => { const l = list.slice(); l.splice(at, 0, { b }); put(l); };
  const last = list[list.length - 1].b;
  const p = base();
  const open = p.every.filter((x) => !x.t.far || last.t.far).map((x) => ({ t: x.t, left: x.ix.map((q) => DATA.branches[x.t.first + q]).filter((b) => !here.has(b.id)) })).filter((x) => x.left.length);
  const same = open.find((x) => x.t === last.t);
  const next = same || open.filter((x) => x.t.r === last.t.r).map((x) => ({ ...x, d: townRoad(last.t, x.t) })).sort((a, b) => a.d - b.d).find((x) => x.d < 35);
  return html`${hint && html`<div class="alert" style="flex-direction: row; align-items: center; gap: 12px; padding-bottom: 12px" role="status"><span class="grow" style="font-size: 15px; line-height: 1.35"><b class="star" style="align-items: flex-start">${icon.star()}<span>${hint.p.b.name} in ${hint.p.b.city} is due</span></b>${hint.extra ? `About ${many(hint.extra, 'extra minute')} of driving` : 'Right on your way'}. ${hint.p.status}.</span><button type="button" class="btn" onClick=${() => insert(hint.p.b, hint.at)}>Add</button></div>`}
    ${next && html`<div class="card row"><span class="grow body"><b style="color: var(--ink)">If you’re ahead</b><br />${same ? `${next.left.length} more in ${next.t.n}` : `${next.t.n}, ${branches(next.left.length)}`}</span><button type="button" class="btn" onClick=${() => { const add = next.left.map((b) => ({ b, d: road(last, b) })).sort((a, b) => a.d - b.d).slice(0, 3); put(list.concat(add.map((x) => ({ b: x.b })))); }}>Add ${Math.min(3, next.left.length)}</button></div>`}
    <button type="button" class="btn" onClick=${() => set({ find: 'stop' })}>Add a branch by name</button>
    ${S.find === 'stop' && html`<${Finder} title="Add a stop" onClose=${() => set({ find: null })} skip=${(b) => here.has(b.id)} note=${(b) => (here.has(b.id) ? 'Already on this day' : pastWith(b.id)[0] ? `Last contact ${shortDate(pastWith(b.id)[0].date)}` : '')} onPick=${(b) => { const x = bestSpot(list, b); set({ find: null }); insert(b, x.at); toast(`${b.name} added${x.extra ? `, about ${many(x.extra, 'extra minute')} of driving` : ''}.`); }} />`}`;
}

// Where the day starts from: the office, or the last stop when under way
function startOf() {
  const t = S.road && trip(S.trip);
  if (!t) return { leave: S.leave, from: null };
  const done = t.stops.filter((s) => s.state === 'done');
  const last = done[done.length - 1];
  const now = t.date === today() ? officeNow().minutes : null;
  return { leave: now ?? (last ? last.at : t.leave), from: last ? stopIn(last).b : null };
}

async function saveDay(list) {
  const date = planDate();
  if (S.road) {
    const t = trip(S.trip);
    const { leave, from } = startOf();
    const w = walk(list, leave, from);
    const { saveOne } = await import('../store.js');
    const keep = t.stops.filter((s) => s.state);
    await saveOne('trips', { ...t, name: tripName(keep.map(stopIn).concat(list)), stops: keep.concat(list.map((s, i) => stopOut({ ...s, planned: Math.round(w.at[i]) }))) });
    go('trip', { list: null, road: false });
    return;
  }
  await saveTrip(date, list);
  const name = tripName(list);
  go('plan', { ...FRESH, date: nextOpen(date), msg: `${longDate(date)} is saved: ${name}.`, mode: 'routes' });
}
function nextOpen(date) {
  for (let i = 1; i < 60; i += 1) { const d = addDays(date, i); if (isWorkday(d) && SETTINGS.usualDays.includes(weekday(d)) && !trip(d)) return d; }
  return nextUsualDay();
}
function calendarFor(list, w) {
  return calendarUrl({ date: planDate(), name: tripName(list), leave: S.leave, back: w.back, where: list.length ? `${list[0].b.city}, IN` : '', lines: list.map((s, i) => `${clock(w.at[i] - s.b.z)}${s.b.z ? ' Central' : ''}  ${s.b.name}, ${s.b.addr}, ${s.b.city}`) });
}

export function Day() {
  const list = S.list || [];
  const { leave, from } = startOf();
  const w = walk(list, leave, from);
  const put = (l) => set({ list: l });
  const late = list.length > 0 && !fitsDay(w, { back: S.back });
  const date = planDate();
  return html`<main><div class="in"><${Back} to=${() => (S.road ? go('trip', { list: null, road: false }) : go(S.from === 'towns' ? 'towns' : S.from === 'today' ? 'today' : 'plan'))}>${S.road ? 'Today’s trip' : S.from === 'towns' ? 'Towns' : S.from === 'today' ? 'Today' : 'Routes'}<//>
    <header class="col" style="gap: 12px"><h1>${S.road ? 'The rest of the day' : longDate(date)}</h1><${Totals} leave=${leave} w=${w} n=${list.length} /><p class="body">Tap a stop to move it, remove it or allow more time.</p></header>
    ${late && html`<p class="warn" role="status">${w.late ? 'The last visits run past closing time.' : `That runs past ${clock(S.back)}.`} Remove a stop or two.</p>`}
    ${!list.length && html`<p class="body">No stops yet. Go back and pick a route.</p>`}
    ${list.length > 0 && html`<${StopList} list=${list} w=${w} put=${put} />`}<${Extras} list=${list} w=${w} put=${put} />${!S.road && trip(date) && html`<${TakeTile} date=${date} from="day" />`}</div></main>
    <div class="act"><div class=${S.road ? '' : 'two'}>${!S.road && html`<a class="btn" href=${calendarFor(list, w)} target="_blank" rel="noopener">Add to calendar</a>`}<button type="button" class="main-btn" disabled=${!list.length} onClick=${() => saveDay(list)}>${S.road ? 'Save changes' : `Save ${DAYS[weekday(date)]}`}</button></div></div>`;
}

// ---- Laptop: everything side by side

function PlanWide({ p }) {
  const calling = p.far && !S.drive;
  const towns = !calling && S.mode === 'towns';
  const s = townState(p);
  const pick = towns || calling ? null : chosen(p);
  const stops = S.list || (towns ? s.stops : pick ? pick.stops : []);
  const w = walk(stops, S.leave);
  const line = townsOf(stops).map((x) => x.t);
  const late = stops.length > 0 && !fitsDay(w, p.o);
  const tap = (t) => {
    if (calling && t.far) return set({ town: t.n });
    if (towns) return s.tap(t);
    const now = pick ? pick.r.map((y) => [y.x.t.n, y.k]) : [];
    Object.assign(S, { mode: 'towns', picked: now, list: null });
    return townState(p).tap(t);
  };
  const put = (l) => set({ list: l });
  return html`<main><div class="in full"><header class="row base"><h1>Plan a day</h1><p style="font-weight: 700">${longDate(p.date)}</p></header><div class="cols">
    <div class="col" style="gap: 16px"><${When} p=${p} /><${DueAlert} p=${p} />${S.msg && html`<p class="good" role="status">${S.msg}</p>`}
      ${towns ? html`<${Back} to=${() => set({ mode: 'routes', list: null })}>Suggested routes<//><${Picker} p=${p} s=${s} />` : calling ? html`<${FarList} p=${p} />` : html`${p.far && html`<${Back} to=${() => set({ drive: false, list: null })}>Back to the call list<//>`}<${Options} p=${p} /><button type="button" class="btn" onClick=${() => set({ mode: 'towns', picked: [], list: null, miss: '' })}>Pick towns myself</button>`}</div>
    <section aria-label="Map" class="col"><${TownMap} p=${p} w=${600} h=${640} line=${line} tap=${tap} /><div class="key"><span><i class="dot round k-on"></i>On this route</span><span><i class="dot round k-visit"></i>All visited or planned</span><span><i class="dot round k-open"></i>Open branches</span><span>Click a town to add or remove it.</span></div></section>
    <section aria-label="Stops" class="col" style="gap: 12px"><${Totals} leave=${S.leave} w=${w} n=${stops.length} />${late && html`<p class="warn" role="status">${w.late ? 'The last visits run past closing time.' : `That runs past ${clock(S.back)}.`} Remove a stop or two.</p>`}
      ${!stops.length && html`<p class="body">Pick a route, or click a town on the map.</p>`}<div class="scrolls">${stops.length > 0 && html`<${StopList} list=${stops} w=${w} put=${put} />`}<${Extras} list=${stops} w=${w} put=${put} /></div>
      ${stops.length > 0 && html`<a class="btn" href=${calendarFor(stops, w)} target="_blank" rel="noopener">Add to calendar</a><button type="button" class="main-btn" onClick=${() => saveDay(stops)}>Save ${DAYS[weekday(p.date)]}</button>`}</section></div></div></main>`;
}
