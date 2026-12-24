import { G, el, esc } from './util.js';
import { CLASSES, newChar } from './data.js';
import { band, icon } from './sprites.js';
import { Save } from './save.js';
import { SEATS, SEAT_HUE } from './party.js';

const NAMES = {
  warden: ['Bram', 'Torvald', 'Sigrun', 'Halla'],
  stalker: ['Wren', 'Ylva', 'Eskil', 'Runa'],
  cinder: ['Isolde', 'Embla', 'Kari', 'Loke'],
  grave: ['Mordecai', 'Gudrun', 'Orm', 'Vigdis'],
};
/** A name nobody has yet. */
export const freeName = (cls) => {
  const used = new Set(Save.data.chars.map((c) => c.name));
  return NAMES[cls].find((n) => !used.has(n)) || `${NAMES[cls][0]} ${Save.data.chars.length + 1}`;
};

/** Where friends join: everybody presses a button on their own controller, picks a
 * character with it, and is in. The one on the keyboard can use the keys or the mouse. */
export class Lobby {
  /** first: the controller that asked to join, if one did. */
  constructor(ui, first) {
    this.ui = ui;
    this.drafts = []; // { input, l, i }: those who are still choosing
    this.e = ui.layer(
      `<div class="panel lobby"><header><h2>Play together</h2><p class="dim">Up to four of you on this screen, with controllers and one on the keyboard.</p></header><img class="band" alt="" src="${band(15, 50, '#a08548')}"><div class="seats"></div><div class="row"><button class="btn main" data-go>Play</button></div></div>`,
      'dim',
    );
    this.e.querySelector('[data-go]').onclick = () => ui.close();
    if (first != null) this.add(G.pads.input(first));
    this.draw();
  }
  free(input) {
    return !G.players.some((p) => p.input === input) && !this.drafts.some((d) => d.input === input);
  }
  add(input) {
    if (!this.free(input) || G.players.length + this.drafts.length >= SEATS) return;
    const taken = new Set([...G.players.map((p) => p.ch)]),
      l = Save.data.chars
        .filter((c) => !taken.has(c))
        .sort((a, b) => (b.seen || 0) - (a.seen || 0))
        .concat(Object.keys(CLASSES).map((cls) => ({ fresh: true, cls, lvl: 1, name: `New ${CLASSES[cls].name}` })));
    this.drafts.push({ input, l, i: 0 });
    G.audio.ui(1);
    this.draw();
  }
  turn(d, by) {
    d.i = (d.i + by + d.l.length) % d.l.length;
    G.audio.ui(0);
    this.draw();
  }
  take(d) {
    const o = d.l[d.i];
    // Somebody else may have taken that one in the meantime.
    if (G.players.some((p) => p.ch === o)) return this.turn(d, 1);
    this.drafts.splice(this.drafts.indexOf(d), 1);
    G.game.join(o.fresh ? newChar(o.cls, freeName(o.cls)) : o, d.input);
    this.ui.crowd();
    this.draw();
  }
  drop(d) {
    this.drafts.splice(this.drafts.indexOf(d), 1);
    G.audio.ui(2);
    this.draw();
  }
  /** The host plays with the next thing nobody uses. */
  swap() {
    const h = G.players[0],
      l = [G.input, ...G.pads.list().map((g) => G.pads.input(g.index))],
      at = l.indexOf(h.input);
    for (let i = 1; i <= l.length; i++) {
      const o = l[(at + i) % l.length];
      if (o !== h.input && this.free(o)) {
        G.pads.give(h, o);
        break;
      }
    }
    this.draw();
  }
  pad(i, x, y, b) {
    const input = G.pads.input(i),
      d = this.drafts.find((d) => d.input === input),
      p = G.players.find((p) => p.input === input);
    if (d) {
      if (x || y) this.turn(d, x || y);
      if (b === 0) this.take(d);
      if (b === 1) this.drop(d);
    } else if (p) {
      if (b === 9 || (b === 0 && p === G.players[0]) || (b === 1 && p === G.players[0])) this.ui.close();
      else if (b === 2 && p !== G.players[0]) {
        G.game.leave(p);
        this.draw();
      }
    } else if (b === 0 || b === 9) this.add(input);
  }
  /** Returns true if the key was meant for this window. */
  key(code) {
    const d = this.drafts.find((d) => d.input === G.input),
      side = { ArrowLeft: -1, KeyA: -1, ArrowUp: -1, KeyW: -1, ArrowRight: 1, KeyD: 1, ArrowDown: 1, KeyS: 1 }[code];
    if (d) {
      if (side) this.turn(d, side);
      if (code === 'Enter' || code === 'Space') this.take(d);
      if (code === 'Escape') this.drop(d);
      return true;
    }
    if ((code === 'Enter' || code === 'Space') && this.free(G.input)) {
      this.add(G.input);
      return true;
    }
    return code !== 'Escape';
  }
  draw() {
    const box = this.e.querySelector('.seats'),
      name = (input) => (input === G.input ? 'Keyboard and mouse' : `Controller ${input.pad + 1}`),
      n = (input, b) => G.pads.key(b, { input });
    box.replaceChildren();
    const used = new Set(G.players.map((p) => p.seat)),
      seats = G.players.map((p) => ({ p, seat: p.seat }));
    for (const d of this.drafts) {
      const seat = [0, 1, 2, 3].find((i) => !used.has(i));
      used.add(seat);
      seats.push({ d, seat });
    }
    const spare = G.pads.list().filter((g) => this.free(G.pads.input(g.index))).length;
    for (let seat = 0; seat < SEATS; seat++) if (!used.has(seat)) seats.push({ seat });
    for (const { p, d, seat } of seats.sort((a, b) => a.seat - b.seat)) {
      const c = p ? p.ch : d ? d.l[d.i] : null,
        input = p?.input || d?.input,
        host = p && p === G.players[0],
        e = el(
          'div',
          `seat${p ? ' in' : d ? ' picks' : ' free'}`,
          c
            ? `${icon(CLASSES[c.cls].basic, CLASSES[c.cls].hue)}<b>${esc(c.name)}</b><small>${c.fresh ? 'A new character' : `Level ${c.lvl} ${CLASSES[c.cls].name}`}</small><p class="dim">${name(input)}</p>`
            : `<b class="dim">Free</b><p class="dim">${[spare ? 'Press A on a controller' : 'Connect a controller and press A', this.free(G.input) ? 'or Enter on the keyboard' : ''].filter(Boolean).join(', ')}.</p>`,
        ),
        row = el('div', 'row'),
        btn = (t, fn, cls = '') => {
          const b = el('button', `btn small ${cls}`, t);
          b.onclick = fn;
          row.append(b);
        };
      e.style.setProperty('--hue', SEAT_HUE[seat]);
      if (d) {
        btn('&lsaquo;', () => this.turn(d, -1), 'quiet');
        btn(input.pad == null ? 'Join (Enter)' : `Join (${n(input, 'use')})`, () => this.take(d));
        btn('&rsaquo;', () => this.turn(d, 1), 'quiet');
      } else if (host) {
        if (spare || !G.players.some((q) => q.input === G.input)) btn('Use something else', () => this.swap(), 'quiet');
      } else if (p)
        btn(
          input.pad == null ? 'Leave' : `Leave (${n(input, 'second')})`,
          () => {
            G.game.leave(p);
            this.draw();
          },
          'quiet',
        );
      e.append(row);
      box.append(e);
    }
  }
}
