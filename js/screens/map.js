// The two maps (towns in a region, and the whole state) and the year plan.
import { html, Select, Segments } from '../ui.js';
import { S, D, set, go, focus, visitedMap, plannedIds, today, base, nextUsualDay } from '../state.js';
import { saveOne } from '../store.js';
import { DATA } from '../data.js';
import { MONTHS, duration } from '../dates.js';
import { SETTINGS } from '../../settings.js';

const at = (la, lo) => [(lo + DATA.map.west) * DATA.map.kx, (DATA.map.north - la) * DATA.map.ky];
const mix = (hex, t) => `#${[1, 3, 5].map((i) => Math.round(255 + (parseInt(hex.slice(i, i + 2), 16) - 255) * t).toString(16).padStart(2, '0')).join('')}`;
const f1 = (n) => n.toFixed(1);

// Towns in one region: tap a circle to add or remove it.
export function TownMap({ p, w, h, line, tap, zoom }) {
  const region = DATA.map.regions.find((r) => r.n === p.region);
  const open = new Map(p.every.map((x) => [x.t, x.ix.length]));
  const on = new Set(line);
  let box = region.box;
  const here = line.filter((t) => t.r === p.region);
  const near = zoom && here.length > 0;
  if (near) {
    const q = here.map((t) => at(t.la, t.lo));
    const xs = q.map((c) => c[0]);
    const ys = q.map((c) => c[1]);
    box = [Math.min(...xs) - 95, Math.min(...ys) - 76, Math.max(...xs) + 95, Math.max(...ys) + 76];
  }
  const u = 1 / Math.min(w / (box[2] - box[0]), h / (box[3] - box[1]));
  const pad = 16 * u;
  const [vx, vy, vw, vh] = [box[0] - pad, box[1] - pad, box[2] - box[0] + 2 * pad, box[3] - box[1] + 2 * pad];
  const q = 1 / Math.min(w / vw, h / vh);
  const show = [vx - (w * q - vw) / 2, vy - (h * q - vh) / 2, w * q, h * q];
  const towns = DATA.towns.filter((t) => t.r === p.region || on.has(t)).map((t) => { const [x, y] = at(t.la, t.lo); const n = open.get(t) || 0; return { t, n, x, y, r: (zoom && !near && (n || t.total) < 3 ? 3.4 : 4.6 + Math.sqrt(n || t.total) * 1.8) * q }; })
    .sort((a, b) => on.has(b.t) - on.has(a.t) || b.n - a.n);
  const used = towns.map((d) => [d.x - d.r, d.y - d.r, d.x + d.r, d.y + d.r]);
  const labels = [];
  for (const d of towns) {
    if (!(on.has(d.t) || near || d.t.total >= 3)) continue;
    const tw = d.t.n.length * 6.5 * q;
    for (const [x, y, a] of [[d.x + d.r + 3 * q, d.y + 4 * q, 'start'], [d.x - d.r - 3 * q, d.y + 4 * q, 'end'], [d.x, d.y - d.r - 4 * q, 'middle'], [d.x, d.y + d.r + 11 * q, 'middle']]) {
      const x0 = a === 'start' ? x : a === 'end' ? x - tw : x - tw / 2;
      const b = [x0, y - 10 * q, x0 + tw, y + 2 * q];
      if (b[0] < show[0] || b[2] > show[0] + show[2] || b[1] < show[1] || b[3] > show[1] + show[3]) continue;
      if (used.every((z) => z[0] > b[2] || z[2] < b[0] || z[1] > b[3] || z[3] < b[1])) { used.push(b); labels.push({ d, x, y, a }); break; }
    }
  }
  const home = at(SETTINGS.office.lat, SETTINGS.office.lon);
  const path = line.length ? `M${[home, ...line.map((t) => at(t.la, t.lo)), home].map((c) => `${f1(c[0])} ${f1(c[1])}`).join('L')}` : '';
  return html`<svg class="map" viewBox=${show.map(f1).join(' ')} role="group" aria-label="Map of towns in this region. The list has the same towns.">
    ${DATA.map.counties.map((c) => html`<path key=${c.n} d=${c.d} fill=${mix(DATA.color[c.r], c.r === p.region ? 0.2 : 0.08)} stroke="#fff" stroke-width="1.2" vector-effect="non-scaling-stroke" />`)}
    <path d=${region.d} fill="none" stroke="#10231d" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
    ${path && html`<path d=${path} fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round" vector-effect="non-scaling-stroke" /><path d=${path} fill="none" stroke="#00614a" stroke-width="4" stroke-linejoin="round" vector-effect="non-scaling-stroke" />`}
    ${towns.slice().reverse().map(({ t, n, x, y, r }) => { const lit = on.has(t); const gone = !n; return html`<g key=${t.n} onClick=${() => tap(t)}><circle cx=${f1(x)} cy=${f1(y)} r=${f1(Math.max(r, 11 * q))} fill="transparent" /><circle cx=${f1(x)} cy=${f1(y)} r=${f1(r)} fill=${lit ? '#ffcf1a' : gone ? '#00614a' : '#fff'} stroke=${gone && !lit ? '#00614a' : '#10231d'} stroke-width="1.8" vector-effect="non-scaling-stroke" />${n >= 3 && html`<text x=${f1(x)} y=${f1(y + 3.8 * q)} text-anchor="middle" font-size=${f1(11 * q)} font-weight="800" fill="#10231d">${n}</text>`}</g>`; })}
    ${labels.map(({ d, x, y, a }) => html`<text key=${d.t.n} x=${f1(x)} y=${f1(y)} text-anchor=${a} font-size=${f1(12 * q)} font-weight=${on.has(d.t) ? 900 : 600} fill="#10231d" stroke="#fff" stroke-width=${f1(3 * q)} stroke-linejoin="round" paint-order="stroke" pointer-events="none">${d.t.n}</text>`)}
    <path transform=${`translate(${f1(home[0])} ${f1(home[1])}) scale(${q.toFixed(3)})`} d="M0 -11l3.2 7.1 7.7.9-5.7 5.3 1.5 7.6-6.7-3.8-6.7 3.8 1.5-7.6-5.7-5.3 7.7-.9z" fill="#10231d" stroke="#fff" stroke-width="1.5" pointer-events="none" /></svg>`;
}

// The whole state: where you've been, or your nine regions.
export function StateMap() {
  const seen = visitedMap();
  const count = {};
  for (const b of DATA.branches) { const c = count[b.county] = count[b.county] || { n: 0, v: 0 }; c.n += 1; if (seen.has(b.id)) c.v += 1; }
  const of = (n) => count[n] || { n: 0, v: 0 };
  const c = DATA.map.counties.find((x) => x.n === S.county) || DATA.map.counties[0];
  const visited = S.view === 'v';
  const total = Object.values(count).reduce((a, x) => a + x.v, 0);
  const fill = (x) => { if (!visited) return x.s; const k = of(x.n); return mix(DATA.color[x.r], k.v ? 0.55 + 0.45 * (k.v / k.n) : 0.2); };
  const n = of(c.n);
  const towns = DATA.towns.filter((t) => t.k === c.n);
  const near = towns.length ? Math.min(...towns.map((t) => t.mins)) : 0;
  const far = towns.length > 0 && towns.every((t) => t.far);
  return html`<main><div class="in"><header class="col" style="gap: 12px"><h1>Where I’ve been</h1><${Segments} label="Map view" value=${S.view} options=${[['v', 'Visited'], ['r', 'Regions']]} onPick=${(v) => set({ view: v })} /></header>
    <svg class="state" viewBox=${`0 0 1000 ${DATA.map.h}`} role="img" aria-label="Map of Indiana’s 92 counties in nine regions. Pick a county from the menu below for details.">
      ${DATA.map.counties.map((x) => html`<path key=${x.n} d=${x.d} fill=${fill(x)} stroke="#fff" stroke-width="2.6" onClick=${() => set({ county: x.n })} />`)}
      ${DATA.map.regions.map((r) => html`<path key=${r.n} d=${r.d} fill="none" stroke="#10231d" stroke-width="5" stroke-linejoin="round" pointer-events="none" />`)}
      <path d=${c.d} fill="none" stroke="#10231d" stroke-width="13" stroke-linejoin="round" pointer-events="none" /><path d=${c.d} fill="none" stroke="#ffcf1a" stroke-width="7" stroke-linejoin="round" pointer-events="none" />
      ${DATA.map.regions.map((r) => html`<text key=${r.n} x=${r.x} y=${r.y} text-anchor="middle" font-size="41" font-weight="800" fill="#10231d" stroke="#fff" stroke-width="11" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${r.n}</text>`)}</svg>
    <p class="body" style="text-align: center">${total} of ${DATA.branches.length.toLocaleString('en-US')} branches visited</p>
    <section aria-label="County details" class="card col"><div class="star"><span aria-hidden="true" class="dot" style=${`width: 18px; height: 18px; background: ${DATA.color[c.r]}`}></span><${Select} class="grow" aria="County" value=${c.n} options=${DATA.map.counties.map((x) => ({ v: x.n, l: `${x.n} County` }))} onPick=${(v) => set({ county: v })} /></div>
      <p class="body">${c.r} region, ${c.p}% rural${c.ct ? ', Central Time' : ''}<br /><b style="color: var(--ink)">${n.v} of ${n.n}</b> branches visited${towns.length ? html`<br />${duration(near)} from the office${far ? ', so plan on calls or meeting halfway' : ''}` : ''}</p>
      ${n.n > 0 && html`<button type="button" class="main-btn" style="font-size: 17px" onClick=${() => go('plan', { region: c.r, near: c.n, ill: false, sel: 0, more: 0, via: '', want: null, list: null, mode: 'routes', reach: far ? 'far' : 'near', drive: false, town: null })}>${far ? `Reach out in ${c.n} County` : `Plan a day in ${c.n} County`}</button>`}</section></div></main>`;
}

export function Year() {
  const months = focus();
  const save = (i, r) => saveOne('prefs', { id: 'focus', months: months.map((m, j) => (j === i ? r : m)) });
  const seen = visitedMap();
  const planned = plannedIds();
  const left = {};
  const away = {};
  for (const b of DATA.branches) if (!seen.has(b.id) && !planned.has(b.id)) { const o = b.t.far ? away : left; o[b.t.r] = (o[b.t.r] || 0) + 1; }
  return html`<main><div class="in"><header class="col" style="gap: 8px"><h1>Year plan</h1><p class="body">Each month’s region comes up first when you plan a day. Change any month, any time. The numbers are branches you haven’t been to yet.</p></header>
    <div class="col" style="gap: 8px">${months.map((r, i) => html`<label class="months" key=${i}><b>${MONTHS[i].slice(0, 3)}</b><i aria-hidden="true" style=${`background: ${DATA.color[r]}`}></i><${Select} aria=${MONTHS[i]} value=${r} options=${DATA.regions.map((v) => ({ v, l: v }))} onPick=${(v) => save(i, v)} /><span>${left[r] || 0} within 2 hours${away[r] ? html`<br />${away[r]} farther` : ''}</span></label>`)}</div></div></main>
    <div class="act"><div><button type="button" class="main-btn" onClick=${() => go('plan', { region: null, more: 0, via: '', want: null, list: null })}>Plan a day</button></div></div>`;
}
