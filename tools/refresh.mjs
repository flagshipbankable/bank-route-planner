// Rebuilds the bank list and road times. GitHub runs this once a month
// (.github/workflows/refresh-data.yml). Nothing personal goes in or out.
//
//  Banks          FDIC location list (api.fdic.gov), with map locations
//  Credit unions  NCUA quarterly file (ncua.gov), names and addresses only
//  Locations      Census address lookup, exact matches only
//  Road times     OSRM running on the same GitHub machine, with OpenStreetMap roads
//
// If a source is down or looks wrong, the last good list is kept.
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { build } from './build-data.mjs';
import { bankName, cityName, countyKey, creditUnionName, crow, csvCell, parseCsv, parseStreet, sameAddress, streetCase } from './lib.mjs';
import { SETTINGS } from '../settings.js';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = `${ROOT}data`;
const KEEP = `${ROOT}tools/last-good`;
const TMP = process.env.RUNNER_TEMP || '/tmp';
const OSRM = process.env.OSRM_URL || 'http://127.0.0.1:5000';
const CAL = JSON.parse(readFileSync(`${ROOT}tools/calibration.json`));
const FIXES = JSON.parse(readFileSync(`${ROOT}tools/corrections.json`));
const ZIPS = JSON.parse(readFileSync(`${ROOT}tools/in-zips.json`));
const MAP = JSON.parse(readFileSync(`${OUT}/map.json`));
const today = new Date().toISOString().slice(0, 10);
const AGENT = { 'User-Agent': 'bank-route-planner (github.com/flagshipbankable/bank-route-planner)' };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const notes = [];
const say = (t) => { console.log(t); notes.push(t); };
mkdirSync(KEEP, { recursive: true });

async function get(url, opts = {}, tries = 4) {
  for (let i = 1; ; i += 1) {
    try {
      const r = await fetch(url, { ...opts, headers: { ...AGENT, ...(opts.headers || {}) }, signal: AbortSignal.timeout(opts.timeout || 120000) });
      if (r.ok) return r;
      if (r.status === 404) return null;
      throw new Error(`${r.status} from ${new URL(url).host}`);
    } catch (e) { if (i >= tries) throw e; console.log(`  retry ${i}: ${e.message}`); await wait(4000 * i); }
  }
}

// ---- Banks

async function banks() {
  const fields = 'NAME,OFFNAME,ADDRESS,CITY,ZIP,COUNTY,LATITUDE,LONGITUDE,SERVTYPE,SERVTYPE_DESC,UNINUM,CERT';
  const url = `https://api.fdic.gov/banks/locations?filters=${encodeURIComponent('STALP:IN')}&fields=${fields}&limit=10000&format=json`;
  const j = await (await get(url)).json();
  const rows = j.data.map((x) => x.data);
  // 11 and 12 are staffed, full-service branches. Drive-throughs, mobile and online-only offices are left out.
  const full = rows.filter((r) => /^full service/i.test(r.SERVTYPE_DESC || '') && !/cyber/i.test(r.SERVTYPE_DESC || ''));
  say(`FDIC: ${rows.length} locations, ${full.length} full service (${j.meta.index.name})`);
  if (full.length < 1000) throw new Error('FDIC list looks too short');
  return { asOf: (j.meta.index.createTimestamp || today).slice(0, 10), rows: full.map((r) => ({
    id: `f${r.UNINUM || r.ID}`, name: bankName(r.NAME), addr: streetCase(r.ADDRESS), city: cityName(r.CITY), zip: String(r.ZIP), county: r.COUNTY, lat: Number(r.LATITUDE) || 0, lon: Number(r.LONGITUDE) || 0 })) };
}

// ---- Credit unions

const phone = (t) => { const d = String(t || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : ''; };

async function creditUnions() {
  const now = new Date();
  for (let back = 0; back < 6; back += 1) {
    const q = new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3 - 1 - back * 3 + 0, 1));
    const ym = `${q.getUTCFullYear()}-${String(q.getUTCMonth() + 1).padStart(2, '0')}`;
    const r = await get(`https://ncua.gov/files/publications/analysis/call-report-data-${ym}.zip`);
    if (!r) { console.log(`  NCUA ${ym}: not out yet`); continue; }
    const zip = `${TMP}/ncua.zip`;
    writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
    const names = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).split('\n');
    const file = names.find((n) => /credit union branch information/i.test(n));
    if (!file) throw new Error('NCUA file has no branch list');
    const rows = parseCsv(execFileSync('unzip', ['-p', zip, file], { encoding: 'latin1', maxBuffer: 1 << 28 }));
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const col = (n) => { const i = head.indexOf(n.toLowerCase()); if (i < 0) throw new Error(`NCUA file is missing ${n}`); return i; };
    const c = { num: col('CU_NUMBER'), site: col('SiteId'), name: col('CU_NAME'), type: col('SiteTypeName'), addr: col('PhysicalAddressLine1'), city: col('PhysicalAddressCity'), state: col('PhysicalAddressStateCode'), zip: col('PhysicalAddressPostalCode'), county: head.findIndex((h) => h.startsWith('physicaladdresscountyname')), phone: head.indexOf('phonenumber'), open: head.indexOf('memberservices'), drive: head.indexOf('drivethru'), hours: head.indexOf('hoursofoperation'), atm: head.indexOf('atm'), main: head.indexOf('mainoffice') };
    const every = rows.slice(1).filter((x) => (x[c.state] || '').trim() === 'IN');
    // Some sites are only backup or back offices. A credit union's own "no member
    // services" answer isn't enough by itself, because some answer "no" for every
    // branch they have. So a site is left out only when something else agrees.
    const at = (x, i) => (i < 0 ? '' : String(x[i] || '').trim());
    const yes = (x, i) => /^(1|yes|y|true)$/i.test(at(x, i));
    const place = (x) => at(x, c.addr).toLowerCase().replace(/[.,]/g, '').split(/\s+/).slice(0, 3).join(' ') + at(x, c.zip).slice(0, 5);
    const sharing = new Map();
    every.forEach((x) => { const k = place(x); if (!sharing.has(k)) sharing.set(k, new Set()); sharing.get(k).add(x[c.num]); });
    const answersYes = new Set(every.filter((x) => yes(x, c.open)).map((x) => x[c.num]));
    const backOffice = (x) => c.open >= 0 && !yes(x, c.open)
      && (sharing.get(place(x)).size >= 4 || (answersYes.has(x[c.num]) && !yes(x, c.drive) && !at(x, c.hours)));
    const mine = every.filter((x) => !backOffice(x));
    every.filter((x) => c.open >= 0 && !yes(x, c.open)).forEach((x) => console.log(`  ${backOffice(x) ? 'left out' : 'kept    '}: ${x[c.name]} | ${x[c.addr]}, ${x[c.city]} | type ${at(x, c.type)} | main ${at(x, c.main)} | atm ${at(x, c.atm)} | drive ${at(x, c.drive)} | hours ${at(x, c.hours).slice(0, 40)}`));
    console.log(`  left out ${every.length - mine.length} back-office sites`);
    const types = {};
    mine.forEach((x) => { types[x[c.type]] = (types[x[c.type]] || 0) + 1; });
    say(`NCUA ${ym}: ${mine.length} Indiana sites ${JSON.stringify(types)}`);
    if (mine.length < 200) throw new Error('NCUA list looks too short');
    const seen = new Set();
    const list = [];
    for (const x of mine) {
      if (!/^\s*\d/.test(x[c.addr]) ) continue;
      const b = { id: `c${x[c.num].trim()}-${x[c.site].trim()}`, name: creditUnionName(x[c.name]), addr: streetCase(x[c.addr]), city: cityName(x[c.city]), zip: x[c.zip].trim(), county: c.county < 0 ? '' : x[c.county].trim(), lat: 0, lon: 0, cu: true, phone: c.phone < 0 ? '' : phone(x[c.phone]) };
      const key = `${b.name}|${b.addr}|${b.zip.slice(0, 5)}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(b);
    }
    return { asOf: ym, rows: list };
  }
  throw new Error('No NCUA file found');
}

// ---- Locations for branches that come without one

async function locate(list) {
  const cacheFile = `${KEEP}/located.json`;
  const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile)) : {};
  const key = (b) => `${b.addr}|${b.city}|${b.zip.slice(0, 5)}`.toLowerCase();
  const ask = list.filter((b) => !cache[key(b)]);
  let wrong = 0;
  for (let i = 0; i < ask.length; i += 900) {
    const part = ask.slice(i, i + 900);
    const form = new FormData();
    form.append('benchmark', 'Public_AR_Current');
    form.append('addressFile', new Blob([part.map((b, n) => [n, b.addr, b.city, 'IN', b.zip.slice(0, 5)].map(csvCell).join(',')).join('\n')], { type: 'text/csv' }), 'addresses.csv');
    const r = await get('https://geocoding.geo.census.gov/geocoder/locations/addressbatch', { method: 'POST', body: form, timeout: 600000 });
    for (const row of parseCsv(await r.text())) {
      const b = part[Number(row[0])];
      if (!b) continue;
      const hit = row[2] === 'Match' && row[5];
      const good = hit && sameAddress(b.addr, row[4], row[4].trim().endsWith(b.zip.slice(0, 5)));
      if (hit && !good) { wrong += 1; console.log(`  refused: ${b.addr}, ${b.city} → ${row[4]}`); }
      if (good) { const [lon, lat] = row[5].split(',').map(Number); cache[key(b)] = [lat, lon]; }
    }
  }
  await fromMap(list.filter((b) => !cache[key(b)]), (b, p) => { cache[key(b)] = p; });
  writeFileSync(cacheFile, JSON.stringify(cache));
  let missing = 0;
  for (const b of list) { const p = cache[key(b)]; if (p) [b.lat, b.lon] = p; else missing += 1; }
  say(`Census lookup: ${list.length - missing} of ${list.length} placed exactly, ${wrong} wrong answers refused, ${missing} marked "check location"`);
}

// Second try: OpenStreetMap's own addresses and banks, near the right ZIP code.
async function fromMap(list, found) {
  const file = process.env.OSM_ADDRESSES;
  if (!file || !existsSync(file) || !list.length) return;
  const wanted = new Map();
  for (const b of list) { const n = parseStreet(b.addr).number; if (!wanted.has(n)) wanted.set(n, []); wanted.get(n).push(b); }
  const best = new Map();
  const firstPoint = (c) => { let p = c; while (Array.isArray(p[0])) [p] = p; return p; };
  for await (const line of createInterface({ input: createReadStream(file) })) {
    const m = line.match(/"addr:housenumber":"(\d+)[^"]*"/);
    if (!m || !wanted.has(m[1])) continue;
    const f = JSON.parse(line.replace(/^\u001e/, ''));
    const street = f.properties['addr:street'];
    if (!street) continue;
    const [lon, lat] = firstPoint(f.geometry.coordinates);
    for (const b of wanted.get(m[1])) {
      const z = ZIPS[b.zip.slice(0, 5)];
      const zip = (f.properties['addr:postcode'] || '').slice(0, 5);
      const away = z ? crow(z, [lat, lon]) : 99;
      if (away > 9 || (zip && zip !== b.zip.slice(0, 5) && away > 4)) continue;
      if (!sameAddress(b.addr, `${m[1]} ${street}`, zip === b.zip.slice(0, 5))) continue;
      if (!best.has(b) || best.get(b).away > away) best.set(b, { away, lat, lon });
    }
  }
  for (const [b, p] of best) found(b, [p.lat, p.lon]);
  say(`OpenStreetMap addresses: placed ${best.size} more`);
}

// ---- Road times

async function osrmTable(points) {
  const n = points.length;
  const minutes = Array.from({ length: n }, () => new Float64Array(n));
  const miles = Array.from({ length: n }, () => new Float64Array(n));
  const STEP = 90;
  const xy = (p) => `${p[1].toFixed(5)},${p[0].toFixed(5)}`;
  let gaps = 0;
  for (let i = 0; i < n; i += STEP) for (let j = 0; j < n; j += STEP) {
    const from = points.slice(i, i + STEP);
    const to = points.slice(j, j + STEP);
    const url = `${OSRM}/table/v1/driving/${[...from, ...to].map(xy).join(';')}?annotations=duration,distance&sources=${from.map((_, k) => k).join(';')}&destinations=${to.map((_, k) => k + from.length).join(';')}`;
    const r = await (await get(url)).json();
    if (r.code !== 'Ok') throw new Error(`Road times: ${r.code} ${r.message || ''}`);
    for (let a = 0; a < from.length; a += 1) for (let b = 0; b < to.length; b += 1) {
      const s = r.durations[a][b];
      if (s === null) gaps += 1;
      const d = (r.distances[a][b] || 0) / 1609.344;
      miles[i + a][j + b] = d;
      minutes[i + a][j + b] = i + a === j + b ? 0 : tune(s === null ? d * 1.5 : s / 60, d);
    }
  }
  if (gaps) console.log(`  ${gaps} pairs without a road between them`);
  return { minutes, miles };
}
// Small correction so the times line up with what Google and Apple Maps say
// (see tools/reference-drives.json).
const tune = (min, mi) => Math.max(0.5, CAL.base + min * CAL.perMinute + Math.min(mi, CAL.slowMiles) * CAL.perSlowMile);

async function checkRoads() {
  const refs = JSON.parse(readFileSync(`${ROOT}tools/reference-drives.json`));
  const o = [SETTINGS.office.lat, SETTINGS.office.lon];
  let sum = 0;
  let sumMi = 0;
  const lines = [];
  const raw = [];
  for (const d of refs.drives) {
    const pts = [d.from || o, ...d.stops];
    let min = 0;
    let mi = 0;
    let rawMin = 0;
    for (let i = 1; i < pts.length; i += 1) {
      const r = await (await get(`${OSRM}/route/v1/driving/${pts[i - 1][1]},${pts[i - 1][0]};${pts[i][1]},${pts[i][0]}?overview=false`)).json();
      const m = r.routes[0].distance / 1609.344;
      rawMin += r.routes[0].duration / 60;
      min += tune(r.routes[0].duration / 60, m);
      mi += m;
    }
    const miss = Math.abs(min - d.minutes) / d.minutes;
    sum += miss;
    sumMi += Math.abs(mi - d.miles) / d.miles;
    raw.push({ name: d.name, raw: +rawMin.toFixed(1), mi: +mi.toFixed(1), legs: pts.length - 1, want: d.minutes });
    lines.push(`  ${d.name.padEnd(34)} ${String(d.minutes).padStart(4)} min ${String(d.miles).padStart(6)} mi | ours ${min.toFixed(0).padStart(4)} min ${mi.toFixed(1).padStart(6)} mi | ${(miss * 100).toFixed(1)}%`);
  }
  const n = refs.drives.length;
  const fresh = refs.drives.map((d, i) => (d.fresh ? Number(lines[i].match(/([\d.]+)%$/)[1]) : null)).filter((x) => x !== null);
  if (fresh.length) say(`On ${fresh.length} drives never used for tuning: off by ${(fresh.reduce((a, x) => a + x, 0) / fresh.length).toFixed(1)}% on time`);
  say(`Road times against ${n} Google and Apple Maps drives: off by ${(sum / n * 100).toFixed(1)}% on time, ${(sumMi / n * 100).toFixed(1)}% on miles`);
  console.log(lines.join('\n'));
  console.log(`RAW ${JSON.stringify(raw)}`);
  return { time: +(sum / n * 100).toFixed(1), miles: +(sumMi / n * 100).toFixed(1), drives: n };
}

// ---- Put it together

async function keepLast(name, make) {
  const file = `${KEEP}/${name}.json`;
  try {
    const fresh = await make();
    const old = existsSync(file) ? JSON.parse(readFileSync(file)) : null;
    if (old && fresh.rows.length < old.rows.length * 0.9) throw new Error(`only ${fresh.rows.length} now, ${old.rows.length} last time`);
    writeFileSync(file, JSON.stringify(fresh));
    return fresh;
  } catch (e) {
    if (!existsSync(file)) throw e;
    say(`::warning::${name}: ${e.message}. Kept the last good list.`);
    return JSON.parse(readFileSync(file));
  }
}

const accuracy = await checkRoads();
if (process.argv.includes('--roads-only')) process.exit(0);
const f = await keepLast('banks', banks);
const c = await keepLast('credit-unions', creditUnions);
const once = new Set();
const isNew = (b) => { const k = `${b.name}|${b.addr}|${b.zip.slice(0, 5)}`.toLowerCase(); if (once.has(k)) return false; once.add(k); return true; };
let all = [...f.rows, ...c.rows].filter(isNew).filter((b) => !(FIXES.remove || []).includes(b.id));
for (const b of all) Object.assign(b, (FIXES.change || {})[b.id] || {});
all = all.concat(FIXES.add || []);
const inIndiana = (b) => b.lat > 37.7 && b.lat < 41.8 && b.lon > -88.2 && b.lon < -84.7;
await locate(all.filter((b) => !inIndiana(b)));
// County from the map, not the source, so every branch lands in the right region.
const rings = MAP.counties.map((k) => ({ n: k.n, ring: k.d.slice(1, -1).split('L').map((s) => s.split(' ').map(Number)) }));
const inside = (x, y, r) => { let hit = false; for (let i = 0, j = r.length - 1; i < r.length; j = i, i += 1) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit; return hit; };
const known = new Set(MAP.counties.map((k) => countyKey(k.n)));
for (const b of all) {
  if (!inIndiana(b)) {
    // Not placed: use the middle of the town's other branches, or the ZIP code.
    const near = all.filter((x) => x.city === b.city && inIndiana(x) && !x.approx);
    const z = ZIPS[b.zip.slice(0, 5)];
    if (near.length) { b.lat = near.reduce((s, x) => s + x.lat, 0) / near.length; b.lon = near.reduce((s, x) => s + x.lon, 0) / near.length; } else if (z) [b.lat, b.lon] = z;
    b.approx = true;
  }
  if (!known.has(countyKey(b.county))) {
    const hit = rings.find((k) => inside((b.lon + MAP.west) * MAP.kx, (MAP.north - b.lat) * MAP.ky, k.ring));
    if (hit) b.county = hit.n;
  }
}
all = all.filter((b) => inIndiana(b));
const r = await build({ branches: all, roads: osrmTable, office: SETTINGS.office, out: OUT, today: `${today}-${process.env.GITHUB_RUN_NUMBER || '0'}`, sources: { banks: f.asOf, creditUnions: c.asOf, roads: 'OpenStreetMap', accuracy } });
say(`Ready: ${r.version.branches} branches (${r.version.creditUnions} credit union), ${r.version.towns} towns. Left out: ${r.lost.length}`);
r.lost.slice(0, 20).forEach((l) => console.log(`  left out: ${l}`));
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, notes.map((n) => `- ${n}`).join('\n'));
