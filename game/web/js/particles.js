import * as T from '../lib/three.js';
import { G, R, TAU } from './util.js';
import { U, NOISE } from './gfx.js';

const S = 24,
  MAX = 20000;
/** Sprite kinds, drawn by the shader. */
export const GLOW = 0,
  SPARK = 1,
  SMOKE = 2,
  RING = 3,
  SHARD = 4,
  FLAME = 5,
  STAR = 6,
  LEAF = 7;

/** All particles in one draw call. The graphics card works out where each one
 * is from its start values, so thousands cost next to nothing. */
export class Particles {
  constructor(scene) {
    const g = new T.InstancedBufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new Float32Array(MAX * S).fill(0);
    for (let i = 0; i < MAX; i++) this.a[i * S + 3] = -1e3;
    this.buf = new T.InstancedInterleavedBuffer(this.a, S);
    this.buf.setUsage(T.DynamicDrawUsage);
    ['A', 'B', 'C', 'D', 'E', 'F'].forEach((n, i) => g.setAttribute('i' + n, new T.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    g.instanceCount = MAX;
    this.mat = new T.ShaderMaterial({
      uniforms: { uTime: U.uTime, uGlow: U.uGlow, fogColor: { value: new T.Color() }, fogDensity: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      blendSrcAlpha: T.ZeroFactor,
      blendDstAlpha: T.OneFactor,
      side: T.DoubleSide,
      vertexShader: `
attribute vec4 iA,iB,iC,iD,iE,iF;uniform float uTime;varying vec2 vUv;varying vec4 vCol;varying vec3 vK;varying float vFog;
void main(){
  float t=uTime-iA.w,k=t/iB.w;
  if(t<0.||k>=1.){gl_Position=vec4(2.,2.,2.,0.);return;}
  float dr=iE.z;vec3 v=iB.xyz;float ex=exp(-dr*t);
  vec3 p=iA.xyz+(dr>.001?v*(1.-ex)/dr:v*t);p.y-=.5*iE.y*t*t;
  vec3 vel=v*ex;vel.y-=iE.y*t;
  float w=iF.w;if(w>0.){p.x+=sin(t*3.1+iF.x*9.)*w*k;p.z+=cos(t*2.7+iF.x*7.)*w*k;p.y+=sin(t*2.3+iF.x*5.)*w*.4*k;}
  if(iE.y>0.&&p.y<.06){p.y=.06;vel*=0.;}
  float s=mix(iC.w,iD.w,k);
  vec4 mv=viewMatrix*vec4(p,1.);
  vec2 q=position.xy;vUv=q;
  if(iF.z>0.){vec2 d=(viewMatrix*vec4(vel,0.)).xy;float l=length(d);d=l>.001?d/l:vec2(0.,1.);vec2 n=vec2(-d.y,d.x);mv.xy+=(n*q.x+d*q.y*(1.+l*iF.z))*s;}
  else{float a=iF.x+iF.y*t,c=cos(a),sn=sin(a);mv.xy+=mat2(c,sn,-sn,c)*q*s;}
  gl_Position=projectionMatrix*mv;
  float fade=smoothstep(0.,.08,k)*(1.-smoothstep(.55,1.,k));
  vCol=vec4(mix(iC.rgb,iD.rgb,k),fade);vK=vec3(iE.x,k,iE.w);vFog=-mv.z;
}`,
      fragmentShader: `
varying vec2 vUv;varying vec4 vCol;varying vec3 vK;varying float vFog;uniform vec3 fogColor;uniform float fogDensity,uGlow;${NOISE}
void main(){
  float r=length(vUv),a=0.;int t=int(vK.x+.5);float hot=0.;
  if(t==0){a=exp(-r*r*4.5)*smoothstep(1.,.6,r);}
  else if(t==1){a=smoothstep(1.,0.,abs(vUv.x))*smoothstep(1.,.2,abs(vUv.y));a*=a;hot=a;}
  else if(t==2){float n=fbm(vUv*1.6+vK.y*.8+vCol.r*3.);a=smoothstep(1.,.15,r+n*.55-.1)*.6;}
  else if(t==3){a=smoothstep(.16,0.,abs(r-.82));}
  else if(t==4){a=step(abs(vUv.x)*1.8+abs(vUv.y),1.)*(.55+.45*step(0.,vUv.x));}
  else if(t==5){float n=fbm(vUv*2.+vec2(0.,-vK.y*3.));float b=(1.-r)*1.1-n*(.4+vK.y);a=smoothstep(.06,.2,b);hot=smoothstep(.15,.45,b)*(1.-vK.y);}
  else if(t==6){a=exp(-abs(vUv.x*vUv.y)*60.)*smoothstep(1.,0.,r)+exp(-r*r*22.);hot=a*.5;}
  else{a=step(length(vUv*vec2(2.1,1.)),.9);}
  a*=vCol.a;if(a<.004)discard;
  float f=exp(-fogDensity*fogDensity*vFog*vFog);
  vec3 c=vCol.rgb*(1.+hot*.6);
  if(t==5)c*=mix(vec3(.55,.22,.2),vec3(1.),smoothstep(.0,.8,hot+vCol.a*.1));
  // Light adds up fast where many pieces overlap, so each one gives only a little.
  if(vK.z>.5){float m=max(c.r,max(c.g,c.b));c*=min(1.,1.15/max(m,.001));a*=(t==0?.34:t==5?.42:.5)*uGlow;}
  if(vK.z<.5)c=mix(fogColor,c,f);else c*=f;
  gl_FragColor=vec4(c*a,a*(1.-vK.z*(t==5?.45:.8)));
}`,
    });
    this.mesh = new T.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    scene.add(this.mesh);
    this.i = 0;
    this.n = 0;
    this.first = 0;
  }
  /** o: pos p, vel v, life, sizes s0 s1, colours c0 c1, sprite k, gravity g, drag d, light add (0..1), stretch, spin, wander w, delay */
  emit(o) {
    const a = this.a,
      i = this.i * S,
      c1 = o.c1 || o.c0,
      v = o.v || [0, 0, 0];
    a[i] = o.p[0];
    a[i + 1] = o.p[1];
    a[i + 2] = o.p[2];
    a[i + 3] = U.uTime.value + (o.delay || 0);
    a[i + 4] = v[0];
    a[i + 5] = v[1];
    a[i + 6] = v[2];
    a[i + 7] = o.life;
    a[i + 8] = o.c0[0];
    a[i + 9] = o.c0[1];
    a[i + 10] = o.c0[2];
    a[i + 11] = o.s0;
    a[i + 12] = c1[0];
    a[i + 13] = c1[1];
    a[i + 14] = c1[2];
    a[i + 15] = o.s1 ?? o.s0;
    a[i + 16] = o.k || 0;
    a[i + 17] = o.g || 0;
    a[i + 18] = o.d || 0;
    a[i + 19] = o.add ?? 1;
    a[i + 20] = R() * TAU;
    a[i + 21] = o.spin || 0;
    a[i + 22] = o.stretch || 0;
    a[i + 23] = o.w || 0;
    this.i = (this.i + 1) % MAX;
    this.n++;
  }
  flush() {
    const f = G.gfx.scene.fog;
    this.mat.uniforms.fogColor.value.copy(f.color);
    this.mat.uniforms.fogDensity.value = f.density;
    if (!this.n) return;
    this.buf.clearUpdateRanges();
    if (this.n >= MAX) this.buf.addUpdateRange(0, MAX * S);
    else {
      const end = this.first + this.n;
      this.buf.addUpdateRange(this.first * S, Math.min(this.n, MAX - this.first) * S);
      if (end > MAX) this.buf.addUpdateRange(0, (end - MAX) * S);
    }
    this.buf.needsUpdate = true;
    this.first = this.i;
    this.n = 0;
  }
}
