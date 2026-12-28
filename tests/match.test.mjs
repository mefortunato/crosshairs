import test from 'node:test';
import assert from 'node:assert/strict';
import { Index, normalize, edits } from '../public/js/match.js';
import { DOMAINS } from '../public/js/domains.js';
import { read } from './load.mjs';
const ix = Object.fromEntries(Object.keys(DOMAINS).map((d) => [d, new Index(read(d))]));
const name = (d, i) => ix[d].data.n[i];
const is = (d, q, want) => { const r = ix[d].resolve(q); assert.equal(r.kind, 'match', `${q}: ${r.kind} ${(r.list || []).map((i) => name(d, i))}`); assert.equal(name(d, r.i), want); };

test('normalising', () => {
  assert.equal(normalize('  The  Godfather, Part II '), 'godfather pt 2'); assert.equal(normalize('São Paulo'), 'sao paulo');
  assert.equal(normalize('Łódź'), 'lodz'); assert.equal(normalize('M*A*S*H'), 'mash'); assert.equal(normalize('J. R. R. Tolkien'), normalize('JRR Tolkien')); assert.equal(normalize('Plan 9 a'), 'plan 9 a'); assert.equal(normalize('A'), 'a');
  assert.equal(normalize('Fast & Furious'), normalize('fast and furious')); assert.equal(normalize('St. John’s'), 'st johns'); assert.equal(normalize('constructor'), 'constructor');
});
test('edit distance', () => { assert.equal(edits('tiatnic', 'titanic', 2), 1); assert.equal(edits('abc', 'abd', 1), 1); assert.equal(edits('abcdef', 'uvwxyz', 2), 3); });
test('aliases and spelling variants resolve', () => {
  for (const [q, w] of [['usa', 'United States'], ['Turkey', 'Türkiye'], ['ivory coast', "Cote d'Ivoire"], ['holland', 'Netherlands'], ['UK', 'United Kingdom'], ['Burma', 'Myanmar'], ['czech republic', 'Czechia']]) is('countries', q, w);
  is('films', 'the godfather part 2', 'The Godfather Part II'); is('films', 'pulp fiction', 'Pulp Fiction');
  is('animals', 'cow', 'Cattle'); is('animals', 'killer whale', 'Orca'); is('animals', 'lion', 'Lion'); is('animals', 'tiger', 'Tiger'); is('people', 'jfk', 'John F. Kennedy'); is('books', '1984', 'Nineteen Eighty-Four');
});
test('a typo asks, and never plots something else', () => {
  for (const [d, q, w] of [['films', 'pulp ficton', 'Pulp Fiction'], ['countries', 'Portugl', 'Portugal'], ['people', 'Albert Einstien', 'Albert Einstein'], ['cities', 'Reykjavk', 'Reykjavik']]) {
    const r = ix[d].resolve(q); assert.equal(r.kind, 'near', q); assert.ok(r.list.some((i) => name(d, i).startsWith(w.slice(0, 7))), `${q}: ${r.list.map((i) => name(d, i))}`);
  }
});
test('remakes and same-named cities are put to the player with distinct descriptions', () => {
  for (const [d, q, min] of [['films', 'king kong', 2], ['films', 'Nosferatu', 2], ['cities', 'Springfield', 3], ['cities', 'Birmingham', 2]]) {
    const r = ix[d].resolve(q); assert.equal(r.kind, 'choose', q); assert.ok(r.list.length >= min);
    assert.equal(new Set(r.list.map((i) => name(d, i) + '|' + ix[d].data.h[i])).size, r.list.length);
  }
});
test('a surname alone offers the people who have it, best known first', () => { const r = ix.people.resolve('mozart'); assert.equal(r.kind, 'near'); assert.equal(name('people', r.list[0]), 'Wolfgang Amadeus Mozart'); });
test('an everyday word for several animals asks which one', () => {
  for (const q of ['eagle', 'elephant', 'penguin', 'camel', 'owl', 'crocodile', 'bear', 'shark']) { const r = ix.animals.resolve(q); assert.equal(r.kind, 'choose', q); assert.ok(r.list.length >= 2, q); }
});
test('nonsense is refused', () => { for (const d in ix) assert.equal(ix[d].resolve('zzqxv wjkq pplm').kind, 'none'); });
test('one-letter damage to any well-known name never auto-resolves to a different entry by near-match', () => {
  for (const d in ix) for (let i = 0; i < 120 && i < ix[d].data.n.length; i++) {
    const n = name(d, i); if (n.length < 6) continue;
    const q = n.slice(0, 3) + 'q' + n.slice(3), r = ix[d].resolve(q);
    if (r.kind === 'match') assert.ok(ix[d].exact(q).includes(r.i)); // only a real, exact name may match outright
    else assert.notEqual(r.kind, 'choose');
  }
});
test('every shipped name can be typed and reaches its own entry', () => {
  for (const d in ix) ix[d].data.n.forEach((n, i) => assert.ok(ix[d].exact(n).includes(i), `${d}: ${n}`));
});
test('completions stay fast enough to run on every keystroke', () => {
  const t = performance.now(); for (const q of ['san', 'new y', 'spring', 'zzz']) { ix.cities.suggest(q); ix.cities.near(q + 'abcd'); }
  assert.ok(performance.now() - t < 1500);
});
