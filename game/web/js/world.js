import * as T from '../lib/three.js';
import { G, R, TAU, clamp, col, damp, rng } from './util.js';
import { geo } from './geo.js';
import { NOISE, U, matter } from './gfx.js';
import { GLOW, SMOKE, LEAF, SHARD } from './particles.js';
import { SCENERY, PALETTE, SWAY, LOW } from './scenery.js';
import { Paint, patches, plan, settle } from './sites.js';

export const CELL = 2;
const PI = Math.PI;

/** Looks, layout and weather of each land. Of the props, `edge` borders the way and `deep` stands behind it. `clutter` lies about,
 * `patch` grows close together in spots, `lone` stands in the way, `low` closes off what can be seen but not reached. */
export const BIOMES = {
  camp: {
    name: 'Lastlight',
    kind: 0,
    layout: { w: 3, wob: 0.2 },
    props: {
      lush: 0.5,
      edge: [
        ['tree', 2],
        ['fir', 3],
        ['birch', 3],
        ['oak', 1],
        ['rock', 2],
        ['bush', 2],
      ],
      deep: [
        ['tree', 3],
        ['fir', 5],
        ['oak', 1],
        ['birch', 1],
      ],
      clutter: [
        ['grass', 9],
        ['tallgrass', 4],
        ['fern', 3],
        ['shroom', 1],
        ['capmush', 1],
        ['yarrow', 0.5],
      ],
      patch: ['tallgrass', 'fern', 'bluebells', 'heather', 'yarrow', 'tallgrass', 'fern'],
      lone: ['oak', 'birch', 'rock', 'menhir', 'stump', 'dead'],
      low: [
        ['rock', 2],
        ['bush', 3],
        ['bramble', 3],
        ['log', 1],
      ],
    },
    mood: {
      fog: '#0d1620',
      density: 0.017,
      sun: '#8fb0e8',
      sunI: 2.0,
      hemi: '#5a7498',
      hemi2: '#2c2018',
      hemiI: 1.25,
      tint: '#fff4e8',
      rim: '#6888b8',
      lanternI: 20,
    },
    air: 'firefly',
  },
  wood: {
    name: 'The Mourning Wood',
    kind: 0,
    layout: { w: 2.3, wob: 0.55, rooms: 'blob', grow: 0.3 },
    props: {
      lush: 1,
      edge: [
        ['tree', 4],
        ['oak', 2],
        ['birch', 3],
        ['fir', 4],
        ['willow', 1],
        ['dead', 2],
        ['rock', 2],
        ['bush', 2],
        ['bramble', 2],
        ['log', 1],
        ['stump', 1],
        ['ruinwall', 0.35],
        ['ruincorner', 0.15],
      ],
      deep: [
        ['tree', 3],
        ['fir', 5],
        ['oak', 1],
        ['birch', 1],
      ],
      clutter: [
        ['grass', 9],
        ['tallgrass', 4],
        ['fern', 3],
        ['shroom', 1],
        ['capmush', 1],
        ['yarrow', 0.5],
        ['bones', 0.6],
        ['grave', 0.5],
        ['rubble', 0.5],
      ],
      patch: ['tallgrass', 'fern', 'bluebells', 'heather', 'yarrow', 'tallgrass', 'fern'],
      lone: ['oak', 'birch', 'rock', 'menhir', 'stump', 'dead'],
      low: [
        ['rock', 2],
        ['bush', 3],
        ['bramble', 3],
        ['log', 1],
      ],
    },
    mood: {
      fog: '#0c1a1c',
      density: 0.021,
      sun: '#8cb8d8',
      sunI: 2.5,
      hemi: '#54787c',
      hemi2: '#28241a',
      hemiI: 1.9,
      exposure: 1.3,
      tint: '#f0fff4',
      rim: '#4c8080',
      lanternI: 42,
    },
    air: 'fog',
  },
  crypt: {
    name: 'The Sunken Choir',
    kind: 1,
    layout: { w: 1.4, wob: 0, rooms: 'rect', grow: 0 },
    props: {
      lush: 0.3,
      edge: [['wall', 1]],
      deep: [['wall', 1]],
      clutter: [
        ['bones', 4],
        ['urn', 3],
        ['rubble', 4],
        ['candle', 3],
        ['gravemoss', 3],
        ['skulls', 1],
      ],
      patch: ['gravemoss', 'rubble', 'urn', 'gravemoss', 'candle'],
      lone: ['pillar', 'pillar', 'column', 'statue', 'brokenstatue'],
      low: [['ironfence', 1]],
      dress: [
        ['shelf', 3],
        ['banner', 5],
        ['chains', 3],
        ['candelabra', 2],
        ['statue', 1],
        ['skulls', 2],
      ],
    },
    mood: {
      fog: '#071210',
      density: 0.024,
      sun: '#9cc8b8',
      sunI: 1.7,
      hemi: '#3c6458',
      hemi2: '#181c16',
      hemiI: 1.4,
      tint: '#f0fff6',
      rim: '#3c7060',
      lanternI: 55,
      dir: [0.35, 1, 0.5],
    },
    air: 'dust',
    torch: '#50ffa8',
  },
  cinder: {
    name: 'The Cinder Reach',
    kind: 2,
    layout: { w: 2.0, wob: 0.65, rooms: 'blob', grow: 0.36 },
    props: {
      lush: 0.42,
      edge: [
        ['basalt', 6],
        ['rock', 2],
        ['vent', 1],
        ['charred', 4],
        ['obsidian', 1.5],
        ['ashheap', 1.5],
        ['thorn', 2],
        ['ruinwall', 0.4],
      ],
      deep: [
        ['basalt', 4],
        ['charred', 2],
      ],
      clutter: [
        ['rubble', 5],
        ['bones', 2],
        ['shardrock', 2],
        ['ashgrass', 7],
      ],
      patch: ['ashgrass', 'ashgrass', 'rubble', 'shardrock'],
      lone: ['basalt', 'charred', 'obsidian', 'column', 'rock'],
      low: [
        ['thorn', 3],
        ['ashheap', 2],
        ['shardrock', 2],
      ],
    },
    mood: {
      fog: '#200d08',
      density: 0.019,
      sun: '#ffb080',
      sunI: 1.7,
      hemi: '#80483a',
      hemi2: '#58200c',
      hemiI: 1.0,
      tint: '#fff4ea',
      rim: '#a04c28',
      lanternI: 26,
    },
    air: 'ember',
  },
  pale: {
    name: 'The Pale Reach',
    kind: 3,
    layout: { w: 3.0, wob: 0.45, rooms: 'blob', grow: 0.42 },
    props: {
      lush: 0.5,
      edge: [
        ['pine', 4],
        ['snowfir', 4],
        ['barebirch', 3],
        ['snowrock', 3],
        ['crystal', 1],
        ['snowbush', 2],
        ['drift', 2],
        ['ruinwall', 0.35],
      ],
      deep: [
        ['pine', 4],
        ['snowfir', 2],
        ['snowrock', 1],
      ],
      clutter: [
        ['snowrock', 1],
        ['icicle', 2],
        ['bones', 1],
        ['frostgrass', 7],
        ['frostbloom', 2],
        ['drift', 1],
      ],
      patch: ['frostgrass', 'frostgrass', 'frostbloom', 'icicle'],
      lone: ['pine', 'snowrock', 'barebirch', 'menhir', 'crystal'],
      low: [
        ['snowbush', 3],
        ['snowrock', 2],
        ['drift', 2],
      ],
    },
    mood: {
      fog: '#25384c',
      density: 0.02,
      sun: '#c8dcff',
      sunI: 1.75,
      hemi: '#7090b8',
      hemi2: '#3c4c64',
      hemiI: 0.85,
      tint: '#f0f6ff',
      rim: '#80a8d8',
      lanternI: 24,
    },
    air: 'snow',
  },
  void: {
    name: 'The Hollow Throne',
    kind: 4,
    layout: { w: 1.8, wob: 0.15, rooms: 'blob', grow: 0 },
    props: {
      lush: 0.42,
      edge: [],
      deep: [],
      clutter: [
        ['rubble', 3],
        ['floatrock', 3],
        ['stargrass', 6],
        ['sprouts', 3],
      ],
      patch: ['stargrass', 'sprouts', 'rubble', 'stargrass'],
      lone: ['obelisk', 'column', 'voidtree', 'sunshard', 'obelisk'],
      low: [],
    },
    mood: {
      fog: '#0d0818',
      density: 0.015,
      sun: '#d0b8ff',
      sunI: 1.7,
      hemi: '#5c4890',
      hemi2: '#3c2410',
      hemiI: 1.0,
      tint: '#fff6ff',
      rim: '#8058d0',
      lanternI: 34,
      sky: 0.35,
    },
    air: 'void',
    torch: '#ffb84a',
  },
};

const PROPS = {
  tree: (r) =>
    geo((g) => {
      const h = r.range(4, 6.5),
        l = r.range(-0.8, 0.8),
        m = r.range(-0.8, 0.8);
      g.loft(
        [
          [0, -0.3, 0, 0.55],
          [0.1, 0.6, 0, 0.32],
          [l * 0.5, h * 0.45, m * 0.4, 0.24],
          [l, h * 0.8, m, 0.14],
          [l * 1.7, h, m * 1.6, 0.02],
        ],
        { c: '#17120f', c2: '#382e28', j: 0.05 },
      );
      for (let i = 0; i < 6; i++) {
        const a = i * 1.1 + r(),
          y = h * r.range(0.4, 0.85),
          b = r.range(1, 2.1),
          x = l * 0.6,
          z = m * 0.6;
        g.loft(
          [
            [x, y, z, 0.11],
            [x + Math.cos(a) * b * 0.5, y + 0.5, z + Math.sin(a) * b * 0.5, 0.07],
            [x + Math.cos(a) * b, y + r.range(0.6, 1.6), z + Math.sin(a) * b, 0.01],
          ],
          { c: '#231c18', c2: '#40352e', seg: 4 },
        );
        if (r() < 0.55)
          g.sph(r.range(0.6, 1.05), {
            p: [x + Math.cos(a) * b, y + 1, z + Math.sin(a) * b],
            s: [1, 0.5, 1],
            c: '#101d18',
            c2: '#2c4a38',
            j: 0.3,
            v: 0.4,
          });
      }
      for (let i = 0; i < 4; i++) {
        const a = i * 1.6 + r();
        g.loft(
          [
            [0, 0.3, 0, 0.18],
            [Math.cos(a) * 0.6, 0.1, Math.sin(a) * 0.6, 0.1],
            [Math.cos(a) * 1.1, -0.1, Math.sin(a) * 1.1, 0.03],
          ],
          { c: '#17120f', c2: '#2c241e', seg: 4 },
        );
      }
    }),
  rock: (r) =>
    geo((g) => {
      g.rock(r.range(0.8, 1.2), { p: [0, 0.4, 0], s: [1, r.range(0.8, 1.4), 1], c: '#20262a', c2: '#566068', d: 1 })
        .rock(0.5, { p: [0.9, 0.15, 0.4], c: '#20262a', c2: '#4c565c' })
        .sph(0.6, { p: [-0.1, 1.05, 0], s: [1, 0.25, 1], c: '#28402c', j: 0.1 });
    }),
  bush: (r) =>
    geo((g) => {
      for (let i = 0; i < 5; i++)
        g.sph(r.range(0.4, 0.7), { p: [r.range(-0.7, 0.7), 0.3, r.range(-0.7, 0.7)], c: '#0e1814', c2: '#2c4a34', j: 0.25, v: 0.4 });
    }),
  stump: () =>
    geo((g) =>
      g
        .cyl(0.4, 0.6, 0.8, { p: [0, 0.3, 0], c: '#231c18', c2: '#4c4034', j: 0.12, seg: 8 })
        .cyl(0.35, 0.35, 0.04, { p: [0, 0.72, 0], c: '#806848', seg: 8 }),
    ),
  grass: (r) =>
    geo((g) => {
      for (let i = 0; i < 9; i++) {
        const a = r() * TAU,
          d = r() * 0.5;
        g.cone(0.04, r.range(0.25, 0.6), {
          p: [Math.cos(a) * d, 0.15, Math.sin(a) * d],
          r: [r.range(-0.5, 0.5), 0, r.range(-0.5, 0.5)],
          c: '#1a2c1e',
          c2: '#648258',
          seg: 3,
        });
      }
    }),
  shroom: (r) =>
    geo((g) => {
      for (let i = 0; i < 4; i++) {
        const x = r.range(-0.4, 0.4),
          z = r.range(-0.4, 0.4),
          h = r.range(0.15, 0.4);
        g.cyl(0.03, 0.04, h, { p: [x, h / 2, z], c: '#a0b0a0', seg: 5 }).cone(h * 0.45, h * 0.4, {
          p: [x, h, z],
          c: '#50e8c0',
          c2: '#206858',
          glow: 1.3,
          seg: 7,
        });
      }
    }),
  bones: (r) =>
    geo((g) => {
      g.sph(0.14, { p: [0, 0.1, 0], c: '#a89c80' });
      for (let i = 0; i < 5; i++)
        g.cyl(0.025, 0.03, 0.5, { p: [r.range(-0.4, 0.4), 0.04, r.range(-0.4, 0.4)], r: [PI / 2, r() * PI, 0], c: '#b8ac90', seg: 4 });
    }),
  grave: (r) =>
    geo((g) =>
      g
        .box(0.62, 1.1, 0.16, { p: [0, 0.45, 0], r: [r.range(-0.15, 0.15), 0, r.range(-0.15, 0.15)], c: '#2c3236', c2: '#606a6c', j: 0.05 })
        .box(0.9, 0.12, 1.5, { p: [0, 0.02, 0.75], c: '#28231c' }),
    ),
  wall: (r) =>
    geo((g) => {
      const h = r.range(2.7, 3.1);
      g.box(2.02, h, 2.02, { p: [0, h / 2 - 0.1, 0], c: '#161c1a', c2: '#46524c', v: 0.1 });
      for (let y = 0; y < 3; y++)
        for (let s = 0; s < 4; s++) {
          const a = (s * PI) / 2,
            o = r.range(-0.4, 0.4);
          g.box(r.range(0.7, 1.1), 0.7, 0.12, {
            p: [Math.sin(a) * 1.02 + Math.cos(a) * o, 0.5 + y * 0.85, Math.cos(a) * 1.02 - Math.sin(a) * o],
            r: [0, a, 0],
            c: '#28322e',
            c2: '#525f58',
            v: 0.35,
          });
        }
      g.box(2.2, 0.2, 2.2, { p: [0, h, 0], c: '#58645c' });
    }),
  pillar: () =>
    geo((g) =>
      g
        .box(1.5, 0.4, 1.5, { p: [0, 0.2, 0], c: '#38443e' })
        .cyl(0.5, 0.58, 3.6, { p: [0, 2, 0], c: '#28322e', c2: '#64726a', seg: 8, j: 0.05 })
        .box(1.4, 0.35, 1.4, { p: [0, 3.9, 0], c: '#58645c' }),
    ),
  urn: () =>
    geo((g) =>
      g
        .cyl(0.13, 0.26, 0.25, { p: [0, 0.35, 0], c: '#58483a' })
        .cyl(0.26, 0.14, 0.28, { p: [0, 0.14, 0], c: '#38302a', c2: '#58483a' })
        .cyl(0.17, 0.12, 0.08, { p: [0, 0.52, 0], c: '#706050' }),
    ),
  rubble: (r) =>
    geo((g) => {
      for (let i = 0; i < 5; i++) g.rock(r.range(0.08, 0.26), { p: [r.range(-0.6, 0.6), 0.05, r.range(-0.6, 0.6)], c: '#242424', c2: '#56524e' });
    }),
  candle: (r) =>
    geo((g) => {
      for (let i = 0; i < 4; i++) {
        const x = r.range(-0.3, 0.3),
          z = r.range(-0.3, 0.3),
          h = r.range(0.1, 0.35);
        g.cyl(0.05, 0.06, h, { p: [x, h / 2, z], c: '#b0a888', seg: 6 }).cone(0.025, 0.1, { p: [x, h + 0.06, z], c: '#70ffb8', glow: 5, seg: 4 });
      }
    }),
  basalt: (r) =>
    geo((g) => {
      for (let i = 0; i < 7; i++) {
        const h = r.range(1, 4.2);
        g.cyl(0.46, 0.5, h, {
          p: [r.range(-0.7, 0.7), h / 2 - 0.2, r.range(-0.7, 0.7)],
          r: [r.range(-0.06, 0.06), r(), r.range(-0.06, 0.06)],
          c: '#1c1412',
          c2: '#4c3c36',
          seg: 6,
        });
      }
      g.box(0.07, 1.5, 0.07, { p: [0.3, 0.6, 0.98], r: [0.1, 0, 0.3], c: '#ff5010', glow: 1.5 });
    }),
  vent: () =>
    geo((g) =>
      g
        .cone(1, 1.7, { p: [0, 0.6, 0], c: '#28190f', c2: '#38261e', seg: 7, j: 0.25 })
        .cyl(0.24, 0.24, 0.1, { p: [0, 1.25, 0], c: '#ff6018', glow: 4 }),
    ),
  shardrock: (r) =>
    geo((g) => {
      for (let i = 0; i < 3; i++)
        g.cone(0.2, r.range(0.6, 1.2), {
          p: [r.range(-0.3, 0.3), 0.3, r.range(-0.3, 0.3)],
          r: [r.range(-0.4, 0.4), 0, r.range(-0.4, 0.4)],
          c: '#2c1812',
          c2: '#604038',
          seg: 4,
        });
    }),
  pine: (r) =>
    geo((g) => {
      const h = r.range(4, 6.5);
      g.cyl(0.13, 0.26, 1.6, { p: [0, 0.6, 0], c: '#2a221e' });
      for (let i = 0; i < 5; i++) {
        const y = 1.1 + (i * (h - 1)) / 5,
          w = 1.75 * (1 - i / 5.6);
        g.cone(w, h / 3.4, { p: [0, y, 0], r: [0, i, 0], c: '#14262a', c2: '#2c484c', seg: 8, j: 0.16 }).cone(w * 0.85, h / 4.4, {
          p: [0, y + 0.22, 0],
          r: [0, i + 0.3, 0],
          c: '#a8bccc',
          c2: '#e8f2fa',
          seg: 7,
          j: 0.16,
        });
      }
    }),
  snowrock: (r) =>
    geo((g) => {
      const s = r.range(0.7, 1.3);
      g.rock(s, { p: [0, 0.3, 0], s: [1.1, r.range(0.8, 1.5), 1], c: '#28343e', c2: '#64788a' }).sph(s * 0.85, {
        p: [0, 0.3 + s * 0.75, 0],
        s: [1, 0.3, 1],
        c: '#d0e0ec',
        j: 0.12,
      });
    }),
  crystal: (r) =>
    geo((g) => {
      for (let i = 0; i < 6; i++)
        g.cone(r.range(0.2, 0.4), r.range(1.2, 3.2), {
          p: [r.range(-0.5, 0.5), 0.8, r.range(-0.5, 0.5)],
          r: [r.range(-0.5, 0.5), 0, r.range(-0.5, 0.5)],
          c: '#285c90',
          c2: '#d0f0ff',
          glow: 0.5,
          seg: 5,
        });
    }),
  icicle: (r) =>
    geo((g) => {
      for (let i = 0; i < 3; i++)
        g.cone(0.12, r.range(0.4, 0.9), {
          p: [r.range(-0.3, 0.3), 0.2, r.range(-0.3, 0.3)],
          r: [r.range(-0.3, 0.3), 0, r.range(-0.3, 0.3)],
          c: '#4c84b0',
          c2: '#e0f6ff',
          glow: 0.25,
          seg: 5,
        });
    }),
  obelisk: (r) =>
    geo((g) => {
      const h = r.range(1.6, 3);
      g.box(0.6, h, 0.6, { p: [0, h / 2 - 0.1, 0], r: [r.range(-0.1, 0.1), r(), r.range(-0.1, 0.1)], taper: 0.5, c: '#120c1e', c2: '#3c2e5c' }).box(
        0.1,
        h * 0.5,
        0.64,
        { p: [0, h * 0.5, 0], c: '#ffb84a', glow: 1.4 },
      );
    }),
  floatrock: (r) =>
    geo((g) =>
      g
        .rock(0.3, { p: [0, r.range(1.2, 2.6), 0], c: '#120c1e', c2: '#4c3c74' })
        .rock(0.14, { p: [0.5, r.range(1, 2), 0.2], c: '#120c1e', c2: '#4c3c74' }),
    ),
  under: (r) =>
    geo((g) => {
      g.cone(1.6, 4.5, { p: [0, -2.4, 0], r: [PI, 0, 0], c: '#241a3a', c2: '#0a0612', seg: 6, j: 0.5 });
    }),
  // Things you use.
  brazier: () =>
    geo((g) => {
      g.cyl(1.0, 1.2, 0.3, { p: [0, 0.15, 0], c: '#28282c', c2: '#54545c', seg: 8 })
        .cyl(0.7, 0.8, 0.25, { p: [0, 0.4, 0], c: '#3c3c42', seg: 8 })
        .cyl(0.16, 0.26, 1.0, { p: [0, 0.95, 0], c: '#28282c', seg: 6 })
        .cyl(0.62, 0.26, 0.4, { p: [0, 1.6, 0], c: '#58482c', c2: '#a88c50', seg: 8 });
      for (let i = 0; i < 8; i++) g.cone(0.06, 0.4, { p: [Math.cos((i * PI) / 4) * 0.62, 1.9, Math.sin((i * PI) / 4) * 0.62], c: '#a88c50', seg: 4 });
    }),
  gate: () =>
    geo((g) => {
      g.mirror((s) => {
        g.box(0.7, 4.2, 0.7, { p: [s * 1.7, 2, 0], c: '#1c1a22', c2: '#585264', taper: 0.75 })
          .cone(0.4, 1.1, { p: [s * 1.7, 4.6, 0], c: '#585264', c2: '#ffb84a', seg: 4 })
          .box(0.12, 2.6, 0.74, { p: [s * 1.7, 2.1, 0], c: '#ffb050', glow: 1.3 });
      });
      g.tor(1.7, 0.26, { p: [0, 3.6, 0], arc: PI, c: '#2c2834', c2: '#6c6478', seg: 9 }).cyl(2.6, 2.9, 0.2, {
        p: [0, 0.05, 0],
        c: '#2c2a34',
        seg: 10,
      });
    }),
  chest: () =>
    geo((g) =>
      g
        .box(1.0, 0.5, 0.65, { p: [0, 0.28, 0], c: '#3c2a1c', c2: '#6c4c30' })
        .cyl(0.33, 0.33, 1.0, { p: [0, 0.53, 0], r: [0, 0, PI / 2], c: '#5c4028', seg: 8 })
        .box(0.1, 0.72, 0.7, { p: [-0.35, 0.36, 0], c: '#b09048' })
        .box(0.1, 0.72, 0.7, { p: [0.35, 0.36, 0], c: '#b09048' })
        .box(0.18, 0.2, 0.06, { p: [0, 0.5, 0.35], c: '#ffd070', glow: 1.5 }),
    ),
  torch: () =>
    geo((g) => g.cyl(0.05, 0.07, 1.9, { p: [0, 0.95, 0], c: '#2c2420', seg: 5 }).cyl(0.17, 0.08, 0.25, { p: [0, 1.95, 0], c: '#58503c', seg: 6 })),
  bonfire: () =>
    geo((g) => {
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9;
        g.loft(
          [
            [Math.cos(a) * 1.1, 0, Math.sin(a) * 1.1, 0.15],
            [Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5, 0.13],
            [Math.cos(a) * 0.08, 1.6, Math.sin(a) * 0.08, 0.08],
          ],
          { c: '#17100c', c2: '#58281a' },
        );
      }
      for (let i = 0; i < 12; i++) g.rock(0.3, { p: [Math.cos(i * 0.524) * 1.75, 0.1, Math.sin(i * 0.524) * 1.75], c: '#28282a', c2: '#606060' });
      g.sph(0.55, { p: [0, 0.15, 0], s: [1.4, 0.5, 1.4], c: '#ff6018', glow: 2.5, j: 0.2 });
    }),
  bench: () =>
    geo((g) => {
      g.box(1.25, 0.1, 0.7, { p: [0, 0.82, 0], c: '#5c3c24', c2: '#7a5434' });
      for (const [x, z] of [
        [-0.52, -0.26],
        [0.52, -0.26],
        [-0.52, 0.26],
        [0.52, 0.26],
      ])
        g.box(0.1, 0.8, 0.1, { p: [x, 0.4, z], c: '#40291a' });
      g.box(0.4, 0.16, 0.3, { p: [-0.36, 0.95, -0.1], c: '#30384c', c2: '#50608a' });
      ['#e8384a', '#4a80ff', '#ffc83c', '#b060ff', '#40c868'].forEach((c, i) =>
        g.sph(0.055, { p: [-0.5 + i * 0.07, 1.05, -0.1 + (i % 2) * 0.1], c, glow: 1.8, d: 0 }),
      );
      g.cyl(0.14, 0.17, 0.12, { p: [0.28, 0.93, 0.05], c: '#8c949e', seg: 9 }).sph(0.08, { p: [0.28, 1.05, 0.05], c: '#dfe8ff', glow: 2, d: 0 });
      g.cyl(0.02, 0.02, 0.5, { p: [0.55, 1.1, -0.2], c: '#c89a40' }).sph(0.07, { p: [0.55, 1.38, -0.2], c: '#ffb050', glow: 3 });
    }),
  anvil: () =>
    geo((g) =>
      g
        .cyl(0.35, 0.45, 0.6, { p: [0, 0.3, 0], c: '#38281c', seg: 8 })
        .box(0.35, 0.22, 0.4, { p: [0, 0.7, 0], c: '#383c44' })
        .box(0.95, 0.2, 0.42, { p: [0, 0.88, 0], c: '#50565f', c2: '#8c949e' })
        .cone(0.16, 0.5, { p: [0.68, 0.88, 0], r: [0, 0, -PI / 2], c: '#606872' })
        .box(0.5, 0.05, 0.12, { p: [-0.1, 1.0, 0], c: '#ff8030', glow: 2 }),
    ),
  tent: () =>
    geo((g) => {
      g.cone(2.1, 2.9, { p: [0, 1.4, 0], c: '#4c2c20', c2: '#94603c', seg: 6, j: 0.08 })
        .box(0.9, 1.5, 0.1, { p: [0, 0.7, 1.72], r: [-0.55, 0, 0], c: '#140c08' })
        .cyl(0.04, 0.04, 0.9, { p: [0, 3.1, 0], c: '#2c2018' });
    }),
  portal: () =>
    geo((g) => {
      for (let i = 0; i < 9; i++) {
        const a = i * 0.698;
        g.box(0.45, 0.9, 0.35, { p: [Math.cos(a) * 1.6, 1.8 + Math.sin(a) * 1.6, 0], r: [0, 0, a], c: '#28283a', c2: '#606088' }).box(
          0.12,
          0.3,
          0.4,
          { p: [Math.cos(a) * 1.6, 1.8 + Math.sin(a) * 1.6, 0], r: [0, 0, a], c: '#80b0ff', glow: 2 },
        );
      }
      g.cyl(1.6, 1.9, 0.25, { p: [0, 0.05, 0], c: '#38384a', seg: 9 });
    }),
};

Object.assign(PROPS, SCENERY);

const groundMat = (kind) => {
  const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  m.customProgramCacheKey = () => 'ground' + kind;
  m.uniforms = { uMask: { value: null }, uRoad: { value: null }, uSize: { value: 1 }, uTime: U.uTime };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, m.uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vW;uniform sampler2D uMask,uRoad;uniform float uSize,uTime;${NOISE}
#define KIND ${kind}
float walk(vec2 p){return texture2D(uMask,p/uSize).r;}
vec2 tile(vec2 p,out vec2 id){p*=.62;float row=floor(p.y);p.x+=mod(row,2.)*.5;id=vec2(floor(p.x),row);vec2 f=fract(p);return min(f,1.-f);}
float height(vec2 p){
#if KIND==1
 vec2 id;vec2 e=tile(p,id);return smoothstep(.0,.07,min(e.x,e.y))*.12+h21(id)*.05+fbm(p*2.5)*.07;
#elif KIND==2
 return fbm(p*.9)*.5+abs(fbm(p*1.7+9.)-.47)*.7;
#elif KIND==3
 return fbm(p*.55)*.5+sin(p.x*1.6+p.y*.8+fbm(p*.7)*5.)*.03+fbm(p*4.)*.05;
#elif KIND==4
 vec2 id;vec2 e=tile(p*.6,id);return smoothstep(.0,.04,min(e.x,e.y))*.12+fbm(p*2.)*.12;
#else
 return fbm(p*1.1)*.35+fbm(p*4.5)*.13;
#endif
}`,
      )
      .replace(
        '#include <map_fragment>',
        `
vec2 gp=vW.xz;float mk=walk(gp),nz=fbm(gp*.45),fine=fbm(gp*3.2);float path=smoothstep(.35,.8,mk+(fine-.5)*.45);float hgt=height(gp);
 vec4 rd=texture2D(uRoad,gp/uSize);float road=smoothstep(.12,.5,rd.r+(fine-.5)*.42),pave=smoothstep(.16,.34,rd.g+(fine-.5)*.3),wet2=smoothstep(.3,.42,rd.b+(fine-.5)*.09),bank=smoothstep(.1,.3,rd.b+(fine-.5)*.12);
 // Slabs for squares and old floors, some of them missing.
 vec2 sid;vec2 se=tile(gp*1.35,sid);float slab=smoothstep(.0,.05,min(se.x,se.y));pave*=step(.16,h21(sid+7.));vec3 gc;vec3 gl=vec3(0.);float gr=.95;
#if KIND==0
 vec3 moss=mix(vec3(.022,.042,.026),vec3(.058,.085,.04),fine);vec3 dirt=mix(vec3(.05,.038,.028),vec3(.115,.09,.066),fine);gc=mix(moss,dirt,path*smoothstep(.3,.62,nz+.12));gc*=.75+hgt;float wet=smoothstep(.46,.3,nz)*path;gr=mix(.95,.6,wet);gc*=1.-wet*.4;
 float rut=smoothstep(.1,.0,abs(rd.r-.52+(fine-.5)*.08))*smoothstep(.2,.55,fbm(gp*.8+31.));vec3 track=mix(vec3(.1,.076,.054),vec3(.2,.158,.114),fine)*(.72+hgt*.7);track=mix(track,moss*1.25,smoothstep(.74,.95,rd.r)*smoothstep(.42,.58,fbm(gp*.7+5.)));track*=1.-rut*.45;gc=mix(gc,track,road);
 gc=mix(gc,mix(vec3(.07,.075,.072),vec3(.145,.15,.14),h21(sid)*.6+fine*.5)*mix(.3,1.,slab),pave);
 gc=mix(gc,vec3(.034,.027,.02)*(.7+fine),bank);float rp=fbm(gp*vec2(1.6,1.6)+vec2(uTime*.22,uTime*.13));gc=mix(gc,mix(vec3(.008,.02,.024),vec3(.022,.05,.056),rp),wet2);gl+=vec3(.05,.085,.09)*wet2*smoothstep(.6,.72,rp)+vec3(.035,.05,.05)*smoothstep(.1,.0,abs(rd.b-.37+(fine-.5)*.08))*step(.02,rd.b);gr=mix(gr,.16,wet2);
#elif KIND==1
 vec2 id;vec2 e=tile(gp,id);float gap=smoothstep(.0,.05,min(e.x,e.y));gc=mix(vec3(.06,.08,.07),vec3(.15,.175,.155),h21(id)*.7+fine*.4)*mix(.25,1.,gap);gc=mix(gc,vec3(.03,.065,.04),smoothstep(.52,.68,nz)*.7);gr=mix(.8,.4,smoothstep(.5,.3,nz));
 // A long carpet, worn through in places.
 float rug=smoothstep(.3,.34,rd.r)*smoothstep(.64,.5,fbm(gp*1.1+21.));vec3 cloth=mix(vec3(.085,.02,.022),vec3(.13,.036,.034),fine)*(.85+.15*sin(gp.x*22.)*sin(gp.y*22.));cloth=mix(cloth,vec3(.17,.13,.06),smoothstep(.035,.02,abs(rd.r-.4))+smoothstep(.03,.015,abs(rd.r-.5))*.6);gc=mix(gc,cloth,rug);gr=mix(gr,.95,rug);
 gc=mix(gc,mix(vec3(.1,.125,.11),vec3(.2,.225,.195),step(.5,h21(sid)))*mix(.3,1.,slab)*(.8+fine*.4),pave);
#elif KIND==2
 gc=mix(vec3(.035,.026,.024),vec3(.12,.085,.07),fine*fine*1.6);float cr=abs(fbm(gp*.85+3.)-.47);float hot=smoothstep(.022,.0,cr)*smoothstep(.48,.62,nz+.06)*(1.-max(road,pave)*.92);float edge=smoothstep(.42,.12,mk+(nz-.5)*.5);float fl=fbm(gp*.5+vec2(uTime*.05,-uTime*.03));float lava=edge*smoothstep(.62,.38,fbm(gp*1.3+fl*2.));gl=vec3(.8,.15,.02)*hot*(.7+.3*sin(uTime*1.4+nz*30.))+vec3(.6,.12,.015)*lava;gc*=1.-max(hot,edge*.6);
 float way=max(road*step(.22,h21(sid+3.)),pave);gc=mix(gc,mix(vec3(.1,.08,.072),vec3(.22,.175,.15),h21(sid)*.6+fine*.5)*mix(.25,1.,slab),way);gl+=vec3(.5,.1,.012)*way*(1.-slab)*smoothstep(.5,.66,nz)*.5;
#elif KIND==3
 vec3 snow=mix(vec3(.4,.5,.62),vec3(.72,.8,.88),smoothstep(.2,.7,hgt*1.3));vec3 ice=mix(vec3(.06,.15,.24),vec3(.16,.32,.44),fine);float ic=smoothstep(.40,.34,nz)*smoothstep(.5,.9,mk);gc=mix(snow,ice,ic);gc=mix(gc,vec3(.75,.9,1.),ic*smoothstep(.02,.0,abs(fbm(gp*1.2+7.)-.48))*.7);gr=mix(.85,.12,ic);gl=vec3(.5,.7,.9)*step(.9965,h21(floor(gp*9.)))*(1.-ic)*.6*step(.5,fract(uTime*.4+h21(floor(gp*9.)+3.)));
 float run=smoothstep(.07,.0,abs(rd.r-.5));vec3 trod=mix(vec3(.24,.27,.33),vec3(.42,.48,.56),fine)*(.75+hgt*.6);trod=mix(trod,vec3(.17,.16,.17),smoothstep(.55,.72,fbm(gp*1.6+3.))*.6)*(1.-run*.28);gc=mix(gc,trod,road*.85);gl*=1.-road;
 gc=mix(gc,mix(vec3(.13,.16,.2),vec3(.26,.31,.37),h21(sid)*.6+fine*.5)*mix(.45,1.,slab),pave*smoothstep(.62,.45,fbm(gp*1.3+11.)));
 vec3 deep=mix(vec3(.045,.12,.19),vec3(.13,.28,.4),fine);deep=mix(deep,vec3(.6,.78,.9),smoothstep(.022,.0,abs(fbm(gp*1.1+7.)-.48))*.7);gc=mix(gc,deep,wet2);gr=mix(gr,.12,wet2);
#else
 float cut=mk+(fbm(gp*1.6)-.5)*.35;if(cut<.42)discard;vec2 id;vec2 e=tile(gp*.6,id);float gap=smoothstep(.0,.035,min(e.x,e.y));gc=mix(vec3(.05,.036,.085),vec3(.13,.1,.19),h21(id)*.6+fine*.5)*mix(.3,1.,gap);float rim=smoothstep(.56,.42,cut);gl=vec3(1.5,.75,.2)*(1.-gap)*smoothstep(.5,.7,nz)*(.5+.5*sin(uTime+nz*40.))+vec3(.55,.2,1.3)*rim;gr=.5;
 // Gold laid into the floor, still a little warm.
 float gold=smoothstep(.035,.015,abs(rd.r-.42))+smoothstep(.03,.012,abs(rd.r-.55))*.7;gold*=smoothstep(.3,.5,fbm(gp*.9+13.));gc=mix(gc,vec3(.14,.12,.2)*(.7+fine*.6)*mix(.4,1.,slab),max(road*.6,pave));gc=mix(gc,vec3(.34,.22,.08),gold);gl+=vec3(.3,.17,.04)*gold*(.55+.25*sin(uTime*.8+nz*30.));
#endif
diffuseColor.rgb=gc;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gr;')
      .replace(
        '#include <normal_fragment_maps>',
        `{float ep=.05;float hx=height(gp+vec2(ep,0.))-height(gp-vec2(ep,0.)),hz=height(gp+vec2(0.,ep))-height(gp-vec2(0.,ep));vec3 wn=normalize(vec3(-hx/(2.*ep)*.55,1.,-hz/(2.*ep)*.55));normal=normalize((viewMatrix*vec4(wn,0.)).xyz);}`,
      )
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gl;');
  };
  return m;
};

/** Draws the layout: clearings joined by winding paths. */
function layout(b, r, N) {
  const L = b.layout,
    open = new Uint8Array(N * N),
    I = (x, z) => z * N + x,
    dig = (cx, cz, rad, rect) => {
      for (let z = Math.floor(cz - rad); z <= cz + rad; z++)
        for (let x = Math.floor(cx - rad); x <= cx + rad; x++)
          if (x > 2 && z > 2 && x < N - 3 && z < N - 3 && (rect || (x - cx) ** 2 + (z - cz) ** 2 <= rad * rad)) open[I(x, z)] = 1;
    };
  const nodes = [],
    far = (x, z, d) => nodes.every((n) => Math.hypot(n.x - x, n.z - z) > d);
  nodes.push({ x: r.int(9, 13), z: r.int(9, 13), r: 4, tag: 'start' });
  nodes.push({ x: N - r.int(10, 13), z: N - r.int(10, 13), r: 5, tag: 'gate' });
  for (let i = 0, k = 0; i < 9000 && k < 3; i++) {
    const x = r.int(10, N - 11),
      z = r.int(10, N - 11);
    if (far(x, z, N * 0.36 - i * 0.002)) {
      nodes.push({ x, z, r: 5.2, tag: 'shrine' });
      k++;
    }
  }
  for (let i = 0, k = 0; i < 400 && k < 8; i++) {
    const x = r.int(8, N - 9),
      z = r.int(8, N - 9);
    if (far(x, z, 12)) {
      nodes.push({ x, z, r: r.range(2.6, 4.6), tag: k < 3 ? 'nook' : 'room' });
      k++;
    }
  }
  const trails = [],
    link = [],
    inn = [nodes[0]],
    out = nodes.slice(1);
  while (out.length) {
    let best;
    for (const a of inn)
      for (const c of out) {
        const d = Math.hypot(a.x - c.x, a.z - c.z) * (c.tag === 'gate' ? 1.6 : 1);
        if (!best || d < best[0]) best = [d, a, c];
      }
    link.push([best[1], best[2]]);
    inn.push(best[2]);
    out.splice(out.indexOf(best[2]), 1);
  }
  for (let i = 0, k = 0; i < 60 && k < 3; i++) {
    const a = r.pick(nodes),
      c = r.pick(nodes),
      d = Math.hypot(a.x - c.x, a.z - c.z);
    if (a !== c && d < N * 0.42 && !link.some((l) => l.includes(a) && l.includes(c))) {
      link.push([a, c]);
      k++;
    }
  }
  for (const n of nodes) {
    dig(n.x, n.z, n.r, L.rooms === 'rect');
    if (L.rooms === 'blob')
      for (let i = 0; i < 6; i++) {
        const a = r() * TAU;
        dig(n.x + Math.cos(a) * n.r * 0.7, n.z + Math.sin(a) * n.r * 0.7, n.r * r.range(0.35, 0.65));
      }
  }
  for (const [a, c] of link) {
    if (L.rooms === 'rect') {
      let x = a.x,
        z = a.z;
      const pts = [[x * 2 + 1, z * 2 + 1]];
      trails.push(pts);
      const first = r() < 0.5,
        go = (horiz) => {
          while (horiz ? x !== c.x : z !== c.z) {
            horiz ? (x += Math.sign(c.x - x)) : (z += Math.sign(c.z - z));
            dig(x, z, L.w, true);
            pts.push([x * 2 + 1, z * 2 + 1]);
          }
        };
      go(first);
      go(!first);
      continue;
    }
    let x = a.x,
      z = a.z,
      h = Math.atan2(c.x - x, c.z - z);
    const pts = [[x * 2 + 1, z * 2 + 1]];
    trails.push(pts);
    for (let i = 0; i < 400 && Math.hypot(c.x - x, c.z - z) > 1.5; i++) {
      const t = Math.atan2(c.x - x, c.z - z);
      h += r.range(-1, 1) * L.wob;
      let d = ((t - h + PI * 3) % TAU) - PI;
      h += d * 0.24;
      x = clamp(x + Math.sin(h) * 0.8, 5, N - 6);
      z = clamp(z + Math.cos(h) * 0.8, 5, N - 6);
      dig(x, z, L.w * r.range(0.75, 1.2));
      pts.push([x * 2 + 1, z * 2 + 1]);
    }
    pts.push([c.x * 2 + 1, c.z * 2 + 1]);
  }
  for (let p = 0; p < 2; p++)
    if (L.grow) {
      const src = open.slice();
      for (let z = 3; z < N - 3; z++)
        for (let x = 3; x < N - 3; x++)
          if (!src[I(x, z)] && src[I(x + 1, z)] + src[I(x - 1, z)] + src[I(x, z + 1)] + src[I(x, z - 1)] > 0 && r() < L.grow) open[I(x, z)] = 1;
    }
  return { open, nodes, trails };
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.cut = matter({ cut: true });
    this.plain = matter();
    this.sway = matter({ sway: true });
    this.cache = {};
    this.air = 0;
  }

  /** type: 'camp', 'zone' or 'arena'. */
  build(biome, seed, type = 'zone') {
    this.dispose();
    const b = BIOMES[biome],
      r = rng(seed);
    this.b = b;
    this.biome = biome;
    this.type = type;
    this.seed = seed;
    const N = (this.n = type === 'zone' ? 78 : 40),
      I = (x, z) => z * N + x;
    let open, nodes, trails;
    if (type === 'zone') ({ open, nodes, trails } = layout(b, r, N));
    else {
      open = new Uint8Array(N * N);
      const c = N / 2,
        rad = type === 'camp' ? 8.5 : 10.5;
      nodes = [
        { x: c, z: c + (type === 'camp' ? 3 : 7), r: 3, tag: 'start' },
        { x: c, z: c, r: rad, tag: 'center' },
      ];
      for (let z = 0; z < N; z++)
        for (let x = 0; x < N; x++) if (Math.hypot(x - c, z - c) < rad + (type === 'camp' ? r.range(-0.8, 0.8) : 0)) open[I(x, z)] = 1;
    }
    this.open = open;
    this.nodes = nodes;
    this.blocked = new Uint8Array(N * N);
    this.seen = new Uint8Array(N * N);
    this.things = [];
    this.grid = new Map();
    this.hard = new Uint8Array(N * N);
    this.torches = [];
    this.lamps = [];
    this.fires = [];
    this.places = [];
    this.views = [];
    this.pal = PALETTE[biome];
    this.group = new T.Group();
    this.scene.add(this.group);
    const node = (t) => nodes.filter((n) => n.tag === t).map((n) => ({ x: n.x * CELL + 1, z: n.z * CELL + 1, r: n.r * CELL }));
    this.start = node('start')[0];
    this.shrines = node('shrine');
    this.gate = node('gate')[0];
    this.nooks = node('nook');
    this.center = node('center')[0];

    const own = rng(seed + 501),
      site = type === 'zone' ? plan(this, { r: own, nodes, trails, open, N, crypt: biome === 'crypt' }) : null,
      taken = site?.taken || new Uint8Array(N * N);
    // How far each closed cell is from open ground.
    const depth = new Uint8Array(N * N).fill(9);
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++)
        if (open[I(x, z)])
          for (let j = -3; j <= 3; j++)
            for (let i = -3; i <= 3; i++) {
              const a = x + i,
                c = z + j;
              if (a >= 0 && c >= 0 && a < N && c < N) depth[I(a, c)] = Math.min(depth[I(a, c)], Math.max(Math.abs(i), Math.abs(j)));
            }
    this.depth = depth;
    const put = {},
      add = (k, x, z, s = 1, rot = r() * TAU, y = 0) => {
        const v = `${k}#${r.int(0, SCENERY[k] ? 1 : 2)}`;
        (put[v] ||= []).push([x, y, z, s, rot]);
      };
    const pick = (l) => {
      let t = r() * l.reduce((a, x) => a + x[1], 0);
      for (const [k, w] of l) if ((t -= w) <= 0) return k;
    };
    const safe = (x, z, d) => [this.start, this.gate, this.center, ...this.shrines].every((p) => !p || Math.hypot(p.x - x, p.z - z) > d);
    const wall = biome === 'crypt',
      P = b.props,
      dense = patches(seed),
      sort = patches(seed + 55);
    let paint = site?.paint;
    site?.build(add);
    if (type === 'arena') this.dressArena(biome, add);
    if (type === 'camp') {
      this.dressCamp();
      paint = settle(this, add).paint;
    }
    paint ||= new Paint(N);
    if (type === 'arena') paint.dot(1, this.center.x, this.center.z, 9);
    const touches = (x, z, n = 1) => {
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (taken[(z + j) * N + x + i] === 1) return true;
    };
    for (let z = 1; z < N - 1; z++)
      for (let x = 1; x < N - 1; x++) {
        const k = I(x, z),
          d = depth[k],
          X = x * CELL + 1,
          Z = z * CELL + 1,
          t = taken[k],
          lush = (q) => {
            // Plants stand in groups, each of its own kind.
            const m = P.patch[Math.floor(sort(x / 5, z / 5) * 0.999 * P.patch.length)];
            for (let n = P.lush * q * 2.6 * dense(x / 3.2, z / 3.2) ** 1.5; n > 0; n--) {
              if (n < 1 && r() > n) break;
              const px = X + r.range(-1, 1),
                pz = Z + r.range(-1, 1);
              if (paint.at(0, px, pz) > 0.3 || paint.at(1, px, pz) > 0.3 || paint.at(2, px, pz) > 0.2 || this.inside(px, pz, 0.2)) continue;
              const c = r() < 0.72 ? m : pick(P.clutter);
              add(c, px, pz, r.range(0.75, 1.2) * (/rock$|drift/.test(c) ? 0.32 : 1)); // walked over, so stones stay ankle high
            }
          };
        if (biome === 'void' && d === 1 && !t && r() < 0.5) add('under', X, Z, r.range(0.7, 1.4), undefined, -0.6);
        if (d) {
          if (biome === 'void') continue;
          if (t === 1) {
            // A place one can look into. Something low keeps people out.
            if (d > 1 || type !== 'zone') continue;
            if (!wall) add(pick(P.low), X, Z, r.range(0.75, 1));
            else
              for (const [i, j, a] of [
                [0, 1, 0],
                [0, -1, 0],
                [1, 0, PI / 2],
                [-1, 0, PI / 2],
              ])
                if (open[I(x + i, z + j)]) add('ironfence', X + i * 0.9, Z + j * 0.9, 1, a);
          } else if (wall) {
            if (d <= 3 || touches(x, z)) add('wall', X, Z, 1, (r.int(0, 3) * PI) / 2);
            if (d === 1 && type === 'zone' && r() < 0.2)
              for (const [i, j, a] of [
                [0, 1, 0],
                [1, 0, PI / 2],
                [0, -1, PI],
                [-1, 0, -PI / 2],
              ]) {
                // Only walls that face the camera are worth hanging something on.
                if (a > 2 || a < 0 || !open[I(x + i, z + j)] || taken[I(x + i, z + j)]) continue;
                const c = pick(P.dress),
                  thin = c === 'banner' || c === 'chains',
                  o = thin ? 1.06 : c === 'shelf' ? 1.36 : 1.6;
                if (!thin && this.inside(X + i * 2, Z + j * 2, 1.4)) continue;
                add(c, X + i * o, Z + j * o, c === 'statue' ? 0.7 : 1, a);
                if (!thin) this.solid(X + i * o, Z + j * o, c === 'candelabra' || c === 'skulls' ? 0.25 : 0.5);
                break;
              }
          } else if (t === 2) {
            if (d === 1 && r() < 0.7) add(biome === 'pale' ? 'frostgrass' : 'reeds', X + r.range(-0.6, 0.6), Z + r.range(-0.6, 0.6));
          } else if (d <= 3) {
            if (d === 1 ? r() < 0.9 : r() < (d === 2 ? 0.55 : 0.3))
              add(pick(d === 1 ? P.edge : P.deep), X + r.range(-0.5, 0.5), Z + r.range(-0.5, 0.5), r.range(0.8, 1.25) * (d > 1 ? 1.15 : 1));
            if (d < 3) lush(0.8);
          } else if (r() < 0.5 && touches(x, z, 4)) add(pick(P.deep), X + r.range(-0.5, 0.5), Z + r.range(-0.5, 0.5), r.range(0.9, 1.4)); // behind what can only be seen
        } else {
          const far = biome === 'void' ? 9 : 11;
          if (type === 'zone' && !t && r() < 0.014 && safe(X, Z, far) && this.roomy(x, z) && paint.at(0, X, Z) < 0.25 && !this.inside(X, Z, 2.6)) {
            this.blocked[k] = 1;
            const c = r.pick(P.lone);
            add(c, X, Z, c === 'obelisk' ? 1.6 : r.range(0.8, 1.05));
          } else if (type !== 'camp' || Math.hypot(X - this.center.x, Z - this.center.z) > 6) {
            lush(t === 1 ? 0.5 : 1);
            if (r() < 0.14) {
              const c = pick(P.clutter),
                px = X + r.range(-0.8, 0.8),
                pz = Z + r.range(-0.8, 0.8);
              if (paint.at(2, px, pz) < 0.2 && !this.inside(px, pz, 0.3)) add(c, px, pz, r.range(0.7, 1.2) * (/rock$|drift/.test(c) ? 0.32 : 1));
            }
          }
          if (b.torch && !t && r() < 0.035 && [1, -1].some((i) => depth[I(x + i, z)] === 1 || depth[I(x, z + i)] === 1) && !this.inside(X, Z, 0.5))
            this.torches.push({ x: X, z: Z, c: b.torch });
        }
      }
    for (const t of this.torches) add('torch', t.x, t.z, 1);
    this.stamp(put);
    if (type === 'zone') this.seal();

    const mask = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) mask[i] = open[i] ? 255 : 0;
    const tex = new T.DataTexture(mask, N, N, T.RedFormat);
    tex.magFilter = tex.minFilter = T.LinearFilter;
    tex.unpackAlignment = 1;
    tex.needsUpdate = true;
    const gm = (this.cache['g' + b.kind] ||= groundMat(b.kind));
    gm.uniforms.uMask.value = tex;
    gm.uniforms.uSize.value = N * CELL;
    const road = new T.DataTexture(paint.data, paint.m, paint.m, T.RGBAFormat);
    road.magFilter = road.minFilter = T.LinearFilter;
    road.needsUpdate = true;
    gm.uniforms.uRoad.value = road;
    this.tex = [tex, road];
    const pg = new T.PlaneGeometry(N * CELL, N * CELL);
    pg.rotateX(-PI / 2);
    const gr = new T.Mesh(pg, gm);
    gr.position.set((N * CELL) / 2, 0, (N * CELL) / 2);
    gr.receiveShadow = true;
    this.group.add(gr);
    this.ground = pg;
    G.gfx.setMood(b.mood);
    this.flowAt = -1;
    this.flow = new Uint16Array(N * N);
  }
  /** Corners that things have cut off count as solid, so that nothing wakes or lands in there. */
  seal() {
    const S = 0.5,
      M = this.n * 4,
      R = 0.5,
      seen = new Uint8Array(M * M),
      at = (v) => Math.floor(v / S),
      q = [at(this.start.z) * M + at(this.start.x)],
      can = (k) => {
        const x = ((k % M) + 0.5) * S,
          z = (Math.floor(k / M) + 0.5) * S;
        return this.free(x + R, z) && this.free(x - R, z) && this.free(x, z + R) && this.free(x, z - R) && !this.inside(x, z, R);
      };
    seen[q[0]] = 1;
    while (q.length) {
      const k = q.pop();
      for (const n of [k + 1, k - 1, k + M, k - M])
        if (!seen[n]) {
          seen[n] = 2;
          if (can(n)) {
            seen[n] = 1;
            q.push(n);
          }
        }
    }
    const near = (p, d) => {
      for (let j = -d / S; j <= d / S; j++)
        for (let i = -d / S; i <= d / S; i++) if (seen[(at(p.z) + Math.round(j)) * M + at(p.x) + Math.round(i)] === 1) return true;
    };
    // Never shut the way to a brazier, a chest or the gate: then one may rather walk through a fence.
    if (![...this.shrines, this.gate, ...this.nooks].every((p) => near(p, 2))) {
      this.things.length = 0;
      this.grid.clear();
      this.hard.fill(0);
      return;
    }
    this.places = this.places.filter((p) => near(p, 1.5));
    for (let k = 0; k < this.n * this.n; k++) {
      if (!this.open[k] || this.blocked[k]) continue;
      const x = (k % this.n) * 4,
        z = Math.floor(k / this.n) * 4;
      let ok = false;
      for (let j = 0; j < 4 && !ok; j++) for (let i = 0; i < 4 && !ok; i++) ok = seen[(z + j) * M + x + i] === 1;
      if (!ok) this.blocked[k] = 1;
    }
  }
  roomy(x, z) {
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) {
        const k = (z + j) * this.n + x + i;
        if (!this.open[k] || this.blocked[k]) return false;
      }
    return true;
  }
  /** Puts the copies of each prop into squares, so that far ones aren't drawn. */
  stamp(put) {
    const M = new T.Matrix4(),
      Q = new T.Quaternion(),
      up = new T.Vector3(0, 1, 0),
      P = new T.Vector3(),
      S = new T.Vector3(),
      Z = 30;
    for (const k in put) {
      const [name, v] = k.split('#'),
        g = this.model(name, +v),
        sq = {};
      for (const o of put[k]) (sq[`${Math.floor(o[0] / Z)},${Math.floor(o[2] / Z)}`] ||= []).push(o);
      for (const l of Object.values(sq)) {
        const m = new T.InstancedMesh(g, SWAY.has(name) ? this.sway : LOW.has(name) ? this.plain : this.cut, l.length);
        l.forEach(([x, y, z, s, rot], i) => m.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromAxisAngle(up, rot), S.setScalar(s))));
        m.castShadow = !SWAY.has(name) && name !== 'under' && name !== 'islet';
        m.receiveShadow = true;
        m.computeBoundingSphere();
        this.group.add(m);
      }
    }
  }
  /** The shape of a prop, one of a few of its kind. New lands dress the same thing in their own colours. */
  model(name, v = 0) {
    const k = SCENERY[name] ? `${this.biome}/${name}#${v}` : `${name}#${v}`;
    return (this.cache[k] ||= PROPS[name](rng(v * 977 + name.length * 31 + (SCENERY[name] ? 7 : 0)), this.pal));
  }
  /** A single usable object. */
  thing(name, x, z, o = {}) {
    const g = (this.cache[name] ||= PROPS[name](rng(5))),
      m = new T.Mesh(g, o.see ? this.cut : this.plain);
    m.position.set(x, o.y || 0, z);
    m.rotation.y = o.rot || 0;
    m.scale.setScalar(o.s || 1);
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    if (o.solid) this.solid(x, z, o.solid);
    return m;
  }
  solid(x, z, r) {
    const t = { x, z, r },
      N = this.n;
    this.things.push(t);
    for (let c = Math.floor((z - r) / CELL); c <= Math.floor((z + r) / CELL); c++)
      for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) {
        const k = c * N + a;
        this.grid.has(k) ? this.grid.get(k).push(t) : this.grid.set(k, [t]);
        // Walkers go around cells that are mostly full.
        if (a >= 0 && c >= 0 && a < N && c < N && Math.hypot(a * CELL + 1 - x, c * CELL + 1 - z) < r + 0.6) this.hard[k] = 1;
      }
  }
  /** Whether something round stands within d of a point. */
  inside(x, z, d = 0) {
    for (let c = Math.floor((z - d) / CELL); c <= Math.floor((z + d) / CELL); c++)
      for (let a = Math.floor((x - d) / CELL); a <= Math.floor((x + d) / CELL); a++)
        for (const t of this.grid.get(c * this.n + a) || []) if (Math.hypot(t.x - x, t.z - z) < t.r + d) return true;
    return false;
  }
  dressArena(biome, add) {
    const { x, z } = this.center,
      ring = (k, n, rad, s = 1, solid = 0) => {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + 0.2,
            X = x + Math.cos(a) * rad,
            Z = z + Math.sin(a) * rad;
          add(k, X, Z, s, -a);
          if (solid) this.solid(X, Z, solid);
        }
      };
    if (biome === 'wood') {
      ring('grave', 10, 17.5);
      ring('shroom', 14, 18.5, 1.6);
    }
    if (biome === 'crypt') {
      ring('pillar', 8, 15.5, 1.1, 1);
      ring('candle', 16, 18, 1.4);
    }
    if (biome === 'cinder') ring('shardrock', 14, 18.6, 1.2);
    if (biome === 'pale') ring('crystal', 9, 18.6, 0.9, 1.1);
    if (biome === 'void') ring('obelisk', 12, 18.5, 1.8, 0.8);
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6 + 0.5;
      this.torches.push({ x: x + Math.cos(a) * 17, z: z + Math.sin(a) * 17, c: this.b.torch || '#ff9040' });
    }
  }
  dressCamp() {
    const { x, z } = this.center;
    this.thing('bonfire', x, z, { solid: 1.6 });
    for (const [a, d] of [
      [2.6, 12],
      [3.7, 13],
      [0.35, 12.5],
    ])
      this.thing('tent', x + Math.sin(a) * d, z + Math.cos(a) * d, { rot: a + PI, solid: 1.7, see: true });
    this.smith = { x: x - 7.5, z: z + 1.5 };
    this.thing('anvil', this.smith.x, this.smith.z, { rot: 0.6, solid: 0.6 });
    this.gems = { x: x - 5.4, z: z - 5.6 };
    this.thing('bench', this.gems.x, this.gems.z, { rot: 0.75, solid: 0.7 });
    this.way = { x: x + 7.5, z: z - 4 };
    this.thing('portal', this.way.x, this.way.z, { rot: PI / 4 + 0.1, see: true });
    this.sage = { x: x + 3.5, z: z + 7 };
    for (const a of [0.9, 2.2, 4.4, 5.4]) this.torches.push({ x: x + Math.sin(a) * 9.5, z: z + Math.cos(a) * 9.5, c: '#ffa050' });
  }
  dispose() {
    if (!this.group) return;
    this.scene.remove(this.group);
    this.group.traverse((o) => o.isInstancedMesh && o.dispose());
    this.ground.dispose();
    for (const t of this.tex) t.dispose();
    this.group = null;
  }

  // Walking --------------------------------------------------------------------
  free(x, z) {
    const a = Math.floor(x / CELL),
      c = Math.floor(z / CELL),
      k = c * this.n + a;
    return a >= 0 && c >= 0 && a < this.n && c < this.n && this.open[k] === 1 && !this.blocked[k];
  }
  /** Pushes a round body out of anything solid. Returns true if it touched. */
  collide(e, r = e.r) {
    let hit = false;
    const x0 = Math.floor((e.x - r) / CELL),
      x1 = Math.floor((e.x + r) / CELL),
      z0 = Math.floor((e.z - r) / CELL),
      z1 = Math.floor((e.z + r) / CELL);
    for (let p = 0; p < 2; p++)
      for (let c = z0; c <= z1; c++)
        for (let a = x0; a <= x1; a++) {
          if (this.free(a * CELL + 1, c * CELL + 1)) continue;
          const nx = clamp(e.x, a * CELL, a * CELL + CELL),
            nz = clamp(e.z, c * CELL, c * CELL + CELL),
            dx = e.x - nx,
            dz = e.z - nz,
            d = Math.hypot(dx, dz);
          if (d >= r) continue;
          hit = true;
          if (d > 1e-4) {
            e.x = nx + (dx / d) * r;
            e.z = nz + (dz / d) * r;
          } else {
            const o = [
              [a * CELL - r - e.x, 0],
              [a * CELL + CELL + r - e.x, 0],
              [0, c * CELL - r - e.z],
              [0, c * CELL + CELL + r - e.z],
            ].sort((u, v) => Math.abs(u[0] + u[1]) - Math.abs(v[0] + v[1]))[0];
            e.x += o[0];
            e.z += o[1];
          }
        }
    for (let c = z0; c <= z1; c++)
      for (let a = x0; a <= x1; a++)
        for (const t of this.grid.get(c * this.n + a) || []) {
          const dx = e.x - t.x,
            dz = e.z - t.z,
            d = Math.hypot(dx, dz),
            m = t.r + r;
          if (d < m) {
            hit = true;
            e.x = t.x + (dx / (d || 1)) * m;
            e.z = t.z + (dz / (d || 1)) * m;
          }
        }
    return hit;
  }
  sees(a, b, pad = 0) {
    const d = Math.hypot(b.x - a.x, b.z - a.z),
      n = Math.ceil(d / 0.8),
      px = (-(b.z - a.z) / (d || 1)) * pad,
      pz = ((b.x - a.x) / (d || 1)) * pad;
    for (let i = 1; i < n; i++) {
      const t = i / n,
        x = a.x + (b.x - a.x) * t,
        z = a.z + (b.z - a.z) * t;
      if (!this.free(x + px, z + pz) || (pad && !this.free(x - px, z - pz))) return false;
      // Someone who wants to walk there also minds what stands on the way.
      if (pad && t * d > 1 && (1 - t) * d > 2 && this.inside(x, z, pad * 0.7)) return false;
    }
    return true;
  }
  /** The nearest standable point to x, z. */
  near(x, z, max = 12) {
    const ok = (x, z) => this.free(x, z) && !this.inside(x, z, 0.4);
    if (ok(x, z)) return { x, z };
    for (let d = 0.8; d < max; d += 0.8)
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU,
          X = x + Math.cos(a) * d,
          Z = z + Math.sin(a) * d;
        if (ok(X, Z)) return { x: X, z: Z };
      }
    return { x: this.start.x, z: this.start.z };
  }
  /** Walking distance to the player from every cell nearby. */
  spread(l) {
    const N = this.n,
      from = l.map((p) => Math.floor(p.z / CELL) * N + Math.floor(p.x / CELL)),
      key = from.join();
    if (key === this.flowAt) return;
    this.flowAt = key;
    const f = this.flow.fill(65535),
      far = [from];
    for (const s of from) f[s] = 0;
    // Cells with something in them count as a longer way.
    for (let d = 0; d < 46; d++)
      for (const k of far[d] || [])
        if (f[k] === d)
          for (const n of [k + 1, k - 1, k + N, k - N]) {
            const e = d + (this.hard[n] ? 4 : 1);
            if (this.open[n] && !this.blocked[n] && f[n] > e) {
              f[n] = e;
              (far[e] ||= []).push(n);
            }
          }
  }
  /** Direction for a walker at e towards the nearest player, around walls. */
  way2player(e) {
    const N = this.n,
      a = Math.floor(e.x / CELL),
      c = Math.floor(e.z / CELL);
    let best = this.flow[c * N + a] ?? 65535,
      bx = 0,
      bz = 0;
    if (best === 65535) return null;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        if (!i && !j) continue;
        if (i && j && (!this.free((a + i) * 2 + 1, c * 2 + 1) || !this.free(a * 2 + 1, (c + j) * 2 + 1))) continue;
        const v = this.flow[(c + j) * N + a + i];
        if (v < best) {
          best = v;
          bx = i;
          bz = j;
        }
      }
    return bx || bz ? Math.atan2((a + bx) * 2 + 1 - e.x, (c + bz) * 2 + 1 - e.z) : null;
  }

  // Life ------------------------------------------------------------------------
  /** p: the middle of what is seen. heroes: everybody who walks here. */
  update(dt, p, heroes) {
    for (const h of heroes) {
      const a = Math.floor(h.x / CELL),
        c = Math.floor(h.z / CELL),
        k = c * this.n + a;
      if (h.cell === k && h.land === this.seen) continue;
      h.cell = k;
      h.land = this.seen;
      for (let j = -8; j <= 8; j++)
        for (let i = -8; i <= 8; i++)
          if (i * i + j * j < 70) {
            const k = (c + j) * this.n + a + i;
            if (k >= 0 && k < this.seen.length) this.seen[k] = 1;
          }
    }
    this.spread(heroes);
    for (const t of this.torches) {
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      if (d > 26) continue;
      G.gfx.light(t.x, 2.2, t.z, t.c, 15 + Math.sin(U.uTime.value * 9 + t.x) * 2.5, 9);
      t.a = (t.a || 0) + dt * 14;
      while (t.a > 1) {
        t.a--;
        const c0 = col(t.c, 2),
          c1 = col(t.c, 0.6);
        G.fx.p.emit({
          p: [t.x + R.range(-0.07, 0.07), 2.1, t.z + R.range(-0.07, 0.07)],
          v: [0, R.range(0.8, 1.7), 0],
          life: R.range(0.3, 0.6),
          s0: 0.24,
          s1: 0.05,
          c0,
          c1,
          k: 5,
          w: 0.1,
        });
      }
    }
    for (const f of this.fires) {
      if (Math.hypot(f.x - p.x, f.z - p.z) > 26) continue;
      if (R() < dt * 34) G.fx.flames(f.x, 0.25, f.z, 0.22, 1, 'fire', 0.8, 2.6);
      if (R() < dt * 5) G.fx.embers(f.x, 0.5, f.z, 0.3, 1, 'fire', 3);
    }
    for (const l of this.lamps) {
      const d = Math.hypot(l.x - p.x, l.z - p.z);
      if (d < 24) G.gfx.light(l.x, l.y, l.z, l.c, l.k * (1 + Math.sin(U.uTime.value * 3 + l.x * 7) * 0.08) * Math.min(1, (24 - d) / 5), 7);
    }
    this.air += dt * 30;
    const F = G.fx.p,
      W = () => [p.x + R.range(-17, 17), p.z + R.range(-17, 17)];
    while (this.air > 1) {
      this.air--;
      const [x, z] = W();
      switch (this.b.air) {
        case 'fog':
          if (R() < 0.2)
            F.emit({ p: [x, 0.3, z], v: [0.4, 0.02, 0.2], life: 6, s0: 2.5, s1: 4.5, c0: col('#5c8078', 0.13), k: SMOKE, add: 0.55, spin: 0.05 });
          else if (R() < 0.3)
            F.emit({ p: [x, R.range(3, 7), z], v: [0.5, -0.6, 0.3], life: 6, s0: 0.09, c0: col('#584a30', 0.7), k: LEAF, add: 0, spin: 2, w: 1.5 }); // falls through
        case 'firefly':
          if (R() < 0.12)
            F.emit({
              p: [x, R.range(0.3, 2), z],
              v: [R.range(-0.3, 0.3), 0.1, R.range(-0.3, 0.3)],
              life: 4,
              s0: 0.055,
              c0: col('#b0ff80', 3),
              k: GLOW,
              w: 1.6,
            });
          break;
        case 'dust':
          if (R() < 0.5)
            F.emit({ p: [x, R.range(0.3, 3), z], v: [0.05, R.range(-0.1, 0.12), 0.05], life: 5, s0: 0.03, c0: col('#90c0a8', 0.9), k: GLOW, w: 0.7 });
          break;
        case 'ember':
          F.emit({
            p: [x, 0.1, z],
            v: [R.range(0.2, 0.9), R.range(0.6, 1.8), R.range(-0.2, 0.5)],
            life: R.range(2, 4),
            s0: 0.045,
            s1: 0.015,
            c0: col('#ffa040', 4),
            c1: col('#ff3008', 1.5),
            k: GLOW,
            w: 1.4,
          });
          if (R() < 0.3)
            F.emit({ p: [x, R.range(3, 8), z], v: [0.4, -0.7, 0.2], life: 6, s0: 0.035, c0: col('#706058', 0.6), k: LEAF, add: 0, w: 1, spin: 2 });
          break;
        case 'snow':
          for (let i = 0; i < 4; i++) {
            const [X, Z] = W();
            F.emit({
              p: [X + 3, R.range(4, 9), Z],
              v: [-1.7, R.range(-2.6, -1.5), 0.6],
              life: 4,
              s0: R.range(0.025, 0.055),
              c0: col('#e8f4ff', 1.1),
              k: GLOW,
              add: 0.3,
              w: 0.8,
            });
          }
          break;
        case 'void':
          F.emit({
            p: [x, R.range(-5, 0), z],
            v: [0, R.range(0.6, 1.8), 0],
            life: 5,
            s0: R.range(0.03, 0.08),
            c0: R() < 0.4 ? col('#ffc060', 3) : col('#9060ff', 2.5),
            k: R() < 0.2 ? SHARD : GLOW,
            w: 0.8,
            spin: 1,
          });
          if (R() < 0.12) F.emit({ p: [x, -7, z], v: [0.2, 0, 0.1], life: 8, s0: 5, s1: 8, c0: col('#4a208c', 0.3), k: SMOKE, add: 1, spin: 0.05 });
      }
    }
  }
}
