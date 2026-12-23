import { GEMS, gemOf, greatRunes, styleOf, tierOf } from './gear.js';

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
  redrite: ['12,2 18,11 18,16 15,20 9,20 6,16 6,11 12,2', '+12,9 12,17', '+9,13 15,13', '1,22 5,22', '19,22 23,22'],
  gungnir: ['3,21 16,8', '+15,3 21,3 21,9 15,9 15,3', '+3,14 6,17', '+7,21 10,21', '5,8 9,4'],
  axedance: ['5,20 12,8', '+8,4 16,6 13,12 8,4', '19,4 12,16', '+16,20 8,18 11,12 16,20'],
  wolves: ['3,3 7,9 17,9 21,3', '3,3 4,13 9,18 12,22 15,18 20,13 21,3', '+8,12 10,13', '+16,12 14,13', '11,18 13,18'],
  lances: ['12,22 12,6', '+9,8 12,1 15,8', '5,22 5,12', '+3,13 5,7 7,13', '19,22 19,12', '+17,13 19,7 21,13'],
  blizzard: ['+12,3 12,13', '+7,5 17,11', '+17,5 7,11', '3,17 9,15 15,18 21,16', '6,21 11,20 17,22'],
  hex: ['2,12 8,6 16,6 22,12 16,18 8,18 2,12', '+12,9 15,12 12,15 9,12 12,9', '12,1 12,4', '12,20 12,23'],
  serpent: ['20,21 8,21 4,17 8,13 15,13 18,10 15,6 9,6', '+9,6 5,3', '+9,6 4,8', '+13,4 13,4'],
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
    ['#8b7868', '#5c4030', '#b8a48c'],
    ['#8e97a3', '#5a4636', '#d4dae0'],
    ['#b98a3e', '#6a3c26', '#f0cf7a'],
    ['#6fa6c9', '#3c4c66', '#d6f2ff'],
    ['#6a4f9c', '#2c2440', '#ffb65c'],
  ],
  CLOTH = [
    ['#6e6a72', '#4a464e', '#98949c'],
    ['#2f6e74', '#1c4448', '#7ed0c8'],
    ['#9c3426', '#5a1c18', '#ffae58'],
    ['#7e9cd0', '#46588c', '#f0f6ff'],
    ['#3c2c70', '#221840', '#c48cff'],
  ],
  LEATHER = [
    ['#8a6242', '#5c4030', '#b4906a'],
    ['#6c5a48', '#463828', '#a8a49c'],
    ['#7c4428', '#4c2818', '#d8a868'],
    ['#b8b4ac', '#6c5c50', '#f6f8fa'],
    ['#38304a', '#201a2c', '#8cf09c'],
  ],
  GOLD = '#f0c04c',
  PALETTE = { steel: METAL, rune: CLOTH, hide: LEATHER },
  ELEMENT = {
    fire: '#ff7a30',
    cold: '#7ad0ff',
    light: '#a8b4ff',
    shadow: '#b070ff',
    phys: '#ff9a5c',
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
/** A stone in its setting; larger on better things. */
const jewel = (p, x, y, e, r) => {
  if (r > 1) p.disc(x + 0.5, y + 0.5, 2, GOLD);
  if (r)
    p.set(x, y, e)
      .set(x + 1, y, e)
      .set(x, y + 1, e)
      .set(x + 1, y + 1, e);
  if (r > 1) p.set(x, y, '#ffffff');
};
/** Each kind of thing in its three makes.
 * m: main colour, w: wood, straps or lining, h: highlight, e: gem; t: tier 0 to 4;
 * r: rarity 0 to 3; v: which of two variations. */
const DRAW = {
  warden: {
    steel(p, { m, w, h, e, t, r, v }) {
      p.line(3, 20, 14, 9, w, 2);
      if (t === 0) p.poly([10, 5, 15, 2, 22, 9, 18, 14], m);
      else if (t < 3) p.poly([8, 6, 13, 2, 18, 3, 22, 8, 21, 13, 17, 16], m).line(11, 5, 18, 13, h);
      else p.poly([8, 7, 13, 1, 23, 10, 17, 16], m).line(10, 6, 18, 14, h);
      if (r > 1) p.line(9, 5, 6, 2, h, 2).line(18, 15, 21, 18, h, 2).line(14, 2, 15, 0, GOLD).line(22, 9, 23, 7, GOLD);
      if (v || r > 1) p.line(6, 17, 8, 19, r > 1 ? GOLD : h).line(9, 14, 11, 16, r > 1 ? GOLD : h);
      jewel(p, 15, 8, e, r);
    },
    rune(p, { m, w, h, e, t, r, v }) {
      p.line(3, 20, 14, 9, w, 2);
      p.poly([8, 8, 9, 4, 14, 1, 20, 3, 23, 9, 21, 15, 16, 16], mix('#6a6670', m, 0.45));
      p.line(12, 5, 16, 12, r ? e : h)
        .line(16, 12, 19, 7, r ? e : h)
        .line(12, 5, 19, 7, r ? e : h);
      if (t > 2) p.set(6, 3, e).set(4, 5, e).set(21, 18, e).set(23, 17, e);
      if (r > 1) p.hoop(15, 8, 8, GOLD).disc(15.5, 8.5, 2, e).set(15, 8, '#ffffff');
      if (v) p.line(6, 17, 8, 19, e);
    },
    hide(p, { m, w, h, e, t, r, v }) {
      const b = mix('#dcd0b0', m, 0.25);
      p.line(3, 20, 13, 10, w, 2).disc(16, 8, 4.6, b).disc(12, 6, 2.4, b).disc(18, 12, 2.4, b);
      p.line(17, 4, 20, 1, h, 2).line(20, 8, 23, 6, h, 2).line(19, 13, 22, 15, h, 2);
      if (t > 1) p.line(11, 5, 8, 2, h, 2);
      if (r) p.line(11, 11, 14, 14, e).line(10, 12, 13, 15, e);
      if (r > 1) p.line(9, 14, 11, 16, GOLD, 2).disc(16, 8, 1.6, e).set(5, 16, GOLD).set(6, 19, GOLD);
      if (v) p.line(5, 19, 4, 23, m).line(6, 18, 7, 22, m);
    },
  },
  stalker: {
    steel(p, { m, w, h, e, t, r, v }) {
      p.line(4, 4, 19, 19, '#d8d0c0');
      p.path([4, 3, 11, 4, 17, 8, 19, 12, 20, 19], m, 2).line(13, 6, 17, 10, w, 2);
      if (t > 1) p.line(5, 2, 9, 1, h).line(21, 14, 22, 18, h);
      if (t > 2) p.poly([16, 7, 22, 2, 19, 9], m);
      if (r > 1) p.line(3, 3, 1, 6, GOLD).line(20, 20, 17, 22, GOLD).line(9, 3, 11, 1, GOLD).line(20, 12, 22, 10, GOLD);
      jewel(p, 15, 7, e, r);
      if (v) p.line(7, 17, 14, 10, h).set(7, 15, h).set(9, 17, h);
    },
    rune(p, { m, w, h, e, t, r, v }) {
      const s = r ? e : '#b8b0d0';
      p.line(4, 4, 11, 13, s).line(11, 13, 19, 19, s);
      p.path([3, 2, 5, 5, 11, 4, 17, 8, 19, 13, 18, 18, 21, 20], m, 2);
      p.hoop(16, 7, 3, h);
      if (t > 1) p.set(8, 2, s).set(21, 15, s).set(12, 1, s).set(22, 11, s);
      if (r > 1) p.disc(16, 7, 1.8, e).set(16, 6, '#ffffff').hoop(16, 7, 4.4, GOLD);
      if (v) p.line(8, 16, 13, 11, e).set(7, 17, '#ffffff');
      p.line(12, 5, 13, 7, w);
    },
    hide(p, { m, w, h, e, t, r, v }) {
      const b = t ? mix('#cdb98c', m, 0.3) : m;
      p.line(4, 4, 19, 19, '#d8d0c0');
      p.path([3, 2, 5, 5, 13, 6, 17, 10, 18, 18, 21, 20], b, 2).line(13, 7, 17, 11, w, 2);
      if (t > 1) p.line(9, 4, 8, 1, b).line(12, 5, 13, 1, b).line(19, 12, 23, 11, b).line(19, 15, 23, 16, b);
      if (r) p.line(15, 6, 17, 8, e).line(6, 5, 5, 8, e).line(17, 18, 14, 19, e);
      if (r > 1) p.line(3, 3, 1, 6, GOLD, 1).line(20, 20, 17, 23, GOLD).line(12, 7, 14, 9, GOLD);
      if (v) p.line(18, 12, 21, 13, h).line(11, 5, 12, 2, h);
    },
  },
  cinder: {
    steel(p, { m, w, h, e, t, r, v }) {
      p.line(4, 20, 15, 9, w, 2).line(4, 20, 6, 18, m, 2);
      p.poly([13, 9, 12, 4, 16, 1, 22, 7, 19, 11, 14, 11], m).line(14, 4, 20, 9, h);
      if (t > 1) p.line(12, 4, 10, 1, h).line(16, 2, 17, 0, h).line(21, 7, 23, 6, h).line(19, 11, 22, 13, h);
      jewel(p, 16, 6, e, r);
      if (r > 1) p.line(10, 13, 12, 15, GOLD, 2).line(8, 15, 9, 17, GOLD);
      if (v) p.line(8, 14, 10, 16, h);
    },
    rune(p, { m, w, h, e, t, r, v }) {
      p.line(4, 20, 15, 9, w, 2);
      if (t < 2) p.line(14, 9, 13, 3, m, 2).line(14, 9, 20, 9, m, 2);
      else p.path([15, 9, 12, 5, 14, 2, 19, 1, 22, 5, 20, 9, 17, 9], m, 2);
      p.disc(17, 5, r > 1 ? 2.8 : r ? 2.2 : 1.6, r ? e : h).set(16, 4, '#ffffff');
      if (r > 1) p.hoop(17, 5, 5, GOLD).set(23, 1, e).set(11, 0, e).set(23, 11, e);
      if (v) p.line(6, 17, 8, 19, r ? e : h);
    },
    hide(p, { m, w, h, e, t, r, v }) {
      p.path([3, 21, 7, 16, 9, 15, 13, 10, 15, 9], w, 2).path([14, 9, 13, 4, 16, 2], m, 2).path([15, 9, 20, 9, 21, 5], m, 2);
      if (t > 1) p.line(13, 5, 10, 3, m).line(20, 9, 22, 12, m).line(17, 1, 20, 1, m);
      if (t !== 0) p.set(8, 13, '#6cb860').set(10, 17, '#6cb860').set(12, 9, '#6cb860');
      p.disc(17, 6, r ? 1.7 : 1, r ? e : h);
      if (r > 1) p.line(9, 14, 11, 16, GOLD, 2).line(12, 11, 14, 13, GOLD).set(17, 5, '#ffffff');
      if (v) p.line(6, 17, 5, 14, m);
    },
  },
  grave: {
    steel(p, { m, w, h, e, t, r, v }) {
      p.line(5, 21, 15, 4, w, 2);
      if (t === 0) p.path([15, 5, 20, 7, 21, 12, 18, 16], m, 2);
      else p.poly([13, 1, 21, 3, 23, 9, 21, 18, 18, 9, 12, 7], m).line(15, 3, 21, 8, h);
      if (t > 2) p.poly([14, 4, 7, 2, 4, 7, 9, 6, 13, 7], m);
      jewel(p, 14, 5, e, r);
      if (r > 1) p.line(7, 16, 10, 18, GOLD).line(9, 12, 12, 14, GOLD).line(21, 8, 22, 12, GOLD);
      if (v) p.line(6, 19, 9, 20, h);
    },
    rune(p, { m, w, h, e, t, r, v }) {
      const b = r ? e : h;
      p.line(5, 21, 15, 4, w, 2).poly([13, 2, 20, 3, 23, 9, 22, 17, 18, 9, 13, 6], m).line(15, 3, 21, 7, b).line(21, 7, 21, 14, b);
      if (t > 1) p.set(17, 13, b).set(16, 10, b).set(19, 17, b);
      p.hoop(14, 5, 2, h);
      if (r > 1) p.hoop(14, 5, 3.4, GOLD).disc(14, 5, 1.4, e).set(14, 4, '#ffffff');
      if (v) p.line(8, 14, 11, 16, b);
    },
    hide(p, { m, w, h, e, t, r, v }) {
      const b = mix('#dcd4b8', m, 0.2);
      p.line(5, 21, 15, 4, t ? b : w, 2);
      for (let i = 0; i < 4 && t; i++) p.line(6 + i * 2, 18 - i * 4, 9 + i * 2, 19 - i * 4, b);
      p.poly([13, 3, 19, 3, 22, 8, 21, 15, 18, 9, 13, 7], b);
      p.set(20, 14, b).set(19, 12, null).set(20, 10, null);
      if (r) p.line(16, 5, 20, 8, e).set(14, 5, e);
      if (r > 1) p.line(13, 6, 16, 8, GOLD).line(11, 10, 13, 11, GOLD).set(17, 4, '#ffffff');
      if (v) p.line(6, 21, 5, 23, m).line(8, 20, 9, 23, m);
    },
  },
  helm: {
    steel(p, { m, w, h, e, t, r, v }) {
      p.both([12, 3, 6, 5, 4, 11, 4, 18, 8, 21, 10, 21, 10, 13, 12, 13], m).both([10, 12, 7, 11, 6, 14, 10, 15], '#120c0a');
      p.line(11, 3, 11, t ? 16 : 11, h, 2);
      if (t === 1 || v) p.line(5, 9, 18, 9, r > 1 ? GOLD : w, 2);
      if (t > 1) p.path([5, 8, 1, 6, 1, r > 1 ? 0 : 2], r > 1 ? GOLD : h, 2).path([17, 8, 21, 6, 21, r > 1 ? 0 : 2], r > 1 ? GOLD : h, 2);
      if (r > 1) p.line(7, 4, 6, 0, GOLD).line(16, 4, 17, 0, GOLD).line(11, 3, 11, 0, GOLD, 2);
      jewel(p, 11, 6, e, r);
    },
    rune(p, { m, w, h, e, t, r, v }) {
      p.both([12, 0, 7, 4, 4, 11, 3, 22, 9, 23, 12, 23], m).both([12, 8, 8, 10, 7, 16, 9, 20, 12, 21], '#0c0810');
      p.set(9, 14, r ? e : h)
        .set(14, 14, r ? e : h)
        .line(7, 9, 9, 7, h)
        .line(16, 9, 14, 7, h);
      if (t > 1) p.line(5, 21, 8, 22, h).line(18, 21, 15, 22, h);
      if (t > 2) p.line(4, 14, 5, 18, h).line(19, 14, 18, 18, h);
      if (r > 1) p.path([7, 6, 11, 4, 12, 4, 16, 6], GOLD).line(3, 22, 8, 23, GOLD).line(20, 22, 15, 23, GOLD);
      jewel(p, 11, 4, e, r);
      if (v) p.line(10, 22, 13, 22, w);
    },
    hide(p, { m, w, h, e, t, r, v }) {
      p.both([12, 4, 6, 5, 3, 12, 4, 20, 8, 22, 9, 15, 12, 14], m).both([12, 10, 8, 11, 8, 14, 12, 14], '#120c0a');
      p.both([8, 6, 4, 1, 3, 8], t > 0 ? h : m);
      if (t > 0) p.set(5, 4, w).set(18, 4, w);
      p.set(9, 12, r ? e : h).set(14, 12, r ? e : h);
      if (t > 1) p.line(8, 16, 8, 19, '#f0e8d0').line(15, 16, 15, 19, '#f0e8d0');
      if (r > 1) p.line(6, 8, 17, 8, GOLD).set(4, 1, GOLD).set(19, 1, GOLD).line(5, 20, 7, 21, GOLD).line(18, 20, 16, 21, GOLD);
      if (v) p.line(4, 14, 7, 15, h).line(19, 14, 16, 15, h);
      jewel(p, 11, 6, e, r);
    },
  },
  chest: {
    steel(p, { m, w, h, e, t, r, v }) {
      p.both([12, 5, 9, 2, 5, 3, 1, 8, 4, 12, 6, 10, 6, 22, 12, 22], m);
      if (t < 2) for (let y = 8; y < 20; y += 2) for (let x = 7 + (y % 4 ? 1 : 0); x < 17; x += 2) p.set(x, y, h);
      else if (t === 2) for (let y = 9; y < 21; y += 3) p.line(6, y, 17, y, w);
      else p.both([12, 7, 7, 9, 8, 16, 12, 19], h).both([12, 9, 9, 10, 9, 15, 12, 17], m);
      p.line(6, 18, 17, 18, r > 1 ? GOLD : w);
      if (r > 1) p.both([5, 3, 1, 4, 0, 9, 3, 9, 7, 5], GOLD).line(6, 21, 17, 21, GOLD).line(2, 4, 1, 1, h).line(21, 4, 22, 1, h);
      jewel(p, 11, r > 1 ? 11 : 12, e, r);
      if (v) p.line(8, 3, 11, 6, h).line(15, 3, 12, 6, h);
    },
    rune(p, { m, w, h, e, t, r, v }) {
      p.both([12, 5, 9, 2, 6, 3, 1, 11, 4, 13, 7, 10, 6, 17, 4, 23, 12, 23], m);
      p.line(11, 5, 11, 22, r > 1 ? GOLD : h, 2).line(7, 14, 16, 14, w, 2);
      if (t > 1) p.line(2, 10, 5, 12, h).line(21, 10, 18, 12, h);
      if (r) p.set(8, 18, e).set(7, 20, e).set(15, 18, e).set(16, 20, e).set(9, 9, e).set(14, 9, e);
      if (r > 1) p.path([5, 22, 11, 22, 12, 22, 18, 22], GOLD).path([8, 3, 11, 6, 12, 6, 15, 3], GOLD, 1);
      jewel(p, 11, 14, e, r);
      if (v) p.line(8, 16, 7, 21, w).line(15, 16, 16, 21, w);
    },
    hide(p, { m, w, h, e, t, r, v }) {
      p.both([12, 5, 9, 3, 5, 4, 2, 8, 4, 11, 6, 10, 7, 15, 5, 22, 12, 21], m);
      p.line(8, 9, 10, 11, w).line(13, 11, 15, 9, w).line(8, 13, 15, 13, w).line(11, 6, 11, 20, w);
      if (t === 1 || t === 3) for (let x = 3; x < 21; x += 2) p.set(x, 4 + (x % 4 ? 1 : 0), h).set(x, 6, x < 8 || x > 15 ? h : m);
      if (t === 2 || t === 4) for (let y = 9; y < 20; y += 3) for (let x = 7; x < 17; x += 3) p.set(x, y, h).set(x + 1, y + 1, h);
      p.line(6, 17, 17, 17, w, 2);
      if (r > 1) p.line(6, 17, 17, 17, GOLD).both([4, 4, 1, 3, 2, 8, 5, 8], h).set(3, 3, GOLD).set(20, 3, GOLD).set(3, 6, GOLD).set(20, 6, GOLD);
      jewel(p, 11, 17, e, r);
      if (v) p.line(7, 5, 16, 14, w, 2);
    },
  },
  gloves: {
    steel(p, { m, w, h, e, t, r, v }) {
      p.poly(
        [7, 23, 6, 14, 2, 10, 4, 8, 8, 11, 8, 4, 10, 3, 11, 9, 11, 2, 13, 2, 14, 9, 15, 3, 17, 4, 17, 10, 19, 6, 21, 7, 19, 15, 17, 18, 17, 23],
        m,
      );
      p.line(7, 19, 16, 19, r > 1 ? GOLD : w, 2)
        .line(9, 9, 9, 9, h)
        .line(12, 9, 12, 9, h)
        .line(15, 9, 15, 9, h);
      if (t > 1) p.line(9, 6, 9, 7, h).line(12, 5, 12, 6, h).line(16, 6, 16, 7, h);
      if (t > 2 || r > 1) p.line(5, 18, 7, 16, h).line(18, 18, 17, 16, h);
      if (r > 1) p.poly([5, 23, 6, 17, 8, 23], GOLD).poly([19, 23, 18, 17, 16, 23], GOLD).set(9, 4, GOLD).set(12, 3, GOLD).set(16, 4, GOLD);
      jewel(p, 11, 13, e, r);
      if (v) p.line(8, 21, 15, 21, h);
    },
    rune(p, { m, w, h, e, t, r, v }) {
      p.poly([4, 23, 7, 14, 4, 11, 5, 9, 8, 11, 9, 5, 11, 4, 11, 9, 12, 3, 14, 3, 14, 9, 16, 5, 17, 6, 17, 13, 20, 23], m);
      for (let y = 12; y < 18; y += 2) p.line(8, y, 16, y + 1, h);
      p.line(5, 22, 18, 22, r > 1 ? GOLD : w);
      if (r) p.set(10, 6, e).set(13, 5, e).set(16, 7, e).set(5, 10, e);
      if (r > 1) p.hoop(11.5, 14.5, 4, GOLD).set(10, 4, e).set(13, 2, e);
      if (t > 2) p.line(5, 20, 8, 20, h).line(16, 20, 18, 20, h);
      jewel(p, 11, 14, e, r);
      if (v) p.line(7, 18, 16, 19, w);
    },
    hide(p, { m, w, h, e, t, r, v }) {
      p.poly([7, 23, 6, 14, 3, 11, 5, 9, 8, 11, 8, 6, 17, 6, 18, 9, 18, 15, 17, 23], m)
        .line(10, 6, 10, 10, w)
        .line(13, 6, 13, 10, w)
        .line(16, 7, 16, 10, w);
      if (t > 1) p.line(8, 5, 8, 2, '#f0e8d0').line(11, 5, 11, 1, '#f0e8d0').line(14, 5, 14, 1, '#f0e8d0').line(17, 6, 17, 3, '#f0e8d0');
      if (t === 1 || t === 3 || !t)
        for (let x = 5; x < 19; x += 2)
          p.set(x, 20, h)
            .set(x + 1, 21, h)
            .set(x, 22, h);
      p.line(7, 18, 16, 18, r > 1 ? GOLD : w);
      if (r > 1) p.set(9, 12, GOLD).set(15, 12, GOLD).set(9, 16, GOLD).set(15, 16, GOLD);
      jewel(p, 11, 13, e, r);
      if (v) p.line(8, 12, 15, 17, w);
    },
  },
  boots: {
    steel(p, { m, w, h, e, t, r, v }) {
      p.poly([6, 2, 14, 2, 14, 13, 20, 16, 22, 20, 22, 22, 5, 22, 5, 17, 7, 13], m).line(5, 21, 21, 21, '#2a1e18');
      p.line(10, 3, 10, 14, h).line(14, 15, 19, 18, h).line(7, 12, 13, 12, w).line(12, 16, 12, 20, w).line(16, 17, 16, 20, w);
      if (t > 1) p.poly([4, 13, 9, 9, 14, 11, 9, 14], h);
      if (t > 2) p.line(21, 19, 23, 18, h).line(5, 17, 2, 15, h);
      if (r > 1) p.line(6, 2, 13, 2, GOLD, 2).line(6, 19, 21, 19, GOLD).line(5, 6, 2, 3, GOLD).line(5, 9, 2, 7, GOLD);
      jewel(p, 9, 6, e, r);
      if (v) p.line(6, 5, 13, 5, h);
    },
    rune(p, { m, w, h, e, t, r, v }) {
      p.poly([7, 4, 14, 4, 13, 14, 18, 17, 22, 16, 23, 18, 21, 22, 6, 22, 6, 17, 8, 13], m).line(6, 21, 20, 21, w);
      for (let y = 8; y < 15; y += 3) p.line(7, y, 13, y + 1, h);
      if (t > 1) p.line(15, 17, 20, 18, h);
      if (r) p.set(4, 20, e).set(3, 17, e).set(5, 14, e).set(16, 20, e).set(12, 19, e);
      if (r > 1) p.line(6, 3, 14, 3, GOLD, 2).line(8, 19, 20, 19, GOLD).poly([5, 13, 1, 8, 7, 10], h).set(22, 14, GOLD);
      jewel(p, 9, 6, e, r);
      if (v) p.line(7, 6, 13, 6, w);
    },
    hide(p, { m, w, h, e, t, r, v }) {
      p.poly([6, 3, 15, 3, 14, 13, 20, 16, 21, 22, 5, 22, 5, 17, 7, 13], m).line(5, 21, 20, 21, '#2a1e18');
      p.line(8, 9, 12, 11, w).line(8, 11, 12, 9, w).line(8, 13, 12, 15, w).line(8, 15, 12, 13, w);
      if (t)
        for (let x = 5; x < 16; x += 2)
          p.set(x, 2, h)
            .set(x, 4, h)
            .set(x + 1, 3, h)
            .set(x + 1, 5, h);
      if (t > 1) p.line(20, 20, 23, 21, '#f0e8d0').line(19, 18, 22, 18, '#f0e8d0');
      if (r > 1) p.line(5, 7, 14, 7, GOLD).line(6, 18, 18, 18, GOLD).line(4, 15, 1, 12, h).line(4, 17, 1, 16, h);
      jewel(p, 9, r > 1 ? 9 : 6, e, r);
      if (v) p.line(14, 16, 18, 18, h);
    },
  },
  amulet: {
    steel(p, { m, w, h, e, t, r, v }) {
      if (t === 1 || v) {
        p.path([4, 1, 5, 7, 11, 10], h).path([19, 1, 18, 7, 12, 10], h);
        p.poly([10, 9, 14, 9, 14, 15, 20, 15, 18, 21, 6, 21, 4, 15, 10, 15], m).line(6, 18, 17, 18, r > 1 ? GOLD : w);
      } else {
        p.hoop(11.5, 11.5, 9, m, 3).poly([9, 17, 15, 17, 15, 24, 9, 24], null).disc(8, 19, 2.2, h).disc(15, 19, 2.2, h);
        for (let i = 0; i < 5; i++) p.set(3 + i * 4, 6 - (i % 4 ? 3 : 0), w);
      }
      if (r > 1) p.set(4, 14, GOLD).set(19, 14, GOLD).line(9, 8, 14, 8, GOLD);
      jewel(p, 11, t === 1 || v ? 12 : 2, e, r);
    },
    rune(p, { m, w, h, e, t, r, v }) {
      p.path([4, 2, 4, 6, 7, 11, 11, 13], r > 1 ? GOLD : h).path([19, 2, 19, 6, 16, 11, 12, 13], r > 1 ? GOLD : h);
      const g = r ? e : h;
      if (t === 0) p.poly([8, 13, 16, 13, 16, 22, 8, 22], m).disc(11.5, 17, 1.5, g);
      if (t === 1) p.both([12, 13, 6, 17, 12, 22], m).disc(11.5, 17, 2, g).set(11, 17, '#0c0808');
      if (t === 2) p.both([12, 12, 7, 18, 9, 22, 12, 23], g).set(10, 17, '#fff0d0');
      if (t === 3) p.disc(11.5, 17.5, 4.8, m).disc(13.5, 16.5, 3.4, null).disc(13, 17, 1, g);
      if (t === 4) p.disc(11.5, 17.5, 3, g).line(11, 11, 11, 23, h, 2).line(5, 17, 18, 17, h, 2).disc(11.5, 17.5, 2, '#fff4d0');
      if (r > 1) p.hoop(11.5, 17.5, 6, GOLD).set(4, 17, e).set(19, 17, e);
      if (v) p.set(6, 9, g).set(17, 9, g).set(4, 5, w).set(19, 5, w);
    },
    hide(p, { m, w, h, e, t, r, v }) {
      const b = mix('#f0e6cc', m, 0.12);
      p.path([3, 1, 4, 7, 8, 11, 11, 12], m).path([20, 1, 19, 7, 15, 11, 12, 12], m);
      p.poly([9, 11, 15, 11, 14, 17, 11, 23], b);
      if (t > 1 || r > 1) p.poly([4, 8, 8, 10, 7, 14, 5, 17], b).poly([20, 8, 16, 10, 17, 14, 19, 17], b);
      p.line(9, 11, 14, 11, r > 1 ? GOLD : w, 2);
      if (r) p.set(6, 8, e).set(17, 8, e);
      if (r > 1) p.set(4, 7, GOLD).set(19, 7, GOLD).set(6, 10, GOLD).set(17, 10, GOLD);
      jewel(p, 11, 13, e, r);
      if (v) p.line(12, 14, 12, 19, h);
    },
  },
  ring: {
    steel(p, { m, w, h, e, t, r, v }) {
      p.hoop(11.5, 14.5, 7.4, m, 3)
        .poly([6, 3, 18, 3, 17, 10, 7, 10], t ? m : w)
        .line(7, 4, 16, 4, h);
      if (r > 1) p.line(6, 3, 17, 3, GOLD).line(7, 9, 16, 9, GOLD).set(5, 14, GOLD).set(18, 14, GOLD).set(11, 21, GOLD);
      if (t > 2) p.set(5, 2, h).set(18, 2, h);
      jewel(p, 11, 6, e, r);
      if (v) p.set(8, 6, w).set(15, 6, w);
    },
    rune(p, { m, h, e, t, r, v }) {
      const g = r ? e : h;
      p.hoop(11.5, 14.5, 7, m, 2);
      if (t === 0) p.line(9, 7, 14, 7, h);
      if (t === 1) p.poly([9, 4, 15, 4, 14, 9, 10, 9], m).set(11, 6, g).set(12, 6, g);
      if (t === 2) p.both([12, 1, 8, 4, 10, 9, 12, 9], g);
      if (t === 3) p.disc(11.5, 5, 3.4, g).set(10, 4, '#ffffff');
      if (t === 4) p.both([12, 0, 7, 3, 7, 7, 12, 10], h).both([12, 2, 9, 4, 9, 6, 12, 8], '#160c20').set(11, 5, g).set(12, 5, g);
      if (r === 1 && t < 2) p.disc(11.5, 5.5, 1.4, e);
      if (r > 1) p.both([12, 0, 6, 5, 12, 10], GOLD).disc(11.5, 5, 2.4, e).set(11, 4, '#ffffff').set(5, 11, GOLD).set(18, 11, GOLD);
      if (v) p.set(5, 14, h).set(18, 14, h).set(11, 21, h);
    },
    hide(p, { m, w, h, e, t, r, v }) {
      const b = t === 2 ? '#5c8c4c' : mix('#e4dabc', m, 0.18);
      p.hoop(11.5, 13.5, 7.4, b, 2);
      if (t === 2)
        p.poly([8, 3, 14, 2, 17, 6, 13, 9, 8, 8], b)
          .set(13, 4, r ? e : '#ffe060')
          .line(17, 6, 20, 7, '#d04040');
      else p.line(9, 6, 7, 1, b, 2).line(14, 6, 16, 1, b, 2).line(11, 5, 11, 3, b, 2);
      for (let i = 0; i < 6; i++) p.set(11 + Math.round(Math.cos(i) * 6.6), 14 + Math.round(Math.sin(i) * 6.6), w);
      if (r > 1) p.line(5, 11, 6, 9, GOLD, 2).line(17, 11, 16, 9, GOLD, 2).line(9, 20, 14, 20, GOLD);
      if (t !== 2) jewel(p, 11, 6, e, r);
      if (v) p.set(5, 17, h).set(18, 17, h);
    },
  },
};
/** What strikes the eye first about a thing. */
const colourOf = (it) => {
  const best = Object.keys(it.mods || {}).find((k) => ELEMENT[k.replace(/R$|P$|M$/, '')]);
  return UNIQUE[it.u]?.[2] || ELEMENT[best?.replace(/R$|P$|M$/, '')] || ['#d84848', '#4a88d8', '#50b868', '#d8b040', '#9a68d0'][hash(it.id) % 5];
};
/** The colours of a thing, shared by its picture and by the figure that wears it. */
export const looks = (it) => {
  const n = hash(it.id),
    t = tierOf(it),
    s = styleOf(it),
    u = UNIQUE[it.u],
    [m, w, h] = u || PALETTE[s][t],
    tone = ['#ffffff', '#402010', '#103848', '#4c1c3c', '#203c18'][(n >>> 3) % 5],
    // Common things are dull; the better, the richer the colour.
    dull = u || it.rar > 1 ? 0 : it.rar ? 0.12 : 0.34,
    k = u ? 0 : 0.05 + ((n >>> 6) % 5) * 0.035;
  return {
    m: mix(mix(m, tone, k), '#5c5650', dull),
    w: mix(mix(w, tone, k * 0.8), '#3c3632', dull),
    h: mix(h, '#8c847a', dull),
    e: colourOf(it),
    t: u ? 4 - (n % 2) * 2 : t,
    r: it.rar,
    s,
    v: (n >>> 9) % 2,
    gold: GOLD,
  };
};
const lookKey = (it) => ['item', it.id, it.rar, tierOf(it), it.rune || '', (it.sok || []).join()].join(':');
/** Every thing has its own look: what it is and how it was made give the shape, its rank the
 * metal, its rarity the ornaments, its strongest property the stone. */
const paint = (it) =>
  keep(lookKey(it), () => {
    const p = new Pix(24),
      o = looks(it);
    DRAW[it.slot === 'weapon' ? it.cls : it.slot][o.s](p, o);
    p.finish();
    if (it.u) UNIQUE_MARK(p, o.e);
    // A rune glows in the lower left corner, gems sit in the lower right one.
    if (it.rune) {
      for (let y = 14; y < 24; y++) for (let x = 0; x < 7; x++) p.set(x, y, '#120e12');
      carve(p, it.rune, 1, 15, greatRunes.includes(it.rune) ? '#ffb060' : '#9ad8ff');
    }
    (it.sok || []).forEach((g, i) => {
      const x = 21 - i * 5;
      p.disc(x, 21, 2, '#120e12').disc(x, 21, 1, g ? GEMS[gemOf(g)[0]].c : '#3c342e');
      if (g) p.set(x, 20, '#ffffff');
    });
    return p.canvas();
  });
const UNIQUE_MARK = (p, c) => {
  for (const [x, y] of [
    [1, 1],
    [22, 1],
    [1, 22],
    [22, 22],
  ]) {
    const a = x < 12 ? 1 : -1,
      b = y < 12 ? 1 : -1;
    for (const [i, j] of [
      [0, 0],
      [a, 0],
      [2 * a, 0],
      [0, b],
      [0, 2 * b],
    ])
      if (!p.get(x + i, y + j)) p.set(x + i, y + j, c);
  }
};
const image = (key, cv, cls = 'item', alt = '') => `<img class="ico ${cls}" alt="${alt}" draggable="false" src="${url(key, cv)}">`;
export const itemCanvas = paint;
export const itemIcon = (it) => image(lookKey(it), () => paint(it));
/** The faint shape in an empty place. */
export const emptyIcon = (slot, cls) =>
  image(
    'none:' + slot + cls,
    () => {
      const p = new Pix(24),
        c = '#3a3632';
      DRAW[slot === 'weapon' ? cls : slot].steel(p, { m: c, w: c, h: c, e: c, t: 1, r: 0, v: 0 });
      return p.canvas();
    },
    'item none',
  );
/** A gem as it lies in the hand: more faces with every grade. */
export const gemCanvas = (key) =>
  keep('gem:' + key, () => {
    const [k, g] = gemOf(key),
      c = GEMS[k].c,
      p = new Pix(24),
      hi = mix(c, '#ffffff', 0.5),
      lo = mix(c, '#080410', 0.4);
    if (g === 1) p.poly([8, 9, 13, 7, 16, 11, 14, 16, 9, 16, 7, 13], c).line(10, 10, 12, 9, hi);
    if (g === 2) p.poly([7, 8, 13, 5, 18, 10, 16, 17, 9, 18, 5, 13], c).line(9, 10, 13, 8, hi).line(12, 16, 15, 12, lo);
    if (g === 3) p.poly([12, 3, 19, 9, 17, 18, 7, 18, 5, 9], c).line(12, 4, 12, 17, hi).line(7, 10, 17, 10, lo);
    if (g === 4)
      p.poly([8, 3, 16, 3, 21, 9, 12, 22, 3, 9], c).line(5, 9, 19, 9, hi).line(9, 9, 12, 19, lo).line(15, 9, 12, 19, lo).line(9, 4, 14, 4, hi);
    if (g === 5)
      p.poly([8, 1, 16, 1, 22, 8, 22, 14, 16, 22, 8, 22, 2, 14, 2, 8], c)
        .poly([9, 6, 15, 6, 18, 10, 18, 13, 15, 17, 9, 17, 6, 13, 6, 10], hi)
        .poly([10, 9, 14, 9, 15, 12, 13, 15, 10, 14], c)
        .line(3, 14, 8, 21, lo)
        .line(16, 21, 21, 14, lo);
    p.finish();
    if (g > 2) p.set(9, 7, '#ffffff').set(10, 7, '#ffffff').set(9, 8, '#ffffff');
    return p.canvas();
  });
export const gemIcon = (key) => image('gem:' + key, () => gemCanvas(key));
/** A carved stone. Great runes are cut into dark stone and burn. */
export const runeStone = (r) =>
  keep('stone-rune:' + r, () => {
    const p = new Pix(24),
      great = greatRunes.includes(r),
      n = hash(r);
    p.poly([6, 3 + (n % 2), 12, 1, 18, 3, 21, 9, 20, 18, 15, 22, 7, 22, 3, 17, 4, 8], great ? '#3a2430' : '#6c6a70');
    if (great) p.hoop(11.5, 11.5, 9, '#8c5a2c');
    p.finish();
    carve(p, r, 9, 5, '#0c0a0c', 1.5, 1);
    carve(p, r, 8, 4, great ? '#ffb050' : '#a8e0ff', 1.5, 1);
    return p.canvas();
  });
export const runeIcon = (r) => image('stone-rune:' + r, () => runeStone(r));
export const heartCanvas = () =>
  keep('heart', () => {
    const p = new Pix(24);
    p.poly([12, 21, 4, 13, 3, 8, 6, 4, 10, 5, 12, 8, 15, 4, 19, 5, 21, 9, 19, 14], '#a81c28')
      .line(12, 8, 10, 13, '#ff8040')
      .line(10, 13, 13, 17, '#ff8040')
      .line(16, 1, 15, 5, '#6c1420', 2)
      .line(9, 1, 10, 5, '#6c1420', 2);
    p.finish();
    return p.canvas();
  });
export const heartIcon = () => image('heart', heartCanvas);
export const icon = (id, c = '#f1e6cc') => `<img class="ico" alt="" draggable="false" src="${url(`sign:${id}:${c}`, () => sign(id, c))}">`;
export const signCanvas = sign;

// Stones of the skill tree ------------------------------------------------------------
/** look: 0 cold, 1 within reach, 2 learned, 3 on the way you point at. Learned stones
 * get a bright, thick border in the colour of their path. */
export const stone = (kind, what, hue, look) =>
  keep(`stone:${kind}:${what}:${hue}:${look}`, () => {
    const S = { small: 17, mut: 21, big: 27, key: 33, skill: 35, start: 41 }[kind],
      p = new Pix(S),
      n = hash(what + kind),
      c = (S - 1) / 2,
      own = look === 2,
      base = own ? mix('#241c1a', hue, 0.55) : mix(look ? '#2c2826' : '#1d1b1c', hue, look ? 0.26 : 0.15),
      cut = own ? mix(hue, '#ffffff', 0.78) : look ? mix(hue, '#d8ccb4', 0.35) : mix('#4c4844', hue, 0.42),
      edge = own ? mix(hue, '#ffffff', 0.25) : look === 3 ? '#e8dcc0' : mix('#100d0c', hue, look ? 0.6 : 0.3),
      e = S - 2;
    if (kind === 'small') p.poly([3 + (n % 2), 1, e - 2, 1, e, 5, e - (n % 3 ? 0 : 1), e - 2, e - 3, e, 3, e, 1, e - 3, 1, 4], base);
    else if (kind === 'mut') p.poly([c, 0, S, c, c + 1, S, 0, c + 1], base);
    else if (kind === 'big') p.poly([7, 1, S - 7, 1, S - 1, 7, S - 1, S - 7, S - 7, S - 1, 7, S - 1, 1, S - 7, 1, 7], base);
    else if (kind === 'key') p.poly([c + 0.5, 0, S - 8, 7, S, c + 0.5, S - 8, S - 8, c + 0.5, S, 8, S - 8, 0, c + 0.5, 8, 7], base);
    else p.disc(c, c, c - 1, base);
    const shape = p.d.slice();
    p.finish('#060507');
    if (kind === 'skill' || kind === 'start') p.hoop(c, c, c - 3.5, mix(base, own ? '#000000' : hue, own ? 0.35 : 0.25));
    if (kind === 'big' || kind === 'key') {
      const l = kind === 'big' ? [6, 6, S - 7, 6, S - 7, S - 7, 6, S - 7, 6, 6] : [c, 6, S - 7, c, c, S - 7, 6, c, c, 6];
      p.path(l, mix(base, '#000000', 0.35));
    }
    // The border sits around the stone, so nothing of the carving is lost.
    const w = own ? (kind === 'small' || kind === 'mut' ? 2 : 3) : 1,
      Z = S + 10,
      q = new Pix(Z),
      ring = (t, colour) => {
        for (let y = 0; y < S; y++)
          for (let x = 0; x < S; x++)
            if (shape[y * S + x])
              for (let i = -t; i <= t; i++) for (let j = -t; j <= t; j++) if (i * i + j * j <= t * t + 0.5) q.set(x + 5 + i, y + 5 + j, colour);
      };
    ring(w + 1, '#060507');
    ring(w, edge);
    const cv = q.canvas(),
      g = cv.getContext('2d');
    g.drawImage(p.canvas(), 5, 5);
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
      g.drawImage(dark.canvas(), 5, 5);
      g.drawImage(q.canvas(), 5, 5);
    } else g.drawImage(sign(what, cut), Math.round(c - 7), Math.round(c - 7));
    return cv;
  });
/** The runes of a stone alone, for the seals over hidden stones. */
export const bindCanvas = (what, c) =>
  keep(`bind:${what}:${c}`, () => {
    const l = what.split('+'),
      p = new Pix(l.length > 1 ? 13 : 7, 11);
    l.forEach((r, i) => carve(p, r, 1 + i * 6, 1, c));
    return p.canvas();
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
