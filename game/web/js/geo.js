import * as T from '../lib/three.js';
import { rng } from './util.js';

const q = new T.Quaternion(),
  e = new T.Euler(),
  m = new T.Matrix4(),
  c = new T.Color(),
  v = new T.Vector3(),
  one = new T.Vector3(1, 1, 1),
  pos = new T.Vector3();
const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s) - 0.5;
};

/** Builds one coloured mesh out of simple solids. Options for each solid:
 * p position, r rotation, s scale, c colour, c2 colour at the top, glow, j roughness. */
export class Geo {
  constructor() {
    this.P = [];
    this.C = [];
    this.L = [];
  }
  add(g, o = {}) {
    g = g.index ? g.toNonIndexed() : g;
    const a = g.attributes.position;
    g.computeBoundingBox();
    const lo = g.boundingBox.min.y,
      hi = g.boundingBox.max.y,
      ca = new T.Color(o.c || '#888888'),
      cb = o.c2 ? new T.Color(o.c2) : ca,
      j = o.j || 0;
    m.compose(
      pos.set(...(o.p || [0, 0, 0])),
      q.setFromEuler(e.set(...(o.r || [0, 0, 0]))),
      Array.isArray(o.s) ? v.set(...o.s).clone() : o.s ? v.setScalar(o.s).clone() : one,
    );
    const i0 = this.P.length;
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i);
      const h = hi > lo ? (v.y - lo) / (hi - lo) : 0;
      if (j) v.set(v.x + hash(v.x, v.y, v.z) * j, v.y + hash(v.y, v.z, v.x) * j, v.z + hash(v.z, v.x, v.y) * j);
      v.applyMatrix4(m);
      this.P.push(v.x, v.y, v.z);
      c.copy(ca).lerp(cb, h);
      this.C.push(c.r, c.g, c.b);
      this.L.push(o.glow || 0);
    }
    // A little variation from face to face reads as painted, not plastic.
    for (let t = i0 / 3; t < this.P.length / 3; t += 3) {
      const k = 1 + hash(t, i0, 3) * (o.v ?? 0.16);
      for (let n = t * 3; n < t * 3 + 9; n++) this.C[n] *= k;
    }
    return this;
  }
  box(w, h, d, o = {}) {
    const g = new T.BoxGeometry(w, h, d);
    if (o.taper != null) {
      const a = g.attributes.position;
      for (let i = 0; i < a.count; i++)
        if (a.getY(i) > 0) {
          a.setX(i, a.getX(i) * o.taper);
          a.setZ(i, a.getZ(i) * o.taper);
        }
    }
    return this.add(g, o);
  }
  cyl(rt, rb, h, o = {}) {
    return this.add(new T.CylinderGeometry(rt, rb, h, o.seg || 7, o.hs || 1), o);
  }
  cone(r, h, o = {}) {
    return this.add(new T.ConeGeometry(r, h, o.seg || 6), o);
  }
  sph(r, o = {}) {
    return this.add(new T.IcosahedronGeometry(r, o.d ?? 1), o);
  }
  rock(r, o = {}) {
    return this.add(new T.DodecahedronGeometry(r, 0), { j: r * 0.45, ...o });
  }
  tor(r, t, o = {}) {
    return this.add(new T.TorusGeometry(r, t, o.ts || 5, o.seg || 12, o.arc || Math.PI * 2), o);
  }
  /** A tube through points [x, y, z, radius]: horns, limbs, branches, tails. */
  loft(pts, o = {}) {
    const n = o.seg || 6,
      V = [],
      I = [],
      a = new T.Vector3(),
      b = new T.Vector3(),
      t = new T.Vector3(),
      up = new T.Vector3(),
      sd = new T.Vector3();
    pts.forEach((p, i) => {
      a.set(...(pts[i - 1] || p).slice(0, 3));
      b.set(...(pts[i + 1] || p).slice(0, 3));
      t.subVectors(b, a).normalize();
      sd.set(0, 0, 1);
      if (Math.abs(t.z) > 0.9) sd.set(1, 0, 0);
      up.crossVectors(sd, t).normalize();
      sd.crossVectors(t, up);
      for (let k = 0; k < n; k++) {
        const h = (k / n) * Math.PI * 2,
          r = p[3];
        V.push(
          p[0] + (up.x * Math.cos(h) + sd.x * Math.sin(h)) * r,
          p[1] + (up.y * Math.cos(h) + sd.y * Math.sin(h)) * r,
          p[2] + (up.z * Math.cos(h) + sd.z * Math.sin(h)) * r,
        );
      }
      if (i)
        for (let k = 0; k < n; k++) {
          const A = (i - 1) * n + k,
            B = (i - 1) * n + ((k + 1) % n),
            C = i * n + k,
            D = i * n + ((k + 1) % n);
          I.push(A, B, C, B, D, C);
        }
    });
    for (let k = 1; k < n - 1; k++) {
      I.push(0, k + 1, k);
      const z = (pts.length - 1) * n;
      I.push(z, z + k, z + k + 1);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(V, 3));
    g.setIndex(I);
    return this.add(g, o);
  }
  /** The same solids again on the other side. */
  mirror(fn) {
    fn(1);
    fn(-1);
    return this;
  }
  done() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.P, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.C, 3));
    g.setAttribute('glow', new T.Float32BufferAttribute(this.L, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}
export const geo = (fn) => {
  const g = new Geo();
  fn(g);
  return g.done();
};
export const vary = (seed) => rng(seed * 7919 + 13);
/** Eyes that read from far away. */
export const eyes = (g, x, y, z, c, s = 0.035, k = 4) => g.mirror((m) => g.sph(s, { p: [m * x, y, z], c, glow: k, d: 0 }));
