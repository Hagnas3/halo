import { G, dist } from './util.js';

/** Several people on one screen. `G.players` are all of them, and the first one is the
 * host: the open path, the lit braziers and the world belong to that character.
 * `G.player` is whoever acts right now. A blow, a shot or a spell that goes on by itself
 * remembers whose it is, so that it always counts with the right gear and skills. */
export const SEATS = 4;
export const SEAT_HUE = ['#ffd27a', '#7cc4ff', '#a4e07c', '#e79be0'];
export const living = () => G.players.filter((p) => !p.dead);
export const allDown = () => G.players.every((p) => p.dead);
export const several = () => G.players.length > 1;
/** Does something in the name of a player. */
export const as = (p, fn) => {
  const was = G.player;
  G.player = p;
  try {
    return fn();
  } finally {
    G.player = was;
  }
};
export const nearestHero = (o, l = living()) => {
  let b = null;
  for (const p of l) if (!b || dist(p, o) < dist(b, o)) b = p;
  return b;
};
/** How much more an enemy can take when more people hit it. */
export const tougher = (boss) => 1 + (G.players.length - 1) * (boss ? 0.8 : 0.6);
/** The middle of everybody who stands. */
export const middle = () => {
  let l = living();
  if (!l.length) l = G.players;
  const xs = l.map((p) => p.x),
    zs = l.map((p) => p.z),
    y = G.gfx.yaw,
    c = Math.cos(y),
    s = Math.sin(y),
    a = l.map((p) => p.x * c - p.z * s),
    b = l.map((p) => p.x * s + p.z * c);
  if (l.length === 1) return { x: xs[0], z: zs[0], w: 0, h: 0 };
  const A = (Math.min(...a) + Math.max(...a)) / 2,
    B = (Math.min(...b) + Math.max(...b)) / 2;
  return { x: A * c + B * s, z: -A * s + B * c, w: Math.max(...a) - Math.min(...a), h: Math.max(...b) - Math.min(...b) };
};
/** The screen holds everybody together: nobody walks further away from the others than it can show. */
export const LEASH = { w: 27, h: 17 };
export function leash() {
  const l = living();
  if (l.length < 2) return;
  const y = G.gfx.yaw,
    c = Math.cos(y),
    s = Math.sin(y);
  for (const [ux, uz, max] of [
    [c, -s, LEASH.w],
    [s, c, LEASH.h],
  ]) {
    const at = (p) => p.x * ux + p.z * uz,
      lo = l.reduce((a, b) => (at(b) < at(a) ? b : a)),
      hi = l.reduce((a, b) => (at(b) > at(a) ? b : a)),
      over = at(hi) - at(lo) - max;
    if (over <= 0) continue;
    // Whoever went the wrong way comes back. Two who pull apart share it.
    const a = Math.max(0, lo.wasX * ux + lo.wasZ * uz - at(lo)),
      b = Math.max(0, at(hi) - (hi.wasX * ux + hi.wasZ * uz)),
      k = a + b > 1e-6 ? a / (a + b) : 0.5;
    for (const [p, by] of [
      [lo, over * k],
      [hi, -over * (1 - k)],
    ]) {
      p.x += ux * by;
      p.z += uz * by;
      if (by) G.world.collide(p);
    }
  }
}
