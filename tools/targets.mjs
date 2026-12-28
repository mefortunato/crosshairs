// Picks the pool of targets for every chart from the built data -> public/data/targets.json
// A spot qualifies only if there are several good answers near it, including ones a typical adult knows.
import { readFileSync, writeFileSync } from 'node:fs';
import { DOMAINS, chartId, parseChart, pos, inv, onChart } from '../public/js/domains.js';
import { radiusFor } from '../public/js/score.js';
import { rng } from '../public/js/daily.js';

const dir = new URL('../public/data/', import.meta.url);
const R90 = radiusFor(90), R80 = radiusFor(80), R75 = radiusFor(75);
if (R75 > 1 / 12) throw new Error('grid cells too small');
const SIZE = { countries: [110, 40], films: [420, 120], people: [560, 150], cities: [320, 100], tv: [560, 150], books: [560, 150], companies: [560, 150], buildings: [560, 150] };

// Fame falls away fast among structures: past the first few dozen, even the "well known" tier is mostly
// names few people could place. So a spot there also needs this many answers worth 75 from the very top.
const FAMOUS = { buildings: { top: 50, need: 2 } };

const tidy = (ax, v) => (ax.log ? Number(v.toPrecision(2)) : Math.round(v / ax.step) * ax.step).toFixed(6) * 1;
const out = {};
for (const [d, D] of Object.entries(DOMAINS)) {
  const data = JSON.parse(readFileSync(new URL(d + '.json', dir)));
  for (const pair of D.charts) {
    const id = chartId(d, pair), c = parseChart(id), r = rng('targets/' + id);
    const pts = [];
    data.n.forEach((_, i) => {
      const x = data.v[pair[0]][i], y = data.v[pair[1]][i];
      if (onChart(c, x, y)) pts.push([pos(c.x, x), pos(c.y, y), i]);
    });
    const G = 12, cell = Array.from({ length: G * G }, () => []); // cells wider than the largest radius
    const at = (v) => Math.max(0, Math.min(G - 1, Math.floor(v * G)));
    for (const p of pts) cell[at(p[1]) * G + at(p[0])].push(p);
    const around = function* (x, y) {
      for (let j = Math.max(0, at(y) - 1); j <= Math.min(G - 1, at(y) + 1); j++) for (let i = Math.max(0, at(x) - 1); i <= Math.min(G - 1, at(x) + 1); i++) yield* cell[j * G + i];
    };
    const [nd, np] = SIZE[d], want = nd + np, got = [];
    const small = d === 'countries', known = D.tiers[0], famous = FAMOUS[d] ?? { top: 0, need: 0 };
    let gap = 0.03, tries = 0;
    while (got.length < want) {
      if (++tries % 4000 === 0) { gap *= 0.7; if (gap < 1e-3) break; }
      // half the time aim near a known entry, otherwise anywhere: keeps the edges in play
      let px, py;
      if (r() < 0.5) { const p = pts[Math.floor(r() * pts.length)]; px = p[0] + (r() - 0.5) * 0.16; py = p[1] + (r() - 0.5) * 0.16; } else { px = r(); py = r(); }
      if (px < 0.07 || px > 0.93 || py < 0.07 || py > 0.93) continue;
      const t = [tidy(c.x, inv(c.x, px)), tidy(c.y, inv(c.y, py))];
      px = pos(c.x, t[0]); py = pos(c.y, t[1]);
      if (got.some((g) => Math.hypot(g.px - px, g.py - py) < gap)) continue;
      let n90 = 0, n80 = 0, k75 = 0, f75 = 0;
      for (const p of around(px, py)) {
        const q = Math.hypot(p[0] - px, p[1] - py);
        if (q <= R90) n90++;
        if (q <= R80) n80++;
        if (q <= R75 && p[2] < known) k75++;
        if (q <= R75 && p[2] < famous.top) f75++;
      }
      if (small ? n90 < 1 || n80 < 3 || k75 < 2 : n90 < 5 || n80 < 12 || k75 < 3 || f75 < famous.need) continue;
      got.push({ t, px, py });
    }
    const list = got.map((g) => g.t);
    const cut = Math.round(list.length * nd / want);
    out[id] = { daily: list.slice(0, cut), practice: list.slice(cut) };
    console.log(id.padEnd(28), 'on chart', String(pts.length).padStart(6), ' targets', list.length, 'gap', gap.toFixed(3));
  }
}
writeFileSync(new URL('targets.json', dir), JSON.stringify(out));
