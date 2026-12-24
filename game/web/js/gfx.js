import * as T from '../lib/three.js';
import { G, clamp, damp } from './util.js';

export const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 h22(vec2 p){float n=h21(p);return vec2(n,h21(p+n));}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
`;

/** Shared by every shader that needs them. */
export const U = {
  uTime: { value: 0 },
  /** For up to four heroes, as many as uWho says. How far from the eye they stand. */
  uWho: { value: 1 },
  uDeep: { value: [0, 0, 0, 0] },
  /** Where they stand, for the grass that makes way. */
  uHero: { value: Array.from({ length: 4 }, () => new T.Vector2(1e4, 1e4)) },
  uCut: { value: 1 },
  /** The clear circle around each: middle and radius in pixels of the land. */
  uHole: { value: Array.from({ length: 4 }, () => new T.Vector3()) },
  uRim: { value: new T.Color(0.25, 0.32, 0.45) },
  uDark: { value: 0 },
  uGlow: { value: 1 },
};

/** The world and the figures are drawn apart, each with its own size of pixel.
 * Both start at the upper left corner and may reach a little past the lower right one. */
const LAYERS = `
uniform sampler2D tWorld,tFig;uniform vec2 uScreen,uWorldN,uFigN,uWorldR,uFigR;
vec2 wuv(vec2 p){vec2 t=clamp(floor(p*uWorldR/uWorldN),vec2(0.),uWorldR-1.);return (vec2(t.x,uWorldR.y-1.-t.y)+.5)/uWorldR;}
vec2 fuv(vec2 p){vec2 t=clamp(floor(p*uFigR/uFigN),vec2(0.),uFigR-1.);return (vec2(t.x,uFigR.y-1.-t.y)+.5)/uFigR;}`;
const FULL = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

const FINAL = `
varying vec2 vUv;${LAYERS}
uniform sampler2D tWorldD,tFigD,tBloom;uniform vec2 uClip;uniform float uTime,uHurt,uLow,uFade,uSlow,uExposure,uBloom;uniform vec3 uTint,uLift;uniform vec4 uFlash;uniform vec4 uRipple[4];
float lin(float d){float z=d*2.-1.;return 2.*uClip.x*uClip.y/(uClip.y+uClip.x-z*(uClip.y-uClip.x));}
float bayer(vec2 p){p=mod(p,4.);vec2 a=floor(p*.5),b=mod(p,2.);return (4.*mod(2.*b.x+3.*b.y,4.)+mod(2.*a.x+3.*a.y,4.)+.5)/16.;}
float edge(sampler2D t,vec2 u,vec2 r){vec2 e=1./r;float d=lin(texture2D(t,u).x);
  float n=max(max(lin(texture2D(t,u+vec2(e.x,0.)).x),lin(texture2D(t,u-vec2(e.x,0.)).x)),max(lin(texture2D(t,u+vec2(0.,e.y)).x),lin(texture2D(t,u-vec2(0.,e.y)).x)));
  return smoothstep(.55,1.1,n-d)*smoothstep(70.,38.,d);}
vec3 aces(vec3 v){const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777);const mat3 b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
v=a*v;v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081);return clamp(b*v,0.,1.);}
vec4 fig(vec2 p){return texture2D(tFig,fuv(p));}
vec3 seen(vec2 p){vec4 f=fig(p);return f.rgb+texture2D(tWorld,wuv(p)).rgb*(1.-min(f.a,1.));}
void main(){
  // Counted from the upper left, in the screen's own pixels.
  vec2 p=vec2(gl_FragCoord.x,uScreen.y-gl_FragCoord.y),asp=vec2(uScreen.x/uScreen.y,1.);
  vec2 cell=(floor(p*uFigR/uFigN)+.5)*uFigN/uFigR,q=vec2(cell.x/uScreen.x,1.-cell.y/uScreen.y),off=vec2(0.);
  for(int i=0;i<4;i++){vec4 r=uRipple[i];if(r.w<=0.)continue;vec2 d=(q-r.xy)*asp;float w=smoothstep(.09,0.,abs(length(d)-r.z));off-=normalize(d+1e-5)/asp*w*r.w;}
  p+=vec2(off.x,-off.y)*uScreen;
  vec2 c=q-.5;float e=dot(c,c);
  vec2 ab=vec2(c.x,-c.y)*(uHurt*.012+uSlow*.006)*e*4.*uScreen;
  vec4 f=fig(p);float own=min(f.a,1.);
  vec3 col=dot(ab,ab)>.01?vec3(seen(p+ab).r,seen(p).g,seen(p-ab).b):f.rgb+texture2D(tWorld,wuv(p)).rgb*(1.-own);
  col+=texture2D(tBloom,q+off).rgb*uBloom;
  col=max(col,0.)*uExposure*uTint+uLift;
  float lum=dot(col,vec3(.21,.71,.08));
  // A dark line around everything that stands out from what is behind it.
  float line=own>.5?edge(tFigD,fuv(p),uFigR):edge(tWorldD,wuv(p),uWorldR)*(1.-own);
  col*=1.-.62*line*smoothstep(1.4,.5,lum);
  col=mix(col,vec3(lum)*vec3(.8,.95,1.25),uSlow*.6);
  col=mix(col,vec3(lum)*vec3(1.1,.75,.7),uLow*.45);
  col=aces(col);
  float v=smoothstep(.95,.18,e*1.9);col*=mix(.35,1.,v);
  col=mix(col,vec3(.55,.02,.02),clamp((uHurt*.7+uLow*(.25+.1*sin(uTime*5.)))*smoothstep(.12,.6,e),0.,.8));
  col=mix(col,uFlash.rgb,uFlash.a);
  col=pow(col*uFade,vec3(1./2.2));
  vec2 g=own>.35?floor(p*uFigR/uFigN):floor(p*uWorldR/uWorldN);
  col=floor(col*34.+bayer(g)*.6+.2)/34.;
  gl_FragColor=vec4(col,1.);
}`;

/** The one material for characters and scenery: flat shaded, with vertex
 * colours, a glow channel, a rim light and (for figures) per-copy effects. */
export function matter({ figure = false, cut = false, rough = 0.82, metal = 0.05, sway = false } = {}) {
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, flatShading: true });
  m.customProgramCacheKey = () => `matter${figure}${cut}${sway}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nattribute float glow;varying float vGlow;varying vec3 vP;${figure ? 'attribute vec4 iFx;varying vec4 vFx;' : ''}${sway ? 'uniform float uTime;uniform vec2 uHero[4];uniform int uWho;' : ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvGlow=glow;vP=position*3.;${figure ? 'vFx=iFx;' : ''}${
          // Plants lean in the wind, and aside where someone walks.
          sway
            ? `
#ifdef USE_INSTANCING
{vec2 at=instanceMatrix[3].xz;float h=max(position.y,0.),w=uTime*1.1+at.x*.35+at.y*.22;
vec2 b=vec2(sin(w)+.5*sin(w*2.3+at.y),.6*cos(w*.8+at.x))*.07;
for(int i=0;i<uWho;i++){vec2 d=at-uHero[i];float l=length(d);b+=d/max(l,.05)*smoothstep(1.35,.25,l)*.75;}
transformed+=transpose(mat3(instanceMatrix))*vec3(b.x,0.,b.y)*h*min(h,1.)/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz);transformed.y-=h*dot(b,b)*.45;}
#endif`
            : ''
        }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying float vGlow;varying vec3 vP;uniform vec3 uRim;uniform float uDeep[4];uniform int uWho;uniform float uTime,uCut,uGlow;uniform vec3 uHole[4];${figure ? 'varying vec4 vFx;' : ''}${NOISE}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `
${cut ? 'float ring=0.;if(uCut>.5)for(int i=0;i<uWho;i++)if(-vViewPosition.z-uDeep[i]>1.2){float o=length(floor(gl_FragCoord.xy)-uHole[i].xy);if(o<uHole[i].z)discard;ring=max(ring,step(o,uHole[i].z+1.));}' : ''}
${figure ? 'float dn=vn(vP.xy*2.+vP.z*1.7)*.7+vn(vP.zy*5.)*.3;float de=vFx.z*1.15-dn;if(vFx.z>0.&&de>0.)discard;' : ''}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `
${cut ? 'if(ring>.5){diffuseColor.rgb=vec3(.02,.017,.014);}' : ''}
totalEmissiveRadiance+=diffuseColor.rgb*min(vGlow,1.6)*.7*(.35+.65*uGlow);
float rim=pow(1.-clamp(dot(normalize(normal),normalize(vViewPosition)),0.,1.),3.);
totalEmissiveRadiance+=uRim*rim*${figure ? '1.' : '.25'}*(.15+diffuseColor.rgb);
${
  figure
    ? `totalEmissiveRadiance+=diffuseColor.rgb*.1;
if(vFx.y>0.){diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.35,.62,.85),vFx.y*.8);totalEmissiveRadiance+=vec3(.1,.35,.6)*vFx.y*(rim*2.+.12);}
totalEmissiveRadiance+=vec3(1.,.82,.6)*vFx.x*1.1;
if(vFx.z>0.)totalEmissiveRadiance+=vec3(4.,1.3,.25)*smoothstep(-.16,0.,de);
if(vFx.w>0.)totalEmissiveRadiance+=vec3(3.,.5,.1)*rim*vFx.w;`
    : ''
}`,
      );
  };
  return m;
}

/** `low` is for tests on machines without a graphics card. */
const QUALITY = {
  low: { sh: 1024, msaa: 0, lights: 4 },
  high: { sh: 2048, msaa: 4, lights: 8 },
};
/** Rows of pixels the picture is drawn with: large ones for the land, small ones for all that moves. */
const ROWS = { world: 300, figures: 430 };
const FIGURES = 1;

export class Gfx {
  constructor(canvas, quality = 'high') {
    this.canvas = canvas;
    this.glow = 1;
    this.q = QUALITY[quality] || QUALITY.high;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.toneMapping = T.NoToneMapping;
    this.renderer.info.autoReset = false;
    // Everything throws a shadow, whichever of the two pictures is being drawn.
    const sm = this.renderer.shadowMap,
      cast = sm.render.bind(sm);
    sm.render = (l, scene, camera) => {
      const m = camera.layers.mask;
      camera.layers.enableAll();
      cast(l, scene, camera);
      camera.layers.mask = m;
    };
    this.scene = new T.Scene();
    this.scene.fog = new T.FogExp2(0x0a0d12, 0.02);
    this.sky = new T.Color(0x05070a);
    this.camera = new T.PerspectiveCamera(32, 1, 4, 120);
    this.hemi = new T.HemisphereLight(0x8899bb, 0x221a14, 0.6);
    this.sun = new T.DirectionalLight(0xaabbff, 1.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(this.q.sh);
    Object.assign(this.sun.shadow.camera, { left: -27, right: 27, top: 27, bottom: -27, near: 1, far: 90 });
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.lantern = new T.PointLight(0xffb060, 30, 15, 1.7);
    this.scene.add(this.lantern);
    // A fixed set of lights, lent each frame to whatever shines brightest nearby.
    this.pool = Array.from({ length: this.q.lights }, () => {
      const l = new T.PointLight(0xffffff, 0, 12, 1.8);
      this.scene.add(l);
      return l;
    });
    for (const l of [this.hemi, this.sun, this.lantern, ...this.pool]) l.layers.enableAll();
    this.wants = [];
    const target = (depth) =>
      new T.WebGLRenderTarget(4, 4, {
        type: T.HalfFloatType,
        samples: depth ? this.q.msaa : 0,
        minFilter: T.NearestFilter,
        magFilter: T.NearestFilter,
        ...(depth ? { depthTexture: new T.DepthTexture(4, 4, T.UnsignedIntType) } : { depthBuffer: false }),
      });
    this.world = target(true);
    this.figures = target(true);
    this.both = target(false);
    const V2 = () => ({ value: new T.Vector2(1, 1) });
    this.fu = {
      tWorld: { value: this.world.texture },
      tWorldD: { value: this.world.depthTexture },
      tFig: { value: this.figures.texture },
      tFigD: { value: this.figures.depthTexture },
      tBloom: { value: null },
      uBloom: { value: 1 },
      uScreen: V2(),
      uWorldN: V2(),
      uFigN: V2(),
      uWorldR: V2(),
      uFigR: V2(),
      uClip: { value: new T.Vector2(4, 120) },
      uTime: U.uTime,
      uHurt: { value: 0 },
      uLow: { value: 0 },
      uFade: { value: 1 },
      uSlow: { value: 0 },
      uTint: { value: new T.Color(1, 1, 1) },
      uLift: { value: new T.Color(0, 0, 0) },
      uExposure: { value: 1 },
      uFlash: { value: new T.Vector4(1, 1, 1, 0) },
      uRipple: { value: [0, 1, 2, 3].map(() => new T.Vector4(0, 0, 9, 0)) },
    };
    const pass = (fragmentShader, o = {}) => {
      const s = new T.Scene(),
        m = new T.Mesh(
          new T.PlaneGeometry(2, 2),
          new T.ShaderMaterial({ uniforms: this.fu, vertexShader: FULL, fragmentShader, depthTest: false, depthWrite: false, ...o }),
        );
      m.frustumCulled = false;
      s.add(m);
      return s;
    };
    this.flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.finalPass = pass(FINAL);
    // What stands in the world hides the figures behind it. A touch further away, as its pixels are larger.
    this.depthPass = pass(
      `varying vec2 vUv;${LAYERS}uniform sampler2D tWorldD;uniform vec2 uClip;void main(){
      vec2 p=vec2(gl_FragCoord.x,uFigR.y-gl_FragCoord.y)*uFigN/uFigR;float z=texture2D(tWorldD,wuv(p)).x*2.-1.;
      float d=2.*uClip.x*uClip.y/(uClip.y+uClip.x-z*(uClip.y-uClip.x))+.14;
      gl_FragDepth=clamp(((uClip.y+uClip.x)/(uClip.y-uClip.x)-2.*uClip.x*uClip.y/((uClip.y-uClip.x)*d))*.5+.5,0.,1.);gl_FragColor=vec4(0.);}`,
      { depthTest: true, depthWrite: true, depthFunc: T.AlwaysDepth, colorWrite: false },
    );
    this.bothPass = pass(
      `varying vec2 vUv;${LAYERS}void main(){vec2 p=vec2(gl_FragCoord.x,uFigR.y-gl_FragCoord.y)*uFigN/uFigR;vec4 f=texture2D(tFig,fuv(p));gl_FragColor=vec4(f.rgb+texture2D(tWorld,wuv(p)).rgb*(1.-min(f.a,1.)),1.);}`,
    );
    this.bloom = new T.UnrealBloomPass(new T.Vector2(256, 256), 0.2, 0.4, 1);
    this.focus = new T.Vector3();
    this.look = new T.Vector3();
    this.trauma = 0;
    this.zoom = 1;
    this.zoomTo = 1;
    this.ripples = [];
    this.hurt = 0;
    this.low = 0;
    this.fade = 0;
    this.fadeTo = 1;
    this.slow = 0;
    this.flash = 0;
    this.shakeOn = 1;
    this.yaw = Math.PI / 4;
    this.sunDir = new T.Vector3(0.5, 1, 0.25).normalize();
    addEventListener('resize', () => this.resize());
    this.resize();
  }
  /** Draws small and shows it large: one drawn pixel covers a few whole ones of the screen. */
  resize() {
    const dpr = devicePixelRatio || 1,
      w = Math.max(1, Math.round(innerWidth * dpr)),
      h = Math.max(1, Math.round(innerHeight * dpr)),
      f = this.fu;
    this.full = [w, h];
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    f.uScreen.value.set(w, h);
    const fit = (t, rows, N, R) => {
      const n = Math.max(1, Math.round(h / rows)),
        W = Math.ceil(w / n),
        H = Math.ceil(h / n);
      t.setSize(W, H);
      N.value.set(W * n, H * n);
      R.value.set(W, H);
      return n;
    };
    const small = fit(this.figures, ROWS.figures, f.uFigN, f.uFigR),
      n = Math.max(1, Math.round(h / ROWS.world));
    // On small windows both could come out alike; the land always keeps the larger pixels.
    fit(this.world, h / Math.max(n, small + 1), f.uWorldN, f.uWorldR);
    const { x, y } = f.uFigR.value;
    this.both.setSize(x, y);
    this.bloom.setSize(x, y);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  setMood(m) {
    this.scene.fog.color.set(m.fog);
    this.scene.fog.density = m.density;
    this.sky.set(m.fog).multiplyScalar(m.sky ?? 0.6);
    this.sun.color.set(m.sun);
    this.sun.intensity = m.sunI;
    this.hemi.color.set(m.hemi);
    this.hemi.groundColor.set(m.hemi2);
    this.hemi.intensity = m.hemiI;
    this.fu.uTint.value.set(m.tint || '#ffffff');
    this.fu.uExposure.value = (m.exposure ?? 1) * 1.15;
    U.uRim.value.set(m.rim || '#5a6b88').multiplyScalar(m.rimI ?? 1);
    this.lantern.color.set(m.lantern || '#ffb060');
    this.lanternI = (m.lanternI ?? 40) * 0.62;
    this.sunDir.set(...(m.dir || [0.5, 1, 0.25])).normalize();
  }
  shake(v) {
    this.trauma = Math.min(1, this.trauma + v * this.shakeOn);
  }
  ripple(x, y, z, k = 0.03) {
    const v = new T.Vector3(x, y, z).project(this.camera);
    this.ripples.unshift({ x: v.x / 2 + 0.5, y: v.y / 2 + 0.5, t: 0, k });
    this.ripples.length = Math.min(4, this.ripples.length);
  }
  light(x, y, z, color, intensity, reach = 10) {
    this.wants.push([x, y, z, color, Math.min(34, intensity * 0.3) * this.glow, reach]);
  }
  /** Where the mouse points on the ground. */
  pick(nx, ny, out) {
    const v = new T.Vector3(nx, ny, 0.5).unproject(this.camera).sub(this.camera.position),
      t = -(this.camera.position.y - 0.9) / v.y;
    if (!Number.isFinite(t)) return out;
    out.x = this.camera.position.x + v.x * t;
    out.z = this.camera.position.z + v.z * t;
    return out;
  }
  toScreen(x, y, z) {
    const v = (this._v ||= new T.Vector3()).set(x, y, z).project(this.camera);
    return { x: (v.x / 2 + 0.5) * innerWidth, y: (0.5 - v.y / 2) * innerHeight, on: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.15 };
  }
  update(dt, real) {
    U.uTime.value += dt;
    U.uGlow.value = this.glow;
    this.zoom = damp(this.zoom, this.zoomTo, 2.5, real);
    this.look.x = damp(this.look.x, this.focus.x, 9, real);
    this.look.z = damp(this.look.z, this.focus.z, 9, real);
    const D = 29 * this.zoom,
      pitch = 0.94,
      t = performance.now() / 1000;
    const cx = Math.sin(this.yaw),
      cz = Math.cos(this.yaw);
    this.trauma = Math.max(0, this.trauma - real * 1.5);
    const s = this.trauma ** 2,
      n = (k) => (Math.sin(t * 37 + k) + Math.sin(t * 61 + k * 3.1)) / 2;
    this.camera.position.set(
      this.look.x + cx * D * Math.cos(pitch) + n(1) * s * 0.9,
      D * Math.sin(pitch) + n(2) * s * 0.9,
      this.look.z + cz * D * Math.cos(pitch) + n(3) * s * 0.9,
    );
    this.camera.lookAt(this.look.x + n(4) * s * 0.4, 0.8, this.look.z + n(5) * s * 0.4);
    this.camera.updateMatrixWorld();
    const who = G.players.length ? G.players : [this.look],
      v3 = (this._v ||= new T.Vector3());
    U.uWho.value = who.length;
    who.forEach((p, i) => {
      if (G.players.length) U.uHero.value[i].set(p.x, p.z);
      else U.uHero.value[i].set(1e4, 1e4);
      U.uDeep.value[i] = v3.set(p.x, 1, p.z).applyMatrix4(this.camera.matrixWorldInverse).z;
    });
    // Move the shadow in whole texels, so edges don't crawl.
    const step = (54 / this.q.sh) * 4,
      sx = Math.round(this.look.x / step) * step,
      sz = Math.round(this.look.z / step) * step;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx, 0, sz).addScaledVector(this.sunDir, 45);
    const w = this.wants
      .map((l) => [l[4] / (1 + 0.012 * ((l[0] - this.look.x) ** 2 + (l[2] - this.look.z) ** 2)), l])
      .filter((a) => a[0] > 0.2)
      .sort((a, b) => b[0] - a[0]);
    this.pool.forEach((p, i) => {
      const l = w[i]?.[1];
      p.intensity = l ? l[4] : 0;
      if (l) {
        p.position.set(l[0], l[1], l[2]);
        Array.isArray(l[3]) ? p.color.setRGB(...l[3]) : p.color.set(l[3]);
        p.distance = l[5];
      }
    });
    this.wants.length = 0;
    this.fade = damp(this.fade, this.fadeTo, 6, real);
    this.hurt = damp(this.hurt, 0, 4, real);
    this.flash = damp(this.flash, 0, 7, real);
    const f = this.fu;
    f.uFade.value = this.fade;
    f.uHurt.value = this.hurt;
    f.uSlow.value = damp(f.uSlow.value, this.slow, 8, real);
    f.uLow.value = damp(f.uLow.value, this.low, 4, real);
    f.uFlash.value.w = clamp(this.flash) * 0.45 * this.glow;
    for (let i = 0; i < 4; i++) {
      const r = this.ripples[i],
        v = f.uRipple.value[i];
      if (r) {
        r.t += real;
        const k = r.t / 0.55;
        v.set(r.x, r.y, k * 0.6, r.k * Math.max(0, 1 - k));
      }
    }
  }
  render() {
    const r = this.renderer,
      f = this.fu,
      cam = this.camera,
      [w, h] = this.full,
      shadows = r.shadowMap;
    // Everything but the land itself belongs to the finer picture.
    for (const o of this.scene.children) if (!o.isGroup && !o.isLight) o.layers.set(FIGURES);
    r.info.reset();
    r.autoClear = false;
    shadows.autoUpdate = true;
    cam.layers.set(0);
    cam.setViewOffset(w, h, 0, 0, f.uWorldN.value.x, f.uWorldN.value.y);
    // A round window around every hero through whatever stands in front, in whole pixels.
    const c = this._c || (this._c = new T.Vector3());
    (G.players.length ? G.players : [this.look]).forEach((p, i) => {
      const far = -U.uDeep.value[i] || 1;
      c.set(p.x, 1, p.z).project(cam);
      U.uHole.value[i].set(
        Math.round((c.x / 2 + 0.5) * f.uWorldR.value.x),
        Math.round((c.y / 2 + 0.5) * f.uWorldR.value.y),
        Math.round(((3.1 / (Math.tan((cam.fov * Math.PI) / 360) * far)) * h * f.uWorldR.value.y) / f.uWorldN.value.y / 2),
      );
    });
    r.setRenderTarget(this.world);
    r.setClearColor(this.sky, 1);
    r.clear();
    r.render(this.scene, cam);
    shadows.autoUpdate = false;
    r.setRenderTarget(this.figures);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(this.depthPass, this.flat);
    cam.layers.set(FIGURES);
    cam.setViewOffset(w, h, 0, 0, f.uFigN.value.x, f.uFigN.value.y);
    r.render(this.scene, cam);
    cam.clearViewOffset();
    if (this.glow > 0.05) {
      r.setRenderTarget(this.both);
      r.render(this.bothPass, this.flat);
      this.bloom.strength = 0.2 * this.glow;
      this.bloom.render(r, null, this.both, 0, false);
      f.tBloom.value = this.bloom.renderTargetsHorizontal[0].texture;
      f.uBloom.value = 1;
    } else f.uBloom.value = 0;
    r.setRenderTarget(null);
    r.render(this.finalPass, this.flat);
  }
  /** Draws another small scene and gives back its pixels, for figures inside windows. */
  still(scene, camera, w, h) {
    const r = this.renderer;
    if (!this.pic || this.pic.width !== w || this.pic.height !== h) {
      this.pic?.dispose();
      this.pic = new T.WebGLRenderTarget(w, h, { colorSpace: T.NoColorSpace });
      this.picPx = new Uint8Array(w * h * 4);
    }
    const auto = r.shadowMap.enabled;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.pic);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(scene, camera);
    r.readRenderTargetPixels(this.pic, 0, 0, w, h, this.picPx);
    r.setRenderTarget(null);
    r.shadowMap.enabled = auto;
    return this.picPx;
  }
}
