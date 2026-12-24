import * as T from '../lib/three.js';
import { TAU } from './util.js';
import { geo } from './geo.js';

const PI = Math.PI,
  { sin, cos } = Math;

/** Stone, moss or snow on top of it, wood, cloth and lamplight of each land. */
const WOODS = {
  st: '#282e2e',
  st2: '#5c6664',
  cap: '#2a4a2e',
  wd: '#261c16',
  wd2: '#58442f',
  cl: '#5a2a22',
  cl2: '#8a5238',
  trim: '#a88440',
  lamp: '#ffa850',
};
export const PALETTE = {
  camp: WOODS,
  wood: WOODS,
  crypt: {
    st: '#26302c',
    st2: '#66766c',
    cap: '#28463a',
    wd: '#201c18',
    wd2: '#4a4236',
    cl: '#123c38',
    cl2: '#2c6458',
    trim: '#8c8450',
    lamp: '#58f0a8',
  },
  cinder: {
    st: '#2c211e',
    st2: '#7c665c',
    cap: '#6a5a52',
    wd: '#231915',
    wd2: '#5c463a',
    cl: '#5c2016',
    cl2: '#94402a',
    trim: '#b07c42',
    lamp: '#ff8440',
  },
  pale: {
    st: '#2a3642',
    st2: '#667a8c',
    cap: '#c4d6e6',
    wd: '#2a221e',
    wd2: '#5a4a3e',
    cl: '#24405e',
    cl2: '#4c7494',
    trim: '#a8a48c',
    lamp: '#ffb868',
  },
  void: {
    st: '#171126',
    st2: '#4e4072',
    cap: '#5c4a86',
    wd: '#1c1426',
    wd2: '#44345a',
    cl: '#341a4c',
    cl2: '#6a3c84',
    trim: '#c89440',
    lamp: '#ffb84a',
  },
};

// Parts used again and again.
const wheel = (g, x, y, z, R, P, r = [0, 0, 0]) => {
  g.tor(R, R * 0.1, { p: [x, y, z], r, c: P.wd, c2: P.wd2, seg: 12, ts: 4 });
  // Spokes only fit a wheel that stands upright along the wagon.
  if (!r[0]) for (let i = 0; i < 4; i++) g.box(R * 1.9, 0.055, 0.05, { p: [x, y, z], r: [0, r[1], r[2] + (i * PI) / 4], c: P.wd2 });
  g.cyl(R * 0.17, R * 0.17, 0.16, { p: [x, y, z], r: [PI / 2 + r[0], 0, 0], c: P.trim, seg: 6 });
};
const limb = (g, x, y, z, a, len, up, w, c, c2, droop = 0) => {
  const X = x + cos(a) * len,
    Z = z + sin(a) * len;
  g.loft(
    [
      [x, y, z, w],
      [x + cos(a) * len * 0.5, y + up * 0.62, z + sin(a) * len * 0.5, w * 0.62],
      [X, y + up - droop, Z, w * 0.18],
    ],
    { c, c2, seg: 4 },
  );
  return [X, y + up - droop, Z];
};
const roots = (g, r, n, w, c, c2) => {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r() * 0.8,
      l = w * r.range(2, 3.4);
    g.loft(
      [
        [0, w * 0.7, 0, w * 0.45],
        [cos(a) * l * 0.55, w * 0.3, sin(a) * l * 0.55, w * 0.27],
        [cos(a) * l, -0.1, sin(a) * l, w * 0.08],
      ],
      { c, c2, seg: 4 },
    );
  }
};
const leaf = (g, x, y, z, s, c, c2, flat = 0.6) => g.sph(s, { p: [x, y, z], s: [1, flat, 1], c, c2, j: s * 0.32, v: 0.45 });
const lantern = (g, x, y, z, P, s = 1) =>
  g
    .box(0.2 * s, 0.26 * s, 0.2 * s, { p: [x, y, z], c: P.lamp, glow: 1.1 })
    .cone(0.2 * s, 0.16 * s, { p: [x, y + 0.2 * s, z], r: [0, PI / 4, 0], c: P.wd2, seg: 4 })
    .box(0.24 * s, 0.05 * s, 0.24 * s, { p: [x, y - 0.15 * s, z], c: P.wd });
const blocks = (g, r, x0, x1, h, P, o = {}) => {
  // A wall of uneven stones from x0 to x1, its top broken off as h(x) tells.
  const d = o.d || 0.55,
    sh = 0.46;
  for (let y = 0, n = 0; n < 12; y += sh, n++)
    for (let x = x0 + (n % 2 ? 0.35 : 0); x < x1 - 0.2; x += 0.74) {
      const w = Math.min(0.72, x1 - x),
        X = x + w / 2;
      if (y > h(X) || o.hole?.(X, y + sh / 2)) continue;
      const top = y + sh > h(X);
      g.box(w * r.range(0.93, 1), sh * 0.96, d * r.range(0.86, 1.06), {
        p: [X, y + sh / 2 - 0.08, o.z || 0],
        r: [0, r.range(-0.04, 0.04), 0],
        c: P.st,
        c2: P.st2,
        v: 0.4,
      });
      if (top && r() < 0.62) g.box(w * 0.98, 0.1, d * 1.04, { p: [X, y + sh - 0.05, o.z || 0], c: P.cap, j: 0.04 });
    }
};
/** Staves, strokes of light cut into stone. */
const RUNES = [
  [
    [0, 0, 0, 1],
    [0, 0.95, 0.35, 0.7],
    [0, 0.6, 0.35, 0.35],
  ],
  [
    [0, 0, 0, 1],
    [0, 0.6, 0.4, 1],
    [0, 0.6, -0.4, 1],
  ],
  [
    [-0.3, 0, 0.3, 1],
    [0.3, 0, -0.3, 1],
  ],
  [
    [0, 0, 0, 1],
    [0, 1, 0.38, 0.65],
    [0, 1, -0.38, 0.65],
  ],
  [
    [-0.28, 0, -0.28, 1],
    [0.28, 0, 0.28, 1],
    [-0.28, 0.75, 0.28, 0.35],
  ],
  [
    [0, 0, 0, 1],
    [-0.32, 0.7, 0.32, 0.35],
  ],
  [
    [0.2, 0, -0.25, 0.45],
    [-0.25, 0.45, 0.25, 0.6],
    [0.25, 0.6, -0.2, 1],
  ],
];
const rune = (g, r, x, y, z, s, c, glow = 1) => {
  for (const [ax, ay, bx, by] of r.pick(RUNES)) {
    const dx = (bx - ax) * s,
      dy = (by - ay) * s,
      l = Math.hypot(dx, dy);
    g.box(0.055 * s + 0.02, l, 0.04, { p: [x + ((ax + bx) / 2) * s, y + ((ay + by) / 2) * s, z], r: [0, 0, -Math.atan2(dx, dy)], c, glow });
  }
};
const skull = (g, x, y, z, s = 1, rot = 0) =>
  g
    .sph(0.13 * s, { p: [x, y, z], s: [0.9, 0.95, 1.1], c: '#8c8268', c2: '#bcb094' })
    .box(0.13 * s, 0.09 * s, 0.1 * s, { p: [x + sin(rot) * 0.09 * s, y - 0.09 * s, z + cos(rot) * 0.09 * s], r: [0, rot, 0], c: '#8c8268' })
    .box(0.17 * s, 0.05 * s, 0.05 * s, { p: [x + sin(rot) * 0.125 * s, y + 0.01 * s, z + cos(rot) * 0.125 * s], r: [0, rot, 0], c: '#14100c' });
const crateAt = (g, x, y, z, s, a, P) =>
  g
    .box(s, s, s, { p: [x, y + s / 2, z], r: [0, a, 0], c: P.wd, c2: P.wd2, v: 0.3 })
    .box(s * 1.05, s * 0.13, s * 1.05, { p: [x, y + s * 0.93, z], r: [0, a, 0], c: P.wd2 })
    .box(s * 1.05, s * 0.13, s * 1.05, { p: [x, y + s * 0.07, z], r: [0, a, 0], c: P.wd2 });
const barrelAt = (g, x, y, z, s, P, lie) =>
  g
    .cyl(0.3 * s, 0.24 * s, 0.42 * s, { p: [x, y + (lie ? 0.28 : 0.21) * s, z], r: lie ? [0, lie, -PI / 2] : [0, 0, 0], c: P.wd, c2: P.wd2, seg: 9 })
    .cyl(lie ? 0.3 * s : 0.24 * s, lie ? 0.24 * s : 0.3 * s, 0.42 * s, {
      p: lie ? [x + cos(lie) * 0.42 * s, y + 0.28 * s, z - sin(lie) * 0.42 * s] : [x, y + 0.63 * s, z],
      r: lie ? [0, lie, PI / 2] : [0, 0, 0],
      c: P.wd,
      c2: P.wd2,
      seg: 9,
    });
const figureStone = (g, P, h = 2.4) =>
  g
    .cyl(0.3, 0.62, h * 0.72, { p: [0, h * 0.36, 0], c: P.st, c2: P.st2, seg: 7, j: 0.05 })
    .cyl(0.2, 0.42, h * 0.22, { p: [0, h * 0.74, 0], c: P.st2, seg: 7 })
    .cone(0.3, 0.62, { p: [0, h * 0.97, -0.03], c: P.st2, c2: P.st, seg: 7 })
    .box(0.24, 0.26, 0.1, { p: [0, h * 0.9, 0.17], c: '#0c0e0e' });

/** Every tree, plant, ruin and wreck. Each is built from a random stream and the colours of its land. */
export const SCENERY = {
  // Trees -----------------------------------------------------------------------
  oak: (r) =>
    geo((g) => {
      const h = r.range(2.3, 3),
        c = '#1c1612',
        c2 = '#46382c';
      g.loft(
        [
          [0, -0.3, 0, 0.95],
          [0.12, 0.7, 0.05, 0.62],
          [-0.1, h * 0.7, 0, 0.52],
          [0.05, h, 0, 0.4],
        ],
        { c, c2, j: 0.07, seg: 8 },
      );
      roots(g, r, 6, 0.8, c, '#362c24');
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + r() * 0.5,
          [x, y, z] = limb(g, 0, h * r.range(0.75, 1), 0, a, r.range(1.3, 2.3), r.range(0.7, 1.7), 0.24, c, c2);
        leaf(g, x, y + 0.2, z, r.range(0.8, 1.15), '#13241a', '#3c5634', 0.55);
        if (r() < 0.6) g.box(0.03, r.range(0.5, 1.1), 0.03, { p: [x, y - 0.6, z], c: '#24382a' });
      }
      leaf(g, 0, h + 1.5, 0, 1.5, '#172a1c', '#46603a', 0.5);
      leaf(g, 0.7, h + 1.1, -0.6, 1.1, '#13241a', '#3c5634', 0.5);
      g.sph(0.24, { p: [0.2, h * 0.55, 0.5], s: [0.8, 1.2, 0.4], c: '#0a0807' });
    }),
  birch: (r) =>
    geo((g) => {
      const n = r.int(1, 3);
      for (let k = 0; k < n; k++) {
        const h = r.range(4.2, 6),
          x = k ? r.range(-0.8, 0.8) : 0,
          z = k ? r.range(-0.8, 0.8) : 0,
          l = r.range(-0.6, 0.6);
        g.loft(
          [
            [x, -0.2, z, 0.19],
            [x + l * 0.3, h * 0.4, z, 0.14],
            [x + l, h * 0.8, z, 0.09],
            [x + l * 1.3, h, z, 0.02],
          ],
          { c: '#7c7e76', c2: '#a8aaa0', seg: 6 },
        );
        for (let i = 0; i < 6; i++) {
          const y = r.range(0.3, h * 0.6);
          g.box(0.3, 0.05, 0.12, { p: [x + l * 0.6 * (y / h), y, z + 0.08], r: [0, r() * 3, 0], c: '#1c1a18' });
        }
        for (let i = 0; i < 6; i++) {
          const a = r() * TAU,
            y = h * r.range(0.5, 0.92),
            [X, Y, Z] = limb(g, x + l * 0.8, y, z, a, r.range(0.5, 1.1), 0.35, 0.05, '#5c5c54', '#8a8a80');
          leaf(g, X, Y, Z, r.range(0.35, 0.6), '#3c3c18', '#7c7430', 0.7);
        }
      }
    }),
  willow: (r) =>
    geo((g) => {
      const c = '#1e1a14',
        c2 = '#443a2c',
        h = r.range(2.6, 3.2);
      g.loft(
        [
          [0, -0.2, 0, 0.6],
          [0.25, 0.9, 0, 0.42],
          [-0.05, h * 0.7, 0.1, 0.34],
          [0.2, h, 0, 0.24],
        ],
        { c, c2, j: 0.05 },
      );
      roots(g, r, 5, 0.55, c, c2);
      leaf(g, 0.2, h + 0.75, 0, 1.5, '#1c301e', '#4c6440', 0.45);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU + r() * 0.2,
          d = r.range(1.2, 2.1),
          l = r.range(1.4, 2.7);
        g.cone(r.range(0.1, 0.17), l, { p: [0.2 + cos(a) * d, h + 0.45 - l * 0.42, sin(a) * d], r: [PI, 0, 0], c: '#587048', c2: '#22382a', seg: 4 });
      }
    }),
  dead: (r) =>
    geo((g) => {
      const h = r.range(3, 4.6),
        c = '#1c1816',
        c2 = '#4c443c',
        l = r.range(-0.7, 0.7);
      g.loft(
        [
          [0, -0.2, 0, 0.42],
          [0, 0.6, 0, 0.27],
          [l * 0.6, h * 0.55, 0.1, 0.2],
          [l, h, 0, 0.03],
        ],
        { c, c2 },
      );
      roots(g, r, 5, 0.34, c, c2);
      for (let i = 0; i < 6; i++) {
        const a = i * 1.3 + r(),
          [x, y, z] = limb(g, l * 0.4, h * r.range(0.4, 0.8), 0, a, r.range(0.9, 1.8), r.range(0.4, 1.2), 0.1, c, c2);
        limb(g, (x + l * 0.4) / 2, y - 0.3, z / 2, a + 0.9, 0.7, 0.4, 0.045, c, c2);
      }
      if (r() < 0.5)
        g.sph(0.13, { p: [l * 0.6 + 0.3, h * 0.72, 0.2], s: [0.9, 0.9, 1.5], c: '#0c0c10' }).cone(0.05, 0.16, {
          p: [l * 0.6 + 0.3, h * 0.74, 0.43],
          r: [PI / 2, 0, 0],
          c: '#3c3428',
          seg: 4,
        });
    }),
  fir: (r) =>
    geo((g) => {
      const h = r.range(4.5, 7);
      g.cyl(0.12, 0.24, 1.5, { p: [0, 0.6, 0], c: '#221a14' });
      for (let i = 0; i < 6; i++) {
        const w = 1.55 * (1 - i / 6.6);
        g.cone(w, h / 3.3, { p: [0, 1 + (i * (h - 1)) / 6, 0], r: [0, i * 0.7, 0], c: '#0c1a16', c2: '#264234', seg: 8, j: 0.2, v: 0.3 });
      }
    }),
  log: (r, P) =>
    geo((g) => {
      const l = r.range(1.5, 2.1);
      g.cyl(0.36, 0.42, l * 2, { p: [0, 0.3, 0], r: [0, 0, PI / 2], c: P.wd, c2: P.wd2, j: 0.08, seg: 8 })
        .cyl(0.3, 0.3, 0.04, { p: [l + 0.01, 0.3, 0], r: [0, 0, PI / 2], c: '#7a6244', seg: 8 })
        .cyl(0.2, 0.2, 0.05, { p: [l + 0.02, 0.3, 0], r: [0, 0, PI / 2], c: '#1a120c', seg: 7 });
      for (let i = 0; i < 4; i++) g.sph(0.3, { p: [r.range(-l, l * 0.7), 0.6, r.range(-0.12, 0.12)], s: [1.5, 0.3, 0.9], c: P.cap });
      for (let i = 0; i < 3; i++) limb(g, r.range(-l, l), 0.5, 0, r() * TAU, 0.6, 0.5, 0.08, P.wd, P.wd2);
    }),
  charred: (r) =>
    geo((g) => {
      const h = r.range(2.4, 4.4),
        l = r.range(-0.6, 0.6),
        c = '#0c0908',
        c2 = '#2c211d';
      g.loft(
        [
          [0, -0.2, 0, 0.48],
          [0, 0.6, 0, 0.33],
          [l * 0.5, h * 0.6, 0, 0.24],
          [l, h, 0.1, 0.12],
        ],
        { c, c2, j: 0.06 },
      );
      roots(g, r, 5, 0.38, c, c2);
      for (let i = 0; i < 4; i++) limb(g, l * 0.4, h * r.range(0.45, 0.85), 0, i * 1.7 + r(), r.range(0.7, 1.4), r.range(0.2, 0.9), 0.11, c, c2);
      for (let i = 0; i < 4; i++) {
        const y = h * r.range(0.15, 0.55),
          a = r() * TAU;
        g.box(0.05, r.range(0.3, 0.7), 0.05, {
          p: [cos(a) * 0.3 + (l * y) / h, y, sin(a) * 0.3],
          r: [r.range(-0.3, 0.3), 0, r.range(-0.3, 0.3)],
          c: '#ff5a18',
          glow: 1.1,
        });
      }
    }),
  thorn: (r) =>
    geo((g) => {
      for (let i = 0; i < 9; i++) {
        const a = r() * TAU,
          l = r.range(0.7, 1.5),
          p = limb(g, 0, 0, 0, a, l, r.range(0.6, 1.5), 0.07, '#120c0a', '#3c2a22', 0.2);
        g.cone(0.05, 0.3, { p: [p[0] * 0.6, p[1] * 0.75, p[2] * 0.6], r: [r.range(-1, 1), 0, r.range(-1, 1)], c: '#4c342a', seg: 3 });
      }
    }),
  barebirch: (r) =>
    geo((g) => {
      const h = r.range(3.8, 5.4),
        l = r.range(-0.5, 0.5);
      g.loft(
        [
          [0, -0.2, 0, 0.2],
          [l * 0.3, h * 0.45, 0, 0.14],
          [l, h, 0, 0.02],
        ],
        { c: '#6c7680', c2: '#a4b0ba', seg: 6 },
      );
      for (let i = 0; i < 5; i++) g.box(0.3, 0.05, 0.14, { p: [l * 0.2, r.range(0.3, h * 0.5), 0.08], r: [0, r() * 3, 0], c: '#20242a' });
      for (let i = 0; i < 8; i++) {
        const y = h * r.range(0.4, 0.85),
          a = r() * TAU,
          [x, Y, z] = limb(g, l * (y / h), y, 0, a, r.range(0.7, 1.3), r.range(0.4, 0.9), 0.06, '#5c666e', '#98a4ae');
        g.box(0.55, 0.06, 0.08, { p: [x * 0.6 + l * 0.3, Y - 0.12, z * 0.6], r: [0, -a, 0.45], c: '#d4e2ee' });
      }
      g.sph(0.5, { p: [0, 0.02, 0], s: [1.2, 0.35, 1.2], c: '#c0d2e2' });
    }),
  snowfir: (r) =>
    geo((g) => {
      // Bent low under its snow.
      const h = r.range(3, 4.4),
        b = r.range(0.5, 1.1);
      g.cyl(0.12, 0.22, 1.2, { p: [0, 0.5, 0], c: '#2a221e' });
      for (let i = 0; i < 5; i++) {
        const t = i / 5,
          w = 1.35 * (1 - t * 0.8),
          x = b * t * t;
        g.cone(w, h / 3.2, { p: [x, 0.9 + t * h, 0], r: [0, i, -t * 0.4], c: '#1a3034', c2: '#304c50', seg: 7, j: 0.18 });
        g.sph(w * 0.72, { p: [x + 0.12, 1.2 + t * h, 0], s: [1.1, 0.42, 1.1], c: '#b8ccdc', c2: '#e4eef6', j: 0.14 });
      }
    }),
  voidtree: (r) =>
    geo((g) => {
      const h = r.range(3, 4.2),
        c = '#140e22',
        c2 = '#46366a';
      g.loft(
        [
          [0, -0.4, 0, 0.42],
          [0.25, h * 0.35, 0.1, 0.24],
          [-0.2, h * 0.7, -0.1, 0.17],
          [0.15, h, 0, 0.05],
        ],
        { c, c2 },
      );
      roots(g, r, 5, 0.36, c, c2);
      for (let i = 0; i < 7; i++) {
        const [x, y, z] = limb(g, 0, h * r.range(0.45, 0.95), 0, i * 0.95 + r(), r.range(0.7, 1.5), r.range(0.2, 0.9), 0.09, c, c2);
        for (let k = 0; k < 3; k++)
          g.cone(0.09, r.range(0.25, 0.5), {
            p: [x + r.range(-0.25, 0.25), y + r.range(-0.2, 0.2), z + r.range(-0.25, 0.25)],
            r: [r.range(-1, 1) + PI, 0, r.range(-1, 1)],
            c: '#8c5cd8',
            c2: '#48248c',
            glow: 0.45,
            seg: 4,
          });
      }
    }),

  // Plants. The ones in SWAY bend with the wind and under feet -----------------------------------
  tallgrass: (r) =>
    geo((g) => {
      for (let i = 0; i < 16; i++) {
        const a = r() * TAU,
          d = Math.sqrt(r()) * 0.8,
          h = r.range(0.6, 1.15);
        g.cone(0.045, h, {
          p: [cos(a) * d, h * 0.42, sin(a) * d],
          r: [r.range(-0.35, 0.35), 0, r.range(-0.35, 0.35)],
          c: '#18281a',
          c2: '#7a8250',
          seg: 3,
        });
      }
    }),
  fern: (r) =>
    geo((g) => {
      const n = r.int(7, 9);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + r() * 0.4,
          l = r.range(0.5, 0.85);
        for (let k = 0; k < 3; k++) {
          const t = (k + 0.6) / 3;
          g.box(l * 0.38, 0.025, 0.26 * (1.15 - t), {
            p: [cos(a) * l * t, 0.12 + sin(t * 2.6) * 0.34, sin(a) * l * t],
            r: [0, -a, 0.75 - t * 1.5],
            c: '#1e3a22',
            c2: '#3c6636',
            v: 0.4,
          });
        }
      }
    }),
  reeds: (r) =>
    geo((g) => {
      for (let i = 0; i < 11; i++) {
        const x = r.range(-0.6, 0.6),
          z = r.range(-0.6, 0.6),
          h = r.range(0.9, 1.7);
        g.cone(0.035, h, { p: [x, h / 2, z], r: [r.range(-0.12, 0.12), 0, r.range(-0.12, 0.12)], c: '#24361e', c2: '#6c7444', seg: 3 });
        if (i % 3 === 0) g.cyl(0.055, 0.055, 0.26, { p: [x, h * 0.92, z], c: '#4a2e1a', seg: 5 });
      }
    }),
  bluebells: (r) =>
    geo((g) => {
      for (let i = 0; i < 10; i++) {
        const x = r.range(-0.7, 0.7),
          z = r.range(-0.7, 0.7),
          h = r.range(0.25, 0.5);
        g.cone(0.03, h, { p: [x, h / 2, z], c: '#1e3420', c2: '#3c5c34', seg: 3 }).cone(0.075, 0.13, {
          p: [x + 0.04, h, z],
          r: [0.4, 0, 0.5],
          c: '#6c80d0',
          c2: '#3c4890',
          glow: 0.25,
          seg: 5,
        });
      }
    }),
  yarrow: (r) =>
    geo((g) => {
      const w = r() < 0.5;
      for (let i = 0; i < 5; i++) {
        const x = r.range(-0.7, 0.7),
          z = r.range(-0.7, 0.7),
          h = r.range(0.3, 0.6);
        g.cone(0.03, h, { p: [x, h / 2, z], c: '#1e3420', c2: '#4c6038', seg: 3 }).cyl(0.11, 0.05, 0.05, {
          p: [x, h, z],
          c: w ? '#94907c' : '#96703c',
          seg: 6,
        });
      }
    }),
  heather: (r) =>
    geo((g) => {
      for (let i = 0; i < 12; i++) {
        const x = r.range(-0.7, 0.7),
          z = r.range(-0.7, 0.7),
          h = r.range(0.2, 0.42);
        g.cone(0.085, h, { p: [x, h / 2, z], r: [r.range(-0.3, 0.3), 0, r.range(-0.3, 0.3)], c: '#24301e', c2: '#74466c', seg: 4 });
      }
    }),
  bramble: (r) =>
    geo((g) => {
      for (let i = 0; i < 7; i++) {
        const a = r() * TAU,
          x = r.range(-0.4, 0.4),
          z = r.range(-0.4, 0.4),
          l = r.range(0.7, 1.2);
        g.loft(
          [
            [x, 0, z, 0.04],
            [x + cos(a) * l * 0.5, r.range(0.5, 0.9), z + sin(a) * l * 0.5, 0.035],
            [x + cos(a) * l, 0.05, z + sin(a) * l, 0.015],
          ],
          { c: '#241a1a', c2: '#4c3430', seg: 3 },
        );
        leaf(g, x + cos(a) * l * 0.5, 0.6, z + sin(a) * l * 0.5, 0.22, '#1a2c1c', '#3c5432', 0.5);
      }
      for (let i = 0; i < 4; i++) g.sph(0.05, { p: [r.range(-0.6, 0.6), r.range(0.3, 0.8), r.range(-0.6, 0.6)], c: '#8c2030', d: 0 });
    }),
  capmush: (r) =>
    geo((g) => {
      // Knee-high toadstools.
      for (let i = 0; i < 3; i++) {
        const x = r.range(-0.4, 0.4),
          z = r.range(-0.4, 0.4),
          h = r.range(0.25, 0.7);
        g.cyl(0.05, 0.09, h, { p: [x, h / 2, z], c: '#8c8470', c2: '#aca48c', seg: 6 })
          .sph(h * 0.5, { p: [x, h, z], s: [1, 0.5, 1], c: '#5c2018', c2: '#8c3a28' })
          .sph(0.05, { p: [x + 0.1, h + h * 0.2, z + 0.08], c: '#b8b09c', d: 0 })
          .sph(0.05, { p: [x - 0.08, h + h * 0.22, z - 0.05], c: '#b8b09c', d: 0 });
      }
    }),
  gravemoss: (r) =>
    geo((g) => {
      for (let i = 0; i < 9; i++)
        g.sph(r.range(0.12, 0.3), { p: [r.range(-0.7, 0.7), 0, r.range(-0.7, 0.7)], s: [1, 0.4, 1], c: '#1a3428', c2: '#3c6448', j: 0.08 });
      for (let i = 0; i < 4; i++)
        g.cone(0.03, 0.3, { p: [r.range(-0.6, 0.6), 0.2, r.range(-0.6, 0.6)], c: '#2c5440', c2: '#80d8a8', glow: 0.4, seg: 3 });
    }),
  ashgrass: (r) =>
    geo((g) => {
      for (let i = 0; i < 11; i++) {
        const a = r() * TAU,
          d = r() * 0.6,
          h = r.range(0.3, 0.75);
        g.cone(0.035, h, {
          p: [cos(a) * d, h * 0.4, sin(a) * d],
          r: [r.range(-0.6, 0.6), 0, r.range(-0.6, 0.6)],
          c: '#1c1412',
          c2: i % 4 ? '#6c5a50' : '#b84a20',
          seg: 3,
        });
      }
    }),
  frostgrass: (r) =>
    geo((g) => {
      for (let i = 0; i < 12; i++) {
        const a = r() * TAU,
          d = r() * 0.6,
          h = r.range(0.3, 0.8);
        g.cone(0.035, h, {
          p: [cos(a) * d, h * 0.4, sin(a) * d],
          r: [r.range(-0.45, 0.45), 0, r.range(-0.45, 0.45)],
          c: '#5c5848',
          c2: '#c8dae8',
          seg: 3,
        });
      }
    }),
  snowbush: (r) =>
    geo((g) => {
      for (let i = 0; i < 6; i++) limb(g, 0, 0, 0, r() * TAU, r.range(0.4, 0.8), r.range(0.4, 0.9), 0.05, '#2c2420', '#5c4c44');
      for (let i = 0; i < 4; i++)
        g.sph(r.range(0.2, 0.38), {
          p: [r.range(-0.5, 0.5), r.range(0.3, 0.7), r.range(-0.5, 0.5)],
          s: [1, 0.5, 1],
          c: '#a8bccc',
          c2: '#dce8f2',
          j: 0.08,
        });
      for (let i = 0; i < 6; i++) g.sph(0.055, { p: [r.range(-0.6, 0.6), r.range(0.3, 0.8), r.range(-0.6, 0.6)], c: '#a02c34', d: 0 });
    }),
  frostbloom: (r) =>
    geo((g) => {
      for (let i = 0; i < 4; i++) {
        const x = r.range(-0.5, 0.5),
          z = r.range(-0.5, 0.5),
          h = r.range(0.2, 0.4);
        g.cone(0.025, h, { p: [x, h / 2, z], c: '#4c7484', seg: 3 });
        for (let k = 0; k < 5; k++)
          g.cone(0.05, 0.2, {
            p: [x + cos(k * 1.257) * 0.09, h, z + sin(k * 1.257) * 0.09],
            r: [sin(k * 1.257) * 1.1, 0, -cos(k * 1.257) * 1.1],
            c: '#b8dcf0',
            c2: '#6cacd4',
            glow: 0.35,
            seg: 3,
          });
      }
    }),
  stargrass: (r) =>
    geo((g) => {
      for (let i = 0; i < 10; i++) {
        const x = r.range(-0.6, 0.6),
          z = r.range(-0.6, 0.6),
          h = r.range(0.35, 0.95);
        g.cone(0.03, h, { p: [x, h / 2, z], r: [r.range(-0.3, 0.3), 0, r.range(-0.3, 0.3)], c: '#241a3c', c2: '#6c50a4', seg: 3 });
        if (i % 3 === 0) g.sph(0.045, { p: [x, h, z], c: '#e0a850', glow: 0.9, d: 0 });
      }
    }),
  sprouts: (r) =>
    geo((g) => {
      // Curled fronds that grow where no sun is.
      for (let i = 0; i < 4; i++) {
        const x = r.range(-0.5, 0.5),
          z = r.range(-0.5, 0.5),
          h = r.range(0.4, 0.9),
          a = r() * TAU;
        g.loft(
          [
            [x, 0, z, 0.05],
            [x, h * 0.7, z, 0.04],
            [x + cos(a) * 0.18, h, z + sin(a) * 0.18, 0.04],
            [x + cos(a) * 0.32, h * 0.8, z + sin(a) * 0.32, 0.03],
            [x + cos(a) * 0.2, h * 0.68, z + sin(a) * 0.2, 0.02],
          ],
          { c: '#2c1c48', c2: '#8458b8', seg: 4 },
        );
      }
    }),

  // Ruins --------------------------------------------------------------------------
  ruinwall: (r, P) =>
    geo((g) => {
      const a = r.range(0.4, 2.4),
        b = r.range(0.4, 2.4),
        k = r() * 9;
      blocks(g, r, -1.9, 1.9, (x) => a + ((b - a) * (x + 1.9)) / 3.8 + sin(x * 3 + k) * 0.3, P);
      for (let i = 0; i < 4; i++) g.rock(r.range(0.16, 0.34), { p: [r.range(-2, 2), 0.05, r.range(0.4, 1)], c: P.st, c2: P.st2 });
    }),
  ruinwindow: (r, P) =>
    geo((g) => {
      const k = r() * 9;
      blocks(g, r, -1.9, 1.9, (x) => 2.9 - Math.abs(x) * 0.45 + sin(x * 4 + k) * 0.25, P, {
        hole: (x, y) => Math.abs(x) < 0.55 && y > 0.8 && y < 2.3,
      });
      g.box(1.5, 0.16, 0.8, { p: [0, 0.82, 0], c: P.st2 }).box(0.07, 1.5, 0.07, { p: [0, 1.6, 0], c: P.wd2 });
    }),
  ruincorner: (r, P) =>
    geo((g) => {
      const k = r() * 9;
      blocks(g, r, -0.25, 3, (x) => 2.8 - x * 0.75 + sin(x * 3 + k) * 0.25, P);
      // The other half of the corner, turned by hand.
      for (let y = 0, n = 0; n < 7; y += 0.46, n++)
        for (let z = 0.35 + (n % 2 ? 0.3 : 0); z < 3; z += 0.74)
          if (y < 2.7 - z * 0.7) g.box(0.55, 0.44, 0.7, { p: [0, y + 0.15, z], r: [0, r.range(-0.04, 0.04), 0], c: P.st, c2: P.st2, v: 0.4 });
    }),
  arch: (r, P) =>
    geo((g) => {
      const top = 3.3;
      g.mirror((m) => {
        for (let i = 0; i < 6; i++)
          g.box(0.95 - i * 0.02, 0.54, 0.95, { p: [m * 2.3, 0.2 + i * 0.55, 0], r: [0, r.range(-0.06, 0.06), 0], c: P.st, c2: P.st2, v: 0.35 });
        g.box(1.2, 0.3, 1.2, { p: [m * 2.3, 0.1, 0], c: P.st2 }).box(1.15, 0.22, 1.15, { p: [m * 2.3, top, 0], c: P.st2 });
      });
      for (let i = 0; i < 9; i++) {
        const a = (i / 8) * PI;
        if (i === 6 || (i === 5 && r() < 0.5)) continue; // a stone has fallen
        g.box(0.6, 0.82, 0.85, {
          p: [cos(a) * 2.25, top + 0.2 + sin(a) * 1.5, 0],
          r: [0, 0, a - PI / 2 + (r() - 0.5) * 0.1],
          c: P.st,
          c2: P.st2,
          v: 0.35,
        });
        if (i > 1 && i < 6) g.box(0.6, 0.12, 0.9, { p: [cos(a) * 2.7, top + 0.24 + sin(a) * 1.95, 0], r: [0, 0, a - PI / 2], c: P.cap, j: 0.05 });
      }
      g.rock(0.4, { p: [1.3, 0.15, 0.9], c: P.st, c2: P.st2 });
      rune(g, r, -2.3, 1.2, 0.5, 0.7, P.lamp, 0.7);
      rune(g, r, 2.3, 1.2, 0.5, 0.7, P.lamp, 0.7);
    }),
  tower: (r, P) =>
    geo((g) => {
      // A round watchtower, broken open on one side.
      const k = r() * 9;
      for (let n = 0; n < 12; n++)
        for (let i = 0; i < 14; i++) {
          const a = ((i + (n % 2) / 2) / 14) * TAU,
            h = 3.6 + 2.2 * cos(a + 2.5) + sin(a * 5 + k) * 0.35;
          if (n * 0.5 > h || (n < 4 && Math.abs(a - PI / 2) < 0.34)) continue;
          g.box(0.86, 0.48, 0.55, { p: [cos(a) * 1.95, n * 0.5 + 0.18, sin(a) * 1.95], r: [0, PI / 2 - a, 0], c: P.st, c2: P.st2, v: 0.38 });
          if ((n + 1) * 0.5 > h) g.box(0.86, 0.1, 0.6, { p: [cos(a) * 1.95, n * 0.5 + 0.45, sin(a) * 1.95], r: [0, PI / 2 - a, 0], c: P.cap });
        }
      for (let i = 0; i < 4; i++) g.box(0.14, 0.14, 3.6, { p: [-0.9 + i * 0.6, 2.4, 0], r: [r.range(-0.12, 0.12), 0, 0], c: P.wd, c2: P.wd2 });
      for (let i = 0; i < 9; i++) g.rock(r.range(0.2, 0.5), { p: [r.range(-1.8, 1.8), 0.1, r.range(1.9, 3.3)], c: P.st, c2: P.st2 });
    }),
  column: (r, P) =>
    geo((g) => {
      const n = r.int(2, 5);
      g.box(1.2, 0.3, 1.2, { p: [0, 0.12, 0], c: P.st, c2: P.st2 });
      for (let i = 0; i < n; i++)
        g.cyl(0.42, 0.44, 0.72, { p: [r.range(-0.04, 0.04) * i, 0.62 + i * 0.72, 0], r: [0, r(), 0], c: P.st, c2: P.st2, seg: 9, v: 0.25 });
      if (n > 4) g.box(1.15, 0.3, 1.15, { p: [0, 0.4 + n * 0.72, 0], c: P.st2 });
      else g.sph(0.4, { p: [0, 0.3 + n * 0.72, 0], s: [1, 0.25, 1], c: P.cap });
    }),
  fallencolumn: (r, P) =>
    geo((g) => {
      for (let i = 0; i < 4; i++)
        g.cyl(0.42, 0.42, 0.8, {
          p: [-1.5 + i * 0.95 + (i > 2 ? 0.25 : 0), 0.34, i > 2 ? 0.3 : 0],
          r: [i, i > 2 ? 0.5 : 0, PI / 2],
          c: P.st,
          c2: P.st2,
          seg: 9,
          v: 0.25,
        });
      g.box(1, 0.95, 0.3, { p: [2.4, 0.36, 0.1], r: [0.2, 1.2, 0.3], c: P.st2 }).sph(0.4, { p: [-0.6, 0.72, 0], s: [2, 0.25, 0.8], c: P.cap });
    }),
  statue: (r, P) =>
    geo((g) => {
      // A hooded watcher that leans on a sword.
      g.box(1.4, 0.5, 1.4, { p: [0, 0.2, 0], c: P.st, c2: P.st2 }).box(1.15, 0.2, 1.15, { p: [0, 0.54, 0], c: P.st2 });
      const f = new T.Matrix4().makeTranslation(0, 0.6, 0),
        i0 = g.P.length;
      figureStone(g, P, 2.7);
      g.mirror((m) =>
        g.loft(
          [
            [m * 0.36, 1.95, 0, 0.15],
            [m * 0.42, 1.55, 0.28, 0.12],
            [m * 0.08, 1.4, 0.5, 0.09],
          ],
          { c: P.st, c2: P.st2, seg: 5 },
        ),
      );
      g.box(0.14, 1.4, 0.06, { p: [0, 0.75, 0.54], c: P.st2 })
        .box(0.56, 0.1, 0.1, { p: [0, 1.42, 0.54], c: P.st2 })
        .box(0.09, 0.3, 0.09, { p: [0, 1.6, 0.54], c: P.st });
      if (r() < 0.6) g.sph(0.35, { p: [0, 2.05, -0.1], s: [1.5, 0.3, 1], c: P.cap });
      const v = new T.Vector3();
      for (let i = i0; i < g.P.length; i += 3) {
        v.set(g.P[i], g.P[i + 1], g.P[i + 2]).applyMatrix4(f);
        g.P[i + 1] = v.y;
      }
    }),
  brokenstatue: (r, P) =>
    geo((g) => {
      g.box(1.4, 0.5, 1.4, { p: [0, 0.2, 0], c: P.st, c2: P.st2 })
        .cyl(0.42, 0.62, 1.1, { p: [0, 0.95, 0], c: P.st, c2: P.st2, seg: 7, j: 0.1 })
        .sph(0.42, { p: [1.5, 0.3, 0.7], s: [0.9, 1, 1], c: P.st, c2: P.st2 })
        .box(0.4, 0.14, 0.1, { p: [1.62, 0.38, 1.06], r: [0, 0.3, 0.2], c: '#0c0e0e' })
        .box(0.12, 1.5, 0.06, { p: [-1.1, 0.1, 0.9], r: [1.5, 0.6, 0], c: P.st2 })
        .sph(0.4, { p: [0, 1.5, 0], s: [1, 0.25, 1], c: P.cap });
      for (let i = 0; i < 5; i++) g.rock(r.range(0.12, 0.3), { p: [r.range(-1.5, 1.8), 0.05, r.range(0.6, 1.6)], c: P.st, c2: P.st2 });
    }),
  runestone: (r, P) =>
    geo((g) => {
      const h = r.range(1.9, 2.6);
      g.box(1.05, h, 0.42, { p: [0, h / 2 - 0.1, 0], r: [r.range(-0.06, 0.02), 0, r.range(-0.07, 0.07)], taper: 0.68, c: P.st, c2: P.st2, j: 0.09 });
      for (let i = 0; i < 3; i++) rune(g, r, r.range(-0.05, 0.05), 0.35 + i * 0.52, 0.21 - i * 0.02, 0.4, P.lamp, 0.8);
      g.sph(0.5, { p: [0, h - 0.12, 0], s: [0.8, 0.22, 0.6], c: P.cap });
      for (let i = 0; i < 5; i++) g.rock(0.2, { p: [cos(i * 1.3) * 0.75, 0, sin(i * 1.3) * 0.55], c: P.st, c2: P.st2 });
    }),
  menhir: (r, P) =>
    geo((g) => {
      const h = r.range(1.6, 2.9);
      g.box(0.95, h, 0.6, { p: [0, h / 2 - 0.15, 0], r: [r.range(-0.12, 0.12), 0, r.range(-0.1, 0.1)], taper: 0.7, c: P.st, c2: P.st2, j: 0.16 }).sph(
        0.42,
        { p: [0, h - 0.2, 0], s: [1, 0.25, 0.8], c: P.cap },
      );
    }),
  cairn: (r, P) =>
    geo((g) => {
      let y = 0;
      for (let i = 0; i < 6; i++) {
        const s = 0.62 - i * 0.09;
        g.rock(s, { p: [r.range(-0.07, 0.07), y + s * 0.3, r.range(-0.07, 0.07)], s: [1, 0.55, 1], r: [0, r() * 3, 0], c: P.st, c2: P.st2 });
        y += s * 0.72;
      }
      for (let i = 0; i < 5; i++) g.rock(0.24, { p: [cos(i * 1.26) * 0.75, 0.02, sin(i * 1.26) * 0.75], c: P.st, c2: P.st2 });
    }),
  well: (r, P) =>
    geo((g) => {
      for (let n = 0; n < 2; n++)
        for (let i = 0; i < 11; i++) {
          const a = ((i + n / 2) / 11) * TAU;
          g.box(0.55, 0.42, 0.36, { p: [cos(a) * 0.95, 0.16 + n * 0.42, sin(a) * 0.95], r: [0, PI / 2 - a, 0], c: P.st, c2: P.st2, v: 0.35 });
        }
      g.cyl(0.82, 0.82, 0.05, { p: [0, 0.42, 0], c: '#2c5c70', glow: 0.35, seg: 11 });
      g.mirror((m) => g.box(0.13, 2.1, 0.13, { p: [m * 1.05, 1.2, 0], c: P.wd, c2: P.wd2 }));
      g.cyl(0.08, 0.08, 2.2, { p: [0, 1.9, 0], r: [0, 0, PI / 2], c: P.wd2, seg: 6 })
        .box(0.03, 0.7, 0.03, { p: [0.15, 1.55, 0], c: '#7c6c50' })
        .cyl(0.17, 0.13, 0.26, { p: [0.15, 1.12, 0], c: P.wd2, seg: 7 });
      g.mirror((m) => g.box(2.7, 0.08, 0.95, { p: [0, 2.45, m * 0.38], r: [m * 0.62, 0, 0], c: P.wd, c2: P.wd2, v: 0.3 }));
      g.box(2.7, 0.08, 0.3, { p: [0, 2.72, 0], c: P.cap });
    }),
  hut: (r, P) =>
    geo((g) => {
      // What the fire left of a house: posts, a hearth and half a roof.
      blocks(g, r, -2.2, 2.2, (x) => 0.7 + sin(x * 2.4) * 0.35, P, { z: -1.8 });
      for (const [x, z, h] of [
        [-2.1, -1.7, 2.6],
        [2.1, -1.7, 2.1],
        [-2.1, 1.7, 2.5],
        [2.1, 1.7, 1.1],
        [0, -1.7, 3.4],
      ])
        g.box(0.24, h, 0.24, { p: [x, h / 2, z], r: [r.range(-0.05, 0.05), 0, r.range(-0.05, 0.05)], c: P.wd, c2: P.wd2 });
      g.box(0.18, 0.18, 3.7, { p: [-2.1, 2.5, 0], c: P.wd, c2: P.wd2 });
      for (let i = 0; i < 5; i++) g.box(1.9, 0.1, 0.12, { p: [-1.2, 2.85, -1.6 + i * 0.75], r: [0, 0, 0.42], c: P.wd2 });
      for (let i = 0; i < 3; i++) g.box(1.8, 0.07, 0.62, { p: [-1.25, 2.95, -1.45 + i * 0.68], r: [0, 0, 0.42], c: P.cap, v: 0.3 });
      // Hearth and chimney.
      for (let i = 0; i < 6; i++) g.box(0.9 - i * 0.06, 0.5, 0.8 - i * 0.05, { p: [1.3, 0.2 + i * 0.5, -1.35], c: P.st, c2: P.st2, v: 0.35 });
      g.box(0.5, 0.42, 0.1, { p: [1.3, 0.32, -0.93], c: '#080606' });
      g.box(1.7, 0.1, 0.16, { p: [0.4, 0.12, 0.9], r: [0, 0.7, 0.05], c: P.wd2 }).box(1.4, 0.1, 0.16, {
        p: [1, 0.12, 0.4],
        r: [0, -0.5, 0.1],
        c: P.wd2,
      });
    }),
  chapel: (r, P) =>
    geo((g) => {
      // A small stave shrine with stacked roofs.
      g.box(2.6, 0.3, 2.6, { p: [0, 0.1, 0], c: P.st, c2: P.st2 }).box(1.7, 1.7, 1.7, { p: [0, 1.05, 0], c: P.wd, c2: P.wd2, v: 0.35 });
      for (const [x, z] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        g.box(0.16, 1.7, 0.16, { p: [x, 1.05, z], c: P.wd2 });
      g.cone(2.05, 1.1, { p: [0, 2.3, 0], r: [0, PI / 4, 0], c: P.wd2, c2: P.wd, seg: 4 })
        .box(0.95, 0.7, 0.95, { p: [0, 2.8, 0], c: P.wd, c2: P.wd2 })
        .cone(1.25, 1.5, { p: [0, 3.7, 0], r: [0, PI / 4, 0], c: P.wd2, c2: P.wd, seg: 4 })
        .box(0.05, 0.7, 0.05, { p: [0, 4.6, 0], c: P.trim });
      g.box(0.62, 1.1, 0.08, { p: [0, 0.78, 0.87], c: '#0c0a08' }).box(0.3, 0.3, 0.06, {
        p: [0, 1.66, 0.87],
        r: [0, 0, PI / 4],
        c: P.lamp,
        glow: 0.8,
      });
      g.mirror((m) =>
        g.loft(
          [
            [m * 1.05, 2.05, 1.05, 0.09],
            [m * 1.4, 2.25, 1.4, 0.07],
            [m * 1.5, 2.6, 1.5, 0.03],
          ],
          { c: P.trim, seg: 4 },
        ),
      );
    }),
  totem: (r, P) =>
    geo((g) => {
      const h = 3;
      g.cyl(0.22, 0.28, h, { p: [0, h / 2, 0], c: P.wd, c2: P.wd2, seg: 7 });
      for (let i = 0; i < 3; i++) {
        const y = 0.75 + i * 0.85;
        g.box(0.56, 0.6, 0.52, { p: [0, y, 0.04], c: P.wd, c2: P.wd2, v: 0.3 })
          .box(0.6, 0.1, 0.62, { p: [0, y + 0.2, 0.05], c: P.trim })
          .box(0.3, 0.09, 0.08, { p: [0, y - 0.18, 0.31], c: '#0c0a08' });
        g.mirror((m) => g.box(0.09, 0.09, 0.07, { p: [m * 0.13, y + 0.06, 0.31], c: i === 2 ? P.lamp : '#c0b490', glow: i === 2 ? 0.9 : 0 }));
      }
      g.mirror((m) =>
        g.loft(
          [
            [m * 0.2, h - 0.1, 0, 0.09],
            [m * 0.6, h + 0.12, 0, 0.07],
            [m * 0.72, h + 0.55, 0, 0.02],
          ],
          { c: '#8c8268', c2: '#bcb094', seg: 5 },
        ),
      );
    }),

  // The road -----------------------------------------------------------------------------
  wagon: (r, P) =>
    geo((g) => {
      // A covered wagon.
      g.box(3, 0.16, 1.45, { p: [0, 0.86, 0], c: P.wd, c2: P.wd2 });
      g.mirror((m) => {
        g.box(3, 0.5, 0.08, { p: [0, 1.16, m * 0.74], c: P.wd, c2: P.wd2, v: 0.3 }).box(3.05, 0.07, 0.11, { p: [0, 1.42, m * 0.75], c: P.trim });
        for (const x of [-1, 1]) wheel(g, x, 0.55, m * 0.88, 0.56, P);
      });
      g.cyl(0.86, 0.86, 2.7, { p: [0, 1.5, 0], r: [0, 0, PI / 2], s: [1.12, 1, 0.94], c: P.cl, c2: P.cl2, seg: 10, v: 0.25 });
      for (const x of [-1.2, -0.4, 0.4, 1.2])
        g.tor(0.9, 0.045, { p: [x, 1.5, 0], r: [0, PI / 2, 0], s: [0.94, 1.12, 1], c: P.wd2, seg: 12, ts: 4, arc: PI });
      g.cyl(0.62, 0.62, 0.06, { p: [1.37, 1.55, 0], r: [0, 0, PI / 2], c: '#0a0706', seg: 10 });
      g.box(1.7, 0.1, 0.1, { p: [2.3, 0.62, 0], r: [0, 0, -0.28], c: P.wd2 });
      lantern(g, 1.62, 1.75, 0.78, P);
    }),
  vardo: (r, P) =>
    geo((g) => {
      // The painted house of a wandering trader.
      g.box(3.1, 0.18, 1.6, { p: [0, 0.92, 0], c: P.wd, c2: P.wd2 }).box(2.7, 1.45, 1.6, { p: [0, 1.7, 0], c: P.cl, c2: P.cl2, v: 0.18 });
      g.mirror((m) => {
        for (const x of [-0.95, 0.95]) wheel(g, x, 0.56, m * 0.95, 0.57, P);
        for (const x of [-1.32, -0.45, 0.45, 1.32]) g.box(0.1, 1.5, 0.08, { p: [x, 1.7, m * 0.82], c: P.trim });
        g.box(2.75, 0.1, 0.08, { p: [0, 1.15, m * 0.83], c: P.trim }).box(2.75, 0.1, 0.08, { p: [0, 2.35, m * 0.83], c: P.trim });
        g.box(0.5, 0.55, 0.06, { p: [0, 1.8, m * 0.82], c: P.lamp, glow: 0.9 }).box(0.5, 0.05, 0.08, { p: [0, 1.8, m * 0.84], c: P.wd });
        g.box(0.05, 0.55, 0.08, { p: [0, 1.8, m * 0.84], c: P.wd })
          .box(0.18, 0.62, 0.06, { p: [-0.36, 1.8, m * 0.86], c: P.wd2 })
          .box(0.18, 0.62, 0.06, { p: [0.36, 1.8, m * 0.86], c: P.wd2 });
      });
      g.cyl(1.02, 1.02, 3.1, { p: [0, 2.36, 0], r: [0, 0, PI / 2], s: [0.5, 1, 0.95], c: P.wd, c2: P.wd2, seg: 10 });
      g.cyl(0.09, 0.09, 0.8, { p: [-0.8, 3.1, 0.3], c: '#24262a', seg: 6 }).cone(0.17, 0.16, { p: [-0.8, 3.55, 0.3], c: '#24262a', seg: 6 });
      g.box(0.07, 1.2, 0.72, { p: [1.36, 1.6, 0], c: P.wd2 })
        .box(0.5, 0.08, 0.7, { p: [1.6, 0.7, 0], c: P.wd2 })
        .box(0.5, 0.08, 0.7, { p: [1.85, 0.4, 0], c: P.wd2 });
      lantern(g, 1.55, 2.05, 0.6, P);
      for (let i = 0; i < 4; i++) g.box(0.2, 0.24, 0.03, { p: [-1 + i * 0.66, 2.18, 0.98], r: [0.1, 0, 0], c: i % 2 ? P.trim : P.cl2 });
    }),
  wreck: (r, P) =>
    geo((g) => {
      // A wagon on its side, its canvas torn open.
      g.box(3, 1.45, 0.16, { p: [0, 0.75, 0], r: [-0.16, 0, 0.05], c: P.wd, c2: P.wd2, v: 0.3 }).box(3, 0.1, 0.6, {
        p: [0, 1.42, 0.25],
        r: [0.2, 0, 0.05],
        c: P.wd2,
      });
      wheel(g, -1, 1.2, -0.45, 0.55, P, [0, 0, 0.3]);
      wheel(g, 1, 0.6, -0.45, 0.55, P);
      wheel(g, 2.1, 0.08, 1.2, 0.55, P, [PI / 2, 0, 0]);
      for (const x of [-1.2, -0.4, 0.4]) g.tor(0.8, 0.045, { p: [x, 0.7, 0.15], r: [0, -PI / 2, 0], c: P.wd2, seg: 12, ts: 4, arc: PI });
      for (let i = 0; i < 4; i++)
        g.box(r.range(0.6, 1), 0.03, r.range(0.5, 0.9), {
          p: [-1.1 + i * 0.5, 0.06 + r() * 0.4, 1 + r() * 0.3],
          r: [r.range(-0.3, 0.5), r(), r.range(-0.2, 0.2)],
          c: P.cl,
          c2: P.cl2,
        });
      g.box(1.7, 0.1, 0.1, { p: [2.2, 0.15, -0.3], r: [0, 0.5, 0], c: P.wd2 });
      crateAt(g, -0.7, 0, 1.6, 0.5, 0.4, P);
      crateAt(g, 0.5, 0, 1.9, 0.42, 1, P);
      barrelAt(g, 1.2, 0, 1.4, 0.9, P, 0.5);
    }),
  cart: (r, P) =>
    geo((g) => {
      // Two wheels, tipped onto its shafts.
      g.box(1.9, 0.1, 1.1, { p: [0, 0.72, 0], r: [0, 0, -0.24], c: P.wd, c2: P.wd2, v: 0.3 });
      g.mirror((m) => {
        g.box(1.9, 0.34, 0.07, { p: [0.04, 0.92, m * 0.55], r: [0, 0, -0.24], c: P.wd, c2: P.wd2 }).box(1.7, 0.08, 0.08, {
          p: [1.6, 0.28, m * 0.42],
          r: [0, 0, -0.24],
          c: P.wd2,
        });
        wheel(g, -0.2, 0.52, m * 0.72, 0.53, P);
      });
      for (let i = 0; i < 4; i++)
        g.sph(0.28, { p: [r.range(-0.6, 0.5), 1, r.range(-0.3, 0.3)], s: [1.1, 0.8, 0.9], c: '#4c4430', c2: '#84765a', j: 0.05 });
    }),
  cagewagon: (r, P) =>
    geo((g) => {
      // Iron bars on wheels. Whatever was inside has left.
      g.box(2.8, 0.2, 1.6, { p: [0, 0.86, 0], c: '#2c2a2c', c2: '#5c5658' }).box(2.8, 0.16, 1.6, { p: [0, 2.5, 0], c: '#2c2a2c', c2: '#706868' });
      g.mirror((m) => {
        for (const x of [-0.95, 0.95]) wheel(g, x, 0.55, m * 0.95, 0.56, P);
        for (let i = 0; i < 8; i++) {
          const x = -1.33 + i * 0.38,
            out = m > 0 && (i === 3 || i === 4);
          g.cyl(0.04, 0.04, 1.6, {
            p: [x + (out ? (i - 3.5) * 0.4 : 0), 1.7, m * 0.76 + (out ? 0.16 : 0)],
            r: [out ? 0.25 : 0, 0, out ? (i - 3.5) * 0.4 : 0],
            c: '#3c3c42',
            c2: '#6c6460',
            seg: 5,
          });
        }
      });
      for (let i = 0; i < 4; i++)
        g.mirror((m) => g.cyl(0.04, 0.04, 1.6, { p: [m * 1.33, 1.7, -0.6 + i * 0.4], c: '#3c3c42', c2: '#6c6460', seg: 5 }));
      for (let i = 0; i < 5; i++) g.sph(0.02 + r() * 0.05, { p: [r.range(-1, 1), 1, r.range(-0.6, 0.6)], c: '#ff6020', glow: 1.2, d: 0 });
      g.box(1.7, 0.1, 0.1, { p: [2.2, 0.62, 0], r: [0, 0, -0.28], c: P.wd2 });
      lantern(g, 1.55, 1.9, 0.8, P);
    }),
  sled: (r, P) =>
    geo((g) => {
      g.mirror((m) =>
        g
          .loft(
            [
              [-1.6, 0.1, m * 0.55, 0.07],
              [1.3, 0.1, m * 0.55, 0.07],
              [1.8, 0.35, m * 0.55, 0.06],
              [1.75, 0.8, m * 0.5, 0.05],
            ],
            { c: P.wd, c2: P.wd2, seg: 4 },
          )
          .box(2.8, 0.3, 0.07, { p: [-0.1, 0.72, m * 0.6], c: P.wd2 }),
      );
      for (const x of [-1.2, 0, 1.1]) g.box(0.1, 0.4, 1.1, { p: [x, 0.35, 0], c: P.wd });
      g.box(2.9, 0.1, 1.2, { p: [-0.1, 0.56, 0], c: P.wd, c2: P.wd2, v: 0.3 });
      g.sph(0.62, { p: [-0.6, 1, 0], s: [1.2, 0.8, 0.85], c: P.cl, c2: P.cl2, j: 0.1 }).sph(0.45, {
        p: [0.4, 0.95, 0.05],
        s: [1, 0.8, 1],
        c: '#4c4438',
        c2: '#8c7c64',
        j: 0.08,
      });
      for (const x of [-0.95, -0.35, 0.4]) g.tor(0.56, 0.035, { p: [x, 0.85, 0], r: [0, PI / 2, 0], c: '#9c8c6c', seg: 10, ts: 4, arc: PI });
      g.sph(0.5, { p: [-0.6, 1.42, 0], s: [1.2, 0.25, 0.8], c: P.cap });
      lantern(g, -1.55, 1.45, 0.4, P).box(0.06, 0.9, 0.06, { p: [-1.55, 0.95, 0.55], c: P.wd2 });
    }),
  crates: (r, P) =>
    geo((g) => {
      crateAt(g, -0.35, 0, 0, 0.72, r.range(-0.3, 0.3), P);
      crateAt(g, 0.5, 0, 0.15, 0.55, r.range(-0.5, 0.5), P);
      crateAt(g, -0.25, 0.75, 0.02, 0.48, r() * 1.5, P);
      if (r() < 0.6) barrelAt(g, 0.35, 0, -0.65, 1, P);
    }),
  barrels: (r, P) =>
    geo((g) => {
      barrelAt(g, 0, 0, 0, 1.1, P);
      barrelAt(g, 0.65, 0, 0.2, 1, P);
      barrelAt(g, 0.1, 0, 0.75, 0.95, P, r.range(0.2, 1));
    }),
  sacks: (r) =>
    geo((g) => {
      for (const [x, y, z] of [
        [-0.3, 0.2, 0],
        [0.35, 0.2, 0.1],
        [0, 0.5, 0.05],
        [0.1, 0.18, 0.5],
      ])
        g.sph(0.33, { p: [x, y, z], s: [1.1, 0.75, 0.85], c: '#4a402c', c2: '#8a7a58', j: 0.06 }).cyl(0.06, 0.09, 0.12, {
          p: [x, y + 0.27, z],
          c: '#6c5c3c',
          seg: 5,
        });
    }),
  signpost: (r, P) =>
    geo((g) => {
      g.box(0.14, 2.2, 0.14, { p: [0, 1, 0], r: [0.04, 0, 0.05], c: P.wd, c2: P.wd2 });
      for (let i = 0; i < 3; i++) {
        const m = i % 2 ? -1 : 1;
        g.box(0.95, 0.24, 0.06, { p: [m * 0.38, 1.95 - i * 0.34, 0.09], r: [0, r.range(-0.3, 0.3), r.range(-0.12, 0.12)], c: P.wd2, v: 0.4 });
        rune(g, r, m * 0.35, 1.87 - i * 0.34, 0.14, 0.17, P.trim, 0.2);
      }
      g.rock(0.24, { p: [0.2, 0, 0.1], c: P.st, c2: P.st2 });
    }),
  lamppost: (r, P) =>
    geo((g) => {
      g.box(0.13, 2.6, 0.13, { p: [0, 1.2, 0], r: [r.range(-0.06, 0.06), 0, r.range(-0.06, 0.06)], c: P.wd, c2: P.wd2 })
        .box(0.8, 0.09, 0.09, { p: [0.3, 2.42, 0], c: P.wd2 })
        .box(0.5, 0.06, 0.06, { p: [0.22, 2.2, 0], r: [0, 0, 0.75], c: P.wd2 });
      g.box(0.025, 0.24, 0.025, { p: [0.62, 2.28, 0], c: '#6c6458' });
      lantern(g, 0.62, 2, 0, P, 1.15);
    }),
  milestone: (r, P) =>
    geo((g) => {
      g.box(0.5, 0.95, 0.32, { p: [0, 0.35, 0], r: [0.05, 0, r.range(-0.1, 0.1)], taper: 0.85, c: P.st, c2: P.st2, j: 0.05 }).sph(0.26, {
        p: [0, 0.8, 0],
        s: [1, 0.3, 0.7],
        c: P.cap,
      });
      rune(g, r, 0, 0.3, 0.17, 0.35, P.lamp, 0.5);
    }),
  fence: (r, P) =>
    geo((g) => {
      for (const x of [-1, 0, 1])
        g.box(0.13, r.range(0.8, 1.1), 0.13, { p: [x, 0.45, 0], r: [r.range(-0.1, 0.1), 0, r.range(-0.1, 0.1)], c: P.wd, c2: P.wd2 });
      g.box(2.1, 0.09, 0.07, { p: [0, 0.72, 0.06], r: [0, 0, r.range(-0.06, 0.06)], c: P.wd2 });
      g.box(1.2, 0.09, 0.07, { p: [-0.45, 0.4, 0.06], r: [0, 0, r.range(-0.14, 0.14)], c: P.wd2 });
    }),
  ironfence: () =>
    geo((g) => {
      for (let i = 0; i < 6; i++)
        g.box(0.06, 1.15, 0.06, { p: [-0.88 + i * 0.35, 0.55, 0], c: '#1c2220', c2: '#48524c' }).cone(0.08, 0.2, {
          p: [-0.88 + i * 0.35, 1.2, 0],
          c: '#5c665e',
          seg: 4,
        });
      g.box(2, 0.07, 0.07, { p: [0, 0.95, 0], c: '#3c4640' }).box(2, 0.07, 0.07, { p: [0, 0.22, 0], c: '#3c4640' });
    }),
  bridge: (r, P) =>
    geo((g) => {
      // Runs along z. Flat, as feet walk on the ground under it.
      for (let i = 0; i < 13; i++)
        g.box(2.7 * r.range(0.95, 1.03), 0.07, 0.34, {
          p: [r.range(-0.04, 0.04), 0.03, -2.4 + i * 0.4],
          r: [0, r.range(-0.04, 0.04), 0],
          c: P.wd2,
          v: 0.5,
        });
      g.mirror((m) => {
        for (const z of [-2.3, 0, 2.3])
          g.box(0.18, 1.15, 0.18, { p: [m * 1.42, 0.45, z], c: P.wd, c2: P.wd2 }).sph(0.12, { p: [m * 1.42, 1.06, z], c: P.trim, d: 0 });
        g.loft(
          [
            [m * 1.42, 0.95, -2.3, 0.05],
            [m * 1.42, 0.72, -1.15, 0.05],
            [m * 1.42, 0.95, 0, 0.05],
            [m * 1.42, 0.72, 1.15, 0.05],
            [m * 1.42, 0.95, 2.3, 0.05],
          ],
          { c: '#6c5c40', seg: 4 },
        );
      });
    }),
  boat: (r, P) =>
    geo((g) => {
      g.mirror((m) => {
        for (let k = 0; k < 3; k++)
          g.loft(
            [
              [-1.7, 0.35 + k * 0.14, 0, 0.05],
              [-0.8, 0.15 + k * 0.17, m * (0.42 + k * 0.08), 0.08],
              [0.6, 0.15 + k * 0.17, m * (0.42 + k * 0.08), 0.08],
              [1.7, 0.4 + k * 0.16, 0, 0.05],
            ],
            { c: P.wd, c2: P.wd2, seg: 4 },
          );
      });
      g.box(2.6, 0.08, 0.8, { p: [0, 0.12, 0], c: P.wd })
        .box(0.3, 0.07, 0.95, { p: [-0.4, 0.42, 0], c: P.wd2 })
        .box(2.2, 0.06, 0.09, { p: [0.2, 0.56, 0.2], r: [0, 0.35, 0.1], c: P.wd2 });
    }),
  tornTent: (r, P) =>
    geo((g) => {
      g.mirror((m) => {
        g.box(0.09, 2.3, 0.09, { p: [m * 0.45, 0.95, 1.2], r: [0, 0, m * 0.45], c: P.wd2 }).box(0.09, 2.3, 0.09, {
          p: [m * 0.45, 0.95, -1.2],
          r: [0, 0, m * 0.45],
          c: P.wd2,
        });
      });
      g.box(0.07, 0.07, 2.9, { p: [0, 1.9, 0], c: P.wd2 })
        .box(0.05, 1.95, 2.5, { p: [-0.52, 0.98, 0], r: [0, 0, -0.5], c: P.cl, c2: P.cl2, v: 0.25 })
        .box(0.05, 1.95, 1.1, { p: [0.52, 0.98, -0.7], r: [0, 0, 0.5], c: P.cl, c2: P.cl2, v: 0.25 })
        .box(0.05, 0.9, 0.8, { p: [0.9, 0.25, 0.7], r: [0.2, 0, 1.2], c: P.cl2 });
      g.box(0.8, 0.12, 1.7, { p: [-0.1, 0.06, 0], c: '#3c3428', c2: '#6c5c44' }).box(0.6, 0.16, 0.34, { p: [-0.1, 0.16, -0.7], c: '#7c7058' });
    }),
  campfire: (r) =>
    geo((g) => {
      for (let i = 0; i < 8; i++) g.rock(0.17, { p: [cos(i * 0.785) * 0.6, 0.04, sin(i * 0.785) * 0.6], c: '#26282a', c2: '#565a5c' });
      for (let i = 0; i < 4; i++)
        g.cyl(0.07, 0.08, 0.95, { p: [0, 0.14, 0], r: [PI / 2 - 0.15, 0, i * 0.8 + r() * 0.2], c: '#140e0a', c2: '#3a2a20', seg: 5 });
      g.sph(0.3, { p: [0, 0.03, 0], s: [1.2, 0.3, 1.2], c: '#1c1816', j: 0.1 });
    }),
  bedroll: (r, P) =>
    geo((g) =>
      g
        .box(0.75, 0.1, 1.7, { p: [0, 0.05, 0], c: P.cl, c2: P.cl2 })
        .cyl(0.15, 0.15, 0.75, { p: [0, 0.16, -0.75], r: [0, 0, PI / 2], c: '#6c6048', seg: 7 })
        .box(0.78, 0.04, 0.8, { p: [0, 0.12, 0.4], r: [0, 0.06, 0], c: '#5c4c38' }),
    ),
  oxbones: () =>
    geo((g) => {
      // The animal that pulled the wagon.
      g.loft(
        [
          [-1, 0.4, 0, 0.09],
          [0, 0.62, 0, 0.1],
          [0.9, 0.42, 0, 0.08],
        ],
        { c: '#7c7258', c2: '#b0a488', seg: 5 },
      );
      for (let i = 0; i < 6; i++)
        g.mirror((m) =>
          g.loft(
            [
              [-0.7 + i * 0.25, 0.56, 0, 0.045],
              [-0.7 + i * 0.25, 0.5, m * 0.42, 0.045],
              [-0.65 + i * 0.25, 0.05, m * 0.42, 0.02],
            ],
            { c: '#8c8268', c2: '#b8ac90', seg: 4 },
          ),
        );
      g.box(0.5, 0.26, 0.28, { p: [1.3, 0.25, 0], r: [0, 0, -0.35], taper: 0.8, c: '#8c8268', c2: '#b8ac90' });
      g.mirror((m) =>
        g.loft(
          [
            [1.15, 0.4, m * 0.12, 0.06],
            [1.15, 0.5, m * 0.5, 0.05],
            [1.35, 0.72, m * 0.62, 0.015],
          ],
          { c: '#5c5442', c2: '#a89c80', seg: 5 },
        ),
      );
    }),

  // Great things that lie beside the way ----------------------------------------------------------
  longship: (r, P) =>
    geo((g) => {
      // Half sunk in the ground, with a dragon's head.
      g.mirror((m) => {
        for (let k = 0; k < 5; k++) {
          const w = 0.75 + k * 0.17,
            y = k * 0.26;
          g.loft(
            [
              [-4.2, 0.9 + y * 0.6, 0, 0.12],
              [-2.4, 0.1 + y, m * w * 0.85, 0.2],
              [0, y - 0.08, m * w, 0.21],
              [2.3, 0.1 + y, m * w * 0.85, 0.2],
              [4.1, 0.95 + y * 0.7, 0, 0.06],
            ],
            { c: P.wd, c2: k % 2 ? P.wd2 : P.wd, seg: 4, v: 0.3 },
          );
        }
        for (let i = 0; i < 5; i++)
          if (r() < 0.75)
            g.cyl(0.42, 0.42, 0.09, { p: [-2 + i, 1.2, m * 1.55], r: [PI / 2, 0, 0], c: i % 2 ? P.cl2 : P.trim, seg: 9 }).sph(0.11, {
              p: [-2 + i, 1.2, m * 1.62],
              c: '#7c7c80',
              d: 0,
            });
      });
      g.box(6, 0.1, 1.9, { p: [0, 0.35, 0], c: P.wd, c2: P.wd2, v: 0.4 });
      g.loft(
        [
          [4, 1.1, 0, 0.24],
          [4.7, 2.1, 0, 0.22],
          [4.6, 3, 0, 0.18],
          [5, 3.35, 0, 0.17],
          [5.6, 3.1, 0, 0.08],
        ],
        { c: P.wd, c2: P.wd2 },
      );
      g.mirror((m) =>
        g
          .box(0.09, 0.09, 0.05, { p: [5.1, 3.42, m * 0.15], c: P.lamp, glow: 1.2 })
          .cone(0.07, 0.4, { p: [4.75, 3.55, m * 0.1], r: [0, 0, 0.8], c: P.trim, seg: 4 }),
      );
      g.loft(
        [
          [-4.1, 1, 0, 0.18],
          [-4.9, 1.9, 0, 0.13],
          [-4.7, 2.7, 0, 0.08],
          [-4.3, 2.6, 0, 0.04],
        ],
        { c: P.wd, c2: P.wd2 },
      );
      g.cyl(0.12, 0.17, 2.5, { p: [0.3, 1.4, 0], r: [0.12, 0, 0.1], c: P.wd2, seg: 6 }).box(0.12, 0.12, 3, {
        p: [1.6, 0.6, 0.6],
        r: [0.25, 0.9, 0],
        c: P.wd2,
      });
      g.box(0.05, 1.3, 1.8, { p: [0.9, 0.9, 0.4], r: [0.2, 0.6, 0.6], c: P.cl, c2: P.cl2 });
      for (let i = 0; i < 8; i++)
        g.sph(r.range(0.4, 0.8), { p: [r.range(-3.6, 3.6), -0.05, r.pick([-1, 1]) * r.range(1.2, 1.8)], s: [1.4, 0.4, 1], c: P.cap, j: 0.15 });
    }),
  giant: (r, P) =>
    geo((g) => {
      // Ribs one can walk past, and a skull as large as a hut.
      const c = '#6c6450',
        c2 = '#aca084';
      g.loft(
        [
          [-3.6, 0.1, 0, 0.3],
          [-1.5, 0.5, 0, 0.34],
          [1, 0.45, 0, 0.3],
          [2.6, 0.2, 0, 0.22],
        ],
        { c, c2 },
      );
      for (let i = 0; i < 6; i++)
        g.mirror((m) => {
          const x = -3 + i * 0.85,
            h = 2.3 + sin(i * 0.7) * 0.8;
          if (r() < 0.14) return;
          g.loft(
            [
              [x, 0.4, 0, 0.17],
              [x, h * 0.62, m * 1.7, 0.16],
              [x + 0.12, h, m * 1.35, 0.12],
              [x + 0.25, h * 1.08, m * 0.5, 0.03],
            ],
            { c, c2, seg: 5 },
          );
        });
      g.sph(1.15, { p: [4.2, 0.85, 0], s: [1.15, 0.95, 0.95], c, c2, j: 0.08 }).box(1.1, 0.55, 1.2, { p: [5.2, 0.35, 0], c, c2, taper: 0.85 });
      g.mirror((m) =>
        g.sph(0.32, { p: [5.05, 1.05, m * 0.45], c: '#0c0a08' }).loft(
          [
            [4, 1.6, m * 0.7, 0.25],
            [4.2, 2.1, m * 1.5, 0.2],
            [5.1, 2.5, m * 1.8, 0.05],
          ],
          { c: '#4c4434', c2, seg: 6 },
        ),
      );
      for (let i = 0; i < 5; i++) g.box(0.12, 0.22, 0.12, { p: [5.72, 0.32, -0.42 + i * 0.21], c: c2 });
      for (let i = 0; i < 6; i++) g.sph(r.range(0.3, 0.6), { p: [r.range(-3.5, 3), 0, r.range(-1.4, 1.4)], s: [1.4, 0.35, 1], c: P.cap, j: 0.1 });
    }),
  greatsword: (r, P) =>
    geo((g) => {
      // A blade no man could lift, driven into the ground.
      const o = [0.12, 0, 0.16];
      g.box(1.05, 3.6, 0.2, { p: [-0.27, 1.6, 0.2], r: o, c: '#24282e', c2: '#6c747c' }).box(0.2, 3.4, 0.26, {
        p: [-0.27, 1.6, 0.2],
        r: o,
        c: '#ff7030',
        glow: 0.35,
      });
      g.box(2.7, 0.34, 0.42, { p: [-0.58, 3.5, 0.43], r: o, c: P.trim })
        .cyl(0.17, 0.17, 1.3, { p: [-0.71, 4.25, 0.52], r: o, c: P.cl, c2: P.cl2, seg: 7 })
        .sph(0.3, { p: [-0.83, 4.95, 0.6], c: P.trim, d: 1 });
      for (let i = 0; i < 9; i++)
        g.rock(r.range(0.25, 0.55), { p: [cos(i * 0.7) * r.range(0.8, 1.3), 0.05, sin(i * 0.7) * r.range(0.7, 1.2)], c: P.st, c2: P.st2 });
    }),
  mound: (r, P) =>
    geo((g) => {
      // A burial mound with a stone door.
      g.sph(2.7, { p: [0, -0.35, -0.6], s: [1.15, 0.72, 1], c: P.cap, c2: P.cap, j: 0.14, v: 0.5, d: 2 });
      g.mirror((m) => g.box(0.45, 1.7, 0.6, { p: [m * 0.75, 0.7, 2], r: [0, 0, -m * 0.05], c: P.st, c2: P.st2, j: 0.06 }));
      g.box(2.3, 0.45, 0.8, { p: [0, 1.7, 1.95], c: P.st, c2: P.st2, j: 0.06 })
        .box(1.05, 1.5, 0.14, { p: [0, 0.7, 1.95], c: '#0c0c0c' })
        .box(0.8, 1.35, 0.16, { p: [0.12, 0.62, 2.02], r: [0, 0, 0.08], c: P.st2, j: 0.04 });
      rune(g, r, 0.1, 0.4, 2.12, 0.6, P.lamp, 0.8);
      for (let i = 0; i < 9; i++) {
        const a = -0.2 + (i / 8) * (PI + 0.4);
        g.rock(0.36, { p: [cos(a) * 3, 0.05, -0.6 - sin(a) * 2.6], c: P.st, c2: P.st2 });
      }
    }),
  altar: (r, P) =>
    geo((g) => {
      g.box(2, 0.3, 1.3, { p: [0, 0.1, 0], c: P.st, c2: P.st2 })
        .box(1.4, 0.65, 0.8, { p: [0, 0.55, 0], c: P.st, c2: P.st2 })
        .box(1.8, 0.2, 1.05, { p: [0, 0.95, 0], c: P.st2, j: 0.03 });
      g.box(0.9, 0.04, 0.5, { p: [0, 1.06, 0], c: '#48080c' }).box(0.08, 0.7, 0.02, { p: [0.3, 0.68, 0.53], c: '#48080c' });
      g.mirror((m) => g.box(0.4, 1.9, 0.35, { p: [m * 1.4, 0.8, -0.35], r: [0, 0, m * 0.05], taper: 0.7, c: P.st, c2: P.st2, j: 0.05 }));
      rune(g, r, -1.4, 0.8, -0.16, 0.5, '#d02c34', 0.9);
      rune(g, r, 1.4, 0.8, -0.16, 0.5, '#d02c34', 0.9);
      skull(g, -0.6, 1.17, 0.1);
      for (const x of [-0.75, 0.7])
        g.cyl(0.05, 0.06, 0.2, { p: [x, 1.14, -0.25], c: '#a89c80', seg: 6 }).cone(0.03, 0.09, { p: [x, 1.29, -0.25], c: P.lamp, glow: 2, seg: 4 });
    }),

  // The Sunken Choir -------------------------------------------------------------------------------
  tomb: (r, P) =>
    geo((g) => {
      g.box(1.2, 0.22, 2.4, { p: [0, 0.06, 0], c: P.st }).box(0.95, 0.65, 2.1, { p: [0, 0.45, 0], c: P.st, c2: P.st2, v: 0.25 });
      const o = r() < 0.4 ? 0.28 : 0;
      g.box(1.1, 0.18, 2.25, { p: [o, 0.85, 0], r: [0, o * 0.6, 0], c: P.st2 });
      // The one who lies there, carved on the lid.
      g.box(0.5, 0.16, 1.2, { p: [o, 1, 0.2], r: [0, o * 0.6, 0], taper: 0.8, c: P.st, c2: P.st2 })
        .sph(0.18, { p: [o, 1.05, -0.65], c: P.st2 })
        .box(0.08, 0.08, 1, { p: [o, 1.12, 0.25], r: [0, o * 0.6, 0], c: P.trim });
    }),
  shelf: (r, P) =>
    geo((g) => {
      g.box(1.7, 2.3, 0.1, { p: [0, 1.1, -0.17], c: P.wd })
        .box(0.1, 2.3, 0.42, { p: [-0.85, 1.1, 0], c: P.wd2 })
        .box(0.1, 2.3, 0.42, { p: [0.85, 1.1, 0], c: P.wd2 });
      const cs = ['#4c2020', '#20403c', '#4c4428', '#2c2c44', '#5c5444'];
      for (let y = 0; y < 5; y++) {
        g.box(1.7, 0.07, 0.42, { p: [0, 0.12 + y * 0.52, 0], c: P.wd2 });
        if (y < 4)
          for (let x = -0.74; x < 0.7; ) {
            const w = r.range(0.07, 0.16),
              h = r.range(0.26, 0.42);
            if (r() < 0.8)
              g.box(w, h, 0.28, { p: [x + w / 2, 0.16 + y * 0.52 + h / 2, 0.02], r: [0, 0, r() < 0.12 ? 0.3 : 0], c: r.pick(cs), v: 0.4 });
            x += w + 0.01;
          }
      }
    }),
  pew: (r, P) =>
    geo((g) => {
      const k = r() < 0.35 ? 0.24 : 0;
      g.box(2.1, 0.1, 0.5, { p: [0, 0.45 - k * 0.6, 0.1], r: [0, 0, k], c: P.wd2, v: 0.3 }).box(2.1, 0.6, 0.09, {
        p: [0, 0.8 - k * 0.6, -0.16],
        r: [-0.1, 0, k],
        c: P.wd,
        c2: P.wd2,
      });
      g.mirror((m) => g.box(0.12, k && m < 0 ? 0.4 : 0.85, 0.6, { p: [m * 1, 0.38, 0], c: P.wd, c2: P.wd2 }));
    }),
  organ: (r, P) =>
    geo((g) => {
      // The voice of the choir.
      g.box(3.6, 1.2, 1.1, { p: [0, 0.6, 0], c: P.wd, c2: P.wd2, v: 0.25 })
        .box(1.5, 0.14, 0.55, { p: [0, 0.92, 0.75], c: '#a8a088' })
        .box(1.5, 0.05, 0.2, { p: [0, 1, 0.68], c: '#141210' });
      for (let i = 0; i < 13; i++) {
        const x = (i - 6) * 0.27,
          h = 1.5 + Math.abs(i - 6) * 0.24 + (i % 2) * 0.12;
        if (r() < 0.1) continue;
        g.cyl(0.11, 0.09, h, { p: [x, 1.2 + h / 2, 0], r: [0, 0, r() < 0.12 ? 0.12 : 0], c: '#3c463c', c2: '#8c9478', seg: 7 }).box(
          0.13,
          0.09,
          0.05,
          { p: [x, 1.55, 0.1], c: '#0c0e0c' },
        );
      }
      g.mirror((m) =>
        g.box(0.24, 3.4, 0.9, { p: [m * 1.85, 1.6, 0], c: P.wd, c2: P.wd2 }).cone(0.26, 0.6, { p: [m * 1.85, 3.55, 0], c: P.trim, seg: 4 }),
      );
    }),
  candelabra: (r, P) =>
    geo((g) => {
      g.cyl(0.05, 0.05, 1.6, { p: [0, 0.8, 0], c: '#3c3828', c2: P.trim, seg: 6 }).cone(0.32, 0.22, { p: [0, 0.1, 0], c: '#3c3828', seg: 7 });
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 0.24,
          y = 1.55 - Math.abs(i - 2) * 0.08;
        g.cyl(0.04, 0.045, 0.24, { p: [x, y + 0.14, 0], c: '#a8a084', seg: 5 }).cone(0.03, 0.1, {
          p: [x, y + 0.32, 0],
          c: P.lamp,
          glow: 2.4,
          seg: 4,
        });
      }
      g.tor(0.48, 0.03, { p: [0, 1.62, 0], r: [0, 0, PI], arc: PI, c: P.trim, ts: 4, seg: 8, s: [1, 0.5, 1] });
    }),
  chains: (r) =>
    geo((g) => {
      for (let k = 0; k < 3; k++) {
        const x = -0.6 + k * 0.6,
          n = r.int(5, 9);
        for (let i = 0; i < n; i++)
          g.tor(0.09, 0.024, {
            p: [x, 2.7 - i * 0.16, 0.05],
            r: [0, i % 2 ? PI / 2 : 0, 0],
            s: [0.7, 1, 1],
            c: '#2c3230',
            c2: '#5c645e',
            seg: 6,
            ts: 3,
          });
        if (k === 1) g.tor(0.16, 0.035, { p: [x, 2.6 - n * 0.16, 0.05], c: '#5c645e', seg: 8, ts: 4 });
      }
      g.box(1.7, 0.1, 0.14, { p: [0, 2.8, 0.02], c: '#2c3230' });
    }),
  banner: (r, P) =>
    geo((g) => {
      g.cyl(0.04, 0.04, 1.4, { p: [0, 2.7, 0.08], r: [0, 0, PI / 2], c: P.trim, seg: 5 });
      for (let i = 0; i < 5; i++) {
        const l = r.range(1.2, 1.9);
        g.box(0.235, l, 0.04, { p: [-0.48 + i * 0.24, 2.66 - l / 2, 0.08 + (i % 2) * 0.03], c: P.cl, c2: P.cl2, v: 0.25 });
      }
      rune(g, r, 0, 1.75, 0.14, 0.62, P.trim, 0.25);
    }),
  skulls: (r) =>
    geo((g) => {
      for (const [y, n, d] of [
        [0.1, 7, 0.42],
        [0.28, 5, 0.26],
        [0.46, 2, 0.1],
      ])
        for (let i = 0; i < n; i++) skull(g, cos((i / n) * TAU) * d, y, sin((i / n) * TAU) * d, 1, r() * TAU);
    }),
  bellfallen: (r, P) =>
    geo((g) =>
      g
        .cyl(0.42, 1.05, 1.5, { p: [0, 0.62, 0], r: [0.35, 0, 0.5], c: '#34402e', c2: '#7c8258', seg: 10, v: 0.25 })
        .tor(1.03, 0.09, { p: [0.33, 0.12, -0.2], r: [PI / 2 + 0.35, 0.5, 0], c: P.trim, seg: 12 })
        .tor(0.2, 0.06, { p: [-0.42, 1.42, 0.25], c: '#5c6448', seg: 8 })
        .rock(0.35, { p: [-0.9, 0.1, 0.7], c: P.st, c2: P.st2 })
        .rock(0.28, { p: [1.2, 0.08, 0.4], c: P.st, c2: P.st2 }),
    ),

  // The Cinder Reach -----------------------------------------------------------------------------------
  obsidian: (r) =>
    geo((g) => {
      for (let i = 0; i < 5; i++)
        g.cone(r.range(0.2, 0.42), r.range(1, 2.8), {
          p: [r.range(-0.5, 0.5), 0.7, r.range(-0.5, 0.5)],
          r: [r.range(-0.4, 0.4), r(), r.range(-0.4, 0.4)],
          c: '#0c0a10',
          c2: '#4c4258',
          seg: 4,
        });
      g.sph(0.35, { p: [0, 0.02, 0.4], s: [1.4, 0.2, 1], c: '#ff5a18', glow: 0.8 });
    }),
  ashheap: (r) =>
    geo((g) => {
      g.sph(r.range(0.8, 1.2), { p: [0, -0.1, 0], s: [1.2, 0.5, 1], c: '#2c2624', c2: '#5c524c', j: 0.18 });
      for (let i = 0; i < 4; i++)
        g.box(0.07, r.range(0.4, 0.8), 0.07, {
          p: [r.range(-0.6, 0.6), 0.4, r.range(-0.6, 0.6)],
          r: [r.range(-0.7, 0.7), 0, r.range(-0.7, 0.7)],
          c: '#0c0807',
          c2: '#241a16',
        });
      g.sph(0.09, { p: [0.3, 0.38, 0.4], c: '#ff5a18', glow: 1.3, d: 0 });
    }),
  furnace: (r, P) =>
    geo((g) => {
      // A giant's smelter, still warm.
      blocks(g, r, -1.3, 1.3, () => 1.6, P, { d: 2.2, hole: (x, y) => false });
      g.box(1.1, 0.95, 0.2, { p: [0, 0.6, 1.12], c: '#0c0807' }).box(0.8, 0.5, 0.22, { p: [0, 0.42, 1.14], c: '#ff5a18', glow: 0.9 });
      g.cyl(0.55, 0.95, 2.4, { p: [0, 3, -0.2], c: P.st, c2: P.st2, seg: 8, j: 0.06, v: 0.3 })
        .cyl(0.62, 0.55, 0.3, { p: [0, 4.2, -0.2], c: P.st2, seg: 8 })
        .cyl(0.42, 0.42, 0.05, { p: [0, 4.36, -0.2], c: '#c04414', glow: 0.7, seg: 8 });
      g.box(0.35, 0.18, 2, { p: [1.6, 0.35, 0.9], r: [0.1, 0.2, 0], c: '#201c1c', c2: '#4c4440' }).box(0.16, 0.1, 1.8, {
        p: [1.6, 0.44, 0.92],
        r: [0.1, 0.2, 0],
        c: '#ff6a20',
        glow: 0.7,
      });
      g.box(1.1, 0.5, 0.55, { p: [-1.9, 0.55, 0.9], r: [0, 0.4, 0], c: '#30302f', c2: '#6c6662' }).box(0.6, 0.45, 0.4, {
        p: [-1.9, 0.2, 0.9],
        r: [0, 0.4, 0],
        c: '#242222',
      });
    }),
  chainpost: (r) =>
    geo((g) => {
      // Chains as thick as an arm run out of the ground.
      g.box(0.6, 1.5, 0.6, { p: [0, 0.6, 0], r: [0, 0, 0.12], taper: 0.75, c: '#1c1816', c2: '#544a44' }).tor(0.32, 0.08, {
        p: [0, 1.2, 0.35],
        c: '#3c3634',
        seg: 9,
      });
      for (let i = 0; i < 9; i++)
        g.tor(0.22, 0.065, {
          p: [i * 0.27, 0.95 - i * 0.12 + (i > 6 ? 0.1 : 0), 0.45 + i * 0.1],
          r: [i % 2 ? PI / 2 : 0.2, 0.4, 0],
          s: [1.3, 0.8, 1],
          c: '#28221f',
          c2: '#5c504a',
          seg: 8,
          ts: 4,
        });
    }),
  dragon: (r, P) =>
    geo((g) => {
      // The last of the fire drakes, down to the bone.
      const c = '#6c5c50',
        c2 = '#cbbba4';
      g.loft(
        [
          [-5, 0.05, 1.6, 0.08],
          [-3.6, 0.2, 0.9, 0.18],
          [-1.8, 0.5, 0, 0.3],
          [0.6, 0.7, 0, 0.32],
          [2, 0.8, 0.4, 0.24],
          [3.2, 1.3, 1, 0.2],
          [4, 1.1, 1.7, 0.18],
        ],
        { c, c2 },
      );
      for (let i = 0; i < 6; i++)
        g.mirror(
          (m) =>
            r() < 0.9 &&
            g.loft(
              [
                [-1.8 + i * 0.5, 0.65, 0, 0.12],
                [-1.8 + i * 0.5, 1.4, m * 1, 0.11],
                [-1.6 + i * 0.5, 0.1, m * 1.25, 0.05],
              ],
              { c, c2, seg: 5 },
            ),
        );
      for (let i = 0; i < 9; i++)
        g.cone(0.1, 0.4, { p: [-3 + i * 0.55, 0.95 - Math.abs(i - 5) * 0.09, i < 3 ? 0.5 - i * 0.2 : 0.05], c: '#302822', c2, seg: 4 });
      g.box(1.3, 0.5, 0.75, { p: [4.7, 0.95, 2.1], r: [0, -0.55, -0.35], taper: 0.75, c, c2 }).box(1.1, 0.16, 0.6, {
        p: [4.75, 0.45, 2.15],
        r: [0, -0.55, -0.1],
        c,
        c2,
      });
      g.mirror((m) =>
        g.loft(
          [
            [4.2, 1.2, 1.8 + m * 0.3, 0.12],
            [3.5, 1.7, 1.4 + m * 0.5, 0.09],
            [3, 1.75, 1.1 + m * 0.65, 0.02],
          ],
          { c: '#241e1a', c2, seg: 5 },
        ),
      );
      // A wing, its fingers in the air.
      for (let i = 0; i < 4; i++)
        g.loft(
          [
            [0.4, 0.9, -0.3, 0.13],
            [0.6 - i * 0.5, 3, -1.9 - i * 0.3, 0.11],
            [0.2 - i * 1.15, 1.3 + (3 - i) * 0.4, -3.6 + i * 0.35, 0.03],
          ],
          { c, c2, seg: 5 },
        );
      g.box(1.6, 0.04, 1.3, { p: [-0.5, 1.9, -2.2], r: [0.9, 0.3, 0.2], c: '#3c1c14', c2: '#60301f' });
    }),

  // The Pale Reach -----------------------------------------------------------------------------------------
  icearch: (r) =>
    geo((g) => {
      const o = { c: '#3c6c94', c2: '#b8dcf0', glow: 0.12, seg: 6, j: 0.1 };
      g.loft(
        [
          [-2.4, -0.3, 0, 0.75],
          [-2.2, 1.6, 0.1, 0.52],
          [-1.2, 3.1, 0, 0.42],
          [0.2, 3.6, 0, 0.36],
          [1.5, 2.9, 0, 0.44],
          [2.3, 1.4, -0.1, 0.55],
          [2.5, -0.3, 0, 0.8],
        ],
        o,
      );
      for (let i = 0; i < 7; i++)
        g.cone(0.09, r.range(0.3, 0.8), {
          p: [-1.2 + i * 0.4, 2.95 + sin(i * 0.5) * 0.25, 0],
          r: [PI, 0, 0],
          c: '#a4d0ec',
          c2: '#e4f4ff',
          glow: 0.2,
          seg: 4,
        });
      g.sph(0.6, { p: [0.1, 3.9, 0], s: [2.2, 0.25, 0.7], c: '#d0e0ee', j: 0.1 });
    }),
  iceheld: (r) =>
    geo((g) => {
      // A warrior the winter kept.
      g.cyl(0.16, 0.24, 0.9, { p: [0, 0.6, 0], c: '#28303a', c2: '#404a56', seg: 6 })
        .sph(0.17, { p: [0, 1.25, 0], c: '#5c6c7c' })
        .cone(0.2, 0.24, { p: [0, 1.42, 0], c: '#4c4c50', seg: 6 })
        .box(0.06, 1.3, 0.05, { p: [0.36, 0.95, 0.12], r: [0, 0, -0.3], c: '#6c7480' });
      for (let i = 0; i < 8; i++) {
        const a = i * 0.785;
        g.cone(r.range(0.2, 0.34), r.range(1, 2.3), {
          p: [cos(a) * 0.52, 0.7, sin(a) * 0.52],
          r: [sin(a) * -0.12, 0, cos(a) * 0.12],
          c: '#2c5c84',
          c2: '#a8d4ec',
          glow: 0.15,
          seg: 5,
        });
      }
    }),
  drift: (r) =>
    geo((g) => {
      g.sph(1.1, { p: [0, -0.25, 0], s: [1.8, 0.5, 0.9], c: '#8ca4b8', c2: '#dce8f2', j: 0.1 }).sph(0.7, {
        p: [r.range(0.8, 1.2), -0.2, 0.4],
        s: [1.4, 0.5, 0.9],
        c: '#8ca4b8',
        c2: '#d4e2ee',
        j: 0.08,
      });
    }),
  snowman: () =>
    geo((g) => {
      // Someone still had hope.
      g.sph(0.6, { p: [0, 0.45, 0], c: '#a8bccc', c2: '#dce8f2', j: 0.06 })
        .sph(0.42, { p: [0, 1.2, 0], c: '#b4c8d8', c2: '#e0ecf4', j: 0.05 })
        .sph(0.29, { p: [0, 1.76, 0], c: '#b8ccdc', c2: '#e4eef6', j: 0.03 });
      g.cone(0.06, 0.34, { p: [0, 1.74, 0.4], r: [PI / 2, 0, 0], c: '#b85c20', seg: 5 }).cyl(0.2, 0.24, 0.24, {
        p: [0, 2.05, 0],
        c: '#30343a',
        c2: '#5c6068',
        seg: 8,
      });
      g.mirror((m) =>
        g.sph(0.04, { p: [m * 0.11, 1.84, 0.26], c: '#101418', d: 0 }).loft(
          [
            [m * 0.35, 1.3, 0, 0.035],
            [m * 0.8, 1.55, 0.1, 0.025],
            [m * 0.95, 1.8, 0.1, 0.01],
          ],
          { c: '#2c221c', seg: 4 },
        ),
      );
      g.box(0.08, 1.2, 0.03, { p: [0.92, 1.9, 0.16], c: '#6c747c', c2: '#a0a8b0' })
        .box(0.34, 0.07, 0.07, { p: [0.92, 1.32, 0.16], c: '#7c6430' })
        .tor(0.3, 0.07, { p: [0, 1.5, 0], r: [PI / 2, 0, 0], c: '#7c2828', seg: 10 });
    }),
  tusks: (r) =>
    geo((g) => {
      // A mammoth, long gone.
      const o = { c: '#6c6858', c2: '#c0b8a0', seg: 6 };
      g.sph(0.85, { p: [0, 0.7, 0], s: [0.95, 1.1, 1], c: '#6c6858', c2: '#b0a890', j: 0.08 }).box(0.6, 0.7, 0.6, {
        p: [0, 0.3, 0.75],
        c: '#7c7664',
        c2: '#a8a08a',
        taper: 0.8,
      });
      g.mirror((m) =>
        g.sph(0.2, { p: [m * 0.38, 0.75, 0.68], c: '#12100e' }).loft(
          [
            [m * 0.35, 0.35, 0.9, 0.17],
            [m * 0.95, 0.15, 1.9, 0.15],
            [m * 1.15, 0.8, 2.8, 0.1],
            [m * 0.8, 1.6, 2.9, 0.02],
          ],
          o,
        ),
      );
      for (let i = 0; i < 4; i++)
        g.mirror((m) =>
          g.loft(
            [
              [0, 0.3, -1.2 - i * 0.55, 0.1],
              [m * 0.95, 1.3, -1.3 - i * 0.55, 0.1],
              [m * 0.7, 1.9, -1.4 - i * 0.55, 0.03],
            ],
            o,
          ),
        );
      g.sph(0.6, { p: [0, 1.5, -0.1], s: [1.1, 0.25, 1], c: '#d0e0ec' }).sph(0.9, { p: [0, 0, -1.8], s: [1.2, 0.3, 1.6], c: '#c0d2e2' });
    }),
  flagpole: (r, P) =>
    geo((g) => {
      // Leads travellers through the snow.
      g.box(0.1, 3, 0.1, { p: [0, 1.4, 0], r: [0.05, 0, 0.08], c: P.wd, c2: P.wd2 });
      for (let i = 0; i < 4; i++)
        g.box(0.28, 0.5 - i * 0.09, 0.03, {
          p: [0 + i * 0.27, 2.6 - i * 0.04, 0.02 + (i % 2) * 0.05],
          r: [0, i % 2 ? 0.25 : -0.25, 0],
          c: '#6c2420',
          c2: '#9c4434',
        });
      for (let i = 0; i < 5; i++) g.rock(0.24, { p: [cos(i * 1.26) * 0.28, 0.04, sin(i * 1.26) * 0.28], c: P.st, c2: P.st2 });
    }),

  // The Hollow Throne ----------------------------------------------------------------------------------------
  stairs: (r, P) =>
    geo((g) => {
      // They used to lead somewhere.
      for (let i = 0; i < 9; i++)
        g.box(2, 0.3, 0.6, {
          p: [r.range(-0.05, 0.05) * i, 0.1 + i * 0.36, 1.8 - i * 0.55],
          r: [0, r.range(-0.03, 0.03) * i, r.range(-0.01, 0.01) * i],
          c: P.st,
          c2: P.st2,
          v: 0.25,
        }).box(1.9, 0.05, 0.05, { p: [0, 0.24 + i * 0.36, 2.08 - i * 0.55], c: P.trim, glow: 0.35 });
      g.rock(0.4, { p: [0.4, 3.1, -3.7], c: P.st, c2: P.st2 }).rock(0.24, { p: [-0.5, 3.6, -4.2], c: P.st, c2: P.st2 });
    }),
  sunshard: (r) =>
    geo((g) => {
      // A splinter of the sun that was put out.
      g.cone(0.55, 2.3, { p: [0, 1.7, 0], r: [0.12, 0, 0.16], c: '#a06818', c2: '#e8b850', glow: 0.7, seg: 5 }).cone(0.55, 0.9, {
        p: [0.09, 0.14, -0.06],
        r: [PI + 0.12, 0, 0.16],
        c: '#a06818',
        c2: '#7c4810',
        glow: 0.7,
        seg: 5,
      });
      for (let i = 0; i < 6; i++)
        g.cone(0.13, r.range(0.3, 0.7), {
          p: [cos(i) * r.range(0.8, 1.3), 0.15, sin(i) * r.range(0.8, 1.3)],
          r: [sin(i) * 0.6, 0, -cos(i) * 0.6],
          c: '#8c5814',
          c2: '#d8a440',
          glow: 0.5,
          seg: 4,
        });
    }),
  rings: (r, P) =>
    geo((g) => {
      // A model of the sky, stopped.
      g.box(1.5, 0.3, 1.5, { p: [0, 0.1, 0], c: P.st, c2: P.st2 }).cyl(0.14, 0.3, 1, { p: [0, 0.7, 0], c: P.st, c2: P.st2, seg: 6 });
      g.tor(1.35, 0.07, { p: [0, 2.4, 0], r: [0.4, 0.3, 0], c: '#6c4c1c', c2: P.trim, seg: 20 })
        .tor(1.05, 0.06, { p: [0, 2.4, 0], r: [1.3, 0.4, 0], c: '#6c4c1c', c2: P.trim, seg: 18 })
        .tor(0.75, 0.05, { p: [0, 2.4, 0], r: [0.2, 1.3, 0], c: '#6c4c1c', c2: P.trim, seg: 14 });
      g.sph(0.3, { p: [0, 2.4, 0], c: '#7c4810', c2: '#d8a040', glow: 0.6 })
        .sph(0.12, { p: [1.25, 2.6, 0.4], c: '#6c80c0', d: 1 })
        .sph(0.09, { p: [-0.6, 3, 0.55], c: '#a05040', d: 1 });
    }),
  hand: (r, P) =>
    geo((g) => {
      // From the statue of a king whose name is gone.
      g.box(1.5, 1.3, 0.7, { p: [0, 0.5, 0], r: [-0.25, 0, 0.1], c: P.st, c2: P.st2, j: 0.08 });
      for (let i = 0; i < 4; i++) {
        const x = -0.58 + i * 0.39,
          h = [0.9, 1.2, 1.1, 0.7][i];
        g.loft(
          [
            [x, 1.1, -0.1, 0.19],
            [x * 1.1, 1.2 + h * 0.6, 0.05, 0.17],
            [x * 1.12, 1.2 + h, i === 2 ? 0.2 : 0.45, 0.11],
          ],
          { c: P.st, c2: P.st2, seg: 5 },
        );
      }
      g.loft(
        [
          [0.7, 0.5, 0.1, 0.22],
          [1.15, 1, 0.3, 0.18],
          [1.2, 1.5, 0.45, 0.11],
        ],
        { c: P.st, c2: P.st2, seg: 5 },
      );
      g.tor(0.22, 0.05, { p: [-0.2, 1.75, 0], r: [PI / 2, 0, 0], c: P.trim, glow: 0.3, seg: 9 });
    }),
  islet: (r, P) =>
    geo((g) => {
      // Ground that broke loose. Its top is level with the floor.
      g.cone(2.6, 4.2, { p: [0, -2.15, 0], r: [PI, 0, 0], c: P.st2, c2: '#0a0612', seg: 9, j: 0.35, v: 0.3 }).cyl(2.75, 2.6, 0.3, {
        p: [0, -0.15, 0],
        c: P.st,
        c2: P.st2,
        seg: 9,
        j: 0.12,
        v: 0.3,
      });
    }),

  // Lastlight ----------------------------------------------------------------------------------------------------
  woodpile: (r, P) =>
    geo((g) => {
      for (let y = 0; y < 4; y++)
        for (let i = 0; i < 6 - y; i++)
          g.cyl(0.15, 0.15, 1.1, { p: [-0.75 + i * 0.3 + y * 0.15, 0.15 + y * 0.26, 0], r: [PI / 2, 0, 0], c: P.wd, c2: P.wd2, seg: 6, v: 0.4 }).cyl(
            0.11,
            0.11,
            0.02,
            { p: [-0.75 + i * 0.3 + y * 0.15, 0.15 + y * 0.26, 0.56], r: [PI / 2, 0, 0], c: '#8a6c48', seg: 6 },
          );
      g.cyl(0.32, 0.36, 0.5, { p: [1.6, 0.25, 0.3], c: P.wd, c2: P.wd2, seg: 8 })
        .box(0.06, 0.8, 0.06, { p: [1.5, 0.85, 0.3], r: [0, 0, 0.5], c: '#8a6c48' })
        .box(0.3, 0.18, 0.06, { p: [1.66, 0.56, 0.3], r: [0, 0, 0.5], c: '#7c848c' });
    }),
  rack: (r, P) =>
    geo((g) => {
      g.mirror((m) => g.box(0.12, 1.5, 0.12, { p: [m * 0.9, 0.7, 0], c: P.wd, c2: P.wd2 }))
        .box(2, 0.1, 0.12, { p: [0, 1.2, 0], c: P.wd2 })
        .box(2, 0.1, 0.12, { p: [0, 0.3, 0.08], c: P.wd2 });
      for (let i = 0; i < 4; i++) {
        const x = -0.6 + i * 0.4;
        if (i % 2)
          g.box(0.05, 1.9, 0.05, { p: [x, 0.95, 0.12], r: [-0.1, 0, 0], c: '#6c5438' }).cone(0.09, 0.32, {
            p: [x, 2, 0.02],
            r: [-0.1, 0, 0],
            c: '#9ca4ac',
            seg: 4,
          });
        else
          g.box(0.1, 1.1, 0.03, { p: [x, 0.75, 0.14], r: [-0.1, 0, 0], c: '#6c747c', c2: '#a0a8b0' })
            .box(0.32, 0.07, 0.07, { p: [x, 1.32, 0.09], c: P.trim })
            .box(0.06, 0.24, 0.06, { p: [x, 1.46, 0.07], c: '#4c2c1c' });
      }
      g.cyl(0.42, 0.42, 0.08, { p: [1.15, 0.45, 0.25], r: [PI / 2 - 0.25, 0, 0], c: P.cl, c2: P.cl2, seg: 10 }).sph(0.12, {
        p: [1.15, 0.47, 0.31],
        c: P.trim,
      });
    }),
  washing: (r, P) =>
    geo((g) => {
      g.mirror((m) => g.box(0.1, 2.1, 0.1, { p: [m * 1.7, 1, 0], r: [0, 0, m * -0.06], c: P.wd, c2: P.wd2 })).loft(
        [
          [-1.7, 1.95, 0, 0.02],
          [0, 1.75, 0, 0.02],
          [1.7, 1.95, 0, 0.02],
        ],
        { c: '#9c8c6c', seg: 3 },
      );
      [
        [-1.1, 0.6, 0.75, '#6c6450'],
        [-0.3, 0.7, 0.9, '#5a3a30'],
        [0.5, 0.5, 0.6, '#4c5866'],
        [1.15, 0.5, 0.85, '#6c6450'],
      ].forEach(([x, w, h, c]) => g.box(w, h, 0.04, { p: [x, 1.76 - h / 2, 0], r: [r.range(-0.12, 0.12), 0, 0], c, v: 0.25 }));
    }),
  stall: (r, P) =>
    geo((g) => {
      for (const [x, z] of [
        [-1.2, -0.6],
        [1.2, -0.6],
        [-1.2, 0.6],
        [1.2, 0.6],
      ])
        g.box(0.1, z < 0 ? 2.3 : 2, 0.1, { p: [x, z < 0 ? 1.15 : 1, z], c: P.wd, c2: P.wd2 });
      for (let i = 0; i < 6; i++) g.box(0.46, 0.05, 1.6, { p: [-1.15 + i * 0.46, 2.18, 0.05], r: [0.22, 0, 0], c: i % 2 ? '#7c7058' : P.cl2 });
      g.box(2.4, 0.1, 0.9, { p: [0, 0.8, 0.2], c: P.wd2, v: 0.3 }).box(2.3, 0.7, 0.06, { p: [0, 0.42, 0.58], c: P.wd, c2: P.wd2, v: 0.3 });
      for (let i = 0; i < 9; i++)
        g.sph(0.09, { p: [-0.95 + (i % 5) * 0.15, 0.92, 0.05 + (i > 4 ? 0.16 : 0)], c: i % 2 ? '#8c3428' : '#8c7030', d: 0 });
      g.cyl(0.12, 0.15, 0.3, { p: [0.2, 1, 0.2], c: '#5c4838', seg: 7 })
        .cyl(0.1, 0.13, 0.24, { p: [0.5, 0.97, 0.1], c: '#3c5450', seg: 7 })
        .box(0.4, 0.14, 0.3, { p: [0.92, 0.92, 0.2], r: [0, 0.3, 0], c: '#9c7c4c' });
    }),
  garden: (r, P) =>
    geo((g) => {
      g.box(2.4, 0.16, 1.6, { p: [0, 0.03, 0], c: '#1c130d', c2: '#34261a' });
      g.mirror((m) => g.box(2.5, 0.2, 0.09, { p: [0, 0.08, m * 0.82], c: P.wd2 }).box(0.09, 0.2, 1.7, { p: [m * 1.23, 0.08, 0], c: P.wd2 }));
      for (let i = 0; i < 12; i++) {
        const x = -0.95 + (i % 4) * 0.62,
          z = -0.5 + Math.floor(i / 4) * 0.5;
        if (i < 4) leaf(g, x, 0.22, z, 0.2, '#28442c', '#5c7c48', 0.8);
        else if (i < 8)
          for (let k = 0; k < 4; k++)
            g.cone(0.04, 0.34, {
              p: [x + cos(k * 1.6) * 0.07, 0.26, z + sin(k * 1.6) * 0.07],
              r: [sin(k * 1.6) * 0.4, 0, -cos(k * 1.6) * 0.4],
              c: '#2c4c2c',
              c2: '#64883c',
              seg: 3,
            });
        else g.sph(0.17, { p: [x, 0.18, z], s: [1, 0.8, 1], c: '#7c4418', c2: '#b06c28' });
      }
    }),
};

/** Bends in the wind and under feet, and throws no shadow of its own. */
export const SWAY = new Set([
  'grass',
  'tallgrass',
  'fern',
  'reeds',
  'bluebells',
  'yarrow',
  'heather',
  'ashgrass',
  'frostgrass',
  'stargrass',
  'sprouts',
]);
/** Too low to hide anyone. */
export const LOW = new Set([
  'grass',
  'shroom',
  'bones',
  'rubble',
  'candle',
  'urn',
  'icicle',
  'under',
  'islet',
  'frostbloom',
  'gravemoss',
  'capmush',
  'skulls',
  'campfire',
  'bedroll',
  'oxbones',
  'drift',
  'garden',
  'sacks',
  ...SWAY,
]);
