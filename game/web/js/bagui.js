/** The window for gear: the hero wearing it, the bag, and the work of the two crafters. */
import * as T from '../lib/three.js';
import { G, dampAng, el, esc, fmt } from './util.js';
import { Rigs } from './rigs.js';
import { statIcon, statRow } from './staticons.js';
import { best, better } from './worth.js';
import {
  BAG,
  CLASSES,
  CRAFT,
  GEMS,
  RARITY,
  RUNE_TRAITS,
  SLOTS,
  cutCost,
  drillCost,
  count,
  engraveCost,
  gemKey,
  gemMod,
  gemName,
  gemOf,
  give,
  greatRunes,
  maxSockets,
  runeMod,
  runeName,
  salvage,
  sortBag,
  spend,
  statLine,
} from './data.js';
import { band, emptyIcon, gemIcon, heartIcon, itemIcon, runeIcon } from './sprites.js';

const $ = (s, r = document) => r.querySelector(s);
const TYPE = { fire: 'Fire', cold: 'Cold', light: 'Lightning', shadow: 'Shadow' };
const runeText = (r, il) => RUNE_TRAITS[r] || statLine(...runeMod(r, il));
export const runeLine = (r, il) => (RUNE_TRAITS[r] ? `<p class="rule">${RUNE_TRAITS[r]}</p>` : statRow(...runeMod(r, il), 'mod blue'));

// The hero in the middle -----------------------------------------------------------
const W = 104,
  H = 156;
/** Where a line from each place meets the body, in pixels of the picture. */
const TOUCH = { helm: [52, 24], amulet: [54, 47], chest: [58, 58], weapon: [26, 40], gloves: [30, 72], ring: [74, 84], boots: [46, 136] };
class Doll {
  constructor(canvas) {
    canvas.width = W;
    canvas.height = H;
    this.g = canvas.getContext('2d');
    this.im = new ImageData(W, H);
    this.scene = new T.Scene();
    this.cam = new T.PerspectiveCamera(17, W / H, 1, 40);
    this.cam.position.set(0, 1.6, 9.6);
    this.cam.lookAt(0, 1.02, 0);
    const key = new T.DirectionalLight(0xffe4c0, 4.2),
      rim = new T.DirectionalLight(0x7090ff, 2.4);
    key.position.set(-2, 3.4, 4);
    rim.position.set(3, 2, -3);
    this.scene.add(new T.HemisphereLight(0xb8c4e8, 0x4a3424, 2.4), key, rim);
    this.rigs = new Rigs(this.scene);
    this.t = 0;
    this.rot = this.to = 0.35;
    canvas.onpointerdown = (e) => {
      const x = e.clientX,
        r = this.to;
      canvas.setPointerCapture(e.pointerId);
      canvas.onpointermove = (m) => (this.to = r + (m.clientX - x) * 0.012);
    };
    canvas.onpointerup = canvas.onpointercancel = () => (canvas.onpointermove = null);
  }
  dress(cls, eq) {
    this.cls = cls;
    this.rigs.dress('doll', cls, eq, true);
  }
  draw(dt) {
    this.t += dt;
    this.rot = dampAng(this.rot, this.to, 10, dt);
    if ((this.wait = (this.wait || 0) - dt) > 0) return;
    this.wait = 0.045;
    this.rigs.add('doll', {
      x: 0,
      y: 0,
      z: 0,
      rot: this.rot + Math.sin(this.t * 0.5) * 0.12,
      clock: this.t,
      seed: 0,
      walk: 0,
      run: 0,
      scale: 1,
      act: { n: this.cls === 'stalker' ? 'showL' : 'show', t: 0.5 },
    });
    this.rigs.done();
    const a = G.gfx.still(this.scene, this.cam, W, H),
      d = this.im.data,
      on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && a[((H - 1 - y) * W + x) * 4 + 3] > 100;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4,
          j = ((H - 1 - y) * W + x) * 4,
          solid = on(x, y);
        // The same steps of colour and the same dark line as in the world.
        for (let k = 0; k < 3; k++) d[i + k] = solid ? (Math.floor(Math.pow(a[j + k] / 255, 0.4545) * 26 + ((x + y) % 2) * 0.5) / 26) * 255 : 8;
        d[i + 3] = solid ? 255 : on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1) ? 255 : 0;
      }
    this.g.putImageData(this.im, 0, 0);
  }
  off() {
    for (const r of this.rigs.map.values()) for (const { m } of r.b) m?.geometry.dispose();
  }
}

/** mode: undefined for the bag, 'smith' for Orla, 'gems' for Dvalin. */
export function openBag(ui, mode) {
  const c = G.player.ch,
    title = { smith: 'Orla, the smith', gems: 'Dvalin, the gem cutter' }[mode] || 'Gear',
    side = (l) => l.map((s) => `<div class="wear" data-s="${s}"></div>`).join(''),
    e = ui.layer(
      `<div class="panel wide gear${mode ? ' forging' : ''}"><header><h2>${title}</h2><p class="dim em"></p></header><img class="band" alt="" src="${band(9, 50, '#a08548')}"><div class="cols"><section class="me"><div class="body"><div>${side(['helm', 'weapon', 'gloves', 'boots'])}</div><div class="stand"><canvas class="lines"></canvas><canvas class="doll"></canvas><small class="dim try"></small></div><div>${side(['amulet', 'chest', 'ring'])}</div></div><div class="stats"></div></section><section><div class="grid"></div><div class="row tools"><button class="btn small" data-j="0">Salvage common</button><button class="btn small" data-j="1">Salvage common and magic</button><button class="btn small quiet" data-sort>Sort</button><button class="btn small" data-best></button></div><p class="dim how"></p></section>${mode ? '<section class="forge"></section>' : ''}</div></div>`,
    );
  ui.x($('.panel', e));
  $('.how', e).textContent =
    {
      smith: 'Click an item to work on it, then a rune to engrave it.',
      gems: 'Click an item to work on it, then a gem to set it.',
    }[mode] ||
    `${G.pads.on(G.player) ? `Press ${G.pads.key('use')} to wear, and ${G.pads.key('second')} twice to salvage for embers.` : 'Click to wear. Right-click twice to salvage for embers.'} A green arrow marks what is better for you than what you wear.`;
  const doll = (ui.doll = new Doll($('.doll', e))),
    look = (it) => {
      const can = it && (!it.cls || it.cls === c.cls) && c.eq[it.slot] !== it;
      doll.dress(c.cls, can ? { ...c.eq, [it.slot]: it } : c.eq);
      $('.try', e).textContent = can ? 'Trying it on' : 'Drag to turn';
    };
  let sel = null,
    arm = null, // what the next right-click will salvage
    pick = null; // the rune chosen for engraving

  // Asking before something is broken up. Any other click calls it off.
  const disarm = () => {
    if (!arm) return;
    arm.classList.remove('arm');
    if (arm.was) arm.innerHTML = arm.was;
    arm = null;
  };
  const guard = (ev) => {
    if (!e.isConnected) return removeEventListener('pointerdown', guard, true);
    if (!arm || (arm.contains(ev.target) && ev.button === (arm.was ? 0 : 2))) return;
    // The click that calls it off does nothing else to the item.
    if (ev.button === 0 && arm.contains(ev.target)) arm.hold = true;
    disarm();
  };
  addEventListener('pointerdown', guard, true);

  const cell = (it, slot) => {
    const b = el(
      'button',
      'cell' + (it ? '' : ' empty') + (it?.fresh ? ' fresh' : '') + (it && it === sel ? ' on' : '') + (it?.cls && it.cls !== c.cls ? ' off' : ''),
      it
        ? itemIcon(it) + (!slot && better(it, c) ? `<i class="up${top[it.slot] === it ? ' top' : ''}"></i>` : '')
        : slot
          ? emptyIcon(slot, c.cls)
          : '',
    );
    if (it) {
      b.style.setProperty('--hue', RARITY[it.rar].c);
      if (!mode || it !== sel) ui.tipOn(b, () => ui.itemText(it, !slot));
      b.addEventListener('pointerenter', () => look(it));
      b.addEventListener('pointerleave', () => look(null));
    }
    return b;
  };
  const choose = (it) => {
    sel = it;
    pick = null;
    ui.hint();
    draw();
  };
  /** Runes, gems and hearts: one cell for each kind, with how many there are. */
  const heap = (it) => {
    const [icon, hue, tip] = {
        rune: () => [runeIcon(it.k), RARITY[greatRunes.includes(it.k) ? 3 : 1].c, () => runeTip(it.k, (mode && sel?.il) || c.lvl)],
        gem: () => [gemIcon(it.k), GEMS[gemOf(it.k)[0]].c, () => gemTip(it.k)],
        heart: () => [heartIcon(), RARITY[2].c, () => heartTip()],
      }[it.st](),
      wanted = !mode || !sel || it.st === (mode === 'gems' ? 'gem' : 'rune'),
      b = el(
        'button',
        `cell heap${it.fresh ? ' fresh' : ''}${it.st === 'rune' && it.k === pick ? ' on' : ''}${wanted ? '' : ' off'}`,
        `${icon}<i>${it.n > 1 ? it.n : ''}</i>`,
      );
    b.style.setProperty('--hue', hue);
    ui.tipOn(b, tip);
    return b;
  };
  const use = (it) => {
    if (it.st === 'rune' && mode === 'smith' && sel) {
      pick = pick === it.k ? null : it.k;
      G.audio.ui(0);
      ui.hint();
      return draw();
    }
    if (it.st === 'gem' && mode === 'gems' && sel?.sok.includes(null)) {
      const k = it.k;
      spend(c, 'gem', k);
      sel.sok[sel.sok.indexOf(null)] = k;
      G.audio.smith(true);
      return save();
    }
    ui.call(
      mode && !sel
        ? 'Choose an item first.'
        : {
            rune: 'Orla, the smith at Lastlight, engraves runes.',
            gem: 'Dvalin, the gem cutter at Lastlight, sets gems.',
            heart: 'Orla, the smith at Lastlight, tempers magic items with it.',
          }[it.st],
      2.2,
    );
  };
  const save = () => {
    G.player.refresh();
    G.game.save();
    ui.hint();
    draw();
    $('.card', e)?.classList.add('hit');
  };
  const pay = (v) => (c.embers -= v);
  const runeTip = (r, il) =>
    `<div class="itemhead">${runeIcon(r)}<div><h4 style="color:${RARITY[greatRunes.includes(r) ? 3 : 1].c}">${greatRunes.includes(r) ? 'Great rune' : 'Rune'} ${runeName(r)}</h4><p class="kind">Orla engraves it into an item</p></div></div>${runeLine(r, il)}`;
  const heartTip = () =>
    `<div class="itemhead">${heartIcon()}<div><h4 style="color:${RARITY[2].c}">Boss heart</h4><p class="kind">Orla needs one to temper a magic item into a rare one</p></div></div>`;
  const gemTip = (k) =>
    `<div class="itemhead">${gemIcon(k)}<div><h4 style="color:${GEMS[gemOf(k)[0]].c}">${gemName(k)}</h4><p class="kind">Dvalin sets it into an item with a socket</p></div></div>${[
      ['In a weapon', 'weapon'],
      ['In armour', 'chest'],
      ['In a ring or amulet', 'ring'],
    ]
      .map(
        ([t, s]) =>
          `<p class="mod">${statIcon(gemMod(k, s)[0])}<span><span class="dim">${t}:</span> <span class="blue">${statLine(...gemMod(k, s))}</span></span></p>`,
      )
      .join('')}`;

  const smithy = (f) => {
    f.innerHTML = sel
      ? `<div class="card">${ui.itemText(sel)}</div>`
      : '<p class="dim">Orla does not look up. &ldquo;Put it on the anvil, then.&rdquo;</p>';
    if (!sel) return;
    for (const k in CRAFT) {
      const q = CRAFT[k],
        ok = q.ok(sel, c.lvl),
        cost = q.cost(sel),
        h = q.hearts?.(sel) || 0,
        b = el(
          'button',
          'btn work',
          `<b>${q.name}</b><small>${q.text}</small><span>${cost} embers${h ? `, 1 boss heart (you have ${count(c, 'heart', 'heart')})` : ''}</span>`,
        );
      b.disabled = !ok || c.embers < cost || count(c, 'heart', 'heart') < h;
      b.onclick = () => {
        pay(cost);
        if (h) spend(c, 'heart', 'heart', h);
        q.run(sel, c.lvl);
        G.audio.smith();
        G.audio.drop(Math.min(3, sel.rar + 1));
        save();
      };
      f.append(b);
    }
    const box = el('div', 'engrave', '<b>Engrave a rune</b>');
    if (!pick)
      box.append(
        el(
          'p',
          'dim',
          c.inv.some((i) => i.st === 'rune') ? 'Click a rune in your bag.' : 'You carry no runes yet. Braziers, leaders and bosses give them.',
        ),
      );
    if (pick) {
      const cost = engraveCost(sel),
        b = el(
          'button',
          'btn work',
          `<b>Engrave ${runeName(pick)}</b><small>${runeText(pick, sel.il)}${sel.rune ? `. Replaces ${runeName(sel.rune)}, which is lost` : ''}</small><span>${cost} embers</span>`,
        );
      b.disabled = c.embers < cost || sel.rune === pick;
      b.onclick = () => {
        pay(cost);
        spend(c, 'rune', pick);
        sel.rune = pick;
        pick = null;
        G.audio.smith();
        G.audio.drop(3);
        save();
      };
      box.append(b);
    }
    // The rune that was just picked comes first, right under the item.
    pick ? f.querySelector('.card').after(box) : f.append(box);
  };
  const cutter = (f) => {
    f.innerHTML = sel
      ? `<div class="card">${ui.itemText(sel)}</div>`
      : '<p class="dim">Dvalin holds a stone up to the light. &ldquo;Show me what it shall sit in.&rdquo;</p>';
    if (sel) {
      const row = el('div', 'sockets');
      sel.sok.forEach((g, i) => {
        const b = el('button', 'cell socket' + (g ? '' : ' hole'), g ? gemIcon(g) : '');
        if (g) {
          b.style.setProperty('--hue', GEMS[gemOf(g)[0]].c);
          ui.tipOn(b, () => gemTip(g) + '<p class="dim">Click to take it out</p>');
          b.onclick = () => {
            if (!give(c, 'gem', g)) return ui.call('Your bag is full.', 1.6);
            sel.sok[i] = null;
            G.audio.ui(2);
            save();
          };
        }
        row.append(b);
      });
      if (sel.sok.length) f.append(row);
      f.append(
        el(
          'p',
          'dim',
          sel.sok.includes(null) ? 'Click a gem in your bag to set it.' : sel.sok.length ? 'Every socket is filled.' : 'It has no socket yet.',
        ),
      );
      if (sel.sok.length < maxSockets(sel)) {
        const cost = drillCost(sel),
          b = el('button', 'btn work', `<b>Drill a socket</b><small>Room for one more gem</small><span>${cost} embers</span>`);
        b.disabled = c.embers < cost;
        b.onclick = () => {
          pay(cost);
          sel.sok.push(null);
          G.audio.smith(true);
          save();
        };
        f.append(b);
      }
    }
    const cuts = Object.keys(GEMS).flatMap((k) => [1, 2, 3, 4].map((g) => gemKey(k, g)).filter((k2) => count(c, 'gem', k2) >= 3)),
      box = el('div', 'engrave', '<b>Cut gems</b><p class="dim">Three of a kind become one of the next grade.</p>');
    for (const k of cuts) {
      const [n, g] = gemOf(k),
        up = gemKey(n, g + 1),
        cost = cutCost(g),
        b = el('button', 'btn cut', `${gemIcon(k)}<i>3</i><span>&rarr;</span>${gemIcon(up)}<small>${gemName(up)}</small><span>${cost} embers</span>`);
      b.disabled = c.embers < cost;
      b.onclick = () => {
        pay(cost);
        spend(c, 'gem', k, 3);
        give(c, 'gem', up, 1, true);
        G.audio.smith(true);
        G.audio.drop(1);
        save();
      };
      box.append(b);
    }
    f.append(box);
  };

  let top = {};
  const draw = () => {
    arm = null;
    top = best(c);
    const wear = $('[data-best]', e),
      n = Object.keys(top).length;
    wear.hidden = !!mode || !n;
    wear.textContent = `Wear the best (${n})`;
    $('.em', e).textContent = `${fmt(c.embers)} embers`;
    for (const s in SLOTS) {
      const d = $(`[data-s=${s}]`, e),
        it = c.eq[s],
        b = cell(it, s);
      d.replaceChildren(b, el('small', '', SLOTS[s]));
      if (it && mode) b.onclick = () => choose(it);
      else if (it && s !== 'weapon')
        b.onclick = () => {
          if (c.inv.length >= BAG) return ui.call('Your bag is full.', 1.6);
          delete c.eq[s];
          c.inv.push(it);
          G.player.refresh();
          G.audio.ui(2);
          ui.hint();
          draw();
        };
    }
    const g = $('.grid', e);
    g.replaceChildren();
    for (let i = 0; i < Math.max(BAG, c.inv.length); i++) {
      const it = c.inv[i],
        b = it?.st ? heap(it) : cell(it);
      if (it) {
        b.onclick = () => {
          if (b.hold) return (b.hold = false);
          if (it.st) return use(it);
          if (mode) return choose(it);
          if (G.game.equip(it)) {
            ui.hint();
            draw();
          }
        };
        b.oncontextmenu = () => {
          if (arm !== b) {
            disarm();
            arm = b;
            b.classList.add('arm');
            b.style.setProperty('--n', `"${salvage(it)}"`);
            G.audio.ui(0);
            return;
          }
          arm = null;
          G.game.scrap([it]);
          if (sel === it) sel = null;
          ui.hint();
          draw();
        };
      }
      g.append(b);
    }
    const s = G.player.sheet,
      rows = [
        ['Life', s.life, 'life'],
        ['Mana', s.mana, 'mana'],
        ['Ward', s.ward, 'ward'],
        ['Hit damage', s.weapon * (1 + s.s.dmg / 100) * s.more, 'dmg'],
        ['Critical', `${s.crit.toFixed(1)}% for ${Math.round(s.critM * 100)}%`, 'crit'],
        ['Attack speed', `${Math.round(s.speed * 100)}%`, 'speed'],
        ['Armour', s.armour, 'armour'],
        ['Move speed', `${Math.round((s.move / 6) * 100)}%`, 'move'],
        ...Object.keys(TYPE).map((k) => [TYPE[k] + ' resistance', `${s.res[k]}%`, k + 'R']),
      ];
    $('.stats', e).innerHTML =
      `<p><b>${esc(c.name)}</b>, level ${c.lvl} ${CLASSES[c.cls].name}</p><dl>${rows.map(([a, b, i]) => `<div><dt>${statIcon(i)}${a}</dt><dd>${typeof b === 'number' ? fmt(b) : b}</dd></div>`).join('')}</dl>`;
    if (mode) (mode === 'gems' ? cutter : smithy)($('.forge', e));
    for (const it of c.inv) delete it.fresh;
    look(null);
    lines();
  };
  /** Thin lines from every place to the part of the body it belongs to. */
  const lines = () => {
    const v = $('.lines', e),
      r = v.getBoundingClientRect(),
      z = $('.doll', e).getBoundingClientRect(),
      q = 3;
    if (!r.width) return;
    v.width = Math.round(r.width / q);
    v.height = Math.round(r.height / q);
    const x = v.getContext('2d');
    for (const s in SLOTS) {
      const b = $(`[data-s=${s}] .cell`, e).getBoundingClientRect(),
        left = b.left < r.left,
        y0 = Math.round((b.top + b.height / 2 - r.top) / q),
        x0 = left ? 0 : v.width - 1,
        x1 = Math.round((z.left - r.left + (TOUCH[s][0] / W) * z.width) / q),
        y1 = Math.round((z.top - r.top + (TOUCH[s][1] / H) * z.height) / q),
        n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      x.fillStyle = c.eq[s] ? RARITY[c.eq[s].rar].c : '#5a5048';
      x.globalAlpha = 0.55;
      for (let i = 0; i <= n; i += 2) x.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1);
    }
  };
  draw();
  setTimeout(lines, 450);
  e.querySelectorAll('[data-j]').forEach(
    (b) =>
      (b.onclick = () => {
        const l = c.inv.filter((i) => i.rar <= +b.dataset.j);
        if (!l.length) return ui.call('Nothing to salvage.', 1.6);
        if (arm !== b) {
          disarm();
          b.was = b.innerHTML;
          b.innerHTML = `Really? ${l.length} ${l.length === 1 ? 'item' : 'items'}`;
          b.classList.add('arm');
          arm = b;
          return;
        }
        disarm();
        ui.call(`${G.game.scrap(l)} embers from the scrap.`, 1.6);
        if (l.includes(sel)) sel = null;
        draw();
      }),
  );
  $('[data-best]', e).onclick = () => {
    // One after the other, because each piece changes what the next is worth.
    for (let i = 0; i < 12; i++) {
      const [it] = Object.values(best(c));
      if (!it || !G.game.equip(it, true)) break;
    }
    G.audio.ui(1);
    ui.hint();
    draw();
  };
  $('[data-sort]', e).onclick = () => {
    sortBag(c);
    draw();
  };
}
