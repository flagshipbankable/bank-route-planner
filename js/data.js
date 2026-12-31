// The bank list, towns and road times. They come from data/ on this site and
// are kept on the device, so everything works with no signal.
import { SETTINGS } from '../settings.js';

const CACHE = 'routes-data';
const KEY = 'routes-data-version';

export const DATA = { ready: false, version: null, branches: [], towns: [], regions: [], byId: new Map(), townByName: new Map(), map: null };
const roads = new Map(); // region name → { n, t }
let wide = null;

const gunzip = async (buf) => new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();

async function stored(url) {
  if (!globalThis.caches) return null;
  try { return await (await caches.open(CACHE)).match(url); } catch { return null; }
}
async function file(base, name, version) {
  const url = `${base}${name}?v=${encodeURIComponent(version)}`;
  const kept = await stored(url);
  if (kept) return kept;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Couldn’t load ${name}`);
  if (globalThis.caches) { try { await (await caches.open(CACHE)).put(url, r.clone()); } catch { /* full or private mode: still usable now */ } }
  return r;
}
const slug = (region) => region.toLowerCase().replace(/^the /, '').replace(/[^a-z]/g, '');

async function readVersion(base) {
  const r = await fetch(`${base}version.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('No bank list yet');
  return r.json();
}

// Opens the copy kept on this device, or downloads one the first time.
export async function loadData(base = 'data/') {
  let info = null;
  try { info = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { info = null; }
  if (info) {
    try { await fill(base, info); return DATA; } catch { info = null; }
  }
  info = await readVersion(base);
  await fill(base, info);
  try { localStorage.setItem(KEY, JSON.stringify(info)); } catch { /* fine */ }
  return DATA;
}

async function fill(base, info) {
  const [list, map, ...bins] = await Promise.all([
    file(base, 'branches.json', info.version).then((r) => r.json()),
    file(base, 'map.json', info.version).then((r) => r.json()),
    ...info.files.filter((f) => f.startsWith('roads/')).map(async (f) => [f, new Uint16Array(await gunzip(await (await file(base, f, info.version)).arrayBuffer()))]),
  ]);
  setData(list, map, Object.fromEntries(bins), info);
}

// Newer list on the site? Download all of it first, then switch on next open.
export async function refreshData(base = 'data/') {
  const info = await readVersion(base);
  if (!DATA.version || info.version === DATA.version.version) return false;
  await Promise.all(info.files.map((f) => file(base, f, info.version)));
  localStorage.setItem(KEY, JSON.stringify(info));
  if (globalThis.caches) {
    const c = await caches.open(CACHE);
    for (const q of await c.keys()) if (!q.url.endsWith(`?v=${encodeURIComponent(info.version)}`) && !q.url.endsWith(`?v=${encodeURIComponent(DATA.version.version)}`)) await c.delete(q);
  }
  return true;
}

export function setData(list, map, bins, info) {
  DATA.regions = list.regions;
  DATA.map = map;
  DATA.version = info;
  const colors = Object.fromEntries(map.regions.map((r) => [r.n, r.c]));
  DATA.color = colors;
  DATA.towns = list.towns.map(([n, r, k, la, lo, first, count, hub], i) => ({ i, n, r: list.regions[r], k, la, lo, first, total: count, hub }));
  DATA.branches = list.branches.map(([id, name, addr, city, zip, county, la, lo, bits, phone = ''], i) => ({ i, id, name, addr, city, zip, county, la, lo, cu: bits & 1, z: bits & 2 ? 60 : 0, approx: !!(bits & 4), phone, t: null, at: 0 }));
  roads.clear();
  const seen = {};
  for (const t of DATA.towns) {
    seen[t.r] = seen[t.r] || 0;
    for (let j = 0; j < t.total; j += 1) { const b = DATA.branches[t.first + j]; b.t = t; b.at = (seen[t.r] += 1); }
    t.z = DATA.branches[t.hub].z;
  }
  for (const r of list.regions) { const t = bins[`roads/${slug(r)}.bin`]; if (t) roads.set(r, { n: Math.sqrt(t.length / 2), t }); }
  const w = bins['roads/towns.bin'];
  wide = w ? { n: Math.sqrt(w.length / 2), t: w } : null;
  // How far each town is from the office, and whether that's past the usual limit.
  for (const t of DATA.towns) { t.mins = townRoad(null, t); t.far = t.mins > SETTINGS.nearMinutes + SETTINGS.giveOrTake; }
  DATA.byId = new Map(DATA.branches.map((b) => [b.id, b]));
  DATA.townByName = new Map(DATA.towns.map((t) => [t.n, t]));
  DATA.ready = true;
}

// Road minutes and miles between two branches. null means the office.
const look = (m, a, b, miles) => m.t[(miles ? m.n * m.n : 0) + a * m.n + b] / 10;
export function road(a, b, miles = false) {
  if (a === b) return 0;
  const ra = a ? a.t.r : b.t.r;
  const rb = b ? b.t.r : a.t.r;
  const m = roads.get(ra);
  if (ra === rb && m) return look(m, a ? a.at : 0, b ? b.at : 0, miles);
  if (wide) return look(wide, a ? a.t.i + 1 : 0, b ? b.t.i + 1 : 0, miles);
  return guess(a, b, miles);
}
// Between towns (their middle branch). null means the office.
export function townRoad(a, b, miles = false) {
  if (a === b) return 0;
  return wide ? look(wide, a ? a.i + 1 : 0, b ? b.i + 1 : 0, miles) : guess(a, b, miles);
}
function guess(a, b, miles) {
  const p = a || { la: SETTINGS.office.lat, lo: SETTINGS.office.lon };
  const q = b || { la: SETTINGS.office.lat, lo: SETTINGS.office.lon };
  const r = Math.PI / 180;
  const h = 7917.6 * Math.asin(Math.sqrt(Math.sin((q.la - p.la) * r / 2) ** 2 + Math.cos(p.la * r) * Math.cos(q.la * r) * Math.sin((q.lo - p.lo) * r / 2) ** 2));
  const d = h * 1.2;
  return miles ? d : Math.max(1, d / (d < 3 ? 20 : d < 25 ? 42 : 55) * 60);
}

// Good places to meet someone who's too far for a normal trip: towns that
// split the drive fairly, without sending either of you far off the way.
export function halfway(b, count = 4) {
  const all = townRoad(null, b.t);
  return DATA.towns.filter((t) => t.total >= 3 && t !== b.t).map((t) => { const you = t.mins; const them = townRoad(t, b.t); return { t, you, them, score: Math.max(you, them) + 0.35 * Math.max(0, you + them - all) - Math.min(4, Math.sqrt(t.total)) }; })
    .sort((x, y) => x.score - y.score).slice(0, count);
}
