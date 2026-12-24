import { G, R, TAU, angTo, clamp, col, dist, lerp, turnTo } from './util.js';
import { FROST, RUNE } from './fx.js';
import { GLOW } from './particles.js';
import { after, every, foesIn, hurt, nearest, roll, shoot, zone } from './combat.js';
import { Wolf } from './foes.js';

const has = (f) => G.player.sheet.f.has(f),
  area = () => G.player.sheet.area,
  hitAll = (l, m, type, o) => l.forEach((f) => hurt(f, roll(m, type), type, o));

/** The skills between the wings, open to every class. */
export const ARTS = {
  // The Red Offering -------------------------------------------------------------
  redrite: {
    name: 'Red Rite',
    type: 'phys',
    cost: 6,
    cd: 1,
    act: 'roar',
    time: 0.5,
    hit: 0.4,
    text: 'Burns your own life, 7% of it every second, until you stop it or little is left. Meanwhile you deal 40% more damage and move, attack and cast 15% faster.',
    fire(p) {
      if (p.rite) {
        p.rite = null;
        G.fx.embers(p.x, 0.8, p.z, 0.6, 20, 'red', 2);
        G.audio.leave('fire', p.x, p.z);
        return;
      }
      p.rite = { t: 0, puff: 0 };
      G.fx.explode(p.x, p.z, 2.6, 'red', { shake: 0.4 });
      G.fx.mark({ x: p.x, z: p.z, r: 2.4, kind: RUNE, life: 1.4, c: '#ff2838', k: 2 });
      hitAll(foesIn(p.x, p.z, 2.6 * area()), 0.8, 'phys', { kb: 5 });
      G.audio.roar(0.7);
      G.audio.cast('shadow', 0.6);
    },
  },
  gungnir: {
    name: 'Gungnir',
    type: 'phys',
    cost: 4,
    cd: 2.2,
    act: 'swing2',
    time: 0.55,
    hit: 0.5,
    text: 'Throws a spear made of a tenth of the life you have left. It goes through everything, and hurts more the more life went into it.',
    fire(p) {
      const paid = p.hp * 0.1,
        m = 2.1 + clamp(paid / p.sheet.life, 0, 0.1) * 13,
        more = has('m:gungnir');
      p.hp = Math.max(1, p.hp - paid);
      G.fx.spray(p.x, 1.2, p.z, p.rot, 'blood', 14, 6);
      let back = false;
      shoot({
        rig: 'spear',
        x: p.x,
        z: p.z,
        y: 1.2,
        rot: p.rot,
        v: 30,
        r: 0.6,
        life: more ? 1.6 : 0.65,
        pierce: 99,
        type: 'phys',
        trail: 'red',
        glow: 1.4,
        light: 'red',
        ghost: more,
        kb: 4,
        dmg: () => roll(back ? m * 0.6 : m, 'phys'),
        hit: () => more && p.heal(p.sheet.life * 0.018, true),
        move: (s) => {
          if (!more) return;
          if (!back && (s.t > 0.5 || !G.world.free(s.x, s.z))) {
            back = true;
            s.hits.clear();
          }
          if (!back) return;
          s.rot = angTo(s, p);
          s.vx = Math.sin(s.rot) * s.v;
          s.vz = Math.cos(s.rot) * s.v;
          if (dist(s, p) < 1) s.t = 99;
        },
        end: (s) => G.fx.burst(s.x, 1.2, s.z, 'red', 12, 5),
      });
      G.audio.whoosh(1.5);
      G.audio.cast('fire', 0.5);
      G.gfx.shake(0.18);
    },
  },

  // Wolfskins ----------------------------------------------------------------------
  axedance: {
    name: 'Dance of Axes',
    type: 'phys',
    cost: 15,
    cd: 9,
    act: 'swing2',
    time: 0.45,
    hit: 0.45,
    text: 'Two axes circle you for 6 seconds and cut whatever comes near.',
    fire(p) {
      const more = has('m:axedance'),
        n = more ? 4 : 2,
        hit = new Map();
      let turn = 0;
      G.audio.whoosh(0.8);
      zone({
        life: 6,
        update(dt, z) {
          if (p.dead) {
            z.off = true;
            return;
          }
          turn += dt * 5.6;
          const r = (1 + 1.2 * Math.min(1, z.t * 3)) * Math.sqrt(area());
          for (let i = 0; i < n; i++) {
            const a = turn + (i * TAU) / n,
              x = p.x + Math.cos(a) * r,
              q = p.z + Math.sin(a) * r;
            G.rigs.add('axe', { x, y: 1, z: q, rot: -a, pitch: z.t * 17, clock: 0, seed: 0, scale: 1.25 });
            G.fx.p.emit({ p: [x, 1, q], life: 0.2, s0: 0.2, s1: 0.03, c0: col('#ffd880', 1.3), k: GLOW });
            for (const f of foesIn(x, q, 0.75))
              if (!(z.t - (hit.get(f) ?? -9) < 0.32)) {
                hit.set(f, z.t);
                hurt(f, roll(0.62, 'phys'), 'phys', { dir: a, kb: 1.5 });
              }
          }
          every(z, 0.38, dt, () => G.audio.whoosh(1.5, p.x, p.z));
        },
        end() {
          if (!more || p.dead) return;
          for (let i = 0; i < 8; i++)
            shoot({
              rig: 'axe',
              x: p.x,
              z: p.z,
              rot: turn + (i * TAU) / 8,
              v: 20,
              r: 0.6,
              life: 0.6,
              pierce: 9,
              type: 'phys',
              trail: 'holy',
              glow: 0.7,
              move: (s, dt) => (s.pitch = (s.pitch || 0) + dt * 18),
              dmg: () => roll(1.1, 'phys'),
            });
          G.audio.whoosh(0.6);
        },
      });
    },
  },
  wolves: {
    name: 'Geri and Freki',
    type: 'phys',
    cost: 20,
    cd: 17,
    act: 'roar',
    time: 0.7,
    hit: 0.5,
    text: 'Calls two wolves that hunt at your side for 15 seconds.',
    fire(p) {
      const more = has('m:wolves');
      for (const w of [...G.minions]) if (w.wolf && w.by === p) w.fall(true);
      for (let i = 0; i < (more ? 3 : 2); i++) {
        const a = p.rot + [1.2, -1.2, 0][i],
          q = G.world.near(p.x + Math.sin(a) * 1.8, p.z + Math.cos(a) * 1.8);
        G.minions.push(new Wolf(q.x, q.z, i === 2));
        G.fx.mark({ x: q.x, z: q.z, r: 1.3, kind: RUNE, life: 1, c: '#ffd060', k: 2 });
        G.fx.embers(q.x, 0.2, q.z, 0.6, 20, 'holy', 3);
        G.fx.smoke(q.x, 0.3, q.z, '#a0a4b0', 4, 0.5, 0.9, 1);
      }
      G.audio.howl();
    },
  },

  // The Long Winter -------------------------------------------------------------------
  lances: {
    name: 'Spears of Rime',
    type: 'cold',
    cost: 11,
    cd: 1.3,
    act: 'cast',
    time: 0.5,
    hit: 0.45,
    text: 'Five spears of ice fly out in a narrow fan. Each goes through one enemy.',
    fire(p) {
      const more = has('m:lances'),
        fly = (x, z, rot, small, not) => {
          const s = shoot({
            rig: 'frost',
            scale: small ? 0.7 : 1.25,
            x,
            z,
            rot,
            v: small ? 15 : 22,
            r: 0.4,
            life: small ? 0.4 : 0.8,
            pierce: small ? 0 : 1,
            type: 'cold',
            trail: 'cold',
            glow: 0.8,
            dmg: () => roll(small ? 0.32 : 0.7, 'cold'),
            hit: (t, q) => {
              if (!more || small || q.broke) return;
              q.broke = true;
              G.fx.shards(q.x, 1, q.z, 5, 5);
              for (const o of [-0.7, 0, 0.7]) after(0.01, () => fly(q.x, q.z, rot + o, true, t));
            },
          });
          if (not) s.hits.add(not);
        };
      for (let i = -2; i <= 2; i++) fly(p.x + Math.sin(p.rot) * 0.5, p.z + Math.cos(p.rot) * 0.5, p.rot + i * 0.13);
      G.audio.cast('cold', 1.1);
    },
  },
  blizzard: {
    name: 'Fimbulstorm',
    type: 'cold',
    cost: 24,
    cd: 12,
    act: 'cast',
    time: 0.7,
    hit: 0.55,
    range: 14,
    text: 'A snowstorm rages around the place you aim at for 6 seconds. Ice falls out of it and everything inside slows down and freezes.',
    fire(p, a) {
      const more = has('m:blizzard'),
        c = { x: a.x, z: a.z },
        r0 = 4.2 * area();
      G.audio.cast('cold', 0.5);
      zone({
        life: 6,
        update(dt, z) {
          const r = r0 * (more ? 1 + z.t * 0.07 : 1),
            m = G.player.input.aim,
            d = Math.hypot(m.x - c.x, m.z - c.z);
          if (more && d > 0.2) {
            const k = Math.min(d, 4.5 * dt);
            c.x += ((m.x - c.x) / d) * k;
            c.z += ((m.z - c.z) / d) * k;
          }
          if (!z.m || z.m.t > 0.7) z.m = G.fx.mark({ x: c.x, z: c.z, r, kind: FROST, life: 1.2, c: '#70b8f0', fin: 0.4, fout: 0.4 });
          G.gfx.light(c.x, 3, c.z, '#70b0ff', 26, 10);
          for (let i = 0; i < 4; i++) {
            const b = R() * TAU,
              q = Math.sqrt(R()) * r,
              y = R.range(0.3, 4);
            G.fx.p.emit({
              p: [c.x + Math.cos(b) * q, y, c.z + Math.sin(b) * q],
              v: [-Math.sin(b) * 9, -1.6, Math.cos(b) * 9],
              life: 0.45,
              s0: 0.09,
              s1: 0.03,
              c0: col('#e8f6ff', 1.6),
              c1: col('#70b0ff', 1),
              stretch: 0.05,
              k: GLOW,
            });
          }
          every(z, 0.16, dt, () => {
            const b = R() * TAU,
              q = Math.sqrt(R()) * r,
              x = c.x + Math.cos(b) * q,
              y = c.z + Math.sin(b) * q;
            z.n = (z.n || 0) + 1;
            G.fx.spike('ice', x, y, { s: R.range(0.5, 0.9), life: 0.7, tilt: 0.7 });
            G.fx.burst(x, 0.4, y, 'cold', 4, 4);
            hitAll(foesIn(x, y, 1.1), 0.5, 'cold', { kb: 0 });
            if (z.n % 3 === 0) hitAll(foesIn(c.x, c.z, r), 0.22, 'cold', { kb: 0, ail: 2.2 });
            if (z.n % 5 === 0) G.audio.hit('cold', x, y);
          });
        },
        end() {
          if (!more) return;
          const r = r0 * 1.4;
          G.fx.explode(c.x, c.z, r, 'cold', { shake: 0.6 });
          for (let i = 0; i < 14; i++) {
            const b = (i * TAU) / 14;
            G.fx.spike('ice', c.x + Math.cos(b) * r * 0.7, c.z + Math.sin(b) * r * 0.7, { s: 1.2, life: 1.6, tilt: 0.7 });
          }
          hitAll(foesIn(c.x, c.z, r), 2.4, 'cold', { ail: 5, kb: 6 });
        },
      });
    },
  },

  // Seidr ------------------------------------------------------------------------------
  hex: {
    name: 'Curse of the Volva',
    type: 'shadow',
    cost: 14,
    cd: 7,
    act: 'point',
    time: 0.5,
    hit: 0.45,
    range: 15,
    text: 'Curses everything around the place you aim at for 8 seconds. Cursed enemies are slower and take 35% more damage.',
    fire(p, a) {
      const r = 4.4 * area(),
        l = foesIn(a.x, a.z, r);
      G.fx.mark({ x: a.x, z: a.z, r, kind: RUNE, life: 1.6, c: '#30e0b8', k: 2 });
      G.fx.ring(a.x, a.z, r, '#30e0b8', 0.6, 3);
      G.fx.embers(a.x, 0.2, a.z, r * 0.8, 34, 'seidr', 3);
      G.audio.cast('shadow', 1.2);
      G.audio.sing(1, a.x, a.z);
      l.forEach((f) => G.skills.curse(f));
      hitAll(l, 0.6, 'shadow', { kb: 0 });
    },
  },
  serpent: {
    name: 'Coils of Jormungandr',
    type: 'shadow',
    cost: 26,
    cd: 13,
    act: 'slam',
    time: 0.75,
    hit: 0.5,
    text: 'The world serpent breaks out of the ground and winds from enemy to enemy for 5 seconds.',
    fire(p) {
      for (const side of has('m:serpent') ? [-0.6, 0.6] : [0]) serpent(p, p.rot + side);
      G.audio.voice('worm', 'wake', p.x, p.z, 1.9);
      G.gfx.shake(0.4);
    },
  },
};

function serpent(p, rot) {
  const h = { x: p.x + Math.sin(rot) * 1.2, z: p.z + Math.cos(rot) * 1.2, rot },
    way = [],
    hit = new Map(),
    done = new Set(),
    GAP = 0.62,
    N = 13;
  let len = 0,
    goal = null;
  G.fx.explode(h.x, h.z, 1.8, 'seidr', { shake: 0.2 });
  G.fx.chunk(h.x, 0.3, h.z, '#4c443c', 10, 7);
  zone({
    life: 5,
    update(dt, z) {
      if (!goal || goal.gone || goal.away) {
        goal = nearest(h.x, h.z, 12, done);
        if (!goal && done.size) {
          done.clear();
          goal = nearest(h.x, h.z, 12);
        }
      }
      const to = goal ? angTo(h, goal) : angTo(h, G.player.input.aim);
      h.rot = turnTo(h.rot, to + Math.sin(z.t * 7) * 0.35, 5.5 * dt);
      const v = 11 * dt;
      h.x += Math.sin(h.rot) * v;
      h.z += Math.cos(h.rot) * v;
      len += v;
      way.push({ x: h.x, z: h.z, rot: h.rot, d: len });
      if (goal && dist(h, goal) < 1.1 + goal.r) {
        done.add(goal);
        goal = null;
      }
      const out = clamp((5 - z.t) * 2.2),
        r = 1.35 * Math.sqrt(area());
      let k = way.length - 1;
      for (let i = 0; i < N; i++) {
        const want = len - i * GAP;
        if (want < 0) break;
        while (k > 0 && way[k].d > want) k--;
        const q = way[k],
          // It dives in and out of the ground like a needle through cloth.
          y = lerp(-0.9, i ? 0.35 + Math.sin(want * 0.85) * 0.75 : 0.95 + Math.sin(want * 0.85) * 0.35, out),
          s = i ? 1.15 - (i / N) * 0.75 : 0.95;
        G.rigs.add(i ? 'coil' : 'maw', {
          x: q.x,
          y,
          z: q.z,
          rot: q.rot,
          pitch: -Math.cos(want * 0.85) * (i ? 0.5 : 0.22),
          clock: 0,
          seed: 0,
          scale: s * Math.sqrt(area()),
        });
        if (i % 3 === 0 && R() < dt * 14) G.fx.smoke(q.x, 0.1, q.z, '#3c4038', 1, 0.4, 0.7, 0.6, 0.6);
        if (i % 2) continue;
        for (const f of foesIn(q.x, q.z, r))
          if (!(z.t - (hit.get(f) ?? -9) < 0.45)) {
            hit.set(f, z.t);
            hurt(f, roll(i ? 0.7 : 1.1, 'shadow'), 'shadow', { dir: q.rot, kb: i ? 2 : 5, stun: 1.5, ail: 1.6 });
          }
      }
      G.gfx.light(h.x, 1.6, h.z, '#30e0b0', 24, 8);
      if (R() < dt * 30) G.fx.embers(h.x, 0.3, h.z, 0.6, 1, 'seidr', 2);
    },
    end() {
      G.fx.explode(h.x, h.z, 2.2, 'seidr', { shake: 0.2 });
      hitAll(foesIn(h.x, h.z, 2.2 * area()), 1.2, 'shadow', { kb: 5 });
    },
  });
}
