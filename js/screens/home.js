// Today, Partners, the log, and Settings.
import { SETTINGS } from '../../settings.js';
import { html, icon, Select, Segments, Later, LaterButton, Finder, toast, copyText, Sheet, useState } from '../ui.js';
import { S, D, set, go, base, hidden, setHidden, today, trip, partners, partnerOf, setPartner, EVERY, pastWith, stopIn, nextUsualDay, HOW, howOf, isMeeting } from '../state.js';
import { DATA, refreshData, road } from '../data.js';
import * as store from '../store.js';
import { MONTHS, addDays, addMonths, clock, clockShort, dayDate, dayNumber, duration, longDate, month, officeNow, shortDate, weekday, DAYS } from '../dates.js';
import { walk, townsOf, routeName } from '../engine.js';
import { startTrip } from './trip.js';
import { openTrip } from './plan.js';
import { ComingUp } from './far.js';
import { TakeTile, takeText } from './take.js';
import { checkBackup, backupName, handOver } from '../backup.js';
import { SyncCard } from './sync.js';
import { applyUpdate, checkForUpdate, getVersion } from '../sw-client.js';

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

// ---- Today

function Sign() {
  const now = today();
  const stuck = D.trips.filter((t) => t.date < now && t.status === 'going').sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const mine = trip(now);
  const next = stuck || (mine && mine.status !== 'done' ? mine : null) || D.trips.filter((t) => t.date > now && t.status === 'planned').sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  if (next) {
    const stops = next.stops.map(stopIn);
    const left = stops.filter((s) => !s.state);
    const w = walk(stops, next.leave);
    const going = next.status === 'going';
    const day = next.date === now ? 'Today' : next.date === addDays(now, 1) ? 'Tomorrow' : longDate(next.date);
    const lead = stuck ? `${longDate(next.date)} isn’t finished yet:` : going ? 'You’re on the road:' : next.date === now ? 'Today’s trip:' : `${day} is planned:`;
    return html`<${Board} lead=${lead} towns=${townsOf(going && left.length ? left : stops)} line=${going ? `${stops.length - left.length} of ${many(stops.length, 'stop')} done.` : `${many(stops.length, 'stop')}. Leave at ${clockShort(next.leave)}, back about ${clock(w.back)}.`} cta=${stuck ? 'Finish that trip' : going ? 'Back to the trip' : next.date === now ? 'Start the day' : 'Open this day'} act=${() => (stuck || going ? go('trip', { trip: next.date }) : next.date === now ? startTrip(now) : openTrip(next))} />
      ${mine && mine.status === 'planned' && !stuck && html`<button type="button" class="link" style="align-self: flex-start; margin: -10px 0" onClick=${() => openTrip(mine)}>Change today’s stops</button>`}
      <${TakeTile} date=${next.date} from="today" />`;
  }
  const date = nextUsualDay();
  const was = { ...S };
  Object.assign(S, { date, region: null, near: null, want: null, via: '', ill: false, reach: 'near' });
  const p = base();
  const a = p.plan().ensure(1)[0];
  Object.assign(S, was);
  const plan = () => go('plan', { date, region: null, near: null, want: null, via: '', sel: 0, more: 0, list: null, ill: false, mode: 'routes', reach: 'near', drive: false });
  const day = date === addDays(now, 1) ? 'Tomorrow' : longDate(date);
  if (!a) return html`<${Board} lead=${`${day} is open.`} towns=${[]} line=${`Every branch in ${p.region} is planned or visited. Time for a new region.`} cta=${`Plan ${DAYS[weekday(date)]}`} act=${plan} />`;
  const star = a.stops.filter((s) => p.due.some((d) => d.b.id === s.b.id));
  return html`<${Board} lead=${`${day} is open. Here’s a good route:`} towns=${a.r.map((y) => ({ t: y.x.t, k: y.k }))} line=${`${many(a.n, 'stop')}. Leave at ${clockShort(S.leave)}, back about ${clock(a.w.back)}.`} star=${star.length ? `Reconnect: ${star.map((s) => `${s.b.name}, ${s.b.city}`).join('; ')}` : ''} cta=${`Plan ${DAYS[weekday(date)]}`} act=${plan} />`;
}
const Board = ({ lead, towns, line, star, cta, act }) => html`<section aria-label="Next trip" class="sign"><div><p class="lead">${lead}</p>${towns.length > 0 && html`<div class="col" style="gap: 6px">${towns.slice().sort((a, b) => b.k - a.k).slice(0, 3).map(({ t }) => html`<p class="far" key=${t.n}><span>${t.n}</span><span class="nowrap">${Math.round(road(null, DATA.branches[t.hub], true))} mi</span></p>`)}</div>`}
  <p class="lead">${line}</p>${star && html`<p class="due">${icon.star()}<span>${star}</span></p>`}<button type="button" class="main-btn" onClick=${act}>${cta}</button></div></section>`;

export function Today() {
  const now = today();
  const ym = now.slice(0, 7);
  const visits = D.visits.filter((v) => v.date.startsWith(ym) && v.date <= now && isMeeting(v));
  const uniq = (l) => new Set(l.map((v) => v.branch.id)).size;
  const ready = partners(now).filter((p) => p.isDue);
  const due = hidden() ? [] : ready;
  const todo = D.visits.filter((v) => v.follow && !v.followDone).sort((a, b) => ((a.followBy || '9') < (b.followBy || '9') ? -1 : 1));
  const when = (v) => (!v.followBy ? '' : v.followBy < now ? `Since ${shortDate(v.followBy)}` : v.followBy === now ? 'Today' : v.followBy <= addDays(now, 6) ? DAYS[weekday(v.followBy)].slice(0, 3) : shortDate(v.followBy));
  const tick = async (v) => { await store.saveOne('visits', { ...v, followDone: true }); toast('Checked off.', { label: 'Undo', run: () => store.saveOne('visits', { ...v, followDone: false }) }); };
  return html`<main><div class="in"><header class="row"><div class="col" style="gap: 2px"><h1>Today</h1><p class="body" style="font-weight: 600">${longDate(now)}</p></div><button type="button" class="iconbtn" aria-label="Settings" onClick=${() => go('settings')}>${icon.gear()}</button></header>
    <${Sign} />
    <section aria-label="This month" class="col"><div class="row"><h2>${MONTHS[month(now)]} so far</h2><button type="button" class="link" onClick=${() => go('year')}>Year plan</button></div><p class="count"><span><b>${uniq(visits)}</b>branches visited</span><span><b>${uniq(visits.filter((v) => v.first && v.kind !== 'partner'))}</b>new to us</span><span><b>${uniq(visits.filter((v) => v.kind === 'partner'))}</b>partners seen</span></p></section>
    <${ComingUp} />
    ${due.length > 0 && html`<section aria-label="Time to reconnect" class="col" style="gap: 2px"><div class="row"><h2 class="star">${icon.star()}Time to reconnect</h2><button type="button" class="link" onClick=${() => setHidden(true)}>Hide today</button></div><div class="lines">${due.slice(0, 4).map((p) => html`<div key=${p.id}><div class="person"><span class="grow"><b>${p.b.name}</b><small>${p.b.city}. ${p.status}</small></span><${LaterButton} p=${p} /><button type="button" class="btn" onClick=${() => (p.far ? go('branch', { branch: p.branch.id, from: 'today' }) : go('plan', { date: S.date && S.date > now ? S.date : nextUsualDay(), region: p.region, want: p.id, near: null, via: '', more: 0, sel: 0, list: null, mode: 'routes', reach: 'near', drive: false }))}>${p.far ? 'Reach out' : 'Fit them in'}</button></div><${Later} p=${p} /></div>`)}</div></section>`}
    ${hidden() && ready.length > 0 && html`<p class="row body"><span>${many(ready.length, 'partner alert')} hidden for today</span><button type="button" class="link" onClick=${() => setHidden(false)}>Show</button></p>`}
    ${todo.length > 0 && html`<section aria-label="Follow-ups" class="col" style="gap: 4px"><h2>Follow up</h2><div class="lines">${todo.slice(0, 8).map((v) => html`<div class="person" key=${v.id}><label class="tick"><input type="checkbox" checked=${false} aria-label=${`Done: ${v.follow}`} onChange=${() => tick(v)} /></label><button type="button" class="grow" style="border: 0; background: transparent; text-align: left; padding: 8px 0; font-weight: 600; font-size: 16px" onClick=${() => go('note', { visit: v.id, from: 'today' })}>${v.follow}<small style="font-weight: 400">${v.branch.name}, ${v.branch.city}</small></button><b class="nowrap" style=${v.followBy && v.followBy < now ? 'color: var(--red)' : ''}>${when(v)}</b></div>`)}</div></section>`}</div></main>`;
}

// ---- Partners

function PartnerCard({ p }) {
  return html`<div class="card col"><div class="row base"><b style="font-size: 18px; line-height: 1.2">${p.b.name}</b><b class="small nowrap">${p.status}</b></div><p class="body small">${p.b.addr}, ${p.b.city}${p.far ? `, ${duration(p.b.t.mins)} away` : ''}<br />${p.last ? `Last contact ${shortDate(p.last)}, ${p.last.slice(0, 4)}` : 'No contact logged yet'}</p>
    ${!pastWith(p.branch.id).length && html`<label class="lab">When were you last in touch? A rough date is fine.<input class="inp" type="date" max=${today()} value=${p.last || ''} onChange=${(e) => setPartner(p.b, { last: e.target.value })} /></label>`}
    <div class="row" style="gap: 10px"><${Select} class="grow" aria="How often to reconnect" value=${String(p.every)} options=${EVERY} onPick=${(v) => setPartner(p.b, { every: +v })} />${p.isDue ? html`<button type="button" class="btn fixed" onClick=${() => (p.far ? go('branch', { branch: p.branch.id, from: 'partners' }) : go('plan', { region: p.region, want: p.id, near: null, via: '', more: 0, sel: 0, list: null, mode: 'routes', reach: 'near', drive: false }))}>${p.far ? 'Reach out' : 'Fit them in'}</button>` : p.rest && p.wouldBe ? html`<button type="button" class="btn fixed" onClick=${() => setPartner(p.b, { snooze: '', skip: '' })}>Bring back</button>` : ''}</div>
    <div class="row"><button type="button" class="link" onClick=${() => go('branch', { branch: p.branch.id, from: 'partners' })}>Notes and contact</button>${p.isDue && html`<${LaterButton} p=${p} />`}</div><${Later} p=${p} /></div>`;
}
export function Partners() {
  const all = partners(today());
  const due = all.filter((p) => p.isDue);
  const rest = all.filter((p) => !p.isDue);
  return html`<main><div class="in"><header class="col tight"><h1>Partners</h1><p class="body">The ones you want to keep up with. When someone is due, you get an alert here and in Plan, and their town moves up in your routes.</p></header>
    ${due.length > 0 && html`<section aria-label="Due" class="col"><h2 class="star">${icon.star()}Due for a visit</h2>${due.map((p) => html`<${PartnerCard} key=${p.id} p=${p} />`)}</section>`}
    ${rest.length > 0 && html`<section aria-label="Everyone else" class="col"><h2>Not due yet</h2>${rest.map((p) => html`<${PartnerCard} key=${p.id} p=${p} />`)}</section>`}
    <button type="button" class="btn tall" onClick=${() => set({ find: 'partner' })}>Add a partner</button><button type="button" class="link" onClick=${() => set({ find: 'look' })}>Look up any branch</button></div></main>
    ${S.find === 'partner' && html`<${Finder} title="Add a partner" onClose=${() => set({ find: null })} skip=${(b) => !!partnerOf(b.id)} note=${(b) => (partnerOf(b.id) ? 'Already a partner' : '')} onPick=${async (b) => { await setPartner(b, { every: 6 }); set({ find: null }); toast(`${b.name} added. The reminder is set for 6 months.`); }} />`}
    ${S.find === 'look' && html`<${Finder} title="Look up a branch" onClose=${() => set({ find: null })} note=${(b) => (pastWith(b.id)[0] ? `Last contact ${shortDate(pastWith(b.id)[0].date)}` : '')} onPick=${(b) => go('branch', { branch: b.id, from: 'partners' })} />`}`;
}

// ---- Log: mileage and visit summaries

const placesOf = (t) => { const seen = []; t.stops.filter((s) => s.state === 'done').forEach((s) => { if (!seen.includes(s.city)) seen.push(s.city); }); return seen; };
const mileage = (t) => `${longDate(t.date)}, ${t.date.slice(0, 4)}\nDestinations: ${['Office', ...placesOf(t), 'Office'].join(', ')}\nTravel time: ${duration(t.travel || 0)}\nMiles: ${t.miles || 0}`;
const dayVisits = (t) => D.visits.filter((v) => v.date === t.date && howOf(v) === 'visit').sort((a, b) => (a.at || 0) - (b.at || 0));
function summary(t, who) {
  const list = dayVisits(t);
  const lines = list.map((v) => { const bits = [v.tags.join(', ').toLowerCase(), (v.left || []).length ? `left ${v.left.join(', ')}` : '', v.talk.trim().replace(/\.$/, ''), v.follow ? `follow up: ${v.follow}${v.followBy ? ` by ${shortDate(v.followBy)}` : ''}` : ''].filter(Boolean); return `${v.branch.name}, ${v.branch.city}${who && v.who ? ` (${v.who})` : ''}${bits.length ? `: ${bits.join('. ')}` : ''}.`; });
  const places = placesOf(t);
  return `${longDate(t.date)}, ${t.date.slice(0, 4)}: ${many(list.length, 'visit')} in ${places.length > 1 ? `${places.slice(0, -1).join(', ')} and ${places[places.length - 1]}` : places[0] || 'no towns'}.\n\n${lines.join('\n')}${(t.took || []).length ? `\n\nTook: ${takeText(t)}.` : ''}`;
}
export function Log() {
  const ym = S.logMonth || today().slice(0, 7);
  const trips = D.trips.filter((t) => t.status === 'done' && t.date.startsWith(ym)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const loose = D.visits.filter((v) => v.date.startsWith(ym) && v.date <= today() && !(howOf(v) === 'visit' && D.trips.some((t) => t.date === v.date && t.status === 'done')));
  const cur = trips.find((t) => t.date === S.logTrip) || trips[trips.length - 1];
  const shift = (n) => set({ logMonth: addMonths(`${ym}-01`, n).slice(0, 7), logTrip: null });
  const name = MONTHS[+ym.slice(5) - 1];
  const total = trips.reduce((a, t) => a + (t.miles || 0), 0);
  const isM = S.logTab === 'm';
  const fix = (patch) => store.saveOne('trips', { ...cur, ...patch });
  return html`<main><div class="in"><header class="col" style="gap: 2px"><div class="row"><h1>${name} log</h1><span class="star" style="gap: 0"><button type="button" class="iconbtn" aria-label="Month before" onClick=${() => shift(-1)}>${icon.back()}</button><button type="button" class="iconbtn" aria-label="Month after" onClick=${() => shift(1)}>${icon.next()}</button></span></div><p class="body"><b style="color: var(--ink)">${total} miles</b> over ${many(trips.length, 'trip')}</p></header>
    ${!trips.length && html`<p class="card body">No finished trips in ${name} ${ym.slice(0, 4)}. When you finish a day, its miles, travel time and visits show up here.</p>`}
    ${trips.length > 0 && html`<section aria-label="Trips" class="col" style="gap: 8px">${trips.map((t) => html`<button type="button" key=${t.date} class=${`logtrip ${t === cur ? 'on' : ''}`} aria-pressed=${t === cur} onClick=${() => set({ logTrip: t.date })}><b>${dayDate(t.date)}</b><span>${placesOf(t).join(', ') || 'No visits'}<br />${many(t.stops.filter((s) => s.state === 'done').length, 'visit')}, ${duration(t.travel || 0)} driving</span><b>${t.miles || 0} mi</b></button>`)}</section>`}
    ${loose.length > 0 && html`<section aria-label="Calls and other visits" class="col" style="gap: 8px"><h2>Calls and other visits</h2>${loose.map((v) => html`<button type="button" class="tile" key=${v.id} onClick=${() => go('note', { visit: v.id, from: 'log' })}><span><b>${v.branch.name}</b>, ${v.branch.city}<br /><span class="body small">${HOW[howOf(v)]}, ${dayDate(v.date)}</span></span><strong>Open</strong></button>`)}</section>`}
    ${cur && html`<${Segments} label="What to copy" value=${S.logTab} options=${[['m', 'Mileage'], ['s', 'Visit summary']]} onPick=${(v) => set({ logTab: v })} />
      ${isM ? html`<div class="pair"><label class="lab">Miles<input class="inp" type="text" inputmode="decimal" key=${`m${cur.date}${cur.miles}`} defaultValue=${String(cur.miles || 0)} onChange=${(e) => fix({ miles: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 })} /></label><label class="lab">Travel time, in minutes<input class="inp" type="text" inputmode="numeric" key=${`t${cur.date}${cur.travel}`} defaultValue=${String(cur.travel || 0)} onChange=${(e) => fix({ travel: Math.round(Number(e.target.value.replace(/[^\d.]/g, ''))) || 0 })} /></label></div><p class="body">Worked out from the route. If your odometer says something different, type that in before you copy.</p><div class="pre">${mileage(cur)}</div>`
    : html`<div class="pre">${summary(cur, S.who)}</div><label class="tick"><input type="checkbox" checked=${S.who} onChange=${() => set({ who: !S.who })} />Include who I met</label><${TakeTile} date=${cur.date} from="log" /><section aria-label="Notes" class="col" style="gap: 8px"><h2>Notes from this day</h2>${dayVisits(cur).map((v) => html`<button type="button" class="tile" key=${v.id} onClick=${() => go('note', { visit: v.id, from: 'log' })}><span><b>${v.branch.name}</b>, ${v.branch.city}</span><strong>${v.talk || v.who || v.tags.length ? 'Edit' : 'Add a note'}</strong></button>`)}</section>`}`}</div></main>
    ${cur && html`<div class="act"><div class=${isM ? 'pair' : ''}>${isM ? html`<button type="button" class="btn" onClick=${() => copyText(trips.map(mileage).join('\n\n'), `${name} copied.`)}>Copy ${name}</button><button type="button" class="main-btn" onClick=${() => copyText(mileage(cur))}>Copy this trip</button>` : html`<button type="button" class="main-btn" onClick=${() => copyText(summary(cur, S.who))}>Copy summary</button>`}</div></div>`}`;
}

// ---- Settings

let version = null;
let kept = null;
export function warmSettings() { getVersion().then((v) => { version = v; }).catch(() => {}); store.isPersisted().then((v) => { kept = v; }).catch(() => {}); }

export function Settings() {
  const [ask, setAsk] = useState(null);
  const v = DATA.version;
  const src = v.sources || {};
  const pickFile = (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; f.text().then((t) => { let j = null; try { j = JSON.parse(t); } catch { j = null; } const r = checkBackup(j); if (r.ok) setAsk(r); else toast(r.error); }); };
  const out = async () => { const r = await handOver(backupName(today()), JSON.stringify(await store.exportAll())); if (r === 'downloaded') toast('Backup downloaded.'); };
  const lookBanks = async () => { toast('Checking…'); try { toast((await refreshData()) ? 'A newer bank list is ready. It’ll be there next time you open the app.' : 'You have the latest bank list.'); } catch { toast('Couldn’t check. Try again when you’re online.'); } };
  const lookApp = async () => { const r = await checkForUpdate(); if (r === 'ready') { applyUpdate(); return; } toast({ downloading: 'A new version is downloading. Try again in a moment.', current: 'You have the latest version.', unavailable: 'Couldn’t check. Try again when you’re online.' }[r]); };
  return html`<main><div class="in"><button type="button" class="back" onClick=${() => go('today')}>${icon.back()}Today</button><h1>Settings</h1>
    <${SyncCard} />
    <section class="card col"><h2>Backup</h2><p class="body">A backup file holds all your trips, notes and partners, names included. Keep it somewhere private.</p><div class="pair"><button type="button" class="btn" onClick=${out}>Save a backup</button><label class="btn">Open a backup<input type="file" accept="application/json,.json" hidden onChange=${pickFile} /></label></div></section>
    <section class="card col"><h2>Bank list</h2><dl class="facts"><dt>Branches</dt><dd>${v.branches.toLocaleString('en-US')}, ${v.creditUnions} of them credit unions</dd><dt>Banks as of</dt><dd>${src.banks}</dd><dt>Credit unions as of</dt><dd>${src.creditUnions}</dd>${src.accuracy && html`<dt>Drive times</dt><dd>Within ${src.accuracy.time}% of Google and Apple on average</dd>`}${v.checkLocation > 0 && html`<dt>“Check location”</dt><dd>${many(v.checkLocation, 'branch', 'branches')}</dd>`}</dl><p class="body small">Refreshes by itself once a month.</p><button type="button" class="btn" onClick=${lookBanks}>Check for a newer list</button></section>
    <section class="card col"><h2>App</h2><dl class="facts"><dt>Version</dt><dd>${version || 'Preview'}</dd><dt>Saved on this device</dt><dd>${many(D.trips.length, 'trip')}, ${many(D.visits.length, 'visit')}</dd>${kept !== null && html`<dt>Storage</dt><dd>${kept ? 'Protected' : 'The browser may clear it if space runs low. Turn on sync or save a backup.'}</dd>`}</dl><button type="button" class="btn" onClick=${lookApp}>Check for updates</button></section>
    <p class="body small">Bank locations: FDIC. Credit unions: NCUA. Address lookup: U.S. Census Bureau. Roads © OpenStreetMap contributors.</p></div></main>
    ${ask && html`<${Sheet} title="Replace everything here?" onClose=${() => setAsk(null)}><p class="body">This backup has ${many(ask.summary.trips, 'trip')}, ${many(ask.summary.visits, 'visit')} and ${many(ask.summary.partners, 'partner')}${ask.summary.exportedAt ? `, saved ${shortDate(officeNow(new Date(ask.summary.exportedAt)).date)}` : ''}. It replaces what’s on this device now: ${many(D.trips.length, 'trip')}, ${many(D.visits.length, 'visit')} and ${many(D.partners.length, 'partner')}.</p><button type="button" class="main-btn" onClick=${async () => { await store.replaceAll(ask.backup); setAsk(null); toast('Backup restored.'); }}>Replace with the backup</button><button type="button" class="btn" onClick=${() => setAsk(null)}>Cancel</button><//>`}`;
}
