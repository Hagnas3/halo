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
  uFocus: { value: new T.Vector3() },
  uCut: { value: 1 },
  uRim: { value: new T.Color(0.25, 0.32, 0.45) },
  uDark: { value: 0 },
  uGlow: { value: 1 },
};

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uPx: { value: new T.Vector2(1, 1) },
    uPixel: { value: 1 },
    uClip: { value: new T.Vector2(4, 120) },
    uTime: U.uTime,
    uRes: { value: new T.Vector2(1, 1) },
    uHurt: { value: 0 },
    uLow: { value: 0 },
    uFade: { value: 1 },
    uSlow: { value: 0 },
    uTint: { value: new T.Color(1, 1, 1) },
    uLift: { value: new T.Color(0, 0, 0) },
    uExposure: { value: 1 },
    uFlash: { value: new T.Vector4(1, 1, 1, 0) },
    uRipple: { value: [0, 1, 2, 3].map(() => new T.Vector4(0, 0, 9, 0)) },
  },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `
varying vec2 vUv;uniform sampler2D tDiffuse;uniform vec2 uRes;uniform float uTime,uHurt,uLow,uFade,uSlow,uExposure;uniform vec3 uTint,uLift;uniform vec4 uFlash;uniform vec4 uRipple[4];
uniform sampler2D tDepth;uniform vec2 uPx,uClip;uniform float uPixel;
float far(vec2 p){float z=texture2D(tDepth,p).x*2.-1.;return 2.*uClip.x*uClip.y/(uClip.y+uClip.x-z*(uClip.y-uClip.x));}
float bayer(vec2 p){p=mod(p,4.);vec2 a=floor(p*.5),b=mod(p,2.);return (4.*mod(2.*b.x+3.*b.y,4.)+mod(2.*a.x+3.*a.y,4.)+.5)/16.;}
vec3 aces(vec3 v){const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777);const mat3 b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
v=a*v;v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081);return clamp(b*v,0.,1.);}
void main(){
  vec2 uv=vUv,asp=vec2(uRes.x/uRes.y,1.);
  for(int i=0;i<4;i++){vec4 r=uRipple[i];vec2 d=(uv-r.xy)*asp;float l=length(d);float w=smoothstep(.09,0.,abs(l-r.z));uv-=normalize(d+1e-5)/asp*w*r.w;}
  vec2 c=uv-.5;float e=dot(c,c);
  float ab=(uHurt*.012+uSlow*.006)*e*4.;
  vec3 col=ab>.0001?vec3(texture2D(tDiffuse,uv+c*ab).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-c*ab).b):texture2D(tDiffuse,uv).rgb;
  col=max(col,0.)*uExposure*uTint+uLift;
  float lum=dot(col,vec3(.21,.71,.08));
  if(uPixel>.5){
    // A dark line around everything that stands out from what is behind it.
    float d=far(uv),n=max(max(far(uv+vec2(uPx.x,0.)),far(uv-vec2(uPx.x,0.))),max(far(uv+vec2(0.,uPx.y)),far(uv-vec2(0.,uPx.y))));
    float line=smoothstep(.55,1.1,n-d)*smoothstep(70.,38.,d)*smoothstep(1.4,.5,lum);
    col*=1.-.62*line;
  }
  col=mix(col,vec3(lum)*vec3(.8,.95,1.25),uSlow*.6);
  col=mix(col,vec3(lum)*vec3(1.1,.75,.7),uLow*.45);
  col=aces(col);
  float v=smoothstep(.95,.18,e*1.9);col*=mix(.35,1.,v);
  col=mix(col,vec3(.55,.02,.02),clamp((uHurt*.7+uLow*(.25+.1*sin(uTime*5.)))*smoothstep(.12,.6,e),0.,.8));
  col=mix(col,uFlash.rgb,uFlash.a);
  col=pow(col*uFade,vec3(1./2.2));
  if(uPixel>.5)col=floor(col*34.+bayer(gl_FragCoord.xy)*.6+.2)/34.;
  else col+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2))+uTime)*43758.5)-.5)/120.;
  gl_FragColor=vec4(col,1.);
}`,
};

/** The one material for characters and scenery: flat shaded, with vertex
 * colours, a glow channel, a rim light and (for figures) per-copy effects. */
export function matter({ figure = false, cut = false, rough = 0.82, metal = 0.05 } = {}) {
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, flatShading: true });
  m.customProgramCacheKey = () => `matter${figure}${cut}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nattribute float glow;varying float vGlow;varying vec3 vP;${figure ? 'attribute vec4 iFx;varying vec4 vFx;' : ''}`,
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGlow=glow;vP=position*3.;${figure ? 'vFx=iFx;' : ''}`);
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying float vGlow;varying vec3 vP;uniform vec3 uRim,uFocus;uniform float uTime,uCut,uGlow;${figure ? 'varying vec4 vFx;' : ''}${NOISE}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `
${cut ? 'vec3 fp=-vViewPosition;float fd=fp.z-uFocus.z;if(uCut>.5&&fd>1.2){vec2 q=(fp.xy/-fp.z-uFocus.xy/-uFocus.z)*-uFocus.z;float o=smoothstep(4.6,2.2,length(q*vec2(1.,.8)));vec2 dp=mod(gl_FragCoord.xy,4.);float b=fract((dp.x+dp.y*2.6)*.38);if(o*.93>b)discard;}' : ''}
${figure ? 'float dn=vn(vP.xy*2.+vP.z*1.7)*.7+vn(vP.zy*5.)*.3;float de=vFx.z*1.15-dn;if(vFx.z>0.&&de>0.)discard;' : ''}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `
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

export const QUALITY = {
  low: { px: 0.75, sh: 1024, msaa: 0, bloom: true, lights: 4 },
  medium: { px: 1, sh: 2048, msaa: 2, bloom: true, lights: 6 },
  high: { px: 1.5, sh: 2048, msaa: 4, bloom: true, lights: 8 },
};

export class Gfx {
  constructor(canvas, quality = 'high', pixels = 'fine') {
    this.canvas = canvas;
    this.pixels = pixels;
    this.glow = 1;
    this.q = QUALITY[quality] || QUALITY.high;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.toneMapping = T.NoToneMapping;
    this.renderer.info.autoReset = false;
    this.scene = new T.Scene();
    this.scene.fog = new T.FogExp2(0x0a0d12, 0.02);
    this.scene.background = new T.Color(0x05070a);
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
    this.wants = [];
    const rt = new T.WebGLRenderTarget(4, 4, {
      type: T.HalfFloatType,
      samples: this.q.msaa,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
      depthTexture: new T.DepthTexture(4, 4, T.UnsignedIntType),
    });
    this.composer = new T.EffectComposer(this.renderer, rt);
    this.composer.addPass(new T.RenderPass(this.scene, this.camera));
    this.bloom = new T.UnrealBloomPass(new T.Vector2(256, 256), 0.2, 0.4, 1);
    this.composer.addPass(this.bloom);
    this.final = new T.ShaderPass(FinalShader);
    this.fu = this.final.uniforms;
    // ShaderPass copies uniforms, so point the shared clock back at ours.
    this.final.material.uniforms.uTime = U.uTime;
    this.composer.addPass(this.final);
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
  /** Draws the world small and shows it large: one drawn pixel covers a few of the screen's. */
  resize() {
    const w = innerWidth,
      h = innerHeight,
      dpr = devicePixelRatio || 1,
      rows = { off: 0, fine: 430, coarse: 300 }[this.pixels],
      n = rows ? Math.max(1, Math.round((h * dpr) / rows)) : 1,
      px = rows ? dpr / n : Math.min(dpr, 2) * Math.min(1, this.q.px);
    // Whole pixels only, so every one of them comes out equally large.
    const W = rows ? Math.ceil((w * dpr) / n) : Math.floor(w * px),
      H = rows ? Math.ceil((h * dpr) / n) : Math.floor(h * px);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(W, H, false);
    this.composer.setPixelRatio(1);
    this.composer.setSize(W, H);
    this.canvas.classList.toggle('px', !!rows);
    this.canvas.style.width = rows ? `${(W * n) / dpr}px` : '';
    this.canvas.style.height = rows ? `${(H * n) / dpr}px` : '';
    this.fu.uRes.value.set(w, h);
    this.fu.uPx.value.set(1 / W, 1 / H);
    this.fu.uPixel.value = rows ? 1 : 0;
    this.camera.aspect = W / H;
    this.camera.updateProjectionMatrix();
  }
  setMood(m) {
    this.scene.fog.color.set(m.fog);
    this.scene.fog.density = m.density;
    this.scene.background.set(m.fog).multiplyScalar(m.sky ?? 0.6);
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
    U.uFocus.value.set(G.player?.x ?? this.look.x, 1, G.player?.z ?? this.look.z).applyMatrix4(this.camera.matrixWorldInverse);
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
    this.renderer.info.reset();
    this.bloom.enabled = this.q.bloom && this.glow > 0.05;
    this.bloom.strength = 0.2 * this.glow;
    this.fu.tDepth.value = this.composer.readBuffer.depthTexture;
    this.composer.render();
  }
}
