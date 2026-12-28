import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMAINS, chartId, onChart, parseChart } from '../public/js/domains.js';
import { scoreShot } from '../public/js/score.js';
import { read } from './load.mjs';
const LIMIT = { year: [-3000, 2026], runtime: [1, 900], gross: [1e3, 3.2e9], budget: [1e3, 5e8], born: [-3500, 2020], age: [1, 122], birthlat: [-60, 85], lat: [-60, 80], lon: [-180, 180],
  pop: [10, 1.6e9], elev: [-450, 5300], episodes: [1, 25000], authorage: [9, 100], founded: [500, 2026], staff: [1, 3e6], staffyear: [2016, 2026], height: [3, 830],
  life: [50, 90], gdp: [100, 4e5], area: [1, 1.8e7], density: [0.1, 3e4], urban: [5, 100], fert: [0.5, 8], forest: [0, 100], old: [0.5, 45], co2: [0, 90], net: [3, 100] };
const MIN = { films: 15000, people: 10000, cities: 25000, tv: 8000, books: 7000, companies: 1500, buildings: 3000, countries: 200 };
const KNOWN = { // facts checked by hand, independent of the build
  films: [['Titanic', { year: 1997 }], ['The Godfather', { year: 1972, runtime: 175 }], ['Jaws', { year: 1975 }]],
  people: [['Wolfgang Amadeus Mozart', { born: 1756, age: 35 }], ['Elizabeth II', { born: 1926, age: 96 }], ['Albert Einstein', { born: 1879, age: 76 }]],
  cities: [['Tokyo', { lat: 35.7 }], ['Bogotá', { lat: 4.6 }]], tv: [['Breaking Bad', { year: 2008, episodes: 62 }], ['Fawlty Towers', { year: 1975, episodes: 12 }]],
  books: [['Frankenstein', { year: 1818, authorage: 21 }], ['Pride and Prejudice', { year: 1813 }]], companies: [['Apple Inc.', { founded: 1976 }], ['Nintendo', { founded: 1889 }]],
  buildings: [['Burj Khalifa', { height: 828 }], ['Eiffel Tower', { year: 1889 }]], countries: [['Japan', { area: 364500 }]],
};
for (const [d, D] of Object.entries(DOMAINS)) test(`${d}: complete, dated, within plausible limits, no indistinguishable entries`, () => {
  const s = read(d), n = s.n.length;
  assert.ok(n >= MIN[d], `${n}`); assert.match(s.date, /^\d{4}-\d\d-\d\d$/); assert.equal(s.source, D.source);
  assert.equal(s.h.length, n); assert.equal(s.a.length, n);
  for (const [k, col] of Object.entries(s.v)) { assert.equal(col.length, n); for (let i = 0; i < n; i++) if (col[i] != null) assert.ok(Number.isFinite(col[i]) && col[i] >= LIMIT[k][0] && col[i] <= LIMIT[k][1], `${s.n[i]} ${k}=${col[i]}`); }
  assert.equal(new Set(s.n.map((x, i) => x.toLowerCase() + '|' + s.h[i].toLowerCase())).size, n);
  for (const x of s.n) assert.ok(x.trim() === x && x.length > 0 && !/^Q\d{3,}$/.test(x) && !/[<>|]/.test(x), x);
  if (d !== 'films') for (const h of s.h) assert.ok(!/\b(1[5-9]|20)\d\d\b/.test(h) || d === 'buildings', `hint gives away a year: ${h}`);
  for (const [name, want] of KNOWN[d]) { const i = s.n.indexOf(name); assert.ok(i >= 0, name); for (const k in want) assert.ok(Math.abs(s.v[k][i] - want[k]) <= Math.abs(want[k]) * 0.002 + (k === 'authorage' ? 1 : 0), `${name} ${k} ${s.v[k][i]}`); }
});
test('every chart keeps most of its data on the chart', () => {
  for (const [d, D] of Object.entries(DOMAINS)) { const s = read(d); for (const p of D.charts) { const c = parseChart(chartId(d, p)); let on = 0, all = 0; s.n.forEach((_, i) => { const x = s.v[p[0]][i], y = s.v[p[1]][i]; if (x == null || y == null) return; all++; if (onChart(c, x, y)) on++; }); assert.ok(on / all > 0.75, `${c.id} ${on}/${all}`); } }
});
test('every structures target has two answers worth 75 among the 50 most famous', () => {
  const id = 'buildings:year:height', c = parseChart(id), { v } = read('buildings'), pool = read('targets')[id];
  const famous = Array.from({ length: 50 }, (_, i) => i).filter((i) => onChart(c, v.year[i], v.height[i]));
  for (const t of [...pool.daily, ...pool.practice]) assert.ok(famous.filter((i) => scoreShot(c, t, v.year[i], v.height[i], i).acc >= 75).length >= 2, String(t));
});
