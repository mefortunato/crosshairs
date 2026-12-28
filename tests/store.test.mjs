import test from 'node:test';
import assert from 'node:assert/strict';
import { stats, total, points, shareText } from '../public/js/store.js';
const day = (...s) => ({ r: s.map((x) => ({ id: 'films:year:gross', target: [1994, 3e8], done: true, tries: x ? [{ n: 'Secret', x: 1, y: 1, acc: 10, bonus: 0 }, { n: 'Titanic', x: 1997, y: 2e9, acc: x, bonus: 3 }] : [] })) });
test('the better try counts and a pass is 0', () => { assert.equal(points(day(80).r[0]), 83); assert.equal(points(day(0).r[0]), 0); assert.equal(total(day(80, 0, 90, 50, 60)), 292); });
test('streaks', () => {
  const d = day(80, 80, 80, 80, 80);
  assert.equal(stats({ 1: d, 2: d, 3: d }, 3).streak, 3); assert.equal(stats({ 1: d, 2: d, 3: d }, 4).streak, 3); assert.equal(stats({ 1: d, 2: d, 3: d }, 5).streak, 0);
  assert.equal(stats({ 1: d, 2: d, 5: d }, 5).longest, 2); assert.equal(stats({ 1: d, 2: { r: d.r.slice(0, 3) } }, 2).played, 1); assert.equal(stats({}, 0).streak, 0);
});
test('sharing gives nothing away', () => {
  const t = shareText(day(95, 0, 72, 50, 20), 12, 4, 'https://example.org/');
  assert.equal(t, 'Crosshairs 12: 249/500, 4-day streak\n◉98 ·0 ◎75 ○53 ·23\nhttps://example.org/');
  assert.doesNotMatch(t, /Titanic|Secret|1994|film/i);
});
