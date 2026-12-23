import { G, clamp, damp, el, esc } from './util.js';
import { CLASSES, TREE, canTake, connected, pointsFor, statLine } from './data.js';
import { SKILLS } from './skills.js';
import { drawIcon } from './icons.js';

const SIZE = { small: 11, big: 20, key: 26, skill: 29, mut: 17, start: 34 };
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
    this.tip = el('div', 'tip treetip');
    this.head = el('div', 'treehead');
    root.append(this.cv, this.head, this.tip);
    this.mouse = { x: -1, y: -1 };
    this.flash = new Map();
    const fit = () => {
      const d = Math.min(devicePixelRatio || 1, 2);
      this.cv.width = innerWidth * d;
      this.cv.height = innerHeight * d;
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
        this.zt = clamp(this.zt * (e.deltaY < 0 ? 1.15 : 0.87), 0.26, 1.7);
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
    this.head.innerHTML = `<h2>Skill tree</h2><p><b>${this.left}</b> ${this.left === 1 ? 'point' : 'points'} to spend</p><p class="dim">${G.world.type === 'camp' ? `Right-click a node to take it back for ${refundCost(this.ch)} embers. You have ${this.ch.embers}.` : 'Drag to look around. In Lastlight you can take nodes back.'}</p>`;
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
      const label = { small: 'Path', big: 'Notable', key: 'Rule', mut: `Changes ${n.of ? SKILLS[n.of].name : ''}`, start: 'Start' }[n.kind];
      h = `<h4>${esc(
        n.name ||
          Object.keys(n.mods)
            .map((k) => statLine(k, n.mods[k]))
            .join(', '),
      )}</h4><p class="kind">${label}</p>${
        n.name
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
    this.z = damp(this.z, this.zt, 7, dt);
    const g = this.cv.getContext('2d'),
      d = this.d,
      has = new Set(this.ch.nodes),
      way = new Set(this.way || []);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#07080b';
    g.fillRect(0, 0, this.cv.width, this.cv.height);
    g.setTransform(d * this.z, 0, 0, d * this.z, (innerWidth / 2 - this.cx * this.z) * d, (innerHeight / 2 - this.cy * this.z) * d);
    for (const c in CLASSES) {
      const s = TREE[c + '.S'],
        k = 8.5,
        x = s.x * k,
        y = s.y * k,
        q = g.createRadialGradient(x, y, 0, x, y, 640);
      q.addColorStop(0, CLASSES[c].hue + (c === this.ch.cls ? '30' : '16'));
      q.addColorStop(1, CLASSES[c].hue + '00');
      g.fillStyle = q;
      g.fillRect(x - 640, y - 640, 1280, 1280);
    }
    g.lineCap = 'round';
    for (const n of Object.values(TREE))
      for (const l of n.link) {
        if (l < n.id) continue;
        const m = TREE[l],
          on = has.has(n.id) && has.has(l),
          w = (way.has(n.id) && (way.has(l) || has.has(l))) || (way.has(l) && has.has(n.id));
        g.beginPath();
        g.moveTo(n.x, n.y);
        const far = Math.hypot(m.x - n.x, m.y - n.y),
          mx = (n.x + m.x) / 2,
          my = (n.y + m.y) / 2,
          r = Math.hypot(mx, my) || 1,
          o = far > 120 ? 0 : far * 0.09;
        g.quadraticCurveTo(mx + (mx / r) * o, my + (my / r) * o, m.x, m.y);
        g.strokeStyle = on ? CLASSES[n.cls].hue : w ? '#f1e6cc' : '#2b2f38';
        g.lineWidth = on ? 4 : w ? 3 : 2;
        g.globalAlpha = on ? 0.95 : 1;
        if (on) {
          g.shadowColor = CLASSES[n.cls].hue;
          g.shadowBlur = 10;
        }
        g.stroke();
        g.shadowBlur = 0;
      }
    g.globalAlpha = 1;
    for (const n of Object.values(TREE)) {
      const own = has.has(n.id),
        can = !own && n.link.some((l) => has.has(l)),
        hot = this.hot === n,
        hue = CLASSES[n.cls].hue;
      let r = SIZE[n.kind] * (hot ? 1.13 : 1);
      const f = this.flash.get(n.id);
      if (f) {
        this.flash.set(n.id, Math.max(0, f - dt * 1.3));
        g.globalAlpha = f;
        g.strokeStyle = hue;
        g.lineWidth = 3;
        g.beginPath();
        g.arc(n.x, n.y, r + (1 - f) * 60, 0, 7);
        g.stroke();
        g.globalAlpha = 1;
      }
      g.beginPath();
      if (n.kind === 'big' || n.kind === 'mut') {
        const k = n.kind === 'big' ? 4 : 3;
        for (let i = 0; i < k * 2; i++) {
          const a = (i / k) * Math.PI - Math.PI / 2,
            q = i % 2 ? r * (k === 4 ? 0.8 : 0.62) : r * 1.12;
          g[i ? 'lineTo' : 'moveTo'](n.x + Math.cos(a) * q, n.y + Math.sin(a) * q);
        }
        g.closePath();
      } else if (n.kind === 'key') {
        for (let i = 0; i < 6; i++) g[i ? 'lineTo' : 'moveTo'](n.x + Math.cos((i * Math.PI) / 3) * r, n.y + Math.sin((i * Math.PI) / 3) * r);
        g.closePath();
      } else g.arc(n.x, n.y, r, 0, 7);
      g.fillStyle = own ? (n.kind === 'small' ? hue : '#1d1812') : '#12151a';
      if (own) {
        g.shadowColor = hue;
        g.shadowBlur = n.kind === 'small' ? 9 : 22;
      }
      g.fill();
      g.shadowBlur = 0;
      g.lineWidth = n.kind === 'small' ? 2 : 3;
      g.strokeStyle = own ? hue : way.has(n.id) ? '#f1e6cc' : can ? '#a89a7c' : n.kind === 'small' ? '#3a3f49' : '#565b66';
      if (can && this.left > 0 && !hot) {
        g.globalAlpha = 0.65 + 0.35 * Math.sin(this.t * 4);
      }
      g.stroke();
      g.globalAlpha = 1;
      if (n.skill) drawIcon(g, n.skill, n.x, n.y, r * 1.2, own ? hue : '#8b8f99');
      else if (n.kind === 'start') drawIcon(g, CLASSES[n.cls].basic, n.x, n.y, r * 1.15, hue);
      else if (n.kind === 'key') {
        g.fillStyle = own ? hue : '#8b8f99';
        g.beginPath();
        g.arc(n.x, n.y, 7, 0, 7);
        g.fill();
      }
      if (n.name && n.kind !== 'mut' && this.z > 0.62) {
        g.font = `${n.kind === 'start' ? 22 : 15}px Grenze`;
        g.textAlign = 'center';
        g.fillStyle = own ? '#f1e6cc' : '#8b8f99';
        g.fillText(n.name, n.x, n.y + r + 20);
      } else if (n.skill && this.z > 0.5) {
        g.font = '600 17px Grenze';
        g.textAlign = 'center';
        g.fillStyle = own ? '#f1e6cc' : '#b0b3ba';
        g.fillText(SKILLS[n.skill].name, n.x, n.y + r + 20);
      }
    }
  }
}
