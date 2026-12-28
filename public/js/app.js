import { DOMAINS, TIER_NAMES, parseChart, pos, onChart, delta, lower } from './domains.js';
import { scoreShot, distance, accuracy, tierOf, bonus } from './score.js';
import { dayIndex, dateOf, puzzleFor, practiceTarget, PER_DAY } from './daily.js';
import { Index, normalize } from './match.js';
import { Chart, reduced } from './chart.js';
import * as store from './store.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; };
const wait = (ms) => new Promise((r) => setTimeout(r, reduced() ? 0 : ms));
const app = $('app'), input = $('guess');
const say = (s) => { $('live').textContent = ''; setTimeout(() => { $('live').textContent = s; }, 30); };
const TRIES = 2;

// ---- data -------------------------------------------------------------------------------
const cache = {};
const getJSON = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
function domainData(d) {
  return cache[d] ??= getJSON(`data/${d}.json`).then((data) => ({ data, index: new Index(data) })).catch((e) => { delete cache[d]; throw e; });
}
const poolP = () => (cache.pool ??= getJSON('data/targets.json').catch((e) => { delete cache.pool; throw e; }));

// ---- game state ---------------------------------------------------------------------------
const db = store.load();
let G = null; // {daily, day, rounds:[{id,target}], at}
let R = null; // round on screen: {c, target, rec, data, index}
let chosen = null, busy = false, token = 0;
const chart = new Chart($('chart'), $('chartBox'));

const show = (s) => { app.dataset.screen = s; if (s !== 'home') demo.stop(); fitViewport(); };
const setMode = (m) => {
  const aim = m === 'aim'; $('playScreen').dataset.mode = m;
  for (const id of ['assist', 'form', 'prompt']) $(id).hidden = !aim;
  for (const id of ['verdict', 'tools', 'answers', 'nextBar']) $(id).hidden = aim;
  chart.fixed = !aim; $('playScreen').scrollTop = 0; fitViewport();
};

async function startDaily() {
  const day = Math.max(0, dayIndex());
  const pool = await poolP();
  const rounds = puzzleFor(day, pool);
  let rec = db.days[day];
  // a saved game only resumes if it was played on the same targets
  if (!rec || rec.r.some((r, i) => r.id !== rounds[i]?.id || String(r.target) !== String(rounds[i].target))) rec = db.days[day] = { r: [] };
  G = { daily: true, day, rounds, rec };
  app.dataset.daily = '1';
  if (store.finished(rec)) return showResult();
  const at = rec.r.findIndex((r) => !r.done);
  return openRound(at < 0 ? rec.r.length : at);
}
async function startPractice(domain) {
  const pool = await poolP();
  G = { daily: false, domain, pool, rounds: [], rec: { r: [] } };
  app.dataset.daily = '0';
  return openRound(0);
}

async function openRound(i) {
  G.at = i;
  const spec = G.rounds[i] ??= practiceTarget(G.pool, G.domain);
  const c = parseChart(spec.id), my = ++token;
  const rec = G.rec.r[i] ??= { id: spec.id, target: spec.target, tries: [], done: false };
  R = { c, target: spec.target, rec, data: null, index: null };
  chosen = null; busy = false;
  $('modeLabel').textContent = 'Practice: ' + c.D.title;
  progress(); show('play'); setMode('aim');
  $('ask').textContent = `Name ${c.D.a}`;
  $('xl').textContent = c.x.label; $('xv').textContent = c.x.fmt(spec.target[0]);
  $('yl').textContent = c.y.label; $('yv').textContent = c.y.fmt(spec.target[1]);
  chart.set(c, spec.target);
  rec.tries.forEach((t, j) => chart.mark(t.x, t.y, t.n, j === store.best(rec)));
  $('chart').setAttribute('aria-label', `Chart of ${lower(c.x.label)} against ${lower(c.y.label)}. Target: ${c.x.label} ${c.x.fmt(spec.target[0])}, ${c.y.label} ${c.y.fmt(spec.target[1])}.`);
  const one = (/^[aeiou]/.test(c.D.noun) ? 'an ' : 'a ') + c.D.noun;
  input.value = ''; $('plot').disabled = true;
  input.placeholder = rec.tries.length ? 'Second try' : `Type ${one}`; $('guessLabel').textContent = `Your answer: ${one}`;
  message('Loading names…');
  $('ask').focus({ preventScroll: true });
  if (matchMedia('(pointer: fine)').matches) input.focus();
  try {
    const d = await domainData(c.domain);
    if (my !== token) return;
    Object.assign(R, d); idle(); refresh();
    const nx = G.daily && G.rounds[i + 1]; if (nx) domainData(nx.id.split(':')[0]).catch(() => {});
  } catch {
    if (my !== token) return;
    $('assist').replaceChildren(el('p', { textContent: 'The list of names didn’t load. Check your connection.' }), el('button', { textContent: 'Try again', onclick: () => openRound(i) }));
  }
}

function progress() {
  if (!G.daily) return;
  $('progress').replaceChildren(...Array.from({ length: PER_DAY }, (_, i) => {
    const r = G.rec.r[i], done = r?.done;
    const li = el('li', { className: done ? 'done' : i === G.at ? 'now' : '', textContent: done ? store.points(r) : '' });
    li.setAttribute('aria-label', done ? `Target ${i + 1}: ${store.points(r)}` : `Target ${i + 1}${i === G.at ? ', current' : ''}`);
    return li;
  }));
}

// ---- the assist row: messages, completions, questions --------------------------------------
function message(text, ...btns) { const p = el('p'); p.append(...(Array.isArray(text) ? text : [text])); $('assist').replaceChildren(p, ...btns); $('assist').scrollLeft = 0; }
const missText = (t) => { // "3 yrs later, 2.1× too high"
  const a = delta(R.c.x, t.x, R.target[0]), b = delta(R.c.y, t.y, R.target[1]);
  return a === 'exact' && b === 'exact' ? 'exactly on target' : [a === 'exact' ? `${R.c.x.fmt(t.x)} exactly` : a, b === 'exact' ? `${R.c.y.fmt(t.y)} exactly` : b].join(', ');
};
function idle() {
  const r = R.rec;
  if (r.tries.length) {
    const t = r.tries.at(-1);
    message([el('b', { textContent: `${t.acc + t.bonus}` }), ` ${missText(t)}`], el('button', { textContent: `Keep ${store.points(r)}`, onclick: finishRound }));
  } else {
    const pass = el('button', { textContent: 'Pass', onclick: () => { if (pass.dataset.sure) return finishRound(); pass.dataset.sure = 1; pass.textContent = 'Pass for 0?'; } });
    message(`${R.c.D.hint ? R.c.D.hint + '. ' : ''}Just get close. Two tries, best one counts.`, pass);
  }
}
function chip(i, on) {
  const { n, h } = R.data;
  const b = el('button', { type: 'button', className: 'chip' + (on ? ' on' : '') }, el('span', { textContent: n[i] }), h[i] ? el('small', { textContent: h[i] }) : null);
  b.onpointerdown = (e) => e.preventDefault(); // keep the keyboard open
  b.onclick = () => { chosen = i; input.value = n[i]; $('assist').replaceChildren(chip(i, true)); $('assist').scrollLeft = 0; $('plot').disabled = false; say(`${n[i]} selected`); };
  return b;
}
const chips = (q, list) => { $('assist').replaceChildren(...(q ? [el('span', { className: 'q', textContent: q })] : []), ...list.map((i) => chip(i, false))); $('assist').scrollLeft = 0; };

function refresh() {
  if (!R?.index || busy) return;
  const v = input.value; $('plot').disabled = !v.trim();
  if (chosen != null && v === R.data.n[chosen]) return;
  chosen = null;
  if (!v.trim()) return idle();
  const list = R.index.suggest(v, 8);
  if (list.length) chips('', list); else message('');
}
input.addEventListener('input', refresh);

const thing = () => R.c.D.noun;
const NOTES = { countries: { taiwan: 'The World Bank publishes no figures for Taiwan.' } };
function problem(i) { // reasons an entry cannot be plotted, or null
  const { n, v } = R.data, { c } = R, x = v[c.xk][i], y = v[c.yk][i];
  if (R.rec.tries.some((t) => t.n === n[i] && t.x === x && t.y === y)) return `You’ve already plotted ${n[i]}.`;
  const none = x == null ? c.x : y == null ? c.y : null;
  if (none) return `We know ${n[i]}, but have no reliable figure for “${lower(none.label)}”.`;
  if (!onChart(c, x, y)) return `${n[i]} falls outside the edges of this chart.`;
  return null;
}
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = input.value.trim();
  if (!q || busy || !R?.index) return;
  let i = chosen;
  if (i == null) {
    const m = R.index.resolve(q);
    if (m.kind === 'match') i = m.i;
    else if (m.kind === 'choose') { chips('Which one?', m.list); say(`Several match ${q}. Choose one.`); return; }
    else if (m.kind === 'near') { chips('Did you mean', m.list); say(`${q} isn’t in the list. Did you mean ${R.data.n[m.list[0]]}?`); return; }
    else { message(`${NOTES[R.c.domain]?.[normalize(q)] ?? `“${q}” isn’t in our list of ${R.c.D.title.toLowerCase()}.${R.c.domain === 'people' ? ' Only people who have died are.' : ''}`} No try used.`); return; }
  }
  const bad = problem(i);
  if (bad) { message(bad + ' No try used.'); input.select(); return; }
  plot(i);
});

async function plot(i) {
  busy = true; const my = token, { c, target, rec, data } = R;
  const x = data.v[c.xk][i], y = data.v[c.yk][i], s = scoreShot(c, target, x, y, i);
  const t = { n: data.n[i], x, y, acc: s.acc, bonus: s.bonus, tier: s.tier };
  rec.tries.push(t); if (rec.tries.length >= TRIES || s.acc === 100) rec.done = true; // saved before the animation, so a reload cannot undo a try
  if (G.daily) store.save();
  const kb = app.classList.contains('tight');
  input.blur(); input.value = ''; $('plot').disabled = true; chosen = null; message('');
  if (kb) await wait(320); // let the keyboard close so the chart is at full size
  const landed = await chart.plot(x, y, t.n, {
    onLand: () => { navigator.vibrate?.(12); message([el('b', { textContent: `${s.total}` }), ` ${missText(t)}`]); },
  });
  if (!landed || my !== token) return;
  say(`${t.n}: ${c.x.fmt(x)}, ${c.y.fmt(y)}. ${s.total} points. ${missText(t)}.`);
  chart.setBest(store.best(rec));
  if (rec.done) { await wait(650); if (my === token) finishRound(); return; }
  busy = false; input.placeholder = 'Second try'; idle();
  if (matchMedia('(pointer: fine)').matches) input.focus();
}

// ---- reveal ---------------------------------------------------------------------------------
function finishRound() {
  R.rec.done = true; if (G.daily) store.save();
  progress(); reveal(true);
}
const scoreOf = (i) => { const { c, target, data } = R, a = accuracy(distance(c, target, data.v[c.xk][i], data.v[c.yk][i])); return { acc: a, bonus: bonus(a, tierOf(c.D, i)) }; };

async function reveal(animate, back) {
  const { c, target, rec, data } = R, my = token;
  busy = true;
  const pts = [], tx = pos(c.x, target[0]), ty = pos(c.y, target[1]);
  for (let i = 0; i < data.n.length; i++) {
    const vx = data.v[c.xk][i], vy = data.v[c.yk][i]; if (!onChart(c, vx, vy)) continue;
    const x = pos(c.x, vx), y = pos(c.y, vy); pts.push({ x, y, i, name: data.n[i], known: i < c.D.tiers[0], d: Math.hypot(x - tx, y - ty) });
  }
  chart.setField(pts);
  const b = store.best(rec), t = rec.tries[b], got = store.points(rec);
  const v = $('verdict'); v.replaceChildren(el('div', { className: 'n', textContent: animate ? 0 : got }), el('div', {},
    el('h2', { textContent: t ? t.n : 'Passed' }),
    el('p', {}, ...(t ? [el('em', { textContent: `${c.x.fmt(t.x)}, ${c.y.fmt(t.y)}` }), el('br'), t.bonus ? `${t.acc} for aim, +${t.bonus} ${TIER_NAMES[t.tier].toLowerCase()}` : missText(t)] : [`The target was ${c.x.fmt(target[0])}, ${c.y.fmt(target[1])}`]))));
  v.setAttribute('aria-label', `${got} points`);
  setMode('reveal'); chart.fit();
  $('zoom').setAttribute('aria-pressed', 'false'); $('zoom').textContent = 'Zoom in'; $('zoom').disabled = true;
  $('inspect').replaceChildren(el('b', { textContent: pts.length.toLocaleString('en-US') }), ` possible answers`);
  // rank by total first, then by true distance
  const near = pts.slice(0, 400), sc = new Map(near.map((p) => [p, scoreOf(p.i)])), sum = (p) => sc.get(p).acc + sc.get(p).bonus;
  const top = [...near].sort((p, q) => sum(q) - sum(p) || p.d - q.d).slice(0, 3);
  const known = pts.filter((p) => p.known).slice(0, 5);
  const row = (p) => {
    const s = scoreOf(p.i), h = data.h[p.i], a = c.x.fmt(data.v[c.xk][p.i]), o = c.y.fmt(data.v[c.yk][p.i]);
    return el('li', {}, el('button', { type: 'button', onclick: () => { pick(p); $('playScreen').scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); } },
      el('span', { textContent: p.name }), el('small', { textContent: `${a}, ${o}${data.v.staffyear ? ` in ${data.v.staffyear[p.i]}` : ''}${h ? ' · ' + h : ''}` }), el('b', {}, String(s.acc + s.bonus))));
  };
  $('answers').replaceChildren(el('h3', { textContent: 'Best answers on the chart' }), el('ol', {}, ...top.map(row)), el('h3', { textContent: 'Well-known answers nearby' }), el('ol', {}, ...known.map(row)));
  const last = G.daily && G.at === PER_DAY - 1;
  $('next').textContent = back ? 'Back to result' : !G.daily ? 'Another target' : last ? 'See your result' : `Next target, ${G.at + 2} of ${PER_DAY}`;
  $('next').onclick = () => { if (back) return showResult(); if (last) return showResult(true); openRound(G.at + 1); };
  v.focus({ preventScroll: true });
  say(`${got} points. ${top[0] ? `Best available: ${top[0].name}, ${sum(top[0])}.` : ''}`);
  if (animate) { const n = v.querySelector('.n'); const t0 = performance.now(), run = () => { if (my !== token) return; const k = reduced() ? 1 : Math.min(1, (performance.now() - t0) / 900); n.textContent = Math.round(got * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(run); }; run(); }
  await chart.reveal(animate ? 1700 : 0);
  if (my === token) { $('zoom').disabled = false; busy = false; }
}
function pick(p) {
  const { c, data } = R, s = scoreOf(p.i);
  chart.select(p);
  $('inspect').replaceChildren(el('b', { textContent: p.name }), ` ${c.x.fmt(data.v[c.xk][p.i])}, ${c.y.fmt(data.v[c.yk][p.i])}. Worth ${s.acc + s.bonus}`);
}
$('chart').addEventListener('click', (e) => {
  if (!chart.field || $('zoom').disabled) return;
  const r = $('chart').getBoundingClientRect(), p = chart.nearest(e.clientX - r.left, e.clientY - r.top);
  if (p) pick(p);
});
$('zoom').onclick = () => { const on = $('zoom').getAttribute('aria-pressed') !== 'true'; $('zoom').setAttribute('aria-pressed', on); $('zoom').textContent = on ? 'Zoom out' : 'Zoom in'; chart.zoom(on); };

// ---- result ---------------------------------------------------------------------------------
function mini(r) { // the round redrawn at thumbnail size
  const c = parseChart(r.id), S = 52, X = (v) => (pos(c.x, v) * S).toFixed(1), Y = (v) => ((1 - pos(c.y, v)) * S).toFixed(1);
  const x = X(r.target[0]), y = Y(r.target[1]), t = r.tries[store.best(r)];
  return `<svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true" fill="none"><rect x=".5" y=".5" width="51" height="51" stroke="var(--line)"/><path d="M${x} 0V52M0 ${y}H52" stroke="var(--accent)" stroke-width=".75"/>${t ? `<path d="M${x} ${y}L${X(t.x)} ${Y(t.y)}" stroke="var(--ink)"/><circle cx="${X(t.x)}" cy="${Y(t.y)}" r="3" fill="var(--ink)" stroke="var(--bg)"/>` : ''}</svg>`;
}
function showResult(fresh) {
  token++;
  const { rec, day } = G, tot = store.total(rec), s = store.stats(db.days, day);
  $('resNo').textContent = `No. ${day + 1}, ${fmtDate(day)}`;
  $('total').replaceChildren(String(tot), el('small', { textContent: 'of 500' }));
  const near = rec.r.filter((r) => store.points(r) >= 90).length;
  const line = tot > 500 ? 'Past perfect, on obscurity.' : tot === 500 ? 'A perfect score.' : near ? `${near} of 5 inside the 90 ring.` : `Your closest was ${Math.max(...rec.r.map(store.points))}.`;
  $('resLine').textContent = [line, s.streak > 1 ? `${s.streak} days in a row.` : '', s.played > 1 && tot >= s.best ? 'Your best yet.' : ''].filter(Boolean).join(' ');
  $('rows').replaceChildren(...rec.r.map((r, i) => {
    const t = r.tries[store.best(r)], c = parseChart(r.id), b = el('button', { type: 'button', onclick: () => review(i) });
    b.innerHTML = mini(r);
    b.append(el('span', {}, t ? t.n : 'Passed', el('small', { textContent: `${c.x.label}, ${lower(c.y.label)}` })), el('b', { textContent: store.points(r) }));
    return el('li', {}, b);
  }));
  show('result'); $('resultScreen').scrollTop = 0; tick();
  if (fresh) $('total').focus({ preventScroll: true });
}
async function review(i) {
  const r = G.rec.r[i], c = parseChart(r.id), my = ++token;
  G.at = i; progress();
  try { const d = await domainData(c.domain); if (my !== token) return; R = { c, target: r.target, rec: r, ...d }; } catch { return; }
  show('play'); setMode('reveal'); chart.set(c, r.target);
  r.tries.forEach((t, j) => chart.mark(t.x, t.y, t.n, j === store.best(r)));
  reveal(false, true);
}
$('share').onclick = async () => {
  const s = store.stats(db.days, G.day), top = window.top === window;
  const text = shareWith(s.streak, top && location.protocol.startsWith('http') ? location.origin + location.pathname : '');
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); $('share').textContent = 'Copied'; say('Result copied'); setTimeout(() => { $('share').textContent = 'Share result'; }, 1800); } catch { $('shareText').value = text; $('shareDialog').showModal(); $('shareText').select(); }
};
const shareWith = (streak, url) => store.shareText(G.rec, G.day + 1, streak, url);
const fmtDate = (d) => dateOf(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function tick() {
  const n = new Date(), m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1), s = Math.max(0, Math.ceil((m - n) / 60000));
  $('countdown').textContent = G?.daily && G.day !== Math.max(0, dayIndex()) ? 'A new puzzle is ready.' : `Next puzzle in ${Math.floor(s / 60)} h ${String(s % 60).padStart(2, '0')} min`;
}
setInterval(() => { if (app.dataset.screen === 'result') tick(); if (app.dataset.screen === 'home') homeText(); }, 20000);

// ---- record ---------------------------------------------------------------------------------
$('toStats').onclick = $('resStats').onclick = () => {
  const s = store.stats(db.days, Math.max(0, dayIndex())), T = s.totals.slice(-30);
  const fig = (n, l) => el('div', {}, el('b', { textContent: n }), el('span', { textContent: l }));
  const box = el('div', {}, el('div', { className: 'figs' }, fig(s.streak, 'Streak, days'), fig(s.longest, 'Longest streak'), fig(s.played, 'Days played'), fig(s.best || '–', 'Best score'), fig(s.mean || '–', 'Average')));
  if (T.length > 1) {
    const W = 400, H = 130, X = (i) => 8 + (i * (W - 16)) / Math.max(1, T.length - 1), Y = (v) => H - 6 - (v / 550) * (H - 12), h = el('div');
    h.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Your last ${T.length} scores"><path d="M0 ${H - 1}H${W}" stroke="var(--ink)"/><path d="M0 ${Y(s.mean)}H${W}" stroke="var(--accent)"/>${T.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="3.5" fill="var(--ink)"/>`).join('')}</svg>`;
    box.append(h, el('p', { textContent: `Your last ${T.length} scores, with your average marked.` }));
  } else box.append(el('p', { textContent: s.played ? 'Your record is kept on this device only.' : 'Finish a daily set of five to start a streak. Your record is kept on this device only.' }));
  $('stats').replaceChildren(box); $('statsDialog').showModal();
};
$('toAbout').onclick = async () => {
  $('aboutDialog').showModal();
  try {
    const { data } = await domainData('countries');
    $('aboutDate').textContent = `Figures were collected on ${new Date(data.date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
    const y = {}; for (const [k, v] of Object.entries(data.years)) (y[v] ??= []).push(lower(DOMAINS.countries.axes[k].label));
    $('wbYears').textContent = Object.entries(y).map(([k, v]) => `${k}: ${v.join(', ')}.`).join(' ');
  } catch { /* the credits still read without the dates */ }
};
$('help').onclick = () => $('howDialog').showModal();
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d) d.close(); });

// ---- home, practice ---------------------------------------------------------------------------
function homeText() {
  const day = Math.max(0, dayIndex()), rec = db.days[day], n = rec?.r.filter((r) => r.done).length ?? 0;
  $('today').textContent = `No. ${day + 1}, ${fmtDate(day)}`;
  $('play').textContent = store.finished(rec) ? `See today’s result: ${store.total(rec)}` : rec?.r.length ? `Continue, target ${Math.min(PER_DAY, n + 1)} of ${PER_DAY}` : 'Play today’s five';
}
function home() { token++; busy = false; chart.reset(); homeText(); show('home'); demo.start(); }
const guard = (fn) => async () => { const b = document.activeElement; try { await fn(); } catch (e) { console.error(e); if (b?.id === 'play') b.textContent = 'Couldn’t load. Tap to retry'; } };
$('home').onclick = home;
$('play').onclick = guard(startDaily);
$('toPractice').onclick = $('resPractice').onclick = () => { token++; app.dataset.daily = '0'; $('modeLabel').textContent = ''; show('practice'); };
$('domains').append(...[['', { title: 'Anything', axis: 'All eight subjects' }], ...Object.entries(DOMAINS)].map(([d, D]) => {
  const labels = D.axis ?? [...new Set(D.charts.flat())].slice(0, 3).map((k) => lower(D.axes[k].label)).join(', ');
  return el('li', {}, el('button', { type: 'button', onclick: guard(() => startPractice(d)) }, el('span', { textContent: D.title }), el('small', { textContent: labels })));
}));

// the home chart plays itself: real countries landing near a real target
const demo = {
  on: false, ch: null,
  async start() {
    if (this.on) return; this.on = true; const id = this.id = (this.id || 0) + 1;
    this.ch ??= new Chart($('demo'), document.querySelector('.demo'), { plain: true });
    const c = parseChart('countries:gdp:life'), target = [9000, 76]; this.ch.set(c, target);
    let d; try { d = await domainData('countries'); } catch { return; }
    const live = () => this.on && this.id === id;
    if (!live()) return;
    const { n, v } = d.data, pts = n.map((name, i) => ({ i, name, x: pos(c.x, v.gdp[i]), y: pos(c.y, v.life[i]) })).filter((p) => onChart(c, v.gdp[p.i], v.life[p.i]));
    for (const p of pts) { p.known = p.i < 40; p.d = Math.hypot(p.x - pos(c.x, target[0]), p.y - pos(c.y, target[1])); }
    const line = (name, s) => $('demoLine').replaceChildren(el('b', { textContent: name }), s == null ? '' : ` scores ${s}`);
    while (live()) {
      this.ch.set(c, target); $('demoLine').textContent = `Name a country: ${c.x.fmt(target[0])} per person, living to ${target[1]}`;
      await new Promise((r) => setTimeout(r, reduced() ? 0 : 1500)); if (!live()) return;
      for (const name of ['Japan', 'Colombia']) {
        const i = n.indexOf(name), s = scoreShot(c, target, v.gdp[i], v.life[i], 0); line(name);
        if (!await this.ch.plot(v.gdp[i], v.life[i], name, { onLand: () => line(name, s.acc) }) || !live()) return;
        await wait(1100); if (!live()) return;
      }
      this.ch.setField(pts); await this.ch.reveal(); if (!live()) return;
      if (reduced()) return;
      await wait(5200);
    }
  },
  stop() { this.on = false; this.ch?.reset(); },
};

// ---- viewport: stay above the on-screen keyboard -------------------------------------------------
function fitViewport() {
  const vv = window.visualViewport, h = vv?.height ?? innerHeight, st = document.documentElement.style;
  st.setProperty('--vh', h + 'px'); st.setProperty('--top', (vv?.offsetTop ?? 0) + 'px');
  const tight = h < 470;
  app.classList.toggle('tight', tight);
  if (tight) st.setProperty('--side', Math.max(120, Math.min(h - 54 - 52 - 16 - 26, app.clientWidth * 0.62)) + 'px');
}
visualViewport?.addEventListener('resize', fitViewport); visualViewport?.addEventListener('scroll', fitViewport); addEventListener('resize', fitViewport);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (app.dataset.screen === 'home') homeText(); if (app.dataset.screen === 'result') tick(); } });
fitViewport(); home(); poolP().catch(() => {});
