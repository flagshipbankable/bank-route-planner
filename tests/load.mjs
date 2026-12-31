// Loads the sample (or real) bank list for tests.
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { setData } from '../js/data.js';
export function load(which = 'sample') {
  const dir = new URL(which === 'real' ? '../data/' : './sample-data/', import.meta.url).pathname;
  if (!existsSync(`${dir}version.json`)) return false;
  const j = (f) => JSON.parse(readFileSync(dir + f));
  const info = j('version.json');
  const bins = Object.fromEntries(info.files.filter((f) => f.startsWith('roads/')).map((f) => { const b = gunzipSync(readFileSync(dir + f)); return [f, new Uint16Array(b.buffer, b.byteOffset, b.length / 2)]; }));
  setData(j('branches.json'), j('map.json'), bins, info);
  return true;
}
