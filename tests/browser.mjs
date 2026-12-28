// End-to-end checks in Chromium at phone sizes. Needs Playwright on NODE_PATH or installed; starts its own server.
// node tests/browser.mjs [folder for screenshots]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { read } from './load.mjs';
import { puzzleFor } from '../public/js/daily.js';
import { parseChart, onChart, DOMAINS } from '../public/js/domains.js';
import { scoreShot } from '../public/js/score.js';
import { Index } from '../public/js/match.js';
process.env.PORT = '4179';
const { server } = await import('../tools/serve.mjs');
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2]; if (out) mkdirSync(out, { recursive: true });
const URL_ = 'http://localhost:4179/', NOON = new Date(2026, 11, 28, 12), pool = read('targets'), data = Object.fromEntries(Object.keys(DOMAINS).map((d) => [d, read(d)])), idx = {};
const SIZES = { big: [390, 844], small: [360, 640] };
const browser = await chromium.launch();

// an unambiguous, plottable entry for a round: the best one, a typical well-known one, or a terrible one
function answer(round, kind, skip = []) {
  const c = parseChart(round.id), D = data[c.domain], X = D.v[c.xk], Y = D.v[c.yk], ix = idx[c.domain] ??= new Index(D), l = [];
  for (let i = 0; i < Math.min(D.n.length, 4000); i++) if (onChart(c, X[i], Y[i]) && !skip.includes(D.n[i])) l.push([i, scoreShot(c, round.target, X[i], Y[i], i)]);
  l.sort((a, b) => (kind === 'bad' ? a[1].total - b[1].total : b[1].total - a[1].total));
  const hit = l.find(([i]) => ix.resolve(D.n[i]).kind === 'match'); return { name: D.n[hit[0]], ...hit[1] };
}
async function open(size, opt = {}) {
  const [width, height] = SIZES[size];
  const c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: out ? 2 : 1, isMobile: true, hasTouch: true, colorScheme: opt.dark ? 'dark' : 'light', reducedMotion: opt.motion ? 'no-preference' : 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await c.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !opt.quiet && p.errors.push(m.text()));
  await p.clock.setFixedTime(opt.at ?? NOON); await p.addInitScript(() => { delete Navigator.prototype.share; });
  await p.goto(URL_); return p;
}
const shot = (p, n) => (out ? p.screenshot({ path: `${out}/${n}.png` }) : null);
const ready = (p) => p.waitForFunction(() => document.querySelector('#playScreen').dataset.mode === 'aim' && document.querySelector('#assist button') && !document.querySelector('#guess').value);
const guess = async (p, t) => { await p.fill('#guess', t); await p.click('#plot'); };
const revealed = (p) => p.waitForFunction(() => document.querySelector('#playScreen').dataset.mode === 'reveal' && !document.querySelector('#zoom').disabled);
const text = (p, s) => p.locator(s).innerText();
async function noOverflow(p, where) {
  const bad = await p.evaluate(() => { const W = innerWidth, o = []; for (const e of document.querySelectorAll('#app *')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > W + 1 || r.left < -1) && !e.closest('#assist')) o.push(e.id || e.className || e.tagName); } return o; });
  assert.deepEqual(bad, [], 'overflow at ' + where);
}
async function targets44(p, where) {
  const bad = await p.evaluate(() => [...document.querySelectorAll('button,input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 44 || r.width < 44); }).map((e) => (e.id || e.textContent) + ' ' + Math.round(e.getBoundingClientRect().height)));
  assert.deepEqual(bad, [], 'small touch targets at ' + where);
}
const day0 = puzzleFor(0, pool);

const scenarios = {
  async 'full daily with good answers, share, record, next day'(size) {
    const p = await open(size, { dark: size === 'big' }); await noOverflow(p, 'home'); await targets44(p, 'home');
    await p.click('#play'); let sum = 0;
    for (let i = 0; i < 5; i++) {
      await ready(p); await noOverflow(p, 'aim ' + i); await targets44(p, 'aim ' + i); await shot(p, `${size}-aim${i}`);
      const a = answer(day0[i], 'good'); sum += a.total; await guess(p, a.name);
      if (a.acc < 100) { await ready(p); assert.match(await text(p, '#assist'), /Keep/); await p.click('#assist button'); }
      await revealed(p); await noOverflow(p, 'reveal ' + i); await targets44(p, 'reveal ' + i); await shot(p, `${size}-reveal${i}`);
      assert.equal((await text(p, '#verdict .n')).trim(), String(a.total)); await p.click('#next');
    }
    assert.match(await text(p, '#total'), new RegExp('^' + sum)); await noOverflow(p, 'result'); await targets44(p, 'result'); await shot(p, size + '-result');
    await p.click('#share'); const s = await p.evaluate(() => navigator.clipboard.readText());
    assert.match(s, new RegExp(`^Crosshairs 1: ${sum}/500\\n[◉◎○·\\d ]+\\nhttp`)); for (const r of day0) assert.ok(!s.includes(r.id.split(':')[0]));
    await p.click('#rows button'); await revealed(p); await p.click('#next'); assert.match(await text(p, '#total'), new RegExp('^' + sum));
    await p.click('#resStats'); assert.match(await text(p, '#stats'), /1\s*Streak/); await shot(p, size + '-record');
    await p.clock.setFixedTime(new Date(2026, 11, 29, 9)); await p.reload(); assert.match(await text(p, '#play'), /Play today/); await p.click('#play'); await ready(p);
    assert.equal(await text(p, '#ask'), `Name ${parseChart(puzzleFor(1, pool)[0].id).D.a}`); return p;
  },
  async 'poor scores and passing'(size) {
    const p = await open(size); await p.click('#play');
    for (let i = 0; i < 5; i++) {
      await ready(p);
      if (i === 1) { await p.click('#assist button'); assert.match(await text(p, '#assist'), /Pass for 0/); await p.click('#assist button'); } else { const a = answer(day0[i], 'bad'), b = answer(day0[i], 'bad', [a.name]); await guess(p, a.name); await ready(p); if (i === 0) await shot(p, size + '-poor-try'); await guess(p, b.name); }
      await revealed(p); if (i < 2) await shot(p, `${size}-poor${i}`); await p.click('#next');
    }
    assert.ok(parseInt(await text(p, '#total')) < 60); await shot(p, size + '-poor-result'); return p;
  },
  async 'reload mid-game keeps tries and place'(size) {
    const p = await open(size); await p.click('#play'); await ready(p);
    const a = answer(day0[0], 'bad'); await guess(p, a.name); await ready(p); await p.reload(); assert.match(await text(p, '#play'), /Continue, target 1/);
    await p.click('#play'); await ready(p); assert.match(await text(p, '#assist'), new RegExp('Keep ' + a.total));
    await guess(p, a.name); assert.match(await text(p, '#assist'), /already plotted/); await p.fill('#guess', '');
    await guess(p, answer(day0[0], 'good').name); await revealed(p); await p.reload(); assert.match(await text(p, '#play'), /target 2 of 5/); await p.click('#play'); await ready(p);
    assert.equal(await text(p, '#ask'), `Name ${parseChart(day0[1].id).D.a}`);
    // a try is spent the moment it is made: reloading during the flight does not refund it
    await p.emulateMedia({ reducedMotion: 'no-preference' }); await guess(p, answer(day0[1], 'bad').name); await p.reload(); await p.click('#play'); await ready(p); assert.match(await text(p, '#assist'), /Keep/); return p;
  },
  async 'typos, remakes, unknown and unmeasured names cost nothing'(size) {
    const p = await open(size), pick = async (t) => { if (!await p.locator('#toPractice').isVisible()) await p.click('#home'); await p.click('#toPractice'); await p.click(`#domains button:has-text("${t}")`); await ready(p); };
    await pick('Films'); await guess(p, 'Pulp Ficton'); assert.match(await text(p, '#assist'), /Did you mean\s*Pulp Fiction/); await shot(p, size + '-typo');
    await guess(p, 'King Kong'); assert.match(await text(p, '#assist'), /Which one[\s\S]*Peter Jackson/); await shot(p, size + '-which');
    await guess(p, 'Qwxzyv blorp'); assert.match(await text(p, '#assist'), /isn’t in our list[\s\S]*No try used/);
    await pick('Cities'); await guess(p, 'Springfield'); assert.match(await text(p, '#assist'), /Missouri[\s\S]*Illinois|Illinois[\s\S]*Missouri/);
    await pick('Animals'); assert.equal(await p.getAttribute('#guess', 'placeholder'), 'Type an animal'); await guess(p, 'elephant'); assert.match(await text(p, '#assist'), /African bush elephant[\s\S]*Asian elephant/);
    await pick('Countries'); await guess(p, 'Taiwan'); assert.match(await text(p, '#assist'), /World Bank publishes no figures/);
    await pick('Lives'); await guess(p, 'Jesus'); if (await p.locator('.chip').count()) { await p.click('.chip'); await p.click('#plot'); } assert.match(await text(p, '#assist'), /no reliable figure/); await shot(p, size + '-nofigure');
    assert.equal(await p.getAttribute('#guess', 'placeholder'), 'Type a person'); return p;
  },
  async 'practice runs on, and leaves the record alone'(size) {
    const p = await open(size); await p.click('#toPractice'); await noOverflow(p, 'practice'); await targets44(p, 'practice'); await shot(p, size + '-practice'); await p.click('#domains button');
    for (let i = 0; i < 3; i++) { await ready(p); await p.click('#assist button'); await p.click('#assist button'); await revealed(p); assert.equal(await text(p, '#next'), 'Another target'); await p.click('#next'); }
    assert.ok(!(await p.evaluate(() => localStorage.getItem('crosshairs.v1')))); return p;
  },
  async 'keyboard open: chart, target, chips and input all on screen'(size) {
    const p = await open(size), [w, h] = SIZES[size]; await p.click('#play'); await ready(p);
    for (const vh of size === 'big' ? [450, 390] : [370, 310]) {
      await p.setViewportSize({ width: w, height: vh }); await p.fill('#guess', 'aus'); await p.waitForSelector('.chip'); await p.waitForTimeout(80);
      const r = await p.evaluate(() => Object.fromEntries(['chart', 'xv', 'yv', 'assist', 'guess', 'plot'].map((i) => { const b = document.getElementById(i).getBoundingClientRect(); return [i, [b.top, b.bottom, b.height]]; })));
      for (const k in r) assert.ok(r[k][0] >= 0 && r[k][1] <= vh + 1, `${k} off screen at ${w}x${vh}: ${r[k]}`);
      assert.ok(r.chart[2] >= 140, 'chart too small ' + r.chart[2]); assert.ok(r.chart[1] <= r.assist[0] + 1, 'chart under chips'); await noOverflow(p, 'keyboard'); await targets44(p, 'keyboard'); await shot(p, `${size}-kb${vh}`);
    }
    await p.click('.chip'); await p.setViewportSize({ width: w, height: h }); await p.click('#plot'); await ready(p); return p;
  },
  async 'full motion, zoom, inspect, keyboard-only and labels'(size) {
    const p = await open(size, { motion: true, dark: true }); await p.click('#play'); await ready(p);
    assert.match(await p.getAttribute('#chart', 'aria-label'), /Target: Life expectancy 84 yrs, Births per woman 1.5/);
    await p.focus('#guess'); await p.keyboard.type('Chile'); await p.keyboard.press('Enter'); await p.waitForTimeout(700); await shot(p, size + '-flight'); await ready(p); await shot(p, size + '-landed');
    await p.waitForFunction(() => /Chile.*points/.test(document.querySelector('#live').textContent));
    await p.fill('#guess', 'Japan'); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelector('#playScreen').dataset.mode === 'reveal'); await p.waitForTimeout(700); await shot(p, size + '-bloom'); await revealed(p); await shot(p, size + '-field');
    await p.click('#zoom'); await p.waitForTimeout(650); await shot(p, size + '-zoom'); const b = await p.locator('#chart').boundingBox(); await p.touchscreen.tap(b.x + b.width * 0.6, b.y + b.height * 0.45); assert.match(await text(p, '#inspect'), /Worth \d+/); await shot(p, size + '-inspect');
    for (const id of ['help']) { await p.click('#' + id); await p.waitForTimeout(100); await shot(p, size + '-how'); await p.keyboard.press('Escape'); }
    await p.click('#home'); await p.click('#toAbout'); await p.waitForFunction(() => /collected on/.test(document.querySelector('#aboutDate').textContent)); await shot(p, size + '-about'); return p;
  },
  async 'a failed download can be retried'(size) {
    const p = await open(size, { quiet: true }); await p.route('**/data/countries.json', (r) => r.abort()); await p.reload(); await p.click('#play'); await p.waitForSelector('#assist button:has-text("Try again")');
    await p.unroute('**/data/countries.json'); await p.click('#assist button'); await ready(p); assert.match(await text(p, '#assist'), /Two tries/); return p;
  },
};
let failed = 0; const jobs = Object.entries(scenarios).flatMap(([n, f]) => Object.keys(SIZES).map((s) => [n, f, s]));
await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) { const [n, f, s] = j, t = Date.now(); try { const p = await f(s); assert.deepEqual(p.errors, []); await p.context().close(); console.log(`ok   ${s.padEnd(5)} ${n} (${Date.now() - t} ms)`); } catch (e) { failed++; console.log(`FAIL ${s.padEnd(5)} ${n}\n     ${String(e.message).split('\n').slice(0, 6).join('\n     ')}`); } } }));
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
