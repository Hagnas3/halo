/** What enemies hold and wear. A weapon is made with its grip at the hand and its
 * length along +z; a shield faces +z; armour is made for the joint it sits on.
 * Every entry: [joint, make(g)]. */

const PI = Math.PI;
const IRON = ['#4c4642', '#8a8078'],
  STEEL = ['#4c535e', '#98a2b0'],
  WOOD = ['#3a2718', '#6c4c30'],
  BONE = ['#8d8468', '#dcd4b8'],
  LEATHER = ['#33261c', '#5c4432'],
  GOLD = '#a8843c';
const flat = { r: [PI / 2, 0, 0] };
const shaft = (g, a, b, r, c = WOOD) => g.cyl(r, r, b - a, { p: [0, 0, (a + b) / 2], ...flat, c: c[0], c2: c[1], seg: 5 });
const wrap = (g, a, b, r) => {
  for (let z = a; z <= b; z += 0.09) g.cyl(r, r, 0.045, { p: [0, 0, z], ...flat, c: LEATHER[1], seg: 5 });
};
/** A pointed blade along +z, flat from side to side. */
const blade = (g, z0, z1, w, m, o = {}) =>
  g
    .box(0.035, w, z1 - z0, { p: [0, 0, (z0 + z1) / 2], c: m[0], c2: m[1], ...o })
    .cone(w * 0.62, w * 1.7, { p: [0, 0, z1 + w * 0.8], ...flat, s: [0.35, 1, 1], c: m[1], seg: 4, ...o });
/** The bit of an axe on a shaft, cutting towards -y. */
const bit = (g, z, w, h, m, s = 1) => {
  g.box(0.05, h * 0.5, w * 0.45, { p: [0, -s * h * 0.25, z], c: m[0] })
    .box(0.04, h * 0.4, w * 0.8, { p: [0, -s * h * 0.55, z], c: m[0], c2: m[1] })
    .box(0.02, h * 0.16, w, { p: [0, -s * h * 0.8, z], c: m[1] });
};

export const WEAPONS = {
  axe: (g) => {
    shaft(g, -0.18, 0.66, 0.024);
    wrap(g, -0.08, 0.1, 0.032);
    bit(g, 0.56, 0.3, 0.3, IRON);
    g.box(0.05, 0.1, 0.08, { p: [0, 0.05, 0.56], c: IRON[0] });
  },
  sword: (g) => {
    shaft(g, -0.14, 0.08, 0.026, LEATHER);
    g.sph(0.04, { p: [0, 0, -0.17], c: GOLD }).box(0.05, 0.24, 0.045, { p: [0, 0, 0.1], c: GOLD });
    blade(g, 0.12, 0.8, 0.085, STEEL);
  },
  rusty: (g) => {
    shaft(g, -0.12, 0.08, 0.026, LEATHER);
    g.box(0.05, 0.18, 0.04, { p: [0, 0, 0.09], c: '#4a3020' });
    blade(g, 0.1, 0.62, 0.1, ['#5a3a28', '#9a7458'], { j: 0.02 });
    g.box(0.04, 0.05, 0.07, { p: [0, -0.06, 0.4], c: '#3a2418' });
  },
  club: (g) => {
    g.loft(
      [
        [0, 0, -0.16, 0.028],
        [0, 0.01, 0.2, 0.034],
        [0.01, -0.01, 0.5, 0.075],
        [0, 0, 0.74, 0.09],
        [0, 0, 0.8, 0.05],
      ],
      { c: WOOD[0], c2: WOOD[1], j: 0.02 },
    );
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      g.cone(0.018, 0.13, { p: [Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0.46 + i * 0.045], r: [0, 0, a - PI / 2], c: IRON[1], seg: 4 });
    }
  },
  mace: (g) => {
    shaft(g, -0.16, 0.55, 0.026, IRON);
    wrap(g, -0.1, 0.08, 0.034);
    g.sph(0.1, { p: [0, 0, 0.62], c: STEEL[0], c2: STEEL[1] });
    for (let i = 0; i < 6; i++)
      g.box(0.03, 0.12, 0.17, { p: [Math.cos(i * 1.05) * 0.1, Math.sin(i * 1.05) * 0.1, 0.62], r: [0, 0, i * 1.05 + PI / 2], c: STEEL[1] });
  },
  spear: (g) => {
    shaft(g, -0.75, 1.1, 0.022);
    wrap(g, -0.04, 0.14, 0.03);
    g.tor(0.03, 0.016, { p: [0, 0, 1.08], c: LEATHER[1], seg: 6 });
    blade(g, 1.1, 1.26, 0.12, STEEL);
  },
  fork: (g) => {
    shaft(g, -0.5, 0.6, 0.016, IRON);
    g.box(0.24, 0.025, 0.03, { p: [0, 0, 0.6], c: IRON[0] });
    for (const x of [-0.11, 0, 0.11]) g.cone(0.018, 0.22, { p: [x, 0, 0.72], ...flat, c: '#ff8020', c2: '#ffd060', glow: 0.8, seg: 4 });
  },
  maul: (g) => {
    shaft(g, -0.62, 0.95, 0.045);
    wrap(g, -0.5, -0.2, 0.058);
    wrap(g, -0.06, 0.14, 0.058);
    g.rock(0.3, { p: [0, 0, 1.02], s: [0.8, 1.25, 0.85], c: '#3c3834', c2: '#847a70' })
      .tor(0.25, 0.035, { p: [0, 0, 0.94], c: IRON[0], seg: 8 })
      .tor(0.25, 0.035, { p: [0, 0, 1.1], c: IRON[0], seg: 8 });
  },
  greataxe: (g) => {
    shaft(g, -0.62, 1.05, 0.04);
    wrap(g, -0.5, -0.2, 0.052);
    wrap(g, -0.06, 0.14, 0.052);
    bit(g, 0.88, 0.62, 0.52, IRON);
    bit(g, 0.88, 0.5, 0.42, IRON, -1);
    g.cone(0.05, 0.25, { p: [0, 0, 1.15], ...flat, c: IRON[1], seg: 4 });
  },
  log: (g) => {
    g.loft(
      [
        [0, 0, -0.55, 0.075],
        [0.02, 0.02, 0, 0.08],
        [0, 0, 0.6, 0.15],
        [-0.02, 0, 1.15, 0.2],
        [0, 0, 1.3, 0.15],
      ],
      { c: '#2c1f15', c2: '#5c4630', seg: 7, j: 0.05 },
    );
    for (const [x, y, z, a] of [
      [0.2, 0.05, 0.6, -1.2],
      [-0.2, 0.1, 0.9, 1.2],
      [0, 0.25, 1.05, 0],
    ])
      g.cone(0.045, 0.24, { p: [x, y, z], r: [0, 0, a], c: '#4a3624', seg: 5 });
  },
  staff: (g) => {
    g.cyl(0.02, 0.026, 1.75, { p: [0, 0, 0.1], ...flat, c: '#6c5430', c2: '#c8b070', seg: 5 })
      .tor(0.15, 0.024, { p: [0, 0, 1.12], r: [0, PI / 2, 0], c: '#c8b070', arc: 5.2, seg: 10 })
      .sph(0.075, { p: [0, 0, 1.12], c: '#40ffa0', glow: 3 });
  },
  censer: (g) => {
    g.cyl(0.018, 0.024, 1.6, { p: [0, 0, 0.1], ...flat, c: WOOD[0], c2: WOOD[1], seg: 5 }).loft(
      [
        [0, 0, 0.85, 0.025],
        [0, 0.05, 1.08, 0.025],
        [0, 0.24, 1.14, 0.02],
      ],
      { c: IRON[1] },
    );
    g.cyl(0.012, 0.012, 0.22, { p: [0, 0.25, 1.02], ...flat, c: IRON[0], seg: 4 })
      .cyl(0.07, 0.05, 0.16, { p: [0, 0.25, 0.84], ...flat, c: '#c8b070', seg: 6 })
      .sph(0.06, { p: [0, 0.25, 0.84], c: '#40ffa0', glow: 3, d: 0 });
  },
  scythe: (g) => {
    g.cyl(0.02, 0.02, 1.7, { p: [0, 0, 0.3], ...flat, c: '#28284c', c2: '#5c5ca0', glow: 0.15, seg: 5 }).loft(
      [
        [0, 0.04, 1.08, 0.05],
        [0, -0.25, 1.2, 0.045],
        [0, -0.55, 1.1, 0.03],
        [0, -0.78, 0.85, 0.004],
      ],
      { c: '#8090ff', c2: '#c0d0ff', glow: 0.7, seg: 4 },
    );
  },
  glaive: (g) => {
    g.cone(0.16, 0.3, { p: [0, 0, 0.05], ...flat, c: '#4c7ca4', c2: '#c8ecff', glow: 0.15, seg: 5 });
    blade(g, 0.1, 1.05, 0.26, ['#4c7ca4', '#f0fcff'], { glow: 0.3 });
    for (const z of [0.35, 0.7]) g.cone(0.07, 0.26, { p: [0, -0.18, z], r: [PI - 0.5, 0, 0], c: '#a0d8f8', glow: 0.3, seg: 4 });
  },
  cleaver: (g) => {
    shaft(g, -0.14, 0.12, 0.028);
    g.box(0.035, 0.24, 0.42, { p: [0, -0.07, 0.34], c: IRON[0], c2: IRON[1] }).box(0.04, 0.06, 0.3, { p: [0, -0.18, 0.36], c: '#6c1c14' });
  },
  bell: (g) => {
    shaft(g, -0.62, 0.9, 0.04);
    wrap(g, -0.5, -0.2, 0.052);
    g.cyl(0.13, 0.17, 0.12, { p: [0, 0, 0.84], ...flat, c: IRON[0], seg: 8 }).loft(
      [
        [0, 0, 0.88, 0.1],
        [0, 0, 0.98, 0.2],
        [0, 0, 1.2, 0.24],
        [0, 0, 1.36, 0.34],
      ],
      { c: '#5c4420', c2: GOLD, seg: 9 },
    );
    g.tor(0.34, 0.035, { p: [0, 0, 1.36], c: '#c8a050', seg: 10 }).sph(0.09, { p: [0, 0, 1.42], c: '#ffd070', glow: 1.4 });
  },
  bough: (g) => {
    g.loft(
      [
        [0, 0, -0.8, 0.02],
        [0.02, 0.02, 0, 0.028],
        [-0.02, 0, 0.7, 0.032],
        [0.04, 0.03, 1.05, 0.028],
        [0.14, 0.02, 1.3, 0.006],
      ],
      { c: WOOD[0], c2: '#7c6444', seg: 5, j: 0.015 },
    );
    for (const [x, y, z, a] of [
      [-0.1, 0, 1.05, 0.7],
      [0.08, 0.08, 0.95, -0.7],
    ])
      g.cone(0.02, 0.32, { p: [x, y, z], r: [PI / 2, 0, a], c: '#7c6444', seg: 4 });
    g.sph(0.06, { p: [0, 0, 1.12], c: '#a0ff60', glow: 3 });
    for (let i = 0; i < 3; i++) g.sph(0.035, { p: [0.03 - i * 0.03, -0.1 - (i % 2) * 0.05, 0.8 + i * 0.06], c: BONE[1], d: 0 });
  },
  hammer: (g) => {
    shaft(g, -0.18, 0.6, 0.028);
    wrap(g, -0.12, 0.1, 0.036);
    g.box(0.17, 0.42, 0.19, { p: [0, 0, 0.62], c: IRON[0], c2: IRON[1] }).box(0.18, 0.06, 0.2, { p: [0, -0.21, 0.62], c: '#ff7020', glow: 1.6 });
  },
  greatsword: (g) => {
    shaft(g, -0.5, 0.1, 0.028, ['#1c1826', '#3c3454']);
    g.sph(0.055, { p: [0, 0, -0.53], c: '#c060ff', glow: 1.5 }).box(0.06, 0.46, 0.06, { p: [0, 0, 0.13], c: '#54487c', c2: '#8474b4' });
    blade(g, 0.16, 1.45, 0.15, ['#3c3454', '#a090d0']);
    g.box(0.045, 0.035, 1.1, { p: [0, 0, 0.75], c: '#c060ff', glow: 1.6 });
  },
  runed: (g) => {
    shaft(g, -0.14, 0.08, 0.024, ['#3a3050', '#5c5078']);
    g.box(0.04, 0.2, 0.04, { p: [0, 0, 0.09], c: '#7c70a0' });
    blade(g, 0.1, 0.68, 0.07, ['#5c5078', '#c0a0ff'], { glow: 0.3 });
  },
};
const bow = (c, c2, r) => (g) =>
  g.loft(
    [
      [0, 0.12, 0.69, 0.01],
      [0, -0.12, 0.42, r],
      [0, -0.03, 0.03, r],
      [0, -0.12, -0.38, r],
      [0, 0.12, -0.66, 0.01],
    ],
    { c, c2, seg: 5 },
  );
export const SHIELDS = {
  round: (g) => {
    g.cyl(0.36, 0.36, 0.05, { p: [0, 0, 0.08], ...flat, c: '#5c3a20', c2: '#8a5c34', seg: 11 })
      .tor(0.36, 0.03, { p: [0, 0, 0.09], c: IRON[0], seg: 11 })
      .sph(0.1, { p: [0, 0, 0.12], c: IRON[1], s: [1, 1, 0.8] });
    for (const x of [-0.12, 0.12]) g.box(0.012, 0.66, 0.02, { p: [x, 0, 0.108], c: '#2c1c10' });
    g.box(0.62, 0.05, 0.02, { p: [0, 0, 0.115], c: IRON[0] });
  },
  tower: (g) => {
    g.box(0.86, 1.4, 0.09, { p: [0, -0.02, 0.1], c: '#30343c', c2: '#5c6470' });
    for (const y of [-0.62, 0.58]) g.box(0.92, 0.12, 0.11, { p: [0, y, 0.11], c: '#8a7444' });
    g.mirror((s) => g.box(0.09, 1.36, 0.05, { p: [s * 0.42, -0.02, 0.14], c: '#444a54' }));
    g.sph(0.15, { p: [0, 0, 0.14], c: '#8a7444', s: [1, 1, 0.7] }).sph(0.065, { p: [0, 0, 0.25], c: '#60ff90', glow: 2 });
  },
  kite: (g) => {
    g.box(0.62, 0.6, 0.07, { p: [0, 0.22, 0.1], c: '#4a2226', c2: '#7c3030' })
      .cone(0.44, 0.8, { p: [0, -0.46, 0.1], r: [PI, PI / 4, 0], s: [1, 1, 0.12], c: '#4a2226', seg: 4 })
      .box(0.09, 1.1, 0.05, { p: [0, -0.1, 0.15], c: '#8a7444' })
      .box(0.6, 0.09, 0.05, { p: [0, 0.18, 0.15], c: '#8a7444' })
      .sph(0.09, { p: [0, 0.18, 0.17], c: STEEL[1] });
  },
  ice: (g) => {
    for (let i = -2; i <= 2; i++)
      g.cone(0.22, 1.5 - Math.abs(i) * 0.26, {
        p: [i * 0.2, 0.05 - Math.abs(i) * 0.08, 0.16 - Math.abs(i) * 0.04],
        r: [i % 2 ? PI : 0, 0, -i * 0.12],
        s: [1, 1, 0.45],
        c: '#4c7ca4',
        c2: '#e0f6ff',
        glow: 0.22,
        seg: 5,
      });
  },
};

/** Armour for a body w wide and k tall, t thick limbs. */
const wear = (w, k, t = 1) => ({
  mail: [
    'torso',
    (g) => {
      g.box(0.44 * w, 0.46 * k, 0.31 * w, { p: [0, 0.29 * k, 0], c: IRON[0], c2: '#6c665e', taper: 1.12 });
      for (let i = 0; i < 3; i++) g.box(0.455 * w, 0.03, 0.32 * w, { p: [0, (0.14 + i * 0.12) * k, 0], c: '#38332e' });
    },
  ],
  plate: [
    'torso',
    (g) => {
      g.box(0.47 * w, 0.38 * k, 0.34 * w, { p: [0, 0.36 * k, 0], c: STEEL[0], c2: STEEL[1], taper: 1.14 })
        .box(0.05, 0.36 * k, 0.03, { p: [0, 0.36 * k, 0.185 * w], c: STEEL[1] })
        .box(0.4 * w, 0.06, 0.3 * w, { p: [0, 0.12 * k, 0], c: LEATHER[0] });
    },
  ],
  furs: [
    'torso',
    (g) => {
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * PI * 2;
        g.cone(0.085, 0.22, {
          p: [Math.cos(a) * 0.25 * w, 0.52 * k, Math.sin(a) * 0.15 * w],
          r: [PI - Math.sin(a) * 0.5, 0, Math.cos(a) * 0.7],
          c: '#6c5a44',
          c2: '#3a2c20',
          seg: 4,
        });
      }
    },
  ],
  pad: [
    'armR',
    (g) =>
      g
        .sph(0.15 * t, { p: [-0.02, 0.02, 0], s: [1.1, 0.85, 1.15], c: IRON[0], c2: IRON[1] })
        .cone(0.035, 0.16, { p: [-0.09, 0.14, 0], r: [0, 0, 0.5], c: IRON[1], seg: 4 }),
  ],
  padL: [
    'armL',
    (g) =>
      g
        .sph(0.15 * t, { p: [0.02, 0.02, 0], s: [1.1, 0.85, 1.15], c: IRON[0], c2: IRON[1] })
        .cone(0.035, 0.16, { p: [0.09, 0.14, 0], r: [0, 0, -0.5], c: IRON[1], seg: 4 }),
  ],
  bracer: ['foreR', (g) => g.cyl(0.085 * t, 0.07 * t, 0.2 * k, { p: [0, -0.2 * k, 0], c: LEATHER[0], c2: LEATHER[1], seg: 6 })],
  bracerL: ['foreL', (g) => g.cyl(0.085 * t, 0.07 * t, 0.2 * k, { p: [0, -0.2 * k, 0], c: IRON[0], c2: IRON[1], seg: 6 })],
  greaveL: ['shinL', (g) => g.cyl(0.1 * t, 0.08 * t, 0.3 * k, { p: [0, -0.24 * k, 0.01], c: IRON[0], c2: IRON[1], seg: 6 })],
  greaveR: ['shinR', (g) => g.cyl(0.1 * t, 0.08 * t, 0.3 * k, { p: [0, -0.24 * k, 0.01], c: IRON[0], c2: IRON[1], seg: 6 })],
  belt: [
    'hips',
    (g) => {
      g.box(0.38 * w, 0.08, 0.28 * w, { p: [0, 0.08, 0], c: LEATHER[1] });
      g.mirror((s) => g.box(0.13 * w, 0.26 * k, 0.05, { p: [s * 0.09 * w, -0.08 * k, 0.13 * w], c: LEATHER[0], j: 0.02 }));
    },
  ],
});
/** Things for a head whose middle is y up and z ahead, r in size. */
const heads = (y, z, r) => ({
  cap: [
    'head',
    (g) =>
      g
        .sph(r * 1.16, { p: [0, y + r * 0.35, z - r * 0.1], s: [1, 0.8, 1.05], c: IRON[0], c2: IRON[1] })
        .box(r * 0.32, r * 1.1, 0.03, { p: [0, y + r * 0.05, z + r * 1.05], c: IRON[1] }),
  ],
  horns: [
    'head',
    (g) => {
      g.sph(r * 1.18, { p: [0, y + r * 0.38, z - r * 0.1], s: [1, 0.82, 1.05], c: STEEL[0], c2: STEEL[1] }).tor(r * 1.12, 0.022, {
        p: [0, y + r * 0.2, z - r * 0.08],
        ...flat,
        c: GOLD,
        seg: 10,
      });
      g.mirror((s) =>
        g.loft(
          [
            [s * r, y + r * 0.7, z, 0.045],
            [s * r * 2, y + r * 1.0, z, 0.035],
            [s * r * 2.2, y + r * 2.2, z + 0.05, 0.006],
          ],
          { c: BONE[0], c2: BONE[1] },
        ),
      );
    },
  ],
  hood: ['head', (g) => g.cone(r * 1.55, r * 3, { p: [0, y + r * 0.6, z - r * 0.35], r: [-0.3, 0, 0], c: '#2a2a22', c2: '#4c4a38', seg: 7 })],
  bucket: [
    'head',
    (g) =>
      g
        .cyl(r * 1.1, r * 1.2, r * 2.1, { p: [0, y + r * 0.15, z - r * 0.05], c: STEEL[0], c2: STEEL[1], seg: 8 })
        .box(r * 1.7, r * 0.22, r * 0.4, { p: [0, y + r * 0.2, z + r * 0.98], c: '#0c0a08' })
        .box(r * 0.25, r * 1.9, r * 0.2, { p: [0, y, z + r * 1.12], c: GOLD }),
  ],
  crown: [
    'head',
    (g) => {
      g.tor(r * 1.02, 0.025, { p: [0, y + r * 0.6, z - r * 0.1], ...flat, c: GOLD, seg: 10 });
      for (let i = 0; i < 6; i++)
        g.cone(0.025, 0.14, { p: [Math.cos(i * 1.05) * r, y + r * 0.95, z - r * 0.1 + Math.sin(i * 1.05) * r], c: GOLD, seg: 4 });
    },
  ],
});
/** Picks some of the things above, all held in the right hand unless said otherwise. */
const held = (...n) => Object.fromEntries(n.map((k) => [k, WEAPONS[k] ? ['handR', WEAPONS[k]] : ['handL', SHIELDS[k], true]]));

const ARROW = {
  strA: ['strA', (g) => g.box(0.008, 0.008, 0.67, { p: [0, 0, -0.335], c: '#d8e8f0', glow: 0.8 })],
  strB: ['strB', (g) => g.box(0.008, 0.008, 0.67, { p: [0, 0, 0.335], c: '#d8e8f0', glow: 0.8 })],
  arrow: [
    'arrow',
    (g) =>
      g
        .cyl(0.012, 0.012, 0.76, { p: [0, -0.38, 0], c: '#d8d0b4', seg: 4 })
        .cone(0.03, 0.1, { p: [0, -0.8, 0], r: [PI, 0, 0], c: '#60e8ff', glow: 1.5, seg: 4 }),
  ],
};
/** All that can be put on each kind of figure. */
export const KIT = {
  seer: { ...held('bough'), ...wear(0.9, 1, 0.8) },
  bellman: { ...held('bell') },
  thrall: { ...held('hammer', 'maul', 'round'), hammerL: ['handL', WEAPONS.hammer], ...wear(1.15, 1.08, 1.25) },
  berserk: { ...held('axe'), axeL: ['handL', WEAPONS.axe], ...wear(1.05, 1.1, 1.05) },
  vigil: { ...held('greatsword') },
  husk: { ...held('axe', 'rusty', 'club', 'spear', 'maul', 'round'), ...wear(0.95, 1, 0.9), ...heads(0.12, 0.03, 0.15) },
  archer: {
    longbow: ['handL', bow('#3c2a1a', '#a07c4c', 0.03)],
    bonebow: ['handL', bow('#8d8468', '#dcd4b8', 0.034)],
    ...ARROW,
    ...wear(0.8, 1.05, 0.6),
    ...heads(0.13, 0.01, 0.13),
    quiver: [
      'torso',
      (g) => {
        g.cyl(0.075, 0.06, 0.5, { p: [-0.06, 0.36, -0.17], r: [0, 0, 0.35], c: '#3b2c20', c2: '#6c4c30' });
        for (let i = 0; i < 5; i++)
          g.cyl(0.01, 0.01, 0.24, { p: [-0.19 + i * 0.03, 0.66, -0.17 + (i % 2) * 0.03], r: [0, 0, 0.35], c: '#d8cfa8', seg: 4 });
      },
    ],
    cloak: ['cape', (g) => g.box(0.44, 0.85, 0.035, { p: [0, -0.4, -0.02], c: '#24303c', c2: '#445464', taper: 0.7, j: 0.06 })],
  },
  shield: {
    ...held('sword', 'axe', 'mace', 'spear', 'tower', 'round', 'kite'),
    ...wear(1.25, 1.12, 1.3),
    plume: [
      'head',
      (g) => {
        for (let i = 0; i < 6; i++)
          g.cone(0.045, 0.2, { p: [0, 0.4 - Math.abs(i - 2) * 0.03, 0.08 - i * 0.055], r: [-0.5, 0, 0], c: '#701c20', c2: '#b03838', seg: 4 });
      },
    ],
  },
  brute: {
    ...held('maul', 'greataxe', 'log'),
    shoulder: [
      'torso',
      (g) => {
        g.sph(0.3, { p: [-0.5, 0.66, 0], s: [1.1, 0.8, 1.1], c: IRON[0], c2: IRON[1] });
        for (let i = -1; i <= 1; i++)
          g.cone(0.05, 0.28, { p: [-0.62 - Math.abs(i) * 0.02, 0.88, i * 0.17], r: [i * 0.4, 0, 0.5], c: IRON[1], seg: 4 });
      },
    ],
    chains: [
      'torso',
      (g) => {
        for (let i = 0; i < 9; i++)
          g.tor(0.055, 0.018, { p: [-0.36 + i * 0.09, 0.62 - i * 0.055, 0.34], r: [0, i % 2 ? 1 : 0, 0.5], c: IRON[1], seg: 6, ts: 4 });
      },
    ],
    plates: [
      'torso',
      (g) =>
        g
          .box(0.72, 0.4, 0.62, { p: [0, 0.2, 0], c: IRON[0], c2: IRON[1], taper: 1.12, j: 0.02 })
          .box(0.74, 0.07, 0.64, { p: [0, 0.05, 0], c: LEATHER[0] }),
    ],
    cuffL: ['foreL', (g) => g.cyl(0.2, 0.21, 0.16, { p: [0, -0.26, 0], c: IRON[0], c2: IRON[1], seg: 8 })],
    cuffR: ['foreR', (g) => g.cyl(0.2, 0.21, 0.16, { p: [0, -0.26, 0], c: IRON[0], c2: IRON[1], seg: 8 })],
  },
  imp: {
    ...held('fork'),
    ember: ['handR', (g) => g.sph(0.09, { p: [0, -0.05, 0.02], c: '#ff9030', glow: 3 })],
    ...heads(0.1, 0.02, 0.16),
    ...wear(0.7, 0.62, 0.75),
  },
  acolyte: { ...held('staff', 'censer') },
  wraith: { ...held('scythe'), ...heads(0.14, 0.02, 0.14) },
  sentinel: { ...held('glaive', 'ice') },
  bloater: {
    ...held('cleaver'),
    hook: [
      'torso',
      (g) => {
        g.box(0.05, 0.3, 0.05, { p: [0.12, 0.72, -0.2], r: [0.4, 0, -0.3], c: WOOD[1] }).box(0.04, 0.2, 0.26, {
          p: [0.05, 0.56, -0.12],
          r: [0.4, 0, -0.3],
          c: IRON[1],
        });
      },
    ],
  },
  skeleton: { ...held('runed'), bonebow: ['handL', bow('#5c5078', '#c0b0e8', 0.03)], ...ARROW, ...heads(0.13, 0.01, 0.13) },
};
