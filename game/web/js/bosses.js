import { G, R, TAU, angTo, clamp, col, damp, dist, turnTo, lerp } from './util.js';
import { CONE, CRACK, DISC, FROST, HOOP, LAVA, LINE, RUNE, SAFE, VOID } from './fx.js';
import { after, ahead, allies, blast, every, hurt, inCone, inLine, shoot, strike, warn, warnDisc, zone } from './combat.js';
import { Foe, appear, burning, spawn, vanish } from './foes.js';
import { foeDmg, foeLife } from './data.js';
import { allDown, living, nearestHero, tougher } from './party.js';

const P = () => G.player;
const C = () => G.world.center;
const alive = (b) => !b.gone;
/** Bullets in all directions. */
const spiral = (b, n, rot, v, rig, type, m, o = {}) => {
  for (let i = 0; i < n; i++)
    shoot({ team: 0, rig, x: b.x, z: b.z, y: 1.2, rot: rot + (i / n) * TAU, v, r: 0.32, life: 4.2, dmg: b.dmg * m, type, src: b, ...o });
};
/** A ring that grows from the middle. Dodge through it. */
function wave(b, x, z, speed, max, dmg, type, c) {
  const hit = new Set();
  let r = 1;
  zone({
    life: max / speed,
    update(dt, q) {
      const o = r;
      r += speed * dt;
      if (!q.m) q.m = 0;
      q.m += dt;
      if (q.m > 0.03) {
        q.m = 0;
        G.fx.mark({ x, z, r: r + 0.3, kind: HOOP, life: 0.13, c, k: 2.6, fin: 0, fout: 0.1 });
      }
      const n = Math.ceil(r * 1.6);
      for (let i = 0; i < n * 0.5; i++) {
        const a = R() * TAU;
        G.fx.p.emit({
          p: [x + Math.cos(a) * r, 0.2, z + Math.sin(a) * r],
          v: [Math.cos(a) * speed * 0.5, R.range(1, 3), Math.sin(a) * speed * 0.5],
          life: 0.3,
          s0: 0.2,
          s1: 0.04,
          c0: col(c, 3),
          k: 0,
        });
      }
      for (const t of allies()) {
        const d = Math.hypot(t.x - x, t.z - z);
        if (!hit.has(t) && d > o - 0.35 && d < r + 0.35) {
          hit.add(t);
          strike(t, dmg, type, b);
        }
      }
    },
  });
}

export const BOSSES = {
  stag: {
    name: 'Hollowhorn, the Antlered King',
    rig: 'stag',
    life: 34,
    dmg: 1.5,
    speed: 4,
    r: 1.5,
    scale: 1,
    top: 4.6,
    blood: 'blood',
    gib: '#40352a',
    intro: 'The wood holds its breath.',
    *script(b) {
      for (;;) {
        const d = dist(b, P()),
          low = b.hp < b.max * 0.5;
        if (b.hp < b.max * (b.fed ? 0.3 : 0.65) && (b.fed || 0) < 2) {
          yield* this.feast(b);
          continue;
        }
        const a = d > 8 ? R.pick(['charge', 'roots', 'rain']) : R.pick(['gore', 'gore', 'stomp', 'charge', 'roots']);
        if (a === 'gore') {
          b.mode = 'chase';
          for (let i = 0; i < 12 && dist(b, P()) > 4.4; i++) yield 0.1;
          for (let i = 0; i < (low ? 3 : 2); i++) {
            b.face();
            b.anim('gore', 1.05);
            warn(
              { kind: CONE, x: b.x, z: b.z, r: 5.4, h: 0.85, rot: b.rot, hide: true, track: true },
              0.6,
              () => {
                G.fx.arc(b.x, b.z, b.rot, 5.6, 0.95, '#d8c8a0', { dir: i % 2 ? 1 : -1, y: 1.4 });
                G.audio.whoosh(0.5, b.x, b.z);
                for (const t of allies()) if (inCone(b, t, b.rot, 5.4, 0.85)) strike(t, b.dmg, 'phys', b, { push: 9, rot: b.rot });
              },
              b,
            );
            yield 0.72;
          }
          yield 0.7;
        }
        if (a === 'stomp') {
          b.anim('rear', 1.5);
          warnDisc(b.x, b.z, 5.5, 0.85, b.dmg * 1.3, 'phys', b, {
            shake: 0.7,
            then: () => {
              for (let i = 0; i < 10; i++) {
                const h = (i / 10) * TAU + R();
                for (let k = 1; k < 4; k++)
                  after(k * 0.22, () => {
                    const x = b.x + Math.sin(h) * (4 + k * 2.7),
                      z = b.z + Math.cos(h) * (4 + k * 2.7);
                    if (i % 2 === k % 2) this.root(b, x, z, 1.5);
                  });
              }
            },
          });
          yield 1.9;
        }
        if (a === 'charge') {
          for (let i = 0; i < (low ? 3 : 1); i++) {
            b.face();
            b.anim('gore', 1.7);
            G.audio.roar(0.8, b.x, b.z);
            const L = 22;
            warn(
              { kind: LINE, x: b.x, z: b.z, r: 3, len: L, rot: b.rot, hide: true, track: true, fly: 0.4 },
              i ? 0.7 : 0.95,
              () => {
                b.dash = { rot: b.rot, v: 27, t: L / 27, dmg: 1.6, push: 16, dust: true, wall: i === (low ? 2 : 0) };
              },
              b,
            );
            yield (i ? 0.7 : 0.95) + 0.95;
          }
          yield 0.6;
        }
        if (a === 'roots') {
          b.mode = 'still';
          b.anim('rear', 1.3);
          yield 0.55;
          for (let i = 0; i < (low ? 9 : 6); i++) {
            const p = P();
            this.root(b, p.x + p.vx * 0.6, p.z + p.vz * 0.6, 1.9);
            yield 0.36;
          }
          yield 0.7;
        }
        if (a === 'rain') {
          b.anim('rear', 1.4);
          yield 0.5;
          for (let i = 0; i < 16; i++) {
            const h = R() * TAU,
              q = Math.sqrt(R()) * 17;
            this.root(b, C().x + Math.cos(h) * q, C().z + Math.sin(h) * q, 2.1);
            if (i % 4 === 3) yield 0.25;
          }
          yield 0.9;
        }
        b.mode = 'chase';
        yield low ? 0.45 : 0.9;
      }
    },
    root(b, x, z, r) {
      warnDisc(x, z, r, 0.85, b.dmg * 0.9, 'phys', null, {
        c: '#60e080',
        boom: () => {
          for (let i = 0; i < 4; i++) G.fx.spike('root', x + R.range(-r, r) * 0.6, z + R.range(-r, r) * 0.6, { s: r * 0.7, life: 1.1, tilt: 0.7 });
          G.fx.smoke(x, 0.2, z, '#3a3024', 4, r * 0.6, 1, 1);
          G.fx.embers(x, 0.3, z, r * 0.7, 8, 'poison', 3);
          G.audio.boom('phys', 0.35, x, z);
          G.gfx.shake(0.1);
        },
      });
    },
    *feast(b) {
      // Hides in the roots until the blooms that feed him are cut down.
      b.fed = (b.fed || 0) + 1;
      b.mode = 'still';
      b.say('He drinks from the wood. Cut the heartblooms!');
      G.audio.roar(0.6, b.x, b.z);
      b.immune = true;
      const blooms = [];
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + b.fed,
          f = spawn('heartbloom', C().x + Math.cos(a) * 12, C().z + Math.sin(a) * 12, b.lvl, { def: BLOOM });
        f.woke = true;
        blooms.push(f);
        G.fx.bolts.push({
          a: [0, 0, 0],
          b: [0, 0, 0],
          c: col('#50ff90', 1.8),
          w: 0.16,
          j: 0.4,
          forks: 0,
          life: 99,
          t: 0,
          live: () =>
            alive(f) &&
            alive(b) && [
              [f.x, 1, f.z],
              [b.x, 2, b.z],
            ],
        });
      }
      for (let i = 0; i < 3; i++) {
        const q = G.world.near(b.x + R.range(-5, 5), b.z + R.range(-5, 5));
        spawn('gnawer', q.x, q.z, b.lvl).woke = true;
      }
      while (blooms.some(alive)) {
        b.hp = Math.min(b.max, b.hp + b.max * 0.0035 * blooms.filter(alive).length);
        if (R() < 0.35) {
          const p = P();
          this.root(b, p.x, p.z, 1.8);
        }
        b.anim('roar', 0.9);
        yield 0.4;
      }
      b.immune = false;
      b.say('The roots let go.');
      b.stunBar = 1e3;
      b.jolt(1);
      yield 0.1;
    },
  },

  choir: {
    name: 'The Bone Choir',
    rig: 'choir',
    life: 52,
    dmg: 1.35,
    speed: 2.6,
    r: 1.3,
    scale: 0.95,
    top: 4.8,
    blood: 'phys',
    gib: '#cfc6a8',
    float: true,
    intro: 'Three mouths. One hymn.',
    *script(b) {
      let n = 0;
      for (;;) {
        const low = b.hp < b.max * 0.5,
          a = ['verse', 'waves', 'beams', 'lament', 'verse', 'dead'][n++ % 6];
        if (a === 'verse') {
          // Each skull sings one third. The silent third is safe.
          b.mode = 'still';
          b.say('Stand where the silence is.', 1.6);
          const rot = R() * TAU;
          for (let i = 0; i < (low ? 6 : 4); i++) {
            const quiet = R.int(0, 2),
              T = low ? 0.95 : 1.25;
            b.anim('cast', T);
            for (let k = 0; k < 3; k++)
              if (k !== quiet) {
                const h = rot + (k / 3) * TAU;
                warn(
                  { kind: CONE, x: b.x, z: b.z, r: 20, h: TAU / 6, rot: h, c: '#40ffa0' },
                  T,
                  () => {
                    for (let q = 0; q < 15; q++) {
                      const o = h + R.range(-1, 1),
                        u = R.range(2, 19);
                      G.fx.flames(b.x + Math.sin(o) * u, 0.1, b.z + Math.cos(o) * u, 0.5, 2, 'poison', 1.5, 5);
                    }
                    G.audio.sing(k, b.x, b.z);
                    G.gfx.shake(0.25);
                    for (const t of allies()) if (inCone(b, t, h, 20, TAU / 6 - 0.04)) strike(t, b.dmg * 1.15, 'shadow', b);
                  },
                  b,
                );
              }
            yield T + 0.12;
          }
          yield 0.8;
        }
        if (a === 'waves') {
          b.mode = 'still';
          b.say('Dodge through the ring.', 1.4);
          for (let i = 0; i < (low ? 4 : 3); i++) {
            b.anim('roar', 1.1);
            G.fx.motes(b.x, 2, b.z, 4, 24, 'poison');
            yield 0.55;
            G.audio.sing(i % 3, b.x, b.z);
            wave(b, b.x, b.z, low ? 10 : 8.5, 21, b.dmg * 0.95, 'shadow', '#50ffb0');
            yield low ? 0.55 : 0.85;
          }
          yield 0.9;
        }
        if (a === 'beams') {
          b.mode = 'still';
          const n2 = low ? 4 : 3,
            s = R() < 0.5 ? 1 : -1;
          let h = b.rot + 0.5;
          for (let i = 0; i < n2; i++) warn({ kind: LINE, x: b.x, z: b.z, r: 1, len: 20, rot: h + (i / n2) * TAU, c: '#40ffa0' }, 1, () => {}, b);
          b.anim('cast', 1.4);
          yield 1;
          const live = { on: true },
            end = (i) => {
              const o = h + (i / n2) * TAU;
              let L = 2;
              while (
                L < 20 &&
                G.world.free(b.x + Math.sin(o) * L, b.z + Math.cos(o) * L) &&
                !G.world.things.some((t) => Math.hypot(b.x + Math.sin(o) * L - t.x, b.z + Math.cos(o) * L - t.z) < t.r + 0.1)
              )
                L += 0.4;
              return [o, L];
            };
          for (let i = 0; i < n2; i++)
            G.fx.bolts.push({
              a: [0, 0, 0],
              b: [0, 0, 0],
              c: col('#40ffa0', 2.6),
              w: 0.4,
              j: 0,
              forks: 0,
              life: 99,
              t: 0,
              live: () => {
                if (!live.on || !alive(b) || b.stun > 0) return null;
                const [o, L] = end(i);
                return [
                  [b.x, 1.2, b.z],
                  [b.x + Math.sin(o) * L, 1, b.z + Math.cos(o) * L],
                ];
              },
            });
          zone({
            life: low ? 6.5 : 5.2,
            update(dt, q) {
              if (!alive(b) || b.stun > 0) {
                q.off = true;
                return;
              }
              h += s * dt * (low ? 0.75 : 0.6);
              for (let i = 0; i < n2; i++) {
                const [o, L] = end(i),
                  x = b.x + Math.sin(o) * L,
                  z = b.z + Math.cos(o) * L;
                G.fx.burst(x, 0.9, z, 'poison', 1, 5);
                G.gfx.light(x, 1.2, z, '#40ffa0', 18, 6);
                every((q['b' + i] ||= {}), 0.25, dt, () => {
                  for (const t of allies()) if (inLine(b.x, b.z, o, L, 0.9, t)) strike(t, b.dmg * 0.5, 'shadow', b);
                });
              }
            },
            end() {
              live.on = false;
            },
          });
          for (let i = 0; i < 8 && live.on; i++) {
            yield 0.6;
            if (low && i % 2) warnDisc(P().x + P().vx * 0.4, P().z + P().vz * 0.4, 1.7, 0.9, b.dmg * 0.7, 'shadow', b, { c: '#40ffa0', shake: 0.1 });
          }
          live.on = false;
          yield 0.8;
        }
        if (a === 'lament') {
          b.mode = 'chase';
          for (let i = 0; i < (low ? 5 : 3); i++) {
            b.face();
            b.anim('point', 0.8);
            yield 0.42;
            for (let k = -2; k <= 2; k++)
              shoot({
                team: 0,
                rig: 'skull',
                scale: 1.3,
                x: b.x,
                z: b.z,
                rot: b.rot + k * 0.3,
                v: 8.5,
                home: 0.8,
                r: 0.4,
                life: 3,
                dmg: b.dmg * 0.6,
                type: 'shadow',
                src: b,
                trail: 'poison',
              });
            G.audio.cast('shadow', 0.8, b.x, b.z);
            yield 0.5;
          }
          yield 0.6;
        }
        if (a === 'dead') {
          b.mode = 'still';
          b.anim('roar', 1.6);
          b.say('Rise, and hold the note.', 1.8);
          yield 0.7;
          const l = low ? ['archer', 'archer', 'shield', 'shield'] : ['archer', 'archer', 'husk', 'husk'];
          if (G.foes.filter((f) => !f.gone).length < 7)
            l.forEach((k, i) => {
              const h = (i / l.length) * TAU + 0.6,
                x = C().x + Math.cos(h) * 11,
                z = C().z + Math.sin(h) * 11;
              spawn(k, x, z, b.lvl, { frac: 0.7 }).woke = true;
            });
          yield 1.4;
        }
        b.mode = 'chase';
        yield low ? 0.4 : 0.8;
      }
    },
  },

  forge: {
    name: 'Morrgath, the Walking Forge',
    rig: 'forge',
    life: 80,
    dmg: 1.7,
    speed: 2.5,
    r: 1.9,
    scale: 0.95,
    top: 5.6,
    blood: 'fire',
    gib: '#38302c',
    res: { fire: 0.4 },
    intro: 'The bellows draw in.',
    *script(b) {
      let n = 0;
      for (;;) {
        const low = b.hp < b.max * 0.5;
        n++;
        if (n % 5 === 0) {
          yield* this.flood(b);
          continue;
        }
        const d = dist(b, P()),
          a = d > 9 ? R.pick(['bombs', 'line', 'leap']) : R.pick(['hammer', 'sweep', 'line', 'bombs']);
        if (a === 'hammer') {
          b.mode = 'chase';
          for (let i = 0; i < 14 && dist(b, P()) > 4.5; i++) yield 0.1;
          for (let i = 0; i < (low ? 3 : 2); i++) {
            b.face();
            b.anim('slam', 1.5);
            const x = b.x + Math.sin(b.rot) * 3.6,
              z = b.z + Math.cos(b.rot) * 3.6;
            warnDisc(x, z, 3.6, 0.78, b.dmg * 1.3, 'fire', b, {
              shake: 0.8,
              then: () => {
                wave(b, x, z, 9, 10, b.dmg * 0.6, 'fire', '#ff7020');
                burning(x, z, 2.3, low ? 9 : 6, b.dmg * 0.5, b);
              },
            });
            yield 1.25;
          }
          yield 0.6;
        }
        if (a === 'sweep') {
          b.face();
          b.anim('swing', 1.5);
          warn(
            { kind: CONE, x: b.x, z: b.z, r: 7.5, h: 1.4, rot: b.rot, hide: true, track: true },
            0.78,
            () => {
              G.fx.arc(b.x, b.z, b.rot, 7.8, 1.5, '#ff8030', { y: 1.3, life: 0.4 });
              G.audio.whoosh(0.4, b.x, b.z);
              for (let i = 0; i < 30; i++) {
                const o = b.rot + R.range(-1.4, 1.4),
                  u = R.range(3, 7.5);
                G.fx.flames(b.x + Math.sin(o) * u, 0.2, b.z + Math.cos(o) * u, 0.3, 1, 'fire', 1.6);
              }
              for (const t of allies()) if (inCone(b, t, b.rot, 7.5, 1.4)) strike(t, b.dmg * 1.1, 'fire', b, { push: 12, rot: b.rot });
            },
            b,
          );
          yield 1.7;
        }
        if (a === 'line') {
          for (let i = 0; i < (low ? 3 : 2); i++) {
            b.face();
            b.anim('slam', 1.3);
            for (let k = -1; k <= 1; k++) {
              const rot = b.rot + k * 0.5;
              warn(
                { kind: LINE, x: b.x, z: b.z, r: 1.8, len: 20, rot },
                0.7,
                () => {
                  for (let j = 1; j < 12; j++)
                    after(j * 0.03, () => {
                      const x = b.x + Math.sin(rot) * j * 1.7,
                        z = b.z + Math.cos(rot) * j * 1.7;
                      G.fx.spike('magma', x, z, { s: 1.1, life: 0.9 });
                      G.fx.flames(x, 0.1, z, 0.6, 4, 'fire', 1.4, 4);
                      if (j % 3 === 0) G.fx.light(x, 1, z, '#ff6010', 30, 0.5);
                    });
                  G.audio.boom('fire', 0.6, b.x, b.z);
                  G.gfx.shake(0.4);
                  for (const t of allies()) if (inLine(b.x, b.z, rot, 20, 1.8, t)) strike(t, b.dmg, 'fire', b);
                },
                b,
              );
            }
            yield 1.15;
          }
          yield 0.5;
        }
        if (a === 'bombs') {
          b.anim('roar', 1.6);
          yield 0.6;
          for (let i = 0; i < (low ? 14 : 9); i++) {
            const p = P(),
              lead = i % 3 === 0,
              x = lead ? p.x + p.vx * 0.6 : p.x + R.range(-8, 8),
              z = lead ? p.z + p.vz * 0.6 : p.z + R.range(-8, 8);
            warnDisc(x, z, 2.2, 1.15, b.dmg * 0.8, 'fire', null, { shake: 0.2, then: () => R() < 0.4 && burning(x, z, 1.5, 4, b.dmg * 0.4, b) });
            const x0 = b.x,
              z0 = b.z;
            zone({
              life: 1.15,
              update(dt, q) {
                const u = q.t / 1.15;
                G.rigs.add('rock', {
                  x: lerp(x0, x, u),
                  y: 4 * (1 - u) + Math.sin(u * Math.PI) * 6,
                  z: lerp(z0, z, u),
                  rot: q.t * 5,
                  pitch: q.t * 6,
                  clock: 0,
                  seed: 0,
                  scale: 1.6,
                });
              },
            });
            yield 0.13;
          }
          yield 1.2;
        }
        if (a === 'leap') {
          const p = P(),
            t = { x: p.x, z: p.z };
          b.face();
          b.anim('leap', 1.1);
          G.audio.roar(0.5, b.x, b.z);
          const x0 = b.x,
            z0 = b.z;
          warnDisc(t.x, t.z, 5, 1.15, b.dmg * 1.5, 'fire', null, {
            shake: 1,
            then: () => {
              wave(b, t.x, t.z, 9, 12, b.dmg * 0.6, 'fire', '#ff7020');
              b.y = 0;
            },
          });
          zone({
            life: 1.12,
            update(dt, q) {
              if (b.gone) return;
              const u = clamp(q.t / 1.1);
              b.x = lerp(x0, t.x, u);
              b.z = lerp(z0, t.z, u);
              b.y = Math.sin(u * Math.PI) * 9;
            },
            end() {
              b.y = 0;
            },
          });
          yield 1.9;
        }
        b.mode = 'chase';
        yield low ? 0.5 : 0.9;
      }
    },
    *flood(b) {
      // The floor melts except for a few cool slabs. Afterwards his core lies open.
      const { x, z } = C(),
        low = b.hp < b.max * 0.5,
        n = low ? 3 : 4,
        T = 2.6,
        safe = [];
      b.mode = 'still';
      b.say('The floor is melting. Reach a cool stone!');
      b.anim('roar', T + 1);
      G.audio.roar(0.4, b.x, b.z);
      const a0 = R() * TAU;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * TAU,
          d = R.range(8, 13);
        safe.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d });
      }
      for (const s of safe) G.fx.warn({ kind: SAFE, x: s.x, z: s.z, r: 2.6, time: T + 3.2, c: '#80d0ff' });
      zone({
        life: T,
        update(dt) {
          G.gfx.shake(dt * 1.2);
          for (let i = 0; i < 2; i++) {
            const h = R() * TAU,
              q = Math.sqrt(R()) * 20;
            G.fx.embers(x + Math.cos(h) * q, 0.1, z + Math.sin(h) * q, 1, 1, 'fire', 4);
          }
        },
      });
      G.fx.mark({ x, z, r: 21, kind: CRACK, life: T, c: '#ff6010', fin: T * 0.9 });
      yield T;
      G.fx.mark({ x, z, r: 23, kind: LAVA, life: 3.2, c: '#ff6014', fin: 0.25, a: 0.94 });
      for (const s of safe) G.fx.mark({ x: s.x, z: s.z, r: 2.7, kind: 3, life: 3.2, c: '#000000', glow: 0 });
      G.audio.boom('fire', 1, x, z);
      G.gfx.shake(0.8);
      zone({
        life: 3,
        update(dt, q) {
          if (R() < dt * 60) {
            const h = R() * TAU,
              u = Math.sqrt(R()) * 19;
            G.fx.flames(x + Math.cos(h) * u, 0, z + Math.sin(h) * u, 0.5, 2, 'fire', 1.6, 4);
          }
          G.gfx.light(x, 4, z, '#ff6010', 90, 40);
          every(q, 0.35, dt, () => {
            for (const t of allies())
              if (!safe.some((s) => Math.hypot(t.x - s.x, t.z - s.z) < 2.8)) strike(t, b.dmg * 0.55, 'fire', b, { tick: true });
          });
        },
      });
      yield 3.2;
      b.open = 5;
      b.say('His core is open. Strike now!');
      G.fx.smoke(b.x, 3, b.z, '#a0a0a0', 14, 1.4, 2, 3, 0.7);
      b.stunMax = b.stun = 4.5;
      yield 0.1;
    },
  },

  widow: {
    name: 'Ysolde, the Winter Widow',
    rig: 'widow',
    life: 80,
    dmg: 1.55,
    speed: 3.2,
    r: 0.9,
    scale: 1.1,
    top: 4.9,
    blood: 'cold',
    gib: '#a8d0f0',
    res: { cold: 0.7 },
    float: true,
    intro: 'She has been waiting for company.',
    *script(b) {
      let n = 0;
      for (;;) {
        const low = b.hp < b.max * 0.5;
        n++;
        if (b.hp < b.max * (b.storms ? 0.3 : 0.7) && (b.storms || 0) < 2) {
          yield* this.blizzard(b);
          continue;
        }
        const a = R.pick(['lances', 'discs', 'mirrors', 'gaze', 'garden']);
        if (n % 2) yield* this.blink(b);
        if (a === 'lances') {
          for (let i = 0; i < (low ? 5 : 3); i++) {
            b.face();
            b.anim('cast', 0.85);
            const off = i % 2 ? 0.11 : 0;
            for (let k = -3; k <= 3; k++) {
              const h = b.rot + k * 0.22 + off;
              warn(
                { kind: LINE, x: b.x, z: b.z, r: 0.7, len: 18, rot: h, c: '#60b0ff', hide: true },
                0.55,
                () =>
                  shoot({
                    team: 0,
                    rig: 'frost',
                    scale: 1.5,
                    x: b.x,
                    z: b.z,
                    rot: h,
                    v: 24,
                    r: 0.35,
                    life: 0.9,
                    dmg: b.dmg * 0.8,
                    type: 'cold',
                    src: b,
                    trail: 'cold',
                  }),
                b,
              );
            }
            yield 0.7;
            G.audio.hit('freeze', b.x, b.z);
          }
          yield 0.5;
        }
        if (a === 'discs') {
          b.anim('swing', 1);
          b.face();
          yield 0.45;
          for (let i = 0; i < (low ? 4 : 2); i++) {
            const side = i % 2 ? 1 : -1,
              h = b.rot + side * (0.35 + (i >> 1) * 0.4);
            shoot({
              team: 0,
              rig: 'disc',
              scale: 1.7,
              x: b.x,
              z: b.z,
              rot: h,
              v: 14,
              r: 0.9,
              life: 3.4,
              pierce: 99,
              ghost: true,
              dmg: b.dmg * 0.9,
              type: 'cold',
              src: b,
              trail: 'cold',
              light: 'cold',
              lightK: 15,
              move(s, dt) {
                s.rot -= side * dt * 1.25;
                s.v = 14 + Math.sin(s.t * 1.7) * 3;
                s.vx = Math.sin(s.rot) * s.v;
                s.vz = Math.cos(s.rot) * s.v;
                if (s.t > 1.6 && !s.b) {
                  s.b = true;
                  s.hits.clear();
                }
              },
            });
          }
          G.audio.whoosh(0.8, b.x, b.z);
          yield 1.8;
        }
        if (a === 'mirrors') {
          // Three of her. Only one has a shadow of doubt: the real one glows.
          b.say('Only one of them is real.');
          yield* this.blink(b, true);
          const l = [],
            a0 = R() * TAU,
            m = low ? 4 : 3,
            real = R.int(0, m - 1);
          for (let i = 0; i < m; i++) {
            const h = a0 + (i / m) * TAU,
              x = C().x + Math.cos(h) * 10,
              z = C().z + Math.sin(h) * 10;
            if (i === real) {
              b.x = x;
              b.z = z;
            } else {
              const f = spawn('mirror', x, z, b.lvl, { def: MIRROR });
              f.woke = true;
              f.own = b;
              l.push(f);
            }
          }
          b.away = false;
          b.arrive({ time: 0.55, hue: 'cold', air: true });
          b.aura = 0.9;
          b.mode = 'face';
          for (let i = 0; i < (low ? 6 : 5); i++) {
            for (const f of [b, ...l])
              if (alive(f)) {
                f.rot = angTo(f, P());
                f.anim('point', 0.9);
                const h = f.rot;
                warn(
                  { kind: LINE, x: f.x, z: f.z, r: 0.7, len: 20, rot: h, c: '#60b0ff', hide: true },
                  0.7,
                  () =>
                    shoot({
                      team: 0,
                      rig: 'frost',
                      scale: 1.5,
                      x: f.x,
                      z: f.z,
                      rot: h,
                      v: 22,
                      r: 0.35,
                      life: 1,
                      dmg: b.dmg * 0.7,
                      type: 'cold',
                      src: b,
                      trail: 'cold',
                    }),
                  f,
                );
              }
            yield 1.05;
          }
          b.aura = 0;
          for (const f of l)
            if (alive(f)) {
              f.hp = 0;
              hurt(f, 1, 'cold', { dot: true });
            }
          yield 0.4;
        }
        if (a === 'gaze') {
          b.mode = 'still';
          b.face();
          const s = R() < 0.5 ? 1 : -1;
          let h = b.rot - s * 1.1;
          warn({ kind: CONE, x: b.x, z: b.z, r: 20, h: 1.15, rot: b.rot, c: '#60b0ff' }, 0.95, () => {}, b);
          b.anim('cast', 3.4);
          yield 0.95;
          const live = { on: true };
          G.fx.bolts.push({
            a: [0, 0, 0],
            b: [0, 0, 0],
            c: col('#70c8ff', 3),
            w: 0.55,
            j: 0,
            forks: 0,
            life: 99,
            t: 0,
            live: () =>
              live.on &&
              alive(b) &&
              !(b.stun > 0) && [
                [b.x, 2.4, b.z],
                [b.x + Math.sin(h) * 20, 0.3, b.z + Math.cos(h) * 20],
              ],
          });
          zone({
            life: 2.1,
            update(dt, q) {
              if (!alive(b) || b.stun > 0) {
                q.off = true;
                return;
              }
              h += s * dt * 1.08;
              b.rot = h;
              for (let k = 0; k < 2; k++) {
                const u = R.range(2, 19),
                  x = b.x + Math.sin(h) * u,
                  z = b.z + Math.cos(h) * u;
                G.fx.spike('ice', x, z, { s: R.range(0.5, 1), life: 1.2 });
              }
              every(q, 0.12, dt, () => {
                for (const t of allies()) if (inLine(b.x, b.z, h, 20, 1.1, t)) strike(t, b.dmg * 0.6, 'cold', b, { chill: 2 });
              });
            },
            end() {
              live.on = false;
            },
          });
          yield 2.6;
        }
        if (a === 'garden') {
          b.anim('cast', 1.2);
          yield 0.4;
          const p = P(),
            o = R() * TAU;
          for (let r = 0; r < 4; r++) {
            const q = 2.2 + r * 3,
              k = 4 + r * 4;
            for (let i = 0; i < k; i++) {
              const h = o + (i / k) * TAU,
                x = p.x + Math.cos(h) * q,
                z = p.z + Math.sin(h) * q;
              warnDisc(x, z, 1.5, 0.9, b.dmg * 0.8, 'cold', null, {
                c: '#60b0ff',
                boom: () => {
                  G.fx.spike('ice', x, z, { s: 1.5, life: 1 });
                  G.fx.shards(x, 0.6, z, 5, 4);
                  G.gfx.shake(0.05);
                },
              });
            }
            G.audio.hit('freeze', p.x, p.z);
            yield 0.32;
          }
          yield 0.9;
        }
        b.mode = 'face';
        yield low ? 0.45 : 0.85;
      }
    },
    *blink(b, stay) {
      vanish(b.x, b.z, { r: 1.2, top: 4, hue: 'cold' });
      G.fx.shards(b.x, 1.5, b.z, 18, 6);
      b.away = true;
      yield stay ? 0.45 : 0.1;
      if (stay) return;
      const p = P(),
        h = R() * TAU,
        t = G.world.near(clamp(p.x + Math.cos(h) * 7, C().x - 14, C().x + 14), clamp(p.z + Math.sin(h) * 7, C().z - 14, C().z + 14));
      appear(t.x, t.z, { r: 1.1, top: 4, time: 0.4, hue: 'cold', off: () => b.gone });
      yield 0.4;
      b.x = t.x;
      b.z = t.z;
      G.fx.explode(b.x, b.z, 2, 'cold', { shake: 0.15 });
      blast(b.x, b.z, 2, b.dmg * 0.4, 'cold', b);
      b.away = false;
      b.face();
      yield 0.25;
    },
    *blizzard(b) {
      b.storms = (b.storms || 0) + 1;
      const { x, z } = C();
      b.say('A killing cold. Stay by the fires!');
      yield* this.blink(b, true);
      b.x = x;
      b.z = z;
      b.away = false;
      b.arrive({ time: 0.5, hue: 'cold', air: true });
      b.immune = true;
      b.mode = 'still';
      const n = b.storms > 1 ? 2 : 3,
        fires = [],
        a0 = R() * TAU;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * TAU;
        fires.push({ x: x + Math.cos(a) * 11, z: z + Math.sin(a) * 11, on: true });
      }
      const LIFE = 11;
      for (const f of fires) f.w = G.fx.warn({ kind: SAFE, x: f.x, z: f.z, r: 3.4, time: LIFE, c: '#ffa050' });
      const out = [LIFE * 0.4, LIFE * 0.7];
      zone({
        life: LIFE,
        update(dt, q) {
          b.anim('cast', 9);
          for (let i = 0; i < 9; i++)
            G.fx.p.emit({
              p: [P().x + R.range(-18, 18), R.range(0.2, 5), P().z + R.range(-18, 18)],
              v: [-15, -1.5, 6],
              life: 0.8,
              s0: R.range(0.04, 0.09),
              c0: col('#e0f2ff', 1.6),
              stretch: 0.03,
              k: 0,
              add: 0.5,
            });
          G.gfx.dark = 0.5;
          if (out.length && q.t > out[0] && fires.filter((f) => f.on).length > 1) {
            out.shift();
            const f = R.pick(fires.filter((e) => e.on));
            f.on = false;
            f.w.off = true;
            G.fx.smoke(f.x, 0.5, f.z, '#a0a0a0', 12, 1, 1.6, 2, 0.6);
            b.say('A fire goes out.', 1.4);
          }
          for (const f of fires)
            if (f.on) {
              G.fx.flames(f.x, 0.1, f.z, 0.7, 2, 'fire', 1.7, 4);
              G.gfx.light(f.x, 1.6, f.z, '#ff9040', 60, 11);
            }
          every(q, 0.5, dt, () => {
            for (const p of living()) {
              if (fires.some((f) => f.on && dist(f, p) < 3.6)) continue;
              p.chill = 1.5;
              strike(p, b.dmg * (0.3 + q.t * 0.035), 'cold', b, { tick: true });
            }
          });
          if (q.t > 2) every((q.s ||= {}), 1.5, dt, () => warnDisc(P().x, P().z, 1.7, 1, b.dmg * 0.6, 'cold', null, { c: '#60b0ff', shake: 0.1 }));
        },
        end() {
          G.gfx.dark = 0;
          b.immune = false;
        },
      });
      yield LIFE + 0.2;
      b.say('The storm has spent her.');
      b.stunBar = 1e3;
      b.jolt(1);
      yield 0.1;
    },
  },

  unlit: {
    name: 'The Unlit',
    rig: 'unlit',
    life: 165,
    dmg: 1.6,
    speed: 2.8,
    r: 1.3,
    scale: 1,
    top: 5.6,
    blood: 'holy',
    gib: '#2c2440',
    float: true,
    intro: 'It remembers being bright.',
    *script(b) {
      let n = 0;
      for (;;) {
        const f = b.hp / b.max;
        if (f < 0.66 && !b.p2) {
          b.p2 = true;
          yield* this.eclipse(b);
          continue;
        }
        if (f < 0.33 && !b.p3) {
          b.p3 = true;
          yield* this.eclipse(b);
          b.say('It begins to fall inwards.');
          b.aura = 0.8;
          continue;
        }
        const L = ['spiral', 'claw', 'stars', 'rays', ...(b.p2 ? ['cross', 'lunge'] : []), ...(b.p3 ? ['hole', 'hole'] : [])],
          a = L[n++ % L.length];
        if (a === 'spiral') {
          yield* this.home(b);
          b.anim('cast', 4.4);
          let h = R() * TAU;
          const s = R() < 0.5 ? 1 : -1;
          for (let i = 0; i < (b.p3 ? 34 : 24); i++) {
            spiral(b, b.p2 ? 5 : 4, h, 7.5, i % 2 ? 'gold' : 'orb', i % 2 ? 'fire' : 'shadow', 0.6);
            h += s * 0.21;
            if (i % 3 === 0) G.audio.hit('shadow', b.x, b.z);
            yield 0.13;
          }
          yield 0.8;
        }
        if (a === 'claw') {
          b.mode = 'chase';
          for (let i = 0; i < 12 && dist(b, P()) > 4.2; i++) yield 0.1;
          for (let i = 0; i < 3; i++) {
            b.face();
            b.anim(i % 2 ? 'swing2' : 'swing', 0.95);
            warn(
              { kind: CONE, x: b.x, z: b.z, r: 6, h: 1.05, rot: b.rot, hide: true, track: true },
              0.52,
              () => {
                G.fx.arc(b.x, b.z, b.rot, 6.2, 1.15, '#ffc050', { dir: i % 2 ? -1 : 1 });
                G.audio.whoosh(0.6, b.x, b.z);
                for (const t of allies()) if (inCone(b, t, b.rot, 6, 1.05)) strike(t, b.dmg, 'shadow', b, { push: 6, rot: b.rot });
                for (let k = -2; k <= 2; k++)
                  shoot({
                    team: 0,
                    rig: 'gold',
                    x: b.x,
                    z: b.z,
                    rot: b.rot + k * 0.25,
                    v: 10,
                    r: 0.3,
                    life: 1.8,
                    dmg: b.dmg * 0.5,
                    type: 'fire',
                    src: b,
                    trail: 'holy',
                  });
              },
              b,
            );
            yield 0.68;
          }
          yield 0.6;
        }
        if (a === 'stars') {
          b.anim('roar', 2);
          b.say('Falling stars.', 1.2);
          for (let i = 0; i < (b.p2 ? 20 : 13); i++) {
            const p = P(),
              lead = i % 3 === 0,
              x = lead ? p.x + p.vx * 0.7 : C().x + R.range(-15, 15),
              z = lead ? p.z + p.vz * 0.7 : C().z + R.range(-15, 15);
            warnDisc(x, z, 2.5, 1.15, b.dmg * 0.95, 'fire', null, { c: '#ffb040', shake: 0.25 });
            zone({
              life: 1.15,
              update(dt, q) {
                const h = 22 * (1 - q.t / 1.15);
                G.rigs.add('gold', { x: x - h * 0.3, y: h + 0.4, z, rot: 0, clock: 0, seed: 0, scale: 2.6 });
                G.fx.flames(x - h * 0.3, h, z, 0.3, 1, 'holy', 1.7, 3);
              },
            });
            yield 0.17;
          }
          yield 1.2;
        }
        if (a === 'rays') {
          yield* this.home(b);
          for (let i = 0; i < (b.p3 ? 5 : 3); i++) {
            const h = R() * TAU,
              k = b.p2 ? 8 : 6;
            b.anim('cast', 1.15);
            for (let j = 0; j < k; j++) {
              const o = h + (j / k) * TAU;
              warn(
                { kind: LINE, x: b.x, z: b.z, r: 2, len: 21, rot: o, c: '#ffb040' },
                0.85,
                () => {
                  G.fx.bolt([b.x, 1.4, b.z], [b.x + Math.sin(o) * 21, 1, b.z + Math.cos(o) * 21], {
                    c: '#ffc050',
                    w: 0.9,
                    j: 0,
                    forks: 0,
                    life: 0.32,
                  });
                  for (const t of allies()) if (inLine(b.x, b.z, o, 21, 2, t)) strike(t, b.dmg, 'fire', b);
                },
                b,
              );
            }
            yield 0.85;
            G.audio.boom('fire', 0.6, b.x, b.z);
            G.gfx.shake(0.4);
            yield 0.3;
          }
          yield 0.7;
        }
        if (a === 'cross') {
          b.mode = 'still';
          for (let i = 0; i < 3; i++) {
            b.anim('point', 1);
            wave(b, b.x, b.z, 9, 22, b.dmg * 0.8, 'shadow', '#a060ff');
            G.audio.void(0.4);
            spiral(b, 14, R() * TAU, 5.5, 'orb', 'shadow', 0.55);
            yield 1.05;
          }
          yield 0.6;
        }
        if (a === 'lunge') {
          for (let i = 0; i < 3; i++) {
            b.face();
            b.anim('thrust', 1.1);
            warn(
              { kind: LINE, x: b.x, z: b.z, r: 2.4, len: 15, rot: b.rot, c: '#a060ff', hide: true, track: true, fly: 0.25 },
              0.6,
              () => {
                b.dash = { rot: b.rot, v: 32, t: 0.42, dmg: 1.2, push: 8 };
              },
              b,
            );
            yield 1.15;
          }
          yield 0.3;
        }
        if (a === 'hole') {
          yield* this.home(b);
          b.say('Do not let it pull you in.', 1.8);
          b.anim('roar', 5);
          G.audio.void(5);
          G.fx.mark({ x: b.x, z: b.z, r: 4.2, kind: VOID, life: 5.2, c: '#ffb040', fin: 0.7 });
          zone({
            life: 5,
            update(dt, q) {
              if (!alive(b) || b.stun > 0) {
                q.off = true;
                return;
              }
              for (const p of living()) {
                const d = dist(b, p) || 1,
                  v = clamp(q.t) * 3.7;
                p.x += ((b.x - p.x) / d) * v * dt;
                p.z += ((b.z - p.z) / d) * v * dt;
              }
              G.fx.motes(b.x, 1.5, b.z, R.range(5, 16), 3, 'holy');
              G.gfx.shake(dt);
              every(q, 0.3, dt, () => blast(b.x, b.z, 3.9, b.dmg * 0.7, 'shadow', b, { tick: true }));
              every((q.s ||= {}), 0.8, dt, () => spiral(b, 10, q.t, 5, 'gold', 'fire', 0.5));
            },
            end() {
              if (alive(b)) {
                G.fx.explode(b.x, b.z, 7, 'shadow', { shake: 1 });
                blast(b.x, b.z, 6, b.dmg * 1.6, 'shadow', b);
              }
            },
          });
          yield 5.8;
        }
        b.mode = 'chase';
        yield b.p3 ? 0.35 : b.p2 ? 0.55 : 0.85;
      }
    },
    *home(b) {
      const { x, z } = C();
      b.mode = 'still';
      for (let i = 0; i < 25 && Math.hypot(b.x - x, b.z - z) > 0.6; i++) {
        b.x = lerp(b.x, x, 0.22);
        b.z = lerp(b.z, z, 0.22);
        yield 0.03;
      }
    },
    *eclipse(b) {
      // The light goes out. It strikes from the dark; four embers bring the light back.
      b.say('The light goes out. Gather the four embers!');
      yield* this.home(b);
      G.audio.void(2);
      G.gfx.ripple(b.x, 1, b.z, 0.07);
      b.anim('roar', 1.6);
      yield 0.9;
      vanish(b.x, b.z, { r: 1.6, top: 4, hue: 'shadow' });
      b.away = true;
      b.immune = true;
      const { x, z } = C(),
        l = [],
        a0 = R() * TAU;
      for (let i = 0; i < 4; i++) {
        const a = a0 + (i / 4) * TAU;
        l.push({ x: x + Math.cos(a) * R.range(9, 14), z: z + Math.sin(a) * R.range(9, 14) });
      }
      let done = false;
      b.embers = l;
      zone({
        life: 1e9,
        update(dt, q) {
          if (allDown()) {
            q.off = true;
            return;
          }
          G.gfx.dark = 0.93;
          for (const e of l)
            if (!e.got) {
              G.fx.embers(e.x, 0.4, e.z, 0.3, 1, 'holy', 1.4);
              G.gfx.light(e.x, 0.9, e.z, '#ffc060', 22, 6);
              G.rigs.add('gold', { x: e.x, y: 1 + Math.sin(q.t * 3) * 0.2, z: e.z, rot: q.t, clock: 0, seed: 0, scale: 1.4 });
              const p = nearestHero(e);
              if (p && dist(e, p) < 1.5) {
                e.got = true;
                G.fx.explode(e.x, e.z, 2.5, 'holy', { shake: 0.2 });
                G.audio.chime(l.filter((k) => k.got).length);
                G.ui.float(p.x, 2.6, p.z, `${l.filter((k) => k.got).length} of 4`, '#ffd070', 22);
              }
            }
          if (l.every((e) => e.got)) {
            done = true;
            q.off = true;
          }
        },
        end() {
          G.gfx.dark = 0;
        },
      });
      while (!done && !allDown()) {
        const p = P(),
          h = R() * TAU,
          s = { x: p.x + Math.sin(h) * 9, z: p.z + Math.cos(h) * 9 },
          rot = h + Math.PI;
        appear(s.x, s.z, { r: 1.3, top: 3.5, time: 0.85, hue: 'holy', off: () => done });
        warn({ kind: LINE, x: s.x, z: s.z, r: 2.4, len: 18, rot, c: '#ffb040' }, 0.85, () => {
          zone({
            life: 0.5,
            hit: false,
            update(dt, q) {
              const u = (q.t / 0.5) * 18;
              b.x = s.x + Math.sin(rot) * u;
              b.z = s.z + Math.cos(rot) * u;
              b.rot = rot;
              b.away = false;
              b.act = { n: 'swing', t: q.t / 0.5 };
              G.gfx.light(b.x, 2, b.z, '#ffb040', 40, 9);
              G.fx.flames(b.x, 1, b.z, 1, 2, 'shadow', 2);
              for (const t of allies())
                if (!q.hit && dist(t, b) < 2.1) {
                  q.hit = true;
                  strike(t, b.dmg * 1.1, 'shadow', b, { push: 8, rot });
                }
            },
            end() {
              if (done) return;
              b.away = true;
              vanish(b.x, b.z, { r: 1.3, top: 3.5, hue: 'shadow' });
            },
          });
          G.audio.whoosh(0.5, s.x, s.z);
        });
        yield R.range(1.5, 2.1);
      }
      if (allDown()) return;
      b.x = x;
      b.z = z;
      b.away = false;
      b.immune = false;
      b.act = null;
      G.gfx.flash = 0.5;
      G.fx.explode(x, z, 8, 'holy', { shake: 0.8 });
      b.say('The light finds it.');
      b.stunBar = 1e3;
      b.jolt(1);
      yield 0.1;
    },
  },
};
for (const k in BOSSES) Object.assign(BOSSES[k], { id: k, mass: 99, heavy: true, attacks: [] });
const BLOOM = {
  name: 'heartbloom',
  rig: 'worm',
  life: 2.6,
  dmg: 0,
  speed: 0,
  r: 0.8,
  mass: 99,
  heavy: true,
  attacks: [],
  noCorpse: true,
  blood: 'poison',
  gib: '#50ff90',
  scale: 0.8,
  init(f) {
    f.tint = [0.5, 1.8, 0.9];
    f.up = 1;
  },
  think() {},
};
const MIRROR = {
  name: 'mirror',
  rig: 'widow',
  life: 1.2,
  dmg: 1,
  speed: 0,
  r: 0.9,
  mass: 99,
  heavy: true,
  attacks: [],
  noCorpse: true,
  blood: 'cold',
  gib: '#a8d0f0',
  scale: 1.1,
  top: 4.9,
  init(f) {
    f.tint = [0.75, 0.85, 1];
    f.quick = true;
  },
  think(f, dt) {
    if (f.play) f.playOn(dt);
    f.y = 0;
  },
  onDeath(f) {
    warnDisc(f.x, f.z, 3.6, 0.7, foeDmg(f.lvl) * 1.3, 'cold', null, { c: '#60b0ff' });
  },
};
Foe.prototype.anim = function (n, len) {
  if (this.play?.n !== n || this.play.t >= len * 0.95 || n !== 'cast') this.play = { n, len, t: 0 };
};
Foe.prototype.playOn = function (dt) {
  const p = this.play;
  if (!p) return;
  p.t += dt;
  this.act = { n: p.n, t: p.t / p.len };
  if (p.t >= p.len) {
    this.play = null;
    this.act = null;
  }
};

const ARRIVE = { stag: 'poison', choir: 'poison', forge: 'fire', widow: 'cold', unlit: 'holy' };
const LIGHT = { stag: '#a8e0b0', choir: '#a0ffd0', forge: '#ff9050', widow: '#b0d8ff', unlit: '#ffd080' };

export class Boss extends Foe {
  constructor(id, x, z, lvl, o = {}) {
    const d = BOSSES[id];
    super(id, x, z, lvl, { def: d });
    this.boss = true;
    this.id = id;
    this.scale = d.scale;
    this.max = this.hp = foeLife(lvl) * tougher(true) * 0.85 * d.life * (o.tough || 1);
    this.dmg = foeDmg(lvl) * d.dmg;
    this.mode = 'face';
    this.wake = 2.4;
    this.fade = 1;
    this.woke = true;
    this.rot = angTo(this, G.player);
    this.speed = d.speed;
  }
  face() {
    this.rot = angTo(this, ahead(G.player, 0.4, 0.8));
  }
  say(t, time = 2.6) {
    G.ui.call(t, time);
  }
  onStun() {
    this.run_ = null;
    this.play = null;
    this.y = 0;
    this.aura = this.p3 ? 0.8 : 0;
    if (this.away) this.away = false;
  }
  think(dt) {
    if (allDown()) {
      this.act = null;
      return;
    }
    // With several around it, it turns to another one now and then.
    this.eyeT = (this.eyeT || 0) - dt;
    if (!this.target || this.target.dead || (this.eyeT <= 0 && !this.play && !this.dash)) {
      this.eyeT = R.range(4, 8);
      this.target = this.target && R() < 0.4 ? R.pick(living()) : nearestHero(this);
    }
    G.player = this.target;
    this.eye = angTo(this, G.player);
    this.playOn(dt);
    if (this.wake > 0) {
      this.wake -= dt;
      if (!this.came) {
        this.came = true;
        this.arrive({ time: 1, r: this.r * 1.3, hue: ARRIVE[this.id] });
        G.gfx.shake(0.4);
        return;
      }
      if (this.wake < 1.7 && !this.roared) {
        this.roared = true;
        this.anim('roar', 1.7);
        G.audio.roar(0.6, this.x, this.z);
        G.audio.voice(this.id, 'wake', this.x, this.z);
        G.gfx.shake(0.6);
        G.gfx.ripple(this.x, 2, this.z, 0.05);
      }
      return;
    }
    if (this.dash) {
      this.charge(dt);
      return;
    }
    this.run_ ||= { g: this.def.script(this), t: 0 };
    this.run_.t -= dt;
    let n = 0;
    while (this.run_ && this.run_.t <= 0 && n++ < 5) {
      const s = this.run_.g.next();
      if (s.done) {
        this.run_ = null;
        break;
      }
      if (this.run_) this.run_.t += s.value ?? 0;
    }
    if (this.away) return;
    const d = dist(this, G.player),
      dir = angTo(this, G.player);
    if (this.mode === 'chase' && !this.play) {
      this.steer(dir, 3, dt);
      if (d > this.r + 2.2) this.drive(this.rot, 1, dt);
    } else if (this.mode === 'face' && !this.play) this.steer(dir, 3, dt);
  }
  draw() {
    if (this.away) return;
    super.draw();
    G.gfx.light(this.x + 1.5, 5.5 + this.y, this.z + 1.5, LIGHT[this.id], 60, 13);
  }
}
export { DISC, FROST, RUNE, damp };
