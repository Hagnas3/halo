/** How bodies move: gaits, stances, blows, blocks and falls. A rig only says how
 * long its legs are and what it holds, the rest is worked out here. */
import { angDiff, clamp, damp, dampAng, smooth } from './util.js';

const PI = Math.PI;
/** Footwork that several blows share: weight on the back foot, a step in, a deep one. */
const BACK = { legL: [-0.32], shinL: [0.3], legR: [0.3], shinR: [0.35], hips: [0, -0.22, 0], hips_: [0, -0.05, -0.12] },
  STEP = { legL: [-0.72], shinL: [0.55], legR: [0.55], shinR: [0.2], hips: [0, 0.12, 0], hips_: [0, -0.12, 0.16] },
  LUNGE = { legL: [-1], shinL: [0.85], legR: [0.75], shinR: [0.15], hips: [0, 0.05, 0], hips_: [0, -0.24, 0.26] },
  COVER = { armL: [-1, 0, 0], foreL: [-0.8], handL: [-0.05, 0.1, 0] };
/** Poses over an action, 0 to 1. The blow lands at 0.5. Each entry:
 * [time, {joint: [rx, ry, rz], joint_: [px, py, pz]}, ease]. The arms leave their
 * stance for it. ease 'hit' gathers speed, 'out' runs out. */
const ACT = {
  swing: [
    [0, {}],
    [0.38, { armR: [-2.2, 0.3, -0.7], foreR: [-0.9], torso: [-0.05, -0.7, 0], armL: [0.5, 0, 0.3], hips: [0, -0.25, 0] }],
    [0.56, { armR: [-0.7, -0.5, 0.7], foreR: [-0.1], torso: [0.3, 0.75, 0], armL: [0.6, 0, 0.5], hips: [0, 0.3, 0] }],
    [1, {}],
  ],
  swing2: [
    [0, {}],
    [0.38, { armR: [-1.5, -0.9, 0.9], foreR: [-0.7], torso: [0.05, 0.8, 0], hips: [0, 0.25, 0] }],
    [0.56, { armR: [-1.3, 0.8, -0.8], foreR: [-0.1], torso: [0.15, -0.75, 0], armL: [0.6, 0, 0.4] }],
    [1, {}],
  ],
  slam: [
    [0, {}],
    [0.4, { armR: [-2.9, 0, 0.2], armL: [-2.8, 0, -0.2], foreR: [-0.5], foreL: [-0.6], torso: [-0.45, 0, 0], hips_: [0, 0.12, 0] }],
    [
      0.53,
      {
        armR: [-0.7, 0, 0.35],
        armL: [-0.7, 0, -0.35],
        torso: [0.75, 0, 0],
        hips_: [0, -0.28, 0.1],
        legL: [-0.7],
        shinL: [0.8],
        legR: [0.5],
        shinR: [0.4],
      },
    ],
    [
      0.75,
      {
        armR: [-0.7, 0, 0.35],
        armL: [-0.7, 0, -0.35],
        torso: [0.7, 0, 0],
        hips_: [0, -0.25, 0.1],
        legL: [-0.6],
        shinL: [0.7],
        legR: [0.4],
        shinR: [0.4],
      },
    ],
    [1, {}],
  ],
  thrust: [
    [0, {}],
    [0.38, { armR: [0.7, 0, -0.3], foreR: [-1.7], torso: [0, -0.6, 0] }],
    [0.53, { armR: [-1.5, 0, 0], foreR: [0], torso: [0.25, 0.5, 0], hips_: [0, -0.08, 0.2], legL: [-0.6], legR: [0.5] }],
    [1, {}],
  ],
  cast: [
    [0, {}],
    [0.36, { armR: [-2.4, 0, -0.5], armL: [-2.4, 0, 0.5], foreR: [-0.7], foreL: [-0.7], torso: [-0.25, 0, 0], head: [-0.2] }],
    [0.53, { armR: [-1.45, 0, 0.1], armL: [-1.45, 0, -0.1], torso: [0.25, 0, 0] }],
    [0.7, { armR: [-1.4, 0, 0.1], armL: [-1.4, 0, -0.1], torso: [0.2, 0, 0] }],
    [1, {}],
  ],
  point: [
    [0, {}],
    [0.36, { armL: [-0.4, 0, 0.6], foreL: [-1.6], torso: [0, -0.5, 0] }],
    [0.53, { armL: [-1.55, 0, 0], torso: [0.12, 0.45, 0] }],
    [1, {}],
  ],
  // Standing for a portrait, with the weapon held up at the side.
  show: [
    [0, { armR: [0.15, 0, -0.32], foreR: [-1.3, -0.62, 0], armL: [0, 0, 0.12] }],
    [1, { armR: [0.15, 0, -0.32], foreR: [-1.3, -0.62, 0], armL: [0, 0, 0.12] }],
  ],
  showL: [
    [0, { armL: [0.15, 0, 0.34], foreL: [-1.3, 0.62, 0] }],
    [1, { armL: [0.15, 0, 0.34], foreL: [-1.3, 0.62, 0] }],
  ],
  tinker: [
    [0, { armR: [-1.1, 0, 0.35], armL: [-1, 0, -0.35], foreR: [-0.7], foreL: [-0.8], torso: [0.3, 0, 0], head: [0.25] }],
    [0.4, { armR: [-1.45, 0, 0.35], armL: [-1, 0, -0.35], foreR: [-1.1], foreL: [-0.8], torso: [0.25, 0, 0], head: [0.25] }],
    [0.5, { armR: [-1.0, 0, 0.35], armL: [-1, 0, -0.35], foreR: [-0.6], foreL: [-0.8], torso: [0.34, 0, 0], head: [0.32] }],
    [1, { armR: [-1.1, 0, 0.35], armL: [-1, 0, -0.35], foreR: [-0.7], foreL: [-0.8], torso: [0.3, 0, 0], head: [0.25] }],
  ],
  roar: [
    [0, {}],
    [0.4, { torso: [0.5, 0, 0], armR: [0.3, 0, -0.4], armL: [0.3, 0, 0.4], head: [0.4] }],
    [0.55, { torso: [-0.45, 0, 0], armR: [-0.7, 0, -1.4], armL: [-0.7, 0, 1.4], head: [-0.6], jaw: [0.6] }],
    [0.85, { torso: [-0.4, 0, 0], armR: [-0.6, 0, -1.3], armL: [-0.6, 0, 1.3], head: [-0.55], jaw: [0.6] }],
    [1, {}],
  ],
  leap: [
    [0, { torso: [0.6, 0, 0], legL: [-0.9], shinL: [1.3], legR: [-0.9], shinR: [1.3], armR: [-2.7, 0, 0], armL: [-2.7, 0, 0] }],
    [1, { torso: [0.6, 0, 0], legL: [0.3], legR: [0.3], shinL: [0.6], shinR: [0.6], armR: [-2.9, 0, 0], armL: [-2.9, 0, 0] }],
  ],
  stun: [
    [0, {}],
    [
      0.15,
      {
        torso: [0.45, 0, 0.15],
        head: [0.6, 0, 0.3],
        armR: [0.2, 0, -0.1],
        armL: [0.2, 0, 0.1],
        hips_: [0, -0.15, 0],
        legL: [-0.4],
        shinL: [0.7],
        legR: [-0.3],
        shinR: [0.6],
      },
    ],
    [
      0.85,
      {
        torso: [0.45, 0, -0.15],
        head: [0.6, 0, -0.3],
        armR: [0.2, 0, -0.1],
        armL: [0.2, 0, 0.1],
        hips_: [0, -0.15, 0],
        legL: [-0.4],
        shinL: [0.7],
        legR: [-0.3],
        shinR: [0.6],
      },
    ],
    [1, {}],
  ],
  // Four-legged and odd shapes use the same joint names where they can.
  bite: [
    [0, {}],
    [0.38, { hips: [-0.25, 0, 0], hips_: [0, 0, -0.35], head: [-0.4], jaw: [0.7] }],
    [0.53, { hips: [0.15, 0, 0], hips_: [0, 0.1, 0.7], head: [0.35], jaw: [0] }],
    [1, {}],
  ],
  gore: [
    [0, {}],
    [0.4, { head: [0.8, 0, 0], hips: [0.12, 0, 0], hips_: [0, -0.1, -0.4] }],
    [0.55, { head: [-0.8, 0, 0], hips: [-0.2, 0, 0], hips_: [0, 0.1, 0.5] }],
    [1, {}],
  ],
  rear: [
    [0, {}],
    [0.4, { hips: [-0.75, 0, 0], hips_: [0, 0.6, -0.2], legFL: [-1], legFR: [-0.8], head: [0.3] }],
    [0.53, { hips: [0.12, 0, 0], hips_: [0, -0.1, 0.2], head: [0.4] }],
    [1, {}],
  ],
  spit: [
    [0, {}],
    [0.4, { hips_: [0, 0.15, -0.1], torso: [-0.4, 0, 0], head: [-0.5], jaw: [0.8] }],
    [0.53, { torso: [0.4, 0, 0], head: [0.3], jaw: [0.4] }],
    [1, {}],
  ],
  // One hand, an axe or a blade: from over the shoulder, with a step into it.
  chop: [
    [0, {}],
    [0.3, { ...BACK, armR: [-2.55, 0, -0.45], foreR: [-1.2], handR: [-0.3], torso: [-0.2, -0.6, 0.08], armL: [-1.1, 0, 0.35], foreL: [-0.7] }],
    [0.4, { ...BACK, armR: [-2.75, 0, -0.45], foreR: [-1.45], handR: [-0.55], torso: [-0.28, -0.72, 0.1], armL: [-1.25, 0, 0.3], foreL: [-0.6] }],
    [0.51, { ...STEP, armR: [-1.15, 0, 0.25], foreR: [-0.15], handR: [0.85], torso: [0.42, 0.45, 0], armL: [0.5, 0, 0.45], foreL: [-0.7] }, 'hit'],
    [0.62, { ...STEP, armR: [-0.35, 0, 0.5], foreR: [-0.1], handR: [0.7], torso: [0.62, 0.6, 0], armL: [0.65, 0, 0.5], foreL: [-0.8] }, 'out'],
    [0.76, { ...STEP, armR: [-0.35, 0, 0.45], foreR: [-0.25], handR: [0.6], torso: [0.5, 0.5, 0], armL: [0.4, 0, 0.4], foreL: [-0.8] }],
    [1, {}],
  ],
  // Flat, from the right to the left.
  slash: [
    [0, {}],
    [0.32, { ...BACK, armR: [-1.25, 0, -1.55], foreR: [-1.2], handR: [0.2], torso: [0, -0.85, 0], armL: [-1, 0, 0.1], foreL: [-1] }],
    [0.4, { ...BACK, armR: [-1.25, 0, -1.75], foreR: [-1.3], handR: [0], torso: [0, -1, 0], armL: [-1.1, 0, 0], foreL: [-1] }],
    [0.5, { ...STEP, armR: [-1.45, 0, -0.1], foreR: [-0.1], handR: [1.25], torso: [0.2, 0.3, 0], armL: [0.4, 0, 0.6], foreL: [-0.8] }, 'hit'],
    [0.6, { ...STEP, armR: [-1.25, 0, 0.9], foreR: [-0.35], handR: [1.1], torso: [0.25, 0.85, 0], armL: [0.6, 0, 0.7], foreL: [-0.9] }, 'out'],
    [0.76, { ...STEP, armR: [-1.05, 0, 0.8], foreR: [-0.6], handR: [0.9], torso: [0.2, 0.7, 0], armL: [0.4, 0, 0.5], foreL: [-0.9] }],
    [1, {}],
  ],
  // And back again.
  back: [
    [0, {}],
    [0.33, { ...BACK, armR: [-1.35, 0, 1], foreR: [-1.35], handR: [0.4], torso: [0.1, 0.85, 0], armL: [0.3, 0, 0.5], foreL: [-0.8] }],
    [0.4, { ...BACK, armR: [-1.4, 0, 1.1], foreR: [-1.5], handR: [0.2], torso: [0.1, 0.98, 0], armL: [0.4, 0, 0.5], foreL: [-0.8] }],
    [0.5, { ...STEP, armR: [-1.45, 0, -0.1], foreR: [-0.15], handR: [1.25], torso: [0.15, -0.1, 0], armL: [-0.4, 0, 0.4], foreL: [-0.9] }, 'hit'],
    [0.6, { ...STEP, armR: [-1.3, 0, -1.3], foreR: [-0.2], handR: [1.1], torso: [0.05, -0.7, 0], armL: [-0.7, 0, 0.3], foreL: [-1] }, 'out'],
    [0.76, { ...STEP, armR: [-1.05, 0, -1], foreR: [-0.6], handR: [0.8], torso: [0.05, -0.55, 0], armL: [-0.6, 0, 0.3], foreL: [-1] }],
    [1, {}],
  ],
  // Two hands on a shaft: drawn back, then the whole body behind the point.
  stab: [
    [0, {}],
    [0.32, { ...BACK, armR: [1.05, 0, -0.25], foreR: [-1.55], handR: [0.5], torso: [0, -0.95, 0], head: [0, 0.7, 0], hips_: [0, -0.12, -0.24] }],
    [0.41, { ...BACK, armR: [1.2, 0, -0.25], foreR: [-1.6], handR: [0.4], torso: [-0.05, -1.05, 0], head: [0, 0.8, 0], hips_: [0, -0.16, -0.28] }],
    [0.5, { ...LUNGE, armR: [-1.05, 0, 0.2], foreR: [-0.4], handR: [0.85], torso: [0.35, -0.15, 0], head: [-0.2, 0.1, 0] }, 'hit'],
    [0.6, { ...LUNGE, armR: [-1.1, 0, 0.2], foreR: [-0.3], handR: [0.8], torso: [0.38, -0.05, 0], head: [-0.2, 0, 0] }],
    [0.76, { ...STEP, armR: [0.3, 0, -0.25], foreR: [-1.3], handR: [0.9], torso: [0.1, -0.7, 0], head: [0, 0.6, 0] }],
    [1, {}],
  ],
  // Two hands, something heavy: heaved up, dropped, and slow to lift again.
  smash: [
    [0, {}],
    [0.18, { ...BACK, armR: [-0.4, 0, -0.5], foreR: [-0.9], handR: [0.8], torso: [0.25, -0.6, 0] }],
    [0.36, { ...BACK, armR: [-2.6, 0, 0.1], foreR: [-0.8], handR: [-0.5], torso: [-0.4, -0.2, 0], head: [0.2], hips_: [0, 0.03, -0.12] }],
    [0.43, { ...BACK, armR: [-2.8, 0, 0.1], foreR: [-1], handR: [-0.7], torso: [-0.52, -0.2, 0], head: [0.3], hips_: [0, 0.05, -0.16] }],
    [0.505, { ...LUNGE, armR: [-1.05, 0, 0.3], foreR: [-0.15], handR: [1.05], torso: [0.75, 0.1, 0], head: [-0.4] }, 'hit'],
    [0.7, { ...LUNGE, armR: [-0.9, 0, 0.3], foreR: [-0.15], handR: [0.95], torso: [0.85, 0.12, 0], head: [-0.5] }],
    [0.86, { ...STEP, armR: [-0.5, 0, -0.1], foreR: [-0.8], handR: [0.8], torso: [0.45, -0.2, 0], head: [-0.2] }],
    [1, {}],
  ],
  // Two hands, a wide turn of the hips.
  sweep: [
    [0, {}],
    [0.33, { ...BACK, armR: [-0.75, 0, -1.15], foreR: [-0.9], handR: [0.3], torso: [0.1, -1.1, 0], hips: [0, -0.45, 0], head: [0, 0.8, 0] }],
    [0.41, { ...BACK, armR: [-0.7, 0, -1.3], foreR: [-0.9], handR: [0.2], torso: [0.1, -1.3, 0], hips: [0, -0.5, 0], head: [0, 0.9, 0] }],
    [0.51, { ...STEP, armR: [-1.15, 0, 0.1], foreR: [-0.15], handR: [1.2], torso: [0.3, 0.3, 0], hips: [0, 0.25, 0] }, 'hit'],
    [0.63, { ...STEP, armR: [-1.05, 0, 0.75], foreR: [-0.3], handR: [1.1], torso: [0.25, 1.1, 0], hips: [0, 0.45, 0], head: [0, -0.7, 0] }, 'out'],
    [0.78, { ...STEP, armR: [-0.9, 0, 0.5], foreR: [-0.7], handR: [0.7], torso: [0.25, 0.8, 0], hips: [0, 0.3, 0], head: [0, -0.5, 0] }],
    [1, {}],
  ],
  // Bare hands: one claw after a long reach, the other, or both.
  clawR: [
    [0, {}],
    [0.38, { ...BACK, armR: [-2.1, 0, -1.1], foreR: [-1.3], torso: [-0.1, -0.8, 0.1], armL: [-1, 0, 0.3], foreL: [-1], head: [-0.2, 0.4, 0.2] }],
    [0.5, { ...STEP, armR: [-1.3, 0, 0.25], foreR: [-0.2], torso: [0.5, 0.45, 0], armL: [0.5, 0, 0.5], foreL: [-0.8], head: [-0.3] }, 'hit'],
    [0.62, { ...STEP, armR: [-0.6, 0, 0.8], foreR: [-0.4], torso: [0.6, 0.75, 0], armL: [0.6, 0, 0.6], foreL: [-0.8], head: [-0.4, -0.3, 0] }, 'out'],
    [1, {}],
  ],
  clawL: [
    [0, {}],
    [0.38, { ...BACK, armL: [-2.1, 0, 1.1], foreL: [-1.3], torso: [-0.1, 0.8, -0.1], armR: [-1, 0, -0.3], foreR: [-1], head: [-0.2, -0.4, -0.2] }],
    [0.5, { ...STEP, armL: [-1.3, 0, -0.25], foreL: [-0.2], torso: [0.5, -0.45, 0], armR: [0.5, 0, -0.5], foreR: [-0.8], head: [-0.3] }, 'hit'],
    [
      0.62,
      { ...STEP, armL: [-0.6, 0, -0.8], foreL: [-0.4], torso: [0.6, -0.75, 0], armR: [0.6, 0, -0.6], foreR: [-0.8], head: [-0.4, 0.3, 0] },
      'out',
    ],
    [1, {}],
  ],
  rend: [
    [0, {}],
    [0.4, { ...BACK, armR: [-2.7, 0, -0.7], armL: [-2.7, 0, 0.7], foreR: [-0.9], foreL: [-0.9], torso: [-0.4, 0, 0], head: [-0.3] }],
    [0.51, { ...LUNGE, armR: [-1.1, 0, 0.35], armL: [-1.1, 0, -0.35], foreR: [-0.2], foreL: [-0.2], torso: [0.65, 0, 0], head: [-0.5] }, 'hit'],
    [0.7, { ...LUNGE, armR: [-0.6, 0, 0.5], armL: [-0.6, 0, -0.5], foreR: [-0.3], foreL: [-0.3], torso: [0.75, 0, 0], head: [-0.6] }],
    [1, {}],
  ],
  // A leap at someone: a deep crouch, then stretched out in the air.
  pounce: [
    [0, {}],
    [
      0.4,
      {
        torso: [0.65, 0, 0],
        head: [-0.6],
        hips_: [0, -0.32, -0.1],
        legL: [-1.15],
        shinL: [1.75],
        legR: [-0.85],
        shinR: [1.7],
        armR: [0.9, 0, -0.5],
        armL: [0.9, 0, 0.5],
        foreR: [-0.4],
        foreL: [-0.4],
      },
    ],
    [
      0.5,
      {
        torso: [0.75, 0, 0],
        head: [-0.6],
        legL: [0.5],
        shinL: [0.5],
        legR: [0.25],
        shinR: [0.9],
        armR: [-2.2, 0, -0.3],
        armL: [-2.2, 0, 0.3],
        foreR: [-0.5],
        foreL: [-0.5],
      },
      'hit',
    ],
    [0.62, { ...LUNGE, armR: [-0.8, 0, 0.2], armL: [-0.8, 0, -0.2], foreR: [-0.3], foreL: [-0.3], torso: [0.7, 0, 0], hips_: [0, -0.3, 0.1] }, 'out'],
    [1, {}],
  ],
  // The sole of a boot, to make room.
  kick: [
    [0, {}],
    [0.36, { legR: [-1.3], shinR: [1.7], legL: [0.1], shinL: [0.25], torso: [-0.15, 0.2, 0], hips_: [0, -0.05, -0.1] }],
    [0.5, { legR: [-1.55], shinR: [0.15], legL: [0.25], shinL: [0.2], torso: [-0.5, 0.1, 0], head: [0.35], hips_: [0, -0.04, 0.12] }, 'hit'],
    [0.62, { legR: [-1.45], shinR: [0.3], legL: [0.25], shinL: [0.2], torso: [-0.45, 0.1, 0], head: [0.3], hips_: [0, -0.04, 0.12] }],
    [1, {}],
  ],
  // Two axes, both ways at once, and after that everything turns.
  cross: [
    [0, {}],
    [0.4, { ...BACK, armR: [-2.4, 0, -0.9], armL: [-2.4, 0, 0.9], foreR: [-1.1], foreL: [-1.1], handR: [-0.2], handL: [-0.2], torso: [-0.35, 0, 0] }],
    [
      0.51,
      {
        ...LUNGE,
        armR: [-1.2, 0, 0.5],
        armL: [-1.2, 0, -0.5],
        foreR: [-0.2],
        foreL: [-0.2],
        handR: [1],
        handL: [1],
        torso: [0.6, 0, 0],
        head: [-0.4],
      },
      'hit',
    ],
    [
      0.7,
      {
        ...STEP,
        armR: [-0.5, 0, 0.6],
        armL: [-0.5, 0, -0.6],
        foreR: [-0.3],
        foreL: [-0.3],
        handR: [0.8],
        handL: [0.8],
        torso: [0.55, 0, 0],
        head: [-0.4],
      },
      'out',
    ],
    [1, {}],
  ],
  // The left hand, for those with a weapon in it.
  left: [
    [0, {}],
    [0.4, { ...BACK, armL: [-2.6, 0, 0.5], foreL: [-1.3], handL: [-0.4], torso: [-0.2, 0.7, 0], armR: [-0.4, 0, -0.5], foreR: [-1.2], handR: [0.5] }],
    [
      0.51,
      { ...STEP, armL: [-1.15, 0, -0.25], foreL: [-0.15], handL: [0.9], torso: [0.45, -0.45, 0], armR: [0.5, 0, -0.5], foreR: [-1], handR: [0.4] },
      'hit',
    ],
    [
      0.65,
      { ...STEP, armL: [-0.4, 0, -0.5], foreL: [-0.1], handL: [0.7], torso: [0.6, -0.6, 0], armR: [0.6, 0, -0.5], foreR: [-1], handR: [0.4] },
      'out',
    ],
    [1, {}],
  ],
  whirl: [
    [0, {}],
    [0.25, { ...BACK, armR: [-1.1, 0, -1], armL: [-1.1, 0, 0.6], foreR: [-0.9], foreL: [-1], torso: [0.2, -1, 0] }],
    [
      0.42,
      {
        armR: [-0.2, 0, -1.5],
        armL: [-0.2, 0, 1.5],
        foreR: [-0.1],
        foreL: [-0.1],
        handR: [0.4],
        handL: [0.4],
        torso: [0.2, 0, 0],
        legL: [-0.3, 0, 0.25],
        legR: [-0.3, 0, -0.25],
        shinL: [0.6],
        shinR: [0.6],
        hips_: [0, -0.14, 0],
      },
    ],
    [
      0.86,
      {
        armR: [-0.2, 0, -1.5],
        armL: [-0.2, 0, 1.5],
        foreR: [-0.1],
        foreL: [-0.1],
        handR: [0.4],
        handL: [0.4],
        torso: [0.2, 0, 0],
        legL: [-0.3, 0, 0.25],
        legR: [-0.3, 0, -0.25],
        shinL: [0.6],
        shinR: [0.6],
        hips_: [0, -0.14, 0],
      },
    ],
    [1, {}],
  ],
  // The bell goes up and is struck against the ground.
  toll: [
    [0, {}],
    [0.3, { ...BACK, armR: [-2.5, 0, 0.1], foreR: [-0.7], handR: [-0.3], torso: [-0.3, -0.15, 0.1], head: [-0.2] }],
    [0.42, { ...BACK, armR: [-2.7, 0, 0.1], foreR: [-0.8], handR: [-0.5], torso: [-0.4, -0.15, -0.1], head: [-0.2] }],
    [
      0.505,
      {
        armR: [-0.9, 0, 0.3],
        foreR: [-0.4],
        handR: [1.2],
        torso: [0.4, 0, 0],
        hips_: [0, -0.2, 0],
        legL: [-0.5],
        shinL: [0.8],
        legR: [-0.1],
        shinR: [0.6],
      },
      'hit',
    ],
    [
      0.75,
      {
        armR: [-0.95, 0, 0.3],
        foreR: [-0.4],
        handR: [1.1],
        torso: [0.35, 0, 0.06],
        hips_: [0, -0.18, 0],
        legL: [-0.45],
        shinL: [0.75],
        legR: [-0.1],
        shinR: [0.55],
      },
    ],
    [1, {}],
  ],
  // Four legs: scraping the ground, a howl, and a mouth full of fire.
  paw: [
    [0, {}],
    [0.12, { head: [0.55], hips: [0.1], hips_: [0, -0.05, -0.1], legFR: [-0.7], footFR: [0.9] }],
    [0.22, { head: [0.6], hips: [0.12], hips_: [0, -0.07, -0.14], legFR: [0.5], footFR: [0.2] }],
    [0.31, { head: [0.55], hips: [0.1], hips_: [0, -0.05, -0.14], legFR: [-0.7], footFR: [0.9] }],
    [0.42, { head: [0.65], hips: [0.14], hips_: [0, -0.1, -0.24], legFR: [0.5], footFR: [0.2] }],
    [0.5, { head: [0.5], hips_: [0, -0.04, 0.2] }, 'hit'],
    [1, {}],
  ],
  howl: [
    [0, {}],
    [0.3, { hips: [-0.3], hips_: [0, -0.06, -0.1], rump: [0.35], legBL: [-0.4], legBR: [-0.4], head: [-0.7], jaw: [0.3] }],
    [0.5, { hips: [-0.42], hips_: [0, -0.06, -0.12], rump: [0.5], legBL: [-0.6], legBR: [-0.6], head: [-1.1], jaw: [0.65] }],
    [0.85, { hips: [-0.42], hips_: [0, -0.06, -0.12], rump: [0.5], legBL: [-0.6], legBR: [-0.6], head: [-1.15, 0.1, 0], jaw: [0.6] }],
    [1, {}],
  ],
  breathe: [
    [0, {}],
    [0.28, { hips: [-0.22], hips_: [0, 0.04, -0.2], head: [-0.65], jaw: [0.25] }],
    [0.4, { hips: [-0.25], hips_: [0, 0.05, -0.24], head: [-0.75], jaw: [0.3] }],
    [0.5, { hips: [0.08], hips_: [0, -0.02, 0.12], head: [0.12], jaw: [0.95] }, 'hit'],
    [0.66, { hips: [0.06], hips_: [0, -0.02, 0.1], head: [0.05, 0.35, 0], jaw: [0.9] }],
    [0.84, { hips: [0.06], hips_: [0, -0.02, 0.1], head: [0.05, -0.35, 0], jaw: [0.9] }],
    [1, {}],
  ],
  // Behind the shield: shoulder first, then the edge of it.
  bash: [
    [0, {}],
    [
      0.38,
      { ...BACK, armL: [-0.7, 0, 0.35], foreL: [-1.5], handL: [0.1, 0.2, 0], torso: [0.1, 0.55, 0], armR: [0.4, 0, -0.5], foreR: [-1], handR: [0.4] },
    ],
    [
      0.5,
      { ...LUNGE, armL: [-1.75, 0, 0.35], foreL: [-0.45], handL: [-0.35, 0.35, 0], torso: [0.35, -0.4, 0], armR: [0.6, 0, -0.6], foreR: [-1.1] },
      'hit',
    ],
    [0.68, { ...LUNGE, armL: [-1.7, 0, 0.3], foreL: [-0.5], handL: [-0.32, 0.3, 0], torso: [0.32, -0.35, 0], armR: [0.5, 0, -0.6], foreR: [-1.1] }],
    [1, {}],
  ],
  // Past the edge of the shield.
  jab: [
    [0, {}],
    [0.38, { ...BACK, armR: [0.75, 0, -0.45], foreR: [-1.85], handR: [1], torso: [0, -0.6, 0], ...COVER }],
    [
      0.5,
      {
        ...LUNGE,
        armR: [-1.4, 0, 0.15],
        foreR: [-0.1],
        handR: [1.4],
        torso: [0.3, 0.45, 0],
        armL: [-0.5, 0, 0.6],
        foreL: [-1.1],
        handL: [0, -0.4, 0],
      },
      'hit',
    ],
    [
      0.62,
      {
        ...LUNGE,
        armR: [-1.35, 0, 0.15],
        foreR: [-0.2],
        handR: [1.4],
        torso: [0.3, 0.4, 0],
        armL: [-0.5, 0, 0.6],
        foreL: [-1.1],
        handL: [0, -0.4, 0],
      },
    ],
    [1, {}],
  ],
  // An arrow out of the quiver, onto the string, drawn to the ear.
  bow: [
    [0, { armL: [-1.1, 0, 0.75], foreL: [-0.15], armR: [-2.5, 0, -0.5], foreR: [-2.2], torso: [0, -0.7, 0], head: [0, 0.6, 0], hips: [0, -0.35, 0] }],
    [
      0.14,
      {
        armL: [-1.25, 0, 0.8],
        foreL: [-0.1],
        armR: [-1.4, 0, 0.3],
        foreR: [-1.2],
        torso: [0.08, -0.75, 0],
        head: [0.15, 0.6, 0],
        hips: [0, -0.4, 0],
      },
    ],
    [0.4, { armL: [-1.5, 0, 0.95], armR: [-1.4, 0, -0.6], foreR: [-2.2], torso: [-0.03, -1, 0], head: [0, 0.95, 0], hips: [0, -0.5, 0] }],
    [0.49, { armL: [-1.52, 0, 0.98], armR: [-1.4, 0, -0.7], foreR: [-2.3], torso: [-0.06, -1.04, 0], head: [0, 1, 0], hips: [0, -0.5, 0] }],
    [
      0.54,
      { armL: [-1.42, 0, 1.05], foreL: [-0.1], armR: [-1.2, 0, -1.3], foreR: [-1.5], torso: [0, -1.12, 0], head: [0, 1.05, 0], hips: [0, -0.5, 0] },
      'out',
    ],
    [0.72, { armL: [-1.3, 0, 0.95], foreL: [-0.2], armR: [-1.1, 0, -1], foreR: [-1.6], torso: [0, -1, 0], head: [0, 0.95, 0], hips: [0, -0.45, 0] }],
    [1, {}],
  ],
  // Something small, thrown from behind the head.
  throw: [
    [0, {}],
    [0.38, { ...BACK, armR: [-2.6, 0, -0.6], foreR: [-1.6], torso: [-0.3, -0.7, 0], armL: [-1.3, 0, 0.2], foreL: [-0.2], head: [-0.1, 0.5, 0] }],
    [0.5, { ...STEP, armR: [-1.5, 0, 0.2], foreR: [-0.1], torso: [0.5, 0.5, 0], armL: [0.5, 0, 0.5], foreL: [-0.6], head: [-0.2] }, 'hit'],
    [0.64, { ...STEP, armR: [-0.6, 0, 0.5], foreR: [-0.2], torso: [0.65, 0.6, 0], armL: [0.6, 0, 0.5], foreL: [-0.6], head: [-0.3] }, 'out'],
    [1, {}],
  ],
  // The staff goes up, then down on the ground.
  invoke: [
    [0, {}],
    [0.38, { armR: [-2.3, 0, -0.35], foreR: [-0.5], handR: [1.2], armL: [-1.9, 0, 0.7], foreL: [-0.6], torso: [-0.25, -0.25, 0], head: [-0.3] }],
    [0.46, { armR: [-2.4, 0, -0.35], foreR: [-0.4], handR: [1.2], armL: [-2.1, 0, 0.8], foreL: [-0.5], torso: [-0.3, -0.25, 0], head: [-0.35] }],
    [0.52, { armR: [-1.2, 0, 0], foreR: [-0.35], handR: [0.2], armL: [-1.4, 0, 0.1], foreL: [-0.2], torso: [0.3, 0.2, 0], head: [0.1] }, 'hit'],
    [0.75, { armR: [-1.15, 0, 0], foreR: [-0.4], handR: [0.1], armL: [-1.3, 0, 0.1], foreL: [-0.3], torso: [0.25, 0.15, 0], head: [0.05] }],
    [1, {}],
  ],
  // Head down, a hoof or a fist on the ground, and then all of it at once.
  rush: [
    [0, {}],
    [0.15, { torso: [0.55, 0, 0], head: [0.2], armR: [0.3, 0, -0.5], armL: [0.3, 0, 0.5], foreR: [-0.9], foreL: [-0.9], legR: [0.35], shinR: [0.5] }],
    [
      0.24,
      { torso: [0.6, 0.1, 0], head: [0.25], armR: [0.5, 0, -0.5], armL: [0.2, 0, 0.5], foreR: [-0.9], foreL: [-0.9], legR: [-0.55], shinR: [0.9] },
    ],
    [
      0.33,
      { torso: [0.62, -0.1, 0], head: [0.25], armR: [0.3, 0, -0.5], armL: [0.5, 0, 0.5], foreR: [-0.9], foreL: [-0.9], legR: [0.4], shinR: [0.5] },
    ],
    [0.42, { torso: [0.7, 0, 0], head: [0.2], armR: [0.7, 0, -0.6], armL: [0.7, 0, 0.6], foreR: [-1], foreL: [-1], hips_: [0, -0.12, -0.1] }],
    [0.5, { torso: [0.75, 0, 0], head: [0.1], armR: [0.4, 0, -0.6], armL: [0.4, 0, 0.6], foreR: [-1.1], foreL: [-1.1], hips_: [0, -0.1, 0.1] }],
    [0.7, { torso: [-0.25, 0, 0], head: [-0.6], armR: [-0.5, 0, -1], armL: [-0.5, 0, 1], foreR: [-0.6], foreL: [-0.6] }, 'out'],
    [1, {}],
  ],
};
const EASE = { hit: (u) => u * u * (0.4 + 0.6 * u), out: (u) => 1 - (1 - u) ** 3 };

export function act(j, name, t, w = 1) {
  const k = ACT[name];
  if (!k) return;
  let i = 1;
  while (i < k.length - 1 && t > k[i][0]) i++;
  const [t0, a] = k[i - 1],
    [t1, b, how] = k[i],
    u0 = clamp((t - t0) / (t1 - t0)),
    u = how ? EASE[how](u0) : smooth(u0);
  for (const src of [a, b])
    for (const n in src)
      if (src === a || !(n in a)) {
        const A = a[n],
          B = b[n],
          o = (j[n] ||= [0, 0, 0]);
        for (let q = 0; q < 3; q++) o[q] += ((A?.[q] || 0) * (1 - u) + (B?.[q] || 0) * u) * w;
      }
}
export const add = (j, n, x = 0, y = 0, z = 0) => {
  const o = (j[n] ||= [0, 0, 0]);
  o[0] += x;
  o[1] += y;
  o[2] += z;
};
const mix = (j, pose, w) => {
  if (w > 0.001) for (const n in pose) add(j, n, (pose[n][0] || 0) * w, (pose[n][1] || 0) * w, (pose[n][2] || 0) * w);
};

/** How something is held when nothing happens (ready), and to stop a blow (guard).
 * grip: where on the shaft the left hand is. */
const HOLD = {
  claws: {
    ready: { armR: [-0.75, 0, -0.35], armL: [-0.75, 0, 0.35], foreR: [-0.85], foreL: [-0.85], torso: [0.12, 0, 0], head: [-0.12] },
    guard: { armR: [-1.5, 0, 0.35], armL: [-1.45, 0, -0.35], foreR: [-1.5], foreL: [-1.5], torso: [-0.05, 0, 0], head: [0.25] },
  },
  one: {
    ready: { armR: [-0.3, 0, -0.4], foreR: [-1.3], handR: [0.55], armL: [-0.55, 0, 0.35], foreL: [-1], torso: [0.05, -0.28, 0], head: [0, 0.22, 0] },
    guard: { armR: [-1.35, 0, 0.5], foreR: [-0.9], handR: [0.6, 0, 1.2], armL: [-1.2, 0, 0.1], foreL: [-1.3], torso: [-0.1, 0.15, 0], head: [0.15] },
  },
  dual: {
    ready: {
      armR: [-0.35, 0, -0.5],
      foreR: [-1.35],
      handR: [0.6],
      armL: [-0.65, 0, 0.45],
      foreL: [-1.25],
      handL: [0.6],
      torso: [0.12, -0.22, 0],
      head: [-0.05, 0.18, 0],
    },
    guard: {
      armR: [-1.35, 0, 0.45],
      foreR: [-1],
      handR: [0.5, 0, 0.9],
      armL: [-1.4, 0, -0.45],
      foreL: [-1],
      handL: [0.5, 0, -0.9],
      torso: [-0.12, 0, 0],
      head: [0.2],
    },
  },
  shield: {
    ready: {
      armR: [0.1, 0, -0.4],
      foreR: [-1.35],
      handR: [0.55],
      armL: [-0.75, 0, 0.15],
      foreL: [-0.95],
      handL: [0, 0.25, 0],
      torso: [0.06, -0.2, 0],
      head: [0, 0.18, 0],
    },
    guard: {
      armR: [0.35, 0, -0.45],
      foreR: [-1.5],
      handR: [0.7],
      armL: [-1.35, 0, -0.1],
      foreL: [-0.75],
      handL: [-0.12, 0.05, 0],
      torso: [0.2, -0.3, 0],
      head: [0.05, 0.26, 0],
    },
  },
  spear: {
    grip: 0.62,
    ready: { armR: [0.35, 0, -0.3], foreR: [-1.25], handR: [0.3], torso: [0.08, -0.65, 0], head: [0, 0.55, 0] },
    guard: { armR: [-1.1, 0, -0.5], foreR: [-0.7], handR: [0.9, 1.1, 0], torso: [-0.08, -0.15, 0], head: [0.1, 0.1, 0] },
  },
  great: {
    grip: -0.42,
    ready: { armR: [-0.75, 0, -0.1], foreR: [-1.55], handR: [-0.15], torso: [0.08, -0.35, 0], head: [0, 0.28, 0] },
    guard: { armR: [-1.15, 0, -0.35], foreR: [-0.75], handR: [0.7, 1.15, 0], torso: [-0.12, 0, 0], head: [0.15] },
  },
  bow: {
    ready: { armL: [-0.55, 0, 0.3], foreL: [-0.75], armR: [-0.5, 0, 0.1], foreR: [-1.2], torso: [0.03, -0.35, 0], head: [0, 0.3, 0] },
    guard: { armL: [-1.2, 0, 0.1], foreL: [-1.2], armR: [-0.9, 0, 0.1], foreR: [-1.3], torso: [-0.12, 0, 0], head: [0.2] },
  },
  scythe: {
    grip: 0.55,
    ready: { armR: [-0.35, 0, -0.45], foreR: [-1], handR: [0.1], torso: [0.05, -0.35, 0], head: [0, 0.3, 0] },
    guard: { armR: [-1.1, 0, -0.5], foreR: [-0.7], handR: [0.8, 1.1, 0], torso: [-0.08, 0, 0], head: [0.1] },
  },
  staff: {
    ready: {
      armR: [-0.95, 0, -0.35],
      foreR: [-0.65],
      handR: [0.05],
      armL: [-0.5, 0, 0.3],
      foreL: [-0.9],
      torso: [0.03, -0.15, 0],
      head: [0, 0.12, 0],
    },
    guard: { armR: [-1.35, 0, 0.35], foreR: [-0.7], handR: [0.4], armL: [-1.3, 0, 0], foreL: [-1], torso: [-0.1, 0, 0], head: [0.15] },
  },
  fists: {
    ready: { armR: [-0.35, 0, -0.35], armL: [-0.35, 0, 0.35], foreR: [-0.75], foreL: [-0.75], torso: [0.08, 0, 0], head: [-0.1] },
    guard: { armR: [-1.45, 0, 0.2], armL: [-1.45, 0, -0.2], foreR: [-1.55], foreL: [-1.55], torso: [0.1, 0, 0], head: [0.25] },
  },
};
/** Legs under bodies: leg length in metres and the widest step, by figure. */
const GAIT = {
  hero: [0.95, 0.74],
  husk: [0.95, 0.62],
  archer: [1, 0.6],
  shield: [1.06, 0.5],
  bloater: [0.76, 0.42],
  brute: [1.09, 0.55],
  imp: [0.59, 0.8],
  sentinel: [1.23, 0.42],
  skeleton: [0.9, 0.7],
  gnawer: [0.42, 0.85],
  wolf: [0.42, 0.95],
  tusker: [0.62, 0.7],
  seer: [0.95, 0.5],
  weaver: [0.6, 0.6],
  bellman: [1.18, 0.4],
  thrall: [1.02, 0.58],
  salamander: [0.36, 0.8],
  berserk: [1.04, 0.72],
  howler: [0.42, 0.95],
  vigil: [1.12, 0.66],
  stag: [1.7, 0.45],
  forge: [2, 0.4],
};

/** Works out from where a body went what its legs, hips and head do. Everything is
 * measured, so feet stay where they were set and nobody slides or walks on the spot.
 * fx, sx: speed ahead and to the left of where it looks; ds: 1 or -1 for stepping
 * backwards; hy: how far the hips turn into the way it goes; lag: how far the feet
 * are behind the shoulders in a turn; gz: where the eyes are. */
export function motion(e, dt, kind) {
  if (!(dt > 0)) return;
  const x0 = e.mx ?? e.x,
    z0 = e.mz ?? e.z,
    r0 = e.mr ?? e.rot;
  e.mx = e.x;
  e.mz = e.z;
  e.mr = e.rot;
  let vx = (e.x - x0) / dt,
    vz = (e.z - z0) / dt,
    v = Math.hypot(vx, vz);
  if (v > 45) vx = vz = v = 0;
  const [leg, wide] = GAIT[kind] || [1, 0.7],
    top = Math.max(1.5, e.speed || 5),
    s = Math.sin(e.rot),
    c = Math.cos(e.rot),
    f = clamp((vx * s + vz * c) / top, -1.25, 1.25),
    l = clamp((vx * c - vz * s) / top, -1.25, 1.25),
    was = (e.fx ??= 0);
  e.fx = damp(e.fx, f, 11, dt);
  e.sx = damp(e.sx || 0, l, 11, dt);
  e.ax = damp(e.ax || 0, clamp((e.fx - was) / dt / 6, -1, 1), 9, dt);
  const run = (e.run = Math.min(1, Math.hypot(e.fx, e.sx)));
  const now = (e.fx + f) / 2;
  if (!(e.ds < 0) && now < -0.12 && -now > Math.abs(e.sx) * 0.35) e.ds = -1;
  else if (e.ds !== 1 && now > 0.04) e.ds = 1;
  e.ds ??= 1;
  const th = run > 0.05 ? Math.atan2(e.sx * e.ds, Math.max(0.0001, e.fx * e.ds)) : 0,
    hy = th * 0.55;
  e.hy = damp(e.hy || 0, hy, 9, dt);
  e.lf = damp(e.lf ?? 1, Math.cos(th - hy), 9, dt);
  e.ls = damp(e.ls || 0, Math.sin(th - hy), 9, dt);
  // Turning: the shoulders go first, the feet follow in small steps.
  e.tv = damp(e.tv || 0, clamp(angDiff(r0, e.rot) / dt, -9, 9), 14, dt);
  e.feet ??= e.rot;
  let lag = angDiff(e.feet, e.rot);
  if (run > 0.3) e.shuffle = false;
  else if (Math.abs(lag) > 0.38) e.shuffle = true;
  else if (Math.abs(lag) < 0.04) e.shuffle = false;
  if (run > 0.3) e.feet = dampAng(e.feet, e.rot, 11, dt);
  else if (e.shuffle) e.feet += clamp(lag, -1, 1) * Math.min(1, dt * 6.5);
  lag = angDiff(e.feet, e.rot);
  if (Math.abs(lag) > 0.85) e.feet = e.rot - Math.sign(lag) * 0.85;
  e.lag = clamp(lag, -0.85, 0.85);
  e.pivot = damp(e.pivot || 0, e.shuffle ? 1 : 0, 12, dt);
  e.gz = damp(e.gz || 0, e.eye == null ? 0 : clamp(angDiff(e.rot, e.eye), -1.25, 1.25), 9, dt);
  // As long a step as fits the speed, and as many as that takes.
  e.amp = v > 0.05 || run > 0.05 ? wide * Math.sqrt(run) : 0;
  const rate = Math.min(17, (PI * v) / (2 * leg * (e.scale || 1) * Math.sin(Math.max(0.2, e.amp))));
  e.walk += Math.max(run > 0.05 ? rate : 0, e.pivot * 10) * e.ds * dt;
  if (e.flinch && (e.flinch.t += dt / e.flinch.len) >= 1) e.flinch = null;
  e.bk = Math.max(0, (e.bk || 0) - dt * 3.6);
  e.gd = damp(e.gd || 0, e.guarding ? 1 : 0, 13, dt);
  if (e.woke !== undefined) e.alert = damp(e.alert ?? 0, e.woke ? 1 : 0, 4, dt);
}

/** How much an action has taken over the arms. */
const taken = (e) => (e.act ? Math.min(smooth(clamp(e.act.t) / 0.16), smooth((1 - clamp(e.act.t)) / 0.24)) : 0);
/** Being struck: the body gives way where the blow goes. */
function reel(e, j, k = 1) {
  const h = e.flinch;
  if (!h) return;
  const u = h.t < 0.18 ? h.t / 0.18 : (1 - (h.t - 0.18) / 0.82) ** 2,
    w = u * h.k * k,
    a = Math.cos(h.a) * w,
    b = Math.sin(h.a) * w;
  add(j, 'torso', a * 0.5, b * 0.35, -b * 0.4);
  add(j, 'head', a * 0.45, b * 0.5, -b * 0.35);
  add(j, 'armL', -0.35 * w, 0, 0.45 * w);
  add(j, 'armR', -0.35 * w, 0, -0.45 * w);
  add(j, 'hips_', b * 0.08, -0.06 * w, a * 0.12);
  add(j, 'legL', -0.25 * w);
  add(j, 'shinL', 0.5 * w);
  add(j, 'shinR', 0.35 * w);
}

/** Two legs. e.walk: step phase, e.run: 0 to 1, e.act {n, t}; the rest comes from
 * motion() and may be missing. o: lean, arms, stride, k height, crouch, hold, sway */
export function biped(e, j, o = {}) {
  const w = e.walk,
    r = e.run,
    ds = e.ds ?? 1,
    lf = e.lf ?? 1,
    ls = e.ls || 0,
    // A blow plants the feet, except in a charge.
    amp =
      (e.amp ?? (o.stride ?? 0.75) * r) * (e.alert == null || ['rush', 'whirl'].includes(e.act?.n) ? 1 : 1 - 0.85 * taken(e) * (1 - (e.lunge || 0))),
    s = Math.sin(w),
    c = Math.cos(w),
    k = o.k ?? 1,
    pv = (e.pivot || 0) * (1 - r),
    lift = Math.min(1, amp * 2.4) * (0.55 + 0.55 * r),
    busy = taken(e),
    free = 1 - busy,
    alert = e.alert ?? 1,
    gd = (e.gd || 0) * free,
    sway = o.sway ?? 1,
    br = Math.sin(e.clock * 2.1 + e.seed) * 0.03,
    shift = Math.sin(e.clock * 0.55 + e.seed * 3) * (1 - r) * sway,
    hy = (e.hy || 0) - (e.lag || 0),
    gz = (e.gz || 0) * free,
    bend = (o.crouch || 0) * alert * (1 - 0.4 * busy) + gd * 0.35 + (ds < 0 ? 0.22 * r : 0);
  // Legs
  for (const [S, q, m] of [
    ['L', 1, 1],
    ['R', -1, -1],
  ]) {
    const up = Math.max(0, c * q);
    add(
      j,
      'leg' + S,
      -s * q * amp * lf - up * 0.38 * pv - bend * 0.5,
      0,
      s * q * amp * ls * 0.85 + m * (0.03 + 0.1 * Math.abs(ls) * r + bend * 0.16),
    );
    add(j, 'shin' + S, up * (lift + 0.65 * pv) + 0.06 + bend);
  }
  add(
    j,
    'hips_',
    shift * 0.035 + s * 0.03 * sway * r,
    Math.abs(c) * 0.09 * amp * k - 0.03 - 0.45 * k * (1 - Math.cos(bend)) - 0.02 * pv * Math.abs(c),
    0,
  );
  add(j, 'hips', 0, hy, shift * 0.05 + c * 0.07 * sway * Math.min(1, amp * 1.6));
  // Back and head: into the speed, into the turn, and round to where it looks.
  add(
    j,
    'torso',
    (o.lean ?? 0.05) + br + (ds > 0 ? 0.17 * r * lf : -0.16 * r) + (e.ax || 0) * 0.22,
    s * 0.14 * amp - hy * 0.92 + gz * 0.32,
    -(e.tv || 0) * 0.035 * (0.4 + r) - (e.sx || 0) * 0.13 - shift * 0.05 - c * 0.05 * sway * Math.min(1, amp * 1.6),
  );
  add(
    j,
    'head',
    -0.08 * r - (o.lean ?? 0) * 0.6 + (e.alert == null ? 0 : (1 - alert) * 0.28),
    gz * 0.62 + clamp((e.tv || 0) * 0.06, -0.3, 0.3) + Math.sin(e.clock * 0.7 + e.seed) * 0.12 * (1 - r) * (1 - alert * 0.6),
    (e.tv || 0) * 0.02,
  );
  // Arms: they swing when free, and hold what they hold when not.
  const H = HOLD[e.hold || o.hold],
    held = H ? alert * free : 0,
    sw = (H ? 0.35 : 1) * free + 0.12 * busy,
    bob = Math.sin(e.clock * 1.6 + e.seed) * 0.04;
  add(j, 'armL', s * 0.72 * amp * sw * lf + (o.arms ?? 0) * free * (1 - held), 0, (0.12 + br) * (1 - held));
  add(j, 'armR', -s * 0.72 * amp * sw * lf + (o.arms ?? 0) * free * (1 - held), 0, -(0.12 + br) * (1 - held));
  add(j, 'foreL', (-0.3 - 0.4 * r) * (1 - held) * free);
  add(j, 'foreR', (-0.35 - 0.3 * r) * (1 - held) * free);
  if (H) {
    mix(j, H.ready, held * (1 - gd));
    mix(j, H.guard, held * gd);
    add(j, 'armR', bob * held, 0, 0);
    add(j, 'armL', -bob * held, 0, 0);
    // Carried low until there is a reason.
    if (held < 1) add(j, 'handR', 0.55 * (1 - alert) * free);
    if (H.grip != null) j.ikL = ['handR', 0, 0, H.grip, 1];
  }
  // A blow caught: everything is pushed back for a moment.
  const bk = (e.bk || 0) ** 2;
  if (bk > 0.001) {
    add(j, 'torso', -0.3 * bk, 0.2 * bk);
    add(j, 'armL', 0.4 * bk);
    add(j, 'armR', 0.25 * bk);
    add(j, 'hips_', 0, -0.05 * bk, -0.14 * bk);
    add(j, 'legR', 0.35 * bk);
  }
  reel(e, j);
  add(j, 'cape', 0.12 + 0.75 * r * Math.max(0.1, lf * ds) + Math.sin(e.clock * 3 + e.seed) * 0.06 + br, 0, s * 0.08 * r - (e.tv || 0) * 0.05);
  if (e.act?.n === 'bow') string(e, j);
}
/** The string of a bow and the hand on it. */
function string(e, j) {
  const t = clamp(e.act.t),
    d = t < 0.5 ? 0.46 * smooth((t - 0.16) / 0.26) : -0.05 * Math.sin((t - 0.5) * 90) * Math.max(0, 1 - (t - 0.5) * 9),
    a = Math.atan2(d, 0.67),
    l = Math.hypot(d, 0.67) / 0.67;
  j.strA = [a, 0, 0];
  j.strB = [-a, 0, 0];
  j.strAS = j.strBS = [1, 1, l];
  j.arrow_ = [0, d, 0];
  e.nocked = t > 0.1 && t < 0.5;
  const w = smooth((t - 0.08) / 0.1) * (t < 0.5 ? 1 : 0);
  if (w) j.ikR = ['handL', 0, 0.12 + d, 0.02, w];
}

/** Four legs: a walk, a trot, or a gallop, a back that bends into the turn, and
 * eyes that stay on you while the body goes around. */
export function quad(e, j, o = {}) {
  const w = e.walk,
    r = e.run,
    ds = e.ds ?? 1,
    amp = e.amp ?? (o.stride ?? 0.7) * r,
    fast = smooth((r - 0.55) / 0.35) * (ds > 0 ? 1 : 0),
    pv = (e.pivot || 0) * (1 - r),
    ls = e.ls || 0,
    tv = e.tv || 0,
    lag = e.lag || 0,
    alert = e.alert ?? 1,
    low = (o.crouch || 0) * alert * (1 - 0.7 * fast),
    c = Math.cos(w);
  // When each foot is up: crosswise in a trot, hind and fore pairs in a gallop.
  for (const [L, trot, gallop, m] of [
    ['FL', 0, 0, 1],
    ['FR', PI, 0.6, -1],
    ['BL', PI, PI - 0.5, 1],
    ['BR', 0, PI + 0.1, -1],
  ]) {
    const q = w + trot + angDiff(trot, gallop) * fast,
      up = Math.max(0, Math.cos(q)),
      back = L[0] === 'B';
    add(
      j,
      'leg' + L,
      -Math.sin(q) * amp * (0.75 + 0.35 * fast) - up * 0.3 * pv + (back ? 0.15 : -0.12) * low,
      0,
      Math.sin(q) * amp * ls * 0.6 + m * low * 0.18,
    );
    add(j, 'foot' + L, (back ? -1 : 1) * (up * (0.9 * Math.min(1, amp * 2) + 0.6 * pv) + 0.35 * low));
  }
  const g = Math.sin(w) * fast;
  add(j, 'hips_', 0, Math.abs(c) * 0.05 * amp + Math.max(0, Math.sin(w + 0.6)) * 0.14 * fast - 0.1 * low + Math.sin(e.clock * 2 + e.seed) * 0.012, 0);
  add(j, 'hips', g * 0.16 + (e.ax || 0) * -0.12, -lag * 0.25, -tv * 0.045 * r);
  add(j, 'rump', -g * 0.42, -clamp(lag * 0.7 + tv * 0.09, -0.75, 0.75), 0);
  add(
    j,
    'head',
    -g * 0.14 + low * 0.35 + Math.sin(e.clock * 1.3 + e.seed) * 0.05 + (1 - alert) * 0.3,
    (e.gz || 0) * 0.8 + clamp(tv * 0.08, -0.4, 0.4) + Math.sin(e.clock * 0.6 + e.seed) * 0.2 * (1 - r) * (1 - alert * 0.7),
    -(e.gz || 0) * 0.12,
  );
  add(j, 'neck', low * 0.1, (e.gz || 0) * 0.35, 0);
  add(j, 'tail', 0.1 + 0.35 * r - low * 0.4, Math.sin(e.clock * 4 + e.seed) * 0.25 + tv * 0.12, 0);
  add(j, 'jaw', 0.12 + (e.act ? 0 : 0.1 * alert * (0.5 + 0.5 * Math.sin(e.clock * 5 + e.seed))));
  if (e.flinch) {
    const h = e.flinch,
      u = (h.t < 0.18 ? h.t / 0.18 : (1 - (h.t - 0.18) / 0.82) ** 2) * h.k;
    add(j, 'hips', -Math.cos(h.a) * 0.12 * u, Math.sin(h.a) * 0.3 * u, -Math.sin(h.a) * 0.35 * u);
    add(j, 'head', -0.5 * u, Math.sin(h.a) * 0.6 * u);
    add(j, 'hips_', 0, -0.08 * u, 0);
  }
}
/** Hanging in the air: it tips into the way it goes and trails behind itself. */
export function floaty(e, j, o = {}) {
  const t = e.clock,
    s = e.seed,
    f = e.fx ?? e.run,
    l = e.sx || 0,
    tv = e.tv || 0,
    free = 1 - taken(e),
    alert = e.alert ?? 1,
    gd = (e.gd || 0) * free,
    gz = (e.gz || 0) * free;
  add(j, 'hips_', 0, 0.25 + Math.sin(t * 1.8 + s) * 0.12, 0);
  add(j, 'hips', 0.1 + 0.38 * f + (e.ax || 0) * 0.25, -(e.lag || 0) * 0.5, -l * 0.35 - tv * 0.06);
  add(j, 'torso', -0.12 * f, (e.lag || 0) * 0.5 + gz * 0.35, l * 0.1);
  add(j, 'head', -0.2 * f, gz * 0.6 + clamp(tv * 0.07, -0.35, 0.35), l * 0.18);
  const H = HOLD[e.hold || o.hold],
    held = H ? alert * free : 0,
    rest = free * (1 - held);
  add(j, 'armL', (-0.5 + Math.sin(t * 1.6 + s) * 0.15 + 0.4 * f) * rest, 0, 0.35 * rest);
  add(j, 'armR', (-0.5 + Math.cos(t * 1.5 + s) * 0.15 + 0.4 * f) * rest, 0, -0.35 * rest);
  add(j, 'foreL', -0.6 * rest);
  add(j, 'foreR', -0.6 * rest);
  if (H) {
    mix(j, H.ready, held * (1 - gd));
    mix(j, H.guard, held * gd);
    add(j, 'armL', Math.sin(t * 1.6 + s) * 0.12 * held);
    add(j, 'armR', Math.cos(t * 1.5 + s) * 0.06 * held);
    if (H.grip != null) j.ikL = ['handR', 0, 0, H.grip, 1];
  }
  reel(e, j, 0.8);
  add(j, 'cape', 0.1 + 0.55 * Math.max(-0.4, f) + Math.sin(t * 2.6 + s) * 0.1, 0, Math.sin(t * 1.9 + s) * 0.08 + l * 0.35 - tv * 0.08);
  add(j, 'cape2', 0.05 + 0.6 * Math.max(-0.4, f) + Math.sin(t * 2.6 + s + 0.8) * 0.12, 0, l * 0.35);
  add(j, 'halo', 0, 0, t * 0.6);
  for (let i = 0; i < 6; i++) add(j, 'orb' + i, 0, t * 1.1 + (i * PI) / 3, 0);
}

/** Falling over, 0 to 1: the knees go first, then the rest, the way the last blow
 * went. h: how high the hips are, four: it has four legs */
export function fallen(e, j, h, k = 1, four) {
  const t = clamp(e.dead * 1.5),
    d = smooth((t - 0.12) / 0.88) ** 1.4,
    bounce = Math.sin(clamp((t - 0.86) / 0.14) * PI) * 0.05,
    a = e.fell ?? PI,
    knees = smooth(t * 2.2) * (1 - 0.6 * d);
  if (four) {
    const m = Math.sin(a) >= 0 ? -1 : 1;
    add(j, 'hips', 0.1 * d, 0, m * (1.42 * d - bounce) * k);
    add(j, 'hips_', 0, -(h - 0.2) * d * k, 0);
    add(j, 'head', 0.3 * d, m * -0.3 * d, 0);
    for (const [L, q] of [
      ['FL', -0.5],
      ['FR', 0.2],
      ['BL', 0.6],
      ['BR', -0.1],
    ]) {
      add(j, 'leg' + L, q * d);
      add(j, 'foot' + L, 0.6 * d * (L[0] === 'B' ? -1 : 1));
    }
    return;
  }
  const f = Math.cos(a),
    s = Math.sin(a),
    // Mostly onto the back or the face, a little to the side.
    way = f > -0.2 ? 1 : -1;
  add(j, 'hips', way * (1.45 * d - bounce) * k, s * 0.7 * d, -s * 0.35 * d * k);
  add(j, 'hips_', s * 0.2 * d, (-(h - 0.2) * d - 0.3 * h * knees) * k, 0);
  add(j, 'torso', way * 0.12 * d + 0.45 * knees, s * 0.3 * d, ((e.seed % 1) - 0.5) * 0.4 * d);
  add(j, 'head', (way > 0 ? -0.2 : -0.35) * d + 0.5 * knees, 0.6 * d * (s >= 0 ? 1 : -1), 0);
  add(j, 'armL', way > 0 ? -1.9 * d : -0.3 * d, 0, 0.9 * d);
  add(j, 'armR', way > 0 ? -0.9 * d : -0.4 * d, 0, -0.95 * d);
  add(j, 'foreL', -0.5 * d);
  add(j, 'foreR', -0.4 * d);
  add(j, 'handR', 0.7 * d);
  add(j, 'legL', -0.75 * knees + 0.1 * d, 0, 0.12 * d);
  add(j, 'shinL', 1.4 * knees + 0.25 * d);
  add(j, 'legR', -0.35 * knees - (way < 0 ? 0.35 : 0) * d, 0, -0.16 * d);
  add(j, 'shinR', 1.2 * knees + (way < 0 ? 0.6 : 0.15) * d);
}
