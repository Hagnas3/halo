import { G, R, clamp } from './util.js';
import { Music } from './music.js';

/** All sound is made on the spot; there are no sound files. */
export class Audio {
  constructor() {
    this.vol = 0.7;
    this.mus = 0.5;
    this.last = {};
    this.n = 0;
  }
  start() {
    if (this.c) {
      if (this.c.state === 'suspended') this.c.resume();
      return;
    }
    const c = (this.c = new AudioContext());
    this.out = c.createGain();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 5;
    this.out.connect(comp).connect(c.destination);
    this.sfx = c.createGain();
    this.sfx.connect(this.out);
    this.music = c.createGain();
    this.music.connect(this.out);
    const n = c.sampleRate * 2;
    this.noise = c.createBuffer(1, n, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    // A dark hall for the echo.
    const ir = c.createBuffer(2, c.sampleRate * 2.6, c.sampleRate);
    for (let k = 0; k < 2; k++) {
      const b = ir.getChannelData(k);
      for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * (1 - i / b.length) ** 3.2;
    }
    this.rev = c.createConvolver();
    this.rev.buffer = ir;
    const rg = c.createGain();
    rg.gain.value = 0.32;
    this.rev.connect(rg).connect(this.out);
    this.level();
    this.band = new Music(c, this.music, this.rev);
    this.band.tune();
    this.beat = setInterval(() => this.compose(), 250);
  }
  level() {
    if (!this.c) return;
    this.sfx.gain.value = this.vol * 0.8;
    this.music.gain.value = this.mus * 1.15;
  }
  /** Volume and side for a place in the world. */
  at(x, z) {
    if (x == null || !G.player) return [1, 0];
    const dx = x - G.player.x,
      dz = z - G.player.z,
      d = Math.hypot(dx, dz);
    return [clamp(1.15 - d / 24), clamp((dx * 0.7 - dz * 0.7) / 16, -0.8, 0.8)];
  }
  go(key, gap) {
    if (!this.c || this.vol <= 0) return false;
    const t = this.c.currentTime;
    if (t - (this.last[key] || -9) < gap) return false;
    this.last[key] = t;
    return true;
  }
  bus(x, z, g, wet = 0.25) {
    const c = this.c,
      [v, p] = this.at(x, z),
      a = c.createGain();
    a.gain.value = g * v;
    const s = c.createStereoPanner();
    s.pan.value = p;
    a.connect(s);
    s.connect(this.sfx);
    if (wet) {
      const w = c.createGain();
      w.gain.value = wet * this.vol;
      s.connect(w).connect(this.rev);
    }
    return a;
  }
  tone(to, f0, f1, len, g = 0.3, type = 'sine', when = 0, atk = 0.004) {
    const c = this.c,
      t = c.currentTime + when,
      o = c.createOscillator(),
      a = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(g, t + atk);
    a.gain.exponentialRampToValueAtTime(0.0008, t + len);
    o.connect(a).connect(to);
    o.start(t);
    o.stop(t + len + 0.05);
  }
  hiss(to, f0, f1, len, g = 0.3, q = 1, type = 'bandpass', when = 0, atk = 0.003) {
    const c = this.c,
      t = c.currentTime + when,
      s = c.createBufferSource(),
      b = c.createBiquadFilter(),
      a = c.createGain();
    s.buffer = this.noise;
    s.loop = true;
    b.type = type;
    b.Q.value = q;
    b.frequency.setValueAtTime(f0, t);
    b.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len);
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(g, t + atk);
    a.gain.exponentialRampToValueAtTime(0.0008, t + len);
    s.connect(b).connect(a).connect(to);
    s.start(t, Math.random());
    s.stop(t + len + 0.05);
  }

  hit(k, x, z) {
    if (!this.go('hit' + k, 0.045)) return;
    const r = R.range(0.88, 1.14);
    if (k === 'crit') {
      const b = this.bus(x, z, 0.6);
      this.tone(b, 190 * r, 45, 0.2, 0.6, 'triangle');
      this.hiss(b, 3800, 700, 0.16, 0.5);
      this.tone(b, 1300 * r, 700, 0.12, 0.12, 'square');
    } else if (k === 'block') {
      const b = this.bus(x, z, 0.35);
      this.tone(b, 980 * r, 820, 0.22, 0.25, 'triangle');
      this.tone(b, 1570 * r, 1400, 0.16, 0.15);
      this.hiss(b, 5000, 2500, 0.06, 0.3);
    } else if (k === 'freeze') {
      const b = this.bus(x, z, 0.4);
      for (let i = 0; i < 5; i++) this.tone(b, R.range(1800, 4200), R.range(1200, 2400), 0.22, 0.09, 'sine', i * 0.025);
      this.hiss(b, 7000, 2500, 0.25, 0.25, 2);
    } else {
      const b = this.bus(x, z, 0.32, 0.1),
        f = { phys: [150, 60, 1600], fire: [120, 50, 900], cold: [420, 200, 5200], light: [620, 140, 4200], shadow: [100, 42, 520] }[k] || [
          150, 60, 1600,
        ];
      this.tone(b, f[0] * r, f[1], 0.11, 0.5, 'triangle');
      this.hiss(b, f[2] * r, f[2] * 0.35, 0.1, 0.45);
    }
  }
  boom(k, s = 0.6, x, z) {
    if (!this.go('boom', 0.05)) return;
    const b = this.bus(x, z, 0.35 + s * 0.55, 0.45);
    this.tone(b, 130 - s * 40, 26, 0.35 + s * 0.6, 0.95);
    this.hiss(b, k === 'cold' ? 4200 : k === 'light' ? 3200 : 1300, 90, 0.3 + s * 0.65, 0.7, 0.6, 'lowpass');
    if (k === 'cold') this.hit('freeze', x, z);
    if (k === 'light') this.zap(x, z);
  }
  whoosh(p = 1, x, z) {
    if (!this.go('wh', 0.05)) return;
    this.hiss(this.bus(x, z, 0.3, 0.1), 500 * p, 1900 * p, 0.2, 0.55, 1.4, 'bandpass', 0, 0.07);
  }
  bow(p = 1, x, z) {
    if (!this.go('bow', 0.06)) return;
    const b = this.bus(x, z, 0.3, 0.1);
    this.tone(b, 330 * p, 110, 0.1, 0.4, 'triangle');
    this.hiss(b, 2600 * p, 900, 0.14, 0.4, 2, 'bandpass', 0.02);
  }
  zap(x, z) {
    if (!this.go('zap', 0.07)) return;
    const b = this.bus(x, z, 0.32);
    for (let i = 0; i < 5; i++) this.hiss(b, R.range(2000, 6500), R.range(700, 2400), 0.05, 0.6, 5, 'bandpass', i * 0.028);
    this.tone(b, 90, 52, 0.2, 0.3, 'sawtooth');
  }
  cast(k, p = 1, x, z) {
    if (!this.go('cast' + k, 0.06)) return;
    const b = this.bus(x, z, 0.28, 0.4);
    if (k === 'fire') this.hiss(b, 420 * p, 1700 * p, 0.32, 0.8, 0.8, 'bandpass', 0, 0.05);
    else if (k === 'cold') {
      this.tone(b, 900 * p, 1700 * p, 0.3, 0.2);
      this.hiss(b, 6000, 3000, 0.3, 0.2, 3);
    } else if (k === 'light') this.zap(x, z);
    else {
      this.tone(b, 170 * p, 70 * p, 0.4, 0.4, 'sawtooth', 0, 0.05);
      this.tone(b, 256 * p, 100 * p, 0.45, 0.25, 'sine', 0, 0.05);
    }
  }
  roar(p = 1, x, z) {
    if (!this.go('roar', 0.2)) return;
    const b = this.bus(x, z, 0.65, 0.6);
    for (const d of [1, 1.03, 1.5]) this.tone(b, 125 * p * d, 52 * p * d, 1.05, 0.26, 'sawtooth', 0, 0.12);
    this.hiss(b, 700 * p, 240 * p, 1.1, 0.55, 1.2, 'bandpass', 0, 0.12);
  }
  /** Two wolves answering each other. */
  howl(x, z) {
    if (!this.c) return;
    const b = this.bus(x, z, 0.5, 0.8);
    this.throat(b, { f: [240, 430, 440, 300], len: 1.5, mouth: UH, type: 'triangle', vib: 0.012, air: 0.2, atk: 0.12 });
    this.throat(b, { f: [300, 560, 540, 360], len: 1.3, mouth: UH, type: 'triangle', vib: 0.015, air: 0.2, atk: 0.12, when: 0.35, g: 0.35 });
  }
  void(len) {
    if (!this.go('void', 0.3)) return;
    const b = this.bus(null, null, 0.4, 0.6);
    this.tone(b, 36, 90, len, 0.8, 'sine', 0, len * 0.6);
    this.hiss(b, 180, 800, len, 0.3, 2, 'bandpass', 0, len * 0.7);
  }
  sing(k, x, z) {
    if (!this.c) return;
    const b = this.bus(x, z, 0.4, 0.8),
      f = [174.6, 220, 261.6][k % 3];
    for (const d of [0.5, 1, 1.004, 1.5]) this.tone(b, f * d, f * d * 0.98, 1.3, 0.16, d === 0.5 ? 'sine' : 'triangle', 0, 0.09);
  }
  chime(n = 1) {
    if (!this.c) return;
    const b = this.bus(null, null, 0.4, 0.7);
    [0, 4, 7, 12, 16].slice(0, 2 + n).forEach((s, i) => this.tone(b, 392 * 2 ** (s / 12), 392 * 2 ** (s / 12), 0.9, 0.22, 'sine', i * 0.07));
  }
  level_up() {
    if (!this.c) return;
    const b = this.bus(null, null, 0.5, 0.9);
    [0, 7, 12, 16, 19, 24].forEach((s, i) => this.tone(b, 196 * 2 ** (s / 12), 196 * 2 ** (s / 12), 1.7, 0.2, 'triangle', i * 0.075));
    this.hiss(b, 900, 5000, 1.1, 0.12, 1, 'bandpass', 0, 0.6);
  }
  drop(r) {
    if (!this.go('drop', 0.05)) return;
    const b = this.bus(null, null, [0.1, 0.16, 0.3, 0.5][r], 0.6);
    [[700], [880, 1100], [784, 988, 1175], [523, 784, 1047, 1568]][r].forEach((f, i) => this.tone(b, f, f, 0.5 + r * 0.3, 0.3, 'sine', i * 0.06));
  }
  ui(k = 0) {
    if (!this.go('ui', 0.03)) return;
    this.tone(this.bus(null, null, 0.12, 0.15), [520, 700, 320][k], [560, 940, 240][k], 0.09, 0.5, 'triangle');
  }
  step_(p) {
    if (!this.go('step', 0.12)) return;
    this.hiss(this.bus(null, null, 0.06, 0.05), 380 * p, 160, 0.07, 0.8, 1);
  }

  /** Voices of living things: a throat that hums, shaped by a mouth.
   * f: pitches one after the other. mouth: [pitch, sharpness, loudness]. rough: tremble per second. */
  throat(to, { f, len, mouth, g = 0.5, type = 'sawtooth', rough = 0, deep = 0.6, vib = 0, air = 0, when = 0, atk = 0.02 }) {
    const c = this.c,
      t = c.currentTime + when,
      o = c.createOscillator(),
      a = c.createGain(),
      m = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f[0], t);
    f.slice(1).forEach((x, i) => o.frequency.exponentialRampToValueAtTime(x, t + (len * (i + 1)) / (f.length - 1)));
    const shake = (hz, by, param) => {
      const l = c.createOscillator(),
        k = c.createGain();
      l.frequency.value = hz;
      k.gain.value = by;
      l.connect(k).connect(param);
      l.start(t);
      l.stop(t + len + 0.05);
    };
    if (vib) shake(6.5, f[0] * vib, o.frequency);
    m.gain.value = 1;
    if (rough) shake(rough, deep, m.gain);
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(g, t + atk);
    a.gain.setValueAtTime(g, t + Math.max(atk, len * 0.45));
    a.gain.exponentialRampToValueAtTime(0.0008, t + len);
    let n;
    if (air) {
      n = c.createBufferSource();
      const q = c.createGain();
      n.buffer = this.noise;
      n.loop = true;
      q.gain.value = air;
      n.connect(q).connect(m);
      n.start(t, Math.random());
      n.stop(t + len + 0.05);
    }
    o.connect(m);
    for (const [hz, sharp, loud] of mouth) {
      const b = c.createBiquadFilter(),
        q = c.createGain();
      b.type = 'bandpass';
      b.frequency.value = hz;
      b.Q.value = sharp;
      q.gain.value = loud * 2;
      m.connect(b).connect(q).connect(a);
    }
    a.connect(to);
    o.start(t);
    o.stop(t + len + 0.05);
  }
  /** Bones knocking against each other. */
  bones(b, n, hz, when = 0, gap = 0.045) {
    for (let i = 0; i < n; i++) {
      const w = when + i * gap * R.range(0.6, 1.5),
        f = hz * R.range(0.75, 1.5);
      this.tone(b, f, f * 0.8, 0.05, 0.5, 'triangle', w, 0.001);
      this.hiss(b, f * 2.6, f * 2, 0.03, 0.5, 5, 'bandpass', w, 0.001);
    }
  }
  bubbles(b, n, hz, when = 0, gap = 0.06) {
    for (let i = 0; i < n; i++) {
      const f = hz * R.range(0.7, 1.4);
      this.tone(b, f, f * 2.4, 0.09, 0.45, 'sine', when + i * gap * R.range(0.6, 1.4), 0.008);
    }
  }
  metal(b, hz, g = 0.3, when = 0, len = 0.5) {
    for (const [k, v] of [
      [1, 1],
      [1.59, 0.6],
      [2.51, 0.5],
      [3.73, 0.25],
    ])
      this.tone(b, hz * k, hz * k * 0.99, len / k ** 0.4, g * v, 'sine', when, 0.001);
    this.hiss(b, hz * 5, hz * 3, 0.05, g, 1, 'bandpass', when, 0.001);
  }
  /** What an enemy sounds like. what: hurt, die or wake. */
  voice(k, what, x, z, size = 1) {
    const v = VOICE[k],
      boss = v?.boss;
    if (!v || !this.go(`v${k}${what}`, what === 'die' ? 0.07 : boss ? 1.1 : what === 'wake' ? 0.8 : 0.16)) return;
    if (what !== 'die' && !boss && !this.go('voices', 0.05)) return;
    const wet = v.wet ?? 0.25,
      b = this.bus(x, z, (v.g ?? 0.4) * (what === 'die' ? 1.15 : what === 'wake' ? 0.8 : 0.72), wet);
    v[what === 'die' ? 'die' : 'hurt'].call(this, b, (R.range(0.9, 1.12) * (what === 'wake' ? 0.85 : 1)) / size ** 0.7, what === 'wake' ? 1.7 : 1);
  }
  arrive(hue, s = 0.4, x, z) {
    if (!this.go('arrive', 0.07)) return;
    const b = this.bus(x, z, 0.22 + s * 0.3, 0.5),
      f = { fire: [240, 1500], cold: [2400, 6800], poison: [160, 900], shadow: [110, 640], holy: [300, 1900] }[hue] || [200, 1200];
    this.hiss(b, f[0], f[1], 0.5, 0.6, 1.6, 'bandpass', 0, 0.38);
    this.tone(b, 55, 130 + s * 40, 0.5, 0.5, 'sine', 0, 0.35);
    this.tone(b, 120, 38, 0.3 + s * 0.3, 0.7, 'triangle', 0.5);
    if (hue === 'cold') for (let i = 0; i < 4; i++) this.tone(b, R.range(1900, 3900), R.range(1500, 2600), 0.25, 0.08, 'sine', 0.48 + i * 0.03);
    if (hue === 'holy') this.bones(b, 5, 700, 0.35);
  }
  leave(hue, x, z) {
    if (!this.go('leave', 0.07)) return;
    const b = this.bus(x, z, 0.3, 0.5);
    this.hiss(b, hue === 'cold' ? 6000 : 1800, 240, 0.35, 0.6, 1.6);
    this.tone(b, 420, 60, 0.3, 0.35, 'triangle');
  }
  /** The bell of the drowned chapel. */
  bell(x, z) {
    if (!this.go('bell', 0.2)) return;
    const b = this.bus(x, z, 0.5, 0.9);
    for (const [k, g, l] of [
      [0.5, 0.4, 2.6],
      [1, 0.45, 2.2],
      [1.19, 0.3, 1.8],
      [1.5, 0.2, 1.4],
      [2, 0.22, 1.2],
      [2.74, 0.1, 0.7],
    ])
      this.tone(b, 164 * k, 163 * k, l, g);
    this.metal(b, 330, 0.2, 0, 0.5);
  }
  /** Work at an anvil: engraving, tempering, setting a stone. */
  smith(fine) {
    if (!this.go('smith', 0.1)) return;
    const b = this.bus(null, null, 0.3, 0.45);
    for (let i = 0; i < 3; i++) this.metal(b, (fine ? 2100 : 940) * (1 + i * 0.03), 0.22, i * 0.13, 0.5);
    this.tone(b, 523, 523, 1, 0.14, 'sine', 0.42);
    this.tone(b, 784, 784, 1.2, 0.12, 'sine', 0.5);
  }

  /** Keeps the music a little ahead of the clock. */
  compose() {
    const c = this.c;
    if (!c || c.state !== 'running' || this.mus <= 0) return;
    this.band.play(this.mood || 'camp');
    let near = 0;
    if (G.player && !G.player.dead)
      for (const f of G.foes)
        if (!f.gone && f.woke && !f.coming && Math.hypot(f.x - G.player.x, f.z - G.player.z) < 15) near += f.elite === 2 ? 3 : 1;
    this.band.run(c.currentTime + 0.9, clamp(near / 6), this.boss);
  }
}

const UH = [
    [480, 4, 1],
    [950, 5, 0.6],
    [2300, 6, 0.15],
  ],
  EE = [
    [420, 4, 0.7],
    [2100, 6, 0.9],
    [2900, 7, 0.5],
  ],
  AH = [
    [720, 4, 1],
    [1180, 5, 0.7],
    [2600, 6, 0.2],
  ];
/** hurt and die get the bus, a pitch and a length. */
const VOICE = {
  husk: {
    hurt(b, p, l) {
      this.throat(b, { f: [130 * p, 95 * p], len: 0.24 * l, mouth: UH, rough: 28, air: 0.25 });
    },
    die(b, p) {
      this.throat(b, { f: [150 * p, 120 * p, 58 * p], len: 0.95, mouth: UH, rough: 21, air: 0.35, g: 0.55 });
      this.hiss(b, 500, 120, 0.25, 0.5, 0.8, 'lowpass', 0.6);
    },
  },
  gnawer: {
    g: 0.55,
    hurt(b, p) {
      this.throat(b, { f: [640 * p, 1080 * p, 700 * p], len: 0.13, mouth: EE, atk: 0.006, air: 0.1 });
    },
    die(b, p) {
      this.throat(b, { f: [700 * p, 1250 * p, 420 * p, 260 * p], len: 0.42, mouth: EE, rough: 46, atk: 0.006, air: 0.2 });
    },
  },
  archer: {
    g: 0.45,
    hurt(b, p) {
      this.bones(b, 3, 620 * p);
    },
    die(b, p) {
      this.bones(b, 11, 520 * p, 0, 0.05);
      this.throat(b, { f: [260 * p, 140 * p], len: 0.4, mouth: AH, type: 'triangle', air: 0.5, g: 0.2 });
    },
  },
  shield: {
    g: 0.45,
    hurt(b, p) {
      this.metal(b, 520 * p, 0.28, 0, 0.3);
      this.bones(b, 2, 420 * p, 0.03);
    },
    die(b, p) {
      for (let i = 0; i < 4; i++) this.metal(b, (420 + i * 90) * p, 0.3 - i * 0.05, [0, 0.16, 0.27, 0.34][i], 0.6);
      this.bones(b, 6, 430 * p, 0.08);
    },
  },
  bloater: {
    g: 0.42,
    hurt(b, p) {
      this.throat(b, { f: [84 * p, 66 * p], len: 0.26, mouth: UH, rough: 17, deep: 0.9, g: 0.4 });
      this.bubbles(b, 3, 190 * p, 0.02);
    },
    die(b, p) {
      this.throat(b, { f: [90 * p, 130 * p, 60 * p], len: 0.7, mouth: UH, rough: 14, deep: 0.95 });
      this.bubbles(b, 9, 170 * p, 0.05);
      this.hiss(b, 1500, 160, 0.4, 0.9, 0.7, 'lowpass', 0.55);
    },
  },
  acolyte: {
    g: 0.6,
    wet: 0.6,
    hurt(b, p) {
      this.hiss(b, 1500 * p, 2600 * p, 0.2, 0.5, 5, 'bandpass', 0, 0.05);
      this.throat(b, { f: [290 * p, 230 * p], len: 0.25, mouth: EE, type: 'triangle', air: 0.6, g: 0.25 });
    },
    die(b, p) {
      for (const d of [1, 1.19]) this.throat(b, { f: [330 * p * d, 280 * p * d, 110 * p * d], len: 1.2, mouth: AH, vib: 0.02, air: 0.5, g: 0.3 });
      this.hiss(b, 3000, 700, 1, 0.3, 4, 'bandpass', 0.1, 0.2);
    },
  },
  brute: {
    g: 0.55,
    hurt(b, p, l) {
      this.throat(b, { f: [78 * p, 62 * p], len: 0.38 * l, mouth: UH, rough: 23, air: 0.3, g: 0.6 });
    },
    die(b, p) {
      this.throat(b, { f: [96 * p, 118 * p, 74 * p, 36 * p], len: 1.5, mouth: AH, rough: 19, air: 0.4, g: 0.7 });
      this.tone(b, 90, 28, 0.5, 0.9, 'sine', 1.15);
      this.hiss(b, 400, 80, 0.35, 0.7, 0.7, 'lowpass', 1.15);
    },
  },
  wraith: {
    g: 0.3,
    wet: 0.8,
    hurt(b, p) {
      this.throat(b, { f: [760 * p, 980 * p, 620 * p], len: 0.34, mouth: AH, type: 'triangle', vib: 0.05, air: 0.35, atk: 0.06 });
    },
    die(b, p) {
      this.throat(b, { f: [880 * p, 1180 * p, 640 * p, 240 * p], len: 1.6, mouth: AH, type: 'triangle', vib: 0.06, air: 0.4, atk: 0.12, g: 0.6 });
      this.throat(b, { f: [440 * p, 610 * p, 330 * p, 120 * p], len: 1.6, mouth: EE, vib: 0.04, atk: 0.12, g: 0.2 });
    },
  },
  imp: {
    g: 0.55,
    hurt(b, p) {
      for (let i = 0; i < 2; i++) this.throat(b, { f: [(560 - i * 70) * p, 430 * p], len: 0.08, mouth: EE, when: i * 0.09, atk: 0.008 });
    },
    die(b, p) {
      for (let i = 0; i < 5; i++)
        this.throat(b, { f: [(720 - i * 90) * p, (500 - i * 60) * p], len: 0.1, mouth: EE, when: i * 0.095, atk: 0.008, air: 0.2 });
      this.hiss(b, 900, 3200, 0.3, 0.4, 1, 'bandpass', 0.42, 0.05);
    },
  },
  sentinel: {
    g: 0.6,
    hurt(b, p) {
      this.hiss(b, 380 * p, 220, 0.24, 0.9, 2.5, 'bandpass', 0, 0.02);
      this.tone(b, 2300 * p, 2100 * p, 0.3, 0.09);
      this.tone(b, 3450 * p, 3300 * p, 0.2, 0.06, 'sine', 0.03);
    },
    die(b, p) {
      for (let i = 0; i < 7; i++) {
        this.hiss(b, R.range(250, 700) * p, 120, 0.22, 0.8, 1.4, 'bandpass', i * 0.09);
        this.tone(b, R.range(1700, 4300), R.range(1300, 2500), 0.35, 0.09, 'sine', i * 0.08);
      }
      this.tone(b, 74, 26, 0.7, 0.8, 'sine', 0.45);
    },
  },
  worm: {
    g: 0.4,
    hurt(b, p) {
      this.throat(b, {
        f: [190 * p, 260 * p],
        len: 0.26,
        mouth: [
          [1300, 5, 1],
          [3100, 6, 0.8],
        ],
        rough: 38,
        deep: 1,
        air: 0.6,
      });
    },
    die(b, p) {
      this.throat(b, {
        f: [420 * p, 640 * p, 150 * p],
        len: 1.05,
        mouth: [
          [1100, 4, 1],
          [2700, 5, 0.8],
        ],
        rough: 31,
        deep: 1,
        air: 0.7,
        g: 0.6,
      });
      this.hiss(b, 700, 90, 0.5, 0.7, 0.7, 'lowpass', 0.7);
    },
  },
  ooze: {
    g: 0.42,
    hurt(b, p) {
      this.tone(b, 150 * p, 430 * p, 0.14, 0.7, 'sine', 0, 0.01);
      this.hiss(b, 900, 300, 0.08, 0.4, 1);
    },
    die(b, p) {
      this.bubbles(b, 5, 150 * p, 0, 0.07);
      this.tone(b, 260 * p, 60, 0.35, 0.7);
      this.hiss(b, 1100, 160, 0.3, 0.7, 0.8, 'lowpass');
    },
  },
  heartbloom: {
    hurt(b, p) {
      this.bubbles(b, 2, 260 * p);
      this.tone(b, 700 * p, 520 * p, 0.2, 0.15);
    },
    die(b, p) {
      this.bubbles(b, 8, 240 * p);
      [0, 3, 7, 10].forEach((s, i) => this.tone(b, 523 * 2 ** (s / 12) * p, 400 * p, 0.7, 0.14, 'sine', i * 0.05));
      this.hiss(b, 1600, 200, 0.35, 0.7, 0.8, 'lowpass');
    },
  },
  mirror: {
    g: 0.7,
    hurt(b, p) {
      for (let i = 0; i < 3; i++) this.tone(b, 2600 * p * R.range(0.8, 1.5), 2200 * p, 0.2, 0.14, 'sine', i * 0.03);
    },
    die(b, p) {
      for (let i = 0; i < 14; i++) this.tone(b, R.range(1500, 5200) * p, R.range(1200, 3000), 0.3, 0.1, 'sine', i * 0.03);
      this.hiss(b, 6500, 2000, 0.4, 0.5, 1);
    },
  },
  tusker: {
    g: 0.55,
    hurt(b, p, l) {
      for (let i = 0; i < 2; i++) this.throat(b, { f: [(170 + i * 60) * p, 110 * p], len: 0.14 * l, mouth: UH, rough: 34, air: 0.4, when: i * 0.13 });
    },
    die(b, p) {
      this.throat(b, { f: [420 * p, 760 * p, 510 * p, 130 * p], len: 0.85, mouth: EE, rough: 40, air: 0.3 });
      this.tone(b, 90, 34, 0.4, 0.7, 'sine', 0.7);
    },
  },
  raven: {
    g: 0.42,
    hurt(b, p) {
      this.throat(b, { f: [820 * p, 640 * p], len: 0.13, mouth: AH, rough: 62, atk: 0.006, air: 0.4 });
    },
    die(b, p) {
      for (let i = 0; i < 2; i++) this.throat(b, { f: [900 * p, 520 * p], len: 0.2, mouth: AH, rough: 55, when: i * 0.2, atk: 0.008, air: 0.4 });
      this.hiss(b, 1800, 500, 0.3, 0.35, 1, 'bandpass', 0.1);
    },
  },
  seer: {
    g: 0.55,
    wet: 0.5,
    hurt(b, p) {
      this.throat(b, { f: [330 * p, 410 * p, 260 * p], len: 0.3, mouth: EE, rough: 24, air: 0.4 });
    },
    die(b, p) {
      this.throat(b, { f: [380 * p, 560 * p, 300 * p, 140 * p], len: 1.3, mouth: AH, rough: 18, vib: 0.03, air: 0.5 });
      this.bones(b, 5, 500 * p, 0.5);
    },
  },
  weaver: {
    g: 0.5,
    hurt(b, p) {
      this.hiss(b, 4200 * p, 2400, 0.16, 0.6, 3, 'bandpass');
      this.bones(b, 3, 1300 * p, 0.02);
    },
    die(b, p) {
      this.hiss(b, 5200 * p, 700, 0.6, 0.7, 2.5, 'bandpass');
      this.bones(b, 9, 1100 * p, 0.05, 0.03);
      this.bubbles(b, 4, 300 * p, 0.25);
    },
  },
  bellman: {
    g: 0.5,
    wet: 0.8,
    hurt(b, p, l) {
      this.throat(b, { f: [92 * p, 78 * p], len: 0.45 * l, mouth: AH, vib: 0.02, rough: 9, g: 0.5 });
      this.metal(b, 310 * p, 0.12, 0.04, 0.8);
    },
    die(b, p) {
      this.throat(b, { f: [110 * p, 98 * p, 82 * p, 44 * p], len: 1.8, mouth: AH, vib: 0.02, rough: 8, g: 0.6 });
      for (let i = 0; i < 3; i++) this.metal(b, (240 - i * 30) * p, 0.3, 0.7 + i * 0.22, 1.6);
    },
  },
  thrall: {
    g: 0.5,
    hurt(b, p) {
      this.throat(b, { f: [140 * p, 100 * p], len: 0.22, mouth: UH, rough: 26, air: 0.3 });
      this.metal(b, 700 * p, 0.12, 0.02, 0.2);
    },
    die(b, p) {
      this.throat(b, { f: [150 * p, 190 * p, 70 * p], len: 0.9, mouth: AH, rough: 24, air: 0.35 });
      this.metal(b, 480 * p, 0.3, 0.45, 0.6);
      this.metal(b, 610 * p, 0.2, 0.62, 0.4);
    },
  },
  salamander: {
    g: 0.5,
    hurt(b, p) {
      this.hiss(b, 900 * p, 2600, 0.25, 0.6, 1.6, 'bandpass', 0, 0.04);
      this.throat(b, { f: [120 * p, 170 * p], len: 0.2, mouth: UH, rough: 30, deep: 0.6, g: 0.3 });
    },
    die(b, p) {
      this.throat(b, { f: [180 * p, 260 * p, 70 * p], len: 0.9, mouth: UH, rough: 26, deep: 0.7, air: 0.6 });
      this.hiss(b, 3000, 300, 0.9, 0.6, 0.9, 'bandpass', 0.2);
    },
  },
  berserk: {
    g: 0.55,
    hurt(b, p, l) {
      this.throat(b, { f: [190 * p, 150 * p], len: 0.24 * l, mouth: AH, rough: 15, air: 0.2 });
    },
    die(b, p) {
      this.throat(b, { f: [210 * p, 300 * p, 220 * p, 80 * p], len: 1.1, mouth: AH, rough: 17, air: 0.3, g: 0.6 });
    },
  },
  howler: {
    g: 0.5,
    wet: 0.6,
    hurt(b, p) {
      this.throat(b, { f: [420 * p, 660 * p, 380 * p], len: 0.18, mouth: EE, atk: 0.01, air: 0.15 });
    },
    die(b, p) {
      this.throat(b, { f: [300 * p, 560 * p, 580 * p, 400 * p], len: 1.3, mouth: UH, vib: 0.015, atk: 0.1, air: 0.15, g: 0.55 });
    },
  },
  gazer: {
    g: 0.5,
    wet: 0.8,
    hurt(b, p) {
      this.tone(b, 330 * p, 520 * p, 0.22, 0.4, 'triangle');
      this.bubbles(b, 2, 380 * p, 0.03);
    },
    die(b, p) {
      this.tone(b, 700 * p, 70, 0.9, 0.5, 'triangle');
      this.bubbles(b, 7, 260 * p, 0.1);
      this.hiss(b, 2400, 200, 0.5, 0.6, 0.8, 'lowpass', 0.3);
    },
  },
  vigil: {
    g: 0.45,
    wet: 0.7,
    hurt(b, p) {
      this.metal(b, 390 * p, 0.25, 0, 0.5);
      this.throat(b, { f: [120 * p, 104 * p], len: 0.3, mouth: AH, type: 'triangle', air: 0.7, g: 0.25 });
    },
    die(b, p) {
      for (let i = 0; i < 5; i++) this.metal(b, (330 + i * 70) * p, 0.28 - i * 0.03, [0, 0.14, 0.24, 0.31, 0.36][i], 0.8);
      this.throat(b, { f: [160 * p, 130 * p, 60 * p], len: 1.3, mouth: AH, type: 'triangle', air: 0.8, g: 0.35 });
    },
  },
  // The great ones.
  stag: {
    boss: true,
    g: 0.7,
    wet: 0.6,
    hurt(b, p, l) {
      this.throat(b, { f: [150 * p, 230 * p, 120 * p], len: 0.6 * l, mouth: AH, rough: 17, deep: 0.4, air: 0.25 });
    },
    die(b, p) {
      for (const d of [1, 1.5]) this.throat(b, { f: [170 * d, 420 * d, 330 * d, 70 * d], len: 3, mouth: AH, vib: 0.02, air: 0.3, atk: 0.2, g: 0.45 });
    },
  },
  choir: {
    boss: true,
    g: 0.55,
    wet: 0.9,
    hurt(b, p, l) {
      for (const d of [1, 1.19, 1.5]) this.throat(b, { f: [220 * d * p, 208 * d * p], len: 0.7 * l, mouth: AH, vib: 0.015, atk: 0.05, g: 0.28 });
    },
    die(b) {
      for (const d of [0.5, 1, 1.19, 1.5, 2])
        this.throat(b, { f: [230 * d, 240 * d, 200 * d, 90 * d], len: 3.4, mouth: AH, vib: 0.025, atk: 0.25, air: 0.2, g: 0.26 });
    },
  },
  forge: {
    boss: true,
    g: 0.65,
    wet: 0.5,
    hurt(b, p, l) {
      this.metal(b, 210 * p, 0.4, 0, 0.9);
      this.throat(b, { f: [66 * p, 52 * p], len: 0.6 * l, mouth: UH, rough: 33, deep: 0.8, air: 0.7 });
    },
    die(b) {
      for (let i = 0; i < 7; i++) this.metal(b, 150 + R() * 240, 0.4, i * 0.24 + R() * 0.1, 1.2);
      this.throat(b, { f: [80, 110, 60, 30], len: 3, mouth: UH, rough: 27, deep: 0.8, air: 0.9, g: 0.7 });
    },
  },
  widow: {
    boss: true,
    g: 0.5,
    wet: 0.9,
    hurt(b, p, l) {
      this.throat(b, { f: [520 * p, 740 * p, 460 * p], len: 0.55 * l, mouth: AH, type: 'triangle', vib: 0.03, air: 0.25, atk: 0.04 });
      this.tone(b, 3100 * p, 2800, 0.4, 0.08);
    },
    die(b) {
      for (const d of [1, 1.26])
        this.throat(b, { f: [620 * d, 990 * d, 760 * d, 200 * d], len: 3, mouth: AH, type: 'triangle', vib: 0.05, air: 0.3, atk: 0.2 });
      for (let i = 0; i < 16; i++) this.tone(b, R.range(1500, 5000), R.range(1100, 2500), 0.5, 0.08, 'sine', 1.6 + i * 0.05);
    },
  },
  unlit: {
    boss: true,
    g: 0.65,
    wet: 0.8,
    hurt(b, p, l) {
      for (const d of [1, 1.06, 1.41])
        this.throat(b, { f: [58 * d * p, 92 * d * p], len: 0.75 * l, mouth: UH, rough: 9, deep: 0.5, air: 0.4, atk: 0.3, g: 0.4 });
    },
    die(b) {
      for (const d of [1, 1.06, 1.41, 2.83])
        this.throat(b, { f: [60 * d, 180 * d, 90 * d, 28 * d], len: 3.8, mouth: AH, rough: 8, deep: 0.5, air: 0.4, atk: 0.4, g: 0.4 });
      this.hiss(b, 200, 5000, 2.4, 0.4, 1, 'bandpass', 0.4, 2);
    },
  },
};
