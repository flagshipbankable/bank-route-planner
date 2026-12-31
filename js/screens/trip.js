// On the road: the current stop, visit notes, and a branch's history.
import { SETTINGS } from '../../settings.js';
import { html, icon, Select, Back, Chips, toast, mapsUrl, MAX_STOPS, useState, useEffect } from '../ui.js';
import { S, D, set, go, trip, today, visitsTo, stopIn, branchCopy, partnerOf, setPartner, EVERY, placeText } from '../state.js';
import { DATA } from '../data.js';
import { save, saveOne, remove } from '../store.js';
import { addDays, clock, dayDate, longDate, officeNow, shortDate, weekday } from '../dates.js';
import { walk } from '../engine.js';

const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
export const visitId = (date, branchId) => `${date}|${branchId}`;
const sayTime = (t, b) => `${clock(t - b.z)}${b.z ? ' Central' : ''}`;

export async function startTrip(date) {
  const t = trip(date);
  if (t.status === 'planned') await saveOne('trips', { ...t, status: 'going', startedAt: officeNow().minutes });
  go('trip', { trip: date });
}

export function Trip() {
  const t = trip(S.trip);
  const stops = t.stops.map(stopIn);
  const left = stops.filter((s) => !s.state);
  const done = stops.filter((s) => s.state === 'done');
  const cur = left[0];
  const last = done[done.length - 1];
  const live = t.date === today();
  const now = officeNow().minutes;
  const from = last ? last.b : null;
  const leave = live && (last || now > t.leave) ? now : last ? last.at + (last.len || SETTINGS.visitMinutes) : t.leave;
  const w = walk(left, leave, from);
  const off = live && cur && cur.planned !== undefined ? Math.round(cur.planned - w.at[0]) : 0;
  const pace = !live || !cur || !done.length ? '' : off >= 3 ? `${off} min ahead` : off <= -3 ? `${-off} min behind` : 'On time';
  const before = cur && visitsTo(cur.b.id).filter((v) => v.date < t.date)[0];

  const mark = async (state) => {
    const at = live ? now : cur.planned ?? Math.round(w.at[0]);
    const next = { ...t, status: 'going', stops: t.stops.map((s) => (s.id === cur.id ? { ...s, state, at } : s)) };
    const items = [{ store: 'trips', record: next }];
    if (state === 'done') {
      const partner = !!partnerOf(cur.b.id);
      items.push({ store: 'visits', record: { id: visitId(t.date, cur.b.id), date: t.date, at, branch: branchCopy(cur.b), kind: partner ? 'partner' : 'new', first: !visitsTo(cur.b.id).length, who: '', tags: [], talk: '', follow: '', followBy: '', followDone: false } });
    }
    await save(items);
    toast(state === 'done' ? `${cur.b.name} is done.` : `${cur.b.name} skipped.`, { label: 'Undo', run: async () => { await save([{ store: 'trips', record: { ...next, stops: t.stops } }]); if (state === 'done') await remove('visits', visitId(t.date, cur.b.id)); } });
  };
  const finish = async () => {
    const real = walk(done, t.leave);
    await saveOne('trips', { ...t, status: 'done', stops: t.stops.map((s) => (s.state ? s : { ...s, state: 'skipped', at: null })), miles: done.length ? Math.round(real.miles) : 0, travel: done.length ? Math.round(real.drive) : 0, endedAt: live ? now : null });
    go('log', { logMonth: t.date.slice(0, 7), logTrip: t.date, logTab: 'm' });
    toast('Day finished.', { label: 'Undo', run: async () => { await saveOne('trips', t); go('trip', { trip: t.date }); } });
  };

  // One link holds up to 14 stops on the way, plus the office at the end.
  const rest = left.map((s) => s.b);
  const cut = w.lunch !== null ? w.at.findIndex((x) => x > w.lunch) : -1;
  const half = rest.length <= MAX_STOPS ? rest.length : cut > 0 && cut <= MAX_STOPS && rest.length - cut <= MAX_STOPS ? cut : Math.ceil(rest.length / 2);

  return html`<main><div class="in"><header class="col" style="gap: 2px"><div class="row base"><h1>${cur ? `Stop ${t.stops.findIndex((s) => s.id === cur.id) + 1} of ${t.stops.length}` : 'Last stop done'}</h1><b style="color: var(--green-ink)">${pace}</b></div>${!live && html`<p class="body">${longDate(t.date)}</p>`}</header>
    ${cur && html`<section aria-label="Current stop" class="sign"><div style="min-height: 128px"><div class="col" style="gap: 6px"><p class="bank">${cur.b.name}</p><p class="addr">${cur.b.addr}<br />${cur.b.city}</p></div><p style="margin-top: auto; font-weight: 700">Planned ${sayTime(cur.planned ?? w.at[0], cur.b)}</p></div></section>
      <div class="pair"><a class="btn" style="min-height: 56px; font-size: 17px" href=${mapsUrl([cur.b])} target="_blank" rel="noopener">Navigate</a><button type="button" class="main-btn" style="min-height: 56px" onClick=${() => mark('done')}>Done here</button></div>
      ${cur.b.approx && html`<p class="body small">The map location for this one isn’t exact, so check the address before you go.</p>`}
      ${before && html`<button type="button" class="tile" onClick=${() => go('branch', { branch: cur.b.id, from: 'trip' })}><span class="history"><b>Last visit, ${shortDate(before.date)}</b><span>${[before.who, before.talk].filter(Boolean).join('. ') || before.tags.join(', ') || 'No note'}</span></span><strong>All notes</strong></button>`}
      <div class="row"><button type="button" class="link" onClick=${() => mark('skipped')}>Skip this stop</button><button type="button" class="link" onClick=${() => go('day', { list: left, date: t.date, back: t.back, road: true, from: 'trip' })}>Change the rest</button></div>`}
    ${last && html`<button type="button" class="tile" onClick=${() => go('note', { visit: visitId(t.date, last.id), from: 'trip' })}><span><b>${last.name}</b> is done</span><strong>${(D.visits.find((v) => v.id === visitId(t.date, last.id)) || {}).talk ? 'Open the note' : 'Add a note'}</strong></button>`}
    ${!cur && html`<div class="col"><a class="btn tall" href=${mapsUrl([], null)} target="_blank" rel="noopener">Navigate to the office</a><button type="button" class="main-btn" onClick=${finish}>Finish the day</button></div>`}
    ${left.length > 1 && html`<section aria-label="Next stops" class="col tight"><h2>Next</h2><div class="lines">${left.slice(1, 4).map((s, i) => html`<p class="nextup" key=${s.id}><span class="when">${clock(w.at[i + 1] - s.b.z)}</span><span><b>${s.b.name}</b><br />${s.b.addr}, ${s.b.city}${s.b.z ? ' (Central)' : ''}</span></p>`)}</div></section>`}
    ${cur && html`<p class="body">Back at the office about <b style="color: var(--ink)">${clock(w.back)}</b>.</p>
      <section aria-label="Whole route in Apple Maps" class="col push" style="gap: 8px"><h2 style="font-size: 16px">Open in Apple Maps</h2>${half === rest.length ? html`<a class="btn" href=${mapsUrl(rest, null)} target="_blank" rel="noopener">${left.length === t.stops.length ? 'Whole route' : 'What’s left'}, ${many(rest.length, 'stop')}</a>`
    : html`<div class="pair"><a class="btn" href=${mapsUrl(rest.slice(0, half))} target="_blank" rel="noopener">First ${half} stops</a><a class="btn" href=${mapsUrl(rest.slice(half), null)} target="_blank" rel="noopener">Last ${rest.length - half} stops</a></div>`}</section>
      ${done.length > 0 && html`<button type="button" class="link" onClick=${finish}>Finish early and head back</button>`}`}</div></main>`;
}

// ---- Visit note. What you type is kept on the device right away, and saved
// to the visit when you tap Save or leave the screen.

const draftKey = (id) => `routes-note-${id}`;
const byDate = () => { const n = today(); const fri = addDays(n, (5 - weekday(n) + 7) % 7 || 7); const mon = addDays(n, (8 - weekday(n)) % 7 || 7); return [['', 'No date'], [addDays(n, weekday(n) === 5 ? 3 : 1), weekday(n) === 5 ? 'Monday' : 'Tomorrow'], [fri, `Friday, ${shortDate(fri)}`], [mon, `Monday, ${shortDate(mon)}`], [addDays(n, 14), `In 2 weeks, ${shortDate(addDays(n, 14))}`]]; };

export function Note() {
  const v = D.visits.find((x) => x.id === S.visit);
  const key = draftKey(v.id);
  const [n, setN] = useState(() => { try { return { ...v, ...JSON.parse(localStorage.getItem(key) || '{}') }; } catch { return v; } });
  const [pick, setPick] = useState(false);
  const p = partnerOf(v.branch.id);
  const [every, setEvery] = useState(String(p ? p.every : 6));
  const put = (patch) => { const next = { ...n, ...patch }; setN(next); const { who, tags, talk, follow, followBy, kind, date } = next; try { localStorage.setItem(key, JSON.stringify({ who, tags, talk, follow, followBy, kind, date })); } catch { /* saved on leaving anyway */ } };
  const keep = async (x, e) => {
    const { updatedAt, ...was } = v;
    const { updatedAt: _, ...is } = x;
    if (JSON.stringify(was) !== JSON.stringify(is)) await saveOne('visits', { ...x, follow: x.follow.trim(), followDone: x.follow.trim() === v.follow ? v.followDone : false });
    const b = stopIn({ ...v.branch }).b;
    if (x.kind === 'partner' && (!p || String(p.every) !== e)) await setPartner(b, { every: +e, snooze: '', skip: '' });
    if (x.kind !== 'partner' && p) await remove('partners', p.id);
    try { localStorage.removeItem(key); } catch { /* fine */ }
  };
  const leave = async () => { await keep(n, every); toast('Saved.'); go(S.from === 'trip' && trip(S.trip) ? 'trip' : S.from === 'branch' ? 'branch' : S.from === 'today' ? 'today' : 'log', { visit: null, branch: v.branch.id }); };
  const erase = async () => { await remove('visits', v.id); try { localStorage.removeItem(key); } catch { /* fine */ } toast('Visit deleted.', { label: 'Undo', run: () => saveOne('visits', v) }); go(S.from === 'branch' ? 'branch' : 'log', { branch: v.branch.id }); };
  const options = byDate();
  const listed = options.some(([d]) => d === (n.followBy || ''));
  const tripDay = !!trip(v.date);
  return html`<main><div class="in"><header class="col tight"><h1>${v.branch.name}</h1><p class="body" style="font-size: 16px">${v.branch.addr}, ${v.branch.city}<br />${longDate(n.date)}${v.at ? `, ${sayTime(v.at, stopIn({ ...v.branch }).b)}` : ''}</p></header>
    ${!tripDay && html`<label class="lab">Date of the visit<input class="inp" type="date" max=${today()} value=${n.date} onChange=${(e) => e.target.value && put({ date: e.target.value })} /></label>`}
    <div class="lab">This branch is<${Chips} options=${['New to us', 'Current partner']} on=${(l) => (l === 'Current partner') === (n.kind === 'partner')} onPick=${(l) => put({ kind: l === 'Current partner' ? 'partner' : 'new' })} /></div>
    ${n.kind === 'partner' && html`<${Select} label="Remind me to reconnect" value=${every} options=${EVERY} onPick=${setEvery} />`}
    <label class="lab">Who I met<input class="inp" type="text" placeholder="Name and role" autocapitalize="words" autocomplete="off" value=${n.who} onInput=${(e) => put({ who: e.target.value })} /></label>
    <div class="lab">How it went<${Chips} options=${SETTINGS.noteTags} on=${(l) => n.tags.includes(l)} onPick=${(l) => put({ tags: n.tags.includes(l) ? n.tags.filter((x) => x !== l) : n.tags.concat(l) })} /></div>
    <label class="lab">What we talked about<textarea class="inp" value=${n.talk} onInput=${(e) => put({ talk: e.target.value })}></textarea></label>
    <div class="pair" style="grid-template-columns: 1.4fr 1fr"><label class="lab">Follow up<input class="inp" type="text" placeholder="Email the overview" value=${n.follow} onInput=${(e) => put({ follow: e.target.value })} /></label>
      <${Select} label="By" value=${pick ? 'pick' : listed ? n.followBy || '' : 'pick'} options=${options.map(([d, l]) => ({ v: d, l })).concat({ v: 'pick', l: 'Pick a date' })} onPick=${(d) => { if (d === 'pick') { setPick(true); put({ followBy: n.followBy || addDays(today(), 7) }); } else { setPick(false); put({ followBy: d }); } }} /></div>
    ${(pick || !listed) && html`<label class="lab">Follow up by<input class="inp" type="date" value=${n.followBy} onChange=${(e) => put({ followBy: e.target.value })} /></label>`}
    <p class="body small" style="display: flex; gap: 10px">${icon.lock()}<span>Names and notes stay on this device. If you turn on sync, they’re locked with your passphrase before they leave it.</span></p>
    <button type="button" class="link push" style="color: var(--red); align-self: flex-start" onClick=${erase}>Delete this visit</button></div></main>
    <div class="act"><div><button type="button" class="main-btn" onClick=${leave}>Save note</button></div></div>`;
}

// ---- One branch: every visit and note

export function Branch() {
  const found = DATA.byId.get(S.branch);
  const list = visitsTo(S.branch);
  const p = partnerOf(S.branch);
  const copy = found ? branchCopy(found) : p ? p.branch : list[0] && list[0].branch;
  if (!copy) return html`<main><div class="in"><${Back} to=${() => go('partners')}>Partners<//><p class="body">That branch isn’t on the list any more.</p></div></main>`;
  const b = found || stopIn({ ...copy }).b;
  const places = { partners: 'Partners', trip: 'Trip', day: 'Stops', log: 'Log', today: 'Today' };
  const to = places[S.from] ? S.from : 'partners';
  const add = async () => { const v = await saveOne('visits', { id: visitId(today(), b.id), date: today(), at: null, branch: copy, kind: p ? 'partner' : 'new', first: !list.length, who: '', tags: [], talk: '', follow: '', followBy: '', followDone: false }); go('note', { visit: v.id, from: 'branch' }); };
  const twice = list.some((v) => v.date === today());
  return html`<main><div class="in"><${Back} to=${() => go(to)}>${places[to]}<//><header class="col tight"><h1>${copy.name}</h1><p class="body" style="font-size: 16px">${placeText(copy)}<br />${copy.region} region${found ? '' : '. No longer on the bank list'}</p></header>
    <div class="pair"><a class="btn" href=${mapsUrl([{ ...copy, zip: b.zip }])} target="_blank" rel="noopener">Navigate</a><button type="button" class="btn" disabled=${twice} onClick=${add}>Add a visit</button></div>
    <${Select} label="Partner reminder" value=${p ? String(p.every) : 'no'} options=${[{ v: 'no', l: 'Not a partner' }].concat(EVERY)} onPick=${(v) => (v === 'no' ? p && remove('partners', p.id) : setPartner(b, { every: +v, snooze: '', skip: '' }))} />
    <section aria-label="Visits" class="col"><h2>${list.length ? 'Visits' : 'No visits yet'}</h2>${list.map((v) => html`<button type="button" class="tile" key=${v.id} onClick=${() => go('note', { visit: v.id, from: 'branch' })}><span class="history"><b>${dayDate(v.date)}, ${v.date.slice(0, 4)}</b>${v.who && html`<span>Met ${v.who}</span>`}${v.tags.length > 0 && html`<span>${v.tags.join(', ')}</span>`}${v.talk && html`<span>${v.talk}</span>`}${v.follow && html`<span>${v.followDone ? 'Done' : 'To do'}: ${v.follow}</span>`}</span><strong>Edit</strong></button>`)}</section></div></main>`;
}
