// What you're taking on a trip: materials, merch, treats, gifts. The app
// remembers what you save here and offers it next time.
import { SETTINGS } from '../../settings.js';
import { html, icon, Back, Chips, toast, useState } from '../ui.js';
import { S, D, go, trip, today, pref } from '../state.js';
import { saveOne } from '../store.js';
import { longDate, shortDate } from '../dates.js';

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const takeText = (t) => (t.took || []).map((x) => (x.qty ? `${x.name} (${x.qty})` : x.name)).join(', ');
const kept = () => (pref('kit') || { items: [] }).items;
const uses = (name) => D.trips.filter((t) => (t.took || []).some((x) => same(x.name, name))).length;
const lastQty = (name) => { const t = D.trips.filter((x) => (x.took || []).some((y) => same(y.name, name) && y.qty)).sort((a, b) => (a.date < b.date ? 1 : -1))[0]; return t ? t.took.find((y) => same(y.name, name)).qty : ''; };
const keepItems = (items) => saveOne('prefs', { ...(pref('kit') || {}), id: 'kit', items });

export const TakeTile = ({ date, from }) => { const t = trip(date); if (!t) return null; const n = (t.took || []).length; const past = t.status === 'done'; return html`<button type="button" class="tile" onClick=${() => go('take', { trip: date, from })}><span><b>${past ? 'What I took' : 'What I’m taking'}</b>${n > 0 && html`<br /><span class="body small">${takeText(t)}</span>`}</span><strong>${n ? 'Edit' : 'Add'}</strong></button>`; };

export function Take() {
  const t = trip(S.trip);
  const took = t.took || [];
  const [text, setText] = useState('');
  const [qty, setQty] = useState('');
  const [kind, setKind] = useState(SETTINGS.takeKinds[0]);
  const [offer, setOffer] = useState(null);
  const [edit, setEdit] = useState(false);
  const put = (list) => saveOne('trips', { ...trip(S.trip), took: list });
  const add = (item) => put(took.filter((x) => !same(x.name, item.name)).concat(item));
  const usual = kept().filter((k) => !took.some((x) => same(x.name, k.name))).map((k) => ({ ...k, n: uses(k.name) })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const before = D.trips.filter((x) => x.date < t.date && (x.took || []).length).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const typed = async (e) => {
    e.preventDefault();
    const name = text.trim();
    if (!name) return;
    const known = kept().find((k) => same(k.name, name));
    const item = { name: known ? known.name : name, kind: known ? known.kind : kind, qty: qty.trim() || (known ? lastQty(known.name) : '') };
    await add(item);
    setText('');
    setQty('');
    setOffer(known ? null : item);
  };
  const places = { trip: 'Trip', day: 'Stops', log: 'Log', today: 'Today' };
  const to = places[S.from] ? S.from : 'today';
  const past = t.date < today() || t.status === 'done';
  return html`<main><div class="in"><${Back} to=${() => go(to)}>${places[to]}<//><header class="col tight"><h1>${past ? 'What I took' : 'What I’m taking'}</h1><p class="body">${longDate(t.date)}. ${t.name}.</p></header>
    ${took.length > 0 && html`<div class="card" style="padding: 4px 14px">${SETTINGS.takeKinds.concat('Other').map((k) => { const l = took.filter((x) => (SETTINGS.takeKinds.includes(x.kind) ? x.kind : 'Other') === k); return l.length > 0 && html`<div key=${k} class="lines"><h2 style="font-size: 15px; padding: 10px 0 2px; border: 0; color: var(--soft)">${k}</h2>${l.map((x) => html`<div class="row" key=${x.name} style="min-height: 56px; gap: 8px"><b class="grow">${x.name}</b><input class="inp" style="width: 104px; min-height: 44px; padding: 6px 10px" type="text" autocomplete="off" aria-label=${`How many: ${x.name}`} placeholder="How many" defaultValue=${x.qty} key=${`${x.name}${x.qty}`} onChange=${(e) => put(took.map((y) => (y === x ? { ...y, qty: e.target.value.trim() } : y)))} /><button type="button" class="iconbtn" aria-label=${`Take off ${x.name}`} onClick=${() => put(took.filter((y) => y !== x))}>${icon.close()}</button></div>`)}</div>`; })}</div>`}
    ${offer && html`<div class="alert" role="status" style="padding-bottom: 12px; gap: 10px"><p style="font-size: 15px; font-weight: 700">Save “${offer.name}” for future trips?</p><div class="pair"><button type="button" class="btn" onClick=${async () => { await keepItems(kept().concat({ name: offer.name, kind: offer.kind })); setOffer(null); toast('Saved. It’ll be one tap next time.'); }}>Save it</button><button type="button" class="btn" onClick=${() => setOffer(null)}>Just this once</button></div></div>`}
    ${!took.length && before && html`<button type="button" class="btn left" style="min-height: 56px" onClick=${() => put(before.took.map((x) => ({ ...x })))}><span style="text-align: left">Same as ${shortDate(before.date)}<br /><span class="body small" style="font-weight: 400">${takeText(before)}</span></span></button>`}
    ${usual.length > 0 && html`<section aria-label="Your usual things" class="col"><h2>Your usual things</h2><div style="display: flex; flex-wrap: wrap; gap: 8px">${usual.map((k) => html`<button type="button" class="chip" style="padding: 4px 14px" key=${k.name} onClick=${() => add({ name: k.name, kind: k.kind, qty: lastQty(k.name) })}>+ ${k.name}</button>`)}</div></section>`}
    <form class="col" onSubmit=${typed}><h2>${took.length || usual.length ? 'Add something else' : 'Add the first thing'}</h2><div class="pair" style="grid-template-columns: 1.8fr 1fr"><label class="lab">What<input class="inp" type="text" list="take-known" autocomplete="off" autocapitalize="sentences" enterkeyhint="done" placeholder="One-page overviews" value=${text} onInput=${(e) => setText(e.target.value)} /></label><label class="lab">How many<input class="inp" type="text" autocomplete="off" placeholder="20" value=${qty} onInput=${(e) => setQty(e.target.value)} /></label></div>
      <datalist id="take-known">${kept().map((k) => html`<option value=${k.name} />`)}</datalist><${Chips} options=${SETTINGS.takeKinds} on=${(l) => l === kind} onPick=${setKind} /><button type="submit" class="btn tall" disabled=${!text.trim()}>Add</button></form>
    ${kept().length > 0 && html`<button type="button" class="link" aria-expanded=${edit} onClick=${() => setEdit(!edit)}>${edit ? 'Close my saved list' : 'Edit my saved list'}</button>`}
    ${edit && html`<div class="card lines" style="padding: 4px 14px">${kept().map((k) => html`<div class="row" key=${k.name} style="min-height: 52px"><span><b>${k.name}</b><br /><span class="body small">${k.kind}. On ${uses(k.name)} ${uses(k.name) === 1 ? 'trip' : 'trips'}</span></span><button type="button" class="link" aria-label=${`Forget ${k.name}`} onClick=${async () => { const old = kept(); await keepItems(old.filter((x) => x !== k)); toast(`${k.name} forgotten.`, { label: 'Undo', run: () => keepItems(old) }); }}>Forget</button></div>`)}</div>`}</div></main>`;
}
