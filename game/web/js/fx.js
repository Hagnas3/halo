import * as T from '../lib/three.js';
import { G, R, TAU, clamp, col, smooth } from './util.js';
import { U, NOISE, matter } from './gfx.js';
import { geo } from './geo.js';
import { Particles, GLOW, SPARK, SMOKE, RING, SHARD, FLAME, STAR } from './particles.js';

/** Colours of each damage type: core, edge. */
export const HUE = {
  phys: ['#fff0d8', '#c8a888'],
  fire: ['#ffb040', '#ff3c08'],
  cold: ['#c8f0ff', '#3090ff'],
  light: ['#fff6c0', '#7aa0ff'],
  shadow: ['#d8a0ff', '#6a18d0'],
  poison: ['#d0ff70', '#3c9010'],
  blood: ['#a01810', '#400404'],
  holy: ['#ffe8a0', '#ffb030'],
  red: ['#ff7060', '#c00c1c'],
  seidr: ['#b8fff0', '#10a890'],
};
export const DISC = 0,
  CONE = 1,
  LINE = 2,
  SCORCH = 3,
  BLOOD = 4,
  RUNE = 5,
  FROST = 6,
  SHOCK = 7,
  LAVA = 8,
  POISON = 9,
  CRACK = 10,
  SAFE = 11,
  VOID = 12,
  HOOP = 13;

const ground = (kindCode) =>
  new T.ShaderMaterial({
    uniforms: { uTime: U.uTime },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    blendSrcAlpha: T.OneFactor,
    blendDstAlpha: T.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 iA,iB,iC;varying vec2 vUv;varying vec4 vA,vC;varying vec2 vS;uniform float uTime;
void main(){vUv=position.xy;vA=vec4(iB.xy,iB.z,iB.w);vC=iC;float c=cos(iA.w),s=sin(iA.w);vec2 half_=iB.w==2.?vec2(iA.z*.5,iB.x*.5):vec2(iA.z);vS=half_;
vec2 q=vec2(position.x*half_.x,-position.y*half_.y);if(iB.w==2.)q.y+=half_.y;vec2 w=vec2(q.x*c+q.y*s,-q.x*s+q.y*c);
gl_Position=projectionMatrix*viewMatrix*vec4(iA.x+w.x,.05,iA.y+w.y,1.);}`,
    fragmentShader: `varying vec2 vUv;varying vec4 vA,vC;varying vec2 vS;uniform float uTime;${NOISE}
void main(){
  int k=int(vA.w+.5);float pr=vA.y,r=length(vUv),a=0.,add=1.;vec3 c=vC.rgb;vec2 m=vUv*vS;float px=.09;
  if(k<3){ // The ground darkens and smoulders where a great blow will land. No outline, nothing that grows.
    float n=fbm(m*1.15+vC.r*3.+uTime*.12),in_=k==0?(1.-r)*vS.x:k==1?min((1.-r)*vS.x,(vA.x-abs(atan(vUv.x,-vUv.y)))*r*vS.x):min((1.-abs(vUv.x))*vS.x,(1.-abs(vUv.y))*vS.y);
    float w=smoothstep(0.,.75,in_-n*.5+.12);float em=smoothstep(.07,.0,abs(n-.47))*w*pr;a=w*(.2+.38*pr);a=max(a,em*.75);c=c*em*.9;add=0.;}
  else if(k==3){float n=fbm(m*1.4+vA.x);a=smoothstep(1.,.3,r+n*.7-.2)*.75;c=vec3(.004);float em=smoothstep(.55,.62,n)*smoothstep(1.,.2,r)*pr;c+=vC.rgb*em*3.;add=0.;}
  else if(k==4){float n=fbm(m*2.+vA.x)+.35*fbm(m*7.);a=smoothstep(.02,.1,(1.-r)*1.1-n)*.8;c*=.35+.4*n;add=0.;}
  else if(k==5){float an=atan(vUv.x,vUv.y)+uTime*.25;float ring=smoothstep(.03,0.,abs(r-.94))+smoothstep(.02,0.,abs(r-.72));float sp=smoothstep(.12,.02,abs(fract(an/6.2832*12.)-.5)*r)*step(.72,r)*step(r,.94);
    float a2=an*-1.7;vec2 z=vec2(cos(a2),sin(a2))*r;float tri=0.;for(int i=0;i<3;i++){float b=float(i)*2.0944;tri+=smoothstep(.025,0.,abs(dot(z,vec2(cos(b),sin(b)))-.35));}a=(ring+sp+tri*step(r,.7))*pr+.12*(1.-r)*step(r,1.);}
  else if(k==6){float n=vn(m*3.)+vn(m*9.)*.5;a=smoothstep(1.,.5,r+n*.3)*.55*pr;c=mix(c,vec3(.8,.95,1.),smoothstep(.9,1.2,n));add=.35;}
  else if(k==7){float w=.10+.16*(1.-pr);a=smoothstep(w,0.,abs(r-pr*.95))*(1.-pr)*step(r,1.);a*=.6+.8*fbm(vUv*6.);}
  else if(k==8){float n=fbm(m*.9+vec2(uTime*.12,vA.x)),n2=fbm(m*1.7-uTime*.1+n*2.);float ed=smoothstep(1.,.82,r+n*.22);a=ed*pr;c=mix(vec3(.05,.008,.0),vC.rgb*3.2,smoothstep(.62,.34,n2));add=.0;}
  else if(k==9){float n=fbm(m*1.1+uTime*.15+vA.x),b=smoothstep(.72,.78,vn(m*3.+uTime*.6));a=smoothstep(1.,.7,r+n*.35)*.6*pr;c=c*(.35+n)+b*c*2.;add=.25;}
  else if(k==10){float n=fbm(m*1.3+vA.x);float cr=smoothstep(.05,.0,abs(n-.47))*smoothstep(1.,.35,r);a=cr*pr*1.2;c*=2.;add=.7;}
  else if(k==11){float e=smoothstep(.2,0.,abs(r-.96)*vS.x);a=(e+.2*(1.-r)+.12*sin(uTime*6.-r*12.)+.1)*pr;if(r>1.)discard;add=.7;}
  else if(k==13){a=smoothstep(.55,0.,abs(r-.94)*vS.x)*(.7+.5*fbm(m*2.));}
  else{float an=atan(vUv.x,vUv.y);float sw=fbm(vec2(an*1.6+r*5.-uTime*2.5,r*3.-uTime));a=smoothstep(1.,.55,r)*pr;c=mix(vec3(0.),vC.rgb*2.5,smoothstep(.35,.95,r)*sw*1.8);add=0.;}
  c=min(c,vec3(1.1));a*=vC.a;if(add>.15){c*=.62;a*=k==5?.3:.7;}if(a<.004)discard;gl_FragColor=vec4(c*a,a*(1.-add));}`,
  });

/** A growing list of copies of one flat shape, rewritten every frame. */
class Quads {
  constructor(scene, mat, max, order, base) {
    const g = new T.InstancedBufferGeometry();
    g.setAttribute('position', base.attributes.position);
    g.setIndex(base.index);
    this.max = max;
    this.at = ['iA', 'iB', 'iC'].map((n) => {
      const a = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4);
      a.setUsage(T.DynamicDrawUsage);
      g.setAttribute(n, a);
      return a;
    });
    this.g = g;
    this.n = 0;
    this.mesh = new T.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    scene.add(this.mesh);
  }
  put(...v) {
    if (this.n >= this.max) return;
    for (let j = 0; j < 3; j++) for (let k = 0; k < 4; k++) this.at[j].array[this.n * 4 + k] = v[j * 4 + k];
    this.n++;
  }
  done() {
    this.g.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of this.at) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 4);
      a.needsUpdate = true;
    }
    this.n = 0;
  }
}
const plane = () => {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

const SPIKES = {
  ice: geo((g) => {
    g.cone(0.28, 2, { p: [0, 0.8, 0], c: '#5aa0d8', c2: '#e8fbff', glow: 0.35, seg: 5 })
      .cone(0.18, 1.2, { p: [0.28, 0.45, 0.1], r: [0.2, 0, -0.4], c: '#5aa0d8', c2: '#e8fbff', glow: 0.35, seg: 5 })
      .cone(0.15, 1, { p: [-0.2, 0.4, -0.16], r: [-0.3, 0, 0.4], c: '#5aa0d8', c2: '#e8fbff', glow: 0.35, seg: 5 });
  }),
  bone: geo((g) =>
    g.loft(
      [
        [0, -0.2, 0, 0.2],
        [0.05, 0.7, 0, 0.17],
        [0.2, 1.4, 0, 0.1],
        [0.5, 2, 0, 0.01],
      ],
      { c: '#8a7f68', c2: '#efe6cc', seg: 5 },
    ),
  ),
  rock: geo((g) => {
    g.cone(0.55, 1.7, { p: [0, 0.5, 0], c: '#2c2622', c2: '#7c6a58', seg: 5, j: 0.2 }).cone(0.35, 1.1, {
      p: [0.4, 0.3, 0.2],
      r: [0.3, 0, -0.5],
      c: '#2c2622',
      c2: '#7c6a58',
      seg: 5,
      j: 0.12,
    });
  }),
  root: geo((g) => {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1;
      g.loft(
        [
          [Math.cos(a) * 0.4, -0.2, Math.sin(a) * 0.4, 0.17],
          [Math.cos(a) * 0.45, 0.6, Math.sin(a) * 0.45, 0.13],
          [Math.cos(a) * 0.1, 1.3, Math.sin(a) * 0.1, 0.08],
          [-Math.cos(a) * 0.3, 1.9, -Math.sin(a) * 0.3, 0.01],
        ],
        { c: '#1c1510', c2: '#6b5136', seg: 5 },
      );
    }
  }),
  void: geo((g) => {
    g.cone(0.3, 2.2, { p: [0, 0.8, 0], c: '#18042c', c2: '#b060ff', glow: 0.7, seg: 4 }).cone(0.2, 1.2, {
      p: [0.25, 0.4, 0.2],
      r: [0.3, 0, -0.4],
      c: '#18042c',
      c2: '#b060ff',
      glow: 0.7,
      seg: 4,
    });
  }),
  magma: geo((g) => {
    g.cone(0.5, 1.8, { p: [0, 0.5, 0], c: '#ff5410', c2: '#241410', seg: 5, j: 0.2, glow: 0.8 });
  }),
};

export class Fx {
  constructor(scene) {
    this.scene = scene;
    this.p = new Particles(scene);
    this.gq = new Quads(scene, ground(), 700, 2, plane());
    this.marks = [];
    this.tele = [];
    this.bolts = [];
    this.arcs = [];
    this.lights = [];
    this.spikes = [];
    this.chunks = [];
    this.timers = [];
    this.arcQ = new Quads(
      scene,
      new T.ShaderMaterial({
        uniforms: { uTime: U.uTime },
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneFactor,
        blendSrcAlpha: T.ZeroFactor,
        blendDstAlpha: T.OneFactor,
        vertexShader: `attribute vec4 iA,iB,iC;varying vec2 vUv;varying vec4 vB,vC;void main(){vUv=position.xy;vB=iB;vC=iC;float c=cos(iA.w),s=sin(iA.w);vec2 q=vec2(position.x,-position.y)*iB.x;float h=iA.y+iB.w*q.x;vec2 w=vec2(q.x*c+q.y*s,-q.x*s+q.y*c);gl_Position=projectionMatrix*viewMatrix*vec4(iA.x+w.x,h,iA.z+w.y,1.);}`,
        fragmentShader: `varying vec2 vUv;varying vec4 vB,vC;${NOISE}void main(){float r=length(vUv);if(r>1.)discard;float an=atan(vUv.x,-vUv.y)/vB.y;if(abs(an)>1.)discard;float dir=sign(vC.a);float u=(an*dir+1.)*.5,k=vB.z;float head=k*1.5;float tr=smoothstep(head-.75,head,u)*step(u,head);float n=fbm(vec2(an*5.,r*9.));float inner=.45+.3*(1.-u*.6);float w=smoothstep(inner,.97,r)*smoothstep(1.,.965,r);float a=w*tr*(1.-smoothstep(.55,1.,k))*(.5+n);gl_FragColor=vec4(min(vC.rgb,vec3(1.))*a*1.05+vec3(1.)*pow(w,7.)*tr*(1.-k)*.45,a);}`,
      }),
      60,
      9,
      plane(),
    );
    // Lightning and beams.
    const MAXV = 6000;
    this.bg = new T.BufferGeometry();
    this.bp = new Float32Array(MAXV * 3);
    this.bc = new Float32Array(MAXV * 4);
    this.bg.setAttribute('position', new T.BufferAttribute(this.bp, 3).setUsage(T.DynamicDrawUsage));
    this.bg.setAttribute('color', new T.BufferAttribute(this.bc, 4).setUsage(T.DynamicDrawUsage));
    this.bm = new T.Mesh(
      this.bg,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneFactor,
        blendSrcAlpha: T.ZeroFactor,
        blendDstAlpha: T.OneFactor,
        vertexShader: 'attribute vec4 color;varying vec4 vC;void main(){vC=color;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
        fragmentShader:
          'varying vec4 vC;void main(){float d=1.-abs(vC.a);gl_FragColor=vec4(min(vC.rgb,vec3(1.2))*(pow(d,1.5)*.45+pow(d,8.)*.6),1.);}',
      }),
    );
    this.bm.frustumCulled = false;
    this.bm.renderOrder = 11;
    scene.add(this.bm);
    this.sm = {};
    const mat = matter({ rough: 0.5 });
    for (const k in SPIKES) {
      const m = new T.InstancedMesh(SPIKES[k], mat, 160);
      m.count = 0;
      m.castShadow = true;
      m.frustumCulled = false;
      scene.add(m);
      this.sm[k] = m;
    }
    this.cm = new T.InstancedMesh(
      geo((g) => g.rock(0.2, { c: '#ffffff' })),
      matter(),
      260,
    );
    this.cm.count = 0;
    this.cm.castShadow = true;
    this.cm.frustumCulled = false;
    this.cm.setColorAt(0, new T.Color());
    scene.add(this.cm);
  }
  clear() {
    for (const k of ['marks', 'tele', 'bolts', 'arcs', 'lights', 'spikes', 'chunks']) this[k].length = 0;
  }

  // Ground shapes ----------------------------------------------------------
  /** A lasting mark. o: x z r kind life c(colour) k(strength) a(alpha) rot */
  mark(o) {
    const m = { t: 0, rot: R() * TAU, seed: R() * 50, a: 1, k: 1, fin: 0.15, fout: 0.6, ...o };
    this.marks.push(m);
    if (this.marks.length > 260) this.marks.shift();
    return m;
  }
  /** A warning of an attack, filling up over `time`. */
  warn(o) {
    const m = { t: 0, rot: 0, h: 0, ...o, c: o.c || '#ff4020' };
    this.tele.push(m);
    return m;
  }
  ring(x, z, r, c, life = 0.5, k = 2) {
    this.mark({ x, z, r, kind: SHOCK, life, c, k, fin: 0, fout: 0.01, grow: true });
  }

  // Lights, bolts, arcs ----------------------------------------------------
  light(x, y, z, c, k, life = 0.35, reach = 11) {
    this.lights.push({ x, y, z, c, k, life, t: 0, reach });
  }
  bolt(a, b, o = {}) {
    this.bolts.push({
      a: [a[0], a[1], a[2]],
      b: [b[0], b[1], b[2]],
      c: col(o.c || HUE.light[1], o.k ?? 3),
      w: o.w ?? 0.14,
      j: o.j ?? 0.55,
      life: o.life ?? 0.2,
      t: 0,
      forks: o.forks ?? 1,
      live: o.live,
    });
  }
  arc(x, z, rot, r, half, c, o = {}) {
    this.arcs.push({ x, z, y: o.y ?? 1, rot, r, half, c: col(c, o.k ?? 1.6), life: o.life ?? 0.28, t: 0, dir: o.dir ?? 1, tilt: o.tilt ?? 0 });
  }
  spike(kind, x, z, o = {}) {
    this.spikes.push({
      kind,
      x,
      z,
      s: o.s ?? 1,
      life: o.life ?? 1.2,
      t: -(o.delay || 0),
      rot: R() * TAU,
      tx: (o.tilt ?? 0.25) * (R() - 0.5),
      tz: (o.tilt ?? 0.25) * (R() - 0.5),
    });
  }
  chunk(x, y, z, c, n = 5, power = 5, size = 1) {
    for (let i = 0; i < n; i++) {
      if (this.chunks.length > 250) this.chunks.shift();
      const a = R() * TAU,
        v = R.range(0.3, 1) * power;
      this.chunks.push({
        x,
        y,
        z,
        vx: Math.cos(a) * v,
        vz: Math.sin(a) * v,
        vy: R.range(0.6, 1.5) * power,
        r: R() * 6,
        vr: R.range(-14, 14),
        s: R.range(0.5, 1.4) * size,
        c: new T.Color(c).multiplyScalar(R.range(0.7, 1.2)),
        t: 0,
        life: R.range(1.4, 2.6),
      });
    }
  }

  // Particle recipes ---------------------------------------------------------
  burst(x, y, z, hue, n = 14, power = 7, size = 1) {
    const [a, b] = HUE[hue] || HUE.phys,
      c0 = col(a, 3.2),
      c1 = col(b, 1.6);
    for (let i = 0; i < n; i++) {
      const h = R() * TAU,
        u = R.range(-0.2, 1),
        v = power * R.range(0.35, 1.2);
      this.p.emit({
        p: [x, y, z],
        v: [Math.cos(h) * v, u * v, Math.sin(h) * v],
        life: R.range(0.25, 0.65),
        s0: 0.07 * size,
        s1: 0.01,
        c0,
        c1,
        k: SPARK,
        g: 14,
        d: 2.2,
        stretch: 0.55,
      });
    }
    this.p.emit({ p: [x, y, z], life: 0.18, s0: 0.9 * size, s1: 1.5 * size, c0: col(a, 1.5), c1: col(b, 0.4), k: GLOW });
  }
  spray(x, y, z, dir, hue, n = 10, power = 8, spread = 0.6) {
    // sparks in one direction
    const [a, b] = HUE[hue] || HUE.phys,
      c0 = col(a, hue === 'blood' ? 0.6 : 3),
      c1 = col(b, hue === 'blood' ? 0.4 : 1.4),
      wet = hue === 'blood';
    for (let i = 0; i < n; i++) {
      const h = dir + (R() - 0.5) * 2 * spread,
        v = power * R.range(0.3, 1.2);
      this.p.emit({
        p: [x, y, z],
        v: [Math.sin(h) * v, R.range(0.5, 5), Math.cos(h) * v],
        life: R.range(0.3, 0.7),
        s0: wet ? 0.1 : 0.06,
        s1: wet ? 0.05 : 0.01,
        c0,
        c1,
        k: wet ? GLOW : SPARK,
        g: 18,
        d: 1.6,
        stretch: wet ? 0.12 : 0.5,
        add: wet ? 0 : 1,
      });
    }
  }
  smoke(x, y, z, c, n = 6, r = 1, life = 1.4, rise = 1.2, alpha = 1) {
    const c0 = col(c, alpha);
    for (let i = 0; i < n; i++) {
      const h = R() * TAU,
        q = R() * r;
      this.p.emit({
        p: [x + Math.cos(h) * q, y + R() * 0.3, z + Math.sin(h) * q],
        v: [Math.cos(h) * r * 1.4, rise * R.range(0.4, 1.3), Math.sin(h) * r * 1.4],
        life: life * R.range(0.6, 1.2),
        s0: 0.45 * (0.6 + r * 0.4),
        s1: 1.5 * (0.6 + r * 0.4),
        c0,
        k: SMOKE,
        d: 2,
        add: 0,
        spin: R.range(-1, 1),
      });
    }
  }
  flames(x, y, z, r, n, hue = 'fire', size = 1, rise = 2.6) {
    const [a, b] = HUE[hue];
    for (let i = 0; i < n; i++) {
      const h = R() * TAU,
        q = Math.sqrt(R()) * r;
      this.p.emit({
        p: [x + Math.cos(h) * q, y, z + Math.sin(h) * q],
        v: [R.range(-0.3, 0.3), rise * R.range(0.5, 1.2), R.range(-0.3, 0.3)],
        life: R.range(0.35, 0.8),
        s0: 0.5 * size,
        s1: 0.16 * size,
        c0: col(a, 1.7),
        c1: col(b, 0.9),
        k: FLAME,
        w: 0.25,
        spin: R.range(-2, 2),
      });
    }
  }
  embers(x, y, z, r, n, hue = 'fire', rise = 2) {
    const [a, b] = HUE[hue];
    for (let i = 0; i < n; i++) {
      const h = R() * TAU,
        q = Math.sqrt(R()) * r;
      this.p.emit({
        p: [x + Math.cos(h) * q, y + R() * 0.5, z + Math.sin(h) * q],
        v: [R.range(-0.6, 0.6), rise * R.range(0.3, 1.4), R.range(-0.6, 0.6)],
        life: R.range(0.7, 1.9),
        s0: 0.055,
        s1: 0.015,
        c0: col(a, 4),
        c1: col(b, 2),
        k: GLOW,
        w: 0.8,
      });
    }
  }
  motes(x, y, z, r, n, hue) {
    const [a, b] = HUE[hue];
    for (let i = 0; i < n; i++) {
      const h = R() * TAU,
        q = r * R.range(0.85, 1.05);
      this.p.emit({
        p: [x + Math.cos(h) * q, y + R.range(-0.5, 0.8), z + Math.sin(h) * q],
        v: [-Math.cos(h) * q * 2.2, R.range(0, 0.6), -Math.sin(h) * q * 2.2],
        life: 0.42,
        s0: 0.03,
        s1: 0.13,
        c0: col(b, 2),
        c1: col(a, 4),
        k: GLOW,
      });
    }
  } // drawn inwards
  star(x, y, z, hue, s = 1, life = 0.25) {
    const [a, b] = HUE[hue];
    this.p.emit({ p: [x, y, z], life, s0: 1.6 * s, s1: 0.4 * s, c0: col(a, 3), c1: col(b, 2), k: STAR, spin: 3 });
  }
  shards(x, y, z, n = 14, power = 7, hue = 'cold', size = 1) {
    const [a, b] = HUE[hue];
    for (let i = 0; i < n; i++) {
      const h = R() * TAU,
        v = power * R.range(0.3, 1.1);
      this.p.emit({
        p: [x, y, z],
        v: [Math.cos(h) * v, R.range(1, 7), Math.sin(h) * v],
        life: R.range(0.5, 1),
        s0: R.range(0.08, 0.2) * size,
        s1: 0.05,
        c0: col(a, 1.4),
        c1: col(b, 0.9),
        k: SHARD,
        g: 16,
        d: 1,
        add: 0.5,
        spin: R.range(-12, 12),
      });
    }
  }

  // Composite moments ----------------------------------------------------------
  explode(x, z, r, hue, o = {}) {
    const [a, b] = HUE[hue],
      y = o.y ?? 0.7,
      n = Math.min(3.2, r / 2);
    this.ring(x, z, r * 1.35, b, 0.45, 3);
    this.light(x, 1.8, z, b, 60 + r * 28, 0.5, r * 3.2 + 5);
    this.p.emit({ p: [x, y, z], life: 0.22, s0: r * 0.7, s1: r * 1.25, c0: col(a, 0.8), c1: col(b, 0.3), k: GLOW });
    this.burst(x, y, z, hue, 16 + 12 * n, 6 + r * 2.4, 1.1);
    if (hue === 'fire') {
      this.flames(x, 0.4, z, r * 0.75, 10 * n + 6, 'fire', 1.6 + r * 0.25, 3);
      this.embers(x, 0.4, z, r, 12 * n, 'fire', 4);
      this.mark({ x, z, r: r * 0.95, kind: SCORCH, life: 7, c: '#ff5010', glow: 1.6 });
      this.smoke(x, 0.8, z, '#1c1613', 5 * n + 2, r * 0.6, 1.8, 2);
    } else if (hue === 'cold') {
      this.shards(x, 0.6, z, 14 * n, 5 + r * 1.6);
      this.mark({ x, z, r, kind: FROST, life: 4, c: '#70b8f0' });
      this.smoke(x, 0.3, z, '#a8c8e0', 6 * n, r * 0.7, 1.3, 0.6, 0.35);
    } else if (hue === 'shadow' || hue === 'seidr' || hue === 'red') {
      this.flames(x, 0.3, z, r * 0.7, 9 * n, hue, 1.7, 2.4);
      this.embers(x, 0.4, z, r, 10 * n, hue, 3);
      this.mark({ x, z, r, kind: CRACK, life: 3, c: b });
    } else if (hue === 'poison') {
      this.smoke(x, 0.5, z, '#4c7018', 9 * n, r * 0.7, 1.8, 1, 0.6);
      this.embers(x, 0.4, z, r, 10 * n, 'poison', 2.4);
      this.mark({ x, z, r, kind: BLOOD, life: 8, c: '#6a9020' });
    } else if (hue === 'light') {
      for (let i = 0; i < 5 + n * 2; i++) {
        const h = R() * TAU;
        this.bolt([x, y, z], [x + Math.cos(h) * r, 0.1, z + Math.sin(h) * r], { c: b, life: R.range(0.12, 0.3) });
      }
      this.mark({ x, z, r: r * 0.8, kind: SCORCH, life: 4, c: '#5080ff', glow: 1 });
    } else {
      this.smoke(x, 0.2, z, '#4a4038', 7 * n, r * 0.7, 1.2, 0.9, 0.7);
      this.chunk(x, 0.3, z, o.dust || '#5a5048', Math.round(5 * n), 3 + r);
      this.mark({ x, z, r: r * 0.9, kind: SCORCH, life: 8, c: '#000000', glow: 0 });
    }
    G.gfx.shake(o.shake ?? clamp(r * 0.075, 0.08, 0.7));
    if (r >= 3.4) G.gfx.ripple(x, 0.5, z, 0.012 + r * 0.004);
    G.audio?.boom(hue, clamp(r / 6, 0.2, 1), x, z);
  }

  update(dt) {
    const life = (l) => {
      for (let i = l.length - 1; i >= 0; i--) {
        l[i].t += dt;
        if (l[i].t >= l[i].life) l.splice(i, 1);
      }
    };
    life(this.marks);
    life(this.bolts);
    life(this.arcs);
    life(this.lights);
    life(this.spikes);
    life(this.chunks);
    for (let i = this.tele.length - 1; i >= 0; i--) {
      const w = this.tele[i];
      w.t += dt;
      w.sync?.();
      if (w.t >= w.time + 0.08 || w.off) this.tele.splice(i, 1);
    }
    const q = this.gq;
    for (const m of this.marks) {
      const u = m.t / m.life,
        a = m.a * clamp(m.t / (m.fin || 1e-3)) * clamp((m.life - m.t) / m.fout),
        c = col(m.c, m.k);
      q.put(
        m.x,
        m.z,
        m.r,
        m.rot,
        m.seed,
        m.kind === SCORCH ? (m.glow ?? 1) * Math.max(0, 1 - u * 2.5) : m.grow ? smooth(Math.sqrt(u)) : 1,
        0,
        m.kind,
        c[0],
        c[1],
        c[2],
        a,
      );
    }
    for (const w of this.tele) {
      if (w.hide) continue;
      const u = clamp(w.t / w.time),
        c = col(w.c, 1);
      q.put(
        w.x,
        w.z,
        w.r,
        w.rot,
        w.kind === LINE ? w.len : w.h,
        w.kind === SAFE || w.kind === RUNE ? 1 : u,
        0,
        w.kind,
        c[0],
        c[1],
        c[2],
        clamp(w.t / 0.12),
      );
    }
    q.done();
    for (const a of this.arcs) this.arcQ.put(a.x, a.y, a.z, a.rot, a.r, a.half, a.t / a.life, a.tilt, a.c[0], a.c[1], a.c[2], a.dir);
    this.arcQ.done();
    this.ribbons();
    for (const l of this.lights) G.gfx.light(l.x, l.y, l.z, l.c, l.k * (1 - l.t / l.life) ** 1.5, l.reach);
    const M = new T.Matrix4(),
      Q = new T.Quaternion(),
      E = new T.Euler(),
      P = new T.Vector3(),
      V = new T.Vector3();
    for (const k in this.sm) this.sm[k].count = 0;
    for (const s of this.spikes) {
      const m = this.sm[s.kind];
      if (s.t < 0 || m.count >= 160) continue;
      if (!s.up) {
        s.up = true;
        this.smoke(s.x, 0.1, s.z, '#3a332c', 1, 0.4 * s.s, 0.7, 0.8, 0.5);
      }
      const g = Math.min(1, s.t / 0.09),
        out = smooth((s.life - s.t) / 0.35);
      M.compose(
        P.set(s.x, -0.5 * (1 - out) * s.s, s.z),
        Q.setFromEuler(E.set(s.tx, s.rot, s.tz)),
        V.set(s.s, s.s * (g + 0.18 * Math.sin(g * Math.PI)) * out, s.s),
      );
      m.setMatrixAt(m.count++, M);
    }
    for (const k in this.sm) {
      const m = this.sm[k];
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
    }
    let n = 0;
    for (const c of this.chunks) {
      c.vy -= 24 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      c.r += c.vr * dt;
      if (c.y < 0.1) {
        c.y = 0.1;
        if (c.vy < 0) {
          c.vy *= -0.35;
          c.vx *= 0.55;
          c.vz *= 0.55;
          c.vr *= 0.5;
        }
      }
      const s = c.s * clamp((c.life - c.t) / 0.3);
      M.compose(P.set(c.x, c.y, c.z), Q.setFromEuler(E.set(c.r, c.r * 0.7, 0)), V.setScalar(s));
      this.cm.setMatrixAt(n, M);
      this.cm.setColorAt(n++, c.c);
    }
    this.cm.count = n;
    this.cm.visible = n > 0;
    this.cm.instanceMatrix.needsUpdate = true;
    this.cm.instanceColor.needsUpdate = true;
    this.p.flush();
  }
  ribbons() {
    let n = 0;
    const P = this.bp,
      C = this.bc,
      cam = G.gfx.camera.position,
      max = P.length / 3 - 6;
    const seg = (a, b, w, c) => {
      if (n > max) return;
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        dz = b[2] - a[2],
        ex = cam.x - a[0],
        ey = cam.y - a[1],
        ez = cam.z - a[2];
      let nx = dy * ez - dz * ey,
        ny = dz * ex - dx * ez,
        nz = dx * ey - dy * ex;
      const l = w / (Math.hypot(nx, ny, nz) || 1);
      nx *= l;
      ny *= l;
      nz *= l;
      for (const [p, s] of [
        [a, 1],
        [a, -1],
        [b, 1],
        [b, 1],
        [a, -1],
        [b, -1],
      ]) {
        P[n * 3] = p[0] + nx * s;
        P[n * 3 + 1] = p[1] + ny * s;
        P[n * 3 + 2] = p[2] + nz * s;
        C[n * 4] = c[0];
        C[n * 4 + 1] = c[1];
        C[n * 4 + 2] = c[2];
        C[n * 4 + 3] = s;
        n++;
      }
    };
    const line = (a, b, w, j, c, forks) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
        k = j ? clamp(Math.round(L * 1.6), 3, 22) : 1;
      let p = a;
      for (let i = 1; i <= k; i++) {
        const u = i / k,
          amp = i === k ? 0 : j,
          q = [
            a[0] + (b[0] - a[0]) * u + (R() - 0.5) * amp,
            a[1] + (b[1] - a[1]) * u + (R() - 0.5) * amp,
            a[2] + (b[2] - a[2]) * u + (R() - 0.5) * amp,
          ];
        seg(p, q, w, c);
        if (forks && i < k && R() < 0.22)
          line(q, [q[0] + (R() - 0.5) * 2.4, Math.max(0.05, q[1] + (R() - 0.7) * 1.6), q[2] + (R() - 0.5) * 2.4], w * 0.55, j * 0.6, c, 0);
        p = q;
      }
    };
    for (const b of this.bolts) {
      if (b.live) {
        const l = b.live();
        if (!l) {
          b.life = 0;
          continue;
        }
        [b.a, b.b] = l;
      }
      const f = b.live ? 1 : 1 - (b.t / b.life) ** 2;
      line(
        b.a,
        b.b,
        b.w * (0.6 + 0.4 * f),
        b.j,
        b.c.map((v) => v * f),
        b.forks,
      );
    }
    this.bg.setDrawRange(0, n);
    this.bm.visible = n > 0;
    for (const a of [this.bg.attributes.position, this.bg.attributes.color]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
