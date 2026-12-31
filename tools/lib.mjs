// Small helpers for building the bank list. Nothing here touches the network,
// so everything can be tested (see tests/).

// ---- Names

const LEGAL = /(,\s*|\s+)(national association|n\.?\s?a\.?|association|incorporated|inc\.?|co\.?|f\.?s\.?b\.?|ssb)\s*$/i;
const NICE = [
  [/^jpmorgan chase/i, 'Chase'], [/^fifth third/i, 'Fifth Third Bank'], [/^pnc bank/i, 'PNC Bank'],
  [/^the huntington/i, 'Huntington Bank'], [/^huntington national/i, 'Huntington Bank'],
  [/^bmo /i, 'BMO'], [/^bank of america/i, 'Bank of America'], [/^wells fargo/i, 'Wells Fargo'],
  [/^u\.?\s?s\.? bank/i, 'U.S. Bank'], [/^regions bank/i, 'Regions Bank'], [/^keybank/i, 'KeyBank'],
  [/^old national/i, 'Old National Bank'], [/^first merchants/i, 'First Merchants'],
  [/^star financial/i, 'STAR Financial'], [/^greenfield banking/i, 'GBC Bank'],
  [/^first financial bank/i, 'First Financial Bank'], [/^the farmers bank/i, 'Farmers Bank'],
];
export function bankName(legal) {
  const raw = String(legal || '').replace(/\s+/g, ' ').trim();
  for (const [test, nice] of NICE) if (test.test(raw)) return nice;
  let name = raw;
  while (LEGAL.test(name)) name = name.replace(LEGAL, '');
  return name.replace(/^the /i, '').replace(/ savings and loan$/i, ' Savings & Loan').replace(/,\s*indiana$/i, '').replace(/ (and|&) trust( company)?$/i, ' & Trust').replace(/,\s*$/, '').trim();
}

const KEEP_UPPER = new Set(['FORUM', 'KEMBA', 'TLCU', 'INOVA', 'IU', 'USA', 'AAA', 'UAW', 'IBEW', 'GE', 'GM', 'IMCU', 'TCU', 'NIPSCO', 'STAR', 'BMO', 'PNC', 'MECU', 'KCT', 'ABC', 'IUPUI', 'NW', 'NE', 'SE', 'SW', 'US']);
const STREET = new Set(['ST', 'DR', 'RD', 'LN', 'CT', 'PL', 'SQ', 'TRL', 'BLVD', 'PKWY', 'HWY', 'PLZ']);
const LOWER = new Set(['of', 'and', 'the', 'at', 'for']);
export function titleCase(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().split(' ').map((w, i) => {
    const bare = w.replace(/[^A-Za-z]/g, '');
    if (KEEP_UPPER.has(bare.toUpperCase()) && bare.length) return w.toUpperCase();
    if (/^([A-Za-z]\.){2,}$/.test(w)) return w.toUpperCase();
    if (/^\d+(st|nd|rd|th)$/i.test(w)) return w.toLowerCase();
    if (/^mt$/i.test(w)) return 'Mt';
    if (/^[A-Z&.]{2,3}$/.test(w) && !/[AEIOUY]/.test(bare) && !STREET.has(bare)) return w;
    const low = w.toLowerCase();
    if (i && LOWER.has(low)) return low;
    return low.replace(/^([^a-z]*)([a-z])/, (_, a, b) => a + b.toUpperCase()).replace(/([-/'(])([a-z])/g, (m, a, b) => (a === "'" ? m : a + b.toUpperCase())).replace(/^Mc([a-z])/, (_, b) => `Mc${b.toUpperCase()}`);
  }).join(' ');
}
export function creditUnionName(name) {
  const n = titleCase(name).replace(/ (Federal )?Credit Union$/i, '').replace(/ Fcu$/i, '').replace(/^Three Rivers$/, '3Rivers').replace(/^Profed$/, 'ProFed').replace(/^Communitywide$/, 'CommunityWide').trim();
  if (/credit union/i.test(n)) return n;
  return `${n} Credit Union`;
}

export function streetCase(text) {
  const t = String(text || '').replace(/\s+/g, ' ').replace(/[.,]\s*$/, '').trim();
  const cased = t === t.toUpperCase() ? titleCase(t) : t;
  return cased.replace(/\b(\d+)(ST|ND|RD|TH)\b/gi, (_, a, b) => a + b.toLowerCase())
    .replace(/\b(RD|DR|ST|AVE|BLVD|LN|CT|PKWY)$/, (w) => w[0] + w.slice(1).toLowerCase()).replace(/(?<=\s)([a-z])(?=[a-z']*(\s|$))/g, (w) => w.toUpperCase())
    .replace(/\bUs\b/g, 'US').replace(/\b(Street)\b/g, 'St').replace(/\b(Avenue)\b/g, 'Ave').replace(/\b(Road)\b/g, 'Rd')
    .replace(/\b(Drive)\b/g, 'Dr').replace(/\b(Boulevard)\b/g, 'Blvd').replace(/\b(Highway)\b/g, 'Hwy').replace(/\b(Parkway)\b/g, 'Pkwy').replace(/\b(Lane)\b/g, 'Ln')
    .replace(/^(\d+)\s+(North|South|East|West)\s+(?=\S)/i, (_, n, d) => `${n} ${d[0].toUpperCase()} `);
}

// ---- Towns

const CITY = { 'mc cordsville': 'McCordsville', mccordsville: 'McCordsville', laporte: 'La Porte', demotte: 'De Motte', 'st. john': 'Saint John', 'st john': 'Saint John',
  'st. meinrad': 'Saint Meinrad', 'ft wayne': 'Fort Wayne', 'ft. wayne': 'Fort Wayne', lagrange: 'LaGrange', 'la grange': 'LaGrange', lapaz: 'La Paz', laotto: 'LaOtto', lacrosse: 'La Crosse', 'mount vernon': 'Mt Vernon', 'mt. vernon': 'Mt Vernon', 'n manchester': 'North Manchester', 'n vernon': 'North Vernon', indpls: 'Indianapolis', dekalb: 'DeKalb' };
export function cityName(city) {
  const c = String(city || '').replace(/\s+/g, ' ').trim();
  return CITY[c.toLowerCase()] || (c === c.toUpperCase() || c === c.toLowerCase() ? titleCase(c) : c);
}
export const countyKey = (c) => String(c || '').toLowerCase().replace(/ county$/, '').replace(/^saint /, 'st').replace(/[^a-z]/g, '').replace(/^stjoseph$/, 'stjoseph');

// The two biggest cities are too large to plan as one town, so they're split by ZIP code.
const AREAS = {
  Indianapolis: { downtown: [46202, 46204, 46225, 46282, 46201], north: [46220, 46240, 46250, 46256, 46260, 46205, 46208, 46280, 46290], west: [46254, 46268, 46278, 46222, 46224, 46214, 46241, 46228, 46231, 46234], east: [46216, 46226, 46235, 46236, 46218, 46219, 46229, 46239], south: [46217, 46227, 46237, 46259, 46221, 46203] },
  'Fort Wayne': { downtown: [46802, 46808, 46803, 46807], southwest: [46804, 46809, 46814, 46819], north: [46825, 46818, 46845], east: [46805, 46835, 46815, 46806, 46816, 46774] },
};
export function townName(city, zip) {
  const area = AREAS[city];
  if (!area) return city;
  const z = Number(String(zip).slice(0, 5));
  for (const [label, zips] of Object.entries(area)) if (zips.includes(z)) return `${city} (${label})`;
  return `${city} (downtown)`;
}

// ---- Address matching
// The free Census lookup sometimes answers with a different address (1234 N
// State St came back as 1234 S State St, two miles away). An answer only
// counts if the house number, the direction and the street name all agree.

const SUFFIX = { street: 'st', st: 'st', avenue: 'ave', ave: 'ave', av: 'ave', road: 'rd', rd: 'rd', drive: 'dr', dr: 'dr', boulevard: 'blvd', blvd: 'blvd', lane: 'ln', ln: 'ln', highway: 'hwy', hwy: 'hwy', parkway: 'pkwy', pkwy: 'pkwy', court: 'ct', ct: 'ct', circle: 'cir', cir: 'cir', place: 'pl', pl: 'pl', way: 'way', plaza: 'plz', plz: 'plz', trail: 'trl', trl: 'trl', pike: 'pike', square: 'sq', sq: 'sq', terrace: 'ter', ter: 'ter' };
const DIR = { n: 'n', north: 'n', s: 's', south: 's', e: 'e', east: 'e', w: 'w', west: 'w', ne: 'ne', northeast: 'ne', nw: 'nw', northwest: 'nw', se: 'se', southeast: 'se', sw: 'sw', southwest: 'sw' };
const ORD = { first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', sixth: '6th', seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th' };
export function parseStreet(line) {
  const words = String(line || '').toLowerCase().replace(/['’]/g, '').replace(/[.,#]/g, ' ').replace(/\b(suite|ste|unit|apt|rm|room|po box|p o box)\b.*$/, ' ').replace(/\b(county|co) (road|rd)\b/g, 'cr').replace(/\bdr (?=martin luther)/, '').replace(/\btheatre\b/g, 'theater').replace(/\blincoln way\b/g, 'lincolnway')
    .replace(/\b(state road|state rd|state route|state highway|state hwy|sr|in-?)(?=\s*\d)/g, 'in ').replace(/\b(us highway|us hwy|us route|u s|us-?)(?=\s*\d)/g, 'us ').replace(/\s+/g, ' ').trim().split(' ');
  const number = /^\d/.test(words[0] || '') ? words.shift().replace(/\D.*$/, '') : '';
  let pre = '';
  let post = '';
  if (words.length > 1 && DIR[words[0]]) pre = DIR[words.shift()];
  if (words.length > 1 && DIR[words[words.length - 1]]) post = DIR[words.pop()];
  let suffix = '';
  if (words.length > 1 && SUFFIX[words[words.length - 1]]) suffix = SUFFIX[words.pop()];
  return { number, dir: pre || post, name: words.map((w) => ORD[w] || w).join(''), suffix };
}
export function sameAddress(asked, matched, sameZip = false) {
  const a = parseStreet(asked);
  const b = parseStreet(String(matched).split(',')[0]);
  if (!a.number || a.number !== b.number || a.name !== b.name) return false;
  // A street the lookup lists with no direction at all is fine in the same ZIP
  // code. The opposite direction, or one that wasn't asked for, never is.
  if (a.dir !== b.dir && !(a.dir && !b.dir && sameZip)) return false;
  return !a.suffix || !b.suffix || a.suffix === b.suffix;
}

// ---- Distance and order

export function crow(a, b) {
  const p = Math.PI / 180;
  const d = Math.sin((b[0] - a[0]) * p / 2) ** 2 + Math.cos(a[0] * p) * Math.cos(b[0] * p) * Math.sin((b[1] - a[1]) * p / 2) ** 2;
  return 7917.6 * Math.asin(Math.sqrt(d));
}

// A short path through every point: nearest neighbor from each start, then
// untangled (2-opt) until nothing improves.
export function shortPath(n, cost) {
  if (n < 3) return Array.from({ length: n }, (_, i) => i);
  let best = null;
  let bestCost = Infinity;
  const length = (o) => { let s = 0; for (let i = 1; i < o.length; i += 1) s += cost(o[i - 1], o[i]); return s; };
  for (let start = 0; start < Math.min(n, 12); start += 1) {
    const left = new Set(Array.from({ length: n }, (_, i) => i));
    let at = start;
    const order = [at];
    left.delete(at);
    while (left.size) { let next = -1; let d = Infinity; for (const j of left) { const c = cost(at, j); if (c < d) { d = c; next = j; } } order.push(next); left.delete(next); at = next; }
    let improved = true;
    let rounds = 0;
    while (improved && rounds < 30) {
      improved = false;
      rounds += 1;
      for (let i = 0; i < n - 1; i += 1) for (let j = i + 1; j < n; j += 1) {
        const now = (i ? cost(order[i - 1], order[i]) : 0) + (j < n - 1 ? cost(order[j], order[j + 1]) : 0);
        const then = (i ? cost(order[i - 1], order[j]) : 0) + (j < n - 1 ? cost(order[i], order[j + 1]) : 0);
        if (then < now - 1e-9) { let a = i; let b = j; while (a < b) { [order[a], order[b]] = [order[b], order[a]]; a += 1; b -= 1; } improved = true; }
      }
    }
    const c = length(order);
    if (c < bestCost) { bestCost = c; best = order.slice(); }
  }
  return best;
}

// ---- Text files

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false; } else cell += c; continue; }
    if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
export const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
