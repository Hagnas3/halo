/** Figures of the enemies in horde.js. Bones, poses and parts work as in rigs.js,
 * which hands over the tools they share. */
import { eyes, geo } from './geo.js';
import { add, biped, quad } from './moves.js';
import { clamp, smooth } from './util.js';

const PI = Math.PI;
const SIDES = [
  ['L', 1],
  ['R', -1],
];

export const figures = ({ BONES, QBONES, limbs, hound }) => ({
  // A boar the size of a cart, with a back full of moss and old arrows.
  tusker: {
    four: true,
    bones: QBONES(0.62, 0.5, 0.2, true),
    pose: (e, j) => quad(e, j, { crouch: 0.35 }),
    parts: () => {
      const A = '#3a2c22',
        B = '#5c4836',
        d = {
          hips: geo((g) => {
            g.loft(
              [
                [0, 0.02, -0.25, 0.27],
                [0, 0.1, 0.05, 0.35],
                [0, 0.12, 0.3, 0.34],
                [0, 0.08, 0.52, 0.22],
              ],
              { c: A, c2: B, seg: 8, j: 0.05 },
            );
            for (let i = 0; i < 6; i++)
              g.cone(0.07, 0.34, { p: [0, 0.47 - Math.abs(i - 3.5) * 0.02, -0.2 + i * 0.13], r: [-0.7, 0, 0], c: '#17110d', c2: '#6c5a44', seg: 4 });
            g.sph(0.17, { p: [0.14, 0.38, 0.05], s: [1, 0.45, 1.4], c: '#3c5230', j: 0.05 });
            g.cyl(0.012, 0.012, 0.5, { p: [-0.2, 0.52, 0.12], r: [-0.5, 0, 0.5], c: '#8a7450', seg: 4 });
          }),
          rump: geo((g) =>
            g.loft(
              [
                [0, -0.02, -0.42, 0.14],
                [0, 0.02, -0.26, 0.25],
                [0, 0.02, 0.02, 0.28],
              ],
              { c: A, c2: B, seg: 8, j: 0.05 },
            ),
          ),
          head: geo((g) => {
            g.loft(
              [
                [0, 0, -0.02, 0.22],
                [0, -0.04, 0.2, 0.19],
                [0, -0.12, 0.42, 0.11],
                [0, -0.14, 0.52, 0.1],
              ],
              { c: B, c2: A, seg: 7 },
            );
            g.cyl(0.1, 0.1, 0.05, { p: [0, -0.14, 0.54], r: [PI / 2, 0, 0], c: '#7c5c50' });
            eyes(g, 0.12, 0.05, 0.26, '#ff7030', 0.03);
            g.mirror((s) => {
              g.cone(0.06, 0.2, { p: [s * 0.16, 0.2, 0.02], r: [-0.3, 0, -s * 0.6], c: A, seg: 4 });
              g.loft(
                [
                  [s * 0.09, -0.16, 0.42, 0.04],
                  [s * 0.22, -0.12, 0.54, 0.034],
                  [s * 0.24, 0.08, 0.62, 0.006],
                ],
                { c: '#8d8468', c2: '#ece4cc', seg: 5 },
              );
            });
          }),
          jaw: geo((g) => g.box(0.15, 0.06, 0.3, { p: [0, -0.16, 0.2], c: A, taper: 0.8 })),
          tail: geo((g) => g.cone(0.03, 0.3, { p: [0, -0.1, -0.08], r: [PI - 0.6, 0, 0], c: '#17110d', seg: 4 })),
        };
      for (const l of ['FL', 'FR', 'BL', 'BR']) {
        const b = l[0] === 'B' ? 0.087 : -0.062;
        d['leg' + l] = geo((g) =>
          g.loft(
            [
              [0, 0.04, 0, 0.14],
              [0, -0.29, b, 0.07],
            ],
            { c: A, c2: B, seg: 6 },
          ),
        );
        d['foot' + l] = geo((g) =>
          g
            .loft(
              [
                [0, 0.02, 0, 0.065],
                [0, -0.26, -b, 0.045],
              ],
              { c: A, seg: 6 },
            )
            .box(0.11, 0.08, 0.13, { p: [0, -0.29, 0.02 - b], c: '#17110d' }),
        );
      }
      return d;
    },
  },

  // Hangs over the fight on black wings, and drops.
  raven: {
    bones: {
      hips: [null, 0, 1.95, 0],
      head: ['hips', 0, 0.06, 0.2],
      tail: ['hips', 0, 0.02, -0.2],
      wingL: ['hips', 0.08, 0.06, 0.03],
      tipL: ['wingL', 0.4, 0, 0],
      wingR: ['hips', -0.08, 0.06, 0.03],
      tipR: ['wingR', -0.4, 0, 0],
    },
    pose: (e, j) => {
      const dive = e.dive || 0,
        w = e.clock * (7 + 5 * e.run) + e.seed * 7,
        f = Math.sin(w) * (1 - dive),
        up = Math.max(0, dive * 4 * (1 - dive));
      add(j, 'hips_', 0, -Math.cos(w) * 0.09 * (1 - dive) + Math.sin(e.clock * 0.9 + e.seed * 5) * 0.2 - 1.1 * dive, 0);
      add(j, 'hips', 0.15 + 0.35 * (e.fx || 0) + 0.7 * up, 0, -(e.sx || 0) * 0.4 - (e.tv || 0) * 0.13);
      add(j, 'head', -0.2 - 0.4 * dive, (e.gz || 0) * 0.7, 0);
      add(j, 'tail', 0.1 + Math.sin(w * 0.5) * 0.1 - 0.3 * dive, 0, (e.tv || 0) * 0.1);
      for (const [S, s] of SIDES) {
        add(j, 'wing' + S, 0, s * 0.75 * dive, s * (f * 0.75 + 0.12 + 0.35 * dive));
        add(j, 'tip' + S, 0, s * 0.65 * dive, s * (Math.sin(w - 0.9) * 0.6 * (1 - dive) - 0.1));
      }
    },
    parts: () => {
      const A = '#14141c',
        B = '#363a4c',
        d = {
          hips: geo((g) => {
            g.loft(
              [
                [0, 0, -0.26, 0.05],
                [0, -0.01, -0.08, 0.13],
                [0, 0.02, 0.12, 0.13],
                [0, 0.06, 0.24, 0.07],
              ],
              { c: A, c2: B, seg: 7 },
            );
            g.mirror((s) => {
              for (let i = -1; i <= 1; i++)
                g.cone(0.012, 0.14, { p: [s * 0.06 + i * 0.025, -0.16, 0.02], r: [PI - 0.3, 0, 0], c: '#8a7450', seg: 4 });
            });
          }),
          head: geo((g) => {
            g.sph(0.095, { p: [0, 0.03, 0.03], c: B }).cone(0.045, 0.24, { p: [0, 0, 0.18], r: [PI / 2 + 0.15, 0, 0], c: '#a89468', seg: 4 });
            eyes(g, 0.06, 0.055, 0.075, '#ffd040', 0.024, 5);
          }),
          tail: geo((g) => {
            for (let i = -1; i <= 1; i++) g.box(0.07, 0.015, 0.3, { p: [i * 0.055, 0, -0.14], r: [0, -i * 0.25, 0], c: A, c2: B });
          }),
        };
      for (const [S, s] of SIDES) {
        d['wing' + S] = geo((g) => {
          g.box(0.42, 0.045, 0.1, { p: [s * 0.2, 0, 0.08], c: B });
          for (let i = 0; i < 3; i++) g.box(0.14, 0.015, 0.34, { p: [s * (0.07 + i * 0.13), -0.005, -0.09], c: A, c2: B });
        });
        d['tip' + S] = geo((g) => {
          for (let i = 0; i < 4; i++)
            g.box(0.11, 0.014, 0.44 - i * 0.03, { p: [s * (0.05 + i * 0.09), 0, -0.08 + i * 0.03], r: [0, -s * i * 0.28, 0], c: A, c2: B });
        });
      }
      return d;
    },
  },

  // An old woman in roots and antlers, who asks the wood for help.
  seer: {
    bones: BONES(1),
    pose: (e, j) => biped(e, j, { lean: 0.28, crouch: 0.2, hold: 'staff', sway: 1.3 }),
    parts: () =>
      limbs(
        {
          hips: geo((g) => {
            g.cone(0.36, 0.95, { p: [0, -0.38, 0], c: '#1d2018', c2: '#46503a', seg: 8, j: 0.08 });
            for (let i = 0; i < 5; i++)
              g.cone(0.03, 0.18, { p: [Math.cos(i * 1.3) * 0.2, 0, Math.sin(i * 1.3) * 0.18], r: [PI, 0, 0], c: '#d8d0b4', seg: 4 });
          }),
          torso: geo((g) => {
            g.box(0.34, 0.54, 0.24, { p: [0, 0.27, 0], c: '#2c3226', c2: '#5c6448', taper: 1.15, j: 0.05 });
            for (let i = 0; i < 12; i++) {
              const a = (i / 12) * PI * 2;
              g.cone(0.07, 0.26, {
                p: [Math.cos(a) * 0.24, 0.5, Math.sin(a) * 0.17],
                r: [PI - Math.sin(a) * 0.5, 0, Math.cos(a) * 0.6],
                c: '#14161c',
                c2: '#343c44',
                seg: 4,
              });
            }
          }),
          head: geo((g) => {
            g.sph(0.13, { p: [0, 0.11, 0.03], c: '#a89c80' })
              .cone(0.2, 0.36, { p: [0, 0.2, -0.05], r: [-0.4, 0, 0], c: '#2c3226', c2: '#1d2018', seg: 7 })
              .box(0.2, 0.06, 0.05, { p: [0, 0.13, 0.13], c: '#4a1c18' });
            eyes(g, 0.05, 0.13, 0.165, '#a0ff60', 0.024, 5);
            g.mirror((s) => {
              g.loft(
                [
                  [s * 0.08, 0.28, 0, 0.032],
                  [s * 0.26, 0.48, -0.04, 0.026],
                  [s * 0.24, 0.78, 0.02, 0.006],
                ],
                { c: '#4c3c2a', c2: '#a08c68', seg: 5 },
              )
                .cone(0.02, 0.2, { p: [s * 0.36, 0.5, 0.02], r: [0, 0, -s * 1.1], c: '#a08c68', seg: 4 })
                .cone(0.018, 0.17, { p: [s * 0.17, 0.66, 0.03], r: [0, 0, s * 0.6], c: '#a08c68', seg: 4 });
            });
          }),
          armL: geo((g) => g.cyl(0.07, 0.1, 0.36, { p: [0, -0.17, 0], c: '#2c3226', seg: 6 })),
          armR: geo((g) => g.cyl(0.07, 0.1, 0.36, { p: [0, -0.17, 0], c: '#2c3226', seg: 6 })),
        },
        { skin: '#8c8268', cloth: '#1d2018', t: 0.7 },
      ),
  },

  // Eight legs, and a back marked with runes nobody carved.
  weaver: {
    four: true,
    bones: {
      hips: [null, 0, 0.55, 0],
      rump: ['hips', 0, 0.08, -0.2],
      head: ['hips', 0, 0, 0.24],
      ...Object.fromEntries(
        [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => {
          const s = i % 2 ? -1 : 1,
            k = i >> 1;
          return [
            ['leg' + i, ['hips', s * 0.15, 0, 0.18 - k * 0.11]],
            ['foot' + i, ['leg' + i, s * 0.42, 0.34, 0]],
          ];
        }),
      ),
    },
    pose: (e, j) => {
      const w = e.walk * 1.5,
        amp = Math.min(0.42, (e.amp || 0) * 0.7),
        a = e.act && !['bite', 'spit'].includes(e.act.n) ? 0 : 1,
        still = 1 - e.run,
        dead = e.dead ? smooth(clamp(e.dead * 1.4)) : 0;
      add(j, 'hips_', 0, Math.sin(e.clock * 2.2 + e.seed) * 0.02 * still + Math.abs(Math.cos(w)) * 0.03 * e.run - 0.06 * (e.alert ?? 1), 0);
      add(j, 'hips', 0, -(e.lag || 0) * 0.4, -(e.tv || 0) * 0.03);
      add(
        j,
        'rump',
        -0.15 + Math.sin(e.clock * 1.7 + e.seed) * 0.05 + (e.act?.n === 'spit' ? -0.9 * Math.sin(clamp(e.act.t) * PI) : 0),
        (e.lag || 0) * 0.5,
        0,
      );
      add(j, 'head', 0, (e.gz || 0) * 0.7 * a, 0);
      for (let i = 0; i < 8; i++) {
        const s = i % 2 ? -1 : 1,
          k = i >> 1,
          q = w + ((k + (i % 2)) % 2) * PI,
          up = Math.max(0, Math.cos(q)) * (e.run > 0.05 ? 1 : (e.pivot || 0) * 0.6),
          // Front pair lifted in threat when it is about to strike.
          rear = k === 0 && e.act?.n === 'bite' ? Math.sin(clamp(e.act.t * 1.8) * PI) : 0,
          to = -0.95 + k * 0.62 + Math.sin(q) * amp * (e.ds ?? 1) * (e.lf ?? 1);
        add(j, 'leg' + i, 0, s * to * (1 - 0.3 * rear), s * (up * 0.35 + rear * 0.8 + 0.7 * dead + Math.sin(e.clock * 3 + i * 2.1) * 0.015));
        add(j, 'foot' + i, 0, 0, s * (up * 0.15 + rear * 0.5 - 1.3 * dead));
      }
    },
    parts: () => {
      const A = '#1e1a24',
        B = '#4c4458',
        d = {
          hips: geo((g) => g.sph(0.2, { p: [0, 0.02, 0.02], s: [1, 0.7, 1.3], c: A, c2: B, j: 0.03 })),
          rump: geo((g) => {
            g.sph(0.33, { p: [0, 0.12, -0.28], s: [1, 0.88, 1.2], c: A, c2: B, j: 0.04 });
            g.box(0.03, 0.02, 0.36, { p: [0, 0.41, -0.28], c: '#a0ff70', glow: 1.4 });
            g.mirror((s) => {
              g.box(0.03, 0.02, 0.17, { p: [s * 0.055, 0.4, -0.2], r: [0, s * 0.9, 0], c: '#a0ff70', glow: 1.4 });
              g.box(0.03, 0.02, 0.17, { p: [s * 0.055, 0.4, -0.34], r: [0, s * 0.9, 0], c: '#a0ff70', glow: 1.4 });
            });
            for (let i = 0; i < 8; i++)
              g.cone(0.02, 0.17, {
                p: [Math.cos(i * 0.8) * 0.3, 0.2, -0.28 + Math.sin(i * 0.8) * 0.36],
                r: [Math.sin(i * 0.8), 0, -Math.cos(i * 0.8)],
                c: B,
                seg: 4,
              });
          }),
          head: geo((g) => {
            g.sph(0.14, { p: [0, 0, 0.06], c: A, c2: B });
            eyes(g, 0.045, 0.06, 0.17, '#c0ff70', 0.03, 5);
            eyes(g, 0.095, 0.075, 0.12, '#c0ff70', 0.02, 5);
            g.mirror((s) =>
              g.loft(
                [
                  [s * 0.06, -0.05, 0.14, 0.035],
                  [s * 0.09, -0.12, 0.25, 0.025],
                  [s * 0.04, -0.24, 0.27, 0.004],
                ],
                { c: '#5c2430', c2: '#c8b89c', seg: 5 },
              ),
            );
          }),
        };
      for (let i = 0; i < 8; i++) {
        const s = i % 2 ? -1 : 1;
        d['leg' + i] = geo((g) =>
          g.loft(
            [
              [0, 0, 0, 0.055],
              [s * 0.24, 0.24, 0, 0.045],
              [s * 0.42, 0.34, 0, 0.04],
            ],
            { c: A, c2: B, seg: 5 },
          ),
        );
        d['foot' + i] = geo((g) =>
          g.sph(0.045, { c: B }).loft(
            [
              [0, 0, 0, 0.038],
              [s * 0.16, -0.38, 0, 0.028],
              [s * 0.2, -0.8, 0, 0.005],
            ],
            { c: B, c2: A, seg: 5 },
          ),
        );
      }
      return d;
    },
  },

  // A drowned monk as wide as a door, who still rings for prayer.
  bellman: {
    bones: BONES(1.25, 1.5),
    pose: (e, j) => biped(e, j, { lean: 0.2, k: 1.25, crouch: 0.2, hold: 'great', sway: 1.9 }),
    parts: () =>
      limbs(
        {
          hips: geo((g) =>
            g
              .cone(0.52, 1.15, { p: [0, -0.4, 0], c: '#1c1a22', c2: '#3c3444', seg: 9, j: 0.06 })
              .tor(0.32, 0.04, { p: [0, 0.08, 0], r: [PI / 2, 0, 0], c: '#a8843c', seg: 9 }),
          ),
          torso: geo((g) => {
            g.box(0.6, 0.72, 0.46, { p: [0, 0.34, 0], c: '#2c2634', c2: '#54485c', taper: 1.12, j: 0.06 }).sph(0.32, {
              p: [0, 0.28, 0.13],
              c: '#3c3444',
              s: [1, 1, 0.8],
            });
            for (let i = 0; i < 9; i++) g.sph(0.045, { p: [-0.26 + i * 0.065, 0.6 - Math.sin((i / 8) * PI) * 0.3, 0.33], c: '#d8cfa8', d: 0 });
          }),
          head: geo((g) => {
            g.cone(0.27, 0.6, { p: [0, 0.2, -0.05], r: [-0.25, 0, 0], c: '#54485c', c2: '#2c2634', seg: 8 }).sph(0.16, {
              p: [0, 0.08, 0.08],
              c: '#0c0a10',
            });
            eyes(g, 0.06, 0.1, 0.2, '#ffc860', 0.032, 5);
          }),
          armL: geo((g) => g.cyl(0.12, 0.16, 0.46, { p: [0, -0.2, 0], c: '#2c2634', seg: 7 })),
          armR: geo((g) => g.cyl(0.12, 0.16, 0.46, { p: [0, -0.2, 0], c: '#2c2634', seg: 7 })),
        },
        { skin: '#7c8478', cloth: '#1c1a22', k: 1.25, t: 1.4 },
      ),
  },

  // Chained to a forge that is gone, still at work.
  thrall: {
    bones: BONES(1.08, 1.3),
    pose: (e, j) => biped(e, j, { lean: 0.16, k: 1.08, crouch: 0.35, hold: 'one', sway: 1.4 }),
    parts: () =>
      limbs(
        {
          hips: geo((g) => {
            g.box(0.4, 0.24, 0.28, { c: '#2a1d16' }).box(0.36, 0.62, 0.05, { p: [0, -0.24, 0.16], c: '#4a3222', c2: '#2a1d16', j: 0.03 });
          }),
          torso: geo((g) => {
            g.box(0.5, 0.6, 0.32, { p: [0, 0.3, 0], c: '#4c3830', c2: '#7c5c4c', taper: 1.22, j: 0.04 })
              .box(0.4, 0.42, 0.06, { p: [0, 0.22, 0.17], c: '#4a3222' })
              .tor(0.17, 0.035, { p: [0, 0.6, 0.02], r: [PI / 2, 0, 0], c: '#4c4642', seg: 8 });
            for (const [x, y, a] of [
              [0.14, 0.44, 0.6],
              [-0.12, 0.38, -0.4],
              [0.02, 0.5, 0.1],
            ])
              g.box(0.03, 0.16, 0.02, { p: [x, y, 0.21], r: [0, 0, a], c: '#ff7020', glow: 2 });
          }),
          head: geo((g) => {
            g.cyl(0.14, 0.16, 0.3, { p: [0, 0.14, 0.01], c: '#4c4642', c2: '#8a8078', seg: 8 })
              .box(0.2, 0.045, 0.05, { p: [0, 0.17, 0.14], c: '#ff9030', glow: 3 })
              .box(0.05, 0.16, 0.04, { p: [0, 0.05, 0.155], c: '#2c2624' });
          }),
          foreL: geo((g) =>
            g.cyl(0.1, 0.08, 0.36, { p: [0, -0.18, 0], c: '#3c2c22', c2: '#5c4432' }).box(0.13, 0.14, 0.13, { p: [0, -0.4, 0.01], c: '#2a1d16' }),
          ),
          foreR: geo((g) =>
            g.cyl(0.1, 0.08, 0.36, { p: [0, -0.18, 0], c: '#3c2c22', c2: '#5c4432' }).box(0.13, 0.14, 0.13, { p: [0, -0.4, 0.01], c: '#2a1d16' }),
          ),
        },
        { skin: '#7c5c4c', cloth: '#2a1d16', k: 1.08, t: 1.25 },
      ),
  },

  // Low, wide, and full of fire.
  salamander: {
    four: true,
    bones: { ...QBONES(0.36, 0.52, 0.26, true), tail2: ['tail', 0, -0.03, -0.5], tail3: ['tail2', 0, -0.02, -0.45] },
    pose: (e, j) => {
      quad(e, j, { crouch: 0.3 });
      // The whole spine swings from side to side with the steps.
      const s = Math.sin(e.walk) * 0.28 * e.run;
      add(j, 'hips', 0, s);
      add(j, 'rump', 0, -s * 1.8);
      add(j, 'head', 0, -s * 0.8);
      add(j, 'tail', -0.12 - 0.35 * e.run, s * 1.2);
      for (const [i, n] of ['tail2', 'tail3'].entries())
        add(j, n, 0.05, Math.sin(e.clock * 2.4 - i * 0.9 + e.seed) * 0.25 + Math.sin(e.walk - i - 1) * 0.3 * e.run, 0);
      for (const l of ['FL', 'FR', 'BL', 'BR']) add(j, 'leg' + l, 0, 0, l[1] === 'L' ? 0.5 : -0.5);
    },
    parts: () => {
      const A = '#2c1a18',
        B = '#6c3424',
        G2 = '#ff7a20',
        d = {
          hips: geo((g) => {
            g.loft(
              [
                [0, 0, -0.2, 0.24],
                [0, 0.02, 0.1, 0.27],
                [0, 0.02, 0.4, 0.2],
                [0, 0.03, 0.55, 0.15],
              ],
              { c: A, c2: B, seg: 8, j: 0.03 },
            );
            for (let i = 0; i < 4; i++) g.rock(0.1, { p: [(i % 2 ? 1 : -1) * 0.07, 0.24, -0.08 + i * 0.15], c: '#1c1210', c2: G2, glow: 0.35 });
          }),
          rump: geo((g) => {
            g.loft(
              [
                [0, 0, -0.46, 0.13],
                [0, 0, -0.25, 0.21],
                [0, 0, 0.02, 0.24],
              ],
              { c: A, c2: B, seg: 8, j: 0.03 },
            );
            for (let i = 0; i < 3; i++) g.rock(0.085, { p: [(i % 2 ? 1 : -1) * 0.05, 0.2, -0.34 + i * 0.14], c: '#1c1210', c2: G2, glow: 0.35 });
          }),
          head: geo((g) => {
            g.loft(
              [
                [0, 0, -0.04, 0.16],
                [0, 0.02, 0.14, 0.2],
                [0, 0, 0.36, 0.15],
                [0, -0.02, 0.5, 0.07],
              ],
              { c: B, c2: A, seg: 7 },
            );
            eyes(g, 0.15, 0.14, 0.18, '#ffd040', 0.04);
            g.mirror((s) => {
              for (let i = 0; i < 3; i++)
                g.cone(0.025, 0.2, {
                  p: [s * (0.2 + i * 0.01), 0.05 - i * 0.07, -0.02],
                  r: [-0.5, 0, -s * (1.2 + i * 0.3)],
                  c: B,
                  c2: G2,
                  glow: 0.8,
                  seg: 4,
                });
            });
          }),
          jaw: geo((g) =>
            g.box(0.24, 0.05, 0.36, { p: [0, -0.07, 0.18], c: A, taper: 0.8 }).box(0.17, 0.02, 0.28, { p: [0, -0.035, 0.18], c: G2, glow: 2.4 }),
          ),
        };
      for (const [n, r, r2, l] of [
        ['tail', 0.13, 0.1, 0.52],
        ['tail2', 0.1, 0.065, 0.47],
        ['tail3', 0.065, 0.01, 0.5],
      ])
        d[n] = geo((g) => {
          g.loft(
            [
              [0, 0, 0.03, r],
              [0, -0.03, -l, r2],
            ],
            { c: B, c2: A, seg: 6 },
          );
          if (n === 'tail3') g.cone(0.08, 0.32, { p: [0, 0.03, -0.45], r: [-PI / 2, 0, 0], c: G2, c2: '#ffe080', glow: 2, seg: 5 });
        });
      for (const l of ['FL', 'FR', 'BL', 'BR']) {
        const b = l[0] === 'B' ? 0.05 : -0.036;
        d['leg' + l] = geo((g) =>
          g.loft(
            [
              [0, 0.03, 0, 0.095],
              [0, -0.17, b, 0.06],
            ],
            { c: B, seg: 5 },
          ),
        );
        d['foot' + l] = geo((g) => {
          g.loft(
            [
              [0, 0.01, 0, 0.055],
              [0, -0.16, -b, 0.045],
            ],
            { c: A, seg: 5 },
          );
          for (let i = -1; i <= 1; i++) g.cone(0.02, 0.13, { p: [i * 0.045, -0.17, 0.08 - b], r: [PI / 2 + 0.2, 0, -i * 0.4], c: '#17100c', seg: 4 });
        });
      }
      return d;
    },
  },

  // Bearskin and two axes.
  berserk: {
    bones: BONES(1.1, 1.15),
    pose: (e, j) => biped(e, j, { lean: 0.24, k: 1.1, crouch: 0.4, hold: 'dual', sway: 1.5 }),
    parts: () =>
      limbs(
        {
          hips: geo((g) => {
            g.box(0.36, 0.22, 0.25, { c: '#33261c' });
            for (let i = 0; i < 9; i++) {
              const a = (i / 9) * PI * 2;
              g.cone(0.09, 0.4, { p: [Math.cos(a) * 0.18, -0.2, Math.sin(a) * 0.14], r: [PI, 0, 0], c: '#8c7c68', c2: '#6c665c', seg: 4 });
            }
          }),
          torso: geo((g) => {
            g.box(0.44, 0.58, 0.27, { p: [0, 0.29, 0], c: '#8a7468', c2: '#b89c88', taper: 1.22, j: 0.03 });
            g.box(0.05, 0.4, 0.02, { p: [0.1, 0.36, 0.165], r: [0, 0, 0.3], c: '#2c50a0' }).box(0.05, 0.4, 0.02, {
              p: [-0.1, 0.36, 0.165],
              r: [0, 0, -0.3],
              c: '#2c50a0',
            });
            for (let i = 0; i < 13; i++) {
              const a = (i / 13) * PI * 2;
              g.cone(0.11, 0.32, {
                p: [Math.cos(a) * 0.32, 0.56, Math.sin(a) * 0.18 - 0.03],
                r: [PI - Math.sin(a) * 0.6, 0, Math.cos(a) * 0.9],
                c: '#a89884',
                c2: '#5c4c3e',
                seg: 4,
              });
            }
          }),
          head: geo((g) => {
            g.sph(0.13, { p: [0, 0.08, 0.05], c: '#b89c88' }).cone(0.09, 0.26, { p: [0, -0.06, 0.12], r: [PI - 0.3, 0, 0], c: '#a85c24', seg: 5 });
            // The head of the bear over his own.
            g.sph(0.2, { p: [0, 0.21, 0], s: [1, 0.85, 1.1], c: '#5c4c3e', c2: '#a89884', j: 0.02 })
              .box(0.17, 0.1, 0.2, { p: [0, 0.2, 0.2], c: '#a89884', taper: 0.8 })
              .sph(0.035, { p: [0, 0.24, 0.31], c: '#17110d' });
            g.mirror((s) =>
              g
                .sph(0.06, { p: [s * 0.14, 0.36, -0.03], c: '#5c4c3e' })
                .cone(0.016, 0.08, { p: [s * 0.06, 0.12, 0.28], r: [PI, 0, 0], c: '#fff8e0', seg: 4 }),
            );
            eyes(g, 0.05, 0.1, 0.165, '#80d8ff', 0.026, 5);
          }),
          cape: geo((g) => g.box(0.5, 0.9, 0.06, { p: [0, -0.4, 0], c: '#5c4c3e', c2: '#a89884', taper: 1.1, j: 0.1 })),
        },
        { skin: '#a88c78', cloth: '#4c4034', k: 1.1, t: 1.05 },
      ),
  },

  howler: hound({ a: '#a8b4c4', b: '#6c7c94', d: '#c8d4e0', e: '#d8ecff', g: '#f4fcff', i: '#60d8ff' }),

  // An eye that was looking at the sun when it went out.
  gazer: {
    ghost: true,
    fall: 0.4,
    bones: {
      hips: [null, 0, 1.45, 0],
      iris: ['hips', 0, 0, 0],
      lidT: ['hips', 0, 0, 0],
      lidB: ['hips', 0, 0, 0],
      ...Object.fromEntries(
        [0, 1, 2, 3, 4, 5].flatMap((i) => [
          ['ten' + i, ['hips', Math.cos(i * 1.047) * 0.24, -0.3, Math.sin(i * 1.047) * 0.24 - 0.06]],
          ['tip' + i, ['ten' + i, 0, -0.42, 0]],
        ]),
      ),
    },
    pose: (e, j) => {
      const t = e.clock,
        s = e.seed,
        k = e.act?.n === 'gaze' ? smooth(e.act.t / 0.3) * smooth((1 - e.act.t) / 0.15) : 0,
        blink = Math.sin(t * 0.9 + s * 9) > 0.985 && !k ? 1 : 0;
      add(j, 'hips_', 0, Math.sin(t * 1.4 + s) * 0.14, -0.15 * k);
      add(j, 'hips', 0.25 * (e.fx || 0), 0, -(e.sx || 0) * 0.35);
      add(j, 'iris', Math.sin(t * 0.8 + s) * 0.08 * (1 - k), (e.gz || 0) * 0.6 + Math.sin(t * 0.6 + s * 2) * 0.15 * (1 - k), 0);
      // Wide open when it is about to burn something.
      const open = 0.35 + 0.5 * k - 0.85 * blink - (e.stunK || 0) * 0.2 - (e.dead || 0);
      add(j, 'lidT', -open);
      add(j, 'lidB', open * 0.8);
      const p = 1 + Math.sin(t * 40) * 0.015 * k;
      j.hipsS = [p, p, p];
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047,
          w = Math.sin(t * 2 + i * 1.3 + s) * 0.22 - 0.3 * k;
        add(j, 'ten' + i, -Math.sin(a) * w + 0.7 * (e.fx || 0), 0, Math.cos(a) * w - (e.sx || 0) * 0.6);
        add(
          j,
          'tip' + i,
          -Math.sin(a) * Math.sin(t * 2 + i * 1.3 + s - 1) * 0.45 + 0.4 * (e.fx || 0),
          0,
          Math.cos(a) * Math.sin(t * 2 + i * 1.3 + s - 1) * 0.45,
        );
      }
    },
    parts: () => {
      const A = '#241434',
        B = '#5c3478',
        d = {
          hips: geo((g) => {
            g.sph(0.42, { c: '#b8a8c0', c2: '#e8dcec', d: 2, v: 0.05 });
            for (let i = 0; i < 7; i++)
              g.cone(0.06, 0.34, { p: [Math.cos(i * 0.9) * 0.3, Math.sin(i * 0.9) * 0.3, -0.36], r: [-PI / 2, 0, 0], c: A, c2: B, seg: 5 });
          }),
          iris: geo((g) =>
            g
              .cyl(0.2, 0.22, 0.04, { p: [0, 0, 0.39], r: [PI / 2, 0, 0], c: '#ffb030', glow: 2.4, seg: 10 })
              .cyl(0.09, 0.09, 0.05, { p: [0, 0, 0.405], r: [PI / 2, 0, 0], s: [0.6, 1, 1.5], c: '#08040c', seg: 8 }),
          ),
        };
      // Half shells that turn over the eye.
      for (const [n, s] of [
        ['lidT', 1],
        ['lidB', -1],
      ])
        d[n] = geo((g) => {
          for (let r = 0; r < 4; r++)
            for (let i = 0; i < 9; i++) {
              const el = 0.12 + r * 0.42,
                az = -1.7 + i * 0.425,
                R = 0.46;
              g.box(0.22 * Math.cos(el) + 0.05, 0.2, 0.06, {
                p: [Math.sin(az) * Math.cos(el) * R, s * Math.sin(el) * R, Math.cos(az) * Math.cos(el) * R],
                r: [0, az, 0],
                c: r === 0 ? A : B,
                c2: B,
              });
            }
          for (let i = 0; i < 5; i++)
            g.cone(0.022, 0.16, { p: [(i - 2) * 0.13, s * 0.06, 0.5 - Math.abs(i - 2) * 0.05], r: [s > 0 ? 1.2 : 1.9, 0, 0], c: '#c8b0d8', seg: 4 });
        });
      for (let i = 0; i < 6; i++) {
        d['ten' + i] = geo((g) => g.cyl(0.075, 0.045, 0.46, { p: [0, -0.2, 0], c: A, c2: B, seg: 6 }));
        d['tip' + i] = geo((g) => g.cone(0.045, 0.46, { p: [0, -0.2, 0], r: [PI, 0, 0], c: '#c060ff', c2: A, glow: 0.4, seg: 5 }));
      }
      return d;
    },
  },

  // Armour that went on standing watch when nobody was left in it.
  vigil: {
    bones: BONES(1.18, 1.12),
    pose: (e, j) => biped(e, j, { lean: 0.03, k: 1.18, crouch: 0.28, hold: 'great', sway: 0.7 }),
    parts: () =>
      limbs(
        {
          hips: geo((g) => {
            g.box(0.36, 0.2, 0.26, { c: '#1c1826' });
            g.mirror((s) =>
              g
                .box(0.17, 0.42, 0.05, { p: [s * 0.1, -0.2, 0.14], c: '#2c2640', c2: '#54487c', taper: 0.85 })
                .box(0.05, 0.4, 0.24, { p: [s * 0.22, -0.19, 0], c: '#2c2640', c2: '#54487c' }),
            );
          }),
          torso: geo((g) => {
            // Open in front, with only light inside.
            g.box(0.46, 0.58, 0.1, { p: [0, 0.32, -0.12], c: '#2c2640', c2: '#54487c', taper: 1.15 }).sph(0.13, {
              p: [0, 0.36, 0],
              c: '#c060ff',
              glow: 3,
            });
            g.mirror((s) => {
              g.box(0.17, 0.56, 0.26, { p: [s * 0.17, 0.32, 0.03], r: [0, 0, -s * 0.1], c: '#2c2640', c2: '#6c5c98' });
              for (let i = 0; i < 3; i++)
                g.cone(0.15 - i * 0.025, 0.26, {
                  p: [s * (0.32 + i * 0.05), 0.62 + i * 0.07, 0],
                  r: [0, 0, -s * (0.7 + i * 0.25)],
                  c: '#2c2640',
                  c2: '#8474b4',
                  seg: 5,
                });
            });
          }),
          head: geo((g) => {
            g.cyl(0.12, 0.15, 0.3, { p: [0, 0.17, 0], c: '#2c2640', c2: '#6c5c98', seg: 6 }).box(0.03, 0.22, 0.05, {
              p: [0, 0.16, 0.13],
              c: '#e0a0ff',
              glow: 3,
            });
            for (let i = -2; i <= 2; i++)
              g.cone(0.028, 0.26 - Math.abs(i) * 0.05, { p: [i * 0.055, 0.42 - Math.abs(i) * 0.03, 0], r: [0, 0, -i * 0.18], c: '#8474b4', seg: 4 });
          }),
          cape: geo((g) => g.box(0.48, 1.15, 0.03, { p: [0, -0.52, 0], c: '#0c0814', c2: '#3c1c5c', taper: 0.9, j: 0.1, glow: 0.1 })),
        },
        { skin: '#4c4270', cloth: '#1c1826', k: 1.18, t: 0.95 },
      ),
  },
});
