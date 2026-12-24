import { G, clamp, damp, el, esc } from './util.js';
import { CLASSES, PATHS, SECRETS, TREE, canTake, connected, pointsFor, shown } from './data.js';
import { statRow } from './staticons.js';
import { SKILLS } from './skills.js';
import { RUNES, bindCanvas, mix, runeAt, runeCanvas, stone } from './sprites.js';

const SIZE = { small: 15, big: 24, key: 28, skill: 33, mut: 18, start: 39 },
  STEPS = [0.2, 0.3, 0.5, 0.75, 1, 1.5, 2],
  /** The stones stand this much further apart than they are planted. */
  SPREAD = 1.4,
  /** One drawn pixel covers this many of the page's. */
  PX = 2;
const RINGS = [
  [250, 24, 0.006],
  [655, 48, -0.004],
  [1215, 72, 0.003],
];
const title = (r) => r[0].toUpperCase() + r.slice(1);
export const refundCost = (ch) => 4 + ch.lvl * 2;

/** The skill tree: drag to move, wheel to zoom, click to learn. */
export class TreeUI {
  constructor(root, ui) {
    this.ui = ui;
    this.ch = G.player.ch;
    const s = TREE[this.ch.cls + '.S'];
    this.cx = s.x * 3.6 * SPREAD;
    this.cy = s.y * 3.6 * SPREAD;
    this.z = 0.4;
    this.zt = 1;
    this.t = 0;
    this.cv = el('canvas', 'treecv');
    this.tx = el('canvas', 'treewords');
    this.tip = el('div', 'tip treetip');
    this.head = el('div', 'treehead');
    this.deck = el('div', 'treedeck');
    root.append(this.cv, this.tx, this.head, this.deck, this.tip);
    this.pad = G.pads.on(G.player);
    this.low = false; // choosing among the skills at the bottom, with a controller
    this.hop(0, 0);
    this.slots();
    this.mouse = { x: -1, y: -1 };
    this.flash = new Map();
    // How far each hidden path has grown out of the dark.
    this.grown = {};
    for (const k in SECRETS) this.grown[k] = shown(this.ch, SECRETS[k].goal) ? 1 : 0;
    const fit = () => {
      const d = Math.min(devicePixelRatio || 1, 2);
      this.cv.width = Math.ceil(innerWidth / PX);
      this.cv.height = Math.ceil(innerHeight / PX);
      this.tx.width = innerWidth * d;
      this.tx.height = innerHeight * d;
      this.d = d;
    };
    fit();
    this.fit = fit;
    addEventListener('resize', fit);
    let drag = null;
    this.cv.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, cx: this.cx, cy: this.cy, m: 0 };
      this.cv.setPointerCapture(e.pointerId);
    });
    this.cv.addEventListener('pointermove', (e) => {
      if (this.pad && !e.movementX && !e.movementY) return;
      this.pad = false;
      this.mouse = { x: e.clientX, y: e.clientY };
      if (drag) {
        const dx = e.clientX - drag.x,
          dy = e.clientY - drag.y;
        drag.m = Math.max(drag.m, Math.hypot(dx, dy));
        if (drag.m > 5) {
          this.cx = drag.cx - dx / this.z;
          this.cy = drag.cy - dy / this.z;
        }
      }
      this.over();
    });
    this.cv.addEventListener('pointerup', (e) => {
      if (drag && drag.m <= 5) this.click(e.button === 2 || e.shiftKey);
      drag = null;
    });
    this.cv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom(e.deltaY < 0 ? 1 : -1);
      },
      { passive: false },
    );
    this.words();
  }
  off() {
    removeEventListener('resize', this.fit);
  }
  /** What is on which button. */
  slots() {
    this.deck.replaceChildren(...this.ui.row(G.player).map((c) => c.e));
  }
  /** With a controller: on to the next stone in that direction. */
  hop(x, y) {
    const o = TREE[this.on] || TREE[this.ch.cls + '.S'];
    let b = o,
      least = 1e9;
    if (x || y)
      for (const n of Object.values(TREE)) {
        if (n === o || !shown(this.ch, n.id)) continue;
        const dx = n.x - o.x,
          dy = n.y - o.y,
          along = dx * x + dy * y,
          side = Math.abs(dx * y) + Math.abs(dy * x);
        if (along < 8 || side > along * 1.3) continue;
        // Along a line rather than across the dark.
        const v = along + side * 1.5 + (o.link.includes(n.id) || n.link.includes(o.id) ? 0 : 45);
        if (v < least) {
          least = v;
          b = n;
        }
      }
    this.on = b.id;
  }
  zoom(by) {
    this.zt = STEPS[clamp(STEPS.indexOf(this.zt) + by, 0, STEPS.length - 1)];
  }
  get left() {
    return pointsFor(this.ch) - (this.ch.nodes.length - 1);
  }
  words() {
    this.head.innerHTML = `<h2>Runes of the World Tree</h2><p><b>${this.left}</b> ${this.left === 1 ? 'point' : 'points'} to spend</p><p class="dim">${G.world.type === 'camp' ? `${this.pad ? `Press ${G.pads.key('second')} on` : 'Right-click'} a node to take it back for ${refundCost(this.ch)} embers. You have ${this.ch.embers}.` : `${this.pad ? '' : 'Drag to look around. '}In Lastlight you can take nodes back.`}</p>`;
  }
  at() {
    const x = (this.mouse.x - innerWidth / 2) / this.z + this.cx,
      y = (this.mouse.y - innerHeight / 2) / this.z + this.cy;
    let b = null,
      bd = 9;
    this.seal = null;
    for (const n of Object.values(TREE)) {
      if (!shown(this.ch, n.id)) {
        if (n.kind === 'key' && Math.hypot(n.x * SPREAD - x, n.y * SPREAD - y) < 62) this.seal = n.secret;
        continue;
      }
      const d = Math.hypot(n.x * SPREAD - x, n.y * SPREAD - y) - SIZE[n.kind];
      if (d < bd) {
        bd = d;
        b = n;
      }
    }
    return b;
  }
  /** The shortest way from what you have to a node. */
  path(id) {
    const has = new Set(this.ch.nodes);
    if (has.has(id)) return [];
    const from = { [id]: null },
      q = [id];
    while (q.length) {
      const k = q.shift();
      if (has.has(k)) {
        const l = [];
        let c = from[k];
        while (c) {
          l.push(c);
          c = from[c];
        }
        return l;
      }
      for (const l of TREE[k].link)
        if (!(l in from) && shown(this.ch, l) && (TREE[l].kind !== 'start' || has.has(l))) {
          from[l] = k;
          q.push(l);
        }
    }
    return [];
  }
  over() {
    const n = this.at(),
      seal = n ? null : this.seal;
    if (n === this.hot && seal === this.sealed) {
      this.move();
      return;
    }
    this.hot = n;
    this.sealed = seal;
    this.way = n ? this.path(n.id) : [];
    this.cv.style.cursor = n ? 'pointer' : 'grab';
    if (seal) {
      const w = SECRETS[seal].need.map((id) => {
        const m = TREE[id],
          on = this.ch.nodes.includes(id);
        return `<p class="${on ? 'mod' : 'dim'}">${m.rune.split('+').map(title).join(' and ')}, ${on ? 'lit' : 'dark'}</p>`;
      });
      this.tip.innerHTML = `<h4>Something sleeps here</h4><p>Learn the three stones that carry these runes and the way opens.</p>${w.join('')}`;
      this.tip.classList.add('on');
      this.move();
      G.audio.ui(0);
      return;
    }
    if (!n) {
      this.tip.classList.remove('on');
      return;
    }
    const own = this.ch.nodes.includes(n.id);
    let h = '';
    if (n.kind === 'skill') h = this.ui.skillText(n.skill);
    else {
      const label = {
        small: '',
        big: n.rune ? `Bound runes ${n.rune.split('+').map(title).join(' and ')}` : '',
        key: n.secret ? 'Hidden oath, changes the rules' : 'Oath, changes the rules',
        mut: `Changes ${n.of ? SKILLS[n.of].name : ''}`,
        start: 'Start',
      }[n.kind];
      const one = n.kind === 'small' && RUNES[n.rune][0];
      h = `<h4>${esc(one ? title(n.rune) : n.name)}</h4><p class="kind">${one ? `Rune of ${one}` : label}</p>${
        n.mods
          ? Object.entries(n.mods || {})
              .map(([k, v]) => statRow(k, v))
              .join('')
          : ''
      }${n.rule ? `<p class="rule">${esc(n.rule)}</p>` : ''}${n.text ? `<p class="lore">${esc(n.text)}</p>` : ''}`;
    }
    if (n.kind !== 'start')
      h += `<p class="act">${own ? 'Learned' : this.way.length <= this.left && this.way.length ? `${this.pad ? `${G.pads.key('use')} to learn` : 'Click to learn'}${this.way.length > 1 ? `, ${this.way.length} points` : ''}` : `${this.way.length} ${this.way.length === 1 ? 'point' : 'points'} away`}</p>`;
    this.tip.innerHTML = h;
    this.tip.classList.add('on');
    this.move();
    if (n) G.audio.ui(0);
  }
  move() {
    const t = this.tip,
      w = t.offsetWidth,
      h = t.offsetHeight;
    t.style.transform = `translate(${Math.min(innerWidth - w - 16, this.mouse.x + (this.sealed ? 80 : 22))}px,${clamp(this.mouse.y - h / 2, 16, innerHeight - h - 16)}px)`;
  }
  click(back) {
    const n = this.hot;
    if (!n || n.kind === 'start') return;
    const c = this.ch;
    if (back) {
      if (!c.nodes.includes(n.id)) return;
      if (G.world.type !== 'camp') return this.no('You can take nodes back in Lastlight.');
      if (!connected(c, n.id)) return this.no('Other nodes hang on this one.');
      if (c.embers < refundCost(c)) return this.no('Not enough embers.');
      c.embers -= refundCost(c);
      c.nodes = c.nodes.filter((x) => x !== n.id);
      if (n.skill) c.slots = c.slots.map((s) => (s === n.skill ? null : s));
      G.audio.ui(2);
    } else {
      const w = this.path(n.id);
      if (!w.length || w.length > this.left || !canTake(c, w[0])) return;
      for (const id of w) {
        c.nodes.push(id);
        this.flash.set(id, 1);
        const s = TREE[id].skill;
        if (s) {
          const i = c.slots.findIndex((x, j) => j && !x);
          if (i > 0) c.slots[i] = s;
          this.ui.learned = s;
          G.audio.level_up();
        }
      }
      G.audio.chime(TREE[n.id].kind === 'small' ? 0 : 3);
      for (const k in SECRETS)
        if (!this.grown[k] && shown(c, SECRETS[k].goal)) {
          this.ui.call('A hidden path opens', 3);
          G.audio.level_up();
          break;
        }
    }
    G.player.refresh();
    G.game.save();
    for (const k in SECRETS) if (!shown(c, SECRETS[k].goal)) this.grown[k] = 0;
    this.hot = this.sealed = null;
    this.over();
    this.words();
    this.ui.bar();
  }
  no(t) {
    this.ui.call(t, 1.6);
    G.audio.ui(2);
  }
  frame(dt) {
    this.t += dt;
    this.z = damp(this.z, this.zt, 9, dt);
    if (Math.abs(this.z - this.zt) < 0.004) this.z = this.zt;
    if (this.pad) {
      const n = TREE[this.on];
      this.cx = damp(this.cx, n.x * SPREAD, 9, dt);
      this.cy = damp(this.cy, n.y * SPREAD, 9, dt);
      this.mouse = { x: innerWidth / 2 + (n.x * SPREAD - this.cx) * this.z, y: innerHeight / 2 + (n.y * SPREAD - this.cy) * this.z };
      this.over();
    }
    const g = this.cv.getContext('2d'),
      w = this.tx.getContext('2d'),
      z = this.z,
      k = z / PX,
      has = new Set(this.ch.nodes),
      way = new Set(this.way || []),
      W = this.cv.width,
      H = this.cv.height,
      // Whole pixels, so that nothing trembles while you drag.
      ox = Math.round(W / 2 - this.cx * k),
      oy = Math.round(H / 2 - this.cy * k),
      X = (x) => ox + x * SPREAD * k,
      Y = (y) => oy + y * SPREAD * k,
      put = (c, x, y, s = 1) => {
        const a = c.width * z * s,
          b = c.height * z * s;
        if (x < -a || y < -b || x > W + a || y > H + b) return;
        g.drawImage(c, Math.round(x - a / 2), Math.round(y - b / 2), Math.round(a), Math.round(b));
      };
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#0a0908';
    g.fillRect(0, 0, W, H);
    const glow = (x, y, q, hue, k) => {
      const l = g.createRadialGradient(x, y, 0, x, y, q);
      l.addColorStop(0, hue + k);
      l.addColorStop(1, hue + '00');
      g.fillStyle = l;
      g.fillRect(x - q, y - q, q * 2, q * 2);
    };
    for (const c in CLASSES) {
      const s = TREE[c + '.S'];
      glow(X(s.x * 8.5), Y(s.y * 8.5), 640 * SPREAD * k, CLASSES[c].hue, c === this.ch.cls ? '26' : '14');
    }
    for (const c in PATHS) glow(X(Math.cos(PATHS[c].angle) * 480), Y(-Math.sin(PATHS[c].angle) * 480), 300 * SPREAD * k, PATHS[c].hue, '1c');
    // Three rings of runes, cut into the dark behind the stones. For each rune you
    // have learned one of its kind lights up, from the inside out.
    const lit = {};
    for (const id of this.ch.nodes) for (const r of TREE[id]?.rune?.split('+') || []) (lit[r] ||= []).push(TREE[id].hue);
    RINGS.forEach(([rad, n, spin], q) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + this.t * spin,
          r = runeAt(i * 5 + n),
          hue = lit[r]?.shift(),
          x = X(Math.cos(a) * rad),
          y = Y(Math.sin(a) * rad);
        if (hue) {
          const b = 0.75 + 0.25 * Math.sin(this.t * 1.7 + i);
          g.globalAlpha = b;
          glow(x, y, 30 * k, hue, '66');
          put(runeCanvas(r, mix(hue, '#ffffff', 0.45)), x, y, 1.7);
          g.globalAlpha = 1;
        } else put(runeCanvas(r, ['#2c261f', '#241f1a', '#3a3126'][q]), x, y, 1.4);
      }
    });
    // A hidden path grows out of its last lit rune once all are lit.
    for (const s in SECRETS) if (shown(this.ch, SECRETS[s].goal)) this.grown[s] = Math.min(1, this.grown[s] + dt * 0.55);
    const grown = (n) => {
      if (!n.secret) return 1;
      const m = SECRETS[n.secret].at.length;
      return clamp(this.grown[n.secret] * (m + 1) - 1 - +n.id.split('.z')[1]);
    };
    for (const s in SECRETS) {
      const o = SECRETS[s],
        v = this.grown[s],
        e = TREE[o.goal],
        x = X(e.x),
        y = Y(e.y);
      if (v < 1) {
        // The seal: three signs around a dark place.
        const on = o.need.filter((id) => has.has(id)).length;
        g.globalAlpha = 1 - v;
        glow(x, y, 80 * k, e.hue, ['12', '22', '38', '70'][on]);
        g.strokeStyle = mix('#2a2320', e.hue, 0.2 + on * 0.2);
        g.lineWidth = Math.max(1, 2 * k);
        g.setLineDash([5 * k, 5 * k]);
        g.lineDashOffset = -this.t * 4 * k;
        g.beginPath();
        g.arc(x, y, 46 * k, 0, 7);
        g.stroke();
        g.setLineDash([]);
        o.need.forEach((id, i) => {
          const a = -Math.PI / 2 + (i * Math.PI * 2) / 3,
            own = has.has(id),
            u = x + Math.cos(a) * 46 * k,
            t = y + Math.sin(a) * 46 * k;
          g.fillStyle = '#0a0908';
          g.beginPath();
          g.arc(u, t, 17 * k, 0, 7);
          g.fill();
          if (own) glow(u, t, 30 * k, e.hue, '80');
          put(bindCanvas(TREE[id].rune, own ? mix(e.hue, '#ffffff', 0.6) : mix('#4a423a', e.hue, 0.2)), u, t, 1.7);
        });
        g.globalAlpha = 1;
      }
      // Light runs from the stones to the seal while it opens.
      if (v > 0 && v < 1)
        for (const id of o.need) {
          const m = TREE[id],
            u = clamp(v * 3),
            fade = clamp((1 - v) * 2);
          for (const [c, t] of [
            [e.hue, 9],
            [mix(e.hue, '#ffffff', 0.7), 3],
          ]) {
            g.globalAlpha = fade * (t > 5 ? 0.35 : 0.9);
            g.strokeStyle = c;
            g.lineWidth = Math.max(1, t * k);
            g.beginPath();
            g.moveTo(X(m.x), Y(m.y));
            g.lineTo(X(m.x + (e.x - m.x) * u), Y(m.y + (e.y - m.y) * u));
            g.stroke();
          }
          g.globalAlpha = 1;
        }
    }
    const all = Object.values(TREE).filter((n) => shown(this.ch, n.id)),
      links = [[], [], []];
    for (const n of all)
      for (const l of n.link) {
        if (l < n.id || !shown(this.ch, l)) continue;
        const m = TREE[l],
          near = (way.has(n.id) && (way.has(l) || has.has(l))) || (way.has(l) && has.has(n.id));
        links[has.has(n.id) && has.has(l) ? 2 : near ? 1 : 0].push([n, m]);
      }
    // Roots of the tree. Gray, and thick and in the colour of the path once you own both ends.
    links.forEach((list, look) => {
      for (const [n, m] of list) {
        const far = Math.hypot(m.x - n.x, m.y - n.y),
          mx = (n.x + m.x) / 2,
          my = (n.y + m.y) / 2,
          r = Math.hypot(mx, my) || 1,
          o = far > 120 ? 0 : far * 0.09,
          hue = m.secret || n.cls in CLASSES ? m.hue : n.hue,
          run = this.t * 22;
        g.globalAlpha = Math.min(grown(n), grown(m));
        for (const [c, t, dash] of [
          [
            ['#050404', 7],
            ['#5a5751', 3],
          ],
          [
            ['#050404', 8],
            ['#b9b5ad', 4],
          ],
          [
            ['#050404', 14],
            [hue, 9],
            [mix(hue, '#ffffff', 0.7), 3, [10, 16]],
          ],
        ][look]) {
          g.beginPath();
          g.moveTo(X(n.x), Y(n.y));
          g.quadraticCurveTo(X(mx + (mx / r) * o), Y(my + (my / r) * o), X(m.x), Y(m.y));
          g.strokeStyle = c;
          g.lineWidth = Math.max(1, t * k);
          if (dash) {
            g.setLineDash(dash.map((v) => v * k));
            g.lineDashOffset = -run * k;
          }
          g.stroke();
          g.setLineDash([]);
        }
        g.globalAlpha = 1;
      }
    });
    w.setTransform(this.d, 0, 0, this.d, 0, 0);
    w.clearRect(0, 0, innerWidth, innerHeight);
    w.textAlign = 'center';
    w.lineJoin = 'round';
    const names = [];
    for (const n of all) {
      const own = has.has(n.id),
        size = grown(n),
        can = !own && n.link.some((l) => has.has(l)),
        hot = this.hot === n,
        hue = n.hue,
        x = X(n.x),
        y = Y(n.y),
        r = SIZE[n.kind],
        f = this.flash.get(n.id);
      if (size < 0.05) continue;
      if (f) {
        this.flash.set(n.id, Math.max(0, f - dt * 1.3));
        g.globalAlpha = f;
        g.strokeStyle = hue;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, (r + (1 - f) * 60) * k, 0, 7);
        g.stroke();
        g.globalAlpha = 1;
      }
      if (can && this.left > 0 && !hot) {
        const q = (r + 5) * k;
        g.globalAlpha = 0.25 + 0.2 * Math.sin(this.t * 4);
        g.fillStyle = hue;
        g.beginPath();
        g.arc(x, y, q, 0, 7);
        g.fill();
        g.globalAlpha = 1;
      }
      if (own && n.kind !== 'small' && n.kind !== 'mut') glow(x, y, (r + 26) * k, hue, '50');
      const look = own ? 2 : way.has(n.id) ? 3 : can ? 1 : 0;
      put(stone(n.kind, n.skill || (n.kind === 'start' ? CLASSES[n.cls].basic : n.rune), hue, look), x, y - (hot ? 2 : 0), size);
      const label = n.skill ? SKILLS[n.skill].name : n.kind === 'mut' || n.kind === 'small' ? '' : n.name;
      if (!label || z < (n.skill ? 0.5 : 0.75)) continue;
      const tx = x * PX,
        ty = y * PX + r * z + 20;
      if (tx < -120 || ty < -20 || tx > innerWidth + 120 || ty > innerHeight + 20) continue;
      names.push({
        label,
        tx,
        ty,
        up: y * PX - r * z - 10,
        own,
        dim: mix('#a1988a', hue, 0.25),
        first: hot ? 3 : n.kind === 'start' ? 2 : own ? 1 : 0,
        size: n.kind === 'start' ? 26 : n.skill ? 21 : 19,
      });
    }
    // Names go under their stone, or above it if another name is there already.
    const used = [];
    for (const n of names.sort((a, b) => b.first - a.first)) {
      w.font = `${n.size}px Jersey`;
      const half = w.measureText(n.label).width / 2 + 5,
        clear = (y) => !used.some((u) => Math.abs(u.x - n.tx) < u.half + half && Math.abs(u.y - y) < 20),
        y = [n.ty, n.up].find(clear);
      if (y === undefined) continue;
      used.push({ x: n.tx, y, half });
      w.lineWidth = 5;
      w.strokeStyle = '#0a0908';
      w.strokeText(n.label, n.tx, y);
      w.fillStyle = n.own ? '#fff4d8' : n.dim;
      w.fillText(n.label, n.tx, y);
    }
  }
}
