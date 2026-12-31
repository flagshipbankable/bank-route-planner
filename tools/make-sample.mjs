// Makes a stand-in bank list in tests/sample-data, so the app can be tested
// without the internet. Branch names and streets here are made up.
//   node tools/make-sample.mjs path/to/towns.json
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { build, guessRoads } from './build-data.mjs';
import { SETTINGS } from '../settings.js';

const towns = JSON.parse(readFileSync(process.argv[2]));
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const NAMES = ['First Sample Bank', 'Prairie State Bank', 'Covered Bridge Bank', 'Cardinal Savings', 'Limestone Credit Union', 'Wabash Trust', 'Hoosier Sample Bank', 'Millrace Bank'];
const branches = [];
for (const t of towns) {
  const city = t.n.replace(/ \(.*/, '');
  const spread = Math.min(0.06, 0.008 + Math.sqrt(t.c) * 0.008);
  const zip = { '(downtown)': '46204', '(north)': '46240', '(west)': '46224', '(east)': '46219', '(south)': '46227' }[(t.n.match(/\(.*\)/) || [''])[0]];
  const fw = { '(downtown)': '46802', '(southwest)': '46804', '(north)': '46825', '(east)': '46815' }[(t.n.match(/\(.*\)/) || [''])[0]];
  for (let i = 0; i < t.c; i += 1) {
    const name = NAMES[Math.floor(rnd() * NAMES.length)];
    branches.push({ id: `s${branches.length + 1}`, name, addr: `${100 + Math.floor(rnd() * 3000)} ${['N Main St', 'E Main St', 'State St', 'W Market St', 'S Oak Ave'][Math.floor(rnd() * 5)]}`, city, zip: city === 'Fort Wayne' ? fw : city === 'Indianapolis' ? zip : '47000', county: t.k, lat: t.la + (rnd() - 0.5) * spread, lon: t.lo + (rnd() - 0.5) * spread, cu: name.includes('Credit'), approx: rnd() < 0.01 });
  }
}
const out = new URL('../tests/sample-data', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
copyFileSync(new URL('../data/map.json', import.meta.url).pathname, `${out}/map.json`);
const r = await build({ branches, roads: guessRoads, office: SETTINGS.office, sources: { banks: 'Sample', creditUnions: 'Sample', roads: 'Sample' }, out, today: 'sample-1' });
console.log(r.version.branches, 'branches', r.version.towns, 'towns, left out:', r.lost.length, r.lost.slice(0, 5));
