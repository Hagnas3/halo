import { G, angDiff, clamp, dist } from './util.js';
import { several } from './party.js';

/** What the buttons of a controller are called. The places are the same on all of them. */
const NAMES = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS'],
  ps: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', 'Minus', 'Plus', 'LS', 'RS'],
};
const ARROWS = { 12: 'D-pad up', 13: 'D-pad down', 14: 'D-pad left', 15: 'D-pad right' };
/** Which button holds which skill, from the basic attack on. */
const SLOTS = [7, 6, 2, 3, 5, 4],
  DO = { use: 0, back: 1, roll: 1, second: 2, life: 14, mana: 15, bag: 12, tree: 13, map: 8, menu: 9, prev: 4, next: 5 },
  KEYS = {
    use: 'G',
    back: 'Esc',
    roll: 'Space',
    life: '1',
    mana: '2',
    bag: 'I',
    tree: 'T',
    map: 'M',
    menu: 'Esc',
  },
  KEY_SLOTS = ['LMB', 'RMB', 'Q', 'E', 'R', 'F'];
const brand = (id = '') =>
  /054c|playstation|dualsense|dualshock|wireless controller/i.test(id) && !/xbox/i.test(id)
    ? 'ps'
    : /057e|nintendo|pro controller|joy-con/i.test(id)
      ? 'nintendo'
      : 'xbox';
/** Out of the middle, where every stick trembles a little, then evenly up to its edge. */
const stick = (x, y) => {
  const d = Math.hypot(x, y),
    k = clamp((d - 0.2) / 0.72);
  return d ? { x: (x / d) * k, y: (y / d) * k, k } : { x: 0, y: 0, k: 0 };
};

export class Pads {
  constructor() {
    this.all = new Map();
    this.last = null; // the controller used last, or null for the keyboard
    this.nudge = 0;
    this.bar = document.getElementById('keys');
  }
  list() {
    return [...(navigator.getGamepads?.() || [])].filter((g) => g?.connected);
  }
  /** Whether somebody plays with a controller. Without a player: whether one was used last. */
  on(p) {
    return p ? p.input.pad != null : this.last != null;
  }
  /** The name of a button for whoever it concerns. a: an action, or the number of a skill. */
  key(a, p = G.player) {
    const pad = p ? p.input.pad : this.last;
    if (pad == null) return typeof a === 'number' ? KEY_SLOTS[a] : KEYS[a];
    const b = typeof a === 'number' ? SLOTS[a] : DO[a];
    return NAMES[this.all.get(pad)?.brand || 'xbox'][b] || ARROWS[b];
  }
  /** Keyboard or mouse was used. */
  keys(far = 99) {
    if ((this.nudge += far) < 12 || this.last == null) return;
    this.last = null;
    this.hold(null);
    const h = G.players[0];
    if (h && !several() && !G.ui.lobby) this.give(h, G.input);
    this.look();
  }
  /** Hands somebody the keyboard or a controller. */
  give(p, input) {
    if (p.input === input) return;
    p.input.held.clear();
    p.input = input;
    G.ui.bar();
    G.ui.crowd();
  }
  input(i) {
    return (this.all.get(i) || this.add(i)).input;
  }
  add(i, id) {
    const s = {
      i,
      brand: brand(id),
      was: [],
      input: { pad: i, mx: 0, mz: 0, aim: { x: 0, z: 0 }, look: { x: 0, z: 0 }, held: new Set(), down: {} },
      wait: new Set(),
      rep: 0,
    };
    this.all.set(i, s);
    return s;
  }
  owner(i) {
    return G.players.find((p) => p.input.pad === i);
  }
  /** Buttons that are down now count again only after they were let go. */
  settle() {
    for (const s of this.all.values()) {
      s.was.forEach((v, b) => v && s.wait.add(b));
      s.input.held.clear();
    }
  }
  look() {
    document.body.classList.toggle('pad', this.last != null);
  }
  rumble(p, strong, weak, ms) {
    const i = p.input.pad;
    if (i == null || !G.ui.set.rumble) return;
    const g = navigator.getGamepads?.()[i];
    g?.vibrationActuator
      ?.playEffect?.('dual-rumble', { duration: Math.min(600, ms), strongMagnitude: clamp(strong), weakMagnitude: clamp(weak) })
      ?.catch?.(() => {});
  }

  /** Once per frame, also while the game rests. */
  update(dt) {
    this.nudge = Math.max(0, this.nudge - dt * 40);
    const l = this.list();
    for (const p of G.players) if (p.input.pad != null && !l.some((g) => g.index === p.input.pad)) this.gone(p);
    for (const g of l) {
      const s = this.all.get(g.index) || this.add(g.index, g.id);
      s.brand = brand(g.id);
      const now = g.buttons.map((b) => b.pressed || b.value > 0.4),
        A = stick(g.axes[0] || 0, g.axes[1] || 0),
        B = stick(g.axes[2] || 0, g.axes[3] || 0),
        hit = new Set();
      now.forEach((v, b) => {
        if (v && !s.was[b] && !s.wait.has(b)) hit.add(b);
        if (!v) s.wait.delete(b);
      });
      s.was = now;
      s.now = now;
      s.A = A;
      s.B = B;
      s.hit = hit;
      if (hit.size || A.k > 0.3 || B.k > 0.3) this.used(s);
      this.act(s, dt);
    }
    this.focus();
    this.prompt();
  }
  used(s) {
    const h = G.players[0];
    if (h && !several() && !G.ui.lobby) {
      // Playing alone, whatever is touched is what you play with. A second controller asks to join.
      const cur = h.input.pad;
      if (cur != null && cur !== s.i) return;
      this.give(h, s.input);
    }
    if (this.last !== s.i) {
      this.last = s.i;
      this.nudge = 0;
      this.look();
      G.audio.start();
    }
  }
  /** Somebody's controller ran out of power or was pulled out. */
  gone(p) {
    if (!several()) {
      this.last = null;
      this.look();
      this.give(p, G.input);
    } else if (p.lostPad) return;
    p.lostPad = true;
    p.input.held.clear();
    p.input.mx = p.input.mz = 0;
    if (G.state === 'play' && !G.ui.panel && !G.players[0].dead) G.ui.open('menu', G.players[0]);
    G.ui.call(several() ? `The controller of ${p.ch.name} is gone.` : 'The controller is gone.', 4);
  }

  act(s, dt) {
    const ui = G.ui,
      p = this.owner(s.i),
      { hit, input } = s;
    if (p) p.lostPad = false;
    if (ui.lobby) {
      this.step(s, dt, (x, y) => ui.lobby.pad(s.i, x, y, null));
      for (const b of hit) ui.lobby?.pad(s.i, 0, 0, b);
      return;
    }
    if (G.state !== 'play' || ui.panel) {
      if (p) {
        input.held.clear();
        input.mx = input.mz = 0;
      }
      // One's own window, or one that is for all.
      if (G.state !== 'play' || ui.panel === 'dead' || p === ui.who) this.menu(s, dt);
      return;
    }
    if (!p) {
      if (G.players.length && (hit.has(DO.menu) || hit.has(DO.use))) ui.openLobby(s.i);
      return;
    }
    this.steer(s, p);
    if (hit.has(DO.menu)) return ui.open('menu', p);
    if (hit.has(DO.map)) ui.toggleMap();
    if (hit.has(DO.bag)) return ui.open('bag', p);
    if (hit.has(DO.tree)) return ui.open('tree', p);
    if (hit.has(DO.use) && p.spot) return G.game.use(p);
    if (hit.has(DO.roll)) p.roll();
    if (hit.has(DO.life)) p.flask(0);
    if (hit.has(DO.mana)) p.flask(1);
    SLOTS.forEach((b, i) => (s.now[b] && !s.wait.has(b) ? input.held.add(i) : input.held.delete(i)));
  }
  /** Left stick walks. The right one aims, and without it you aim at whoever stands where you are heading. */
  steer(s, p) {
    const I = s.input,
      y = G.gfx.yaw,
      turn = (x, v) => [x * Math.cos(y) + v * Math.sin(y), -x * Math.sin(y) + v * Math.cos(y)];
    [I.mx, I.mz] = turn(s.A.x, s.A.y);
    const [ax, az] = turn(s.B.x, s.B.y),
      aiming = s.B.k > 0.25,
      walking = s.A.k > 0.2,
      rot = aiming ? Math.atan2(ax, az) : walking ? Math.atan2(I.mx, I.mz) : (s.rot ?? p.rot);
    s.rot = rot;
    let best = null,
      least = 1e9;
    for (const f of G.near || []) {
      if (f.gone || f.away || f.hush || f.coming) continue;
      const d = dist(p, f);
      if (d > 14) continue;
      const off = Math.abs(angDiff(rot, Math.atan2(f.x - p.x, f.z - p.z))),
        wide = aiming ? 0.2 + 0.6 / Math.max(1, d) : d < 5 ? 3.2 : 1;
      if (off > wide) continue;
      // Near and in front counts most. It stays with the one it has.
      const v = d * (1 + off * (aiming ? 5 : 1.1)) * (f === s.at ? 0.75 : 1);
      if (v < least) {
        least = v;
        best = f;
      }
    }
    s.at = best;
    I.aiming = aiming;
    const far = aiming ? 2.5 + s.B.k * 8 : 6;
    I.aim.x = best ? best.x : p.x + Math.sin(rot) * far;
    I.aim.z = best ? best.z : p.z + Math.cos(rot) * far;
    I.look.x = p.x + (aiming ? ax * 9 : 0);
    I.look.z = p.z + (aiming ? az * 9 : 0);
  }

  // Windows ------------------------------------------------------------------------
  /** Calls fn once per push of the stick or the cross, and again while it is held. */
  step(s, dt, fn) {
    const n = s.now,
      off = (b) => n[b] && !s.wait.has(b),
      x = (off(15) ? 1 : 0) - (off(14) ? 1 : 0) || (Math.abs(s.A.x) > 0.5 && Math.abs(s.A.x) > Math.abs(s.A.y) ? Math.sign(s.A.x) : 0),
      y = x ? 0 : (off(13) ? 1 : 0) - (off(12) ? 1 : 0) || (Math.abs(s.A.y) > 0.5 ? Math.sign(s.A.y) : 0),
      k = x + y * 2;
    if (!k) {
      s.dir = 0;
      return;
    }
    if (k !== s.dir) {
      s.dir = k;
      s.rep = 0.36;
      fn(x, y);
    } else if ((s.rep -= dt) <= 0) {
      s.rep = 0.11;
      fn(x, y);
    }
  }
  menu(s, dt) {
    const ui = G.ui,
      { hit } = s,
      tree = ui.tree && !ui.pop && !ui.tree.low ? ui.tree : null;
    if (tree) {
      tree.pad = true;
      this.step(s, dt, (x, y) => tree.hop(x, y));
      if (hit.has(0)) tree.click(false);
      if (hit.has(2)) tree.click(true);
      if (hit.has(6)) tree.zoom(-1);
      if (hit.has(7)) tree.zoom(1);
      if (hit.has(3)) {
        tree.low = true;
        this.hold(tree.deck.querySelector('button'));
      }
    } else {
      this.step(s, dt, (x, y) => this.go(x, y));
      if (hit.has(0)) this.press();
      if (hit.has(2)) this.sel?.isConnected && this.sel.oncontextmenu?.(new MouseEvent('contextmenu'));
      if (ui.tree && hit.has(3)) this.up();
      const box = this.sel?.isConnected && this.scroller(this.sel);
      if (box && s.B.k > 0.1) box.scrollTop += s.B.y * 900 * dt;
    }
    if (hit.has(1)) this.back();
    if (hit.has(DO.menu) && G.state === 'play' && ui.panel !== 'dead') ui.close();
    if ((hit.has(4) || hit.has(5)) && (ui.panel === 'bag' || ui.panel === 'tree')) ui.open(ui.panel === 'bag' ? 'tree' : 'bag', ui.who);
  }
  up() {
    G.ui.tree.low = false;
    this.hold(null);
  }
  back() {
    const ui = G.ui;
    if (ui.pop) {
      const was = ui.popAt;
      ui.unpop();
      this.hold(was);
      return;
    }
    if (ui.tree?.low) return this.up();
    // The button that leads back, if there is one, does more than closing.
    const b = ui.root.querySelector('[data-back],[data-n]:not(input),[data-b]');
    if (b) b.click();
    else if (G.state === 'play') ui.close();
  }
  /** Everything one can choose now. */
  things() {
    const ui = G.ui,
      from = ui.pop || (ui.tree ? ui.tree.deck : ui.root);
    return [...from.querySelectorAll('button:not(:disabled),input')].filter((e) => !e.matches('.cell.empty,.close') && e.offsetWidth);
  }
  scroller(e) {
    for (let p = e.parentElement; p; p = p.parentElement)
      if (p.scrollHeight > p.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
    return null;
  }
  hold(e) {
    const o = this.sel;
    if (o === e) return;
    if (o) {
      o.classList.remove('sel');
      o.dispatchEvent(new PointerEvent('pointerleave'));
    }
    this.sel = e || null;
    if (!e) return G.ui.hint();
    e.classList.add('sel');
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect();
    this.at = [r.left + r.width / 2, r.top + r.height / 2];
    // Looking elsewhere calls off a question, as a click elsewhere does.
    e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 5 }));
    e.dispatchEvent(new PointerEvent('pointerenter'));
  }
  /** Keeps something chosen while a controller is used, also when a window was drawn anew. */
  focus() {
    const ui = G.ui,
      open = this.last != null && !ui.lobby && (G.state !== 'play' || ui.panel) && !(ui.tree && !ui.tree.low && !ui.pop);
    if (!open) {
      if (this.sel) this.hold(null);
      this.page = null;
      return;
    }
    const page = ui.pop || ui.root.firstChild;
    if (this.sel?.isConnected && !this.sel.disabled && this.page === page) return;
    const l = this.things();
    if (!l.length) return;
    let e;
    if (this.page !== page || !this.at)
      e = l.find((b) => b.matches('.on')) || l.find((b) => b.matches('.btn.main,.go')) || l.find((b) => b.matches('.grid .cell')) || l[0];
    else {
      const d = (b) => {
        const r = b.getBoundingClientRect();
        return Math.hypot(r.left + r.width / 2 - this.at[0], r.top + r.height / 2 - this.at[1]);
      };
      e = l.reduce((a, b) => (d(b) < d(a) ? b : a));
    }
    this.page = page;
    this.sel = null;
    this.hold(e);
  }
  /** To the next thing in that direction. */
  go(x, y) {
    const o = this.sel;
    if (!o?.isConnected) return;
    if (o.type === 'range' && x) {
      o.value = +o.value + x * (o.step || 1);
      o.dispatchEvent(new Event('input'));
      return;
    }
    const a = o.getBoundingClientRect();
    let b = null,
      least = 1e9;
    for (const e of this.things()) {
      if (e === o) continue;
      const r = e.getBoundingClientRect(),
        mx = r.left + r.width / 2 - a.left - a.width / 2,
        my = r.top + r.height / 2 - a.top - a.height / 2,
        along = x ? mx * x : my * y;
      if (along < 6) continue;
      const gap = x ? Math.max(0, r.top - a.bottom, a.top - r.bottom) : Math.max(0, r.left - a.right, a.left - r.right),
        edge = Math.max(0, x > 0 ? r.left - a.right : x < 0 ? a.left - r.right : y > 0 ? r.top - a.bottom : a.top - r.bottom),
        v = edge + gap * 3 + Math.abs(x ? my : mx) * 0.3 + along * 0.05;
      if (v < least) {
        least = v;
        b = e;
      }
    }
    if (!b) return;
    this.hold(b);
    G.audio.ui(0);
  }
  press() {
    const e = this.sel;
    if (!e?.isConnected || e.disabled) return;
    if (e.type === 'range') return;
    e.click();
  }

  /** The line that says what the buttons do in a window. */
  prompt() {
    const ui = G.ui,
      open = this.last != null && (G.state !== 'play' || ui.panel);
    let l = [];
    if (open && !ui.lobby) {
      const n = NAMES[this.all.get(this.last)?.brand || 'xbox'],
        swap = [`${n[4]} ${n[5]}`, ui.panel === 'bag' ? 'Skill tree' : 'Gear'];
      if (ui.tree && !ui.tree.low && !ui.pop)
        l = [
          [n[0], 'Learn'],
          ...(G.world.type === 'camp' ? [[n[2], 'Take back']] : []),
          [n[3], 'Skills on your buttons'],
          [`${n[6]} ${n[7]}`, 'Zoom'],
          swap,
          [n[1], 'Close'],
        ];
      else {
        l = [[n[0], this.sel?.type === 'checkbox' ? 'On or off' : 'Choose']];
        if (this.sel?.type === 'range') l = [['Left, right', 'Change']];
        if (this.sel?.oncontextmenu) l.push([n[2], this.sel.classList.contains('arm') ? 'Salvage it' : 'Salvage']);
        if (ui.panel === 'bag') l.push(swap);
        if (ui.pop || ui.tree?.low || ui.root.querySelector('[data-back],[data-b]')) l.push([n[1], 'Back']);
        else if (G.state === 'play' && ui.panel !== 'dead') l.push([n[1], 'Close']);
      }
    }
    const t = l.map(([a, b]) => `<span><kbd>${a}</kbd>${b}</span>`).join('');
    if (t !== this.shown) {
      this.shown = t;
      this.bar.innerHTML = t;
      this.bar.classList.toggle('on', !!t);
    }
  }
}
