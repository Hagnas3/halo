import { G, R, TAU, angDiff, angTo, clamp, col, damp, dist, turnTo, lerp } from './util.js';
import { CONE, CRACK, DISC, FROST, HUE, LAVA, LINE, POISON, RUNE } from './fx.js';
import { after, ahead, allies, blast, every, foesIn, hurt, inCone, inLine, nearest, roll, shoot, strike, warn, warnDisc, zone } from './combat.js';
import { GLOW } from './particles.js';
import { foeDmg, foeLife } from './data.js';
import { motion } from './moves.js';
import { horde } from './horde.js';
import { allDown, nearestHero, tougher } from './party.js';

/** Takes turns: only a few enemies press the attack, and never all at the same
 * moment. The others hold the ground they have taken and wait for an opening. Who
 * is walked up to does not wait: 'close' turns are extra. */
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
      max = kind === 'close' ? (l < 5 ? 1 : 2) : kind === 'far' ? (l < 9 ? 1 : l < 22 ? 2 : 3) : l < 5 ? 2 : l < 18 ? 3 : 4;
    // Everybody has their own to deal with.
    let n = kind === 'close' ? 0 : 1 - G.players.length;
    for (const o of this.list) if (o.turnKind === kind) n++;
    if (n >= max && f.elite !== 2) return false;
    f.turnKind = kind;
    f.turnTill = G.time + 5;
    this.list.add(f);
    this.next = G.time + R.range(0.12, 0.5);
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
/** Moves that go from the left to the right. */
const LEFT = new Set(['back', 'clawL']);
/** n: the move or moves, which follow each other. step: how far it steps into the blow.
 * lunge: how far it follows somebody who walks away from the blow. */
const swipe = (range, half, m, type, o = {}) => ({
  n: o.n || ['clawR', 'clawL'],
  range,
  step: 0.45,
  lunge: 2,
  wind: 0.5,
  rec: 0.45,
  cd: 1.1,
  ...o,
  start(f) {
    warn(
      { kind: CONE, x: f.x, z: f.z, r: range + 0.6, h: half, rot: f.rot },
      this.wind,
      () => {
        G.fx.arc(f.x, f.z, f.rot, range + 0.6, half, o.c || '#ff9070', { y: f.scale, k: 1, dir: LEFT.has(f.at?.n) ? -1 : 1 });
        for (const t of allies()) if (inCone(f, t, f.rot, range + 0.6, half)) strike(t, f.dmg * m, type, f, { push: o.push });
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
  step: 0.5,
  lunge: 2.2,
  big: type,
  ...o,
  start(f) {
    const c = fwd(f, 1.5);
    warnDisc(c.x, c.z, r, this.wind, f.dmg * 2, type, f, { shake: 0.35, push: 9 });
  },
});

/** Fighting with what is in the hands: how it is held, how it moves, how often it
 * stops a blow, and what it can do with it. */
const hands = (hold, attacks, o = {}) => ({ hold, attacks, parry: 0.2, ...o });
const HUSK = {
  claws: hands(
    'claws',
    [
      swipe(1.7, 0.8, 1, 'phys', { n: ['clawR', 'clawL', 'rend'], chain: 0.5 }),
      charged(1.9, 2.5, 'phys', { n: 'rend' }),
      {
        n: 'pounce',
        range: 5.5,
        min: 3,
        wind: 0.6,
        rec: 0.7,
        cd: 5,
        start(f) {
          warn(
            { kind: LINE, x: f.x, z: f.z, r: 1.3, len: 5, rot: f.rot },
            0.6,
            () => (f.dash = { rot: f.rot, v: 17, t: 0.28, dmg: 1.3, arc: 0.7 }),
            f,
          );
        },
      },
    ],
    { parry: 0.06 },
  ),
  axe: hands('one', [
    swipe(1.9, 0.8, 1.1, 'phys', { n: ['chop', 'slash', 'back'], wind: 0.55, chain: 0.4 }),
    charged(1.9, 2.4, 'phys', { n: 'chop' }),
  ]),
  rusty: hands('one', [swipe(1.9, 0.9, 1, 'phys', { n: ['slash', 'back', 'chop'], wind: 0.5, chain: 0.5 })], { parry: 0.26 }),
  club: hands('one', [swipe(1.8, 0.7, 1.15, 'phys', { n: ['chop', 'slash'], wind: 0.6, chain: 0.3 }), charged(1.9, 2.4, 'phys', { n: 'chop' })]),
  spear: hands(
    'spear',
    [
      swipe(2.7, 0.24, 1.1, 'phys', { n: 'stab', wind: 0.55, rec: 0.55, step: 0.7, chain: 0.35 }),
      swipe(2.3, 1, 0.8, 'phys', { n: 'sweep', wind: 0.65, cd: 4 }),
    ],
    {
      parry: 0.24,
    },
  ),
  maul: hands(
    'great',
    [swipe(2.2, 1.2, 1.25, 'phys', { n: 'sweep', wind: 0.75, rec: 0.7, step: 0.6, cd: 1.6 }), charged(2.1, 2.6, 'phys', { n: 'smash', wind: 1.3 })],
    { slow: 0.84 },
  ),
};
const SHIELD = {
  sword: swipe(2.2, 0.5, 1.3, 'phys', { n: ['jab', 'slash'], wind: 0.6, rec: 0.8 }),
  spear: swipe(2.7, 0.26, 1.2, 'phys', { n: 'jab', wind: 0.6, rec: 0.75 }),
  axe: swipe(2, 0.8, 1.4, 'phys', { n: ['chop', 'back'], wind: 0.65, rec: 0.8 }),
  mace: swipe(2, 0.75, 1.4, 'phys', { n: ['chop', 'slash'], wind: 0.68, rec: 0.8 }),
};
/** How likely a piece of armour is, by level and rank. */
const luck = (f) => clamp(0.06 + ((f.lvl - 1) / 8) * 0.16 + f.elite * 0.3);
const some = (f, k, ...l) => l.filter(() => R() < luck(f) * k);
/** What each kind brings to a fight. Gives { hands, kit }. */
const ARMS = {
  husk(f) {
    const w = R.pick(
        f.lvl < 3 && !f.elite ? ['claws', 'claws', 'claws', 'club', 'rusty'] : ['claws', 'claws', 'club', 'rusty', 'axe', 'axe', 'spear', 'maul'],
      ),
      kit = some(f, 1, 'mail', 'pad', 'padL', 'bracer', 'bracerL', 'belt', 'furs'),
      shield = HUSK[w].hold === 'one' && R() < 0.16 + luck(f) * 0.4;
    if (R() < luck(f)) kit.push('greaveL', 'greaveR');
    if (R() < 0.12 + luck(f)) kit.push(f.elite === 2 ? 'horns' : R.pick(['cap', 'cap', 'hood', 'horns']));
    if (w !== 'claws') kit.push(w);
    if (shield) kit.push('round');
    return { hands: shield ? { ...HUSK[w], hold: 'shield', parry: 0.5 } : HUSK[w], kit };
  },
  archer: (f) => ({
    hands: { hold: 'bow' },
    kit: [R.pick(['longbow', 'bonebow']), 'strA', 'strB', 'arrow', 'quiver', ...some(f, 1.4, 'cloak', 'pad', 'bracerL', 'belt', 'hood')],
  }),
  shield(f) {
    const [w, s] = R.pick([
      ['sword', 'tower'],
      ['axe', 'round'],
      ['spear', 'kite'],
      ['mace', 'kite'],
      ['sword', 'round'],
    ]);
    return {
      hands: { hold: 'shield', attacks: [SHIELD[w], f.def.attacks[1]] },
      kit: [w, s, ...some(f, 1.4, 'plume', 'belt'), ...(R() < 0.5 ? ['greaveL', 'greaveR'] : [])],
    };
  },
  brute(f) {
    const w = R.pick(['fists', 'log', 'maul', 'greataxe']),
      kit = some(f, 1.3, 'shoulder', 'chains', 'plates');
    if (R() < 0.6) kit.push('cuffL', 'cuffR');
    if (w === 'fists') return { hands: { hold: 'fists', parry: 0.12 }, kit };
    kit.push(w);
    const [slam, rush] = f.def.attacks;
    return {
      hands: hands('great', [{ ...slam, n: 'smash' }, rush, swipe(2.9, 1.25, 0.9, 'phys', { n: 'sweep', wind: 0.8, rec: 0.75, step: 0.7, cd: 3 })], {
        parry: 0.12,
      }),
      kit,
    };
  },
  imp: (f) =>
    R() < 0.4
      ? { hands: { hold: 'one' }, kit: ['fork', 'ember', ...some(f, 0.8, 'pad', 'belt')] }
      : { hands: { hold: 'claws' }, kit: ['ember', ...some(f, 0.8, 'pad', 'belt')] },
  acolyte: () => ({ hands: { hold: 'staff' }, kit: [R.pick(['staff', 'staff', 'censer'])] }),
  wraith(f) {
    if (R() < 0.55) return { hands: { hold: 'claws' }, kit: [] };
    return {
      hands: { hold: 'scythe', attacks: [swipe(2.4, 1.15, 1.1, 'shadow', { n: 'sweep', wind: 0.55, c: '#90a0ff' }), f.def.attacks[1]] },
      kit: ['scythe', ...some(f, 0.6, 'crown')],
    };
  },
  sentinel(f) {
    const w = R() < 0.6,
      s = R() < 0.4;
    return {
      hands: {
        hold: s ? 'shield' : w ? 'one' : 'fists',
        parry: s ? 0.45 : 0.1,
        attacks: [w ? { ...f.def.attacks[0], n: ['slash', 'chop'] } : f.def.attacks[0], f.def.attacks[1]],
      },
      kit: [...(w ? ['glaive'] : []), ...(s ? ['ice'] : [])],
    };
  },
  bloater: () => (R() < 0.5 ? { hands: { hold: 'one' }, kit: ['cleaver', 'hook'] } : { hands: {}, kit: R() < 0.5 ? ['hook'] : [] }),
};

export const FOES = {
  husk: {
    rig: 'husk',
    life: 1,
    dmg: 1,
    speed: 3.1,
    r: 0.5,
    mass: 1,
    attacks: HUSK.claws.attacks,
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
    blood: 'phys',
    gib: '#c8c0a0',
    attacks: [
      swipe(1.5, 0.6, 0.6, 'phys', { n: 'kick', near: true, wind: 0.5, rec: 0.5, cd: 2.6, push: 7 }),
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
      SHIELD.sword,
      {
        n: 'bash',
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
    float: true,
    gib: '#28443c',
    attacks: [
      swipe(1.8, 0.9, 0.9, 'shadow', { n: 'slash', near: true, wind: 0.6, cd: 3, c: '#40ffa0', push: 5 }),
      {
        n: 'invoke',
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
                v: 8.5,
                home: 1.5,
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
        step: 0.4,
        lunge: 2,
        wind: 0.85,
        rec: 0.8,
        cd: 2.2,
        start(f) {
          const c = fwd(f, 1.8);
          warnDisc(c.x, c.z, 2.4, this.wind, f.dmg, 'phys', f, { shake: 0.4 });
        },
      },
      {
        n: 'rush',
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
      swipe(2.0, 0.9, 1, 'shadow', { n: ['clawR', 'clawL', 'rend'], wind: 0.45, c: '#90a0ff' }),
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
            const q = ahead(t, 0.5, 0.8);
            f.next = G.world.near(q.x - Math.sin(b) * 1.5, q.z - Math.cos(b) * 1.5, 4);
            appear(f.next.x, f.next.z, { hue: 'cold', time: 0.4, r: 0.45, off: () => f.gone });
          });
          after(0.95, () => {
            if (f.gone) return;
            f.x = f.next.x;
            f.z = f.next.z;
            f.away = f.immune = false;
            f.rot = angTo(f, t);
            f.begin(f.attacks[0]);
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
    gib: '#702818',
    attacks: [
      swipe(1.4, 0.8, 0.8, 'fire', { near: true, wind: 0.4, cd: 1.5, c: '#ff8030' }),
      {
        n: 'throw',
        range: 11,
        wind: 0.5,
        rec: 0.4,
        cd: 2.5,
        start(f) {
          const t = f.target,
            { x, z } = ahead(t, 1.15, R.range(0.3, 1));
          warnDisc(x, z, 1.5, 1.15, f.dmg, 'fire', null, { c: '#ff7020', shake: 0.08, then: () => burning(x, z, 1.3, 2.6, f.dmg * 0.4, f) });
          after(0.5, () => {
            if (!f.gone) arcShot(f, x, z, 0.65, 'ember', 1.7);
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
      swipe(2.6, 0.9, 1, 'cold', { n: ['clawR', 'clawL'], wind: 0.7, c: '#a0e0ff' }),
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
        f.steer(angTo(f, t), 4, dt);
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
          const t = ahead(f.target, 0.95, R.range(0.3, 1));
          f.rot = angTo(f, t);
          const d = Math.min(dist(f, t), 7),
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
Object.assign(FOES, horde({ swipe, charged, burning, spawn, SHIELD }));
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
      woke: false,
      kx: 0,
      kz: 0,
      cds: new Map(),
      wait: R() * 0.8,
      target: null,
      traits: [],
      pack: null,
      elite: 0,
      room: R() ** 2 * 1.1,
    });
    this.scale = (d.scale || 1) * (o.scale || 1) * R.range(0.94, 1.07);
    this.r = d.r * (o.scale || 1);
    this.mass = d.mass;
    this.speed = d.speed * R.range(0.92, 1.08);
    this.max = this.hp = foeLife(lvl) * tougher() * d.life * (o.frac || 1) * R.range(0.92, 1.08);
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
    this.arm();
    d.init?.(this);
  }
  /** Weapons and armour. More of both with rank and level, and armour helps a little. */
  arm() {
    const a = (this.def.arms || ARMS[this.def.rig])?.(this);
    this.attacks = a?.hands.attacks || this.def.attacks;
    if (!a) return;
    this.kit = a.kit;
    this.hold = a.hands.hold;
    this.parry = a.hands.parry || 0;
    const n = a.kit.filter((k) => /mail|plate|pad|greaveL|cap|horns|shoulder|bracer/.test(k)).length;
    this.max = this.hp *= (1 + n * 0.04) / (this.worn || 1);
    this.speed *= (a.hands.slow || 1) / (this.heft || 1);
    this.worn = 1 + n * 0.04;
    this.heft = a.hands.slow || 1;
  }
  /** 1: a stronger pack member, 2: its leader with special traits. */
  promote(tier) {
    this.elite = tier;
    this.arm();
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
    const n = Array.isArray(a.n) ? a.n[(this.blow = (this.blow || 0) + 1) % a.n.length] : a.n;
    // No two blows in the same rhythm: some come early, some are held back.
    const b = a.step ? { ...a, wind: a.wind * (R() < 0.3 ? R.range(1.2, 1.45) : R.range(0.84, 1.08)) } : a;
    this.at = {
      a: b,
      from: a,
      n,
      t: 0,
      len: b.wind + b.rec,
      went: 0,
      v: 0,
      // Some aim where you are going, some only where you are. The young ones do not think so far.
      lead: R.range(0, 0.95) * (this.lvl < 4 ? 0.6 : 1),
    };
    this.play = null;
    this.parryT = 0;
    this.cds.set(a, a.cd * R.range(0.85, 1.3));
    if (this.def.veil) this.fade = 0;
    b.start(this);
  }
  /** Goes after its target while the weapon is up, and leaps the last bit. */
  press(dt, s, to) {
    const left = s.a.wind - s.t,
      u = s.t / s.a.wind,
      d = dist(this, to) - this.r - (this.target?.r || 0.4) - s.a.range * 0.8,
      slow = (this.chill > 0 ? 0.6 : 1) * (this.hex > 0 ? 0.75 : 1),
      step = u > 0.62 ? (s.a.step * this.scale) / (s.a.wind * 0.38) : 0,
      most = u < 0.35 ? this.speed : s.went < (s.a.near ? 1 : s.a.lunge) ? 8.5 : 0;
    let v = u < 1 && d > 0 ? clamp(d / Math.max(left, 0.08), 0, most) * slow : 0;
    if (u < 1 && dist(this, this.target) - this.r - this.target.r > 0.2) v = Math.max(v, step);
    s.v = u < 1 ? damp(s.v, v, 18, dt) : 0;
    s.went += s.v * dt;
    this.lunge = clamp(s.v / 5);
    this.x += Math.sin(this.rot) * s.v * dt;
    this.z += Math.cos(this.rot) * s.v * dt;
  }
  /** Walks. Bodies have weight: they take a moment to get going, and to stop. */
  drive(dir, k, dt) {
    const v = this.speed * k * (this.chill > 0 ? 0.6 : 1) * (this.hex > 0 ? 0.75 : 1) * (this.fury > 0 ? 1.35 : 1);
    this.glide(Math.sin(dir) * v, Math.cos(dir) * v, 8, dt);
    this.moved = true;
  }
  glide(vx, vz, k, dt) {
    this.ux = damp(this.ux || 0, vx, k, dt);
    this.uz = damp(this.uz || 0, vz, k, dt);
    this.x += this.ux * dt;
    this.z += this.uz * dt;
  }
  /** Turns towards dir: the turn gathers speed and runs out, instead of starting and ending at once. */
  steer(dir, max, dt) {
    const d = angDiff(this.rot, dir),
      want = clamp(d * 8, -max, max),
      acc = max * 9 * dt;
    this.spin = (this.spin || 0) + clamp(want - (this.spin || 0), -acc, acc);
    const by = this.spin * dt;
    if (by * d > 0 && Math.abs(by) > Math.abs(d)) {
      this.rot = dir;
      this.spin *= 0.4;
    } else this.rot += by;
    this.steered = true;
  }
  pick() {
    let b = null,
      bd = 1e9;
    for (const t of allies()) {
      if (t.gone) continue;
      const d = dist(this, t) * (t.decoy ? 0.3 : t.hero ? 0.85 : 1) * (t === this.target ? 0.8 : 1);
      if (d < bd) {
        bd = d;
        b = t;
      }
    }
    return b;
  }

  /** Returns false once the body can be forgotten. */
  update(dt) {
    this.steered = false;
    const on = this.live(dt);
    if (!this.steered) this.spin = 0;
    if (this.gone || this.coming || this.frozen > 0) {
      this.mx = this.x;
      this.mz = this.z;
      this.mr = this.rot;
      if (this.gone) {
        this.run = damp(this.run, 0, 5, dt);
        this.amp = damp(this.amp || 0, 0, 5, dt);
        this.alert = damp(this.alert || 0, 0, 3, dt);
        this.gd = this.bk = 0;
        this.clock += dt * 0.2 * (1 - this.dead);
      }
    } else motion(this, dt, this.def.rig);
    return on;
  }
  live(dt) {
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
      if (u >= 1) {
        this.coming = null;
        this.fade = this.y = 0;
      }
      return true;
    }
    const p = G.player,
      d = this;
    for (const k of ['burn', 'rot_', 'chill', 'shock', 'open', 'guard', 'thaw', 'hex', 'fury']) if (d[k] > 0) d[k] -= dt;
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
      this.guarding = false;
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
      this.act = null;
      if (far < (this.def.wakes || 13) && !p.dead && G.world.sees(this, p)) {
        this.woke = true;
        this.eye = angTo(this, p);
        if (R() < 0.35 && !this.boss) this.boast();
        if (R() < 0.6) G.audio.voice(this.def.name, 'wake', this.x, this.z, this.scale / (this.def.scale || 1));
      } else {
        if (far < 24 && !this.boss) this.loiter(dt);
        return true;
      }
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
    if (!this.moved && (this.ux || this.uz)) this.glide(0, 0, 11, dt);
    if (!this.hop) G.world.collide(this);
    return true;
  }
  think(dt) {
    const q = this.quickness || 1;
    for (const [a, t] of this.cds) this.cds.set(a, t - dt * q);
    this.target = this.pick();
    const t = this.target;
    // From here on `G.player` is the one it is after.
    G.player = t?.hero ? t : nearestHero(this) || G.player;
    if (!t || allDown()) {
      this.at = null;
      this.act = null;
      this.eye = null;
      this.guarding = false;
      return;
    }
    const d = dist(this, t) - this.r - t.r,
      dir = angTo(this, t);
    this.eye = dir;
    this.guarding = false;
    if (this.dash) {
      this.charge(dt);
      return;
    }
    if (this.at) {
      const s = this.at,
        lock = s.a.wind * (s.a.big ? 0.66 : 0.72),
        to = ahead(t, Math.max(0, s.a.wind - s.t) + (s.a.step ? 0 : d / (s.a.fly || 17)), s.lead);
      s.t += dt;
      // Turns with its target at first, then commits. A glint marks that moment.
      if (s.t < lock) this.steer(angTo(this, to), (this.def.slowTurn || 4.6) * 1.3, dt);
      else if (!s.lit) {
        s.lit = true;
        G.fx.p.emit({ p: [this.x, this.top * 0.92, this.z], life: 0.2, s0: 0.5 * this.scale, s1: 0.1, c0: col('#fff0d0', 0.9), k: 6, spin: 4 });
      }
      if (s.a.big && s.t < s.a.wind) {
        this.gather = s.t / s.a.wind;
        if (R() < dt * 26) G.fx.motes(this.x, 1.1 * this.scale, this.z, 1.5, 1, s.a.big === 'phys' ? 'fire' : s.a.big);
      } else this.gather = 0;
      if (s.a.step) this.press(dt, s, to);
      this.act = { n: s.n, t: s.t < s.a.wind ? (0.5 * s.t) / s.a.wind : 0.5 + (0.5 * (s.t - s.a.wind)) / s.a.rec };
      if (s.t >= s.len) {
        this.at = null;
        this.act = null;
        if (s.a.chain && (s.again || 0) < (this.lvl < 10 ? 1 : 2) && d < s.a.range + 2.6 && R() < s.a.chain) {
          this.begin(s.from);
          this.at.again = (s.again || 0) + 1;
          return;
        }
        this.rest(q);
      }
      return;
    }
    this.gather = this.lunge = 0;
    if (this.def.think) {
      this.def.think(this, dt, t, d);
      return;
    }
    if (this.play) {
      this.steer(dir, 4, dt);
      this.playOn(dt);
      return;
    }
    const def = this.def,
      me = !!t.hero,
      // Walk: straight when the way is clear, otherwise follow the paths.
      see = (this.look = (this.look || 0) - dt) <= 0 ? ((this.look = 0.3), (this.clear = G.world.sees(this, t, this.r * 0.8))) : this.clear;
    this.wait -= dt * q;
    if (this.turnT > 0 && (this.turnT -= dt) <= 0) this.rest(q);
    if (me && see && d < 9) this.evade(dt, d);
    if (this.dash) return;
    const faced = Math.abs(angDiff(this.rot, dir)) < 0.75;
    if (me && see) this.brace(dt, d, faced);
    const mine = def.free || !me || def.keep || this.turnT > 0;
    if (!mine && this.wait <= 0 && see && d < 8.5 && (Turns.ask(this) || (d < 1.8 && Turns.ask(this, 'close')))) this.turnT = 4;
    if ((mine || this.turnT > 0) && (this.wait <= 0 || this.turnT > 0) && d < 14 && see && faced) {
      const l = this.attacks.filter((a) => d < a.range + (a.step && !a.near ? 1.4 : 0) && d >= (a.min || 0) && !(this.cds.get(a) > 0));
      if (l.length && (!me || !def.keep || Turns.ask(this, 'far'))) {
        const near = l.find((a) => a.near);
        if (near) return this.begin(near);
        const big = l.find((a) => a.big),
          rest = l.filter((a) => a !== big);
        if (big && (R() < 0.45 || !rest.length) && Turns.big()) return this.begin(big);
        if (rest.length) return this.begin(rest.length > 1 && R() < 0.6 ? rest[rest.length - 1] : rest[0]);
      }
      if (def.keep) this.wait = 0.2;
    }
    let go = see ? (this.turnT > 0 ? angTo(this, ahead(t, 0.5)) : dir) : G.world.way2player(this),
      k = 1;
    if (go == null) {
      this.steer(dir, 5, dt);
      return;
    }
    this.side ||= R() < 0.5 ? 1 : -1;
    if (see && (this.backT = (this.backT || 0) - dt) > 0 && d < 9) {
      // Just struck: it stands there and gets its breath back. Runners wheel around.
      go = dir + this.side * 1.1;
      k = def.runs && d > 1.2 ? 0.75 : 0;
    } else if (me && see && !def.free && !(this.turnT > 0)) [go, k] = this.stalk(dt, d, dir);
    else if (d < 0.35) k = 0;
    // Whose turn it is comes at a run.
    else if (this.turnT > 0 && d > 1.5) k = def.runs ? 1.1 : 1.4;
    if (def.veil) this.fade = damp(this.fade || 0, this.turnT > 0 || !me || d > 11 ? 0 : def.veil, 5, dt);
    const still = k < 0.05;
    let sx = still ? 0 : Math.sin(go),
      sz = still ? 0 : Math.cos(go);
    for (const o of G.near)
      if (o !== this && !o.gone && !o.away) {
        const dx = this.x - o.x,
          dz = this.z - o.z,
          e = Math.hypot(dx, dz),
          // Some press together, some want room. Who stands only makes way when pushed.
          m = (this.r + o.r) * (still ? 0.85 : 1) + (still || this.turnT > 0 ? 0 : this.room);
        if (e < m && e > 0.01) {
          sx += (dx / e) * (1 - e / m) * 1.6;
          sz += (dz / e) * (1 - e / m) * 1.6;
          if (still) k = 0.4;
        }
      }
    const way = Math.atan2(sx, sz),
      off = Math.abs(angDiff(dir, way));
    // It looks where it goes when that is far, and keeps its eyes and its guard on you when near.
    const face = still || (off < 0.5 && see) ? dir : !see || d > 8 || (def.runs && this.mood !== 'stare') ? way : dir;
    if (this.parryT > 0) k *= 0.25;
    if (k > 0.02) {
      // Nobody walks backwards or sideways as fast as ahead.
      const a = def.float ? 0 : Math.abs(angDiff(this.rot, way));
      // Four legs go where the head points, so their turns are curves.
      if (def.runs && face === way) this.drive(this.rot, k * clamp(Math.cos(a) + 0.1, 0.05, 1), dt);
      else this.drive(way, k * (a > 2 ? 0.55 : a > 1 ? 0.75 : 1), dt);
    }
    this.steer(face, def.slowTurn || (def.runs ? 6.5 : 5.5), dt);
  }
  /** Before it has seen anybody: it stands, looks about, and wanders a few steps. */
  loiter(dt) {
    this.home ||= { x: this.x, z: this.z };
    if ((this.idleT = (this.idleT ?? R() * 4) - dt) < 0) {
      this.idleT = R.range(2, 5.5);
      this.stroll = R() < 0.45 && !this.def.think;
      this.idleTo = dist(this, this.home) > 1.6 ? angTo(this, this.home) : this.rot + R.range(-1.9, 1.9);
    }
    this.eye = this.rot + Math.sin(this.clock * 0.8 + this.seed) * 0.8;
    if (this.stroll && this.idleT > 1.2) {
      const x = this.x + Math.sin(this.rot) * 0.9,
        z = this.z + Math.cos(this.rot) * 0.9;
      this.eye = this.idleTo;
      if (G.world.free(x, z)) {
        this.drive(this.rot, 0.3, dt);
        G.world.collide(this);
      }
    }
    if (this.idleTo != null) this.steer(this.idleTo, 1.8, dt);
  }
  /** Shows off: a roar, a weapon in the air. */
  boast() {
    if (this.def.think || !['claws', 'one', 'dual', 'great', 'fists', 'shield', 'spear'].includes(this.hold)) return;
    this.anim('roar', 0.95);
    G.audio.voice(this.def.name, 'wake', this.x, this.z, this.scale / (this.def.scale || 1));
  }
  /** Sees a blow coming and brings something in its way. */
  brace(dt, d, faced) {
    const p = G.player,
      n = p.now;
    this.parryT = (this.parryT || 0) - dt;
    if (this.parry && n && n !== this.sawP) {
      this.sawP = n;
      if (d < 4 && faced && Math.abs(angDiff(p.rot, angTo(p, this))) < 0.6 && R() < this.parry) this.parryT = R.range(0.5, 0.8);
    }
    this.guarding = faced && (this.parryT > 0 || (!!this.def.block && d < 6.5));
  }
  /** Gives the turn away and breathes for a moment. */
  rest(q = 1) {
    Turns.list.delete(this);
    this.turnT = 0;
    this.backT = R.range(0.3, 1);
    this.wait = (this.def.keep ? R.range(0.4, 1.2) : R.range(0.5, 1.7)) / q;
  }
  /** How near it wants to be while it waits. Everybody has an idea of their own:
   * most come close, some hang back, and it changes over time. */
  spot() {
    const { keep, ring } = this.def;
    if (keep) return R.range(Math.max(1.5, keep[0] - 3.5), keep[1]);
    const far = ring ? ring[1] : 5;
    return 0.5 + (far - 0.5) * R() ** 1.5;
  }
  /** Waiting for a turn: comes up to its own spot and holds it. It never backs away. */
  stalk(dt, d, dir) {
    const def = this.def,
      pace = def.pace || 0.45;
    // Nobody stands inside of you.
    if (d < 0.15) this.glide(-Math.sin(dir) * 1.2, -Math.cos(dir) * 1.2, 6, dt);
    if (this.gap == null || (this.gapT -= dt) <= 0) {
      this.gap = this.spot();
      this.gapT = R.range(3.5, 11);
    }
    if ((this.moodT = (this.moodT || 0) - dt) <= 0) {
      const r = R();
      this.mood = def.restless ? 'circle' : r < 0.45 ? 'stare' : r < 0.7 ? 'creep' : 'circle';
      this.moodT = R.range(0.7, 2.6);
      if (R() < 0.35) this.side *= -1;
      if (this.mood === 'stare' && R() < 0.25) this.boast();
      if (this.mood === 'creep') this.gap *= 0.6;
    }
    if (d > this.gap + (this.closing ? 0 : 0.8)) {
      this.closing = true;
      // Hurries from afar, and slows to a walk for the last steps.
      return [dir + this.side * (def.weave || 0.25) * clamp((d - this.gap) / 5), clamp(0.4 + (d - this.gap) * 0.25, 0.4, 1)];
    }
    this.closing = false;
    if (def.guards) {
      // Shields stand between the player and whoever shoots from behind them.
      const t = this.target,
        w = G.near.find((o) => o.def.keep && !o.gone && dist(o, this) < 9);
      if (w) {
        const h = angTo(t, w),
          p = { x: t.x + Math.sin(h) * (d + t.r + this.r), z: t.z + Math.cos(h) * (d + t.r + this.r) },
          go = angTo(this, p);
        if (dist(this, p) > 1 && Math.abs(angDiff(go, dir)) < 1.7) return [go, 0.7];
      }
    }
    if (this.mood === 'circle' && (d > 0.8 || def.restless)) return [dir + this.side * (def.runs ? 1.2 : 1.45), pace];
    return [dir, 0];
  }
  /** Quick ones jump aside, out of the line of fire. */
  evade(dt, d) {
    const p = G.player,
      n = p.now;
    if ((this.evadeT = (this.evadeT || 0) - dt) > 0 || this.chill > 0) return;
    let hop = null;
    if (this.def.evade && n && n !== this.sawN) {
      this.sawN = n;
      if (Math.abs(angDiff(p.rot, angTo(p, this))) < 0.35 && R() < this.def.evade) hop = angTo(p, this) + this.side * 1.7;
    }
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
    this.moved = true;
    this.ux = this.uz = 0;
    if (c.arc) this.y = Math.sin(clamp(c.t / (c.t0 ??= c.t + dt)) * Math.PI) * c.arc;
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
      if (c.soft || c.arc) this.y = 0;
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
      hold: bow ? 'bow' : 'one',
      kit: bow ? ['bonebow', 'strA', 'strB', 'arrow'] : ['runed'],
      woke: true,
      speed: 6.4,
      rot: p.rot,
      clock: R() * 9,
      seed: R() * 9,
      by: p,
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
    this.live(dt);
    if (!this.gone) motion(this, dt, this.wolf ? 'wolf' : 'skeleton');
  }
  live(dt) {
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
      this.act = { n: this.bow ? 'bow' : this.wolf ? 'bite' : this.blow % 2 ? 'slash' : 'back', t: this.at };
      if (t) this.rot = turnTo(this.rot, angTo(this, t), 11 * dt);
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
          this.blow = (this.blow || 0) + 1;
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
      this.x += Math.sin(go) * this.speed * dt;
      this.z += Math.cos(go) * this.speed * dt;
      this.rot = turnTo(this.rot, go, 9 * dt);
    }
    this.eye = t ? angTo(this, t) : null;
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
      speed: great ? 8.5 : 9.5,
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
