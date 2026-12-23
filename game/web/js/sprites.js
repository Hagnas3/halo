/** Small drawings made of whole pixels: items, skills, runes and frames.
 * Nothing is loaded; each one is drawn once and kept. */
class Pix {
  constructor(w, h = w) {
    this.w = w;
    this.h = h;
    this.d = new Array(w * h).fill(null);
  }
  set(x, y, c) {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c;
    return this;
  }
  get(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.d[y * this.w + x] : null;
  }
  line(x0, y0, x1, y1, c, t = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1) * 2;
    for (let i = 0; i <= n; i++) {
      const x = Math.floor(x0 + ((x1 - x0) * i) / n + 0.5),
        y = Math.floor(y0 + ((y1 - y0) * i) / n + 0.5);
      for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) this.set(x + a, y + b, c);
    }
    return this;
  }
  /** Several connected lines: [x, y, x, y, ...] */
  path(p, c, t) {
    for (let i = 0; i + 3 < p.length; i += 2) this.line(p[i], p[i + 1], p[i + 2], p[i + 3], c, t);
    return this;
  }
  poly(p, c) {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        let on = false;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
          if (p[i + 1] > y + 0.5 !== p[j + 1] > y + 0.5 && x + 0.5 < ((p[j] - p[i]) * (y + 0.5 - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) on = !on;
        if (on) this.set(x, y, c);
      }
    return this;
  }
  /** The same shape on the left and on the right. */
  both(p, c) {
    const m = this.w;
    return this.poly(p, c).poly(
      p.map((v, i) => (i % 2 ? v : m - v)),
      c,
    );
  }
  disc(x, y, r, c) {
    for (let j = Math.floor(y - r); j <= y + r; j++)
      for (let i = Math.floor(x - r); i <= x + r; i++) if (Math.hypot(i - x, j - y) <= r + 0.2) this.set(i, j, c);
    return this;
  }
  hoop(x, y, r, c, t = 1) {
    for (let j = Math.floor(y - r - 1); j <= y + r + 1; j++)
      for (let i = Math.floor(x - r - 1); i <= x + r + 1; i++) {
        const d = Math.hypot(i - x, j - y);
        if (d <= r + 0.3 && d > r - t + 0.3) this.set(i, j, c);
      }
    return this;
  }
  /** Light from the upper left, shade at the lower right, a dark line around it all. */
  finish(edge = '#0a0809') {
    const o = [...this.d];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const c = this.get(x, y),
          i = y * this.w + x;
        if (c) {
          const lit = !this.get(x - 1, y) || !this.get(x, y - 1),
            dim = !this.get(x + 1, y) || !this.get(x, y + 1);
          o[i] = lit && !dim ? mix(c, '#ffffff', 0.32) : dim && !lit ? mix(c, '#05030a', 0.42) : c;
        } else if (edge && (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1))) o[i] = edge;
      }
    this.d = o;
    return this;
  }
  canvas() {
    const c = document.createElement('canvas');
    c.width = this.w;
    c.height = this.h;
    const g = c.getContext('2d');
    this.d.forEach((v, i) => {
      if (!v) return;
      g.fillStyle = v;
      g.fillRect(i % this.w, Math.floor(i / this.w), 1, 1);
    });
    return c;
  }
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mix = (a, b, k) => {
  const x = rgb(a),
    y = rgb(b);
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v + (y[i] - v) * k)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
};
const made = new Map();
const keep = (key, fn) => {
  if (!made.has(key)) made.set(key, fn());
  return made.get(key);
};
const url = (key, cv) => keep('url:' + key, () => cv().toDataURL());

// Runes ----------------------------------------------------------------------------
/** The elder futhark as strokes on a field 5 wide and 9 high, with what each one stands for. */
export const RUNES = {
  fehu: ['wealth', [1, 0, 1, 8], [1, 3, 4, 0], [1, 6, 4, 3]],
  uruz: ['strength', [0, 0, 0, 8], [0, 0, 4, 3, 4, 8]],
  thurisaz: ['the thorn', [1, 0, 1, 8], [1, 2, 4, 4, 1, 6]],
  ansuz: ['the word', [1, 0, 1, 8], [1, 0, 4, 3], [1, 3, 4, 6]],
  raido: ['the road', [0, 0, 0, 8], [0, 0, 3, 2, 0, 4, 4, 8]],
  kenaz: ['the torch', [3, 1, 0, 4, 3, 7]],
  gebo: ['the gift', [0, 1, 4, 7], [4, 1, 0, 7]],
  wunjo: ['joy', [1, 0, 1, 8], [1, 0, 4, 2, 1, 5]],
  hagalaz: ['hail', [0, 0, 0, 8], [4, 0, 4, 8], [0, 3, 4, 5]],
  nauthiz: ['need', [2, 0, 2, 8], [0, 3, 4, 5]],
  isa: ['ice', [2, 0, 2, 8]],
  jera: ['the harvest', [2, 0, 0, 2, 2, 4], [2, 4, 4, 6, 2, 8]],
  eihwaz: ['the yew', [2, 0, 2, 8], [2, 0, 4, 2], [2, 8, 0, 6]],
  perthro: ['fate', [0, 0, 0, 8], [0, 0, 2, 2, 4, 0], [0, 8, 2, 6, 4, 8]],
  algiz: ['protection', [2, 0, 2, 8], [0, 1, 2, 4, 4, 1]],
  sowilo: ['the sun', [3, 0, 0, 3, 4, 5, 1, 8]],
  tiwaz: ['victory', [2, 0, 2, 8], [0, 2, 2, 0, 4, 2]],
  berkano: ['growth', [0, 0, 0, 8], [0, 0, 3, 2, 0, 4, 3, 6, 0, 8]],
  ehwaz: ['the horse', [0, 0, 0, 8], [4, 0, 4, 8], [0, 0, 2, 2, 4, 0]],
  mannaz: ['mankind', [0, 0, 0, 8], [4, 0, 4, 8], [0, 0, 4, 4], [4, 0, 0, 4]],
  laguz: ['water', [1, 0, 1, 8], [1, 0, 4, 3]],
  ingwaz: ['the seed', [2, 1, 4, 4, 2, 7, 0, 4, 2, 1]],
  othala: ['the ancestors', [2, 0, 4, 2, 0, 6, 0, 8], [2, 0, 0, 2, 4, 6, 4, 8]],
  dagaz: ['daybreak', [0, 0, 0, 8], [4, 0, 4, 8], [0, 1, 4, 7], [4, 1, 0, 7]],
};
const NAMES = Object.keys(RUNES);
const carve = (p, rune, x, y, c, k = 1, t = 1) => {
  for (const s of RUNES[rune].slice(1))
    p.path(
      s.map((v, i) => (i % 2 ? y : x) + v * k),
      c,
      t,
    );
};
/** A row of runes, for the line under a heading. */
export const band = (seed, n, c) =>
  url(`band${seed}:${n}:${c}`, () => {
    const p = new Pix(n * 9 + 2, 11);
    for (let i = 0; i < n; i++) carve(p, NAMES[(seed + i * 7) % NAMES.length], 2 + i * 9, 1, c);
    return p.canvas();
  });

// Skills ---------------------------------------------------------------------------
/** Signs carved with straight strokes, as a knife leaves them in wood. "+" is the bright part. */
const SIGN = {
  cleave: ['5,20 17,4', '+9,4 13,2 20,9 18,13 9,4'],
  faultline: ['12,1 9,6 14,9 8,14 13,17 11,22', '+9,6 3,9', '+14,9 20,7', '+8,14 3,18', '+13,17 20,20'],
  bullrush: ['3,6 8,11 15,11 20,6', '8,11 8,18 12,22 15,18 15,11', '+3,6 3,2', '+20,6 20,2', '10,15 13,15'],
  roar: ['4,3 4,20 11,16', '4,3 11,8 11,16', '+14,8 17,12 14,16', '+18,4 22,12 18,20'],
  magmaheart: ['12,21 3,11 3,6 7,3 12,8 17,3 21,6 21,11 12,21', '+12,8 9,13 14,13 11,18'],
  titanfall: ['5,3 19,3 19,10 5,10 5,3', '12,10 12,18', '+2,21 7,18 12,21 17,18 22,21', '+9,6 15,6'],
  quickshot: ['3,20 18,5', '+12,4 19,4 19,11', '3,15 8,15 8,20'],
  splitwind: ['12,21 12,3', '+9,6 12,3 15,6', '12,17 4,8', '+4,13 4,8 9,8', '12,17 20,8', '+20,13 20,8 15,8'],
  rimesnare: ['12,2 12,22', '3,7 21,17', '21,7 3,17', '+9,3 12,6 15,3', '+9,21 12,18 15,21', '+3,11 6,9 4,5', '+21,11 18,9 20,5'],
  stormpin: ['+14,1 7,12 13,12 9,22', '18,4 21,8', '3,14 6,18'],
  shadowstep: ['7,2 4,5 7,8 10,5 7,2', '7,8 7,15 3,21', '7,15 10,21', '+17,2 14,5 17,8 20,5 17,2', '+17,8 17,15 14,21', '+17,15 21,21'],
  starfall: ['3,2 8,12', '10,2 15,12', '17,2 21,10', '+5,12 8,12 8,9', '+12,12 15,12 15,9', '+3,20 8,17 13,20 18,17 22,20'],
  emberbolt: ['12,22 5,16 8,9 12,2 14,8 19,13 17,18 12,22', '+12,18 10,15 13,11'],
  emberorb: [
    '12,6 18,12 12,18 6,12 12,6',
    '+12,1 12,3',
    '+12,21 12,23',
    '+1,12 3,12',
    '+21,12 23,12',
    '+4,4 6,6',
    '+18,18 20,20',
    '+20,4 18,6',
    '+4,20 6,18',
  ],
  rimering: [
    '12,8 16,12 12,16 8,12 12,8',
    '+12,1 12,5 9,2',
    '+12,5 15,2',
    '+12,19 12,23',
    '+1,12 5,12',
    '+19,12 23,12',
    '4,4 7,7',
    '20,20 17,17',
    '20,4 17,7',
    '4,20 7,17',
  ],
  arcstorm: ['+2,5 9,9 6,14 14,11 12,18 22,20', '9,9 16,4', '14,11 21,9', '6,14 3,20'],
  cinderstep: ['5,21 3,15 7,7 11,14 9,21', '+13,12 21,12', '+17,8 21,12 17,16'],
  fallingsun: ['15,10 20,15 15,20 10,15 15,10', '+10,10 3,3', '+15,7 11,1', '+7,15 1,11'],
  soulbolt: ['6,4 18,4 20,9 17,14 17,19 7,19 7,14 4,9 6,4', '+8,9 10,11', '+16,9 14,11', '10,19 10,16', '14,19 14,16'],
  raise: ['6,22 6,12 3,7', '9,12 8,3', '12,12 12,1', '15,12 16,3', '6,12 18,12 18,18 15,22', '+18,14 22,10'],
  corpsebloom: [
    '12,9 15,12 12,15 9,12 12,9',
    '+12,6 9,3 12,1 15,3 12,6',
    '+6,12 3,9 1,12 3,15 6,12',
    '+18,12 21,9 23,12 21,15 18,12',
    '+12,18 9,21 12,23 15,21 12,18',
  ],
  bonegarden: ['4,21 4,10 8,3', '9,21 9,9 11,2', '15,21 15,9 13,2', '20,21 20,10 16,3', '+2,16 22,16'],
  soulleash: ['+3,4 8,4 8,9 3,9 3,4', '8,9 11,12 13,11 16,15', '+16,15 21,15 21,20 16,20 16,15', '11,7 14,5', '9,17 12,19'],
  hollowstar: ['12,2 22,12 12,22 2,12 12,2', '+12,7 17,12 12,17 7,12 12,7', '12,11 12,12'],
  weapon: ['4,20 17,7', '+14,4 20,10'],
  bag: ['5,9 19,9 21,21 3,21 5,9', '+8,9 8,4 16,4 16,9'],
};
export const signs = Object.keys(SIGN);
const sign = (id, c) =>
  keep(`sign:${id}:${c}`, () => {
    const p = new Pix(26);
    for (const s of SIGN[id] || SIGN.weapon) {
      const hi = s[0] === '+';
      p.path(s.replace('+', '').split(/[ ,]/).map(Number), hi ? mix(c, '#ffffff', 0.5) : c, 2);
    }
    for (let y = 25; y >= 0; y--)
      for (let x = 25; x >= 0; x--) if (!p.get(x, y) && p.get(x, y - 1) && p.get(x, y - 1) !== '#0a0809') p.set(x, y, '#0a0809');
    return p.canvas();
  });

// Items ----------------------------------------------------------------------------
const METAL = [
    ['#8a5c3a', '#5c4030', '#b08a5c'],
    ['#8e97a3', '#5a4636', '#c9ced4'],
    ['#b98a3e', '#6a3c26', '#f0cf7a'],
    ['#6fa6c9', '#3c4c66', '#d6f2ff'],
    ['#6a4f9c', '#2c2440', '#ffb65c'],
  ],
  ELEMENT = {
    fire: '#ff7a30',
    cold: '#7ad0ff',
    light: '#a8b4ff',
    shadow: '#b070ff',
    phys: '#e8d8c0',
    minion: '#90e0b0',
    life: '#e04848',
    mana: '#4a80ff',
    ward: '#ffe08a',
    crit: '#fff080',
    move: '#80e890',
  };
const UNIQUE = {
  antler: ['#6e4a2c', '#2c1e14', '#d8c8a0'],
  hoof: ['#5a3c26', '#2a1c12', '#c8a878'],
  hymn: ['#4f8f78', '#1c3830', '#9affd0'],
  jaw: ['#d8ccac', '#5c5440', '#60ffb0'],
  core: ['#8c3418', '#30140c', '#ffb040'],
  grip: ['#4c4a50', '#28201c', '#ff7a24'],
  veil: ['#a8c8e0', '#4c6484', '#ffffff'],
  vow: ['#c0d8ec', '#5c7894', '#ff5c6c'],
  dawn: ['#ffc850', '#a05c18', '#fff4c0'],
  dusk: ['#3a2c5c', '#181024', '#ffb84a'],
};
const hash = (s) => {
  let a = [...String(s)].reduce((x, c) => Math.imul(x ^ c.charCodeAt(0), 0x01000193) >>> 0, 0x811c9dc5);
  a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d) >>> 0;
  return (a ^ (a >>> 13)) >>> 0;
};

const DRAW = {
  // m: metal, w: wood or cloth, h: highlight, e: gem; t: tier 0 to 4; v: which of a few variations
  warden(p, { m, w, h, e, t, v }) {
    p.line(3, 20, 14, 9, w, 2).line(4, 18, 6, 20, h);
    if (t === 0) p.poly([10, 5, 15, 2, 22, 9, 18, 14], m);
    if (t === 1) p.poly([9, 7, 12, 3, 17, 3, 21, 7, 21, 12, 17, 15], m).line(12, 6, 18, 12, h);
    if (t === 2) p.poly([7, 5, 14, 2, 18, 3, 22, 10, 20, 12, 18, 11, 16, 15, 12, 11, 11, 7], m).line(9, 5, 15, 4, h);
    if (t === 3) p.poly([9, 6, 14, 3, 21, 10, 18, 15], m).line(9, 5, 6, 2, h).line(14, 3, 14, 0, h).line(21, 10, 23, 9, h).line(18, 15, 20, 18, h);
    if (t === 4) p.poly([8, 7, 13, 1, 23, 10, 17, 16], m).disc(15.5, 8.5, 3, e).disc(15.5, 8.5, 1, '#fff4d0');
    else p.set(15, 8, e).set(16, 8, e).set(15, 9, e).set(16, 9, e);
    if (v) p.line(6, 17, 8, 15, h);
  },
  stalker(p, { m, w, h, e, t, v }) {
    p.line(4, 4, 19, 19, t > 2 ? e : '#d8d0c0');
    const c = t > 0 ? m : w;
    p.path(t === 2 ? [3, 2, 5, 5, 13, 6, 17, 10, 18, 18, 21, 20] : [4, 3, 11, 4, 17, 8, 19, 12, 20, 19], c, 2);
    p.line(14, 7, 17, 10, h, 2);
    if (t > 1) p.line(3, 3, 1, 6, h).line(20, 20, 17, 22, h);
    if (t === 3) p.set(9, 3, e).set(12, 3, e).set(20, 13, e).set(20, 16, e);
    if (t === 4) p.disc(16, 7, 3.4, m).disc(16, 7, 2, '#120a18').hoop(16, 7, 3.4, e);
    if (v) p.line(8, 16, 14, 10, h).line(8, 16, 8, 14, e).line(8, 16, 10, 16, e);
  },
  cinder(p, { m, w, h, e, t, v }) {
    p.line(4, 20, 15, 9, w, 2);
    if (t === 0) p.disc(16, 7, 3, m).disc(16, 7, 1.4, e);
    if (t === 1) p.line(14, 9, 14, 3, m, 2).line(14, 9, 20, 9, m, 2).disc(18, 5, 2.4, e);
    if (t === 2) p.path([15, 9, 13, 5, 15, 2, 19, 2, 21, 5, 20, 8, 17, 8], m, 2).disc(17, 5, 1, e);
    if (t === 3) p.poly([13, 8, 14, 3, 17, 5, 19, 1, 20, 6, 23, 7, 17, 12], m).disc(17, 7, 1.6, e);
    if (t === 4) p.hoop(16.5, 6.5, 5, m, 2).disc(16.5, 6.5, 1.5, e).set(16, 1, h).set(22, 6, h);
    p.line(8, 15, 10, 17, h);
    if (v) p.line(6, 17, 8, 19, e);
  },
  grave(p, { m, w, h, e, t, v }) {
    p.line(5, 21, 15, 4, w, 2);
    if (t === 0) p.path([15, 5, 20, 7, 21, 12, 18, 16], m, 2);
    if (t === 1) p.poly([14, 2, 20, 4, 23, 10, 22, 16, 19, 9, 13, 6], m).line(14, 3, 20, 5, h);
    if (t === 2) p.path([14, 3, 19, 3, 21, 7, 19, 11, 16, 10], m, 2).set(16, 9, h);
    if (t === 3) p.poly([14, 2, 21, 4, 23, 12, 19, 8, 13, 6], m).poly([14, 4, 7, 2, 3, 8, 8, 6, 13, 7], m);
    if (t === 4) p.poly([13, 1, 21, 3, 23, 9, 21, 18, 18, 9, 12, 7], m).line(15, 3, 21, 7, e).line(21, 7, 21, 14, e);
    p.set(14, 6, e).set(15, 6, e);
    if (v) p.line(7, 15, 10, 17, h).line(9, 12, 11, 13, h);
  },
  helm(p, { m, w, h, e, t, v }) {
    if (t === 0) p.both([12, 2, 5, 6, 3, 14, 5, 21, 12, 21], w).both([12, 8, 8, 10, 8, 18, 12, 19], '#120c0a').line(6, 6, 9, 4, h);
    else {
      p.both([12, 3, 6, 5, 4, 11, 4, 18, 8, 21, 10, 21, 10, 13, 12, 13], m).both([10, 12, 7, 11, 6, 14, 10, 15], '#120c0a');
      p.line(11, 3, 11, 16, h, 2);
    }
    if (t === 1 && v) p.line(5, 9, 18, 9, w, 2);
    if (t === 2) p.path([5, 8, 1, 6, 1, 1], h, 2).path([17, 8, 21, 6, 21, 1], h, 2);
    if (t === 3) p.line(7, 4, 5, 0, h).line(16, 4, 18, 0, h).line(11, 3, 11, 0, h, 2);
    if (t === 4) for (let i = 0; i < 4; i++) p.line(4 + i * 5, 6, 4 + i * 5, i % 3 ? 0 : 2, h, 1);
    if (t) p.set(11, 6, e).set(12, 6, e).set(11, 7, e).set(12, 7, e);
  },
  chest(p, { m, w, h, e, t, v }) {
    const c = t === 0 || t === 3 ? w : m;
    p.both([12, 5, 9, 2, 5, 3, 1, 8, 4, 12, 6, 10, 6, 22, 12, 22], c);
    if (t === 0) p.line(8, 12, 10, 14, h).line(10, 12, 8, 14, h).line(14, 16, 16, 18, h);
    if (t === 1) for (let y = 8; y < 20; y += 2) for (let x = 7 + (y % 4 ? 1 : 0); x < 17; x += 2) p.set(x, y, h);
    if (t === 2) for (let y = 9; y < 21; y += 3) p.line(6, y, 17, y, w);
    if (t === 3) p.line(11, 5, 11, 21, h, 2).line(7, 21, 16, 21, m).line(3, 9, 5, 11, m);
    if (t === 4) p.both([12, 7, 7, 9, 8, 16, 12, 19], w).hoop(11.5, 12.5, 3, e);
    p.line(6, 18, 17, 18, t === 2 ? h : w);
    if (t !== 4) p.set(11, 18, e).set(12, 18, e);
    if (v) p.line(8, 3, 11, 6, h).line(15, 3, 12, 6, h);
  },
  gloves(p, { m, w, h, e, t, v }) {
    p.poly(
      [7, 23, 6, 14, 2, 10, 4, 8, 8, 11, 8, 4, 10, 3, 11, 9, 11, 2, 13, 2, 14, 9, 15, 3, 17, 4, 17, 10, 19, 6, 21, 7, 19, 15, 17, 18, 17, 23],
      t ? m : w,
    );
    p.line(7, 19, 16, 19, t ? w : h, 2);
    if (t > 1) p.set(9, 9, h).set(12, 9, h).set(15, 9, h).set(18, 10, h);
    if (t > 2) p.line(5, 18, 7, 16, h).line(18, 18, 17, 16, h);
    if (t) p.disc(12, 14, 1.2, e);
    if (v) p.line(7, 21, 16, 21, h);
  },
  boots(p, { m, w, h, e, t, v }) {
    p.poly([6, 2, 14, 2, 14, 13, 20, 16, 22, 20, 22, 22, 5, 22, 5, 17, 7, 13], t === 0 || t === 3 ? w : m);
    p.line(5, 21, 21, 21, '#2a1e18').line(6, 5, 13, 5, h);
    if (t === 1) p.line(8, 8, 12, 10, h).line(8, 10, 12, 12, h);
    if (t === 2) p.line(10, 3, 10, 15, h).line(15, 15, 19, 18, h);
    if (t === 3) p.line(6, 2, 13, 2, '#f4faff', 2).line(7, 20, 5, 23, h).line(20, 20, 22, 23, h);
    if (t === 4) p.line(5, 12, 1, 7, h).line(5, 14, 1, 11, h);
    p.set(10, 8, e).set(11, 8, e).set(10, 9, e);
    if (v) p.line(7, 16, 13, 16, h);
  },
  amulet(p, { m, w, h, e, t, v }) {
    p.path([4, 2, 4, 6, 7, 11, 11, 13], t ? h : w).path([19, 2, 19, 6, 16, 11, 12, 13], t ? h : w);
    if (t === 0) p.poly([8, 13, 16, 13, 16, 22, 8, 22], m).disc(11.5, 17, 1.5, e);
    if (t === 1) p.both([12, 13, 6, 17, 12, 22], m).disc(11.5, 17, 2, e).set(11, 17, '#0c0808');
    if (t === 2) p.both([12, 12, 7, 18, 9, 22, 12, 23], e).set(10, 17, '#fff0d0');
    if (t === 3) p.disc(11.5, 17.5, 4.8, m).disc(13.5, 16.5, 3.4, null).set(13, 17, e);
    if (t === 4) p.disc(11.5, 17.5, 3, e).line(11, 11, 11, 23, h, 2).line(5, 17, 18, 17, h, 2).disc(11.5, 17.5, 2, '#fff4d0');
    if (v) p.set(6, 9, e).set(17, 9, e);
  },
  ring(p, { m, h, e, t, v }) {
    p.hoop(11.5, 14.5, 7, m, 2);
    if (t === 0) p.line(9, 7, 14, 7, h);
    if (t === 1) p.poly([9, 4, 15, 4, 14, 9, 10, 9], m).set(11, 6, e).set(12, 6, e);
    if (t === 2) p.both([12, 1, 8, 4, 10, 9, 12, 9], e);
    if (t === 3) p.disc(11.5, 5, 3.4, e).set(10, 4, '#ffffff');
    if (t === 4) p.both([12, 0, 7, 3, 7, 7, 12, 10], h).both([12, 2, 9, 4, 9, 6, 12, 8], '#160c20').set(11, 5, e).set(12, 5, e);
    if (v) p.set(5, 14, h).set(18, 14, h).set(11, 21, h);
  },
};
/** Every item has its own look: its kind and rank give the shape, its strongest property the
 * stone, and its own number the colours and small details. */
const paint = (it) =>
  keep('item:' + it.id, () => {
    const n = hash(it.id),
      t = Math.min(4, Math.max(0, Math.floor((it.il - 1) / 7))),
      best = Object.keys(it.mods || {}).find((k) => ELEMENT[k.replace(/R$|P$|M$/, '')]),
      u = UNIQUE[it.u],
      [m, w, h] = u || METAL[t],
      e = u ? u[2] : ELEMENT[best?.replace(/R$|P$|M$/, '')] || ['#c03838', '#3c78c0', '#48a058', '#c8a040', '#8a58b8'][n % 5],
      tone = ['#ffffff', '#402010', '#103848', '#4c1c3c', '#203c18'][(n >>> 3) % 5],
      k = u ? 0 : 0.08 + ((n >>> 6) % 5) * 0.06,
      p = new Pix(24);
    DRAW[it.slot === 'weapon' ? it.cls : it.slot](p, {
      m: mix(m, tone, k),
      w: mix(w, tone, k * 0.8),
      h,
      e,
      t: u ? 4 - (n % 2) * 2 : t,
      v: (n >>> 9) % 2,
    });
    if (u) UNIQUE_MARK(p, u[2]);
    p.finish();
    return p.canvas();
  });
const UNIQUE_MARK = (p, c) => {
  for (const [x, y] of [
    [2, 2],
    [21, 21],
    [2, 21],
  ])
    if (!p.get(x, y)) p.set(x, y, c);
};
export const itemCanvas = paint;
export const itemIcon = (it) => `<img class="ico item" alt="" draggable="false" src="${url('item:' + it.id, () => paint(it))}">`;
/** The faint shape in an empty place. */
export const emptyIcon = (slot, cls) => {
  const key = 'none:' + slot + cls;
  return `<img class="ico item none" alt="" draggable="false" src="${url(key, () => {
    const p = new Pix(24);
    const c = '#3a3632';
    DRAW[slot === 'weapon' ? cls : slot](p, { m: c, w: c, h: c, e: c, t: 1, v: 0 });
    return p.canvas();
  })}">`;
};
export const icon = (id, c = '#f1e6cc') => `<img class="ico" alt="" draggable="false" src="${url(`sign:${id}:${c}`, () => sign(id, c))}">`;
export const signCanvas = sign;

// Stones of the skill tree ------------------------------------------------------------
/** o: size, rune(s) or sign, look: 0 cold, 1 within reach, 2 learned */
export const stone = (kind, what, hue, look) =>
  keep(`stone:${kind}:${what}:${hue}:${look}`, () => {
    const S = { small: 17, mut: 21, big: 27, key: 33, skill: 35, start: 41 }[kind],
      p = new Pix(S),
      n = hash(what + kind),
      c = (S - 1) / 2,
      base = look === 2 ? mix('#3a3430', hue, 0.2) : look ? '#46423e' : '#2b292b',
      cut = look === 2 ? mix(hue, '#ffffff', 0.35) : look ? '#a89c84' : '#6c675f',
      e = S - 2;
    if (kind === 'small') p.poly([3 + (n % 2), 1, e - 2, 1, e, 5, e - (n % 3 ? 0 : 1), e - 2, e - 3, e, 3, e, 1, e - 3, 1, 4], base);
    else if (kind === 'mut') p.poly([c, 0, S, c, c + 1, S, 0, c + 1], base);
    else if (kind === 'big') p.poly([7, 1, S - 7, 1, S - 1, 7, S - 1, S - 7, S - 7, S - 1, 7, S - 1, 1, S - 7, 1, 7], base);
    else if (kind === 'key') p.poly([c + 0.5, 0, S - 8, 7, S, c + 0.5, S - 8, S - 8, c + 0.5, S, 8, S - 8, 0, c + 0.5, 8, 7], base);
    else p.disc(c, c, c - 1, base);
    p.finish('#060507');
    if (kind === 'skill' || kind === 'start') {
      // Runes stand around the sign.
      p.hoop(c, c, c - 1.5, look === 2 ? hue : mix(base, '#ffffff', 0.14));
    }
    if (kind === 'big' || kind === 'key') {
      const l = kind === 'big' ? [5, 5, S - 6, 5, S - 6, S - 6, 5, S - 6, 5, 5] : [c, 5, S - 6, c, c, S - 6, 5, c, c, 5];
      p.path(l, look === 2 ? mix(hue, '#000000', 0.25) : mix(base, '#000000', 0.35));
    }
    const cv = p.canvas(),
      g = cv.getContext('2d');
    if (RUNES[what.split('+')[0]]) {
      const l = what.split('+'),
        q = new Pix(S);
      l.forEach((r, i) =>
        kind === 'key'
          ? carve(q, r, Math.round(c - 4), Math.round(c - 8), cut, 2, 2)
          : carve(q, r, Math.round(c - 2 + (l.length > 1 ? (i ? 3 : -3) : 0)), Math.round(c - 4), cut),
      );
      const dark = new Pix(S);
      q.d.forEach((v, i) => v && dark.set((i % S) + 1, Math.floor(i / S) + 1, '#0c0a0b'));
      g.drawImage(dark.canvas(), 0, 0);
      g.drawImage(q.canvas(), 0, 0);
    } else g.drawImage(sign(what, cut), Math.round(c - 12), Math.round(c - 12));
    return cv;
  });
export const runeCanvas = (rune, c) =>
  keep(`rune:${rune}:${c}`, () => {
    const p = new Pix(7, 11);
    carve(p, rune, 1, 1, c);
    return p.canvas();
  });
export const runeAt = (i) => NAMES[((i % NAMES.length) + NAMES.length) % NAMES.length];

// On the screen while playing -----------------------------------------------------------
/** The bowl that holds life or mana, 50 by 50, without what is in it. */
export const bowl = () =>
  keep('bowl', () => {
    const p = new Pix(54);
    p.hoop(26.5, 26.5, 25, '#8d7443', 3);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      p.disc(26.5 + Math.cos(a) * 23.6, 26.5 + Math.sin(a) * 23.6, 1.6, '#d0a95c');
    }
    p.finish();
    return p.canvas();
  });
export const flask = (c, full) =>
  keep(`flask:${c}:${full}`, () => {
    const p = new Pix(10, 13);
    p.poly([4, 1, 6, 1, 6, 4, 9, 7, 9, 11, 7, 12, 3, 12, 1, 11, 1, 7, 4, 4], full ? c : '#26211d').line(4, 1, 5, 1, '#a08050');
    if (full) p.set(3, 8, '#ffffff');
    p.finish();
    return p.canvas();
  });

// Frames ---------------------------------------------------------------------------
/** Carved borders for windows and buttons, handed to the style sheet. */
export function frames() {
  const box = (S, o) => {
      const p = new Pix(S),
        e = S - 1;
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          const d = Math.min(x, y, e - x, e - y);
          const near = Math.min(x, e - x) + Math.min(y, e - y);
          if (near < (o.cut ?? 1)) continue;
          const up = Math.min(x, y) <= Math.min(e - x, e - y);
          p.set(x, y, d >= o.rows.length ? o.fill : Array.isArray(o.rows[d]) ? o.rows[d][up ? 0 : 1] : o.rows[d]);
        }
      o.more?.(p, e);
      return p.canvas().toDataURL();
    },
    s = document.documentElement.style,
    put = (k, v) => s.setProperty('--' + k, `url(${v})`);
  put(
    'frame',
    box(33, {
      cut: 2,
      fill: '#14110f',
      rows: ['#070506', ['#7a6244', '#33271c'], '#4a3a29', ['#2c2219', '#5c4832'], '#0b0908', '#8d7443', '#0b0908'],
      more: (p, e) => {
        // A knot in every corner.
        const k = [
          '..gggg....',
          '.g....g...',
          'g..gggggg.',
          'g.g.gg...g',
          'g.gg..g..g',
          'g.g.gg...g',
          '.ggg..g.g.',
          '..g.g..g..',
          '..g..gg...',
          '...gg.....',
        ];
        for (const [fx, fy] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ])
          for (let y = 0; y < 10; y++)
            for (let x = 0; x < 10; x++) p.set(fx ? e - x - 1 : x + 1, fy ? e - y - 1 : y + 1, k[y][x] === 'g' ? '#d0a95c' : '#1a1410');
      },
    }),
  );
  const btn = (k, a, b, c, d) => put(k, box(12, { cut: 1, fill: c, rows: ['#070506', [a, b], [c, c]], more: d }));
  btn('btn', '#6c5a44', '#2a211a', '#241d18');
  btn('btn-hot', '#d0a95c', '#5c4526', '#352a20');
  btn('btn-main', '#ffe0a0', '#8a4f14', '#e0983c');
  btn('btn-main-hot', '#fff0c8', '#a8641c', '#f4b050');
  btn('cell', '#050405', '#4a3f33', '#171412');
}
