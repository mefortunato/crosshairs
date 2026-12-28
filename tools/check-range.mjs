// Verifies every daily target over a long range against the shipped data. node tools/check-range.mjs [days=1500]
import { readFileSync } from 'node:fs';
import { DOMAINS, parseChart, onChart } from '../public/js/domains.js';
import { scoreShot } from '../public/js/score.js';
import { puzzleFor, PER_DAY } from '../public/js/daily.js';
const days = Number(process.argv[2] || 1500), read = (n) => JSON.parse(readFileSync(new URL(`../public/data/${n}.json`, import.meta.url)));
const pool = read('targets'), data = Object.fromEntries(Object.keys(DOMAINS).map((d) => [d, read(d)]));
const charts = {}, doms = {}, seen = new Map(), memo = new Map(); let bad = 0, repeats = 0, sameChart = 0, prev = new Set(), minGood = 1e9, minKnown = 1e9, worstBest = 200, bestKnown = 0, n = 0;
const look = (id, t) => { const key = id + t; if (memo.has(key)) return memo.get(key);
  const c = parseChart(id), D = data[c.domain], X = D.v[c.xk], Y = D.v[c.yk], o = { good: 0, known: 0, best: 0, bk: 0 };
  for (let i = 0; i < D.n.length; i++) if (onChart(c, X[i], Y[i])) { const s = scoreShot(c, t, X[i], Y[i], i); if (s.acc >= 80) o.good++; if (i < c.D.tiers[0]) { if (s.acc >= 75) o.known++; o.bk = Math.max(o.bk, s.acc); } o.best = Math.max(o.best, s.acc); }
  memo.set(key, o); return o; };
for (let d = 0; d < days; d++) {
  const p = puzzleFor(d, pool), ids = new Set(p.map((r) => r.id));
  if (new Set(p.map((r) => r.id.split(':')[0])).size !== PER_DAY) { bad++; console.log('repeat domain', d); }
  for (const id of ids) if (prev.has(id) && parseChart(id).D.charts.length > 2) sameChart++; prev = ids;
  for (const { id, target } of p) {
    n++; charts[id] = (charts[id] || 0) + 1; doms[id.split(':')[0]] = (doms[id.split(':')[0]] || 0) + 1;
    const k = id + target; if (seen.has(k)) repeats++; seen.set(k, d);
    const o = look(id, target); minGood = Math.min(minGood, o.good); minKnown = Math.min(minKnown, o.known); worstBest = Math.min(worstBest, o.best); bestKnown += o.bk;
    if (o.good < 3 || o.known < 2 || o.best < 90) { bad++; console.log('weak target', d, id, target, o); }
  }
}
console.log({ days, targets: n, bad, repeatedTargets: repeats, sameMultiChartTwoDaysRunning: sameChart, fewestAnswersAt80: minGood, fewestWellKnownAt75: minKnown, lowestBestAvailable: worstBest, meanBestWellKnown: +(bestKnown / n).toFixed(1) });
console.log(doms, charts); process.exit(bad ? 1 : 0);
