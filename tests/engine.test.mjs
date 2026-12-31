import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
import { DATA, road, townRoad, halfway } from '../js/data.js';
import { SETTINGS } from '../settings.js';
import { planner, walk, fitsDay, expand, orderTowns, bestSpot } from '../js/engine.js';
import { holidays, clock, addMonths, isWorkday, officeNow, addDays } from '../js/dates.js';

const pool = (r, due = {}) => DATA.towns.filter((t) => t.r === r).map((t) => ({ t, ix: Array.from({ length: t.total }, (_, i) => i), due: due[t.n] || [] }));

for (const which of ['sample', 'real']) {
  test(`${which} data: every region, several workdays`, { skip: !load(which) }, () => {
    load(which);
    for (const region of DATA.regions) for (const o of [{ leave: 510, back: 1020 }, { leave: 420, back: 1080 }, { leave: 390, back: 1140 }]) {
      const started = performance.now();
      const p = planner(pool(region), o);
      p.ensure(3);
      const ms = performance.now() - started;
      assert.ok(ms < 4000, `${region} took ${ms} ms`);
      if (o.leave === 420) p.ensure(99);
      const used = new Set();
      for (const a of p.out) {
        const w = walk(a.stops, o.leave);
        assert.ok(fitsDay(w, o), `${region} route runs over`);
        assert.equal(a.stops.length, a.n);
        a.stops.forEach((s, i) => {
          assert.ok(!used.has(s.b.id), `${region} repeats a branch`);
          used.add(s.b.id);
          const local = w.at[i] - s.b.z;
          assert.ok(local >= 539.9 && local <= 1005.1, `${region} visit at ${clock(local)} local`);
          if (i) assert.ok(w.at[i] > w.at[i - 1]);
        });
      }
    }
  });
}
test('Central Time branches open an hour later on the office clock', () => {
  load('sample');
  const b = DATA.branches.find((x) => x.t.n === 'Valparaiso');
  assert.equal(b.z, 60);
  const w = walk([{ b }], 390);
  assert.equal(clock(w.at[0] - b.z), '9:00\u00a0AM');
  assert.equal(clock(w.at[0]), '10:00\u00a0AM');
});
test('a due partner is always in the branches picked', () => {
  load('sample');
  const t = DATA.towns.filter((x) => x.r === 'Aviary').sort((a, b) => b.total - a.total)[0];
  const p = planner(pool('Aviary', { [t.n]: [t.total - 1] }), { leave: 510, back: 1020 });
  const a = p.ensure(3).find((r) => r.r.some((y) => y.x.t === t));
  assert.ok(a.stops.some((s) => s.b.i === t.first + t.total - 1));
});
test('the 2-hour line, with give or take', () => {
  load('sample');
  const line = SETTINGS.nearMinutes + SETTINGS.giveOrTake;
  for (const t of DATA.towns) assert.equal(t.far, townRoad(null, t) > line);
  const far = DATA.towns.filter((t) => t.far);
  assert.ok(far.some((t) => t.n === 'Evansville') && !far.some((t) => t.n === 'Terre Haute'));
});
test('halfway towns split the drive', () => {
  load('sample');
  const b = DATA.branches.find((x) => x.t.n === 'Evansville');
  const all = townRoad(null, b.t);
  const spots = halfway(b);
  assert.equal(spots.length, 4);
  for (const s of spots) assert.ok(Math.max(s.you, s.them) < all * 0.75, `${s.t.n} isn’t between`);
});
test('a set meeting time is kept, and missing it is noticed', () => {
  load('sample');
  const bs = DATA.branches.filter((x) => x.t.n === 'Marion').slice(0, 3);
  const w = walk([{ b: bs[0] }, { b: bs[1], len: 60, time: 660 }, { b: bs[2] }], 510);
  assert.equal(w.at[1], 660);
  assert.ok(w.at[2] >= 720 && !w.missed.length);
  assert.equal(walk([{ b: bs[0] }, { b: bs[1], time: 545 }], 510).missed.length, 1);
  const c = DATA.branches.find((x) => x.t.n === 'Valparaiso');
  assert.equal(walk([{ b: c, time: 660 }], 390).at[0], 720);
});
test('town order and best spot', () => {
  load('sample');
  const r = orderTowns(pool('Aviary').slice(0, 5).map((x) => ({ x, k: 1 })));
  assert.equal(r.length, 5);
  const stops = expand(r);
  const extra = DATA.branches.find((b) => b.t === r[2].x.t && !stops.some((s) => s.b === b)) || DATA.branches[0];
  const s = bestSpot(stops, extra);
  assert.ok(s.at >= 0 && s.at <= 5 && s.extra >= 0);
  assert.equal(road(stops[0].b, stops[0].b), 0);
});
test('bank holidays match the Federal Reserve list for 2027', () => {
  assert.deepEqual(Object.keys(holidays(2027)).sort(), ['2027-01-01', '2027-01-18', '2027-02-15', '2027-05-31', '2027-06-19', '2027-07-05', '2027-09-06', '2027-10-11', '2027-11-11', '2027-11-25', '2027-12-25']);
  assert.deepEqual(Object.keys(holidays(2026)).sort(), ['2026-01-01', '2026-01-19', '2026-02-16', '2026-05-25', '2026-06-19', '2026-07-04', '2026-09-07', '2026-10-12', '2026-11-11', '2026-11-26', '2026-12-25']);
  assert.ok(isWorkday('2027-06-18') && isWorkday('2027-12-24') && !isWorkday('2027-07-05'));
});
test('dates', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2026-11-30', 3), '2027-02-28');
  assert.equal(addDays('2027-03-13', 1), '2027-03-14');
  assert.deepEqual(officeNow(new Date('2027-01-12T13:30:00Z')), { date: '2027-01-12', minutes: 510 });
  assert.deepEqual(officeNow(new Date('2027-07-12T03:59:00Z')), { date: '2027-07-11', minutes: 1439 });
});
