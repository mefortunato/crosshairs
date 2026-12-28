import { pos } from './domains.js';

// Distance is measured on the chart exactly as drawn: a square, so what looks close is close.
export const BULL = 0.015;
const FALL = 0.2, POWER = 1.15;

export const distance = (c, target, vx, vy) =>
  Math.hypot(pos(c.x, vx) - pos(c.x, target[0]), pos(c.y, vy) - pos(c.y, target[1]));

/** 100 in the bullseye, about 87 at 5% of the chart's width, 69 at 10%, 40 at 20%, 6 at 50%. */
export const accuracy = (d) => (d <= BULL ? 100 : Math.min(99, Math.round(100 * Math.exp(-(((d - BULL) / FALL) ** POWER)))));

/** Chart radius at which a given accuracy is reached; used to draw the rings. */
export const radiusFor = (s) => BULL + FALL * (-Math.log(s / 100)) ** (1 / POWER);

export const BONUS = [0, 3, 6, 10];
export const tierOf = (D, rank) => { const t = D.tiers.findIndex((n) => rank < n); return t < 0 ? 3 : t; };

/** Up to +10, scaled by accuracy and only for shots worth 50 or more, so obscurity never beats aim. */
export const bonus = (acc, tier) => (acc >= 50 ? Math.round((BONUS[tier] * acc) / 100) : 0);

export function scoreShot(c, target, vx, vy, rank) {
  const acc = accuracy(distance(c, target, vx, vy));
  const tier = tierOf(c.D, rank);
  const b = bonus(acc, tier);
  return { acc, tier, bonus: b, total: acc + b };
}
