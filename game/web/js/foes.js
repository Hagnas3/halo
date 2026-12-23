import { G, R, TAU, angDiff, angTo, clamp, col, damp, dist, turnTo, lerp } from './util.js';
import { CONE, CRACK, DISC, FROST, HUE, LAVA, LINE, POISON, RUNE } from './fx.js';
import { after, allies, blast, every, foesIn, hurt, inCone, inLine, nearest, roll, shoot, strike, warn, warnDisc, zone } from './combat.js';
import { GLOW } from './particles.js';
import { foeDmg, foeLife } from './data.js';

/** Takes turns: only a few enemies press the attack, and never all at the same
 * moment. The others circle, feint, and wait for an opening. */
export const Turns = {
  list: new Set(),
  next: 0,
  bigAt: 0,
  clear() {
    this.list.clear();
    this.next = this.bigAt = 0;
  },
  ask(f, kind = 'near') {
    if (this.next > G.time + 3) this.next = 0;
    for (const o of this.list) if (o.gone || o.away || G.time > o.turnTill) this.list.delete(o);
    if (this.list.has(f)) return true;
    if (G.time < this.next && f.elite !== 2) return false;
    const l = f.lvl,
      max = kind === 'far' ? (l < 9 ? 1 : l < 22 ? 2 : 3) : l < 5 ? 2 : l < 18 ? 3 : 4;
    let n = 0;
    for (const o of this.list) if (o.turnKind === kind) n++;
    if (n >= max && f.elite !== 2) return false;
    f.turnKind = kind;
    f.turnTill = G.time + 5;
    this.list.add(f);
    this.next = G.time + R.range(0.2, 0.75);
    return true;
  },
  /** A charged blow: one at a time, with a pause after it. */
  big() {
    if (this.bigAt > G.time + 12) this.bigAt = 0;
    if (G.time < this.bigAt) return false;
    this.bigAt = G.time + R.range(3, 5.5);
    return true;
  },
};
const fwd = (f, d) => ({ x: f.x + Math.sin(f.rot) * d, z: f.z + Math.cos(f.rot) * d });
const swipe = (range, half, m, type, o = {}) => ({
  n: o.n || 'swing',
  range,
  wind: 0.5,
  rec: 0.45,
  cd: 1.1,
  ...o,
  start(f) {
    warn(
      { kind: CONE, x: f.x, z: f.z, r: range + 0.6, h: half, rot: f.rot },
      this.wind,
      () => {
        G.fx.arc(f.x, f.z, f.rot, range + 0.6, half, o.c || '#ff9070', { y: f.scale, k: 1 });
        for (const t of allies()) if (inCone(f, t, f.rot, range + 0.6, half)) strike(t, f.dmg * m, type, f);
        G.audio.whoosh(0.8, f.x, f.z);
      },
      f,
    );
  },
});
const burning = (x, z, r, life, dmg, src, kind = LAVA) => {
  const poison = kind === POISON;
  G.fx.mark({ x, z, r, kind, life: life + 0.4, c: poison ? '#90c030' : '#ff6014', fin: 0.3 });
  zone({
    life,
    update(dt, s) {
      if (R() < dt * 5) poison ? G.fx.smoke(x, 0.2, z, '#5c7820', 1, r * 0.7, 1.2, 0.5, 0.5) : G.fx.flames(x, 0.05, z, r * 0.8, 1, 'fire', 1.1);
      if (!poison) G.gfx.light(x, 0.8, z, '#ff6010', 6 * r, r * 2.6);
      every(s, 0.4, dt, () => blast(x, z, r * 0.92, dmg * 0.4, poison ? 'shadow' : 'fire', src, { tick: true }));
    },
  });
};
export { burning };

/** What enemies come out of in each land. */
const GATE = { wood: 'poison', crypt: 'holy', cinder: 'fire', pale: 'cold', void: 'shadow' };
/** Something steps out of nowhere: a sign on the ground, light drawn in, then a burst.
 * o: r size, top height, time until it stands there, hue, sound */
export function appear(x, z, o = {}) {
  const { r = 0.6, top = 2, time = 0.5, hue = GATE[G.world.biome] || 'shadow' } = o,
    [, edge] = HUE[hue],
    w = r * 1.5 + 0.7,
    sure = (fn) => () => !o.off?.() && fn();
  G.fx.mark({ x, z, r: w, kind: RUNE, life: time + 0.9, c: edge, k: 1.1, fin: 0.08, fout: 0.6 });
  G.fx.motes(x, top * 0.5, z, w * 1.5, 14, hue);
  G.fx.light(x, 1.4, z, edge, 16 + r * 14, time + 0.35, 6 + r * 2);
  G.audio.arrive(hue, clamp(r / 1.6, 0.2, 1), x, z);
  for (let t = 0; t < time; t += 0.09)
    after(
      t,
      sure(() => G.fx.flames(x, 0.05, z, w * 0.6, 3, hue, 0.8 + r * 0.5, 2 + top)),
    );
  if (hue === 'cold')
    for (let i = 0; i < 5; i++)
      G.fx.spike('ice', x + Math.cos(i * 1.26) * w * 0.75, z + Math.sin(i * 1.26) * w * 0.75, {
        s: 0.35 + r * 0.35,
        life: time + 0.5,
        delay: i * 0.04,
      });
  if (hue === 'poison')
    for (let i = 0; i < 4; i++)
      G.fx.spike('root', x + Math.cos(i * 1.57) * w * 0.7, z + Math.sin(i * 1.57) * w * 0.7, {
        s: 0.45 + r * 0.4,
        life: time + 0.5,
        tilt: 0.8,
        delay: i * 0.05,
      });
  if (hue === 'fire' || hue === 'holy') G.fx.chunk(x, 0.2, z, hue === 'fire' ? '#4c2418' : '#6c6454', 4, 4, 0.6);
  if (hue === 'shadow') G.fx.mark({ x, z, r: w * 1.1, kind: CRACK, life: time + 1.2, c: edge });
  after(
    time,
    sure(() => {
      G.fx.ring(x, z, w * 1.4, edge, 0.35, 1.6);
      G.fx.burst(x, top * 0.45, z, hue, 10 + r * 8, 4 + r * 2);
      G.fx.smoke(x, 0.15, z, '#2c2824', 4, w * 0.6, 0.9, 0.8, 0.6);
      if (hue === 'cold') G.fx.shards(x, top * 0.4, z, 10, 4);
    }),
  );
}
/** The other half: something is gone from here at once. */
export function vanish(x, z, o = {}) {
  const { r = 0.6, top = 2, hue = GATE[G.world.biome] || 'shadow' } = o,
    [, edge] = HUE[hue];
  G.fx.ring(x, z, r * 2 + 0.6, edge, 0.3, 1.4);
  G.fx.motes(x, top * 0.5, z, r + 0.8, 14, hue);
  G.fx.embers(x, 0.4, z, r + 0.2, 16, hue, 2.5);
  G.fx.smoke(x, 0.5, z, '#1c1a20', 5, r, 0.9, 1.4, 0.7);
  G.fx.light(x, 1.4, z, edge, 18, 0.3, 6);
  G.audio.leave(hue, x, z);
}

/** A blow that is gathered for a while. Stagger the enemy and it is gone. */
const charged = (range, r, type, o = {}) => ({
  n: 'slam',
  range,
  wind: 1.45,
  rec: 0.9,
  cd: 9,
  big: type,
  ...o,
  start(f) {
    const c = fwd(f, 1.5);
    warnDisc(c.x, c.z, r, this.wind, f.dmg * 2, type, f, { shake: 0.35, push: 9 });
  },
});

export const FOES = {
  husk: {
    rig: 'husk',
    life: 1,
    dmg: 1,
    speed: 3.1,
    r: 0.5,
    mass: 1,
    attacks: [
      swipe(1.7, 0.8, 1, 'phys', { wind: 0.5, chain: 0.4 }),
      charged(1.9, 2.5, 'phys'),
      {
        n: 'leap',
        range: 5.5,
        min: 3,
        wind: 0.6,
        rec: 0.7,
        cd: 5,
        start(f) {
          warn(
            { kind: LINE, x: f.x, z: f.z, r: 1.3, len: 5, rot: f.rot },
            0.6,
            () => {
              f.dash = { rot: f.rot, v: 17, t: 0.28, dmg: 1.3 };
            },
            f,
          );
        },
      },
    ],
  },
  gnawer: {
    rig: 'gnawer',
    life: 0.5,
    dmg: 0.7,
    speed: 6.4,
    r: 0.45,
    mass: 0.6,
    ring: [5, 7.5],
    pace: 0.8,
    weave: 0.9,
    evade: 0.3,
    behind: true,
    runs: true,
    attacks: [
      {
        n: 'bite',
        range: 4,
        wind: 0.42,
        rec: 0.35,
        cd: 1.6,
        start(f) {
          after(0.42, () => {
            if (!f.gone && !(f.stun > 0) && !(f.frozen > 0)) f.dash = { rot: f.rot, v: 17, t: 0.26, dmg: 1 };
          });
        },
      },
    ],
  },
  archer: {
    rig: 'archer',
    life: 0.75,
    dmg: 0.95,
    speed: 3.2,
    r: 0.45,
    mass: 0.8,
    keep: [6, 11],
    weave: 0.5,
    evade: 0.2,
    shy: true,
    blood: 'phys',
    gib: '#c8c0a0',
    attacks: [
      {
        n: 'bow',
        range: 14,
        min: 4,
        wind: 1.7,
        rec: 0.7,
        cd: 9,
        sight: true,
        big: 'cold',
        start(f) {
          warn(
            { kind: LINE, x: f.x, z: f.z, r: 0.7, len: 18, rot: f.rot },
            1.7,
            () => {
              shoot({
                team: 0,
                rig: 'frost',
                scale: 1.5,
                x: f.x,
                z: f.z,
                rot: f.rot,
                v: 32,
                r: 0.4,
                life: 0.8,
                dmg: f.dmg * 1.9,
                type: 'cold',
                src: f,
                trail: 'cold',
              });
              G.audio.bow(0.6, f.x, f.z);
              G.gfx.shake(0.12);
            },
            f,
          );
        },
      },
      {
        n: 'bow',
        range: 13,
        wind: 0.85,
        rec: 0.5,
        cd: 1.7,
        sight: true,
        start(f) {
          warn(
            { kind: LINE, x: f.x, z: f.z, r: 0.45, len: 13, rot: f.rot, c: '#60c8ff' },
            0.85,
            () => {
              shoot({
                team: 0,
                rig: 'bone',
                x: f.x,
                z: f.z,
                rot: f.rot,
                v: 21,
                r: 0.25,
                life: 1,
                dmg: f.dmg,
                type: 'phys',
                src: f,
                trail: 'cold',
                glow: 0.5,
              });
              G.audio.bow(1, f.x, f.z);
            },
            f,
          );
        },
      },
      {
        n: 'bow',
        range: 12,
        wind: 1,
        rec: 0.6,
        cd: 7,
        sight: true,
        start(f) {
          for (let i = -1; i <= 1; i++)
            warn(
              { kind: LINE, x: f.x, z: f.z, r: 0.45, len: 11, rot: f.rot + i * 0.26, c: '#60c8ff' },
              1,
              () =>
                shoot({
                  team: 0,
                  rig: 'bone',
                  x: f.x,
                  z: f.z,
                  rot: f.rot + i * 0.26,
                  v: 19,
                  r: 0.25,
                  life: 0.9,
                  dmg: f.dmg * 0.8,
                  type: 'phys',
                  src: f,
                  trail: 'cold',
                  glow: 0.5,
                }),
              f,
            );
        },
      },
    ],
  },
  shield: {
    rig: 'shield',
    life: 1.7,
    dmg: 1.2,
    speed: 2.5,
    r: 0.6,
    mass: 2,
    slowTurn: 2.6,
    ring: [2.8, 4],
    pace: 0.7,
    guards: true,
    blood: 'phys',
    gib: '#5c6470',
    block: (f, n) => !(f.stun > 0) && !(f.frozen > 0) && !f.at && Math.abs(angDiff(f.rot + Math.PI, n)) < 1.05,
    attacks: [
      swipe(2.2, 0.5, 1.3, 'phys', { n: 'thrust', wind: 0.6, rec: 0.8 }),
      {
        n: 'swing2',
        range: 4,
        min: 1.5,
        wind: 0.65,
        rec: 0.9,
        cd: 5,
        start(f) {
          warn(
            { kind: LINE, x: f.x, z: f.z, r: 1.5, len: 4.5, rot: f.rot },
            0.65,
            () => {
              f.dash = { rot: f.rot, v: 15, t: 0.3, dmg: 1.2, push: 9 };
            },
            f,
          );
        },
      },
    ],
  },
  bloater: {
    rig: 'bloater',
    life: 1.3,
    dmg: 1.4,
    speed: 2.1,
    r: 0.7,
    mass: 1.6,
    free: true,
    noCorpse: true,
    gib: '#8ca050',
    blood: 'poison',
    attacks: [
      {
        n: 'spit',
        range: 8,
        min: 3,
        wind: 0.7,
        rec: 0.5,
        cd: 3.4,
        sight: true,
        start(f) {
          const t = f.target,
            x = t.x,
            z = t.z;
          after(0.35, () => {
            if (f.gone || f.stun > 0) return;
            arcShot(f, x, z, 0.75, 'venom', 1.9, () => {
              G.fx.explode(x, z, 1.8, 'poison', { shake: 0.05 });
              blast(x, z, 1.8, f.dmg * 0.7, 'shadow', f);
              burning(x, z, 1.8, 3.5, f.dmg * 0.4, f, POISON);
            });
          });
        },
      },
      {
        n: 'roar',
        range: 1.9,
        wind: 0.9,
        rec: 0.2,
        cd: 9,
        start(f) {
          f.fuse = 0.9;
          warnDisc(f.x, f.z, 3.2, 0.9, 0, 'poison', f, {
            then: () => {
              f.hp = 0;
              hurt(f, 1, 'phys', { dot: true });
            },
          });
        },
      },
    ],
    onDeath(f) {
      const x = f.x,
        z = f.z;
      warnDisc(x, z, 3, 0.75, f.dmg * 1.5, 'shadow', null, {
        boom: () => G.fx.explode(x, z, 3, 'poison', { shake: 0.25 }),
        then: () => foesIn(x, z, 3).forEach((e) => hurt(e, e.max * 0.3, 'shadow', { foe: true, dot: true })),
      });
    },
    tick(f, dt) {
      f.swell = f.fuse > 0 ? 1 - (f.fuse -= dt) / 0.9 : 0;
    },
  },
  acolyte: {
    rig: 'acolyte',
    life: 0.95,
    dmg: 0.72,
    speed: 3,
    r: 0.5,
    mass: 0.9,
    keep: [7, 11],
    shy: true,
    float: true,
    gib: '#28443c',
    attacks: [
      {
        n: 'cast',
        range: 12,
        wind: 0.8,
        rec: 0.6,
        cd: 2.4,
        sight: true,
        start(f) {
          after(0.8, () => {
            if (f.gone || f.stun > 0) return;
            for (let i = -1; i <= 1; i++)
              shoot({
                team: 0,
                rig: 'green',
                x: f.x,
                z: f.z,
                rot: f.rot + i * 0.35,
                v: 7,
                home: 1.1,
                r: 0.3,
                life: 3.2,
                dmg: f.dmg * 0.7,
                type: 'shadow',
                src: f,
                trail: 'poison',
              });
            G.audio.cast('shadow', 1.2, f.x, f.z);
          });
        },
      },
    ],
    tick(f, dt) {
      // mends and shields the others
      f.mend = (f.mend ?? 2) - dt;
      if (f.mend > 0 || f.stun > 0 || f.frozen > 0) return;
      f.mend = 4.5;
      const l = foesIn(f.x, f.z, 8)
        .filter((e) => e !== f && !e.boss && e.def.name !== 'acolyte')
        .sort((a, b) => a.hp / a.max - b.hp / b.max)
        .slice(0, 3);
      for (const e of l) {
        e.hp = Math.min(e.max, e.hp + e.max * 0.22);
        e.shell = Math.max(e.shell || 0, e.max * 0.2);
        G.fx.bolt([f.x, 1.6, f.z], [e.x, 1, e.z], { c: '#40ffa0', w: 0.09, life: 0.45, j: 0.3 });
        G.fx.embers(e.x, 0.3, e.z, 0.6, 12, 'poison', 2);
      }
      if (l.length) G.fx.ring(f.x, f.z, 2.5, '#40ffa0', 0.5);
    },
  },
  brute: {
    rig: 'brute',
    life: 3.2,
    dmg: 1.9,
    speed: 2.7,
    r: 0.85,
    mass: 4,
    ring: [5.5, 8],
    pace: 0.5,
    scale: 1.05,
    top: 2.7,
    attacks: [
      {
        n: 'slam',
        range: 2.6,
        wind: 0.85,
        rec: 0.8,
        cd: 2.2,
        start(f) {
          const c = fwd(f, 1.8);
          warnDisc(c.x, c.z, 2.4, 0.85, f.dmg, 'phys', f, { shake: 0.4 });
        },
      },
      {
        n: 'gore',
        range: 12,
        min: 4.5,
        wind: 1.05,
        rec: 0.3,
        cd: 6,
        sight: true,
        big: 'phys',
        start(f) {
          G.audio.roar(1.9, f.x, f.z);
          warn(
            { kind: LINE, x: f.x, z: f.z, r: 2, len: 13, rot: f.rot },
            1.05,
            () => {
              f.dash = { rot: f.rot, v: 19, t: 0.75, dmg: 1.4, push: 14, wall: true, dust: true };
              G.audio.roar(1.5, f.x, f.z);
            },
            f,
          );
        },
      },
    ],
  },
  wraith: {
    rig: 'wraith',
    life: 0.85,
    dmg: 1.2,
    speed: 4.4,
    r: 0.45,
    mass: 0.7,
    float: true,
    ring: [5, 8],
    pace: 0.8,
    weave: 0.7,
    evade: 0.25,
    behind: true,
    veil: 0.5,
    noCorpse: true,
    blood: 'shadow',
    gib: '#30305c',
    attacks: [
      swipe(2.0, 0.9, 1, 'shadow', { wind: 0.45, c: '#90a0ff' }),
      {
        n: 'cast',
        range: 11,
        min: 3,
        wind: 0.35,
        rec: 0.1,
        cd: 4.5,
        start(f) {
          const t = f.target;
          f.immune = true;
          G.fx.motes(f.x, 1, f.z, 1.2, 16, 'cold');
          after(0.35, () => {
            if (f.gone) return;
            f.away = true;
            vanish(f.x, f.z, { hue: 'cold' });
          });
          // A sign on the ground tells where it will be.
          after(0.55, () => {
            if (f.gone) return;
            const b = t.rot ?? 0;
            f.next = G.world.near(t.x - Math.sin(b) * 1.7, t.z - Math.cos(b) * 1.7, 4);
            appear(f.next.x, f.next.z, { hue: 'cold', time: 0.4, r: 0.45, off: () => f.gone });
          });
          after(0.95, () => {
            if (f.gone) return;
            f.x = f.next.x;
            f.z = f.next.z;
            f.away = f.immune = false;
            f.rot = angTo(f, t);
            f.begin(f.def.attacks[0]);
          });
        },
      },
    ],
  },
  imp: {
    rig: 'imp',
    life: 0.55,
    dmg: 0.9,
    speed: 4.6,
    r: 0.4,
    mass: 0.5,
    keep: [5, 9],
    weave: 0.9,
    evade: 0.3,
    hops: true,
    shy: true,
    gib: '#702818',
    attacks: [
      {
        n: 'cast',
        range: 11,
        wind: 0.5,
        rec: 0.4,
        cd: 2.5,
        start(f) {
          const t = f.target,
            x = t.x + (t.vx || 0) * 0.5,
            z = t.z + (t.vz || 0) * 0.5;
          warnDisc(x, z, 1.5, 1.15, f.dmg, 'fire', null, { c: '#ff7020', shake: 0.08, then: () => burning(x, z, 1.3, 2.6, f.dmg * 0.4, f) });
          after(0.4, () => {
            if (!f.gone) arcShot(f, x, z, 0.75, 'ember', 1.7);
          });
        },
      },
    ],
  },
  sentinel: {
    rig: 'sentinel',
    life: 2.6,
    dmg: 1.6,
    speed: 2.3,
    r: 0.8,
    mass: 4,
    top: 3,
    ring: [3.5, 5.5],
    pace: 0.35,
    wakes: 7,
    res: { cold: 0.6 },
    blood: 'cold',
    gib: '#80b8e0',
    attacks: [
      swipe(2.6, 0.9, 1, 'cold', { n: 'swing', wind: 0.7, c: '#a0e0ff' }),
      {
        n: 'slam',
        range: 9,
        wind: 1.1,
        rec: 0.9,
        cd: 4.5,
        big: 'cold',
        start(f) {
          for (let i = -1; i <= 1; i++) {
            warn(
              { kind: LINE, x: f.x, z: f.z, r: 1.3, len: 10, rot: f.rot + i * 0.42 },
              1.1,
              ({ rot }) => {
                for (let k = 1; k < 9; k++)
                  after(k * 0.025, () => {
                    const x = f.x + Math.sin(rot) * k * 1.15,
                      z = f.z + Math.cos(rot) * k * 1.15;
                    G.fx.spike('ice', x, z, { s: 0.75, life: 0.9 });
                    G.fx.shards(x, 0.4, z, 3, 3);
                  });
                G.audio.hit('freeze', f.x, f.z);
                for (const t of allies()) if (inLine(f.x, f.z, rot, 10, 1.3, t)) strike(t, f.dmg, 'cold', f);
              },
              f,
            );
          }
        },
      },
    ],
    onDeath(f) {
      for (let i = 0; i < 8; i++)
        shoot({
          team: 0,
          rig: 'frost',
          scale: 0.8,
          x: f.x,
          z: f.z,
          rot: (i * TAU) / 8,
          v: 8,
          r: 0.25,
          life: 1.1,
          dmg: f.dmg * 0.5,
          type: 'cold',
          src: f,
          trail: 'cold',
          glow: 0.5,
        });
    },
  },
  worm: {
    rig: 'worm',
    life: 1.7,
    dmg: 1.5,
    speed: 5.2,
    r: 0.7,
    mass: 9,
    heavy: true,
    top: 2.6,
    gib: '#a08890',
    init(f) {
      f.up = 0;
      f.away = true;
    },
    think(f, dt, t, d) {
      f.wt = (f.wt ?? 1) - dt;
      if (f.away) {
        if (f.rising) return;
        f.drive(angTo(f, t), 1, dt);
        if (R() < dt * 14) {
          G.fx.smoke(f.x, 0.05, f.z, '#5c4a3c', 1, 0.5, 0.7, 0.8, 0.8);
          G.fx.chunk(f.x, 0.2, f.z, '#58483c', 1, 3, 0.7);
        }
        if (d < 1.6 || f.wt < -4) {
          f.rising = true;
          warnDisc(f.x, f.z, 2, 0.7, f.dmg * 1.2, 'phys', null, {
            then: () => {
              f.rising = f.away = false;
              f.wt = 4.5;
              f.spat = 1;
            },
          });
        }
      } else {
        f.rot = turnTo(f.rot, angTo(f, t), 4 * dt);
        if (f.wt <= 0) {
          f.sink = true;
          f.immune = true;
        } else if (!f.at && (f.spat -= dt) < 0) {
          f.spat = 1.6;
          f.begin(d < 3 ? f.def.attacks[0] : f.def.attacks[1]);
        }
      }
    },
    tick(f, dt) {
      if (f.sink) {
        f.up = Math.max(0, f.up - dt * 2.4);
        if (!f.up) {
          f.sink = f.immune = false;
          f.away = true;
          f.wt = 0.8;
        }
      } else if (!f.away) f.up = Math.min(1, f.up + dt * 5);
    },
    attacks: [
      swipe(2.9, 0.7, 1.1, 'phys', { n: 'bite', wind: 0.55 }),
      {
        n: 'spit',
        range: 12,
        wind: 0.6,
        rec: 0.4,
        cd: 1,
        start(f) {
          after(0.6, () => {
            if (f.gone || f.away || f.stun > 0) return;
            for (let i = -1; i <= 1; i++)
              shoot({
                team: 0,
                rig: 'venom',
                x: f.x,
                z: f.z,
                rot: f.rot + i * 0.2,
                v: 11,
                r: 0.3,
                life: 1.4,
                y: 1.6,
                dmg: f.dmg * 0.6,
                type: 'shadow',
                src: f,
                trail: 'poison',
              });
          });
        },
      },
    ],
  },
  ooze: {
    rig: 'ooze',
    life: 1.5,
    dmg: 1.1,
    speed: 3,
    r: 0.7,
    mass: 1.5,
    noCorpse: true,
    ring: [4, 6],
    pace: 0.6,
    blood: 'shadow',
    gib: '#5c2090',
    top: 1.7,
    attacks: [
      {
        n: 'leap2',
        range: 6,
        wind: 0.65,
        rec: 0.6,
        cd: 2,
        start(f) {
          const t = f.target,
            d = Math.min(dist(f, t), 6),
            c = fwd(f, d),
            r = 1.7 * f.scale;
          warnDisc(c.x, c.z, r, 0.95, f.dmg, 'shadow', f, { shake: 0.1, fixed: true });
          after(0.45, () => {
            if (!f.gone && !(f.stun > 0)) f.hop = { x0: f.x, z0: f.z, ...G.world.near(c.x, c.z), t: 0 };
          });
        },
      },
    ],
    tick(f, dt) {
      if (!f.hop) return;
      const h = f.hop;
      h.t += dt / 0.5;
      f.x = lerp(h.x0, h.x, clamp(h.t));
      f.z = lerp(h.z0, h.z, clamp(h.t));
      f.y = Math.sin(clamp(h.t) * Math.PI) * 2.2;
      if (h.t >= 1) {
        f.hop = null;
        f.y = 0;
      }
    },
    onDeath(f) {
      if (f.gen >= 2) return;
      for (const s of [-1, 1]) {
        const e = spawn('ooze', f.x + s * 0.7, f.z, f.lvl, { quiet: true, gen: (f.gen || 0) + 1, scale: f.scale * 0.68, frac: 0.42 });
        G.fx.burst(e.x, 0.5, e.z, 'shadow', 10, 4);
        G.fx.ring(e.x, e.z, 1.1, '#8030e0', 0.3, 1.2);
        e.woke = true;
        e.kx = s * 7;
      }
    },
  },
};
for (const k in FOES) FOES[k].name = k;
/** A thrown thing that only looks dangerous; the damage comes with the warning. */
function arcShot(f, x, z, time, rig, scale, land) {
  const x0 = f.x,
    z0 = f.z;
  zone({
    life: time,
    update(dt, q) {
      const u = q.t / time,
        X = lerp(x0, x, u),
        Z = lerp(z0, z, u),
        y = 1.4 * (1 - u) + Math.sin(u * Math.PI) * 3;
      G.rigs.add(rig, { x: X, y, z: Z, rot: 0, clock: 0, seed: 0, scale });
      if (rig === 'ember') G.fx.flames(X, y, Z, 0.1, 1, 'fire', 0.7, 0.3);
    },
    end: land,
  });
}

/** What makes an elite dangerous. */
const TRAITS = {
  storm: {
    name: 'Stormbound',
    tint: [0.75, 0.85, 1.5],
    tick(f, dt) {
      f.t1 = (f.t1 ?? 2) - dt;
      if (f.t1 < 0) {
        f.t1 = 3.2;
        const t = f.target;
        if (t)
          warnDisc(t.x, t.z, 1.8, 0.95, f.dmg * 0.9, 'light', null, {
            c: '#80a0ff',
            boom: (x, z) => {
              G.fx.bolt([x, 15, z], [x, 0, z], { w: 0.3 });
              G.fx.explode(x, z, 1.8, 'light', { shake: 0.15 });
            },
          });
      }
    },
  },
  molten: {
    name: 'Molten',
    tint: [1.6, 0.8, 0.6],
    tick(f, dt) {
      f.t2 = (f.t2 ?? 1) - dt;
      if (f.t2 < 0 && f.run > 0.3) {
        f.t2 = 0.9;
        burning(f.x, f.z, 1.1, 3, f.dmg * 0.4, f);
      }
    },
    death(f) {
      warnDisc(f.x, f.z, 3.4, 1, f.dmg * 1.4, 'fire', null, { c: '#ff7020' });
    },
  },
  haste: {
    name: 'Frenzied',
    tint: [1.4, 1.1, 0.7],
    init(f) {
      f.speed *= 1.4;
      f.quickness = 1.35;
    },
  },
  vamp: {
    name: 'Bloodfed',
    tint: [1.5, 0.6, 0.7],
    tick(f, dt) {
      if (f.hp < f.max && G.time - (f.hitAt || 0) > 2) f.hp = Math.min(f.max, f.hp + f.max * 0.06 * dt);
    },
    drink: true,
  },
  rime: {
    name: 'Rimebound',
    tint: [0.7, 1.1, 1.5],
    tick(f, dt) {
      f.t3 = (f.t3 ?? 3) - dt;
      if (f.t3 < 0) {
        f.t3 = 5.5;
        for (let i = 0; i < 6; i++)
          shoot({
            team: 0,
            rig: 'frost',
            x: f.x,
            z: f.z,
            rot: (i / 6) * TAU + f.clock,
            v: 6.5,
            r: 0.3,
            life: 1.7,
            dmg: f.dmg * 0.6,
            type: 'cold',
            src: f,
            trail: 'cold',
            glow: 0.6,
          });
      }
    },
  },
  ward: {
    name: 'Shielded',
    tint: [1.4, 1.3, 0.8],
    init(f) {
      f.shell = f.max * 0.6;
    },
    tick(f, dt) {
      if (G.time - (f.hitAt || 0) > 5) f.shell = Math.min(f.max * 0.6, (f.shell || 0) + f.max * 0.2 * dt);
    },
  },
};

let seed = 1;
export class Foe {
  constructor(name, x, z, lvl, o = {}) {
    const d = FOES[name] || o.def;
    Object.assign(this, {
      def: d,
      x,
      z,
      y: 0,
      lvl,
      rot: R() * TAU,
      clock: R() * 9,
      seed: (seed += 0.37),
      walk: R() * 6,
      run: 0,
      kx: 0,
      kz: 0,
      cds: new Map(),
      wait: R() * 0.8,
      target: null,
      traits: [],
      pack: null,
      elite: 0,
    });
    this.scale = (d.scale || 1) * (o.scale || 1) * R.range(0.94, 1.07);
    this.r = d.r * (o.scale || 1);
    this.mass = d.mass;
    this.speed = d.speed * R.range(0.92, 1.08);
    this.max = this.hp = foeLife(lvl) * d.life * (o.frac || 1) * R.range(0.92, 1.08);
    this.dmg = foeDmg(lvl) * d.dmg;
    this.top = (d.top || 2) * this.scale;
    this.blood = d.blood || 'blood';
    this.gib = d.gib;
    this.heavy = d.heavy;
    this.res = d.res;
    this.noCorpse = d.noCorpse;
    this.gen = o.gen || 0;
    if (d.block) this.block = (n) => d.block(this, n);
    this.onDeath = (t) => {
      d.onDeath?.(this, t);
      for (const x of this.traits) x.death?.(this);
    };
    d.init?.(this);
  }
  /** 1: a stronger pack member, 2: its leader with special traits. */
  promote(tier) {
    this.elite = tier;
    const n = tier === 2 ? (this.lvl > 20 ? 3 : this.lvl > 8 ? 2 : 1) : 0;
    this.max = this.hp *= tier === 2 ? 4.5 : 1.9;
    this.dmg *= tier === 2 ? 1.35 : 1.15;
    if (tier === 2) {
      this.scale *= 1.28;
      this.r *= 1.2;
      this.mass *= 2.5;
      this.top *= 1.28;
    }
    this.traits = R.shuffle(Object.values(TRAITS)).slice(0, n);
    for (const t of this.traits) t.init?.(this);
    this.tint = this.traits[0]?.tint || [1.1, 1.1, 1.35];
    this.aura = tier === 2 ? 0.55 : 0.15;
    if (tier === 2)
      this.title = `${R.pick(['Gor', 'Vael', 'Mor', 'Skar', 'Ith', 'Ul', 'Drez', 'Oth', 'Khar', 'Nym'])}${R.pick(['gash', 'dreth', 'vik', 'moth', 'rane', 'zul', 'keth', 'orn'])}`;
    return this;
  }
  jolt(v) {
    if (this.stun > 0 || this.gone) return;
    this.stunBar = (this.stunBar || 0) + v;
    const m = this.boss ? 24 : this.elite === 2 ? 45 : this.def.life > 2 ? 38 : 28;
    this.stunK = this.stunBar / m;
    if (this.stunBar >= m) {
      this.stunBar = 0;
      this.stunK = 0;
      this.stun = this.boss ? 3.6 : this.elite === 2 ? 1.2 : 1.1;
      this.stunMax = this.stun;
      this.at = null;
      this.dash = null;
      this.fuse = 0;
      if (this.boss || this.elite) {
        G.fx.star(this.x, this.top, this.z, 'holy', 2, 0.5);
        G.ui.float(this.x, this.top + 0.4, this.z, 'Staggered', '#ffd870', 20);
        G.audio.hit('crit', this.x, this.z);
      }
      this.onStun?.();
    }
  }
  begin(a) {
    this.at = { a, t: 0, len: a.wind + a.rec };
    this.cds.set(a, a.cd * R.range(0.85, 1.3));
    if (this.def.veil) this.fade = 0;
    a.start(this);
  }
  drive(dir, k, dt) {
    const v = this.speed * k * (this.chill > 0 ? 0.6 : 1) * (this.hex > 0 ? 0.75 : 1);
    this.x += Math.sin(dir) * v * dt;
    this.z += Math.cos(dir) * v * dt;
    this.run = damp(this.run, Math.min(1, k), 9, dt);
    this.walk += (v * dt * 2.6) / this.scale;
    this.moved = true;
  }
  pick() {
    let b = null,
      bd = 1e9;
    for (const t of allies()) {
      if (t.gone) continue;
      const d = dist(this, t) * (t.decoy ? 0.3 : t === G.player ? 0.85 : 1);
      if (d < bd) {
        bd = d;
        b = t;
      }
    }
    return b;
  }

  /** Returns false once the body can be forgotten. */
  update(dt) {
    this.flash = damp(this.flash || 0, 0, 12, dt);
    if (this.gone) {
      this.goneT += dt;
      this.dead = Math.min(1, this.goneT * 1.9);
      const f = this.quick ? 0.05 : 8;
      this.fade = clamp((this.goneT - f) / (this.quick ? 0.5 : 1.8));
      this.y = Math.max(0, (this.y || 0) - dt * 4);
      return this.fade < 1;
    }
    if (this.coming) {
      const c = this.coming,
        u = clamp((c.t += dt) / c.len);
      this.clock += dt;
      this.fade = clamp(1.15 - u * 1.15);
      this.y = this.def.float || c.air ? 0 : -this.top * 0.55 * (1 - u) ** 2;
      this.act = null;
      this.run = 0;
      if (u >= 1) {
        this.coming = null;
        this.fade = this.y = 0;
      }
      return true;
    }
    const p = G.player,
      d = this;
    for (const k of ['burn', 'rot_', 'chill', 'shock', 'open', 'guard', 'thaw', 'hex']) if (d[k] > 0) d[k] -= dt;
    if (this.stunBar > 0) {
      this.stunBar = Math.max(0, this.stunBar - dt * (this.boss ? 0.6 : 5));
      this.stunK = this.stunBar / (this.boss ? 24 : 30);
    }
    if (this.hex > 0 && !this.gone && R() < dt * 12) {
      const a = this.clock * 4;
      for (const q of [a, a + Math.PI])
        G.fx.p.emit({
          p: [this.x + Math.cos(q) * 0.5 * this.scale, this.top * 0.95, this.z + Math.sin(q) * 0.5 * this.scale],
          v: [0, 0.5, 0],
          life: 0.5,
          s0: 0.16,
          s1: 0.03,
          c0: col('#60ffdc', 1.8),
          k: GLOW,
        });
    }
    this.dotT = (this.dotT || 0) + dt;
    if (this.dotT > 0.45) {
      this.dotT = 0;
      if (this.burn > 0) {
        G.fx.flames(this.x, 0.6 * this.scale, this.z, 0.35, 3, 'fire', 0.8);
        hurt(this, this.burnD * 0.45, 'fire', { dot: true });
      } else this.burnD = 0;
      if (this.rot_ > 0) hurt(this, this.rotD * 0.45, 'shadow', { dot: true });
      else this.rotD = 0;
      if (this.shock > 0 && R() < 0.6)
        G.fx.bolt(
          [this.x + R.range(-0.5, 0.5), R.range(0.3, 1.8), this.z + R.range(-0.5, 0.5)],
          [this.x + R.range(-0.5, 0.5), R.range(0.3, 1.8), this.z + R.range(-0.5, 0.5)],
          { w: 0.04, life: 0.12, forks: 0 },
        );
      if (this.gone) return true;
    }
    this.ice = damp(this.ice || 0, this.frozen > 0 ? 1 : this.chill > 0 ? 0.35 : 0, 12, dt);
    if (Math.abs(this.kx) + Math.abs(this.kz) > 0.1) {
      this.x += this.kx * dt;
      this.z += this.kz * dt;
      const f = Math.exp(-7 * dt);
      this.kx *= f;
      this.kz *= f;
      G.world.collide(this);
    }
    if (this.frozen > 0) {
      this.frozen -= dt;
      this.at = null;
      this.dash = null;
      this.act = null;
      if (this.frozen <= 0) G.fx.shards(this.x, 1, this.z, 8, 4);
      return true;
    }
    this.clock += dt;
    if (this.stun > 0) {
      this.stun -= dt;
      this.act = { n: 'stun', t: 1 - this.stun / (this.stunMax || 1) };
      this.run = 0;
      if (R() < dt * 6)
        G.fx.p.emit({
          p: [this.x + Math.cos(this.clock * 6) * 0.4, this.top, this.z + Math.sin(this.clock * 6) * 0.4],
          life: 0.4,
          s0: 0.12,
          c0: col('#ffe080', 3),
          k: 6,
        });
      if (this.stun <= 0) {
        this.act = null;
        this.onWake?.();
      }
      return true;
    }
    const far = dist(this, p);
    if (!this.woke) {
      this.run = 0;
      this.act = null;
      if (far < (this.def.wakes || 13) && !p.dead && G.world.sees(this, p)) {
        this.woke = true;
        if (R() < 0.6) G.audio.voice(this.def.name, 'wake', this.x, this.z, this.scale / (this.def.scale || 1));
      } else return true;
      if (this.pack) for (const f of this.pack) if (!f.woke) after(R() * 0.5, () => (f.woke = true));
    }
    // Nobody stays stuck inside a wall.
    if (!this.hop && !this.away && !this.dash && !G.world.free(this.x, this.z)) {
      if ((this.lost = (this.lost || 0) + dt) > 0.8) {
        const q = G.world.near(this.x, this.z);
        if (dist(q, this) > 2.5) this.jump(q);
        else Object.assign(this, q);
        this.lost = 0;
      }
    } else this.lost = 0;
    this.moved = false;
    this.think(dt);
    this.def.tick?.(this, dt);
    for (const t of this.traits) t.tick?.(this, dt);
    if (!this.moved) this.run = damp(this.run, 0, 9, dt);
    if (!this.hop) G.world.collide(this);
    return true;
  }
  think(dt) {
    const q = this.quickness || 1;
    for (const [a, t] of this.cds) this.cds.set(a, t - dt * q);
    this.target = this.pick();
    const t = this.target;
    if (!t || G.player.dead) {
      this.at = null;
      this.act = null;
      return;
    }
    const d = dist(this, t) - this.r - t.r,
      dir = angTo(this, t);
    if (this.dash) {
      this.charge(dt);
      return;
    }
    if (this.at) {
      const s = this.at,
        lock = s.a.wind * 0.62;
      s.t += dt;
      // Turns with its target at first, then commits. A glint marks that moment.
      if (s.t < lock) this.rot = turnTo(this.rot, dir, (this.def.slowTurn || 4.5) * dt);
      else if (!s.lit) {
        s.lit = true;
        G.fx.p.emit({ p: [this.x, this.top * 0.92, this.z], life: 0.2, s0: 0.5 * this.scale, s1: 0.1, c0: col('#fff0d0', 0.9), k: 6, spin: 4 });
      }
      if (s.a.big && s.t < s.a.wind) {
        this.gather = s.t / s.a.wind;
        if (R() < dt * 26) G.fx.motes(this.x, 1.1 * this.scale, this.z, 1.5, 1, s.a.big === 'phys' ? 'fire' : s.a.big);
      } else this.gather = 0;
      this.act = { n: s.a.n, t: s.t < s.a.wind ? (0.5 * s.t) / s.a.wind : 0.5 + (0.5 * (s.t - s.a.wind)) / s.a.rec };
      if (s.t >= s.len) {
        this.at = null;
        this.act = null;
        if (s.a.chain && !s.again && d < s.a.range + 1 && R() < s.a.chain) {
          this.begin(s.a);
          this.at.again = true;
          return;
        }
        this.rest(q);
      }
      return;
    }
    this.gather = 0;
    if (this.def.think) {
      this.def.think(this, dt, t, d);
      return;
    }
    const def = this.def,
      me = t === G.player,
      // Walk: straight when the way is clear, otherwise follow the paths.
      see = (this.look = (this.look || 0) - dt) <= 0 ? ((this.look = 0.3), (this.clear = G.world.sees(this, t, this.r * 0.8))) : this.clear;
    this.wait -= dt * q;
    if (this.turnT > 0 && (this.turnT -= dt) <= 0) this.rest(q);
    if (me && see && d < 9) this.evade(dt, d);
    if (this.dash) return;
    const mine = def.free || !me || def.keep || this.turnT > 0;
    if (!mine && this.wait <= 0 && see && d < 8.5 && Turns.ask(this)) this.turnT = 4;
    if ((mine || this.turnT > 0) && (this.wait <= 0 || this.turnT > 0) && d < 14 && see) {
      const l = def.attacks.filter((a) => d < a.range && d >= (a.min || 0) && !(this.cds.get(a) > 0));
      if (l.length && (!me || !def.keep || Turns.ask(this, 'far'))) {
        const big = l.find((a) => a.big),
          rest = l.filter((a) => a !== big);
        if (big && (R() < 0.45 || !rest.length) && Turns.big()) return this.begin(big);
        if (rest.length) return this.begin(rest.length > 1 && R() < 0.6 ? rest[rest.length - 1] : rest[0]);
      }
      if (def.keep) this.wait = 0.2;
    }
    let go = see ? dir : G.world.way2player(this),
      k = 1;
    if (go == null) {
      this.rot = turnTo(this.rot, dir, 5 * dt);
      return;
    }
    this.side ||= R() < 0.5 ? 1 : -1;
    if (see && (this.backT = (this.backT || 0) - dt) > 0 && d < 9) {
      // Just struck: out of reach again.
      go = dir + Math.PI + this.side * 0.7;
      k = def.runs ? 1.1 : 0.6;
    } else if (def.keep && see) {
      const [a, b] = def.keep;
      if (d < a) go = dir + Math.PI + this.side * 0.4;
      else if (d < b) {
        go = dir + this.side * 1.45;
        k = 0.45;
        if (R() < dt * 0.3) this.side *= -1;
      } else go += this.side * (def.weave || 0) * 0.6;
    } else if (me && see && !def.free && !(this.turnT > 0)) [go, k] = this.stalk(dt, t, d, dir);
    else if (d < 0.35) k = 0;
    if (def.veil) this.fade = damp(this.fade || 0, this.turnT > 0 || !me || d > 11 ? 0 : def.veil, 5, dt);
    let sx = Math.sin(go),
      sz = Math.cos(go);
    for (const o of G.near)
      if (o !== this && !o.gone && !o.away) {
        const dx = this.x - o.x,
          dz = this.z - o.z,
          e = Math.hypot(dx, dz),
          // Those who wait give each other room, so they end up on all sides.
          m = this.r + o.r + (this.turnT > 0 || o.turnT > 0 ? 0.25 : 1.1);
        if (e < m && e > 0.01) {
          sx += (dx / e) * (1 - e / m) * 1.6;
          sz += (dz / e) * (1 - e / m) * 1.6;
        }
      }
    if (k > 0.02) this.drive(Math.atan2(sx, sz), k, dt);
    this.rot = turnTo(this.rot, def.runs && this.backT > 0 ? go : dir, (def.slowTurn || 7) * dt);
  }
  /** Gives the turn away and breathes for a moment. */
  rest(q = 1) {
    Turns.list.delete(this);
    this.turnT = 0;
    this.backT = R.range(0.4, 1.1);
    this.wait = (this.def.keep ? R.range(0.5, 1.4) : R.range(0.7, 2.2)) / q;
  }
  /** Waiting for a turn: hold a distance, move around, feint, stand and stare. */
  stalk(dt, t, d, dir) {
    const def = this.def,
      [a, b] = def.ring || [3.2, 5],
      pace = def.pace || 0.45;
    if (d > b + 0.4) return [dir + this.side * (def.weave || 0.25) * clamp((d - b) / 5), 1];
    if ((this.moodT = (this.moodT || 0) - dt) <= 0) {
      const r = R();
      this.mood = r < 0.24 ? 'stare' : r < 0.42 ? 'feint' : 'circle';
      this.moodT = this.mood === 'feint' ? 0.42 : R.range(0.6, 1.7);
      if (R() < 0.35) this.side *= -1;
      if (def.behind && t.rot != null) this.side = angDiff(angTo(t, this), t.rot + Math.PI) > 0 ? -1 : 1;
    }
    if (def.guards) {
      // Shields stand between the player and whoever shoots from behind them.
      const w = G.near.find((o) => o.def.keep && !o.gone && dist(o, this) < 9);
      if (w) {
        const h = angTo(t, w),
          x = t.x + Math.sin(h) * (a + t.r + 0.8),
          z = t.z + Math.cos(h) * (a + t.r + 0.8);
        if (Math.hypot(x - this.x, z - this.z) > 0.6) return [angTo(this, { x, z }), 0.9];
      }
    }
    if (d < a - 0.3) return [dir + Math.PI + this.side * 0.6, 0.75];
    if (this.mood === 'stare') return [dir, 0];
    if (this.mood === 'feint') return [dir, d > a - 0.2 ? 1 : 0];
    return [dir + this.side * (d > (a + b) / 2 ? 1.3 : 1.75), pace];
  }
  /** Quick ones jump out of the line of fire. Shy ones jump away from you. */
  evade(dt, d) {
    const p = G.player,
      n = p.now;
    if ((this.evadeT = (this.evadeT || 0) - dt) > 0 || this.chill > 0) return;
    let hop = null;
    if (this.def.evade && n && n !== this.sawN) {
      this.sawN = n;
      if (Math.abs(angDiff(p.rot, angTo(p, this))) < 0.35 && R() < this.def.evade) hop = angTo(p, this) + this.side * 1.4;
    }
    if (hop == null && this.def.shy && d < 2.6 && R() < dt * 2.5) hop = angTo(p, this) + this.side * R.range(0, 0.7);
    if (hop == null) return;
    const x = this.x + Math.sin(hop) * 2.2,
      z = this.z + Math.cos(hop) * 2.2;
    if (!G.world.free(x, z)) return;
    this.evadeT = R.range(2.5, 4.5);
    this.side *= -1;
    G.fx.smoke(this.x, 0.1, this.z, '#4c4640', 2, 0.35, 0.6, 0.6, 0.5);
    this.dash = { rot: hop, face: this.rot, v: 13, t: 0.18, soft: true };
  }
  charge(dt) {
    const c = this.dash;
    c.t -= dt;
    const x = this.x,
      z = this.z;
    this.x += Math.sin(c.rot) * c.v * dt;
    this.z += Math.cos(c.rot) * c.v * dt;
    this.rot = c.face ?? c.rot;
    this.run = 1;
    this.moved = true;
    this.walk += dt * 16;
    if (c.soft) this.y = Math.max(0, Math.sin(clamp(c.t / 0.18) * Math.PI)) * 0.45;
    if (c.dust) G.fx.smoke(this.x, 0.1, this.z, '#4c4038', 1, 0.6, 0.9, 1, 0.8);
    c.seen ||= new Set();
    for (const t of allies())
      if (!c.soft && !c.seen.has(t) && dist(this, t) < this.r + t.r + 0.35) {
        c.seen.add(t);
        strike(t, this.dmg * c.dmg, 'phys', this, { push: c.push || 4, rot: c.rot });
      }
    const hit = G.world.collide(this);
    if (hit && Math.hypot(this.x - x, this.z - z) < c.v * dt * 0.4) {
      if (c.wall) {
        G.fx.explode(this.x, this.z, 1.8, 'phys', { shake: 0.4 });
        this.stunBar = 1e3;
        this.jolt(1);
      }
      this.dash = null;
      c.end?.(true);
    } else if (c.t <= 0) {
      this.dash = null;
      c.end?.(false);
    }
    if (!this.dash) {
      if (c.soft) this.y = 0;
      else if (!this.boss && !this.at) this.rest();
      else this.wait = 0.4;
    }
  }
  /** Comes into the world here, seen by all. o: see appear() */
  arrive(o = {}) {
    if (this.def.rig === 'worm') {
      G.fx.smoke(this.x, 0.1, this.z, '#5c4a3c', 8, 0.9, 1, 1.4, 0.9);
      G.fx.chunk(this.x, 0.2, this.z, '#58483c', 6, 5);
      if (this.away) return this;
    }
    const time = o.time ?? 0.55;
    this.coming = { t: 0, len: time, air: o.air };
    this.fade = 1;
    appear(this.x, this.z, { r: this.r, top: this.top, off: () => this.gone, ...o, time });
    return this;
  }
  /** Gone from here and back at another place. */
  jump(q, o) {
    if (!this.away) vanish(this.x, this.z, { r: this.r, top: this.top, ...o });
    this.x = q.x;
    this.z = q.z;
    this.dash = this.at = this.act = this.hop = null;
    this.arrive(o);
  }
  draw() {
    const g = this.at ? this.gather || 0 : 0;
    if (g) {
      this.aura = (this.aura0 ??= this.aura || 0) + g * 1.1;
    } else if (this.aura0 != null) {
      this.aura = this.aura0;
      this.aura0 = null;
    }
    if (this.away && !this.def.rig.startsWith('worm')) return;
    if (this.away && this.up <= 0) return;
    G.rigs.add(this.def.rig, this);
  }
}
/** quiet: it has been here all along, so nothing shows it coming. */
export function spawn(name, x, z, lvl, o = {}) {
  const f = new Foe(name, x, z, lvl, o);
  G.foes.push(f);
  if (!o.quiet) f.arrive();
  return f;
}

/** A raised body that fights for the player. */
export class Minion {
  constructor(x, z, bow) {
    const p = G.player,
      s = p.sheet;
    Object.assign(this, {
      x,
      z,
      y: 0,
      r: 0.4,
      raised: true,
      bow,
      rot: p.rot,
      clock: R() * 9,
      seed: R() * 9,
      walk: 0,
      run: 0,
      scale: 0.95,
      wait: 0.7,
      up: 0,
      flash: 0,
    });
    this.max = this.hp = (40 + p.sheet.life * 0.55) * (1 + s.s.minLife / 100);
  }
  fall(quiet) {
    if (this.gone) return;
    this.gone = true;
    G.minions.splice(G.minions.indexOf(this), 1);
    if (G.player.sheet.f.has('z:grave')) {
      const { x, z } = this,
        r = 2.8 * G.player.sheet.area;
      G.fx.explode(x, z, r, 'shadow', { shake: 0.15 });
      after(0.03, () => foesIn(x, z, r).forEach((e) => hurt(e, roll(1.5, 'shadow', { minion: true }), 'shadow', { minion: true, kb: 5 })));
    }
    G.fx.chunk(this.x, 0.8, this.z, this.dust || '#c0b8d8', quiet ? 4 : 9, 5, 0.6);
    G.fx.embers(this.x, 0.6, this.z, 0.5, 12, 'shadow');
  }
  update(dt) {
    this.clock += dt;
    this.flash = damp(this.flash, 0, 10, dt);
    this.up = Math.min(1, this.up + dt * 1.6);
    this.y = -1.7 * (1 - this.up);
    this.hp = Math.min(this.max, this.hp + this.max * 0.02 * dt);
    if (this.up < 1) return;
    const p = G.player,
      home = dist(this, p);
    if (home > 18) {
      const q = G.world.near(p.x + R.range(-2, 2), p.z + R.range(-2, 2));
      this.x = q.x;
      this.z = q.z;
      this.up = 0;
      return;
    }
    let go = null;
    this.think = (this.think || 0) - dt;
    if (this.think <= 0) {
      this.think = 0.25;
      this.t = nearest(this.x, this.z, 11);
      if (this.t && !G.world.sees(this, this.t)) this.t = null;
    }
    const t = this.t && !this.t.gone && !this.t.away ? this.t : null;
    this.wait -= dt;
    if (this.at != null) {
      this.at += dt / 0.7;
      this.act = { n: this.bow ? 'bow' : this.wolf ? 'bite' : 'swing', t: this.at };
      if (t) this.rot = turnTo(this.rot, angTo(this, t), 8 * dt);
      if (this.at >= 0.5 && !this.did) {
        this.did = true;
        if (this.bow)
          shoot({
            rig: 'bone',
            x: this.x,
            z: this.z,
            rot: this.rot,
            v: 20,
            r: 0.3,
            life: 0.8,
            type: 'shadow',
            trail: 'shadow',
            glow: 0.5,
            minion: true,
            dmg: () => roll(0.42, 'shadow', { minion: true }),
          });
        else if (this.wolf) this.bite(t);
        else {
          G.fx.arc(this.x, this.z, this.rot, 1.9, 1, '#b080ff', { k: 0.6 });
          if (t && dist(this, t) < 2.2 + t.r) hurt(t, roll(0.5, 'shadow', { minion: true }), 'shadow', { dir: this.rot, kb: 1.5, minion: true });
        }
      }
      if (this.at >= 1) {
        this.at = null;
        this.act = null;
        this.wait = R.range(0.2, 0.5);
      }
    } else if (t) {
      const d = dist(this, t) - t.r;
      if (d < (this.bow ? 8 : 1.3)) {
        if (this.wait <= 0) {
          this.at = 0;
          this.did = false;
          this.rot = angTo(this, t);
        }
      } else go = angTo(this, t);
    } else if (home > 3.5) go = angTo(this, p);
    if (go != null) {
      let sx = Math.sin(go),
        sz = Math.cos(go);
      for (const o of G.minions)
        if (o !== this) {
          const dx = this.x - o.x,
            dz = this.z - o.z,
            e = Math.hypot(dx, dz);
          if (e < 1.1 && e > 0.01) {
            sx += (dx / e) * 0.8;
            sz += (dz / e) * 0.8;
          }
        }
      go = Math.atan2(sx, sz);
      this.x += Math.sin(go) * (this.pace || 6.4) * dt;
      this.z += Math.cos(go) * (this.pace || 6.4) * dt;
      this.rot = turnTo(this.rot, go, 9 * dt);
      this.walk += dt * 14;
    }
    this.run = damp(this.run, go != null ? 1 : 0, 9, dt);
    G.world.collide(this);
  }
  draw() {
    G.rigs.add('skeleton', this);
  }
}
/** Geri, Freki, and sometimes their father. */
export class Wolf extends Minion {
  constructor(x, z, great) {
    super(x, z);
    Object.assign(this, {
      raised: false,
      wolf: true,
      great,
      left: 15,
      pace: great ? 8.5 : 9.5,
      scale: great ? 1.9 : 1.25,
      dust: '#9098a8',
      wait: 0.2,
    });
    if (great) this.max = this.hp *= 1.8;
  }
  bite(t) {
    if (!t || dist(this, t) > 2.4 + t.r) return;
    const m = this.great ? 1.35 : 0.72;
    G.fx.arc(this.x, this.z, this.rot, 1.5 * this.scale, 0.7, '#ffe0a0', { k: 0.7 });
    hurt(t, roll(m, 'phys', { minion: true }), 'phys', { dir: this.rot, kb: this.great ? 5 : 1, stun: this.great ? 2 : 1, minion: true });
    if (G.player.sheet.f.has('m:wolves')) G.player.heal(G.player.sheet.life * 0.008, true);
  }
  update(dt) {
    super.update(dt);
    if (!this.gone && (this.left -= dt) <= 0) this.fall(true);
  }
  draw() {
    G.rigs.add('wolf', this);
  }
}
export { FROST, DISC };
