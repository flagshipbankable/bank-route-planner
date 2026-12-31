// Branches past the usual 2-hour line: call first, then meet by video or
// somewhere in between.
import { html, icon, calendarUrl } from '../ui.js';
import { S, D, set, go, comingUp, HOW, howOf, pastWith, today, visitsTo, branchCopy, partnerOf } from '../state.js';
import { DATA } from '../data.js';
import { newId, saveOne } from '../store.js';
import { clock, dayDate, duration, shortDate, toMinutes } from '../dates.js';

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

// Where things stand with a branch, from what's been logged
export function standing(id) {
  const next = comingUp().find((v) => v.branch.id === id);
  if (next) return { rank: 2, text: `${HOW[howOf(next)]} ${shortDate(next.date)}` };
  const last = pastWith(id)[0];
  if (!last) return { rank: 0, text: 'Not contacted yet' };
  if (howOf(last) === 'call') return last.tags.includes('Not a fit') ? { rank: 4, text: 'Not a fit' } : { rank: 1, text: `${last.tags.includes('Left a message') ? 'Left a message' : 'Called'} ${shortDate(last.date)}` };
  return { rank: 3, text: `Met ${shortDate(last.date)}` };
}

export async function startContact(b, how, from) {
  const v = await saveOne('visits', { id: newId(), date: today(), at: null, how, time: '', place: '', phone: (visitsTo(b.id).find((x) => x.phone) || {}).phone || b.phone || '', branch: branchCopy(b), kind: partnerOf(b.id) ? 'partner' : 'new', first: !visitsTo(b.id).length, who: '', tags: [], talk: '', follow: '', followBy: '', followDone: false, left: [] });
  go('note', { visit: v.id, from });
}

export function FarList({ p }) {
  const towns = DATA.towns.filter((t) => t.r === p.region && t.far).sort((a, b) => a.mins - b.mins);
  const all = towns.flatMap((t) => DATA.branches.slice(t.first, t.first + t.total));
  const stands = new Map(all.map((b) => [b.id, standing(b.id)]));
  const n = (rank) => all.filter((b) => stands.get(b.id).rank === rank).length;
  return html`<div class="col tight"><h2>${many(all.length, 'branch', 'branches')} over 2 hours away</h2><p class="body">For these, call first, then set up a video call or meet somewhere in between.</p></div>
    <p class="count"><span><b>${n(0)}</b>to contact</span><span><b>${n(1)}</b>called</span><span><b>${n(2)}</b>set up</span><span><b>${n(3)}</b>met</span></p>
    <div class="stops">${towns.map((t) => { const open = S.town === t.n; const list = DATA.branches.slice(t.first, t.first + t.total); const fresh = list.filter((b) => stands.get(b.id).rank === 0).length; return html`<div key=${t.n} style="border-top: 1px solid var(--line)"><button type="button" class=${`stop ${open ? 'open' : ''}`} aria-expanded=${open} onClick=${() => set({ town: open ? null : t.n })}><span class="grow"><b>${t.n}</b><br />${duration(t.mins)} from the office</span><span class="tag">${fresh ? `${fresh} to contact` : 'All contacted'}</span></button>
      ${open && list.map((b) => html`<button type="button" class="stop" key=${b.id} style="padding-left: 26px" onClick=${() => go('branch', { branch: b.id, from: 'plan' })}><span class="grow"><b>${b.name}</b><br />${b.addr}</span>${partnerOf(b.id) && icon.star()}<span class="tag">${stands.get(b.id).text}</span></button>`)}</div>`; })}</div>
    <button type="button" class="btn" onClick=${() => set({ drive: true, sel: 0, more: 0, list: null })}>Plan a drive out there anyway</button>`;
}

// Video calls and halfway meetings on the way, for Today
export function ComingUp() {
  const list = comingUp();
  if (!list.length) return null;
  return html`<section aria-label="Coming up" class="col" style="gap: 4px"><h2>Coming up</h2><div class="lines">${list.slice(0, 6).map((v) => html`<button type="button" key=${v.id} class="person" style="width: 100%; border-width: 0 0 1px; background: transparent; text-align: left; padding: 8px 0" onClick=${() => go('note', { visit: v.id, from: 'today' })}><span class="grow"><b>${HOW[howOf(v)]}</b><small>${v.branch.name}, ${v.branch.city}${v.place ? `. ${v.place}` : ''}</small></span><b class="nowrap">${dayDate(v.date)}${v.time ? html`<br />${clock(toMinutes(v.time))}` : ''}</b></button>`)}</div></section>`;
}

export function meetingLink(v) {
  if (!v.date || !v.time) return '';
  const at = toMinutes(v.time);
  return calendarUrl({ date: v.date, title: `${HOW[howOf(v)]}: ${v.branch.name}`, leave: at, back: at + (howOf(v) === 'halfway' ? 60 : 30), where: v.place || '', lines: [`${v.branch.name}, ${v.branch.addr}, ${v.branch.city}`] });
}
