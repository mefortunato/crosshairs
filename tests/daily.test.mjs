import test from 'node:test';
import assert from 'node:assert/strict';
import { puzzleFor, domainsFor, dayIndex, practiceTarget, rng } from '../public/js/daily.js';
import { CORE, parseChart } from '../public/js/domains.js';
import { read } from './load.mjs';
const pool = read('targets');

test('the same date always gives the same puzzle', () => {
  for (const d of [0, 1, 17, 400, 2000]) assert.deepEqual(puzzleFor(d, pool), puzzleFor(d, structuredClone(pool)));
});
test('puzzle 1 is pinned: changing the generator or the pool is a deliberate act', () => {
  assert.deepEqual(puzzleFor(0, pool), [{"id":"countries:life:fert","target":[84,1.5]},{"id":"buildings:year:height","target":[2013,330]},{"id":"cities:lat:pop","target":[57,98000]},{"id":"tv:year:episodes","target":[2023,19]},{"id":"films:year:gross","target":[1972,150000000]}]);
});
test('the day follows the local calendar, not UTC, and survives clock changes', () => {
  assert.equal(dayIndex(new Date(2026, 11, 28, 0, 0, 1)), 0);
  assert.equal(dayIndex(new Date(2026, 11, 28, 23, 59, 59)), 0);
  assert.equal(dayIndex(new Date(2026, 11, 29)), 1);
  for (let i = 0; i < 800; i++) assert.equal(dayIndex(new Date(2026, 11, 28 + i, 3)), i);
});
test('five different domains a day, three of them core', () => {
  for (let d = 0; d < 1000; d++) { const s = domainsFor(d); assert.equal(new Set(s).size, 5); assert.equal(s.filter((x) => CORE.includes(x)).length, 3); }
});
test('practice never serves a daily target', () => {
  const r = rng('p');
  for (let i = 0; i < 2000; i++) { const p = practiceTarget(pool, null, r); assert.ok(!pool[p.id].daily.some((t) => String(t) === String(p.target)), p.id); assert.ok(parseChart(p.id).x); }
});
