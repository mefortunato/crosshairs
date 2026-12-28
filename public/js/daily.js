import { DOMAINS, CORE, EXTRA, chartId } from './domains.js';

export const EPOCH = Date.UTC(2026, 11, 28); // puzzle 1
export const PER_DAY = 5;

/** Day index from a local calendar date; puzzle number is index + 1. */
export const dayIndex = (d = new Date()) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / 864e5);
export const dateOf = (i) => new Date(EPOCH + i * 864e5); // read with UTC getters

export function rng(seed) { // xmur3 into mulberry32
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16;
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(a, r) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// k-th draw from a deck that is reshuffled each time it runs out, never repeating across the join
function deck(items, k, seed) {
  const n = items.length;
  const at = (b) => {
    const o = shuffle(items, rng(`${seed}/${b}`));
    if (b > 0 && n > 2) { const prev = shuffle(items, rng(`${seed}/${b - 1}`)); if (prev[n - 1] === o[0]) [o[0], o[1]] = [o[1], o[0]]; }
    return o;
  };
  return at(Math.floor(k / n))[k % n];
}
const PAIRS = EXTRA.flatMap((a, i) => EXTRA.slice(i + 1).map((b) => a + ' ' + b));

/** Three of the four core domains and two of the four others, in an order that changes daily. */
export function domainsFor(day) {
  const rest = deck(CORE, day, 'core');
  return shuffle([...CORE.filter((d) => d !== rest), ...deck(PAIRS, day, 'extra').split(' ')], rng(`order/${day}`));
}

/** Pure function of the day and the committed target pool. Targets do not repeat until a chart's pool runs out. */
export function puzzleFor(day, pool) {
  day = Math.max(0, day);
  const seen = {}, used = {};
  let out;
  for (let t = 0; t <= day; t++) {
    out = domainsFor(t).map((d) => {
      const id = chartId(d, deck(DOMAINS[d].charts.map((c) => c.join(':')), seen[d] = (seen[d] ?? -1) + 1, 'chart/' + d).split(':'));
      const k = used[id] = (used[id] ?? -1) + 1;
      return { id, k };
    });
  }
  return out.map(({ id, k }) => ({ id, target: pool[id].daily[k % pool[id].daily.length] }));
}

export function practiceTarget(pool, domain, r = Math.random) {
  const ids = Object.keys(pool).filter((id) => !domain || id.startsWith(domain + ':'));
  const byDomain = [...new Set(ids.map((i) => i.split(':')[0]))];
  const d = byDomain[Math.floor(r() * byDomain.length)];
  const own = ids.filter((i) => i.startsWith(d + ':'));
  const id = own[Math.floor(r() * own.length)], p = pool[id].practice;
  return { id, target: p[Math.floor(r() * p.length)] };
}
