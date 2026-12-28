// Everything the game remembers lives in one localStorage entry on this device.
import { PER_DAY } from './daily.js';
const KEY = 'crosshairs.v1';
let mem = null;
export function load() {
  if (mem) return mem;
  try { mem = JSON.parse(localStorage.getItem(KEY)); } catch { /* private mode or corrupt: start clean */ }
  if (!mem || typeof mem !== 'object' || typeof mem.days !== 'object' || !mem.days) mem = { days: {} };
  return mem;
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* play on without saving */ } }

export const best = (r) => r.tries.reduce((b, t, i) => (b < 0 || t.acc + t.bonus > r.tries[b].acc + r.tries[b].bonus ? i : b), -1);
export const points = (r) => { const b = best(r); return b < 0 ? 0 : r.tries[b].acc + r.tries[b].bonus; };
export const total = (day) => day.r.reduce((s, r) => s + points(r), 0);
export const finished = (day) => !!day && day.r.length === PER_DAY && day.r.every((r) => r.done);

export function stats(days, today) {
  const played = Object.keys(days).map(Number).filter((d) => finished(days[d])).sort((a, b) => a - b);
  const has = new Set(played);
  let longest = 0, run = 0, prev = null;
  for (const d of played) { run = prev === d - 1 ? run + 1 : 1; longest = Math.max(longest, run); prev = d; }
  let streak = 0, d = has.has(today) ? today : today - 1; // today's puzzle still open does not break a streak
  while (has.has(d)) { streak++; d--; }
  const totals = played.map((p) => total(days[p]));
  return { played: played.length, streak, longest, best: Math.max(0, ...totals), mean: totals.length ? Math.round(totals.reduce((a, b) => a + b, 0) / totals.length) : 0, totals };
}

const glyph = (n) => (n >= 90 ? '◉' : n >= 75 ? '◎' : n >= 50 ? '○' : '·');
/** Scores only: no axes, targets or answers. */
export function shareText(day, no, streak, url = '') {
  const s = day.r.map((r) => glyph(points(r)) + points(r)).join(' ');
  return [`Crosshairs ${no}: ${total(day)}/500${streak > 1 ? `, ${streak}-day streak` : ''}`, s, url].filter(Boolean).join('\n');
}
