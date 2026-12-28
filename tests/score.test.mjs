import test from 'node:test';
import assert from 'node:assert/strict';
import { accuracy, bonus, distance, radiusFor, scoreShot, tierOf, BULL } from '../public/js/score.js';
import { DOMAINS, parseChart, delta, pos, inv, ticks } from '../public/js/domains.js';

test('accuracy runs from 100 down, never rising with distance', () => {
  assert.equal(accuracy(0), 100); assert.equal(accuracy(BULL), 100); assert.equal(accuracy(BULL + 1e-4), 99);
  let last = 101; for (let d = 0; d <= 1.45; d += 0.001) { const a = accuracy(d); assert.ok(a <= last && a >= 0); last = a; }
  assert.equal(accuracy(1.4), 0);
});
test('rings are drawn where their score is earned', () => { for (const s of [90, 75, 50]) assert.equal(accuracy(radiusFor(s)), s); });
test('obscurity never beats aim', () => {
  assert.equal(bonus(49, 3), 0); assert.equal(bonus(100, 3), 10); assert.equal(bonus(100, 0), 0);
  for (let a = 50; a <= 100; a++) for (let t = 0; t < 4; t++) assert.ok(bonus(a, t) <= 10 && bonus(a, t) <= a * 0.11);
  assert.ok(100 + bonus(100, 0) > 88 + bonus(88, 3)); // a famous bullseye beats an obscure 88
});
test('log axes compare ratios and linear axes compare differences', () => {
  const c = parseChart('countries:pop:life');
  assert.ok(Math.abs(distance(c, [1e6, 70], 2e6, 70) - distance(c, [1e8, 70], 5e7, 70)) < 1e-9);
  assert.ok(Math.abs(distance(c, [1e6, 60], 1e6, 65) - distance(c, [1e6, 70], 1e6, 75)) < 1e-9);
});
test('axis positions invert, and every axis has readable ticks', () => {
  for (const [d, D] of Object.entries(DOMAINS)) for (const [k, ax] of Object.entries(D.axes)) {
    for (const p of [0, 0.3, 1]) assert.ok(Math.abs(pos(ax, inv(ax, p)) - p) < 1e-9);
    const t = ticks(ax); assert.ok(t.length >= 2 && t.length <= 9, `${d}.${k}: ${t}`);
  }
});
test('tiers and wording', () => {
  assert.equal(tierOf(DOMAINS.films, 0), 0); assert.equal(tierOf(DOMAINS.films, 99999), 3);
  const c = parseChart('films:year:gross');
  assert.equal(delta(c.x, 1997, 1994), '3 yrs later'); assert.equal(delta(c.x, 1993, 1994), '1 yr earlier');
  assert.equal(delta(c.y, 2e9, 1e9), '2× too successful'); assert.equal(delta(c.y, 1e9, 1e9), 'exact');
  assert.equal(scoreShot(c, [1997, 1e9], 1997, 1e9, 0).total, 100);
});
