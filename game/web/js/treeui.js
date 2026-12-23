import { G, clamp, damp, el, esc } from './util.js';
import { CLASSES, TREE, canTake, connected, pointsFor, statLine } from './data.js';
import { SKILLS } from './skills.js';
import { RUNES, runeAt, runeCanvas, stone } from './sprites.js';

const SIZE = { small: 15, big: 24, key: 28, skill: 33, mut: 18, start: 39 },
  STEPS = [0.3, 0.5, 0.75, 1, 1.5, 2],
  /** One drawn pixel covers this many of the page's. */
  PX = 2;
export const refundCost = (ch) => 4 + ch.lvl * 2;

/** The skill tree: drag to move, wheel to zoom, click to learn. */
export class TreeUI {
  constructor(root, ui) {
    this.ui = ui;
    this.ch = G.player.ch;
    const s = TREE[this.ch.cls + '.S'];
    this.cx = s.x * 3.6;
    this.cy = s.y * 3.6;
    this.z = 0.4;
    this.zt = 1;
    this.t = 0;
    this.cv = el('canvas', 'treecv');
    this.tx = el('canvas', 'treewords');
    this.tip = el('div', 'tip treetip');
    this.head = el('div', 'treehead');
    root.append(this.cv, this.tx, this.head, this.tip);
    this.mouse = { x: -1, y: -1 };
    this.flash = new Map();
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
        const i = STEPS.indexOf(this.zt);
        this.zt = STEPS[clamp(i + (e.deltaY < 0 ? 1 : -1), 0, STEPS.length - 1)];
      },
      { passive: false },
    );
    this.words();
  }
  off() {
    removeEventListener('resize', this.fit);
  }
  get left() {
    return pointsFor(this.ch) - (this.ch.nodes.length - 1);
  }
  words() {
    this.head.innerHTML = `<h2>Runes of the World Tree</h2><p><b>${this.left}</b> ${this.left === 1 ? 'point' : 'points'} to spend</p><p class="dim">${G.world.type === 'camp' ? `Right-click a node to take it back for ${refundCost(this.ch)} embers. You have ${this.ch.embers}.` : 'Drag to look around. In Lastlight you can take nodes back.'}</p>`;
  }
  at() {
    const x = (this.mouse.x - innerWidth / 2) / this.z + this.cx,
      y = (this.mouse.y - innerHeight / 2) / this.z + this.cy;
    let b = null,
      bd = 9;
    for (const n of Object.values(TREE)) {
      const d = Math.hypot(n.x - x, n.y - y) - SIZE[n.kind];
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
        if (!(l in from) && (TREE[l].kind !== 'start' || has.has(l))) {
          from[l] = k;
          q.push(l);
        }
    }
    return [];
  }
  over() {
    const n = this.at();
    if (n === this.hot) {
      this.move();
      return;
    }
    this.hot = n;
    this.way = n ? this.path(n.id) : [];
    this.cv.style.cursor = n ? 'pointer' : 'grab';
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
        big: 'Bound runes',
        key: 'Oath, changes the rules',
        mut: `Changes ${n.of ? SKILLS[n.of].name : ''}`,
        start: 'Start',
      }[n.kind];
      const one = n.kind === 'small' && RUNES[n.rune][0];
      h = `<h4>${esc(one ? n.rune[0].toUpperCase() + n.rune.slice(1) : n.name)}</h4><p class="kind">${one ? `Rune of ${one}` : label}</p>${
        n.mods
          ? Object.entries(n.mods || {})
              .map(([k, v]) => `<p class="mod">${statLine(k, v)}</p>`)
              .join('')
          : ''
      }${n.rule ? `<p class="rule">${esc(n.rule)}</p>` : ''}${n.text ? `<p class="lore">${esc(n.text)}</p>` : ''}`;
    }
    if (n.kind !== 'start')
      h += `<p class="act">${own ? 'Learned' : this.way.length <= this.left && this.way.length ? `Click to learn${this.way.length > 1 ? `, ${this.way.length} points` : ''}` : `${this.way.length} ${this.way.length === 1 ? 'point' : 'points'} away`}</p>`;
    this.tip.innerHTML = h;
    this.tip.classList.add('on');
    this.move();
    if (n) G.audio.ui(0);
  }
  move() {
    const t = this.tip,
      w = t.offsetWidth,
      h = t.offsetHeight;
    t.style.transform = `translate(${Math.min(innerWidth - w - 16, this.mouse.x + 22)}px,${clamp(this.mouse.y - h / 2, 16, innerHeight - h - 16)}px)`;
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
    }
    G.player.refresh();
    G.game.save();
    this.hot = null;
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
      X = (x) => ox + x * k,
      Y = (y) => oy + y * k,
      put = (c, x, y, s = 1) => {
        const a = c.width * z * s,
          b = c.height * z * s;
        if (x < -a || y < -b || x > W + a || y > H + b) return;
        g.drawImage(c, Math.round(x - a / 2), Math.round(y - b / 2), Math.round(a), Math.round(b));
      };
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#0a0908';
    g.fillRect(0, 0, W, H);
    for (const c in CLASSES) {
      const s = TREE[c + '.S'],
        x = X(s.x * 8.5),
        y = Y(s.y * 8.5),
        q = 640 * k,
        l = g.createRadialGradient(x, y, 0, x, y, q);
      l.addColorStop(0, CLASSES[c].hue + (c === this.ch.cls ? '22' : '10'));
      l.addColorStop(1, CLASSES[c].hue + '00');
      g.fillStyle = l;
      g.fillRect(x - q, y - q, q * 2, q * 2);
    }
    // Three rings of runes, cut into the dark behind the stones.
    for (const [rad, n, c, spin] of [
      [250, 24, '#2c261f', 0.006],
      [655, 48, '#241f1a', -0.004],
      [1215, 72, '#3a3126', 0.003],
    ])
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + this.t * spin;
        put(runeCanvas(runeAt(i * 5 + n), c), X(Math.cos(a) * rad), Y(Math.sin(a) * rad), 1.4);
      }
    for (const n of Object.values(TREE))
      for (const l of n.link) {
        if (l < n.id) continue;
        const m = TREE[l],
          on = has.has(n.id) && has.has(l),
          near = (way.has(n.id) && (way.has(l) || has.has(l))) || (way.has(l) && has.has(n.id)),
          far = Math.hypot(m.x - n.x, m.y - n.y),
          mx = (n.x + m.x) / 2,
          my = (n.y + m.y) / 2,
          r = Math.hypot(mx, my) || 1,
          o = far > 120 ? 0 : far * 0.09;
        // A root of the tree: dark outside, lit inside once you own both ends.
        for (const [c, t] of [
          ['#050404', 6],
          [on ? CLASSES[n.cls].hue : near ? '#e8dcc0' : '#4a3d30', 2.6],
        ]) {
          g.beginPath();
          g.moveTo(X(n.x), Y(n.y));
          g.quadraticCurveTo(X(mx + (mx / r) * o), Y(my + (my / r) * o), X(m.x), Y(m.y));
          g.strokeStyle = c;
          g.lineWidth = Math.max(1, t * z);
          g.stroke();
        }
      }
    w.setTransform(this.d, 0, 0, this.d, 0, 0);
    w.clearRect(0, 0, innerWidth, innerHeight);
    w.textAlign = 'center';
    w.lineJoin = 'round';
    const names = [];
    for (const n of Object.values(TREE)) {
      const own = has.has(n.id),
        can = !own && n.link.some((l) => has.has(l)),
        hot = this.hot === n,
        hue = CLASSES[n.cls].hue,
        x = X(n.x),
        y = Y(n.y),
        r = SIZE[n.kind],
        f = this.flash.get(n.id);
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
      const look = own || way.has(n.id) ? 2 : can ? 1 : 0;
      put(stone(n.kind, n.skill || (n.kind === 'start' ? CLASSES[n.cls].basic : n.rune), hue, look), x, y - (hot ? 2 : 0));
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
      w.fillStyle = n.own ? '#f1e6cc' : '#a1988a';
      w.fillText(n.label, n.tx, y);
    }
  }
}
