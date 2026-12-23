import { G, R, clamp } from './util.js';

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
    this.beat = setInterval(() => this.compose(), 250);
    this.next = c.currentTime + 0.5;
    this.step = 0;
  }
  level() {
    if (!this.c) return;
    this.sfx.gain.value = this.vol * 0.8;
    this.music.gain.value = this.mus * 0.55;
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
  die(k, x, z) {
    if (!this.go('die', 0.06)) return;
    const b = this.bus(x, z, 0.32),
      f = { gnawer: 420, imp: 520, brute: 90, sentinel: 100, worm: 80, shield: 130 }[k] || 200;
    this.tone(b, f * R.range(0.9, 1.2), f * 0.35, 0.32, 0.35, 'sawtooth');
    this.hiss(b, 700, 180, 0.3, 0.6);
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

  /** Slow minor chords, a few plucked notes, and drums when a boss is near. */
  compose() {
    const c = this.c;
    if (!c || c.state !== 'running' || this.mus <= 0) return;
    while (this.next < c.currentTime + 0.6) {
      const w = this.next - c.currentTime,
        s = this.step++,
        m = this.mood || 'camp',
        boss = this.boss,
        root = { camp: 110, wood: 98, crypt: 87.3, cinder: 82.4, pale: 110, void: 77.8 }[m] || 98,
        beat = boss ? 0.21 : 0.42,
        bar = Math.floor(s / 16) % 4,
        ch = [
          [0, 3, 7],
          [-4, 0, 3],
          [-7, -4, 0],
          [-2, 2, 5],
        ][bar],
        hz = (n) => root * 2 ** (n / 12);
      const wet = (g) => {
        const a = c.createGain();
        a.gain.value = g;
        a.connect(this.music);
        const r = c.createGain();
        r.gain.value = 0.8 * this.mus;
        a.connect(r).connect(this.rev);
        return a;
      };
      if (s % 16 === 0) {
        const b = wet(boss ? 0.12 : 0.16);
        for (const n of ch)
          for (const d of [1, 1.005]) this.tone(b, hz(n) * d, hz(n) * d, beat * 17, 0.3, m === 'crypt' ? 'triangle' : 'sine', w, beat * 5);
        this.tone(b, hz(ch[0]) / 2, hz(ch[0]) / 2, beat * 17, 0.6, 'sine', w, beat * 3);
      }
      const sc = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15];
      if (Math.random() < (boss ? 0.34 : m === 'camp' ? 0.3 : 0.13) && s % 2 === 0) {
        const n = Math.random() < 0.6 ? R.pick(ch) + 24 : R.pick(sc) + 12;
        this.tone(wet(0.085), hz(n), hz(n), 1.6, 0.5, m === 'pale' || m === 'void' ? 'sine' : 'triangle', w);
      }
      if (boss) {
        if (s % 8 === 0 || s % 8 === 3 || s % 16 === 14) {
          const b = wet(0.42);
          this.tone(b, 92, 34, 0.32, 0.9, 'sine', w);
          this.hiss(b, 500, 90, 0.12, 0.35, 0.7, 'lowpass', w);
        }
        if (s % 4 === 2) this.hiss(wet(0.07), 5200, 3000, 0.06, 0.7, 1, 'bandpass', w);
        if (s % 2 === 0) this.tone(wet(0.09), hz(ch[0]) * (s % 4 ? 1 : 0.5), hz(ch[0]) * (s % 4 ? 1 : 0.5), beat * 1.6, 0.6, 'sawtooth', w);
      }
      this.next += beat;
    }
  }
}
