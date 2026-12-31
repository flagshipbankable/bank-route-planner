// Pieces every screen shares: icons, menus, copy buttons, the short message
// at the bottom, and links out to Maps and Calendar.
import { html, useEffect, useRef, useState } from './lib/preact.js';
import { SETTINGS } from '../settings.js';
import { S, set, redraw, snooze } from './state.js';
import { addDays, addMonths } from './dates.js';
import { DATA } from './data.js';
import { today } from './state.js';

export { html, useEffect, useRef, useState };

const svg = (d, w = 18, more = '') => html`<svg aria-hidden="true" width=${w} height=${w} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" class=${more}><path d=${d} /></svg>`;
export const icon = {
  back: () => svg('M15 5l-7 7 7 7'), next: () => svg('M9 5l7 7-7 7'), close: () => svg('M6 6l12 12M18 6L6 18', 20),
  lock: () => svg('M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', 20, 'fixed'), gear: () => html`<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h9M18 7h2M4 17h2M11 17h9" /><circle cx="15.5" cy="7" r="2.6" /><circle cx="8.5" cy="17" r="2.6" /></svg>`,
  star: () => html`<svg aria-hidden="true" class="fixed" width="16" height="16" viewBox="0 0 24 24"><path d="M12 2.2l3 6.4 7 .9-5.2 4.8 1.4 6.9L12 17.8l-6.2 3.4 1.4-6.9L2 9.5l7-.9z" fill="currentColor" /></svg>`,
};

export const Select = ({ label, value, onPick, options, aria, class: c = '' }) => {
  const box = html`<select class=${`sel ${c}`} aria-label=${aria} value=${value} onChange=${(e) => onPick(e.target.value)}>${options.map((x) => html`<option key=${x.v} value=${x.v} selected=${x.v === value}>${x.l}</option>`)}</select>`;
  return label ? html`<label class="lab">${label}${box}</label>` : box;
};
export const Back = ({ to, children }) => html`<button type="button" class="back" onClick=${to}>${icon.back()}${children}</button>`;
export const Segments = ({ label, value, options, onPick }) => html`<div role="group" aria-label=${label} class="seg">${options.map(([v, l]) => html`<button type="button" aria-pressed=${v === value} class=${v === value ? 'on' : ''} onClick=${() => onPick(v)}>${l}</button>`)}</div>`;
export const Chips = ({ options, on, onPick }) => html`<div class="chips">${options.map((l) => html`<button type="button" aria-pressed=${on(l)} class=${on(l) ? 'chip on' : 'chip'} onClick=${() => onPick(l)}>${l}</button>`)}</div>`;

// "Later" choices for a partner who's due
export function Later({ p }) {
  if (S.later !== p.id) return null;
  const choices = [['In 2 weeks', addDays(today(), 14)], ['In a month', addMonths(today(), 1)], [`Next time I plan in ${p.region}`, 'region']];
  return html`<div role="group" aria-label="Remind me later" class="later">${choices.map(([l, v]) => html`<button type="button" class="btn left ink" onClick=${() => snooze(p, v)}>${l}</button>`)}</div>`;
}
export const LaterButton = ({ p, dark }) => html`<button type="button" class=${dark ? 'link ink' : 'link'} aria-expanded=${S.later === p.id} onClick=${() => set({ later: S.later === p.id ? null : p.id })}>${S.later === p.id ? 'Cancel' : 'Later'}</button>`;

// ---- Message at the bottom, with an optional Undo

let toastState = null;
let toastTimer = null;
export function toast(text, action = null) {
  toastState = { text, action };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastState = null; redraw(); }, action ? 7000 : 3500);
  redraw();
}
export const Toast = () => html`<div class="toast-slot" role="status">${toastState && html`<div class="toast"><span>${toastState.text}</span>${toastState.action && html`<button type="button" onClick=${() => { const f = toastState.action.run; toastState = null; redraw(); f(); }}>${toastState.action.label}</button>`}</div>`}</div>`;

export async function copyText(text, done = 'Copied.') {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    try {
      const a = document.createElement('textarea');
      a.value = text;
      a.style.position = 'fixed';
      a.style.opacity = '0';
      document.body.appendChild(a);
      a.select();
      ok = document.execCommand('copy');
      a.remove();
    } catch { ok = false; }
  }
  toast(ok ? done : 'Copying didn’t work here. Press and hold the text to copy it.');
}

// ---- Pop-up panel

export function Sheet({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    (ref.current.querySelector('[data-focus]') || ref.current.querySelector('button')).focus({ preventScroll: true });
    return () => { document.removeEventListener('keydown', key); if (before && before.focus) before.focus({ preventScroll: true }); };
  }, []);
  return html`<div class="scrim" onMouseDown=${(e) => { if (e.target === e.currentTarget) onClose(); }}><section class="sheet" role="dialog" aria-modal="true" aria-label=${title} ref=${ref}><header><h2>${title}</h2><button type="button" class="iconbtn" aria-label="Close" onClick=${onClose}>${icon.close()}</button></header><div class="sheet-body">${children}</div></section></div>`;
}

// Search every branch by bank, street or town
export function Finder({ title, onPick, onClose, skip = () => false, note = () => '' }) {
  const [q, setQ] = useState('');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? DATA.branches.filter((b) => { const t = `${b.name} ${b.addr} ${b.t.n} ${b.city} ${b.zip}`.toLowerCase(); return words.every((w) => t.includes(w)); }) : [];
  return html`<${Sheet} title=${title} onClose=${onClose}><label class="lab">Bank, street or town<input data-focus class="inp" type="search" autocomplete="off" autocorrect="off" placeholder="first merchants pendleton" value=${q} onInput=${(e) => setQ(e.target.value)} /></label>
    ${words.length > 0 && html`<p class="body small" role="status">${hits.length ? `${hits.length} ${hits.length === 1 ? 'branch' : 'branches'}${hits.length > 40 ? '. Add another word to narrow it down.' : ''}` : 'No branch matches. Try fewer words, or just the town.'}</p>`}
    <ul class="found">${hits.slice(0, 40).map((b) => html`<li key=${b.id}><button type="button" disabled=${skip(b)} onClick=${() => onPick(b)}><b>${b.name}</b><span>${b.addr}, ${b.city}${note(b) ? html`<br /><em>${note(b)}</em>` : ''}</span></button></li>`)}</ul><//>`;
}

// ---- Links out

const enc = encodeURIComponent;
const mapPlace = (b) => (b ? `${b.addr}, ${b.city}, IN ${b.zip || ''}`.trim() : SETTINGS.office.address);
// No starting point in the link, so Apple Maps starts from where you are and
// offers Go. Apple Maps takes up to 14 stops on the way.
export const MAX_STOPS = 14;
export function mapsUrl(stops, end) {
  const via = stops.map(mapPlace);
  const to = end === undefined ? via.pop() : mapPlace(end);
  return `https://maps.apple.com/directions?mode=driving${via.map((v) => `&waypoint=${enc(v)}`).join('')}&destination=${enc(to)}`;
}
export function calendarUrl({ date, name, title, leave, back, lines, where }) {
  const at = (m) => `${date.replace(/-/g, '')}T${String(Math.floor(m / 60)).padStart(2, '0')}${String(Math.round(m) % 60).padStart(2, '0')}00`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${enc(title || `Bank visits: ${name}`)}&dates=${at(Math.round(leave))}/${at(Math.round(back))}&ctz=America/Indiana/Indianapolis&location=${enc(where)}&details=${enc(lines.join('\n'))}`;
}

// The branch's page in Apple Maps (its phone number is there), and coffee near a town.
export const mapsPlace = (b) => `https://maps.apple.com/?q=${enc(b.name)}&address=${enc(`${b.addr}, ${b.city}, IN`)}`;
export const coffeeNear = (t) => `https://maps.apple.com/?q=coffee&sll=${t.la},${t.lo}&z=13`;
