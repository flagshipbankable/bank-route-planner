// Turns a list of branches plus road times into the files the app reads.
// Used by refresh.mjs (real data) and make-sample.mjs (made-up data for tests).
import { writeFileSync, mkdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { countyKey, crow, shortPath, townName } from './lib.mjs';

const MAP = JSON.parse(readFileSync(new URL('../data/map.json', import.meta.url)));
const COUNTY = new Map(MAP.counties.map((c) => [countyKey(c.n), c]));
export const regionOf = (b) => {
  if (b.city === 'McCordsville') return 'Hamilton'; // grouped with its neighbors
  if (b.city === 'Converse') return 'Aviary';
  const c = COUNTY.get(countyKey(b.county));
  return c ? c.r : null;
};
export const countyInfo = (name) => COUNTY.get(countyKey(name)) || null;
export const slug = (region) => region.toLowerCase().replace(/^the /, '').replace(/[^a-z]/g, '');

// branches: { id, name, addr, city, zip, county, lat, lon, cu, approx }
// roads(points) → { minutes, miles } full tables for a list of [lat, lon]
export async function build({ branches, roads, office, sources, out, today }) {
  const list = [];
  const lost = [];
  for (const b of branches) {
    const region = regionOf(b);
    const county = countyInfo(b.county);
    if (!region || !county) { lost.push(`${b.name}, ${b.addr}, ${b.city} (${b.county})`); continue; }
    list.push({ ...b, region, county: county.n, ct: county.ct ? 1 : 0, town: townName(b.city, b.zip) });
  }

  // Towns: one per city and region. A name used in two regions gets its county added.
  const groups = new Map();
  for (const b of list) { const k = `${b.town}|${b.region}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); }
  const biggest = new Map();
  for (const [k, bs] of groups) { const n = k.split('|')[0]; if (!biggest.has(n) || groups.get(biggest.get(n)).length < bs.length) biggest.set(n, k); }
  const regions = MAP.regions.map((r) => r.n);
  const towns = [];
  const ordered = [];
  const files = [];
  const roadsDir = `${out}/roads`;
  if (existsSync(roadsDir)) rmSync(roadsDir, { recursive: true });
  mkdirSync(roadsDir, { recursive: true });

  for (const region of regions) {
    const mine = [...groups.entries()].filter(([k]) => k.endsWith(`|${region}`)).sort((a, b) => a[0].localeCompare(b[0]));
    let members = mine.flatMap(([, bs]) => bs);
    if (!members.length) continue;
    const table = await roads([[office.lat, office.lon], ...members.map((b) => [b.lat, b.lon])]);
    const at = new Map(members.map((b, i) => [b, i + 1]));
    const sorted = [];
    for (const [k, bs] of mine) {
      const cost = (i, j) => (table.minutes[at.get(bs[i])][at.get(bs[j])] + table.minutes[at.get(bs[j])][at.get(bs[i])]) / 2;
      const path = shortPath(bs.length, cost).map((i) => bs[i]);
      // The branch closest to all the others stands in for the town.
      let hub = path[0];
      let low = Infinity;
      for (const a of path) { const s = path.reduce((t, b) => t + table.minutes[at.get(a)][at.get(b)], 0); if (s < low) { low = s; hub = a; } }
      const counts = {};
      path.forEach((b) => { counts[b.county] = (counts[b.county] || 0) + 1; });
      const county = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
      const name = k.split('|')[0];
      const first = ordered.length + sorted.length;
      sorted.push(...path);
      towns.push([biggest.get(name) === k ? name : `${name.replace(/ \(.*/, '')} (${county} Co.)`, regions.indexOf(region), county, +hub.lat.toFixed(4), +hub.lon.toFixed(4), first, path.length, first + path.indexOf(hub)]);
    }
    // Road table for the region: office first, then branches in list order.
    const idx = [0, ...sorted.map((b) => at.get(b))];
    const file = `roads/${slug(region)}.bin`;
    writeFileSync(`${out}/${file}`, pack(idx, table));
    files.push(file);
    ordered.push(...sorted);
  }

  // Town to town across the whole state (office first), for days that cross regions.
  const hubs = [[office.lat, office.lon], ...towns.map((t) => { const b = ordered[t[7]]; return [b.lat, b.lon]; })];
  const wide = await roads(hubs);
  writeFileSync(`${out}/roads/towns.bin`, pack(hubs.map((_, i) => i), wide));
  files.push('roads/towns.bin');

  const data = {
    regions,
    towns,
    branches: ordered.map((b) => [b.id, b.name, b.addr, b.city, String(b.zip).slice(0, 5), b.county, +b.lat.toFixed(5), +b.lon.toFixed(5), (b.cu ? 1 : 0) | (b.ct ? 2 : 0) | (b.approx ? 4 : 0), ...(b.phone ? [b.phone] : [])]),
  };
  writeFileSync(`${out}/branches.json`, JSON.stringify(data));
  const version = { version: today, branches: ordered.length, towns: towns.length, creditUnions: ordered.filter((b) => b.cu).length, checkLocation: ordered.filter((b) => b.approx).length, sources, files: ['branches.json', 'map.json', ...files] };
  writeFileSync(`${out}/version.json`, `${JSON.stringify(version, null, 1)}\n`);
  return { data, version, lost, ordered, towns };
}

// Minutes and miles, in tenths, as compact numbers: all minutes, then all miles.
function pack(idx, table) {
  const n = idx.length;
  const buf = new Uint16Array(n * n * 2);
  for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) {
    const m = table.minutes[idx[i]][idx[j]];
    const d = table.miles[idx[i]][idx[j]];
    buf[i * n + j] = Math.min(65535, Math.round((Number.isFinite(m) ? m : 0) * 10));
    buf[n * n + i * n + j] = Math.min(65535, Math.round((Number.isFinite(d) ? d : 0) * 10));
  }
  return gzipSync(Buffer.from(buf.buffer), { level: 9 });
}

// Straight-line stand-in for road times. Only for sample data and tests.
export async function guessRoads(points) {
  const minutes = [];
  const miles = [];
  for (const a of points) {
    const mr = [];
    const dr = [];
    for (const b of points) {
      const h = crow(a, b);
      const d = h * (h > 70 ? 1.13 : h > 4 ? 1.2 : 1.35);
      const speed = d < 3 ? 20 : d < 8 ? 35 : d < 25 ? 43 : d < 50 ? 48 : d < 75 ? 54 : 61;
      dr.push(d);
      mr.push(a === b ? 0 : Math.max(1.5, d / speed * 60));
    }
    minutes.push(mr);
    miles.push(dr);
  }
  return { minutes, miles };
}
