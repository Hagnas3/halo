import { G, R, TAU, angDiff, angTo, clamp, col, dist, lerp } from './util.js';
import { CRACK, FROST, HUE, LAVA, RUNE, SCORCH, VOID } from './fx.js';
import { FLAME, GLOW, SMOKE } from './particles.js';
import { after, every, foesIn, hurt, inCone, inLine, nearest, roll, shoot, wisp, zone } from './combat.js';
import { Minion } from './foes.js';
import { ARTS } from './arts.js';

const has = (f) => G.player.sheet.f.has(f),
  area = () => G.player.sheet.area;
const hitAll = (l, m, type, o) => {
  for (const f of l) hurt(f, roll(m, type), type, o);
  return l.length;
};
const lineOf = (x, z, rot, len, w) => G.foes.filter((f) => !f.gone && !f.away && inLine(x, z, rot, len, w, f));
const at = (p, rot, d) => ({ x: p.x + Math.sin(rot) * d, z: p.z + Math.cos(rot) * d });
/** How far a straight dash can go before a wall. */
const reach = (p, rot, max) => {
  let d = 0;
  while (d < max && G.world.free(p.x + Math.sin(rot) * (d + 0.7), p.z + Math.cos(rot) * (d + 0.7))) d += 0.4;
  return Math.min(d, max);
};

/** time: seconds from start to end, hit: where in that the blow lands.
 * `range` limits how far from the player the aim point can be. */
export const SKILLS = {
  ...ARTS,
  // Basics, free and always at hand ------------------------------------------
  cleave: {
    name: 'Hewing Blow',
    type: 'phys',
    act: 'swing',
    time: 0.62,
    hit: 0.45,
    text: 'Swings in a wide arc. Every third swing is a slam that hits all around it.',
    fire(p) {
      p.combo = ((p.combo || 0) + 1) % 3;
      const r = 2.7 * area();
      if (p.combo === 0) {
        const c = at(p, p.rot, 1.7);
        G.fx.explode(c.x, c.z, 2.3 * area(), 'phys', { shake: 0.28 });
        hitAll(foesIn(c.x, c.z, 2.3 * area()), 1.5, 'phys', { kb: 5, stun: 1.8 });
        G.skills.quake(c.x, c.z, 3);
        return;
      }
      G.fx.arc(p.x, p.z, p.rot, r + 0.4, 1.25, '#ffc890', { dir: p.combo === 1 ? 1 : -1, tilt: p.combo === 1 ? 0.12 : -0.12 });
      hitAll(
        G.foes.filter((f) => !f.gone && !f.away && inCone(p, f, p.rot, r, 1.2)),
        1,
        'phys',
        { kb: 3 },
      );
      G.audio.whoosh(0.7);
    },
    anim: (p) => ['swing', 'swing2', 'slam'][(p.combo || 0) % 3],
  },
  quickshot: {
    name: "Ullr's Arrow",
    type: 'phys',
    act: 'bow',
    time: 0.46,
    hit: 0.5,
    text: 'A fast arrow that passes through one enemy.',
    fire(p) {
      arrow(p, p.rot, { pierce: 1 });
      G.audio.bow();
    },
  },
  emberbolt: {
    name: 'Muspel Spark',
    type: 'fire',
    act: 'swing2',
    time: 0.52,
    hit: 0.45,
    text: 'Throws a spark that bursts on impact.',
    fire(p) {
      shoot({
        rig: 'ember',
        x: p.x,
        z: p.z,
        rot: p.rot,
        v: 19,
        r: 0.4,
        life: 1.1,
        type: 'fire',
        trail: 'fire',
        light: 'fire',
        dmg: () => roll(0.75, 'fire'),
        ember: true,
        end: (s) => {
          G.fx.burst(s.x, 1, s.z, 'fire', 14, 7);
          G.fx.flames(s.x, 0.6, s.z, 0.6, 6);
          G.fx.light(s.x, 1.4, s.z, '#ff7020', 26, 0.25, 7);
          hitAll(foesIn(s.x, s.z, 1.5 * area()), 0.35, 'fire');
        },
      });
      G.audio.cast('fire');
    },
  },
  soulbolt: {
    name: "Hel's Whisper",
    type: 'shadow',
    act: 'point',
    time: 0.56,
    hit: 0.45,
    text: 'A skull that seeks out enemies and passes through two of them.',
    fire(p) {
      shoot({
        rig: 'skull',
        x: p.x,
        z: p.z,
        rot: p.rot,
        v: 13,
        r: 0.45,
        life: 1.7,
        home: 3.2,
        pierce: 2,
        type: 'shadow',
        trail: 'shadow',
        light: 'shadow',
        dmg: () => roll(0.85, 'shadow'),
      });
      G.audio.cast('shadow');
    },
  },

  // Ironbound ------------------------------------------------------------------
  faultline: {
    name: "Ymir's Rift",
    type: 'phys',
    cost: 11,
    cd: 3.2,
    act: 'slam',
    time: 0.75,
    hit: 0.5,
    text: 'Splits the ground in a long line. The crack stays open for 5 seconds and erupts again if you slam near it.',
    fire(p) {
      const a = has('m:faultline') ? [-0.42, 0, 0.42] : [0];
      G.gfx.shake(0.3);
      G.audio.boom('phys', 0.6, p.x, p.z);
      for (const o of a) {
        const rot = p.rot + o,
          L = 9 * area(),
          w = 1.9,
          crack = { x: p.x, z: p.z, rot, L, w, t: 0 };
        for (let i = 1; i <= 9; i++) {
          const c = at(p, rot, (i / 9) * L);
          if (!G.world.free(c.x, c.z)) {
            crack.L = (i / 9) * L;
            break;
          }
          after(i * 0.028, () => {
            G.fx.spike('rock', c.x, c.z, { s: 0.6 + i * 0.05, life: 0.9 });
            G.fx.smoke(c.x, 0.1, c.z, '#4c4034', 2, 0.6, 0.9, 1.2, 0.7);
            G.fx.mark({ x: c.x, z: c.z, r: 1.3, kind: CRACK, life: 5, c: '#ff8030' });
            if (i % 3 === 0) G.fx.chunk(c.x, 0.3, c.z, '#5a5048', 3, 5);
          });
        }
        after(0.1, () => hitAll(lineOf(p.x, p.z, rot, crack.L, w), 1.9, 'phys', { kb: 2, stun: 2 }));
        zone({ life: 5, crack });
      }
      G.skills.quake(p.x, p.z, 2.2);
    },
  },
  bullrush: {
    name: "Gullinbursti's Rush",
    type: 'phys',
    cost: 14,
    cd: 6,
    act: 'thrust',
    time: 0.6,
    hit: 0.15,
    text: 'Charges through enemies behind your shield, knocking them aside. Driving into a wall sends out a shockwave.',
    fire(p, a) {
      const L = reach(p, p.rot, 10),
        rot = p.rot,
        seen = new Set(),
        k0 = G.stats.kills;
      p.dash = {
        rot,
        v: 24,
        t: L / 24,
        step: () => {
          G.fx.smoke(p.x, 0.1, p.z, '#4c443c', 1, 0.4, 0.8, 0.7, 0.6);
          G.fx.spray(p.x + Math.sin(rot), 0.8, p.z + Math.cos(rot), rot + R.range(-1.4, 1.4), 'holy', 2, 5);
          for (const f of foesIn(p.x, p.z, 1.5))
            if (!seen.has(f)) {
              seen.add(f);
              hurt(f, roll(1.7, 'phys'), 'phys', { dir: rot + (angDiff(rot, angTo(p, f)) > 0 ? 0.9 : -0.9), kb: 13, stun: 3 });
              G.gfx.shake(0.15);
            }
        },
        end: () => {
          if (L < 9.4) {
            G.fx.explode(p.x + Math.sin(rot), p.z + Math.cos(rot), 3.4 * area(), 'phys', { shake: 0.5 });
            hitAll(foesIn(p.x, p.z, 3.4 * area()), 1.6, 'phys', { kb: 6, stun: 4 });
            G.skills.quake(p.x, p.z, 3.5);
          }
          if (has('m:bullrush') && G.stats.kills > k0) p.cds.bullrush = 0;
        },
      };
      p.ghost = Math.max(p.ghost, L / 24);
      G.audio.whoosh(1.4);
    },
  },
  roar: {
    name: 'Berserkergang',
    type: 'fire',
    cost: 16,
    cd: 11,
    act: 'roar',
    time: 0.8,
    hit: 0.5,
    text: 'Sets nearby enemies alight. For 7 seconds you deal 30% more damage and your slams burst into flame.',
    fire(p) {
      const r = 6 * area(),
        l = foesIn(p.x, p.z, r);
      p.buffs.roar = 7;
      G.fx.ring(p.x, p.z, r, '#ff7020', 0.6, 4);
      G.fx.ring(p.x, p.z, r * 0.7, '#ffc060', 0.5, 4);
      G.fx.flames(p.x, 0.2, p.z, 1.5, 30, 'fire', 1.4, 5);
      G.gfx.ripple(p.x, 1, p.z, 0.045);
      G.gfx.shake(0.45);
      G.fx.light(p.x, 2, p.z, '#ff7020', 130, 0.7, 16);
      G.audio.roar(1);
      hitAll(l, 0.9, 'fire', { ail: 3, stun: 2 });
      if (has('m:roar')) {
        for (const f of l)
          if (!f.heavy) {
            const d = dist(p, f),
              n = angTo(f, p);
            f.kx += Math.sin(n) * d * 6;
            f.kz += Math.cos(n) * d * 6;
          }
        p.gainWard(Math.min(l.length, 12) * p.sheet.life * 0.025);
      }
    },
  },
  magmaheart: {
    name: 'Heart of Muspel',
    type: 'fire',
    cost: 22,
    cd: 16,
    act: 'roar',
    time: 0.6,
    hit: 0.4,
    text: 'A shell of molten rock soaks up damage for 6 seconds, then bursts. The more it soaked up, the bigger the blast.',
    fire(p) {
      p.shell = { left: p.sheet.life * 0.45, took: 0 };
      G.audio.cast('fire', 0.6);
      G.fx.flames(p.x, 0.1, p.z, 1, 24);
      const pop = () => {
        const s = p.shell;
        p.shell = null;
        if (!s) return;
        const k = 2.6 + clamp((s.took / p.sheet.life) * 6, 0, 4),
          r = (3.8 + clamp(s.took / p.sheet.life, 0, 0.5) * 3) * area();
        G.fx.explode(p.x, p.z, r, 'fire', { shake: 0.7 });
        hitAll(foesIn(p.x, p.z, r), k, 'fire', { kb: 8, stun: 2 });
      };
      zone({
        life: 6,
        update(dt, z) {
          if (!p.shell || p.shell.left <= 0 || p.dead) {
            z.off = true;
            return;
          }
          if (R() < dt * 30) G.fx.flames(p.x, R.range(0.2, 1.6), p.z, 0.5, 1, 'fire', 0.7, 1.4);
          G.gfx.light(p.x, 1.3, p.z, '#ff6010', 26, 7);
          if (has('m:magmaheart'))
            every(z, 0.45, dt, () => {
              const f = foesIn(p.x, p.z, 9),
                t = f.length ? R.pick(f) : at(p, R() * TAU, R.range(3, 6));
              lob(p, t.x, t.z, 0.6, 'rock', () => {
                G.fx.explode(t.x, t.z, 1.9 * area(), 'fire', { shake: 0.12 });
                hitAll(foesIn(t.x, t.z, 1.9 * area()), 0.9, 'fire');
              });
            });
        },
        end: pop,
      });
    },
  },
  titanfall: {
    name: "Mjolnir's Fall",
    type: 'phys',
    cost: 40,
    cd: 26,
    act: 'leap',
    time: 0.5,
    hit: 0.3,
    range: 13,
    text: 'You leap out of sight and come down with a hammer the size of a house. Three shockwaves follow.',
    fire(p, a) {
      const t = G.world.near(a.x, a.z),
        x0 = p.x,
        z0 = p.z;
      p.ghost = 1.5;
      p.lock = 1.25;
      p.sky = { t: 0 };
      G.audio.whoosh(1.6);
      G.fx.explode(p.x, p.z, 1.6, 'phys', { shake: 0.2 });
      G.fx.mark({ x: t.x, z: t.z, r: 5 * area(), kind: RUNE, life: 1.15, c: '#ff9030', k: 2 });
      G.gfx.zoomTo = 1.14;
      zone({
        life: 1.05,
        update(dt, z) {
          const u = z.t / z.life;
          p.x = lerp(x0, t.x, clamp(u * 1.3));
          p.z = lerp(z0, t.z, clamp(u * 1.3));
          p.y = 26 * Math.sin(Math.PI * Math.min(1, u * 0.98 + 0.02)) ** 0.7;
          if (u > 0.6)
            G.rigs.add('hammer', {
              x: t.x,
              y: 30 * (1 - (u - 0.6) / 0.4) ** 1.5,
              z: t.z,
              rot: 0.6,
              clock: 0,
              seed: 0,
              scale: 1.35 * Math.sqrt(area()),
            });
        },
        end() {
          p.y = 0;
          p.sky = null;
          G.gfx.zoomTo = 1;
          G.stop = 0.11;
          G.gfx.flash = 0.25;
          const r = 5 * area();
          G.fx.explode(t.x, t.z, r, 'phys', { shake: 1 });
          G.fx.explode(t.x, t.z, r * 0.7, 'fire', { shake: 0 });
          G.gfx.ripple(t.x, 0, t.z, 0.07);
          hitAll(foesIn(t.x, t.z, r), 6.5, 'phys', { kb: 10, stun: 5 });
          G.skills.quake(t.x, t.z, r);
          for (let i = 0; i < 14; i++) {
            const b = (i / 14) * TAU;
            G.fx.spike('rock', t.x + Math.cos(b) * r * 0.85, t.z + Math.sin(b) * r * 0.85, { s: 1.2, life: 2.2, tilt: 0.7 });
          }
          zone({
            life: 1.3,
            update(dt, z) {
              G.rigs.add('hammer', {
                x: t.x,
                y: -0.4 - Math.max(0, z.t - 0.8) * 5,
                z: t.z,
                rot: 0.6,
                pitch: 0.12,
                clock: 0,
                seed: 0,
                scale: 1.35 * Math.sqrt(area()),
                fade: clamp((z.t - 0.8) * 2),
              });
            },
          });
          for (let i = 1; i <= 3; i++)
            after(i * 0.28, () => {
              const q = r + i * 2.2;
              G.fx.ring(t.x, t.z, q, '#ffa050', 0.5, 3);
              G.gfx.shake(0.3);
              hitAll(
                foesIn(t.x, t.z, q).filter((f) => dist(f, t) > q - 4),
                1.5,
                'phys',
                { kb: 5, stun: 2 },
              );
            });
          if (has('m:titanfall')) pool(t.x, t.z, r * 0.85, 8, 0.9);
        },
      });
    },
  },

  // Stalker ----------------------------------------------------------------------
  splitwind: {
    name: 'Huginn and Muninn',
    type: 'phys',
    cost: 9,
    cd: 2.4,
    act: 'bow',
    time: 0.6,
    hit: 0.5,
    text: 'Looses a fan of arrows that turn around and come back to you.',
    fire(p) {
      const full = has('m:splitwind'),
        n = full ? 14 : 5;
      for (let i = 0; i < n; i++) {
        const rot = p.rot + (full ? (i / n) * TAU : (i - (n - 1) / 2) * 0.17);
        let back = false;
        arrow(p, rot, {
          m: 0.85,
          pierce: 99,
          life: 1.5,
          v: 21,
          ghost: true,
          trail: 'holy',
          move: (s, dt) => {
            if (!back && (s.t > 0.55 || !G.world.free(s.x, s.z))) {
              back = true;
              s.hits.clear();
            }
            if (back) {
              s.rot = angTo(s, p);
              s.v = 25;
              s.vx = Math.sin(s.rot) * s.v;
              s.vz = Math.cos(s.rot) * s.v;
              if (dist(s, p) < 1) s.t = 99;
            }
          },
          end() {},
        });
      }
      G.audio.bow(1.3);
      G.audio.whoosh(0.5);
    },
  },
  rimesnare: {
    name: "Skadi's Snare",
    type: 'cold',
    cost: 13,
    cd: 5,
    act: 'swing2',
    time: 0.42,
    hit: 0.45,
    range: 12,
    text: 'Throws a trap. The first enemy to step near it sets off a blast that freezes.',
    fire(p, a) {
      const t = G.world.near(a.x, a.z);
      lob(p, t.x, t.z, 0.35, 'trap', () => {
        G.audio.hit('block', t.x, t.z);
        zone({
          life: 14,
          x: t.x,
          z: t.z,
          update(dt, z) {
            G.rigs.add('trap', { x: t.x, y: 0.05, z: t.z, rot: z.t, clock: z.t, seed: 0 });
            G.gfx.light(t.x, 0.8, t.z, '#60c0ff', 7 + Math.sin(z.t * 8) * 3, 5);
            if (z.t > 0.3 && foesIn(t.x, t.z, 1.7).length) z.off = true;
          },
          end() {
            const r = 3.5 * area();
            G.fx.explode(t.x, t.z, r, 'cold', { shake: 0.3 });
            for (let i = 0; i < 10; i++) {
              const b = (i * TAU) / 10;
              G.fx.spike('ice', t.x + Math.cos(b) * r * R.range(0.4, 0.8), t.z + Math.sin(b) * r * R.range(0.4, 0.8), {
                s: R.range(0.7, 1.1),
                life: 1.8,
                tilt: 0.8,
              });
            }
            hitAll(foesIn(t.x, t.z, r), 2.3, 'cold', { ail: 7 });
          },
        });
      });
    },
  },
  stormpin: {
    name: "Thor's Nail",
    type: 'light',
    cost: 15,
    cd: 7,
    act: 'bow',
    time: 0.6,
    hit: 0.5,
    range: 14,
    text: 'A tall arrow drops from the sky and stands for 8 seconds. Your arrows and hits near it call down lightning.',
    fire(p, a) {
      const t = G.world.near(a.x, a.z),
        old = G.zones.filter((z) => z.pin);
      if (old.length >= (has('m:stormpin') ? 3 : 1)) old[0].off = true;
      G.audio.bow(0.7);
      after(0.28, () => {
        G.fx.bolt([t.x, 16, t.z], [t.x, 0, t.z], { w: 0.4, life: 0.3 });
        G.fx.explode(t.x, t.z, 2.2 * area(), 'light', { shake: 0.25 });
        hitAll(foesIn(t.x, t.z, 2.2 * area()), 1.4, 'light');
        zone({
          life: 8,
          pin: true,
          x: t.x,
          z: t.z,
          cool: 0,
          update(dt, z) {
            z.cool -= dt;
            G.rigs.add('pin', { x: t.x, y: 0, z: t.z, rot: 0, clock: 0, seed: 0 });
            G.gfx.light(t.x, 2, t.z, '#6090ff', 14 + R() * 8, 8);
            if (R() < dt * 6) G.fx.bolt([t.x, 1.8, t.z], [t.x + R.range(-1.5, 1.5), 0.1, t.z + R.range(-1.5, 1.5)], { w: 0.05, life: 0.1 });
            if (z.cool <= 0 && G.shots.some((s) => s.arrow && Math.hypot(s.x - t.x, s.z - t.z) < 3.4)) {
              z.cool = 0.22;
              arcFrom(t.x, 1.7, t.z, 7, 3, 0.95);
            }
            if (has('m:stormpin'))
              every(z, 0.35, dt, () => {
                for (const o of G.zones)
                  if (o.pin && o !== z && o.x > t.x && Math.hypot(o.x - t.x, o.z - t.z) < 16) {
                    G.fx.bolt([t.x, 1.4, t.z], [o.x, 1.4, o.z], { w: 0.16, life: 0.25 });
                    hitAll(lineOf(t.x, t.z, angTo(t, o), Math.hypot(o.x - t.x, o.z - t.z), 1.4), 0.6, 'light');
                  }
              });
          },
          end() {
            G.fx.burst(t.x, 1, t.z, 'light', 14, 6);
          },
        });
      });
    },
  },
  shadowstep: {
    name: "Loki's Double",
    type: 'shadow',
    cost: 14,
    cd: 8,
    act: 'roll',
    time: 0.2,
    hit: 0.1,
    text: 'You vanish and reappear where you aim. The shade you leave behind draws enemies, then explodes.',
    range: 9,
    fire(p, a) {
      const o = { x: p.x, z: p.z },
        rot = p.rot,
        L = Math.min(a.dist, 9),
        t = G.world.near(p.x + Math.sin(rot) * L, p.z + Math.cos(rot) * L, 4);
      puff(o.x, o.z);
      p.x = t.x;
      p.z = t.z;
      p.ghost = 0.45;
      p.act = null;
      puff(p.x, p.z);
      G.audio.cast('shadow', 1.4);
      const twin = has('m:shadowstep'),
        life = twin ? 5 : 1.8,
        sh = { x: o.x, z: o.z, r: 0.5, hp: 1e9, max: 1e9, decoy: true, flash: 0, fall() {}, update() {} };
      G.minions.push(sh);
      zone({
        life,
        shot: 0,
        update(dt, z) {
          z.act = z.act == null ? null : z.act + dt * 2.4;
          const f = nearest(o.x, o.z, 12);
          if (f) z.rot = angTo(o, f);
          G.rigs.add('stalker', {
            x: o.x,
            z: o.z,
            rot: z.rot ?? rot,
            clock: z.t,
            seed: 1,
            walk: 0,
            run: 0,
            tint: [0.12, 0.1, 0.3],
            aura: 0.4,
            act: twin && f ? { n: 'bow', t: (z.t * 2) % 1 } : null,
          });
          if (twin && f)
            every(z, 0.5, dt, () => {
              arrow(o, z.rot, { m: 0.5 });
            });
        },
        end() {
          G.minions.splice(G.minions.indexOf(sh), 1);
          const r = 3.6 * area();
          G.fx.explode(o.x, o.z, r, 'shadow', { shake: 0.3 });
          hitAll(foesIn(o.x, o.z, r), 2.4, 'shadow', { kb: 4 });
        },
      });
    },
  },
  starfall: {
    name: 'Valkyrie Rain',
    type: 'light',
    cost: 38,
    cd: 24,
    act: 'bow',
    time: 0.8,
    hit: 0.5,
    range: 15,
    text: 'For 5 seconds burning arrows rain around your cursor, and follow it.',
    fire(p, a) {
      const c = { x: a.x, z: a.z };
      let n = 0;
      G.audio.bow(0.5);
      G.audio.cast('light', 0.5);
      zone({
        life: 5,
        update(dt, z) {
          const m = G.player.input.aim,
            d = Math.hypot(m.x - c.x, m.z - c.z),
            k = Math.min(d, 9 * dt);
          if (d > 0.1) {
            c.x += ((m.x - c.x) / d) * k;
            c.z += ((m.z - c.z) / d) * k;
          }
          const r = 4.6 * area();
          if (!z.m || z.m.t > 0.4) z.m = G.fx.mark({ x: c.x, z: c.z, r, kind: RUNE, life: 0.6, c: '#80a0ff', fin: 0.3, fout: 0.3 });
          z.m.x = c.x;
          z.m.z = c.z;
          G.gfx.light(c.x, 3, c.z, '#80a0ff', 40, 12);
          every(z, 0.055, dt, () => {
            const b = R() * TAU,
              q = Math.sqrt(R()) * r,
              x = c.x + Math.cos(b) * q,
              y = c.z + Math.sin(b) * q;
            n++;
            if (has('m:starfall') && n % 14 === 0) return meteor(x, y, 2.4 * area(), 2.2, 0.5, 0.45);
            G.fx.p.emit({
              p: [x - 1.6, 13, y - 1],
              v: [1.6 / 0.24, -13 / 0.24, 1 / 0.24],
              life: 0.24,
              s0: 0.09,
              c0: col('#c0d0ff', 5),
              c1: col('#6080ff', 4),
              stretch: 0.32,
              k: 1,
            });
            after(0.23, () => {
              G.fx.burst(x, 0.3, y, 'light', 5, 5);
              if (R() < 0.3) G.fx.ring(x, y, 1.3, '#80a0ff', 0.3, 2);
              if (n % 4 === 0) G.audio.hit('light', x, y);
              hitAll(foesIn(x, y, 1.15), 0.62, 'light', { kb: 0 });
            });
          });
        },
      });
    },
  },

  // Cindermage ----------------------------------------------------------------------
  emberorb: {
    name: "Sol's Ember",
    type: 'fire',
    cost: 14,
    cd: 4.5,
    act: 'cast',
    time: 0.6,
    hit: 0.5,
    text: 'A slow orb that scorches what it passes. Hit it with your own fire to make it grow. It ends in an explosion.',
    fire(p) {
      const twin = has('m:emberorb');
      G.audio.cast('fire', 0.7);
      for (const side of twin ? [1, -1] : [0]) {
        const s = shoot({
          rig: 'sun',
          scale: 0.8,
          x: p.x,
          z: p.z,
          rot: p.rot,
          v: 4.6,
          r: 0.6,
          life: 3.2,
          idle: true,
          type: 'fire',
          trail: 'fire',
          glow: 1.7,
          light: 'fire',
          lightK: 34,
          power: 1,
          orb: true,
          y: 1.2,
          dmg: () => 0,
          k: 0,
          base: { x: p.x, z: p.z },
          move(s, dt) {
            if (twin) {
              s.base.x += Math.sin(p0) * s.v * dt;
              s.base.z += Math.cos(p0) * s.v * dt;
              const q = s.t * 5,
                w = Math.min(1.3, s.t * 3) * side;
              s.x = s.base.x + Math.cos(q) * w;
              s.z = s.base.z + Math.sin(q) * w;
              s.vx = s.vz = 0;
            }
            for (const b of G.shots)
              if (b.ember && Math.hypot(b.x - s.x, b.z - s.z) < 1.1 + s.scale) {
                b.t = 99;
                s.power = Math.min(3, s.power + 0.4);
                s.scale = 0.8 + (s.power - 1) * 0.45;
                s.life += 0.12;
                G.fx.ring(s.x, s.z, 1.6 * s.scale, '#ff9040', 0.3);
              }
            every(s, 0.28, dt, () => {
              const r = (1.8 + s.scale) * area();
              G.fx.ring(s.x, s.z, r, '#ff5010', 0.35, 1.3);
              hitAll(foesIn(s.x, s.z, r), 0.38 * s.power, 'fire', { kb: 0 });
            });
          },
          end(s) {
            const r = (2.4 + s.scale * 1.2) * area();
            G.fx.explode(s.x, s.z, r, 'fire', { shake: 0.3 + s.power * 0.12 });
            hitAll(foesIn(s.x, s.z, r), 1.7 * s.power, 'fire', { kb: 6 });
          },
        });
        const p0 = p.rot;
        void s;
      }
    },
  },
  rimering: {
    name: 'Breath of Niflheim',
    type: 'cold',
    cost: 16,
    cd: 6,
    act: 'cast',
    time: 0.55,
    hit: 0.5,
    text: 'A ring of frost bursts out of you and freezes what it touches.',
    fire(p) {
      const go = (r, m) => {
        G.fx.explode(p.x, p.z, r, 'cold', { shake: 0.35, y: 0.5 });
        for (let k = 0; k < 2; k++)
          for (let i = 0; i < 12 + k * 6; i++) {
            const b = (i / (12 + k * 6)) * TAU + k * 0.2,
              q = r * (0.5 + k * 0.38);
            G.fx.spike('ice', p.x + Math.cos(b) * q, p.z + Math.sin(b) * q, { s: 0.6 + k * 0.4, life: 1.1, delay: k * 0.07, tilt: 0.6 });
          }
        hitAll(foesIn(p.x, p.z, r), m, 'cold', { ail: 6, kb: 4 });
      };
      go(4.4 * area(), 1.8);
      if (has('m:rimering')) after(0.65, () => go(6.8 * area(), 1.8));
    },
  },
  arcstorm: {
    name: "Thor's Chain",
    type: 'light',
    cost: 12,
    cd: 1.1,
    act: 'point',
    time: 0.5,
    hit: 0.45,
    range: 14,
    text: 'Lightning leaps from your hand and jumps between enemies.',
    fire(p) {
      const h = at(p, p.rot, 0.8);
      if (!arcFrom(h.x, 1.5, h.z, 11, has('m:arcstorm') ? 9 : 5, 1.35, p.rot)) {
        const e = at(p, p.rot, 8);
        G.fx.bolt([h.x, 1.5, h.z], [e.x, 0.3, e.z], {});
      }
      G.audio.zap(p.x, p.z);
    },
  },
  cinderstep: {
    name: "Logi's Step",
    type: 'fire',
    cost: 15,
    cd: 6.5,
    act: 'roll',
    time: 0.2,
    hit: 0.1,
    range: 10,
    text: 'You burst into flame and step out of the fire somewhere else. Both ends explode.',
    fire(p, a) {
      const o = { x: p.x, z: p.z },
        rot = p.rot,
        L = Math.min(a.dist, 10),
        t = G.world.near(p.x + Math.sin(rot) * L, p.z + Math.cos(rot) * L, 4),
        r = 2.9 * area();
      for (const q of [o, t]) {
        G.fx.explode(q.x, q.z, r, 'fire', { shake: 0.25 });
      }
      hitAll(new Set([...foesIn(o.x, o.z, r), ...foesIn(t.x, t.z, r)]), 1.7, 'fire', { kb: 5 });
      p.x = t.x;
      p.z = t.z;
      p.ghost = 0.4;
      p.act = null;
      if (has('m:cinderstep')) {
        const n = Math.ceil(dist(o, t) / 1.3);
        for (let i = 0; i <= n; i++) pool(lerp(o.x, t.x, i / n), lerp(o.z, t.z, i / n), 1.1, 4.5, 0.5, true);
      }
    },
  },
  fallingsun: {
    name: "Surtr's Sun",
    type: 'fire',
    cost: 44,
    cd: 22,
    act: 'cast',
    time: 1.1,
    hit: 0.6,
    range: 14,
    text: 'Pulls a burning star out of the sky. The ground burns where it lands.',
    fire(p, a) {
      meteor(a.x, a.z, 5.6 * area(), 7.5, 1.0, 1.5, () => {
        pool(a.x, a.z, 3.6 * area(), 5, 0.7);
        if (has('m:fallingsun'))
          for (let i = 0; i < 6; i++) {
            const b = (i * TAU) / 6 + 0.3;
            after(0.25 + i * 0.09, () => meteor(a.x + Math.cos(b) * 5, a.z + Math.sin(b) * 5, 2.8 * area(), 2.6, 0.45, 0.6));
          }
      });
    },
  },

  // Gravecaller --------------------------------------------------------------------------
  raise: {
    name: 'Wake the Einherjar',
    type: 'shadow',
    cost: 16,
    cd: 1.5,
    act: 'cast',
    time: 0.6,
    hit: 0.5,
    range: 15,
    text: 'Calls up to three bodies near your cursor back to fight for you. You can hold four. With no bodies around, one rises from the earth.',
    fire(p, a) {
      const ar = has('m:raise'),
        max = ar ? 6 : 4,
        l = G.corpses.filter((c) => !c.used && Math.hypot(c.x - a.x, c.z - a.z) < 6).slice(0, 3);
      G.audio.cast('shadow', 0.6);
      if (!l.length) l.push(G.world.near(a.x, a.z));
      for (const c of l) {
        if (c.f) {
          c.used = true;
          c.f.quick = true;
        }
        const mine = G.minions.filter((m) => m.raised && m.by === p);
        if (mine.length >= max) mine[0].fall(true);
        G.fx.mark({ x: c.x, z: c.z, r: 1.4, kind: RUNE, life: 1.1, c: '#a050ff', k: 2 });
        G.fx.flames(c.x, 0.1, c.z, 0.7, 12, 'shadow', 1.1, 3);
        const n = G.minions.filter((m) => m.raised && m.by === p).length;
        G.minions.push(new Minion(c.x, c.z, ar && n % 2 === 1));
      }
    },
  },
  corpsebloom: {
    name: "Nidhogg's Feast",
    type: 'shadow',
    cost: 12,
    cd: 0.9,
    act: 'point',
    time: 0.5,
    hit: 0.45,
    range: 15,
    text: 'Bursts up to three bodies near your cursor. Each hurts by the life it once had.',
    fire(p, a) {
      const l = G.corpses
        .filter((c) => !c.used && Math.hypot(c.x - a.x, c.z - a.z) < 4.5)
        .sort((x, y) => Math.hypot(x.x - a.x, x.z - a.z) - Math.hypot(y.x - a.x, y.z - a.z))
        .slice(0, 3);
      if (!l.length) {
        G.fx.burst(a.x, 0.4, a.z, 'shadow', 8, 3);
        G.ui.float(a.x, 1.5, a.z, 'No bodies here', '#a0a8b0', 14);
        p.cds.corpsebloom = 0.2;
        p.mana += 8;
        return;
      }
      l.forEach((c, i) => after(i * 0.1, () => G.skills.bloom(c.f, 1)));
    },
  },
  bonegarden: {
    name: 'Ribs of Nastrond',
    type: 'phys',
    cost: 18,
    cd: 9,
    act: 'cast',
    time: 0.6,
    hit: 0.5,
    range: 13,
    text: 'A ring of bone closes around the place you aim at. Nothing inside gets out for 4 seconds.',
    fire(p, a) {
      const r = 3.4 * area(),
        more = has('m:bonegarden'),
        x = a.x,
        z0 = a.z,
        held = foesIn(x, z0, r);
      G.audio.boom('phys', 0.5, x, z0);
      for (let i = 0; i < 22; i++) {
        const b = (i / 22) * TAU;
        G.fx.spike('bone', x + Math.cos(b) * (r + 0.3), z0 + Math.sin(b) * (r + 0.3), {
          s: R.range(0.9, 1.25),
          life: 4.1,
          delay: i * 0.008,
          tilt: 0.35,
        });
      }
      hitAll(held, 1.7, 'phys', { stun: 2, kb: 0 });
      G.gfx.shake(0.3);
      zone({
        life: 4,
        update(dt, z) {
          for (const f of held)
            if (!f.gone && !f.heavy) {
              const d = Math.hypot(f.x - x, f.z - z0),
                m = r - f.r;
              if (d > m) {
                f.x = x + ((f.x - x) / d) * m;
                f.z = z0 + ((f.z - z0) / d) * m;
              }
              if (more) {
                f.x -= (f.x - x) * dt * 1.6;
                f.z -= (f.z - z0) * dt * 1.6;
              }
            }
          if (more)
            every(z, 0.7, dt, () => {
              for (let i = 0; i < 7; i++) {
                const b = R() * TAU,
                  q = Math.sqrt(R()) * r * 0.85;
                G.fx.spike('bone', x + Math.cos(b) * q, z0 + Math.sin(b) * q, { s: 0.8, life: 0.55, tilt: 0.5 });
              }
              hitAll(foesIn(x, z0, r), 0.8, 'phys', { kb: 0 });
            });
        },
      });
    },
  },
  soulleash: {
    name: 'Gleipnir',
    type: 'shadow',
    cost: 20,
    cd: 8,
    act: 'point',
    time: 0.5,
    hit: 0.45,
    text: 'Ties you to the three nearest enemies for 5 seconds. Their life flows into yours. Walk too far away and it snaps.',
    fire(p) {
      const used = new Set(),
        more = has('m:soulleash');
      for (let i = 0; i < 3; i++) {
        const f = nearest(p.x, p.z, 11, used);
        if (!f) break;
        used.add(f);
        let on = true;
        const wob = R() * 9;
        G.fx.bolts.push({
          a: [0, 0, 0],
          b: [0, 0, 0],
          c: col('#a040ff', 2.4),
          w: 0.13,
          j: 0.3,
          forks: 0,
          life: 99,
          t: 0,
          live: () =>
            on && [
              [p.x, 1.2, p.z],
              [f.x, 1 * f.scale, f.z],
            ],
        });
        zone({
          life: 5,
          w: 0,
          update(dt, z) {
            if (f.gone || p.dead || dist(p, f) > 14) {
              z.off = true;
              return;
            }
            if (R() < dt * 26) {
              const u = R();
              G.fx.p.emit({
                p: [lerp(f.x, p.x, u * 0.3), 1.1, lerp(f.z, p.z, u * 0.3)],
                v: [(p.x - f.x) * 1.5, Math.sin(wob + z.t * 6), (p.z - f.z) * 1.5],
                life: 0.55,
                s0: 0.16,
                s1: 0.05,
                c0: col('#e0a0ff', 3),
                c1: col('#8030e0', 2),
                k: GLOW,
              });
            }
            every(z, 0.25, dt, () => {
              const v = hurt(f, roll(0.42, 'shadow'), 'shadow', { kb: 0, stun: 0.3 });
              p.heal(Math.min(v * 0.18, p.sheet.life * 0.012), true);
              if (more && ++z.w % 6 === 0) wisp(f.x, f.z, 0.8);
            });
          },
          end() {
            on = false;
          },
        });
      }
      G.audio.cast('shadow', 0.8);
      if (!used.size) {
        p.cds.soulleash = 0.5;
        p.mana += 15;
      }
    },
  },
  hollowstar: {
    name: 'Ginnungagap',
    type: 'shadow',
    cost: 46,
    cd: 26,
    act: 'cast',
    time: 1.0,
    hit: 0.6,
    range: 14,
    text: 'Opens a hole in the world that drags everything in. When it closes, it closes hard.',
    fire(p, a) {
      const x = a.x,
        z0 = a.z,
        more = has('m:hollowstar'),
        life = more ? 5 : 3.6,
        r = 7.5 * area();
      G.audio.void(life);
      G.fx.mark({ x, z: z0, r: 4 * area(), kind: VOID, life: life + 0.1, c: '#9040ff', k: 1.2, fin: 0.5, fout: 0.15 });
      const held = new Set();
      G.gfx.zoomTo = 1.1;
      zone({
        life,
        update(dt, z) {
          const u = clamp(z.t / 0.6);
          G.gfx.light(x, 2.5, z0, '#9040ff', 60, 16);
          for (let i = 0; i < 3; i++) G.fx.motes(x, 1.4, z0, r * R.range(0.3, 0.9), 1, 'shadow');
          G.rigs.add('orb', {
            x,
            y: 1.7,
            z: z0,
            rot: z.t,
            clock: z.t,
            seed: 0,
            scale: (2.4 + Math.sin(z.t * 20) * 0.15) * u,
            tint: [0.02, 0.01, 0.04],
          });
          G.fx.p.emit({ p: [x, 1.7, z0], life: 0.12, s0: 1.5 * u, s1: 1.6 * u, c0: col('#b070ff', 1.5), k: 3 });
          G.gfx.shake(dt * 0.9);
          for (const f of foesIn(x, z0, r)) {
            held.add(f);
            if (f.heavy) continue;
            const d = Math.hypot(f.x - x, f.z - z0) || 1,
              v = Math.min(d, (12 / (0.7 + d * 0.3)) * dt * u * 1.6);
            f.x -= ((f.x - x) / d) * v + ((f.z - z0) / d) * v * 0.7;
            f.z -= ((f.z - z0) / d) * v - ((f.x - x) / d) * v * 0.7;
            f.hold = 0.1;
          }
          every(z, 0.3, dt, () => hitAll(foesIn(x, z0, 3.4 * area()), 0.55, 'shadow', { kb: 0 }));
        },
        end() {
          G.gfx.zoomTo = 1;
          const q = 5.2 * area(),
            m = 6 * (more ? 1 + Math.min(10, held.size) * 0.08 : 1);
          G.fx.motes(x, 1.5, z0, 5, 40, 'shadow');
          after(0.12, () => {
            G.stop = 0.09;
            G.gfx.flash = 0.3;
            G.fx.explode(x, z0, q, 'shadow', { shake: 1 });
            G.fx.ring(x, z0, q * 1.7, '#b070ff', 0.7, 4);
            hitAll(foesIn(x, z0, q), m, 'shadow', { kb: 14, stun: 3 });
          });
        },
      });
    },
  },
};

// Shared pieces -----------------------------------------------------------------------
const puff = (x, z) => {
  G.fx.smoke(x, 0.5, z, '#120c20', 10, 0.8, 1, 1.4);
  G.fx.embers(x, 0.5, z, 0.8, 16, 'shadow', 2);
};
function arrow(p, rot, o = {}) {
  shoot({
    rig: 'arrow',
    arrow: true,
    x: p.x,
    z: p.z,
    rot,
    v: 27,
    r: 0.35,
    life: 0.95,
    pierce: o.pierce || 0,
    type: 'phys',
    trail: 'none',
    dmg: () => roll(o.m ?? 0.95, 'phys'),
    end: (s) => s.wall && G.fx.spray(s.x, 1, s.z, s.rot + Math.PI, 'phys', 4, 4),
    ...o,
  });
  G.fx.spray(p.x + Math.sin(rot) * 0.8, 1.2, p.z + Math.cos(rot) * 0.8, rot, 'holy', 3, 5, 0.3);
}
/** Throws something in a high curve. */
export function lob(p, x, z, time, rig, land, scale = 1) {
  const x0 = p.x,
    z0 = p.z;
  zone({
    life: time,
    update(dt, q) {
      const u = q.t / time;
      const o = {
        x: lerp(x0, x, u),
        y: 1.2 * (1 - u) + Math.sin(u * Math.PI) * 3.4,
        z: lerp(z0, z, u),
        rot: q.t * 7,
        pitch: q.t * 5,
        clock: 0,
        seed: 0,
        scale,
      };
      G.rigs.add(rig, o);
      if (rig === 'rock' || rig === 'ember') G.fx.flames(o.x, o.y, o.z, 0.15, 1, 'fire', 0.8, 0.4);
    },
    end: land,
  });
}
/** Lightning from a point through up to n enemies. */
export function arcFrom(x, y, z, r, n, m, rot) {
  const seen = new Set();
  let c = 0,
    from = [x, y, z];
  let f =
    rot == null
      ? nearest(x, z, r)
      : G.foes
          .filter((e) => !e.gone && !e.away && inCone({ x, z }, e, rot, r, 0.6))
          .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
  while (f && c < n) {
    const to = [f.x, 1.1 * f.scale, f.z];
    G.fx.bolt(from, to, { w: 0.17, life: 0.26, forks: 2 });
    G.fx.light(f.x, 1.5, f.z, '#80a0ff', 24, 0.2, 6);
    hurt(f, roll(m * 0.92 ** c, 'light'), 'light', { kb: 1 });
    seen.add(f);
    from = to;
    c++;
    f = nearest(f.x, f.z, 6.5, seen);
  }
  return c;
}
/** Burning ground. */
export function pool(x, z, r, life, m, light) {
  const q = G.fx.mark({ x, z, r, kind: light ? SCORCH : LAVA, life: life + 0.4, c: '#ff6014', glow: 1.5, fin: 0.3 });
  void q;
  zone({
    life,
    update(dt, s) {
      if (R() < dt * r * 9) G.fx.flames(x, 0.05, z, r * 0.85, 1, 'fire', light ? 1.5 : 1.2, 2.4);
      G.gfx.light(x, 1, z, '#ff6010', 9 * r, r * 3);
      every(s, 0.4, dt, () => {
        for (const f of foesIn(x, z, r)) hurt(f, roll(m * 0.4, 'fire'), 'fire', { dot: true });
      });
    },
  });
}
/** Something burning falls from the sky. */
export function meteor(x, z, r, m, scale, time, then) {
  G.fx.mark({ x, z, r, kind: RUNE, life: time, c: '#ff6020', k: 1.8, fin: 0.1, fout: 0.05 });
  zone({
    life: time,
    update(dt, q) {
      const u = q.t / time,
        v = clamp((u - 0.35) / 0.65),
        h = (1 - v) * 24;
      if (u < 0.35) return;
      const X = x - h * 0.35,
        Z = z - h * 0.2;
      G.rigs.add('sun', { x: X, y: h + 0.4, z: Z, rot: q.t * 5, pitch: q.t * 4, clock: 0, seed: 0, scale: scale * 3 });
      G.fx.flames(X, h, Z, scale, 4, 'fire', 2.4 * scale, 5);
      if (scale > 0.7) G.fx.smoke(X, h + 1, Z, '#28190f', 1, scale, 1.2, 3);
      G.gfx.light(x, 3, z, '#ff7020', 90 * v * scale, r * 3);
    },
    end() {
      G.fx.explode(x, z, r, 'fire', { shake: clamp(r * 0.16, 0.15, 1) });
      if (r > 4) {
        G.gfx.flash = 0.3;
        G.stop = 0.09;
        G.gfx.ripple(x, 0, z, 0.06);
      }
      G.fx.chunk(x, 0.4, z, '#3c2a22', 6, 7);
      hitAll(foesIn(x, z, r), m, 'fire', { kb: 9, stun: 2 });
      then?.();
    },
  });
}

G.skills = {
  /** Puts the curse of the Volva on an enemy. */
  curse(f) {
    f.hex = 8;
    G.fx.flames(f.x, 0.3, f.z, 0.5, 6, 'seidr', 0.9, 2);
  },
  /** What a kill calls down for those who found the tears of Sol. */
  tear(f) {
    meteor(f.x, f.z, 2.5 * area(), 1.7, 0.5, 0.5);
  },
  /** Slams wake up open Faultlines, and burn after a roar. */
  quake(x, z, r) {
    const p = G.player;
    if (has('z:warden'))
      after(0.3, () => {
        const q = (r + 1.6) * Math.sqrt(area());
        G.fx.ring(x, z, q, '#ffa050', 0.45, 4);
        G.fx.smoke(x, 0.1, z, '#4c4034', 10, q * 0.7, 0.9, 1, 0.6);
        for (let i = 0; i < 9; i++)
          G.fx.spike('rock', x + Math.cos(i * 0.7) * q * 0.8, z + Math.sin(i * 0.7) * q * 0.8, { s: 0.7, life: 0.8, tilt: 0.7 });
        G.audio.boom('phys', 0.4, x, z);
        G.gfx.shake(0.2);
        hitAll(foesIn(x, z, q), 0.9, 'phys', { kb: 4, stun: 1.5 });
      });
    for (const q of [...G.zones])
      if (q.crack && q.t > 0.35) {
        const c = q.crack;
        if (!inLine(c.x, c.z, c.rot, c.L, c.w + r * 1.4, { x, z, r: 0 })) continue;
        q.off = true;
        for (let i = 1; i <= 7; i++) {
          const e = at(c, c.rot, (i / 7) * c.L);
          after(i * 0.03, () => {
            G.fx.explode(e.x, e.z, 1.5, 'fire', { shake: 0.1 });
            G.fx.spike('magma', e.x, e.z, { s: 0.9, life: 0.7 });
          });
        }
        hitAll(lineOf(c.x, c.z, c.rot, c.L, c.w + 1), 2.2, 'fire', { stun: 2 });
      }
    if (p.buffs.roar) {
      G.fx.explode(x, z, r * 1.1, 'fire', { shake: 0.15 });
      hitAll(foesIn(x, z, r * 1.1), 0.7, 'fire');
    }
  },
  bloom(f, m) {
    if (!f || f.bloomed) return;
    f.bloomed = true;
    f.quick = true;
    const c = G.corpses.find((q) => q.f === f);
    if (c) c.used = true;
    const r = 3.1 * area();
    G.fx.explode(f.x, f.z, r, 'shadow', { shake: 0.25 });
    G.fx.chunk(f.x, 0.6, f.z, '#5c1c28', 9, 8, 0.7);
    for (const e of foesIn(f.x, f.z, r))
      hurt(e, (roll(1.2, 'shadow') + Math.min(f.max * 0.22, roll(2, 'shadow'))) * m, 'shadow', { kb: 5, bloom: true });
  },
};
export { HUE, FLAME, SMOKE, FROST };
