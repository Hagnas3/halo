/** The music. Instruments are made once from numbers, songs are written below as
 * steps of a scale. Every land has its own song; more of it is heard while you fight. */
const RATE = 32000,
  TAU = Math.PI * 2;
const N = 2048;
/** One period of a tone out of its overtones. */
const period = (amps) => {
  const w = new Float32Array(N + 1);
  amps.forEach((a, h) => {
    if (a) for (let i = 0; i <= N; i++) w[i] += a * Math.sin((TAU * (h + 1) * i) / N);
  });
  return w;
};
/** Overtones shaped by a mouth or a wooden body: peaks at the given pitches. */
const shaped = (hz, peaks, n = 28, fall = 1) =>
  Array.from({ length: n }, (_, h) => {
    const f = hz * (h + 1);
    return ((peaks.reduce((s, [p, w, g]) => s + g * Math.exp(-(((f - p) / w) ** 2)), 0) + 0.04) / (h + 1) ** (fall * 0.6)) * (f < 9000 ? 1 : 0);
  });
const even = (d, top = 0.5) => {
  let m = 1e-6;
  for (const v of d) m = Math.max(m, Math.abs(v));
  for (let i = 0; i < d.length; i++) d[i] *= top / m;
  return d;
};
const smoothed = (d, k) => {
  let y = 0;
  for (let i = 0; i < d.length; i++) d[i] = y += (d[i] - y) * k;
  return d;
};
/** Several players of the same tone, never quite together. */
const chorus = (hz, len, wave, o = {}) => {
  const { voices = 5, spread = 0.006, vib = 0.004, rate = 5, air = 0 } = o,
    d = new Float32Array(RATE * len);
  for (let v = 0; v < voices; v++) {
    let p = Math.random() * N;
    const f = (hz * (1 + (v / Math.max(1, voices - 1) - 0.5) * 2 * spread) * N) / RATE,
      vr = rate * (0.85 + Math.random() * 0.3),
      vp = Math.random() * TAU;
    for (let i = 0; i < d.length; i++) {
      const t = i / RATE;
      p += f * (1 + vib * Math.min(1, t) * Math.sin(TAU * vr * t + vp));
      const q = p % N,
        a = q | 0;
      d[i] += wave[a] + (wave[a + 1] - wave[a]) * (q - a);
    }
  }
  if (air) {
    let y = 0;
    for (let i = 0; i < d.length; i++) d[i] += (y += (Math.random() * 2 - 1 - y) * 0.25) * air * voices;
  }
  return even(d);
};
/** A plucked string. */
const string = (hz, len, bright, ring) => {
  const n = Math.round(RATE / hz),
    b = smoothed(
      Float32Array.from({ length: n }, () => Math.random() * 2 - 1),
      bright,
    ),
    d = new Float32Array(RATE * len);
  for (let i = 0, k = 0; i < d.length; i++, k = (k + 1) % n) {
    d[i] = b[k];
    b[k] = (b[k] + b[(k + 1) % n]) * 0.5 * ring;
  }
  return even(d);
};
/** Struck metal, stone or skin: tones that die away at their own speed. */
const struck = (len, tones, noise = 0, dull = 0.5) => {
  const d = new Float32Array(RATE * len);
  for (const [f, g, fall, bend = 0] of tones) {
    let p = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / RATE;
      p += (TAU * f * (1 + bend * Math.exp(-t * 28))) / RATE;
      d[i] += g * Math.sin(p) * Math.exp(-t * fall);
    }
  }
  if (noise) {
    let y = 0;
    for (let i = 0; i < d.length; i++) d[i] += (y += (Math.random() * 2 - 1 - y) * dull) * noise * Math.exp((-i / RATE) * 32);
  }
  return even(d);
};

/** name: [the pitch it was made at, how to make it, slow start, fade at the end] */
const BAND = {
  lyre: [220, () => string(220, 2.6, 0.5, 0.996), 0, 0.3],
  bass: [55, () => string(55, 2.6, 0.18, 0.994), 0, 0.2],
  bow: [
    220,
    () =>
      chorus(
        220,
        5,
        period(
          shaped(220, [
            [420, 260, 1],
            [1150, 420, 0.8],
            [2500, 700, 0.4],
          ]),
        ),
        { voices: 2, spread: 0.0035, vib: 0.006, air: 0.05 },
      ),
    0.07,
    0.14,
  ],
  low: [
    82,
    () =>
      chorus(
        82,
        5,
        period(
          shaped(82, [
            [180, 150, 1],
            [520, 260, 0.7],
            [1500, 500, 0.22],
          ]),
        ),
        { voices: 3, spread: 0.004, air: 0.03 },
      ),
    0.05,
    0.12,
  ],
  horn: [
    165,
    () =>
      chorus(
        165,
        5,
        period(
          shaped(
            165,
            [
              [330, 280, 1],
              [800, 420, 0.45],
            ],
            14,
          ),
        ),
        { voices: 3, spread: 0.003, vib: 0.002 },
      ),
    0.11,
    0.22,
  ],
  men: [
    131,
    () =>
      chorus(
        131,
        6,
        period(
          shaped(131, [
            [430, 150, 1],
            [780, 170, 0.5],
            [2500, 400, 0.12],
          ]),
        ),
        { voices: 7, spread: 0.009, rate: 4.6, air: 0.02 },
      ),
    0.35,
    0.6,
  ],
  women: [
    392,
    () =>
      chorus(
        392,
        6,
        period(
          shaped(392, [
            [620, 260, 1],
            [1150, 240, 0.5],
            [2900, 500, 0.16],
          ]),
        ),
        { voices: 6, spread: 0.007, rate: 5.4, air: 0.03 },
      ),
    0.3,
    0.6,
  ],
  flute: [440, () => chorus(440, 5, period([1, 0.22, 0.13, 0.04, 0.02]), { voices: 1, vib: 0.007, rate: 5, air: 0.07 }), 0.06, 0.12],
  bell: [
    440,
    () =>
      struck(4, [
        [440, 1, 1.1],
        [881, 0.55, 1.6],
        [1214, 0.4, 2.2],
        [1756, 0.24, 3],
        [2510, 0.14, 4.4],
        [221, 0.35, 0.9],
      ]),
    0,
    0.6,
  ],
  glass: [
    880,
    () =>
      struck(3, [
        [880, 1, 1.8],
        [2424, 0.3, 3.4],
        [4750, 0.12, 6],
      ]),
    0,
    0.5,
  ],
  drum: [
    100,
    () =>
      struck(
        1.1,
        [
          [84, 1, 5, 0.6],
          [146, 0.35, 9, 0.3],
        ],
        0.5,
        0.18,
      ),
    0,
    0,
  ],
  war: [
    100,
    () =>
      struck(
        1.8,
        [
          [54, 1, 3.4, 1.1],
          [97, 0.4, 6, 0.6],
        ],
        0.7,
        0.1,
      ),
    0,
    0,
  ],
  tap: [
    100,
    () =>
      struck(
        0.35,
        [
          [310, 0.6, 26, 0.2],
          [540, 0.3, 34],
        ],
        0.8,
        0.5,
      ),
    0,
    0,
  ],
  shake: [100, () => struck(0.16, [], 1, 1), 0, 0],
  anvil: [
    100,
    () =>
      struck(
        1.4,
        [
          [1180, 1, 6],
          [1870, 0.6, 7],
          [2960, 0.5, 10],
          [4410, 0.3, 14],
        ],
        0.5,
        0.9,
      ),
    0,
    0,
  ],
};

const MINOR = [0, 2, 3, 5, 7, 8, 10],
  DORIAN = [0, 2, 3, 5, 7, 9, 10],
  PHRYGIAN = [0, 1, 3, 5, 7, 8, 10],
  FORGE = [0, 1, 4, 5, 7, 8, 10],
  STRANGE = [0, 1, 3, 4, 6, 8, 10];
/** beat: seconds of a step. bar: steps of a bar. Chords by bar; tunes as step:length, r rests.
 * parts: [instrument, what it plays, loudness, heard from this much fighting on, octave] */
const SONGS = {
  // Lastlight: a fire, a lyre, someone humming.
  camp: {
    beat: 0.2,
    bar: 12,
    root: 50,
    scale: DORIAN,
    a: [0, 3, 6, 0, 2, 6, 3, 4],
    b: [5, 2, 3, 0, 5, 2, 4, 4],
    tune: ['4:3 2:3 0:6', '3:3 4:3 5:6', '4:3 3:3 1:6', '2:6 0:6', '4:3 6:3 7:6', '6:3 5:3 3:6', '5:3 4:3 3:3 2:3', '1:9 r:3'],
    other: ['7:6 6:3 5:3', '4:9 r:3', '5:3 4:3 3:3 5:3', '4:12', '7:6 8:3 9:3', '8:3 7:3 4:6', '6:3 5:3 4:3 3:3', '4:9 r:3'],
    arp: '024542024542',
    bass: 'x.....x.....',
    parts: [
      ['lyre', 'arp', 0.3, 0, 1],
      ['bass', 'bass', 0.4, 0, -1],
      ['men', 'chord', 0.12, 0, 0],
      ['flute', 'tune', 0.2, 0, 1],
      ['women', 'second', 0.08, 0, 1],
    ],
    drums: { drum: ['x.....t.....', 0.13, 0] },
  },
  // The wood: a bowed drone, a hunting rhythm.
  wood: {
    beat: 0.155,
    bar: 16,
    root: 45,
    scale: MINOR,
    a: [0, 0, 5, 6, 0, 0, 3, 4],
    b: [0, 6, 5, 0, 0, 6, 3, 4],
    tune: ['4:6 5:2 4:4 2:4', '3:6 2:2 0:8', '5:6 4:2 5:4 7:4', '6:4 4:4 3:8', '4:6 5:2 4:4 2:4', '3:4 2:4 0:4 -1:4', '3:6 4:2 5:4 3:4', '4:12 r:4'],
    other: [
      '7:6 8:2 9:4 7:4',
      '8:4 6:4 4:8',
      '5:4 7:4 9:4 8:4',
      '7:12 r:4',
      '7:6 8:2 9:4 11:4',
      '10:4 9:4 8:4 6:4',
      '5:6 4:2 3:4 2:4',
      '4:4 1:4 0:8',
    ],
    arp: '0.2.4.2.5.4.2.4.',
    bass: 'x..x..x.x..x..x.',
    parts: [
      ['low', 'drone', 0.16, 0, -1],
      ['lyre', 'arp', 0.2, 0, 1],
      ['bow', 'tune', 0.17, 0, 1],
      ['bass', 'bass', 0.42, 0.25, -1],
      ['flute', 'second', 0.11, 0.1, 2],
      ['horn', 'chord', 0.1, 0.6, 0],
    ],
    drums: {
      drum: ['x..x..x.x..x..x.', 0.3, 0.2],
      war: ['x.......x.......', 0.4, 0.55],
      tap: ['..x.x..x..x.x.xx', 0.12, 0.35],
      shake: ['x.x.x.x.x.x.x.x.', 0.05, 0.5],
    },
  },
  // The crypt: voices of the dead and a slow bell.
  crypt: {
    beat: 0.21,
    bar: 16,
    root: 40,
    scale: PHRYGIAN,
    a: [0, 1, 0, 6, 0, 1, 5, 1],
    b: [3, 0, 1, 0, 5, 6, 1, 1],
    tune: ['7:8 4:8', '5:8 4:4 3:4', '4:6 3:2 2:8', '1:8 r:8', '7:4 8:4 9:8', '8:4 7:4 5:8', '7:4 5:4 4:4 2:4', '1:12 r:4'],
    other: ['3:6 4:2 5:8', '4:12 r:4', '5:4 4:4 3:4 1:4', '2:12 r:4', '9:6 8:2 7:8', '8:4 6:4 5:8', '5:4 4:4 3:4 2:4', '1:12 r:4'],
    arp: '0...4...7...4...',
    bass: 'x.......x.x.....',
    parts: [
      ['men', 'chord', 0.24, 0, 0],
      ['bell', 'arp', 0.09, 0, 2],
      ['women', 'tune', 0.15, 0, 1],
      ['low', 'drone', 0.13, 0, 0],
      ['bass', 'bass', 0.42, 0.25, 0],
      ['bow', 'second', 0.1, 0.4, 1],
    ],
    drums: { war: ['x.........x.....', 0.4, 0.15], drum: ['x..x..x.x..x..x.', 0.24, 0.45], tap: ['....x.......x..x', 0.12, 0.3] },
  },
  // The cinder land: hammers and horns.
  cinder: {
    beat: 0.135,
    bar: 16,
    root: 38,
    scale: FORGE,
    a: [0, 0, 1, 0, 0, 0, 6, 1],
    b: [3, 3, 0, 0, 5, 5, 1, 1],
    tune: ['0:6 1:2 2:8', '3:4 2:4 1:4 0:4', '1:6 2:2 3:4 1:4', '2:4 1:4 0:8', '4:6 5:2 4:8', '7:4 5:4 4:4 2:4', '3:4 4:4 5:4 3:4', '1:12 r:4'],
    other: ['7:8 8:4 7:4', '5:4 4:4 3:8', '4:6 5:2 4:4 2:4', '4:12 r:4', '9:6 8:2 7:4 5:4', '7:4 5:4 4:4 5:4', '4:4 3:4 2:4 1:4', '1:8 0:8'],
    arp: '0.0.4.0.5.0.4.2.',
    bass: 'x.xx..x.x.xx..x.',
    parts: [
      ['low', 'riff', 0.2, 0, 0],
      ['horn', 'tune', 0.22, 0, 1],
      ['men', 'chord', 0.13, 0.2, 0],
      ['bass', 'bass', 0.42, 0, 0],
      ['bow', 'second', 0.1, 0.5, 2],
    ],
    drums: {
      war: ['x.....x...x.....', 0.42, 0],
      drum: ['..x.x..xx.x.x..x', 0.24, 0.3],
      anvil: ['....x.......x...', 0.1, 0.1],
      shake: ['x.xxx.xxx.xxx.xx', 0.05, 0.5],
    },
  },
  // The pale heights: glass, wind, and a far voice.
  pale: {
    beat: 0.2,
    bar: 12,
    root: 42,
    scale: MINOR,
    a: [0, 5, 2, 6, 0, 5, 3, 4],
    b: [5, 6, 0, 2, 3, 5, 6, 6],
    tune: ['4:6 7:6', '6:3 5:3 4:6', '2:6 4:3 6:3', '5:3 4:3 1:6', '4:6 7:3 9:3', '8:3 7:3 5:6', '5:3 4:3 3:3 5:3', '4:12'],
    other: ['9:6 7:6', '8:3 9:3 10:6', '11:6 9:3 7:3', '6:9 r:3', '5:3 7:3 10:6', '9:3 7:3 5:6', '6:3 5:3 4:3 3:3', '1:9 r:3'],
    arp: '0.4.7.9.7.4.',
    bass: 'x.....x..x..',
    parts: [
      ['glass', 'arp', 0.13, 0, 2],
      ['women', 'tune', 0.17, 0, 1],
      ['women', 'chord', 0.07, 0, 1],
      ['low', 'drone', 0.14, 0, 0],
      ['bass', 'bass', 0.42, 0.25, 0],
      ['bow', 'second', 0.12, 0.3, 1],
      ['horn', 'chord', 0.1, 0.6, 0],
    ],
    drums: { drum: ['x..x..x.x.x.', 0.26, 0.2], war: ['x.....x.....', 0.38, 0.5], tap: ['..x..x..x.xx', 0.1, 0.4] },
  },
  // Under the last beacon: five beats, and nothing where you expect it.
  void: {
    beat: 0.165,
    bar: 20,
    root: 36,
    scale: STRANGE,
    a: [0, 0, 4, 1, 0, 0, 5, 1],
    b: [3, 1, 4, 0, 3, 1, 5, 5],
    tune: ['0:8 2:4 4:8', '3:8 2:4 1:8', '4:8 5:4 7:8', '6:12 r:8', '7:8 9:4 8:8', '7:8 5:4 4:8', '5:4 4:4 3:4 2:8', '1:16 r:4'],
    other: ['7:4 6:4 7:4 9:8', '8:16 r:4', '4:4 5:4 4:4 2:8', '0:16 r:4', '10:8 9:4 7:8', '8:8 6:4 5:8', '4:8 2:4 1:8', '1:16 r:4'],
    arp: '0...4...7.6...4...3.',
    bass: 'x..x....x...x..x....',
    parts: [
      ['men', 'chord', 0.2, 0, 0],
      ['bell', 'arp', 0.07, 0, 2],
      ['low', 'riff', 0.17, 0.1, 0],
      ['bow', 'tune', 0.16, 0, 1],
      ['women', 'second', 0.1, 0.25, 1],
      ['bass', 'bass', 0.44, 0.2, 0],
      ['horn', 'chord', 0.12, 0.6, 0],
    ],
    drums: {
      war: ['x.......x...x.......', 0.42, 0.1],
      drum: ['x..x..x.x..xx..x..x.', 0.26, 0.35],
      anvil: ['................x...', 0.05, 0],
      tap: ['....x.......x...x.xx', 0.12, 0.45],
    },
  },
};
/** Cuts a tune into [step, length] pairs per bar once. */
for (const s of Object.values(SONGS))
  for (const k of ['tune', 'other'])
    s[k] = s[k].map((b) => {
      let at = 0;
      return b.split(' ').flatMap((n) => {
        const [d, l] = n.split(':'),
          e = { at, d: +d, l: +l };
        at += +l;
        return d === 'r' ? [] : [e];
      });
    });

export class Music {
  constructor(ctx, out, echo) {
    Object.assign(this, { c: ctx, out, echo, heat: 0, step: 0, next: 0, made: {} });
  }
  /** Builds the instruments one after the other, so that nothing stutters. */
  async tune() {
    for (const k in BAND) {
      const d = BAND[k][1](),
        b = this.c.createBuffer(1, d.length, RATE);
      b.copyToChannel(d, 0);
      this.made[k] = b;
      if (!this.quick) await new Promise((r) => setTimeout(r, 30));
    }
    this.ready = true;
  }
  /** Fades the song that plays and begins another one. */
  play(name) {
    if (this.name === name) return;
    const c = this.c,
      t = c.currentTime;
    if (this.deck) {
      const g = this.deck.gain;
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0, t + 1.8);
      const old = [this.deck, this.far];
      setTimeout(() => old.forEach((n) => n.disconnect()), 7000);
    }
    this.name = name;
    this.song = SONGS[name] || SONGS.wood;
    this.deck = c.createGain();
    this.deck.gain.setValueAtTime(0, t);
    this.deck.gain.linearRampToValueAtTime(1, t + 1.5);
    this.deck.connect(this.out);
    this.far = c.createGain();
    this.far.gain.value = 0.5;
    this.deck.connect(this.far).connect(this.echo);
    this.step = 0;
    this.next = t + 0.4;
  }
  note(inst, hz, at, len, g, pan = 0) {
    const [base, , slow, fall] = BAND[inst],
      c = this.c,
      s = c.createBufferSource(),
      a = c.createGain(),
      rate = hz ? hz / base : 1,
      own = this.made[inst].duration / rate,
      end = at + Math.min(own - 0.02, fall ? len + fall : own);
    s.buffer = this.made[inst];
    s.playbackRate.value = rate;
    a.gain.setValueAtTime(slow ? 0 : g, at);
    if (slow) a.gain.linearRampToValueAtTime(g, at + Math.min(slow, len * 0.5));
    if (fall) {
      a.gain.setValueAtTime(g, Math.max(at + Math.min(slow, len * 0.5), end - fall));
      a.gain.linearRampToValueAtTime(0, end);
    }
    let to = this.deck;
    if (pan && c.createStereoPanner) {
      to = c.createStereoPanner();
      to.pan.value = pan;
      to.connect(this.deck);
    }
    s.connect(a).connect(to);
    s.start(at);
    s.stop(end + 0.02);
  }
  /** Writes ahead what will sound until `till`. fight: 0 to 1. */
  run(till, fight, boss) {
    if (!this.ready || !this.song) return;
    const s = this.song,
      now = this.c.currentTime;
    if (this.next < now) this.next = now + 0.05;
    const beat = s.beat * (boss ? 0.86 : 1);
    while (this.next < till) {
      const n = this.step++,
        i = n % s.bar,
        bar = Math.floor(n / s.bar),
        part = Math.floor(bar / 8) % 4, // opening, tune, other tune, tune with a second voice
        b = bar % 8,
        chord = (part === 2 ? s.b : s.a)[b],
        t = this.next + (i % 2 ? beat * 0.04 : 0),
        round = Math.floor(bar / 32),
        hz = (d, o) => 440 * 2 ** ((s.root + s.scale[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + o) - 69) / 12);
      if (i === 0) this.heat += (Math.max(fight, boss ? 1 : 0) - this.heat) * (fight > this.heat ? 0.7 : 0.3);
      const heat = boss ? 1 : this.heat;
      const tune = part === 2 ? s.other : s.tune;
      s.parts.forEach(([inst, what, g, from, o], k) => {
        if (heat < from) return;
        const pan = [0, 0.25, -0.2, 0, 0.35, -0.35, 0.15][k] || 0,
          calm = heat < 0.15;
        if (what === 'chord' && i === 0) {
          // Voices stay near where they were.
          for (const d of [0, 2, 4]) {
            const p = (((chord + d) % 7) + 7) % 7;
            this.note(inst, hz(p, o), t, beat * s.bar * 0.96, g * 0.62, pan + (d - 2) * 0.12);
          }
        } else if (what === 'drone' && i === 0) {
          this.note(inst, hz(b === 7 ? 4 : 0, o), t, beat * s.bar, g, pan);
          if (b % 2 === 0) this.note(inst, hz(4, o), t, beat * s.bar, g * 0.5, pan);
        } else if (what === 'arp' || what === 'riff') {
          const q = s.arp[i];
          if (q !== '.' && q && (what === 'riff' || !calm || part !== 1 || (n + round) % 3))
            this.note(
              inst,
              hz(chord + +q, o),
              t,
              beat * (what === 'riff' ? 1.5 : 6),
              g * (i % (s.bar / 2) ? 0.75 : 1) * (0.88 + Math.random() * 0.2),
              pan,
            );
        } else if (what === 'bass' && s.bass[i] === 'x') {
          this.note(inst, hz(chord > 4 ? chord - 7 : chord, o), t, beat * 4, g * (i ? 0.8 : 1), 0);
        } else if (what === 'tune' && part) {
          for (const e of tune[b]) if (e.at === i) this.note(inst, hz(e.d, o), t, beat * e.l * 0.94, g * (part === 1 && round % 2 ? 0.8 : 1), pan);
        } else if (what === 'second' && (part === 3 || (part === 2 && heat > 0.4))) {
          // A third below or above, whichever is part of the chord.
          for (const e of tune[b])
            if (e.at === i) {
              const m = (x) => (((x - chord) % 7) + 7) % 7,
                d = [e.d - 2, e.d + 2, e.d - 3].find((x) => [0, 2, 4].includes(m(x))) ?? e.d;
              this.note(inst, hz(d, o), t, beat * e.l * 0.94, g, pan);
            }
        }
      });
      for (const k in s.drums) {
        const [pat, g, from] = s.drums[k],
          x = pat[i];
        if (heat < from || x === '.' || !x) continue;
        const fill = b === 7 && i >= s.bar - 4 ? 1.15 : 1;
        this.note(
          k,
          0,
          t,
          1,
          g * fill * (x === 't' ? 0.5 : 1) * (i % 4 ? 0.78 : 1) * (0.9 + Math.random() * 0.2),
          k === 'tap' || k === 'shake' ? 0.3 : 0,
        );
      }
      // Into every new part with a roll of drums.
      if (heat > 0.4 && b === 7 && i >= s.bar - 4 && s.drums.drum) this.note('drum', 0, t, 1, 0.12 + 0.05 * (i - s.bar + 4), -0.2);
      if (boss && i === 0 && b % 4 === 0) this.note('men', hz(chord, -1), t, beat * s.bar * 2, 0.2);
      this.next += beat;
    }
  }
}
