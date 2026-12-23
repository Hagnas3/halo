/** The hero, dressed in what is worn. Every slot changes the figure: how a thing was
 * made gives its shape, its rank and rarity how much there is of it. */
import { geo } from './geo.js';
import { looks } from './sprites.js';

const PI = Math.PI;
/** Build and colours of each class before anything is put on. */
const BODY = {
  warden: { w: 1.22, skin: '#c79a78', hair: '#7a4020', cloth: '#5c4a3a', trim: '#8a2420' },
  stalker: { w: 0.9, skin: '#d2a582', hair: '#3c2a1c', cloth: '#5a5a40', trim: '#33502a' },
  cinder: { w: 0.87, skin: '#dcb090', hair: '#e0d8d0', cloth: '#6a4a40', trim: '#8c2616' },
  grave: { w: 0.85, skin: '#c8c0b0', hair: '#28242e', cloth: '#4a4656', trim: '#3a2c58' },
};
const GOLD = '#f0c04c';
const HAND = [0, -0.38, 0.03];
const glowOf = (o) => (o.r > 1 ? 2.4 : o.r ? 1.5 : 0);
/** Clothes worn when a slot is empty. */
const plain = (c) => ({ s: 'none', m: c.cloth, w: '#3a2c22', h: c.cloth, e: c.trim, t: 0, r: 0 });

const head = (cls, c, o, u) =>
  geo((g) => {
    g.sph(0.14, { p: [0, 0.13, 0], c: c.skin });
    const G1 = glowOf(o);
    if (o.s === 'none') {
      g.sph(0.158, { p: [0, 0.185, -0.035], c: c.hair, s: [1, 0.85, 1] });
      if (cls === 'warden') g.cone(0.12, 0.26, { p: [0, -0.02, 0.09], r: [PI + 0.25, 0, 0], c: c.hair });
      if (cls === 'stalker')
        g.loft(
          [
            [0, 0.22, -0.14, 0.06],
            [0, 0.08, -0.24, 0.05],
            [0, -0.14, -0.24, 0.015],
          ],
          { c: c.hair },
        );
      if (cls === 'cinder')
        g.loft(
          [
            [0, 0.2, -0.13, 0.09],
            [0, 0.02, -0.2, 0.08],
            [0, -0.25, -0.2, 0.03],
          ],
          { c: '#a8a098', c2: c.hair },
        );
      if (cls === 'grave')
        g.mirror((s) =>
          g.loft(
            [
              [s * 0.1, 0.24, 0, 0.05],
              [s * 0.15, 0.08, 0.02, 0.05],
              [s * 0.13, -0.12, 0.05, 0.02],
            ],
            { c: c.hair },
          ),
        );
      g.mirror((s) => g.box(0.03, 0.025, 0.02, { p: [s * 0.055, 0.14, 0.135], c: '#201814' }));
      return;
    }
    if (o.s === 'steel') {
      g.cyl(0.165, 0.185, 0.24, { p: [0, 0.2, -0.01], c: o.m, c2: o.h, seg: 8 })
        .sph(0.168, { p: [0, 0.3, -0.01], c: o.m, c2: o.h, s: [1, 0.7, 1] })
        .box(0.24, 0.045, 0.06, { p: [0, 0.16, 0.155], c: '#150d08' })
        .box(0.045, 0.26, 0.05, { p: [0, 0.16, 0.175], c: o.r > 1 ? GOLD : o.h });
      if (o.t > 0) g.mirror((s) => g.box(0.05, 0.2, 0.12, { p: [s * 0.15, 0.08, 0.07], c: o.m }));
      if (u === 'antler')
        g.mirror((s) => {
          g.loft(
            [
              [s * 0.12, 0.34, 0, 0.04],
              [s * 0.34, 0.55, -0.05, 0.035],
              [s * 0.4, 0.85, 0, 0.012],
            ],
            { c: '#8a6a40', c2: '#e0d0a8' },
          );
          g.loft(
            [
              [s * 0.3, 0.5, -0.04, 0.03],
              [s * 0.52, 0.6, 0.04, 0.01],
            ],
            { c: '#c8b080' },
          ).loft(
            [
              [s * 0.36, 0.66, -0.03, 0.025],
              [s * 0.56, 0.82, 0.04, 0.01],
            ],
            { c: '#e0d0a8' },
          );
        });
      else if (o.t > 1 || o.r > 1) {
        const k = 0.8 + o.t * 0.08 + o.r * 0.1;
        g.mirror((s) =>
          g.loft(
            [
              [s * 0.15, 0.26, 0, 0.05],
              [s * 0.3 * k, 0.33, 0, 0.04],
              [s * 0.36 * k, 0.33 + 0.2 * k, 0.05, 0.01],
            ],
            { c: o.r > 1 ? GOLD : '#4a4038', c2: '#e8dcb8' },
          ),
        );
      }
      if (o.r > 1) g.box(0.04, 0.16, 0.3, { p: [0, 0.44, -0.03], c: o.e, glow: 0.6 });
      if (G1) g.sph(0.032, { p: [0, 0.285, 0.165], c: o.e, glow: G1 });
    } else if (o.s === 'rune') {
      g.cone(0.225, 0.46, { p: [0, 0.22, -0.045], r: [-0.3, 0, 0], c: o.m, c2: o.h, seg: 7 }).cyl(0.17, 0.24, 0.16, {
        p: [0, 0, -0.03],
        c: o.m,
        seg: 7,
      });
      g.mirror((s) => g.box(0.045, 0.025, 0.02, { p: [s * 0.05, 0.14, 0.14], c: o.r ? o.e : '#e8dcc0', glow: o.r ? 3 : 0.4 }));
      g.box(0.22, 0.07, 0.08, { p: [0, 0.045, 0.1], c: o.w });
      if (o.r) g.tor(0.17, 0.014, { p: [0, 0.23, 0.02], r: [1.25, 0, 0], c: o.r > 1 ? GOLD : o.h, seg: 14 });
      if (o.r > 1) {
        g.sph(0.035, { p: [0, 0.27, 0.165], c: o.e, glow: G1 });
        g.tor(0.24, 0.012, { p: [0, 0.32, -0.12], c: o.e, glow: 1.4, seg: 16 });
      }
      if (u === 'veil') g.box(0.3, 0.34, 0.03, { p: [0, 0.02, 0.17], c: '#d8ecfc', c2: '#ffffff', glow: 0.25 });
    } else {
      const fur = o.t ? o.h : o.m;
      g.sph(0.175, { p: [0, 0.2, -0.035], c: o.m, s: [1, 0.9, 1.05] }).cyl(0.13, 0.2, 0.16, { p: [0, 0, -0.05], c: o.m, seg: 7, j: 0.03 });
      g.mirror((s) => g.cone(0.055, 0.15, { p: [s * 0.1, 0.38, -0.02], r: [0, 0, -s * 0.25], c: fur, seg: 4 }));
      g.box(0.13, 0.07, 0.14, { p: [0, 0.255, 0.13], c: o.m }).box(0.05, 0.03, 0.03, { p: [0, 0.27, 0.205], c: '#1a1210' });
      g.mirror((s) => g.box(0.035, 0.022, 0.02, { p: [s * 0.055, 0.14, 0.135], c: o.r ? o.e : '#201814', glow: o.r ? 2.5 : 0 }));
      if (o.t > 1) g.mirror((s) => g.cone(0.018, 0.09, { p: [s * 0.09, 0.19, 0.15], r: [PI, 0, 0], c: '#f0e8d0', seg: 4 }));
      if (o.r > 1) g.tor(0.175, 0.018, { p: [0, 0.21, 0], r: [PI / 2, 0, 0], c: GOLD, seg: 12 });
    }
  });

const torso = (cls, c, o, neck, u) =>
  geo((g) => {
    const w = 0.42 * c.w,
      G1 = glowOf(o);
    if (o.s === 'none')
      g.box(w, 0.54, 0.25, { p: [0, 0.29, 0], c: o.m, c2: '#8c7c64', taper: 1.1 }).box(0.06, 0.2, 0.02, { p: [0, 0.46, 0.13], c: c.skin });
    if (o.s === 'steel') {
      g.box(w, 0.54, 0.26, { p: [0, 0.29, 0], c: o.w, taper: 1.1 }).box(w * 1.06, 0.36, 0.31, { p: [0, 0.39, 0], c: o.m, c2: o.h, taper: 1.14 });
      if (o.t) for (let i = 0; i < 3; i++) g.box(w * 0.96, 0.045, 0.29, { p: [0, 0.05 + i * 0.065, 0], c: i % 2 ? o.m : o.h });
      const k = 0.13 + o.t * 0.012 + o.r * 0.018;
      g.mirror((s) => {
        g.sph(k, { p: [s * (w * 0.62 + 0.06), 0.55, 0], s: [1.1, 0.85, 1.15], c: o.m, c2: o.h });
        if (o.r > 1)
          g.cone(0.055, 0.26, { p: [s * (w * 0.62 + 0.14), 0.7, 0], r: [0, 0, -s * 0.45], c: GOLD }).tor(k * 0.95, 0.02, {
            p: [s * (w * 0.62 + 0.06), 0.5, 0],
            r: [PI / 2, 0, 0],
            c: GOLD,
          });
        else if (o.t > 2) g.cone(0.045, 0.16, { p: [s * (w * 0.62 + 0.12), 0.67, 0], r: [0, 0, -s * 0.45], c: o.h });
      });
      if (o.r > 1) g.box(0.24, 0.24, 0.04, { p: [0, 0.4, 0.17], r: [0, 0, PI / 4], c: GOLD });
      if (G1) g.sph(u === 'core' ? 0.1 : 0.05, { p: [0, 0.4, 0.19], c: o.e, glow: u === 'core' ? 4 : G1 });
    }
    if (o.s === 'rune') {
      g.box(w, 0.54, 0.25, { p: [0, 0.29, 0], c: o.m, c2: o.h, taper: 1.12 }).box(0.1, 0.52, 0.03, { p: [0, 0.29, 0.135], c: o.r > 1 ? GOLD : o.w });
      g.mirror((s) => {
        g.cone(0.15 + o.t * 0.01, 0.28, { p: [s * (w * 0.62 + 0.03), 0.54, 0], r: [0, 0, -s * 1.1], c: o.m, c2: o.r > 1 ? GOLD : o.h });
        if (o.r) g.box(0.02, 0.22, 0.02, { p: [s * 0.11, 0.32, 0.14], r: [0, 0, s * 0.3], c: o.e, glow: G1 * 0.7 });
      });
      g.tor(0.13, 0.03, { p: [0, 0.55, 0.02], r: [1.3, 0, 0], c: o.r > 1 ? GOLD : o.h });
      if (o.r > 1) g.sph(0.05, { p: [0, 0.45, 0.16], c: o.e, glow: G1 });
    }
    if (o.s === 'hide') {
      g.box(w, 0.54, 0.26, { p: [0, 0.29, 0], c: o.m, c2: o.t === 2 || o.t === 4 ? o.h : o.m, taper: 1.13 }).box(0.06, 0.64, 0.29, {
        p: [0, 0.3, 0],
        r: [0, 0, 0.6],
        c: o.w,
      });
      const n = 9 + o.t,
        fur = o.t ? o.h : o.w;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * PI * 2;
        g.cone(0.065, 0.15, {
          p: [Math.cos(a) * w * 0.52, 0.55, Math.sin(a) * 0.14],
          r: [PI - Math.sin(a) * 0.5, 0, Math.cos(a) * 0.7],
          c: fur,
          seg: 4,
        });
      }
      if (o.r > 1)
        g.mirror((s) =>
          g
            .loft(
              [
                [s * w * 0.6, 0.56, 0, 0.07],
                [s * (w * 0.6 + 0.14), 0.68, 0.02, 0.03],
                [s * (w * 0.6 + 0.12), 0.82, 0.04, 0.008],
              ],
              { c: '#e8dcc0' },
            )
            .sph(0.03, { p: [s * 0.1, 0.44, 0.16], c: GOLD }),
        );
      if (G1) g.sph(0.04, { p: [0, 0.3, 0.165], c: o.e, glow: G1 });
    }
    if (cls === 'stalker') {
      g.cyl(0.07, 0.055, 0.52, { p: [-0.06, 0.36, -0.19], r: [0, 0, -0.35], c: '#5a3c22' });
      for (let i = 0; i < 4; i++)
        g.cyl(0.012, 0.012, 0.25, { p: [-0.18 + i * 0.03, 0.66, -0.19 + (i % 2) * 0.03], r: [0, 0, -0.35], c: '#d8cfa8', seg: 4 });
    }
    if (neck) {
      g.tor(0.105, neck.s === 'steel' ? 0.028 : 0.013, { p: [0, 0.56, 0.05], r: [1.0, 0, 0], c: neck.r > 1 ? GOLD : neck.h, seg: 12 });
      if (neck.s === 'hide')
        for (const s of [-1, 0, 1]) g.cone(0.02, 0.09, { p: [s * 0.05, 0.455 + Math.abs(s) * 0.03, 0.165], r: [PI, 0, 0], c: '#f0e6cc', seg: 4 });
      else g.sph(0.032 + neck.r * 0.006, { p: [0, 0.47, 0.17], c: neck.r ? neck.e : neck.h, glow: glowOf(neck) });
    }
  });

const hips = (c, o, boots) =>
  geo((g) => {
    const w = 0.34 * c.w;
    g.box(w, 0.25, 0.23, { c: '#3a2e26' }).box(w * 1.08, 0.07, 0.26, { p: [0, 0.1, 0], c: o.r > 1 ? GOLD : o.w });
    if (o.s === 'none') g.box(w * 1.06, 0.26, 0.25, { p: [0, -0.06, 0], c: o.m, taper: 0.95 });
    if (o.s === 'steel') {
      g.box(0.17, 0.4, 0.04, { p: [0, -0.18, 0.135], c: c.trim });
      g.mirror((s) => {
        for (let i = 0; i < 2 + (o.t > 1); i++)
          g.box(0.17, 0.12, 0.27, { p: [s * w * 0.42, -0.02 - i * 0.1, 0], r: [0, 0, s * (0.2 + i * 0.06)], c: i % 2 ? o.h : o.m });
      });
    }
    if (o.s === 'rune') {
      const l = boots ? 0.66 : 0.78;
      g.cyl(0.19, 0.38, l, { p: [0, -l / 2 + 0.05, 0], c: o.m, c2: o.h, seg: 9, j: 0.02 }).box(0.12, l * 0.92, 0.03, {
        p: [0, -l / 2 + 0.06, 0.29],
        r: [-0.23, 0, 0],
        c: o.r > 1 ? GOLD : o.w,
      });
      if (o.r) g.tor(0.365, 0.017, { p: [0, 0.07 - l, 0], r: [PI / 2, 0, 0], c: o.r > 1 ? GOLD : o.e, glow: o.r > 1 ? 0 : 0.8, seg: 18 });
    }
    if (o.s === 'hide') {
      g.box(w * 0.98, 0.4, 0.05, { p: [0, -0.2, 0.12], c: o.m, j: 0.03 }).box(w * 1.05, 0.5, 0.05, { p: [0, -0.24, -0.12], c: o.m, j: 0.04 });
      g.mirror((s) => g.box(0.05, 0.36, 0.24, { p: [s * w * 0.54, -0.18, 0], c: o.w, j: 0.03 }));
      if (o.t) for (let i = -2; i <= 2; i++) g.cone(0.045, 0.1, { p: [i * w * 0.23, -0.4, 0.13], r: [PI, 0, 0], c: o.h, seg: 4 });
    }
  });

const cape = (c, o) =>
  geo((g) => {
    const l = 0.85 + o.r * 0.09,
      w = 0.46 * Math.max(0.95, c.w * 0.95);
    g.box(w, l, 0.045, { p: [0, -l / 2 + 0.03, -0.02], c: c.trim, c2: o.s === 'none' ? c.trim : o.m, taper: 0.72, j: 0.03 });
    if (o.r) g.box(w * 1.02, 0.06, 0.055, { p: [0, 0.06 - l, -0.02], c: o.r > 1 ? GOLD : o.e, glow: o.r > 1 ? 0 : 0.5 });
    if (o.s === 'hide' && o.t) for (let i = -3; i <= 3; i++) g.cone(0.05, 0.13, { p: [i * 0.07, 0, -0.04], r: [PI - 0.3, 0, 0], c: o.h, seg: 4 });
  });

const upper = (c, o) =>
  geo((g) => {
    const t = c.w * 0.98;
    g.cyl(0.085 * t, 0.07 * t, 0.36, { p: [0, -0.17, 0], c: o.s === 'steel' ? o.w : o.m, seg: 6 });
    if (o.s === 'steel' && o.t) g.cyl(0.1 * t, 0.085 * t, 0.16, { p: [0, -0.2, 0], c: o.m, c2: o.h, seg: 7 });
    if (o.s === 'none') g.cyl(0.06 * t, 0.055 * t, 0.12, { p: [0, -0.31, 0], c: c.skin, seg: 6 });
  });

const forearm = (g, c, o, chest) => {
  const t = c.w * 0.98,
    G1 = glowOf(o);
  g.cyl(0.062 * t, 0.05 * t, 0.34, { p: [0, -0.16, 0], c: chest.s === 'rune' ? chest.m : c.skin, seg: 6 }).box(0.085 * t, 0.12, 0.095 * t, {
    p: HAND,
    c: o.s === 'none' ? c.skin : o.s === 'steel' ? o.m : o.w,
  });
  if (chest.s === 'rune') g.cyl(0.055, 0.115, 0.26, { p: [0, -0.15, 0], c: chest.m, c2: chest.h, seg: 7 });
  if (o.s === 'steel') {
    g.cyl(0.1 * t, 0.07 * t, 0.24, { p: [0, -0.19, 0], c: o.m, c2: o.h, seg: 7 }).box(0.1 * t, 0.05, 0.11 * t, { p: [0, -0.35, 0.02], c: o.h });
    if (o.r > 1)
      g.tor(0.085 * t, 0.02, { p: [0, -0.08, 0], r: [PI / 2, 0, 0], c: GOLD, seg: 9 }).cone(0.035, 0.16, {
        p: [0, -0.1, -0.1],
        r: [-0.7, 0, 0],
        c: GOLD,
      });
  }
  if (o.s === 'rune') {
    for (let i = 0; i < 3; i++) g.cyl(0.074 * t, 0.07 * t, 0.045, { p: [0, -0.14 - i * 0.075, 0], c: i % 2 ? o.h : o.m, seg: 7 });
    if (o.r) g.tor(0.085, 0.013, { p: [0, -0.3, 0], r: [PI / 2, 0, 0], c: o.e, glow: G1, seg: 9 });
  }
  if (o.s === 'hide') {
    g.cyl(0.08 * t, 0.07 * t, 0.22, { p: [0, -0.2, 0], c: o.m, seg: 6 }).tor(0.075 * t, 0.028, {
      p: [0, -0.1, 0],
      r: [PI / 2, 0, 0],
      c: o.t ? o.h : o.w,
      seg: 8,
    });
    if (o.t > 1) for (const x of [-1, 0, 1]) g.cone(0.012, 0.1, { p: [x * 0.028, -0.47, 0.05], r: [PI - 0.3, 0, 0], c: '#f0e8d0', seg: 4 });
    if (o.r > 1) g.tor(0.078 * t, 0.014, { p: [0, -0.29, 0], r: [PI / 2, 0, 0], c: GOLD, seg: 8 });
  }
  if (G1 && o.s !== 'rune') g.sph(0.026, { p: [0, -0.2, 0.085 * t], c: o.e, glow: G1 });
};

const shin = (c, o, side) =>
  geo((g) => {
    const t = c.w * 0.98,
      foot = (col, w = 0.13, l = 0.25) => g.box(w * t, 0.1, l, { p: [0, -0.46, 0.05], c: col }),
      G1 = glowOf(o);
    g.cyl(0.078 * t, 0.058 * t, 0.44, { p: [0, -0.22, 0], c: o.s === 'none' ? '#7c6a54' : '#3f332a', seg: 6 });
    if (o.s === 'none') foot('#6a5038', 0.115, 0.22);
    if (o.s === 'steel') {
      g.cyl(0.1 * t, 0.08 * t, 0.34, { p: [0, -0.26, 0], c: o.m, c2: o.h, seg: 7 }).cone(0.07, 0.14, { p: [0, -0.05, 0.08], r: [0.5, 0, 0], c: o.h });
      foot(o.m, 0.15, 0.29);
      if (o.t > 1) g.box(0.12, 0.05, 0.12, { p: [0, -0.42, 0.13], c: o.h });
      if (o.r > 1)
        g.tor(0.1 * t, 0.018, { p: [0, -0.11, 0], r: [PI / 2, 0, 0], c: GOLD, seg: 9 }).cone(0.03, 0.14, {
          p: [0, -0.4, -0.13],
          r: [-2, 0, 0],
          c: GOLD,
        });
    }
    if (o.s === 'rune') {
      g.cyl(0.085 * t, 0.068 * t, 0.26, { p: [0, -0.3, 0], c: o.m, seg: 7 });
      foot(o.m, 0.12, 0.26);
      g.cone(0.04, 0.12, { p: [0, -0.43, 0.2], r: [0.9, 0, 0], c: o.m });
      if (o.r) g.tor(0.09 * t, 0.014, { p: [0, -0.2, 0], r: [PI / 2, 0, 0], c: o.r > 1 ? GOLD : o.e, glow: o.r > 1 ? 0 : 1.4, seg: 9 });
      if (o.r > 1)
        for (let i = 0; i < 3; i++)
          g.box(0.012, 0.05, 0.14 - i * 0.03, { p: [side * 0.09, -0.3 + i * 0.06, -0.09], r: [0.6, 0, 0], c: o.e, glow: 1.6 });
    }
    if (o.s === 'hide') {
      g.cyl(0.092 * t, 0.075 * t, 0.3, { p: [0, -0.29, 0], c: o.m, seg: 7 });
      foot(o.m, 0.135, 0.27);
      for (let i = 0; i < 7; i++)
        g.cone(0.035, 0.09, { p: [Math.cos(i * 0.9) * 0.08 * t, -0.14, Math.sin(i * 0.9) * 0.08 * t], r: [PI, 0, 0], c: o.t ? o.h : o.w, seg: 4 });
      if (o.t > 1) for (const x of [-1, 1]) g.cone(0.013, 0.07, { p: [x * 0.035, -0.48, 0.2], r: [PI / 2, 0, 0], c: '#f0e8d0', seg: 4 });
      if (o.r > 1) g.tor(0.086 * t, 0.016, { p: [0, -0.33, 0], r: [PI / 2, 0, 0], c: GOLD, seg: 9 });
    }
    if (G1 && o.s !== 'rune') g.sph(0.026, { p: [0, -0.18, 0.09 * t], c: o.e, glow: G1 });
  });

/** Weapons, held in the right hand except for the bow. */
const WEAPON = {
  warden(g, o) {
    const y = -0.38,
      z = 0.92,
      G1 = glowOf(o),
      bone = '#dccfae';
    g.cyl(0.028, 0.032, 1.25, { p: [0, y, 0.35], r: [PI / 2, 0, 0], c: o.w, seg: 6 });
    if (o.r > 1) for (const k of [0.1, 0.45]) g.tor(0.036, 0.014, { p: [0, y, k], c: GOLD, seg: 8 });
    if (o.s === 'rune') {
      g.rock(0.24 + o.t * 0.01, { p: [0, y, z], c: '#54505a', c2: o.m }).box(0.03, 0.34, 0.03, {
        p: [0, y, z + 0.2],
        c: o.r ? o.e : o.h,
        glow: 0.4 + G1,
      });
      g.mirror((s) => g.box(0.03, 0.2, 0.03, { p: [s * 0.19, y, z + 0.06], r: [0.5, 0, 0], c: o.r ? o.e : o.h, glow: 0.4 + G1 }));
      if (o.r > 1) g.tor(0.32, 0.018, { p: [0, y, z], c: GOLD, seg: 16 });
    } else if (o.s === 'hide') {
      g.sph(0.17, { p: [0, y, z], c: bone, s: [1, 1.15, 1.2] }).tor(0.06, 0.04, { p: [0, y, z - 0.22], c: o.m, seg: 7 });
      for (let i = 0; i < 6 + o.t; i++) {
        const a = (i / (6 + o.t)) * PI * 2;
        g.cone(0.045, 0.2 + o.r * 0.03, {
          p: [Math.cos(a) * 0.2, y + Math.sin(a) * 0.2, z + (i % 2) * 0.12 - 0.05],
          r: [0, 0, a - PI / 2],
          c: '#f4ead0',
          c2: o.m,
          seg: 5,
        });
      }
      if (G1) g.sph(0.06, { p: [0, y, z + 0.18], c: o.e, glow: G1 });
    } else {
      const k = 1 + o.t * 0.05;
      g.box(0.24 * k, 0.34 * k, 0.24 * k, { p: [0, y, z], c: o.m, c2: o.h }).box(0.28 * k, 0.09, 0.28 * k, { p: [0, y, z], c: o.r > 1 ? GOLD : o.w });
      if (o.t > 2 || o.r > 1) g.mirror((s) => g.cone(0.07, 0.17, { p: [0, y + s * 0.24 * k, z], r: [s < 0 ? PI : 0, 0, 0], c: o.h, seg: 5 }));
      if (G1) g.box(0.1, 0.36 * k, 0.1, { p: [0, y, z], c: o.e, glow: G1 * 0.7 });
    }
  },
  cinder(g, o) {
    const top = [0, -0.4, 0.92],
      G1 = glowOf(o);
    g.loft(
      [
        [0, -0.38, -0.65, 0.02],
        [o.s === 'hide' ? 0.03 : 0, -0.38, 0.1, 0.028],
        [0, -0.4, 0.75, 0.032],
      ],
      { c: o.w, c2: o.s === 'steel' ? o.m : o.w },
    );
    if (o.s === 'steel') {
      g.cyl(0.13, 0.05, 0.16, { p: [0, -0.4, 0.84], r: [PI / 2, 0, 0], c: o.m, c2: o.h, seg: 7 });
      for (let i = 0; i < 4 + (o.t > 2) * 2; i++) {
        const a = i * (PI / (o.t > 2 ? 3 : 2));
        g.cone(0.025, 0.2 + o.r * 0.03, {
          p: [Math.cos(a) * 0.12, -0.4 + Math.sin(a) * 0.12, 0.98],
          r: [PI / 2, 0, 0],
          c: o.r > 1 ? GOLD : o.h,
          seg: 4,
        });
      }
    } else if (o.s === 'rune') g.tor(0.13 + o.t * 0.006, 0.022, { p: top, r: [0, PI / 2, 0], c: o.r > 1 ? GOLD : o.m, arc: 5 });
    else
      g.mirror((s) => {
        g.loft(
          [
            [0, -0.4, 0.72, 0.03],
            [s * 0.13, -0.4, 0.86, 0.026],
            [s * 0.09, -0.4, 1.08, 0.008],
          ],
          { c: o.w, c2: o.m },
        );
        if (o.t) g.box(0.05, 0.012, 0.03, { p: [s * 0.1, -0.35, 0.8], c: '#6cb860' });
      });
    g.sph(0.055 + o.r * 0.014, { p: top, c: o.r ? o.e : '#ff9030', glow: 1.4 + G1 * 0.7 });
    if (o.r > 1) for (const k of [0.15, 0.5]) g.tor(0.036, 0.013, { p: [0, -0.385, k], c: GOLD, seg: 8 });
    if (o.r > 1) g.tor(0.22, 0.01, { p: top, r: [1.2, 0.4, 0], c: o.e, glow: 1.8, seg: 18 });
  },
  grave(g, o) {
    const G1 = glowOf(o),
      bone = '#dcd4b8',
      b = o.s === 'hide' ? bone : o.m,
      k = 1 + o.t * 0.05 + (o.r > 1) * 0.08;
    g.loft(
      [
        [0, -0.38, -0.7, 0.018],
        [0, -0.38, 0, 0.026],
        [0, -0.38, 0.8, 0.026],
      ],
      { c: o.w, c2: o.s === 'hide' ? bone : o.w },
    );
    if (o.s === 'hide') for (let i = 0; i < 6; i++) g.sph(0.042, { p: [0, -0.38, 0.1 + i * 0.13], c: bone, d: 0 });
    g.loft(
      [
        [0, -0.38, 0.8, 0.05],
        [0, -0.38 - 0.17 * k, 0.98, 0.045],
        [0, -0.38 - 0.44 * k, 0.98, 0.03],
        [0, -0.38 - 0.67 * k, 0.8, 0.004],
      ],
      { c: b, c2: o.h, glow: o.s === 'rune' ? 0.4 + G1 * 0.3 : 0.1, seg: 4 },
    );
    if (o.s === 'steel' && o.t > 2)
      g.loft(
        [
          [0, -0.38, 0.8, 0.045],
          [0, -0.22, 0.94, 0.03],
          [0, -0.06, 0.86, 0.004],
        ],
        { c: o.m, c2: o.h, seg: 4 },
      );
    if (o.s === 'rune') g.tor(0.09, 0.014, { p: [0, -0.38, 0.82], r: [0, PI / 2, 0], c: o.r ? o.e : o.h, glow: 0.4 + G1 * 0.6, seg: 12 });
    if (o.r > 1) for (const z of [0.05, 0.4, 0.72]) g.tor(0.034, 0.014, { p: [0, -0.38, z], c: GOLD, seg: 8 });
    if (G1) g.sph(0.045, { p: [0, -0.38, 0.86], c: o.e, glow: G1 });
  },
  stalker(g, o) {
    const G1 = glowOf(o),
      b = o.s === 'hide' && o.t ? '#cdb98c' : o.m,
      k = 1 + o.t * 0.025,
      p = (y, z, r) => [0, y, z * k + 0.05, r];
    g.loft(
      [
        p(-0.28, 0.73, 0.012),
        p(-0.42, 0.57, 0.025),
        p(-0.52, 0.25, 0.035),
        p(-0.46, 0, 0.032),
        p(-0.52, -0.25, 0.035),
        p(-0.42, -0.57, 0.025),
        p(-0.28, -0.73, 0.012),
      ],
      { c: o.w, c2: b },
    );
    g.box(0.008, 0.008, 1.44 * k, { p: [0, -0.28, 0.05], c: o.r ? o.e : '#e0d8c0', glow: 0.3 + G1 * 0.4 }).cyl(0.045, 0.045, 0.16, {
      p: [0, -0.46, 0.05],
      r: [PI / 2, 0, 0],
      c: o.r > 1 ? GOLD : o.w,
    });
    g.mirror((s) => {
      const z = 0.05 + s * 0.42 * k;
      if (o.s === 'steel') g.box(0.05, 0.05, 0.24, { p: [0, -0.5, z], r: [s * 0.35, 0, 0], c: o.m, c2: o.h });
      if (o.s === 'steel' && (o.t > 2 || o.r > 1)) g.cone(0.05, 0.26, { p: [0, -0.62, z], r: [PI - s * 0.6, 0, 0], c: o.h, seg: 4 });
      if (o.s === 'rune') g.sph(0.035, { p: [0, -0.5, z], c: o.r ? o.e : o.h, glow: 0.5 + G1 * 0.8 });
      if (o.s === 'hide' && o.t)
        for (const q of [0.24, 0.5])
          g.cone(0.022, 0.16 + o.r * 0.02, { p: [0, -0.58, 0.05 + s * q * k], r: [PI - s * 0.3, 0, 0], c: '#f0e6cc', seg: 4 });
      if (o.r > 1) g.tor(0.03, 0.014, { p: [0, -0.36, 0.05 + s * 0.62 * k], c: GOLD, seg: 7 });
    });
    if (G1) g.sph(0.04, { p: [0, -0.52, 0.05], c: o.e, glow: G1 });
  },
};

/** Tells two outfits apart. */
export const outfitKey = (cls, eq) =>
  cls +
  ':' +
  ['helm', 'chest', 'gloves', 'boots', 'weapon', 'amulet', 'ring']
    .map((s) => (eq[s] ? `${eq[s].id}.${eq[s].rar}.${Math.floor((eq[s].il - 1) / 7)}` : '-'))
    .join(':');
/** All parts of the figure, by joint. */
export function outfit(cls, eq) {
  const c = BODY[cls],
    o = (s) => (eq[s] ? looks(eq[s]) : plain(c)),
    chest = o('chest'),
    gloves = o('gloves'),
    boots = o('boots'),
    arm = (side) =>
      geo((g) => {
        forearm(g, c, gloves, chest);
        const wp = eq.weapon && looks(eq.weapon);
        if (wp && (cls === 'stalker') === side > 0) WEAPON[cls](g, wp);
        if (side > 0 && cls === 'warden') {
          const m = chest.s === 'none' ? { m: '#5c4a3a', h: '#8a7458' } : chest;
          g.cyl(0.32, 0.29, 0.07, { p: [0.12, -0.26, 0.03], r: [0, 0, PI / 2], c: m.m, c2: m.h, seg: 9 }).cyl(0.11, 0.15, 0.12, {
            p: [0.17, -0.26, 0.03],
            r: [0, 0, PI / 2],
            c: chest.r > 1 ? GOLD : '#8a7a5c',
            seg: 8,
          });
        }
        if (side > 0 && cls === 'grave') g.sph(0.07, { p: [0, -0.52, 0.03], c: wp?.r ? wp.e : '#a050ff', glow: 3 });
        if (side > 0 && eq.ring) {
          const r = looks(eq.ring);
          g.tor(0.05, 0.016, { p: [0, -0.4, 0.05], r: [PI / 2, 0, 0], c: r.r > 1 ? GOLD : r.h, seg: 8 }).sph(0.024, {
            p: [0, -0.4, 0.1],
            c: r.r ? r.e : r.h,
            glow: glowOf(r),
          });
        }
      }),
    leg = geo((g) => g.cyl(0.108 * c.w, 0.08 * c.w, 0.46, { p: [0, -0.22, 0], c: '#4a3c30', seg: 6 }));
  return {
    head: head(cls, c, o('helm'), eq.helm?.u),
    torso: torso(cls, c, chest, eq.amulet && looks(eq.amulet), eq.chest?.u),
    hips: hips(c, chest, !!eq.boots),
    cape: cape(c, chest),
    armL: upper(c, chest),
    armR: upper(c, chest),
    foreL: arm(1),
    foreR: arm(-1),
    legL: leg,
    legR: leg.clone(),
    shinL: shin(c, boots, 1),
    shinR: shin(c, boots, -1),
  };
}
