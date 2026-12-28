// The chart: one canvas, one square plot. All positions are in plot units (0..1, y up).
import { pos, inv, ticks } from './domains.js';
import { radiusFor, BULL } from './score.js';

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = { io: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2), out: (t) => 1 - (1 - t) ** 3, out5: (t) => 1 - (1 - t) ** 5 };
const seg = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const AXIS = 26; // room under the plot for x tick labels

export class Chart {
  constructor(canvas, box, { plain = false } = {}) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.box = box; this.plain = plain;
    this.reset();
    this.ro = new ResizeObserver(() => this.fit()); this.ro.observe(box);
    this.mq = matchMedia('(prefers-color-scheme: dark)');
    this.mq.addEventListener('change', () => { this.col = null; this.draw(); });
    new MutationObserver(() => { this.col = null; this.draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.fonts?.ready.then(() => this.draw());
  }
  reset() { this.c = null; this.marks = []; this.fly = null; this.field = null; this.front = 0; this.sel = null; this.view = { k: 1, x: 0, y: 0 }; this.run = (this.run || 0) + 1; }
  set(c, target) { this.reset(); this.c = c; this.t = [pos(c.x, target[0]), pos(c.y, target[1])]; this.target = target; this.fit(); }

  fit() {
    const w = this.box.clientWidth, h = this.box.clientHeight;
    const S = Math.floor(Math.max(120, this.fixed ? w : Math.min(w, h - AXIS)));
    if (!w) return;
    const d = Math.min(3, devicePixelRatio || 1);
    this.S = S;
    this.cv.style.width = S + 'px'; this.cv.style.height = S + AXIS + 'px';
    this.cv.width = S * d; this.cv.height = (S + AXIS) * d;
    this.g.setTransform(d, 0, 0, d, 0, 0);
    this.draw();
  }
  colors() {
    if (this.col) return this.col;
    const probe = document.createElement('i'); this.box.append(probe);
    const read = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
    this.col = { bg: read('--bg'), ink: read('--ink'), mute: read('--mute'), line: read('--line'), accent: read('--accent') };
    probe.remove(); return this.col;
  }
  X(u) { return (this.view.x + (u - this.view.x) * this.view.k) * this.S; }
  Y(v) { return (1 - (this.view.y + (v - this.view.y) * this.view.k)) * this.S; }

  text(s, x, y, { size = 12, weight = 400, color, align = 'left', base = 'alphabetic', halo = true } = {}) {
    const g = this.g, C = this.colors();
    g.font = `${weight} ${size}px Archivo, system-ui, sans-serif`; g.textAlign = align; g.textBaseline = base;
    if (halo) { g.strokeStyle = C.bg; g.lineWidth = 4; g.lineJoin = 'round'; g.strokeText(s, x, y); }
    g.fillStyle = color || C.ink; g.fillText(s, x, y);
  }
  width(s, size, weight) { this.g.font = `${weight} ${size}px Archivo, system-ui, sans-serif`; return this.g.measureText(s).width; }
  line(x1, y1, x2, y2, color, w = 1, dash) {
    const g = this.g; g.strokeStyle = color; g.lineWidth = w; g.setLineDash(dash || []);
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]);
  }

  draw() {
    if (!this.c || !this.S) return;
    const { g, S, c } = this, C = this.colors(), small = S < 270, fs = small ? 11 : 12.5;
    g.clearRect(0, 0, S, S + AXIS);
    const half = (v) => Math.round(v) + 0.5;
    const tx = this.X(this.t[0]), ty = this.Y(this.t[1]);
    const flying = this.fly && this.fly.t < 1;

    g.save(); g.beginPath(); g.rect(0, 0, S, S); g.clip();
    // gridlines
    const xt = ticks(c.x).map((v) => [v, this.X(pos(c.x, v))]).filter(([, p]) => p > 4 && p < S - 4);
    const yt = ticks(c.y).map((v) => [v, this.Y(pos(c.y, v))]).filter(([, p]) => p > 4 && p < S - 4);
    for (const [, p] of xt) this.line(half(p), 0, half(p), S, C.line);
    for (const [, p] of yt) this.line(0, half(p), S, half(p), C.line);

    if (this.field) this.drawField(C);

    // the target: hairlines run out to both axes, rings mark the scoring distances
    const quiet = this.field ? 0.55 : 1;
    g.globalAlpha = quiet;
    this.line(half(tx), 0, half(tx), S, C.accent); this.line(0, half(ty), S, half(ty), C.accent);
    g.strokeStyle = C.accent; g.lineWidth = 1.25;
    for (const s of [90, 75, 50]) {
      g.globalAlpha = quiet * (s === 90 ? 1 : s === 75 ? 0.7 : 0.45);
      g.beginPath(); g.arc(tx, ty, radiusFor(s) * S * this.view.k, 0, 7); g.stroke();
    }
    g.globalAlpha = 0.22; g.fillStyle = C.accent; g.beginPath(); g.arc(tx, ty, BULL * S * this.view.k, 0, 7); g.fill();
    g.globalAlpha = 1;
    g.fillStyle = C.accent; g.beginPath(); g.arc(tx, ty, 2.75, 0, 7); g.fill();
    if (!small && !this.plain && !this.field) for (const s of [75, 50]) {
      const r = radiusFor(s) * S * this.view.k * Math.SQRT1_2, sx = tx + r > S - 26 ? -1 : 1, sy = ty + r > S - 22 ? -1 : 1;
      if (ty + sy * r > 18 && ty + sy * r < S - 4) this.text(String(s), tx + sx * r, ty + sy * r, { size: 11, color: C.accent, align: 'center', base: 'middle' });
    }

    // axis names and y values sit inside the plot
    for (const [v, p] of yt) {
      if (Math.abs(p - ty) < fs + 6 || p < 34) continue;
      this.text((c.y.tick || c.y.fmt)(v), 2, p - 4, { size: fs, color: C.mute });
    }
    const name = (ax, max) => { let s = ax.label; while (this.width(s, fs, 560) > max && s.includes(' ')) s = s.slice(0, s.lastIndexOf(' ')); return s; };
    if (!this.plain && !small) {
      const yTop = Math.abs(ty - 14) > 26;
      this.text('↑ ' + name(c.y, S * 0.6), 2, yTop ? 13 : Math.max(46, ty + 34), { size: fs, weight: 560 });
      this.text(name(c.x, S * 0.6) + ' →', S - 2, Math.abs(ty - S + 12) > 22 ? S - 8 : S - 36, { size: fs, weight: 560, align: 'right' });
    }
    for (const m of this.marks) this.drawMark(m, C);
    if (this.fly) this.drawFly(C);
    if (this.sel) this.drawSel(C);
    this.tagY(c.y.fmt(this.target[1]), ty, C.accent, fs);
    g.restore();

    this.line(0, S + 0.5, S, S + 0.5, C.ink); this.line(0.5, 0, 0.5, S, C.ink);
    // x values below the axis
    const tl = c.x.fmt(this.target[0]), tw = this.width(tl, fs + 1, 640), at = Math.max(tw / 2, Math.min(S - tw / 2, tx));
    const busy = [[at - tw / 2 - 8, at + tw / 2 + 8]];
    if (this.fly) { const f = this.flyPos(), l = c.x.fmt(this.tidy(c.x, f.x)), w = this.width(l, fs + 1, 640), a = Math.max(w / 2, Math.min(S - w / 2, this.X(f.x)));
      if (flying || Math.abs(a - at) > (w + tw) / 2 + 6) { this.text(l, a, S + 18, { size: fs + 1, weight: 640, align: 'center' }); busy.push([a - w / 2 - 8, a + w / 2 + 8]); } }
    if (!(flying && busy[1] && busy[1][0] < busy[0][1] && busy[1][1] > busy[0][0])) this.text(tl, at, S + 18, { size: fs + 1, weight: 640, color: C.accent, align: 'center' });
    for (const [v, p] of xt) {
      const l = (c.x.tick || c.x.fmt)(v), w = this.width(String(l), fs, 400), a = Math.max(w / 2, Math.min(S - w / 2, p));
      if (busy.some(([p0, p1]) => a + w / 2 > p0 && a - w / 2 < p1)) continue;
      this.text(String(l), a, S + 18, { size: fs, color: C.mute, align: 'center', halo: false });
      busy.push([a - w / 2 - 8, a + w / 2 + 8]);
    }
  }
  tidy(ax, u) { const v = inv(ax, u); return ax.log ? v : Math.round(v / ax.step) * ax.step; }
  tagY(s, y, color, fs) { this.text(s, 2, y < 20 ? y + fs + 5 : y - 5, { size: fs + 1, weight: 640, color }); }

  label(s, x, y, o) { // name beside a dot, kept inside the plot
    const w = this.width(s, o.size, o.weight), right = x + 9 + w < this.S - 2 || x < this.S / 2;
    let t = s; while (this.width(t, o.size, o.weight) > this.S - 14 && t.length > 6) t = t.slice(0, -2).trimEnd().replace(/…$/, '') + '…';
    const tw = this.width(t, o.size, o.weight);
    let lx = right ? x + 9 : x - 9 - tw; lx = Math.max(3, Math.min(this.S - 3 - tw, lx));
    const clash = lx < x + 6 && lx + tw > x - 6;
    this.text(t, lx, Math.max(14, Math.min(this.S - 6, clash ? (y > 26 ? y - 10 : y + 20) : y + 4)), o);
  }
  dot(x, y, r, C, fill) { const g = this.g; g.fillStyle = C.bg; g.beginPath(); g.arc(x, y, r + 2, 0, 7); g.fill(); g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  drawMark(m, C) {
    const x = this.X(m.x), y = this.Y(m.y), g = this.g;
    this.line(x, y, this.X(this.t[0]), this.Y(this.t[1]), C.ink, m.best ? 1.25 : 0.75, m.best ? null : [2, 4]);
    if (m.best) this.dot(x, y, 5, C, C.ink);
    else { g.strokeStyle = C.ink; g.fillStyle = C.bg; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.stroke(); }
    // the weaker try keeps its name only where it cannot run into the better one
    const b = !m.best && (this.fly || this.marks.find((o) => o.best));
    if (b && Math.abs(this.Y(b.y) - y) < 20) return;
    if (!m.best && this.field && this.view.k === 1) return;
    this.label(m.name, x, y, { size: this.S < 270 ? 12 : 14, weight: m.best ? 640 : 480 });
  }

  // ---- the answer flies in: first along the x axis, then up to its height --------------
  flyPos() { const f = this.fly; return { x: f.x * ease.io(seg(f.t, 0, 0.42)), y: f.y * ease.out5(seg(f.t, 0.34, 1)) }; }
  drawFly(C) {
    const f = this.fly, p = this.flyPos(), x = this.X(p.x), y = this.Y(p.y), S = this.S, g = this.g;
    if (f.t < 1) {
      const fs = S < 270 ? 11 : 12.5;
      this.line(x, S, x, 0, C.ink, 0.5); if (f.t > 0.34) this.line(0, y, S, y, C.ink, 0.5);
      for (let i = 10; i > 0; i--) { // trail
        const q = seg(f.t - i * 0.012, 0, 1), px = f.x * ease.io(seg(q, 0, 0.42)), py = f.y * ease.out5(seg(q, 0.34, 1));
        g.globalAlpha = 0.32 * (1 - i / 11); g.fillStyle = C.ink; g.beginPath(); g.arc(this.X(px), this.Y(py), 5 * (1 - i / 14), 0, 7); g.fill();
      }
      g.globalAlpha = 1;
      if (f.t > 0.36) this.text(this.c.y.fmt(this.tidy(this.c.y, p.y)), S - 3, y - 5 < 14 ? y + 16 : y - 5, { size: fs + 1, weight: 640, align: 'right' });
      this.dot(x, y, 5.5, C, C.ink);
    } else {
      const k = f.hit ?? 1; // landing: a ring opens, then the miss is measured to the target
      if (k < 1) { g.globalAlpha = 1 - k; g.strokeStyle = C.ink; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 6 + 34 * ease.out(k), 0, 7); g.stroke(); g.globalAlpha = 1; }
      const e = ease.io(k); this.line(x, y, x + (this.X(this.t[0]) - x) * e, y + (this.Y(this.t[1]) - y) * e, C.ink, 1.25);
      this.dot(x, y, 5 + 3 * (1 - ease.out(k)), C, C.ink);
      this.label(f.name, x, y, { size: S < 270 ? 12 : 14, weight: 640 });
    }
  }
  tween(ms, step) {
    const run = this.run; if (reduced()) ms = 0;
    return new Promise((ok) => {
      const t0 = performance.now();
      const f = () => { if (this.run !== run) return ok(false); const t = ms ? Math.min(1, (performance.now() - t0) / ms) : 1; step(t); this.draw(); t < 1 ? requestAnimationFrame(f) : ok(true); };
      f();
    });
  }
  async plot(vx, vy, name, { onLand, ms = 1500 } = {}) {
    const f = this.fly = { x: pos(this.c.x, vx), y: pos(this.c.y, vy), name, t: 0, hit: 0 };
    if (!await this.tween(ms, (t) => { f.t = t; })) return false;
    onLand?.();
    if (!await this.tween(560, (t) => { f.hit = t; })) return false;
    this.fly = null; this.marks.forEach((m) => { m.best = false; });
    this.marks.push({ x: f.x, y: f.y, name, best: true }); return true;
  }
  mark(vx, vy, name, best) { this.marks.push({ x: pos(this.c.x, vx), y: pos(this.c.y, vy), name, best }); this.draw(); }
  setBest(i) { this.marks.forEach((m, j) => { m.best = j === i; }); this.draw(); }

  // ---- the field: every possible answer, spreading outward from the target --------------
  setField(pts) { // [{x, y, i, known, d}]
    this.field = pts.sort((a, b) => a.d - b.d); this.front = 0;
  }
  drawField(C) {
    const { g, S } = this, k = this.view.k, F = this.front, many = this.field.length;
    const a = many > 15000 ? 0.34 : many > 6000 ? 0.42 : many > 1000 ? 0.55 : 0.8, r = (many > 6000 ? 0.75 : many > 1000 ? 1 : 1.9) * (k > 1 ? 1.5 : 1), kr = many > 1000 ? 1.7 : 2.6;
    const plotDot = (g, p, glow) => {
      const x = this.X(p.x), y = this.Y(p.y); if (x < -3 || y < -3 || x > S + 3 || y > S + 3) return;
      if (p.known || many < 1000) { g.globalAlpha = p.known ? 0.95 : 0.6; const q = (p.known ? kr : kr * 0.72) * (k > 1 ? 1.3 : 1) + glow * 1.6; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); } else { g.globalAlpha = Math.min(1, a + glow * 0.6); const q = r + glow * 1.1; g.fillRect(x - q, y - q, 2 * q, 2 * q); }
    };
    // dots that have settled are painted once onto a layer, so each frame only draws the moving edge
    const key = [this.cv.width, k, this.view.x, this.view.y, C.ink].join();
    let L = this.layer;
    if (!L || L.key !== key || L.field !== this.field || L.front > F) {
      const cv = L?.cv ?? document.createElement('canvas'); cv.width = this.cv.width; cv.height = this.cv.height;
      L = this.layer = { cv, key, field: this.field, front: F, n: 0, g: cv.getContext('2d') }; L.g.setTransform(g.getTransform()); L.g.fillStyle = C.ink;
    }
    L.front = F;
    while (L.n < many && F - this.field[L.n].d >= 0.09) plotDot(L.g, this.field[L.n++], 0);
    g.drawImage(L.cv, 0, 0, S, S + AXIS);
    g.fillStyle = C.ink;
    for (let i = L.n; i < many && this.field[i].d <= F; i++) plotDot(g, this.field[i], 1 - (F - this.field[i].d) / 0.09);
    g.globalAlpha = 1;
    if (F < 1.5) { g.globalAlpha = Math.max(0, 0.6 - F * 0.45); g.strokeStyle = C.accent; g.lineWidth = 1; g.beginPath(); g.arc(this.X(this.t[0]), this.Y(this.t[1]), F * S * k, 0, 7); g.stroke(); g.globalAlpha = 1; } else this.nameField(C);
  }
  nameField(C) { // label a few well-known points where there is room
    const taken = this.marks.filter((m) => m.best || this.view.k > 1).map((m) => { const x = this.X(m.x), y = this.Y(m.y), w = this.width(m.name, 14, 640); return [x - w - 10, y - 16, x + w + 10, y + 12]; });
    const tx = this.X(this.t[0]), ty = this.Y(this.t[1]);
    taken.push([0, ty - 20, 64, ty + 4], [0, 0, this.S * 0.62, 18], [this.S * 0.45, this.S - 24, this.S, this.S], [tx - 14, ty - 14, tx + 14, ty + 14]);
    let n = 0; const max = this.view.k > 1 ? 14 : 8;
    for (const p of this.field) {
      if (!p.known || n >= max) continue;
      const x = this.X(p.x), y = this.Y(p.y); if (x < 6 || y < 14 || x > this.S - 6 || y > this.S - 8) continue;
      if (p.name.length > 26) continue;
      const w = this.width(p.name, 12, 480), right = x + 6 + w < this.S - 2, lx = right ? x + 6 : x - 6 - w, b = [lx - 3, y - 11, lx + w + 3, y + 7];
      if (lx < 2 || taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) continue;
      taken.push(b); n++; this.text(p.name, lx, y + 4, { size: 12, weight: 480, color: C.ink });
    }
  }
  reveal(ms = 1700) { return this.tween(ms, (t) => { this.front = 1.55 * (0.35 * t + 0.65 * t * t); }); }
  zoom(on) {
    const from = this.view.k, to = on ? 3.4 : 1; const cl = (v) => Math.max(0, Math.min(1, v));
    // keep the target central when zoomed: the fixed point of the scaling, clamped to the plot
    const fx = cl((this.t[0] * 3.4 - 0.5) / 2.4), fy = cl((this.t[1] * 3.4 - 0.5) / 2.4);
    return this.tween(520, (t) => { this.view = { k: from + (to - from) * ease.io(t), x: fx, y: fy }; });
  }
  nearest(px, py) {
    let best = null, bd = 30 * 30;
    for (const p of this.field || []) { const d = (this.X(p.x) - px) ** 2 + (this.Y(p.y) - py) ** 2 - (p.known ? 40 : 0); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  select(p) { this.sel = p; this.draw(); }
  drawSel(C) {
    const p = this.sel, x = this.X(p.x), y = this.Y(p.y), g = this.g;
    this.line(x, y, x, this.S, C.ink, 0.75, [1, 3]); this.line(0, y, x, y, C.ink, 0.75, [1, 3]);
    g.strokeStyle = C.ink; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 7, 0, 7); g.stroke(); this.dot(x, y, 2.5, C, C.ink);
    this.label(p.name, x + 2, y, { size: 14, weight: 640 });
  }
}
