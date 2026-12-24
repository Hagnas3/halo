import { TAU, angDiff, clamp } from './util.js';

const PI = Math.PI,
  { sin, cos } = Math;
/** The camera looks from here, so what has a front shows it this way. */
const FRONT = PI / 4;

/** Smooth noise between 0 and 1 that decides where plants stand close together. */
export function patches(seed) {
  const h = (x, z) => {
    const s = sin(x * 127.1 + z * 311.7 + (seed % 9973) * 0.37) * 43758.5453;
    return s - Math.floor(s);
  };
  return (x, z) => {
    const i = Math.floor(x),
      j = Math.floor(z),
      u = (x - i) ** 2 * (3 - 2 * (x - i)),
      v = (z - j) ** 2 * (3 - 2 * (z - j));
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  };
}

/** Roads, paving and water, drawn into a fine map that the ground reads: red, green, blue. */
export const FINE = 4;
export class Paint {
  constructor(N) {
    this.m = N * FINE;
    this.k = FINE / 2; // points for each metre
    this.data = new Uint8Array(this.m * this.m * 4);
  }
  dot(ch, x, z, rad, v = 1) {
    const { m, k, data } = this,
      X = x * k,
      Z = z * k,
      R = rad * k;
    for (let j = Math.max(0, Math.floor(Z - R)); j <= Math.min(m - 1, Z + R); j++)
      for (let i = Math.max(0, Math.floor(X - R)); i <= Math.min(m - 1, X + R); i++) {
        const d = Math.hypot(i + 0.5 - X, j + 0.5 - Z) / R,
          a = (j * m + i) * 4 + ch;
        if (d < 1) data[a] = Math.max(data[a], (1 - d) * 255 * v);
      }
  }
  line(ch, pts, rad, v) {
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1],
        [bx, bz] = pts[i],
        n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4));
      for (let k = 0; k < n; k++) this.dot(ch, ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, rad, v);
    }
  }
  at(ch, x, z) {
    const i = Math.floor(x * this.k),
      j = Math.floor(z * this.k);
    return i < 0 || j < 0 || i >= this.m || j >= this.m ? 0 : this.data[(j * this.m + i) * 4 + ch] / 255;
  }
}

/** Takes the shiver out of a dug path. */
const smooth = (pts) => {
  let p = pts;
  for (let n = 0; n < 6; n++)
    p = p.map((q, i) => (i && i < p.length - 1 ? [(p[i - 1][0] + q[0] * 2 + p[i + 1][0]) / 4, (p[i - 1][1] + q[1] * 2 + p[i + 1][1]) / 4] : q));
  return p;
};

// What stands together ---------------------------------------------------------------------
// s.put(name, x, z, { rot, s, y, solid }): solid is a radius, or [half length, radius] along the thing's own x.

const WALL = [1.7, 0.45],
  WAGON = [1.1, 0.95];
const ring = (s, k, n, rad, o = {}) => {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (o.from || 0);
    if (o.skip?.(i)) continue;
    s.put(k, sin(a) * rad, cos(a) * rad, { rot: a + (o.turn || 0), ...o });
  }
};
const litter = (s, l, n, a, b) => {
  for (let i = 0; i < n; i++) {
    const t = s.r() * TAU,
      d = s.r.range(a, b);
    s.put(s.r.pick(l), sin(t) * d, cos(t) * d, { rot: s.r() * TAU, s: s.r.range(0.7, 1.1) });
  }
};
const lamp = (s, x, z, o = {}) => {
  s.put('lamppost', x, z, { solid: 0.18, ...o });
  s.lamp(x + 0.62 * cos(o.rot || 0), 1.9, z - 0.62 * sin(o.rot || 0));
};
const goods = (s, x, z) => s.put(s.r.pick(['crates', 'barrels']), x, z, { rot: s.r() * TAU, solid: 0.75 });

/** Places to walk into: how much room each needs in metres, and what is there. */
export const SITES = {
  // Traders who didn't make it to Lastlight.
  caravan: {
    rad: 6,
    place: 'caravan',
    main: [-0.4, -2.1, 1.7],
    build(s) {
      const b = s.w.biome;
      if (b === 'pale') {
        s.put('sled', -0.4, -1.8, { rot: 0.25, solid: [1.2, 0.75] });
        s.put('sled', 3, 1.6, { rot: 1.2, solid: [1.2, 0.75] });
        s.put('tornTent', -3.4, 1.2, { rot: 0.5, solid: 0.9 });
        s.lamp(-1.9, 1.6, -1.2);
      } else if (b === 'cinder') {
        s.put('cagewagon', -0.6, -2.2, { rot: 0.2, solid: WAGON });
        s.put('cagewagon', 3.2, 0.9, { rot: 1.35, solid: WAGON });
        s.put('wreck', -3.6, 1.6, { rot: 0.9, solid: [1.2, 0.6] });
        s.lamp(0.9, 1.9, -1.4);
      } else {
        const v = b === 'void' ? 0.35 : 0;
        s.put('vardo', -0.4, -2.4, { rot: 0.15, solid: WAGON, y: v });
        s.put(b === 'crypt' ? 'cart' : 'wagon', 3.5, 0.6, { rot: 1.25, solid: b === 'crypt' ? 0.9 : WAGON, y: v });
        s.put('wreck', -3.8, 1.4, { rot: 0.8, solid: [1.2, 0.6] });
        s.lamp(-0.4, 1.7, -1.1);
      }
      goods(s, 1.6, -3.4);
      s.put('sacks', -1.6, 0.6, { rot: 1 });
      s.put('oxbones', 1.2, 3.4, { rot: 0.7 });
      if (b !== 'crypt') lamp(s, -1.9, 3.6, { rot: 0.4 });
      s.spot(-0.1, -0.6);
    },
  },
  // Someone slept here not long ago.
  camp: {
    rad: 5,
    place: 'camp',
    build(s) {
      s.put('campfire', 0, 0);
      s.put('tornTent', -0.4, -3, { rot: 0.1, solid: 0.9 });
      s.put('tornTent', -3.1, 0.2, { rot: PI / 2, solid: 0.9 });
      s.put('bedroll', 1.9, -1.3, { rot: 2.2 });
      s.put('bedroll', 1.6, 1.4, { rot: 0.7 });
      s.put('log', 0.1, 2.3, { rot: 0.1, s: 0.75, solid: [0.9, 0.3] });
      goods(s, 3.2, -2.4);
      s.put('cart', 3.6, 0.8, { rot: 1.8, solid: 0.9 });
      s.spot(0, 0);
    },
  },
  barrow: {
    rad: 6,
    place: 'mound',
    main: [0, -1.6, 2.5],
    build(s) {
      s.put('mound', 0, -1.6, { solid: 2.5 });
      for (const m of [-1, 1]) {
        s.put('menhir', m * 2.6, 2, { rot: 0, solid: 0.5, s: 0.85 });
        s.put('menhir', m * 3, 4, { rot: 0.4, solid: 0.45, s: 0.65 });
      }
      litter(s, ['skulls', 'bones', 'candle'], 5, 3, 4.6);
      s.pave(0, 1.6, 2.2);
      s.spot(0, 2.4);
    },
  },
  blood: {
    rad: 5,
    place: 'altar',
    main: [0, -0.8, 0.9],
    build(s) {
      s.pave(0, 0, 3.4);
      s.put('altar', 0, -0.8, { solid: [0.8, 0.8] });
      s.put(s.w.biome === 'crypt' ? 'candelabra' : 'column', -3, -2, { solid: 0.5 });
      s.put(s.w.biome === 'crypt' ? 'candelabra' : 'column', 3, -2, { solid: 0.5 });
      s.put('ruinwall', 0, -3.8, { rot: 0.05, solid: WALL });
      s.put('skulls', 1.9, 0.6);
      litter(s, ['bones', 'candle', 'rubble'], 5, 2.2, 4.2);
      s.lamp(0, 1.4, 0, '#c83028');
      s.spot(0, 1);
    },
  },
  // Stones that were raised in a ring.
  circle: {
    rad: 6,
    build(s) {
      s.pave(0, 0, 2.6);
      ring(s, 'menhir', 9, 4.7, { solid: 0.5, skip: (i) => i % 9 === 4 });
      s.put('runestone', 0, 0, { solid: 0.55 });
      s.put('fallencolumn', 3, 2.6, { rot: 0.8, s: 0.8, solid: [1.2, 0.4] });
      s.lamp(0, 1.3, 0.5);
    },
  },
  // What is left of a hall: walls with gaps, columns inside.
  hall: {
    rad: 7,
    build(s) {
      s.pave(0, 0, 5.6);
      s.put('ruinwindow', -2.1, -4.6, { solid: WALL });
      s.put('ruinwall', 2.1, -4.6, { solid: WALL });
      s.put('ruinwindow', -4.6, -2, { rot: PI / 2, solid: WALL });
      s.put('ruinwall', -4.6, 2.4, { rot: PI / 2, solid: WALL });
      s.put('ruinwall', 4.7, -2.2, { rot: PI / 2, s: 0.8, solid: [1.3, 0.4] });
      for (const [x, z] of [
        [-2, -1.8],
        [2, -1.8],
        [-2, 1.8],
      ])
        s.put('column', x, z, { solid: 0.5 });
      s.put('fallencolumn', 2.6, 2.2, { rot: 0.5, solid: [1.7, 0.45] });
      s.put(s.r.pick(['statue', 'brokenstatue']), 0, -3.4, { solid: 0.8 });
      litter(s, ['rubble'], 6, 1, 5);
      s.lamp(0, 2.4, -2.4);
    },
  },
  hamlet: {
    rad: 7,
    build(s) {
      s.put('hut', -2, -3, { rot: 0.1, solid: null });
      s.solid(-2, -4.8, 0.45);
      s.solid(-3.4, -4.7, 0.45);
      s.solid(-0.7, -4.4, 0.6);
      s.put('fence', 3, -3.6, { rot: 0.1, solid: [1, 0.2] });
      s.put('fence', 5, -2, { rot: PI / 2, solid: [1, 0.2] });
      s.put('cart', 3.2, -1.6, { rot: 2.4, solid: 0.9 });
      s.put('well', 2.4, 2.4, { rot: 0.3, solid: 1.25 });
      s.put('woodpile', -4.8, 1.4, { rot: PI / 2 + 0.1, solid: [0.8, 0.5] });
      s.put('garden', -1.4, 3.8, { rot: 0.1 });
      goods(s, 0.9, -3.2);
      lamp(s, 0.6, 1.4);
      s.scare = true;
    },
  },
  graves: {
    rad: 6,
    build(s) {
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 4; i++)
          if (s.r() < 0.82) s.put('grave', -3.2 + i * 2.1 + s.r.range(-0.2, 0.2), -3.2 + j * 2.6, { rot: s.r.range(-0.12, 0.12), solid: 0.32 });
      for (const m of [-1, 1]) {
        s.put('ironfence', m * 5, -2.4, { rot: PI / 2, solid: [0.9, 0.2] });
        s.put('ironfence', m * 5, 0.4, { rot: PI / 2 + 0.1 * m, solid: [0.9, 0.2] });
      }
      s.put('ironfence', -2, -5, { solid: [0.9, 0.2] });
      s.put('ironfence', 1.6, -5, { solid: [0.9, 0.2] });
      s.put('statue', 0.1, -4.6, { s: 0.9, solid: 0.7 });
      lamp(s, 3.6, 3.4, { rot: PI });
      litter(s, ['candle', 'bones'], 4, 1, 4.5);
    },
  },
  fort: {
    rad: 6,
    main: [-0.6, -2.4, 2.3],
    build(s) {
      s.put('tower', -0.6, -2.4, { solid: 2.3 });
      s.put('ruinwall', 3.6, -2.4, { rot: 0.1, solid: WALL });
      s.put('ruinwall', -4.4, 0.6, { rot: PI / 2 + 0.2, solid: WALL, s: 0.9 });
      s.put('rack', 2.2, 0.6, { rot: 0.3, solid: [0.9, 0.3] });
      s.put('campfire', 1.2, 3);
      goods(s, -2.4, 2.4);
    },
  },
  library: {
    rad: 6,
    build(s) {
      s.pave(0, 0, 4.4);
      for (const z of [-4.4, -1.6, 1.2])
        for (const x of [-2.7, -0.9, 2.3]) if (s.r() < 0.86) s.put('shelf', x, z, { rot: s.r() < 0.1 ? 0.2 : 0, solid: [0.7, 0.35] });
      s.put('candelabra', 0.8, -0.4, { solid: 0.2 });
      s.put('candelabra', 3.8, 2.6, { solid: 0.2 });
      s.lamp(0.8, 1.9, -0.2);
      litter(s, ['rubble', 'candle'], 5, 1, 4.5);
    },
  },
  tombs: {
    rad: 6,
    build(s) {
      for (const x of [-3.4, 0, 3.4])
        for (const z of [-3, 1.4])
          (s.put('tomb', x, z, { rot: s.r.range(-0.06, 0.06), solid: null }), s.solid(x, z - 0.6, 0.65), s.solid(x, z + 0.6, 0.65));
      s.put('statue', 0, -5.2, { solid: 0.8 });
      s.put('candelabra', -1.7, -3.6, { solid: 0.2 });
      s.put('candelabra', 1.7, -3.6, { solid: 0.2 });
      s.lamp(0, 2, -3.6);
      litter(s, ['skulls', 'gravemoss', 'candle'], 6, 2, 5);
    },
  },
  nave: {
    rad: 7,
    build(s) {
      s.road(0, -5, 0, 6, 1.5);
      s.put('organ', 0, -5, { solid: [1.7, 0.7] });
      for (const z of [-1.6, 0.4, 2.4])
        for (const x of [-2.6, 2.6])
          if (s.r() < 0.85) s.put('pew', x + s.r.range(-0.2, 0.2), z, { rot: PI + (s.r() < 0.25 ? s.r.range(-0.6, 0.6) : 0), solid: [0.9, 0.28] });
      s.put('candelabra', -1.9, -3.6, { solid: 0.2 });
      s.put('candelabra', 1.9, -3.6, { solid: 0.2 });
      s.lamp(0, 2, -3.6);
    },
  },
  bell: {
    rad: 5,
    build(s) {
      s.pave(0, 0, 3);
      s.put('bellfallen', 0, 0, { s: 1.3, solid: 1.35 });
      ring(s, 'column', 5, 3.9, { solid: 0.5, from: 0.6 });
      litter(s, ['rubble'], 6, 1.8, 4);
    },
  },
  forge: {
    rad: 6,
    main: [-1, -2.8, 1.75],
    build(s) {
      s.pave(0, 0, 4);
      s.put('furnace', -1, -2.8, { solid: 1.75 });
      s.put('chainpost', 3, -2.4, { rot: 0.4, solid: 0.5 });
      s.put('chainpost', -4.4, 0.4, { rot: -0.4, solid: 0.5 });
      s.put('rack', 2.8, 0.8, { rot: -0.5, solid: [0.9, 0.3] });
      goods(s, -3, 2.6);
      s.put('ashheap', 1.4, 3.4);
      s.lamp(-1, 1, -1, '#ff7030', 14);
    },
  },
  swords: {
    rad: 6,
    build(s) {
      // Where an army of giants fell.
      s.put('greatsword', 0, -1.4, { solid: 0.9 });
      s.put('greatsword', -3.6, 0.6, { rot: 0.7, s: 0.7, solid: 0.65 });
      s.put('greatsword', 3.4, 1, { rot: -0.6, s: 0.6, solid: 0.55 });
      litter(s, ['skulls', 'bones', 'ashgrass', 'rubble'], 9, 1.8, 5);
    },
  },
  frozen: {
    rad: 6,
    build(s) {
      // A shield wall that never broke.
      for (let i = 0; i < 6; i++)
        s.put('iceheld', -3.8 + i * 1.5, -1.6 + sin(i * 0.9) * 0.8, { rot: s.r.range(-0.3, 0.3), solid: 0.65, s: s.r.range(0.85, 1.05) });
      s.put('iceheld', 1.4, 2.4, { rot: PI, solid: 0.65 });
      s.put('flagpole', -1.2, -3.2, { solid: 0.2 });
      litter(s, ['bones', 'frostbloom', 'icicle'], 6, 2, 5);
    },
  },
  cairns: {
    rad: 5,
    build(s) {
      ring(s, 'cairn', 5, 3.2, { solid: 0.6 });
      s.put('flagpole', 0, 0, { s: 1.2, solid: 0.3 });
      s.put('snowman', 1.2, 0.7, { rot: 0.1, solid: 0.6 });
      litter(s, ['frostgrass', 'frostbloom'], 6, 1, 4.4);
    },
  },
  sky: {
    rad: 5,
    build(s) {
      s.pave(0, 0, 3.6);
      s.put('rings', 0, 0, { solid: 0.9 });
      ring(s, 'obelisk', 6, 4, { solid: 0.45, s: 0.8 });
      s.lamp(0, 2.4, 0);
    },
  },
  shards: {
    rad: 6,
    build(s) {
      s.put('sunshard', 0, -0.8, { s: 1.2, solid: 0.8 });
      s.put('sunshard', -3, 1.4, { s: 0.75, rot: 1, solid: 0.55 });
      s.put('sunshard', 3.2, 1.2, { s: 0.6, rot: 2, solid: 0.45 });
      s.put('voidtree', -3.4, -2.8, { solid: 0.5 });
      s.put('voidtree', 3.4, -2.6, { solid: 0.5 });
      litter(s, ['stargrass', 'sprouts'], 10, 1.4, 5);
      s.lamp(0, 1.6, 0);
    },
  },
  steps: {
    rad: 6,
    build(s) {
      s.pave(0, 0, 3.6);
      s.put('stairs', 0, -1.6, { solid: null });
      s.solid(0, -0.4, 1.1);
      s.solid(0, -1.8, 1.1);
      s.solid(0, -3.4, 1.1);
      s.put('statue', -3, -0.6, { solid: 0.8 });
      s.put('brokenstatue', 3.2, -0.6, { solid: 0.8 });
      s.lamp(0, 2.6, -1);
    },
  },

  // One thing in the middle of a clearing.
  stone: {
    rad: 3,
    place: 'stone',
    build(s) {
      s.pave(0, 0, 2.2);
      s.put('runestone', 0, 0, { s: 1.15, solid: 0.6 });
      s.lamp(0, 1.4, 0.6);
      s.spot(0, 0);
    },
  },
  well: {
    rad: 3,
    place: 'well',
    build(s) {
      s.pave(0, 0, 2.6);
      s.put('well', 0, 0, { solid: 1.25 });
      s.put('barrels', 1.9, -1.2, { solid: 0.7 });
      s.spot(0, 0);
    },
  },
  watcher: {
    rad: 3,
    build(s) {
      s.pave(0, 0, 2.2);
      s.put(s.r() < 0.6 ? 'statue' : 'brokenstatue', 0, 0, { s: 1.15, solid: 0.95 });
      litter(s, ['candle', 'rubble'], 3, 1.4, 2.4);
    },
  },
  crossing: {
    rad: 3,
    build(s) {
      s.put('signpost', 0, 0, { solid: 0.25 });
      s.put('milestone', 1.6, -0.6, { solid: 0.35 });
      lamp(s, -1.7, -0.8);
    },
  },
  pole: {
    rad: 3,
    build(s) {
      s.pave(0, 0, 1.8);
      s.put('totem', 0, 0, { solid: 0.4 });
      litter(s, ['skulls', 'candle'], 3, 0.9, 1.8);
      s.lamp(0, 2.4, 0.4);
    },
  },
};

/** Things seen from the way that can't be reached: their room, and what is there. */
export const VIEWS = {
  ship: { rad: 5.5, build: (s) => s.put('longship', 0, 0, { rot: 0.15 }) },
  bones: { rad: 5.5, build: (s) => s.put('giant', -0.6, 0, { rot: 0.2 }) },
  drake: { rad: 5.5, build: (s) => s.put('dragon', 0, 0.4, { rot: 0.1 }) },
  mammoth: { rad: 4, build: (s) => s.put('tusks', 0, -0.4, { s: 1.2 }) },
  tower: { rad: 4, build: (s) => (s.put('tower', 0, -0.4), s.lamp(0, 2.4, 0.4)) },
  chapel: { rad: 4, build: (s) => (s.put('chapel', 0, -0.4, { s: 1.15 }), s.put('grave', -2.4, 1.4), s.put('grave', 2.3, 1.2), s.lamp(0, 1.7, 1.2)) },
  hut: { rad: 4, build: (s) => (s.put('hut', 0, 0), s.put('fence', -1.4, 2.8), s.put('fence', 1.2, 2.9, { rot: 0.1 })) },
  pond: {
    rad: 5,
    build(s) {
      s.water(0, 0, 3.6);
      s.water(1.6, 1, 2.8);
      s.put('boat', 0.8, 0.2, { rot: 0.7 });
      ring(s, 'reeds', 11, 3.5, { from: s.r() });
      s.put('willow', -3, -2.6);
      s.put('log', 2.6, -2.4, { rot: 0.4 });
    },
  },
  oldoak: {
    rad: 5,
    build: (s) => (
      s.put('oak', 0, -0.6, { s: 1.45 }),
      ring(s, 'capmush', 7, 3.1),
      litter(s, ['fern', 'bluebells'], 6, 2, 4),
      s.lamp(0, 1.2, 1.8, '#90c070')
    ),
  },
  gallows: {
    rad: 4,
    build: (s) => (s.put('dead', 0, -0.4, { s: 1.4 }), s.put('chains', 1, 0.4), s.put('skulls', -1.4, 1), litter(s, ['bones'], 3, 1, 2.6)),
  },
  sword: { rad: 3.5, build: (s) => s.put('greatsword', 0, 0, { s: 1.25 }) },
  smelter: { rad: 4, build: (s) => (s.put('furnace', 0, -0.4), s.put('ashheap', -2.3, 1.2), s.lamp(0, 1, 1.4, '#ff7030')) },
  glass: {
    rad: 4,
    build: (s) => (s.put('obsidian', 0, 0, { s: 1.6 }), s.put('obsidian', -1.8, 1), s.put('obsidian', 1.7, -1), s.lamp(0, 0.6, 1, '#ff6020')),
  },
  burnt: {
    rad: 5,
    build: (s) => (ring(s, 'charred', 6, 2.8, { from: s.r() }), s.put('charred', 0, 0, { s: 1.3 }), litter(s, ['ashheap', 'ashgrass'], 5, 1, 4)),
  },
  gate: { rad: 4, build: (s) => (s.put('icearch', 0, 0, { s: 1.3 }), s.put('crystal', -2.6, -1, { s: 0.8 }), s.put('drift', 1.6, 1.6)) },
  lake: {
    rad: 5,
    build: (s) => (
      s.water(0, 0, 4),
      s.water(-1.4, 1, 3),
      s.put('boat', 0, 0.2, { rot: 0.5 }),
      s.put('iceheld', 1.9, -0.8),
      ring(s, 'frostgrass', 9, 4, { from: s.r() })
    ),
  },
  lodge: {
    rad: 4,
    build: (s) => (s.put('chapel', 0, -0.4, { s: 1.1 }), s.put('snowman', 2.2, 1.6, { rot: 0.2 }), s.put('woodpile', -2.4, 1.2), s.lamp(0, 1.7, 1.2)),
  },
  hand: { rad: 4, build: (s) => s.put('hand', 0, 0, { s: 1.3 }) },
  nowhere: { rad: 4, build: (s) => s.put('stairs', 0, 0.6) },
  garden: {
    rad: 4,
    build: (s) => (s.put('voidtree', 0, -0.6, { s: 1.2 }), s.put('sunshard', 1.4, 0.8, { s: 0.6 }), litter(s, ['stargrass', 'sprouts'], 7, 0.8, 2.3)),
  },
  relic: { rad: 4, build: (s) => (s.put('column', -1.5, -0.6), s.put('column', 1.5, -0.6), s.put('brokenstatue', 0, 0.8, { s: 0.8 })) },
  arches: { rad: 4, build: (s) => s.put('arch', 0, 0) },
  // Side chapels behind iron.
  altar2: { rad: 3, build: (s) => (s.put('altar', 0, -0.6), s.put('candelabra', -1.8, 0.4), s.put('candelabra', 1.8, 0.4), s.lamp(0, 1.8, 0.4)) },
  crypt2: { rad: 3, build: (s) => (s.put('tomb', -1.2, 0), s.put('tomb', 1.2, 0), s.put('candle', 0, 1.6), s.lamp(0, 1.4, 1)) },
  choir: { rad: 3, build: (s) => (s.put('organ', 0, -0.8), s.put('candelabra', 2, 1), s.lamp(0, 2, 0.8)) },
  hoard: {
    rad: 3,
    build: (s) => (s.put('skulls', 0, 0, { s: 1.5 }), s.put('skulls', 1.4, 0.8), s.put('skulls', -1.3, -0.6, { s: 1.3 }), s.put('candle', -0.8, 1.3)),
  },
};

/** Which places each land has. The first ones are always there, the rest fill the room that is left. */
const LANDS = {
  wood: {
    sites: ['caravan', 'barrow', 'blood', 'camp'],
    more: ['circle', 'hall', 'hamlet', 'graves', 'fort'],
    rooms: ['stone', 'well', 'crossing', 'pole', 'watcher'],
    views: ['ship', 'bones', 'pond', 'oldoak', 'tower', 'chapel', 'hut', 'gallows', 'pond'],
    road: [
      ['lamppost', 3],
      ['fence', 3],
      ['milestone', 2],
      ['signpost', 1],
      ['totem', 1],
      ['cairn', 1],
      ['menhir', 1],
    ],
    arch: 'arch',
    shrine: 'menhir',
    creek: 1,
  },
  crypt: {
    sites: ['caravan', 'barrow', 'blood', 'camp'],
    more: ['library', 'tombs', 'nave', 'bell'],
    rooms: ['stone', 'well', 'watcher', 'watcher', 'watcher'],
    views: ['altar2', 'crypt2', 'choir', 'hoard', 'crypt2', 'altar2', 'hoard'],
    road: [['candelabra', 1]],
    arch: null,
    shrine: 'candelabra',
  },
  cinder: {
    sites: ['caravan', 'barrow', 'blood', 'camp'],
    more: ['forge', 'swords', 'hall', 'fort'],
    rooms: ['stone', 'well', 'pole', 'watcher', 'crossing'],
    views: ['drake', 'smelter', 'burnt', 'sword', 'glass', 'bones', 'tower', 'glass'],
    road: [
      ['chainpost', 2],
      ['lamppost', 2],
      ['milestone', 2],
      ['obsidian', 1],
      ['totem', 1],
    ],
    arch: 'arch',
    shrine: 'obsidian',
  },
  pale: {
    sites: ['caravan', 'barrow', 'blood', 'camp'],
    more: ['frozen', 'cairns', 'hall', 'circle', 'fort'],
    rooms: ['stone', 'well', 'crossing', 'pole', 'watcher'],
    views: ['ship', 'mammoth', 'lodge', 'gate', 'lake', 'hut', 'bones', 'tower', 'lake'],
    road: [
      ['flagpole', 4],
      ['lamppost', 2],
      ['cairn', 2],
      ['fence', 1],
      ['milestone', 1],
    ],
    arch: 'icearch',
    shrine: 'menhir',
    creek: 0.7,
  },
  void: {
    sites: ['caravan', 'barrow', 'blood', 'camp'],
    more: ['sky', 'shards', 'steps', 'hall'],
    rooms: ['stone', 'well', 'watcher', 'watcher', 'watcher'],
    views: ['hand', 'nowhere', 'garden', 'relic', 'arches', 'garden', 'hand', 'relic', 'nowhere'],
    road: [
      ['column', 2],
      ['obelisk', 2],
      ['lamppost', 1],
    ],
    arch: 'arch',
    shrine: 'column',
  },
};

/** Chooses where everything goes in a new land. Clearings are dug into `open`, so this runs before the trees are set.
 * Returns the paint for the ground, the cells that are kept free of trees, and `build`, which sets it all up. */
export function plan(w, { r, nodes, trails, open, N, crypt }) {
  const L = LANDS[w.biome],
    paint = new Paint(N),
    taken = new Uint8Array(N * N), // 1: something stands here, 2: water
    isle = w.biome === 'void',
    todo = [],
    all = [],
    at = (n) => ({ x: n.x * 2 + 1, z: n.z * 2 + 1, r: n.r * 2 });
  const lines = trails.map(smooth);
  for (const l of lines) paint.line(0, l, crypt ? 1.9 : 1.75);

  const keep = nodes.filter((n) => n.tag !== 'room').map(at),
    rooms = nodes.filter((n) => n.tag === 'room').map(at);
  for (const n of keep) if (n.r > 8) paint.dot(1, n.x, n.z, 4.6);

  // A creek from one side of the land to the other, with a ford or a bridge where the way crosses it.
  const bridges = [];
  if (r() < (L.creek || 0))
    for (let t = 0; t < 60; t++) {
      const S = N * 2,
        a = r.range(0.2, 0.8) * S,
        b = r.range(0.2, 0.8) * S,
        k = r() * 9,
        turn = r() < 0.5,
        pts = [];
      for (let i = 0; i <= 60; i++) {
        const u = i / 60,
          c = a + (b - a) * u + sin(u * 9 + k) * 7 + sin(u * 23 + k * 2) * 2;
        pts.push(turn ? [u * S, c] : [c, u * S]);
      }
      if (![...keep, ...rooms].every((n) => pts.every(([x, z]) => Math.hypot(x - n.x, z - n.z) > (n.r > 6 ? 9 : 6)))) continue;
      const cross = [];
      let ok = true;
      for (const l of lines)
        for (let i = 2; i < l.length - 2; i++) {
          const [x, z] = l[i];
          let d = 9,
            m = 1;
          for (let j = 1; j < pts.length; j++) {
            const e = Math.hypot(pts[j][0] - x, pts[j][1] - z);
            if (e < d) ((d = e), (m = j));
          }
          if (d > 1.7 || cross.some((c) => Math.hypot(c.x - x, c.z - z) < 7)) continue;
          const h = Math.atan2(l[i + 2][0] - l[i - 2][0], l[i + 2][1] - l[i - 2][1]),
            q = Math.atan2(pts[m][0] - pts[m - 1][0], pts[m][1] - pts[m - 1][1]);
          if (Math.abs(sin(h - q)) < 0.6) ok = false;
          // Halfway between the two, straight over the water.
          cross.push({ x, z, h: q + PI / 2 });
        }
      if (!ok || cross.length > 5) continue;
      paint.line(2, pts, 3.2);
      bridges.push(...cross);
      break;
    }
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (paint.at(2, x * 2 + 1, z * 2 + 1) > 0.3) taken[z * N + x] = 2;

  // How far each closed cell is from open ground, in cells.
  let far;
  const measure = () => {
    far = new Float32Array(N * N).fill(99);
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++)
        if (open[z * N + x])
          for (let j = -8; j <= 8; j++)
            for (let i = -8; i <= 8; i++) {
              const X = x + i,
                Z = z + j;
              if (X >= 0 && Z >= 0 && X < N && Z < N) far[Z * N + X] = Math.min(far[Z * N + X], Math.hypot(i, j));
            }
  };
  /** A closed place with room around it that lies beside open ground. */
  const beside = (rad, reach) => {
    let best = null;
    for (let i = 0; i < 700; i++) {
      const x = r.int(4, N - 5),
        z = r.int(4, N - 5),
        d = far[z * N + x],
        c = Math.ceil(rad) + 1;
      if (d < rad || d > rad + reach || x < c + 1 || z < c + 1 || x > N - c - 2 || z > N - c - 2) continue;
      if (all.some((o) => Math.hypot(o.x - x, o.z - z) < o.c + rad + 1)) continue;
      if (Math.hypot(nodes[0].x - x, nodes[0].z - z) < rad + 5) continue;
      let wet = false;
      for (let j = -c; j <= c; j++) for (let k = -c; k <= c; k++) if (taken[(z + j) * N + x + k] === 2) wet = true;
      if (!wet && (!best || d < best.d)) best = { x, z, d };
      if (best && i > 260) break;
    }
    return best;
  };

  measure();
  const dig = (cx, cz, rad) => {
    for (let z = Math.floor(cz - rad); z <= cz + rad; z++)
      for (let x = Math.floor(cx - rad); x <= cx + rad; x++)
        if (x > 2 && z > 2 && x < N - 3 && z < N - 3 && (crypt || (x - cx) ** 2 + (z - cz) ** 2 <= rad * rad)) open[z * N + x] = 1;
  };
  for (const k of [...L.sites, ...r.shuffle([...L.more])]) {
    if (all.length > 7) break;
    const c = SITES[k].rad / 2 + (crypt ? 0 : 0.35),
      p = beside(c + 1.2, 5);
    if (!p) continue;
    // The nearest open cell is where one gets in.
    let e = null;
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++)
        if (open[z * N + x] && taken[z * N + x] !== 2 && (!e || Math.hypot(x - p.x, z - p.z) < e.d)) e = { x, z, d: Math.hypot(x - p.x, z - p.z) };
    dig(p.x, p.z, c);
    const n = Math.ceil(e.d * 2);
    for (let i = 0; i <= n; i++) dig(p.x + ((e.x - p.x) * i) / n, p.z + ((e.z - p.z) * i) / n, 1.3);
    // A narrower track branches off from the road.
    const X = p.x * 2 + 1,
      Z = p.z * 2 + 1,
      E = [e.x * 2 + 1, e.z * 2 + 1];
    let near = null;
    for (const l of lines)
      for (const q of l) if (!near || Math.hypot(q[0] - E[0], q[1] - E[1]) < near.d) near = { q, d: Math.hypot(q[0] - E[0], q[1] - E[1]) };
    paint.line(0, near && near.d < 9 ? [near.q, E, [X, Z]] : [E, [X, Z]], 1.25, 0.8);
    all.push({ x: p.x, z: p.z, c });
    for (let z = Math.floor(p.z - c); z <= p.z + c; z++)
      for (let x = Math.floor(p.x - c); x <= p.x + c; x++) if (open[z * N + x] && Math.hypot(x - p.x, z - p.z) <= c + 0.5) taken[z * N + x] = 1;
    todo.push([SITES[k], X, Z, true, E]);
    measure();
  }
  rooms
    .sort((a, b) => b.r - a.r)
    .forEach((n, i) => {
      const s = SITES[L.rooms[i]];
      if (!s || n.r < 5) return;
      todo.push([s, n.x, n.z, true]);
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) taken[(Math.floor(n.z / 2) + j) * N + Math.floor(n.x / 2) + k] = 1;
    });
  for (const k of L.views) {
    const c = VIEWS[k].rad / 2,
      p = beside(c + 0.2, isle ? 3 : 1.6);
    if (!p) continue;
    all.push({ x: p.x, z: p.z, c });
    if (!isle)
      for (let z = Math.floor(p.z - c - 1); z <= p.z + c + 1; z++)
        for (let x = Math.floor(p.x - c - 1); x <= p.x + c + 1; x++)
          if (!open[z * N + x] && Math.hypot(x - p.x, z - p.z) <= c + 0.6) taken[z * N + x] ||= 1;
    todo.push([VIEWS[k], p.x * 2 + 1, p.z * 2 + 1, false]);
    w.views.push({ x: p.x * 2 + 1, z: p.z * 2 + 1, kind: k });
  }

  const build = (add) => {
    const make = ([site, X, Z, walk, way]) => {
      // Turned a little towards where one comes in, and further if the main thing would stand in the way.
      const lane = (x, z) => {
          // How far a point is from the last steps into the clearing.
          const t = clamp(((x - way[0]) * (X - way[0]) + (z - way[1]) * (Z - way[1])) / ((X - way[0]) ** 2 + (Z - way[1]) ** 2), 0, 0.66);
          return Math.hypot(way[0] + (X - way[0]) * t - x, way[1] + (Z - way[1]) * t - z);
        },
        fits = (a) => {
          if (!way || !site.main) return true;
          const [x, z, rad] = site.main;
          return lane(X + x * cos(a) + z * sin(a), Z - x * sin(a) + z * cos(a)) > rad + 1.3;
        },
        first = crypt ? 0 : FRONT + (way ? clamp(angDiff(FRONT, Math.atan2(way[0] - X, way[1] - Z)), -0.6, 0.6) : r.range(-0.5, 0.5)),
        front =
          first +
          ([0, 0.5, -0.5, 1, -1, 1.57, -1.57, 2.3, -2.3, PI]
            .map((a) => (crypt ? (Math.round(a / (PI / 2)) * PI) / 2 : a))
            .find((a) => fits(first + a)) ?? 0),
        c = cos(front),
        n = sin(front),
        y0 = isle && !walk ? r.range(-1.4, 0.1) : 0,
        to = (x, z) => [X + x * c + z * n, Z - x * n + z * c],
        s = {
          r,
          w,
          solid(x, z, rad) {
            if (walk) w.solid(...to(x, z), rad);
          },
          put(k, x, z, o = {}) {
            const [a, b] = to(x, z);
            // The way in stays open.
            if (way && o.solid && lane(a, b) < (Array.isArray(o.solid) ? o.solid[0] : o.solid) + 1.3) return;
            add(k, a, b, o.s || 1, front + (o.rot || 0), y0 + (o.y || 0));
            if (Array.isArray(o.solid)) {
              const [l, rad] = o.solid,
                m = Math.max(1, Math.ceil(l / (rad * 0.8)));
              for (let i = -m; i <= m; i++) s.solid(x + cos(o.rot || 0) * l * (i / m), z - sin(o.rot || 0) * l * (i / m), rad);
            } else if (o.solid) s.solid(x, z, o.solid);
          },
          lamp(x, y, z, col, k = 14) {
            const [a, b] = to(x, z);
            w.lamps.push({ x: a, y: y + y0, z: b, c: col || w.pal.lamp, k });
          },
          pave: (x, z, rad) => paint.dot(1, ...to(x, z), rad * 1.35),
          water: (x, z, rad) => paint.dot(2, ...to(x, z), rad * 1.3),
          road: (x0, z0, x1, z1, rad) => paint.line(0, [to(x0, z0), to(x1, z1)], rad),
          spot(x, z) {
            const [a, b] = to(x, z);
            w.places.push({ kind: site.place, x: a, z: b, id: site.place });
          },
        };
      if (isle && !walk) add('islet', X, Z, site.rad / 2.7, r() * TAU, y0);
      site.build(s);
    };
    todo.forEach(make);
    for (const b of bridges) {
      add('bridge', b.x, b.z, 1, b.h);
      for (const m of [-1, 1])
        for (const l of [-2.3, -1.15, 0, 1.15, 2.3])
          w.solid(b.x + cos(b.h) * 1.45 * m + sin(b.h) * l, b.z - sin(b.h) * 1.45 * m + cos(b.h) * l, 0.14);
    }

    // Beside the road: lamps, signs, fences.
    const clear = (x, z, d) => w.free(x, z) && !w.things.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + d) && paint.at(2, x, z) < 0.15,
      total = L.road.reduce((a, x) => a + x[1], 0),
      busy = [...keep, ...rooms];
    let arches = 0;
    for (const l of lines) {
      let gone = r.range(4, 10);
      for (let i = 2; i < l.length - 2; i++) {
        gone -= Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]);
        if (gone > 0) continue;
        const [x, z] = l[i],
          h = Math.atan2(l[i + 2][0] - l[i - 2][0], l[i + 2][1] - l[i - 2][1]),
          side = r() < 0.5 ? -1 : 1;
        if (busy.some((n) => Math.hypot(n.x - x, n.z - z) < n.r + 1) || bridges.some((b) => Math.hypot(b.x - x, b.z - z) < 5)) continue;
        if (L.arch && arches < 3 && r() < 0.3) {
          const legs = [-2.3, 2.3].map((m) => [x + cos(h) * m, z - sin(h) * m]);
          if (legs.every(([a, b]) => clear(a, b, 1.6))) {
            add(L.arch, x, z, 1, h);
            for (const [a, b] of legs) w.solid(a, b, 0.62);
            arches++;
            gone = r.range(9, 16);
            continue;
          }
        }
        const X = x + cos(h) * 2.5 * side,
          Z = z - sin(h) * 2.5 * side;
        if (!clear(X, Z, 1.3)) continue;
        let t = r() * total,
          k;
        for (const [n, v] of L.road) if ((t -= v) <= 0) ((k = n), (t = 1e9));
        // Fences follow the road, the rest looks at whoever comes along.
        const rot = k === 'fence' ? h + PI / 2 : k === 'lamppost' ? h + (side > 0 ? PI : 0) : FRONT + r.range(-0.4, 0.4);
        add(k, X, Z, k === 'obsidian' ? 0.6 : 1, rot);
        if (k === 'fence') for (const m of [-0.9, -0.45, 0, 0.45, 0.9]) w.solid(X + sin(h) * m, Z + cos(h) * m, 0.18);
        else
          w.solid(
            X,
            Z,
            { cairn: 0.6, menhir: 0.5, column: 0.5, chainpost: 0.45, obelisk: 0.4, obsidian: 0.45, totem: 0.35, milestone: 0.32 }[k] || 0.18,
          );
        if (k === 'lamppost') w.lamps.push({ x: X + cos(rot) * 0.62, y: 1.9, z: Z - sin(rot) * 0.62, c: w.pal.lamp, k: 14 });
        if (k === 'candelabra') w.lamps.push({ x: X, y: 1.9, z: Z, c: w.pal.lamp, k: 12 });
        gone = r.range(9, 15);
      }
    }
    // The braziers stand among old stones, the gate between two watchers.
    for (const s of w.shrines)
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.4,
          x = s.x + sin(a) * 6.6,
          z = s.z + cos(a) * 6.6;
        if (!clear(x, z, 1.2)) continue;
        add(L.shrine, x, z, L.shrine === 'obsidian' ? 0.6 : 0.95, L.shrine === 'candelabra' ? FRONT : a);
        w.solid(x, z, L.shrine === 'candelabra' ? 0.2 : 0.5);
      }
    for (const m of [-1, 1]) {
      const x = w.gate.x + cos(FRONT) * 4.6 * m,
        z = w.gate.z - sin(FRONT) * 4.6 * m;
      if (!clear(x, z, 0.9)) continue;
      add(r() < 0.75 ? 'statue' : 'brokenstatue', x, z, 1.2, FRONT);
      w.solid(x, z, 0.95);
    }
    for (const n of w.nooks) {
      // Chests lean against something.
      const x = n.x - sin(FRONT) * 2.4,
        z = n.z - cos(FRONT) * 2.4;
      if (!clear(x, z, 1.9)) continue;
      add(r.pick(['ruinwall', 'ruinwindow']), x, z, 0.85, FRONT);
      for (let i = -3; i <= 3; i++) w.solid(x + cos(FRONT) * i * 0.48, z - sin(FRONT) * i * 0.48, 0.42);
    }
  };
  return { paint, taken, build };
}

/** Lastlight: what people built around the last fire. */
export function settle(w, add) {
  const { x, z } = w.center,
    paint = new Paint(w.n),
    P = (k, a, d, o = {}) => {
      const X = x + sin(a) * d,
        Z = z + cos(a) * d,
        rot = o.rot ?? a + PI;
      add(k, X, Z, o.s || 1, rot);
      if (Array.isArray(o.solid)) {
        const [l, rad] = o.solid,
          m = Math.max(1, Math.ceil(l / (rad * 0.8)));
        for (let i = -m; i <= m; i++) w.solid(X + cos(rot) * l * (i / m), Z - sin(rot) * l * (i / m), rad);
      } else if (o.solid) w.solid(X, Z, o.solid);
      return [X, Z];
    },
    glow = ([X, Z], y = 1.9, k = 9) => w.lamps.push({ x: X, y, z: Z, c: w.pal.lamp, k });
  // Down the screen is a = pi / 4, so what stands at the far side shows its front.
  glow(P('vardo', 3.2, 12.6, { rot: 0.35, solid: WAGON }), 1.7);
  P('wagon', 4.55, 13.4, { rot: 1.1, solid: WAGON });
  P('stall', 1.72, 12.2, { rot: 5.2, solid: [1.1, 0.6] });
  P('garden', 1.35, 13.4, { rot: 0.5 });
  P('garden', 1.12, 13.6, { rot: 0.5 });
  P('washing', 4.95, 12.6, { rot: 1.2, solid: [1.6, 0.12] });
  P('well', 5.72, 12, { rot: 0.6, solid: 1.25 });
  P('rack', 4.88, 9.4, { rot: 1.2, solid: [0.9, 0.3] });
  P('woodpile', 2.28, 7.6, { rot: 0.9, solid: [0.9, 0.5] });
  P('crates', 4.12, 9.4, { solid: 0.75 });
  P('barrels', 5.05, 10.6, { solid: 0.75 });
  P('sacks', 3.42, 10.8);
  P('crates', 1.92, 10.6, { solid: 0.75 });
  P('sled', 0.02, 14, { rot: 0.4, solid: [1.2, 0.75] });
  P('totem', 2.18, 14, { rot: PI / 4, solid: 0.4 });
  P('runestone', 6.02, 14.4, { rot: PI / 4, solid: 0.55 });
  for (const a of [0.6, 1.9, 2.95, 5.35]) {
    const [X, Z] = P('lamppost', a, 10.6, { rot: a + PI / 2, solid: 0.18 });
    glow([X + cos(a + PI / 2) * 0.62, Z - sin(a + PI / 2) * 0.62]);
  }
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU;
    if (i % 13 !== 1) P('fence', a, 16.2, { rot: a });
  }
  paint.dot(1, x, z, 5.6);
  for (const s of [
    w.smith,
    w.gems,
    w.way,
    w.sage,
    { x: x + sin(1.72) * 11, z: z + cos(1.72) * 11 },
    { x: x + sin(3.2) * 11, z: z + cos(3.2) * 11 },
    { x: x + sin(5.72) * 10.4, z: z + cos(5.72) * 10.4 },
    { x: x + 12, z: z + 12 },
  ])
    paint.line(
      0,
      smooth([...Array(9)].map((_, i) => [x + ((s.x - x) * i) / 8 + sin(i * 1.4) * 0.35, z + ((s.z - z) * i) / 8 + cos(i * 1.7) * 0.35])),
      1.4,
      0.9,
    );
  return { paint, taken: new Uint8Array(w.n * w.n) };
}
