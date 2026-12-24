/** More enemies: two or three for each land, every one with a trick of its own.
 * Their figures are in figures.js. foes.js hands over the blows it has made. */
import { G, R, TAU, angDiff, angTo, clamp, damp } from './util.js';
import { CRACK, HOOP, LINE } from './fx.js';
import { after, allies, blast, every, foesIn, inCone, inLine, shoot, strike, warn, warnDisc, zone } from './combat.js';

/** Can no longer finish what it began. */
const broken = (f) => f.gone || f.stun > 0 || f.frozen > 0;

/** A ring that runs outwards over the ground. Dodge through it. */
function ripple(f, x, z, max, dmg, type, c) {
  const hit = new Set();
  let r = 0.8;
  zone({
    life: max / 7.5,
    update(dt, q) {
      const was = r;
      r += 7.5 * dt;
      if ((q.m = (q.m || 0) + dt) > 0.03) {
        q.m = 0;
        G.fx.mark({ x, z, r: r + 0.3, kind: HOOP, life: 0.11, c, k: 0.55, fin: 0, fout: 0.1 });
      }
      for (const t of allies()) {
        const d = Math.hypot(t.x - x, t.z - z);
        if (!hit.has(t) && d < r + 0.2 && d > was - 0.5) {
          hit.add(t);
          strike(t, dmg, type, f, { push: 5 });
        }
      }
    },
  });
}

export const horde = ({ swipe, charged, burning, spawn, SHIELD }) => ({
  // The wood -------------------------------------------------------------------
  tusker: {
    rig: 'tusker',
    life: 1.9,
    dmg: 1.3,
    speed: 4.6,
    r: 0.65,
    mass: 3,
    ring: [3, 7],
    pace: 0.5,
    runs: true,
    top: 1.5,
    pack: [1, 3],
    attacks: [
      swipe(1.7, 0.8, 0.9, 'phys', { n: 'gore', wind: 0.5, rec: 0.5, push: 5 }),
      {
        n: 'paw',
        range: 11,
        min: 2.6,
        wind: 0.95,
        rec: 0.3,
        cd: 4,
        sight: true,
        start(f) {
          G.audio.voice('tusker', 'wake', f.x, f.z);
          for (const t of [0.12, 0.45]) after(t, () => !broken(f) && G.fx.smoke(f.x, 0.1, f.z, '#4c4038', 3, 0.4, 0.7, 0.5, 0.7));
          warn(
            { kind: LINE, x: f.x, z: f.z, r: 1.5, len: 10, rot: f.rot },
            0.95,
            () => (f.dash = { rot: f.rot, v: 16, t: 0.65, dmg: 1.2, push: 10, wall: true, dust: true }),
            f,
          );
        },
      },
    ],
  },
  raven: {
    rig: 'raven',
    life: 0.32,
    dmg: 0.65,
    speed: 5.4,
    r: 0.4,
    mass: 0.4,
    ring: [1, 5],
    pace: 0.6,
    weave: 1.1,
    evade: 0.25,
    restless: true,
    top: 2.2,
    gib: '#22242e',
    pack: [4, 7],
    attacks: [
      {
        n: 'swoop',
        range: 5.5,
        wind: 0.5,
        rec: 0.3,
        cd: 1.8,
        start(f) {
          after(0.5, () => {
            if (!broken(f)) f.dash = { rot: f.rot, v: 14, t: 0.4, dmg: 1 };
          });
        },
      },
    ],
    tick(f, dt) {
      f.dive = damp(f.dive || 0, f.dash || (f.at && f.at.t > 0.3) ? 1 : 0, f.dash ? 16 : 7, dt);
    },
  },
  seer: {
    rig: 'seer',
    life: 1.05,
    dmg: 0.85,
    speed: 2.5,
    r: 0.5,
    mass: 1,
    keep: [5, 9],
    gib: '#46503a',
    pack: [1, 2],
    arms: (f) => ({ hands: { hold: 'staff', parry: 0.08 }, kit: ['bough', ...(R() < 0.4 + f.elite * 0.3 ? ['belt'] : [])] }),
    attacks: [
      swipe(1.8, 0.9, 0.9, 'phys', { n: 'slash', near: true, wind: 0.6, cd: 2.6, push: 6 }),
      // Birds, when there are none.
      {
        n: 'invoke',
        range: 12,
        wind: 1,
        rec: 0.7,
        cd: 11,
        start(f) {
          after(1, () => {
            if (broken(f)) return;
            f.flock = (f.flock || []).filter((e) => !e.gone);
            for (let i = f.flock.length; i < 3; i++) {
              const a = R() * TAU,
                q = G.world.near(f.x + Math.cos(a) * 1.8, f.z + Math.sin(a) * 1.8, 4),
                e = spawn('raven', q.x, q.z, f.lvl, { frac: 0.8 });
              e.woke = e.called = true;
              f.flock.push(e);
            }
          });
        },
      },
      // Roots come up under you, one after the other.
      {
        n: 'invoke',
        range: 11,
        wind: 0.8,
        rec: 0.7,
        cd: 3,
        sight: true,
        start(f) {
          const n = f.lvl < 6 ? 2 : 3;
          for (let i = 0; i < n; i++)
            after(0.35 + i * 0.4, () => {
              const t = f.target;
              if (broken(f) || !t) return;
              const x = t.x + (t.vx || 0) * 0.25,
                z = t.z + (t.vz || 0) * 0.25;
              G.fx.mark({ x, z, r: 1.5, kind: CRACK, life: 1.1, c: '#80c040' });
              for (let k = 0; k < 3; k++) after(k * 0.2, () => G.fx.chunk(x, 0.1, z, '#3c3020', 2, 2, 0.5));
              warnDisc(x, z, 1.25, 0.8, f.dmg, 'phys', null, {
                boom: () => {
                  for (let k = 0; k < 5; k++) G.fx.spike('root', x + R.range(-0.7, 0.7), z + R.range(-0.7, 0.7), { s: R.range(0.7, 1.15), life: 1 });
                  G.fx.chunk(x, 0.3, z, '#3c3020', 5, 4, 0.7);
                  G.audio.hit('phys', x, z);
                },
              });
            });
        },
      },
    ],
  },

  // The crypt ------------------------------------------------------------------
  weaver: {
    rig: 'weaver',
    life: 0.95,
    dmg: 0.95,
    speed: 4.4,
    r: 0.6,
    mass: 1.1,
    ring: [1, 6],
    pace: 0.6,
    weave: 0.6,
    evade: 0.2,
    top: 1.2,
    blood: 'poison',
    gib: '#4c4458',
    pack: [2, 4],
    attacks: [
      swipe(1.6, 0.7, 0.9, 'phys', { n: 'bite', wind: 0.45, rec: 0.4 }),
      {
        n: 'bite',
        range: 5.5,
        min: 2.4,
        wind: 0.6,
        rec: 0.5,
        cd: 4,
        start(f) {
          after(0.6, () => {
            if (!broken(f)) f.dash = { rot: f.rot, v: 15, t: 0.32, dmg: 1.15, arc: 1.1 };
          });
        },
      },
      // The web slows whoever it catches.
      {
        n: 'spit',
        range: 10,
        min: 3.5,
        wind: 0.65,
        rec: 0.5,
        cd: 6,
        sight: true,
        start(f) {
          after(0.35, () => {
            if (broken(f)) return;
            for (const a of f.lvl > 16 ? [-0.22, 0, 0.22] : [0])
              shoot({
                team: 0,
                rig: 'web',
                x: f.x,
                z: f.z,
                y: 0.9,
                rot: f.rot + a,
                v: 12,
                r: 0.4,
                life: 1.1,
                dmg: f.dmg * 0.4,
                type: 'cold',
                src: f,
                hit: (t) => {
                  if (t === G.player) t.chill = Math.max(t.chill, 2.6);
                  G.fx.smoke(t.x, 0.6, t.z, '#d8dce0', 5, 0.5, 0.8, 0.3, 0.7);
                },
              });
            G.audio.whoosh(1.4, f.x, f.z);
          });
        },
      },
    ],
  },
  bellman: {
    rig: 'bellman',
    life: 3,
    dmg: 1.6,
    speed: 2.1,
    r: 0.8,
    mass: 4,
    ring: [1.5, 6],
    pace: 0.35,
    top: 2.8,
    slowTurn: 3.2,
    gib: '#54485c',
    pack: [1, 1],
    arms: () => ({ hands: { hold: 'great', parry: 0.1 }, kit: ['bell'] }),
    attacks: [
      swipe(2.9, 1.15, 1, 'phys', { n: 'sweep', wind: 0.85, rec: 0.8, step: 0.5, cd: 2, push: 9 }),
      // One stroke of the bell: a ring over the ground, and all who hear it hurry.
      {
        n: 'toll',
        range: 9,
        wind: 1.3,
        rec: 1.1,
        cd: 7,
        big: 'holy',
        start(f) {
          after(1.3, () => {
            if (broken(f)) return;
            const x = f.x + Math.sin(f.rot) * 1.3,
              z = f.z + Math.cos(f.rot) * 1.3;
            G.audio.bell(x, z);
            G.fx.explode(x, z, 1.5, 'holy', { shake: 0.25 });
            G.fx.light(x, 1.4, z, '#ffc860', 26, 0.5, 9);
            ripple(f, x, z, 9, f.dmg * 0.8, 'phys', '#ffb850');
            for (const e of foesIn(f.x, f.z, 10))
              if (e !== f && !e.boss) {
                e.fury = 4;
                e.wait = 0;
                G.fx.embers(e.x, 0.4, e.z, 0.5, 6, 'holy', 2);
              }
          });
        },
      },
    ],
  },

  // The forge ------------------------------------------------------------------
  thrall: {
    rig: 'thrall',
    life: 1.5,
    dmg: 1.2,
    speed: 3.2,
    r: 0.55,
    mass: 1.8,
    ring: [0.8, 5],
    gib: '#7c5c4c',
    res: { fire: 0.5 },
    pack: [3, 5],
    arms(f) {
      const heavy = R() < 0.28,
        shield = !heavy && R() < 0.3,
        kit = ['pad', 'padL', 'mail', 'greaveL', 'greaveR'].filter(() => R() < 0.2 + f.elite * 0.3);
      if (heavy)
        return {
          hands: {
            hold: 'great',
            parry: 0.15,
            slow: 0.85,
            attacks: [
              swipe(2.3, 1.1, 1.2, 'phys', { n: 'sweep', wind: 0.75, rec: 0.7, step: 0.6, cd: 1.8 }),
              charged(2.1, 2.5, 'fire', { n: 'smash', wind: 1.25 }),
            ],
          },
          kit: ['maul', ...kit],
        };
      return {
        hands: { hold: shield ? 'shield' : 'one', parry: shield ? 0.5 : 0.22, attacks: shield ? [SHIELD.mace, f.def.attacks[1]] : f.def.attacks },
        kit: ['hammer', shield ? 'round' : 'hammerL', ...kit],
      };
    },
    attacks: [
      swipe(1.9, 0.75, 1, 'phys', { n: ['chop', 'left'], wind: 0.52, rec: 0.42, chain: 0.6, c: '#ff9040' }),
      // Both hands down: the ground opens in a line and burns.
      {
        n: 'slam',
        range: 6.5,
        min: 1.8,
        wind: 0.95,
        rec: 0.8,
        cd: 6.5,
        big: 'fire',
        start(f) {
          warn(
            { kind: LINE, x: f.x, z: f.z, r: 1.2, len: 7, rot: f.rot },
            0.95,
            ({ rot }) => {
              G.gfx.shake(0.18);
              G.audio.hit('fire', f.x, f.z);
              for (let k = 1; k < 7; k++)
                after(k * 0.04, () => {
                  const x = f.x + Math.sin(rot) * k * 1.05,
                    z = f.z + Math.cos(rot) * k * 1.05;
                  G.fx.flames(x, 0.1, z, 0.5, 7, 'fire', 1.1, 3.5);
                  G.fx.chunk(x, 0.2, z, '#4c2418', 2, 4, 0.7);
                  if (k % 2 === 0) burning(x, z, 0.8, 2.2, f.dmg * 0.4, f);
                });
              for (const t of allies()) if (inLine(f.x, f.z, rot, 7, 1.2, t)) strike(t, f.dmg * 1.2, 'fire', f);
            },
            f,
          );
        },
      },
    ],
  },
  salamander: {
    rig: 'salamander',
    life: 1.8,
    dmg: 1.1,
    speed: 3,
    r: 0.7,
    mass: 2.4,
    ring: [1.5, 5],
    pace: 0.45,
    slowTurn: 2.8,
    top: 1.1,
    res: { fire: 0.7 },
    gib: '#6c3424',
    pack: [1, 3],
    attacks: [
      swipe(1.7, 0.7, 1, 'phys', { n: 'bite', wind: 0.5 }),
      // Breath: a cone that sweeps a little from side to side.
      {
        n: 'breathe',
        range: 4.6,
        min: 0.8,
        wind: 1.05,
        rec: 1.05,
        cd: 5,
        sight: true,
        start(f) {
          for (let t = 0; t < 1; t += 0.12)
            after(t, () => !broken(f) && G.fx.motes(f.x + Math.sin(f.rot) * 0.9, 0.5, f.z + Math.cos(f.rot) * 0.9, 0.8, 2, 'fire'));
          after(1.05, () => {
            if (broken(f)) return;
            const r0 = f.rot;
            G.audio.whoosh(0.5, f.x, f.z);
            zone({
              life: 0.8,
              update(dt, z) {
                if (broken(f)) return (z.off = true);
                const rot = r0 + Math.sin((z.t / 0.8) * TAU) * 0.35,
                  x = f.x + Math.sin(rot) * 0.9,
                  y = f.z + Math.cos(rot) * 0.9;
                for (let i = 0; i < 3; i++) {
                  const d = R.range(0.2, 4.6),
                    a = rot + R.range(-0.3, 0.3);
                  G.fx.flames(x + Math.sin(a) * d, 0.35, y + Math.cos(a) * d, 0.1 + d * 0.1, 1, 'fire', 0.7 + d * 0.16, 1.2);
                }
                G.gfx.light(x + Math.sin(rot) * 2, 0.8, y + Math.cos(rot) * 2, '#ff6010', 14, 6);
                every(z, 0.2, dt, () => {
                  for (const t of allies()) if (inCone({ x, z: y }, t, rot, 5, 0.38)) strike(t, f.dmg * 0.42, 'fire', f);
                });
              },
            });
          });
        },
      },
    ],
  },

  // The pass -------------------------------------------------------------------
  berserk: {
    rig: 'berserk',
    life: 1.45,
    dmg: 1.15,
    speed: 4.2,
    r: 0.55,
    mass: 1.6,
    ring: [0.6, 4],
    pace: 0.6,
    evade: 0.12,
    gib: '#a88c78',
    pack: [2, 4],
    arms: (f) => ({
      hands: { hold: 'dual', parry: 0.28 },
      kit: ['axe', 'axeL', ...['belt', 'bracer', 'bracerL', 'greaveL', 'greaveR'].filter(() => R() < 0.3 + f.elite * 0.25)],
    }),
    attacks: [
      swipe(1.9, 0.9, 0.85, 'phys', { n: ['chop', 'left', 'cross'], wind: 0.45, rec: 0.35, step: 0.6, chain: 0.7 }),
      // Turns and turns, and comes along.
      {
        n: 'whirl',
        range: 4.5,
        wind: 1,
        rec: 1.4,
        cd: 8,
        big: 'phys',
        start(f) {
          G.audio.voice('berserk', 'wake', f.x, f.z);
          after(1, () => {
            if (broken(f)) return;
            zone({
              life: 1.05,
              update(dt, z) {
                if (broken(f) || !f.at) return (z.off = true);
                const t = f.target,
                  a = t ? angTo(f, t) : 0;
                f.rot += dt * 17;
                f.x += Math.sin(a) * 3.4 * dt;
                f.z += Math.cos(a) * 3.4 * dt;
                G.world.collide(f);
                every(z, 0.18, dt, () => {
                  G.fx.arc(f.x, f.z, f.rot, 2.1, 1.7, '#c0d8f0', { y: f.scale, k: 0.8, life: 0.2 });
                  G.audio.whoosh(1.1, f.x, f.z);
                });
                if ((z.h = (z.h ?? 0) - dt) <= 0) {
                  z.h = 0.35;
                  blast(f.x, f.z, 2.1, f.dmg * 0.6, 'phys', f, { push: 3 });
                }
              },
            });
          });
        },
      },
    ],
    // Pain only makes it faster.
    tick(f) {
      if (!f.raged && f.hp < f.max * 0.45) {
        f.raged = true;
        f.quickness = (f.quickness || 1) * 1.3;
        f.fury = 9;
        f.aura = Math.max(f.aura || 0, 0.35);
        G.fx.ring(f.x, f.z, 1.6, '#ff5030', 0.35, 1.2);
        G.audio.voice('berserk', 'wake', f.x, f.z);
      }
    },
  },
  howler: {
    rig: 'howler',
    life: 0.8,
    dmg: 0.85,
    speed: 6.2,
    r: 0.55,
    mass: 0.9,
    scale: 1.3,
    top: 1.5,
    ring: [1, 6.5],
    pace: 0.7,
    weave: 0.9,
    evade: 0.2,
    behind: true,
    runs: true,
    res: { cold: 0.4 },
    pack: [4, 6],
    attacks: [
      {
        n: 'bite',
        range: 4,
        wind: 0.45,
        rec: 0.35,
        cd: 1.7,
        start(f) {
          after(0.45, () => {
            if (!broken(f)) f.dash = { rot: f.rot, v: 17, t: 0.26, dmg: 1 };
          });
        },
      },
      // The others answer.
      {
        n: 'howl',
        range: 10,
        min: 2.5,
        wind: 0.9,
        rec: 0.7,
        cd: 14,
        big: 'cold',
        start(f) {
          G.audio.voice('howler', 'die', f.x, f.z, 1.2);
          after(0.9, () => {
            if (broken(f)) return;
            G.fx.ring(f.x, f.z, 6, '#a0d8ff', 0.6, 1.2);
            for (const e of foesIn(f.x, f.z, 11))
              if (!e.boss) {
                e.fury = 5;
                e.wait = Math.min(e.wait, 0.2);
                G.fx.motes(e.x, 0.8, e.z, 0.8, 5, 'cold');
              }
          });
        },
      },
    ],
  },

  // The dark -------------------------------------------------------------------
  gazer: {
    rig: 'gazer',
    life: 1.2,
    dmg: 0.95,
    speed: 2.8,
    r: 0.55,
    mass: 1.1,
    float: true,
    noCorpse: true,
    keep: [5, 9],
    slowTurn: 3.4,
    top: 2.2,
    blood: 'shadow',
    gib: '#5c3478',
    pack: [1, 3],
    attacks: [
      swipe(1.8, 1.4, 0.8, 'shadow', { n: 'spit', near: true, wind: 0.5, cd: 2.4, c: '#c060ff', push: 6 }),
      // It looks at you, and the look burns. It follows, but slowly.
      {
        n: 'gaze',
        range: 10,
        wind: 1.1,
        rec: 1.5,
        cd: 5,
        sight: true,
        start(f) {
          for (let t = 0.1; t < 1; t += 0.14)
            after(t, () => !broken(f) && G.fx.motes(f.x + Math.sin(f.rot) * 0.5, 1.45, f.z + Math.cos(f.rot) * 0.5, 0.9, 2, 'fire'));
          after(1.1, () => {
            if (broken(f)) return;
            G.audio.cast('fire', 0.7, f.x, f.z);
            zone({
              life: 1.25,
              update(dt, z) {
                if (broken(f) || !f.at) return (z.off = true);
                const t = f.target;
                if (t) f.rot += clamp(angDiff(f.rot, angTo(f, t)), -0.62 * dt, 0.62 * dt);
                const s = Math.sin(f.rot),
                  c = Math.cos(f.rot);
                let len = 1;
                while (len < 11 && G.world.free(f.x + s * len, f.z + c * len)) len += 0.5;
                const x = f.x + s * len,
                  y = f.z + c * len;
                if ((z.b = (z.b || 0) - dt) <= 0) {
                  z.b = 0.05;
                  G.fx.bolt([f.x + s * 0.5, 1.4, f.z + c * 0.5], [x, 0.4, y], { c: '#ff8a28', k: 1.1, w: 0.1, j: 0.06, life: 0.08, forks: 0 });
                }
                G.fx.flames(x, 0.15, y, 0.25, 1, 'fire', 0.8);
                G.gfx.light(f.x + s * len * 0.5, 1, f.z + c * len * 0.5, '#ffa030', 12, 7);
                every(z, 0.25, dt, () => {
                  for (const t of allies()) if (inLine(f.x, f.z, f.rot, len, 0.7, t)) strike(t, f.dmg * 0.45, 'fire', f);
                });
              },
            });
          });
        },
      },
    ],
  },
  vigil: {
    rig: 'vigil',
    life: 2.1,
    dmg: 1.5,
    speed: 3.3,
    r: 0.6,
    mass: 2.4,
    ring: [1, 6],
    pace: 0.4,
    noCorpse: true,
    top: 2.5,
    blood: 'shadow',
    gib: '#54487c',
    pack: [1, 3],
    arms: () => ({ hands: { hold: 'great', parry: 0.42 }, kit: ['greatsword'] }),
    attacks: [
      swipe(2.6, 1.15, 1, 'phys', { n: ['sweep', 'smash'], wind: 0.65, rec: 0.55, step: 0.7, cd: 1.6, chain: 0.5, c: '#c080ff' }),
      // Straight through you, and the cut opens a moment later.
      {
        n: 'stab',
        range: 8,
        min: 3,
        wind: 0.85,
        rec: 0.6,
        cd: 5,
        sight: true,
        start(f) {
          warn(
            { kind: LINE, x: f.x, z: f.z, r: 1.3, len: 8, rot: f.rot },
            0.85,
            () => {
              const x = f.x,
                z = f.z,
                rot = f.rot;
              f.dash = { rot, v: 28, t: 0.27, dmg: 1 };
              G.audio.whoosh(0.7, x, z);
              for (let k = 0; k < 6; k++) after(k * 0.04, () => G.fx.embers(f.x, 0.6, f.z, 0.4, 5, 'shadow', 1.5));
              after(0.75, () => {
                for (let k = 1; k < 7; k++) G.fx.burst(x + Math.sin(rot) * k * 1.15, 0.8, z + Math.cos(rot) * k * 1.15, 'shadow', 5, 4);
                for (const t of allies()) if (inLine(x, z, rot, 7.5, 1, t)) strike(t, f.dmg * 0.6, 'shadow', f);
              });
              G.fx.mark({ x: x + Math.sin(rot) * 3.7, z: z + Math.cos(rot) * 3.7, r: 1.4, kind: CRACK, life: 1.2, c: '#a050ff' });
            },
            f,
          );
        },
      },
    ],
  },
});
