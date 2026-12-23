import { G, R, clamp, damp, dist, el, esc, fmt } from './util.js';
import { CLASSES, CRAFT, RARITY, SLOTS, ZONES, newChar, pointsFor, salvage, statLine, xpFor, MAX_LEVEL } from './data.js';
import { SKILLS } from './skills.js';
import { BIOMES } from './world.js';
import { TreeUI } from './treeui.js';
import { band, bowl, emptyIcon, flask, frames, icon, itemIcon } from './sprites.js';
import { Save, blank } from './save.js';
import { BAG, SLOT_KEYS, fullscreen } from './game.js';

const TYPE = {
  phys: ['Physical', '#ead8c0'],
  fire: ['Fire', '#ff8a4a'],
  cold: ['Cold', '#80c8ff'],
  light: ['Lightning', '#a0b4ff'],
  shadow: ['Shadow', '#c090ff'],
  holy: ['Light', '#ffd070'],
};
const $ = (s, r = document) => r.querySelector(s);
/** Text whose letters drift in one after another. */
export const drift = (t, cls = '') =>
  `<span class="drift ${cls}" aria-label="${esc(t)}">${t
    .split(' ')
    .map((w) => `<span class="w">${[...w].map((c) => `<i>${esc(c)}</i>`).join('')}</span>`)
    .join(' ')}</span>`;
/** A row of runes under a heading. */
const rune = (seed, n = 24) => `<img class="band" alt="" src="${band(seed, n, '#a08548')}">`;
const stagger = (e) =>
  e.querySelectorAll('.drift').forEach((d) =>
    d.querySelectorAll('i').forEach((i, n, l) => {
      i.style.animationDelay = `${(n / Math.max(8, l.length)) * 0.6}s`;
    }),
  );

export class UI {
  constructor() {
    frames();
    this.root = $('#ui');
    this.ov = $('#over');
    this.g = this.ov.getContext('2d');
    this.floats = [];
    this.panel = null;
    this.life = this.mana = this.ward = 1;
    const fit = () => {
      const d = (this.d = Math.min(devicePixelRatio || 1, 2));
      this.ov.width = innerWidth * d;
      this.ov.height = innerHeight * d;
    };
    fit();
    addEventListener('resize', fit);
    this.hudEl = $('#hud');
    this.mini = $('#mini');
    this.tip = el('div', 'tip');
    document.body.append(this.tip);
    $('#open-bag').onclick = () => this.toggle('bag');
    $('#open-tree').onclick = () => this.toggle('tree');
    $('#open-menu').onclick = () => this.open('menu');
  }
  get set() {
    return Save.data.set;
  }
  /** Swaps the content of the front layer. */
  layer(html, cls = '') {
    this.hint();
    const e = el('div', 'layer ' + cls, html);
    this.root.replaceChildren(e);
    stagger(e);
    return e;
  }
  clear() {
    this.root.replaceChildren();
    this.hint();
  }

  // Before the game ------------------------------------------------------------
  title() {
    const l = Save.data.chars;
    if (!l.length) return this.welcome();
    const e = this.layer(
        `<div class="title"><h1>${drift('Gravelight')}</h1>${rune(3, 16)}<p class="sub">Choose who carries the lantern</p><div class="chars"></div><div class="row"><button class="btn" data-new>New character</button><button class="btn quiet" data-set>Settings</button></div></div>`,
      ),
      box = $('.chars', e);
    [...l]
      .sort((a, b) => (b.seen || 0) - (a.seen || 0))
      .forEach((c) => {
        const b = el(
          'div',
          'char',
          `<button class="go" style="--hue:${CLASSES[c.cls].hue}">${icon(CLASSES[c.cls].basic, CLASSES[c.cls].hue)}<span><b>${esc(c.name)}</b><small>Level ${c.lvl} ${CLASSES[c.cls].name}, ${c.beacons.length} of 5 beacons</small></span></button><button class="x" title="Delete" aria-label="Delete ${esc(c.name)}">&times;</button>`,
        );
        $('.go', b).onclick = () => {
          G.audio.start();
          this.clear();
          G.game.play(c);
        };
        $('.x', b).onclick = () => {
          b.replaceChildren(
            el(
              'div',
              'sure',
              `<span>Delete ${esc(c.name)} for good?</span><button class="btn small" data-y>Delete</button><button class="btn small quiet" data-n>Keep</button>`,
            ),
          );
          $('[data-y]', b).onclick = () => {
            Save.data.chars.splice(Save.data.chars.indexOf(c), 1);
            Save.store();
            this.title();
          };
          $('[data-n]', b).onclick = () => this.title();
        };
        box.append(b);
      });
    $('[data-new]', e).onclick = () => this.create();
    $('[data-set]', e).onclick = () => this.settings(() => this.title());
  }
  welcome() {
    const e = this.layer(
      `<div class="title"><h1>${drift('Gravelight')}</h1>${rune(3, 16)}<p class="sub">The sun went out. You still have a lantern.</p><div class="row"><button class="btn main" data-new>Begin</button><button class="btn quiet" data-set>Settings</button></div></div>`,
    );
    $('[data-new]', e).onclick = () => {
      G.audio.start();
      this.create();
    };
    $('[data-set]', e).onclick = () => this.settings(() => this.title());
  }
  create() {
    let cls = 'warden';
    const e = this.layer(
      `<div class="create"><h2>${drift('Who carries the lantern?')}</h2>${rune(5, 30)}<div class="classes">${Object.entries(CLASSES)
        .map(
          ([k, c]) =>
            `<button class="cls" data-c="${k}" style="--hue:${c.hue}">${icon(c.basic, c.hue)}<b>${c.name}</b><small>${c.trait}</small></button>`,
        )
        .join(
          '',
        )}</div><div class="about"></div><form><input maxlength="18" placeholder="Name" aria-label="Name" autocomplete="off" spellcheck="false"><button class="btn main">Enter the dark</button><button type="button" class="btn quiet" data-back>Back</button></form></div>`,
      'side',
    );
    const about = $('.about', e),
      WINGS = {
        warden: ['cleave', 'faultline', 'bullrush', 'roar', 'magmaheart', 'titanfall'],
        stalker: ['quickshot', 'splitwind', 'rimesnare', 'stormpin', 'shadowstep', 'starfall'],
        cinder: ['emberbolt', 'emberorb', 'rimering', 'arcstorm', 'cinderstep', 'fallingsun'],
        grave: ['soulbolt', 'raise', 'corpsebloom', 'bonegarden', 'soulleash', 'hollowstar'],
      };
    const pick = (k) => {
      cls = k;
      G.ui.model = k;
      e.querySelectorAll('.cls').forEach((b) => b.classList.toggle('on', b.dataset.c === k));
      about.style.setProperty('--hue', CLASSES[k].hue);
      about.innerHTML = `<p>${drift(CLASSES[k].blurb, 'quick')}</p><div class="skills">${WINGS[k].map((s) => `<span data-s="${s}">${icon(s, CLASSES[k].hue)}<small>${SKILLS[s].name}</small></span>`).join('')}</div>`;
      stagger(about);
      about.querySelectorAll('[data-s]').forEach((s) => this.tipOn(s, () => this.skillText(s.dataset.s, true)));
      G.audio.ui(1);
    };
    e.querySelectorAll('.cls').forEach((b) => (b.onclick = () => pick(b.dataset.c)));
    pick(cls);
    $('[data-back]', e).onclick = () => {
      this.model = null;
      this.title();
    };
    $('form', e).onsubmit = (ev) => {
      ev.preventDefault();
      const n = $('input', e).value.trim() || { warden: 'Bram', stalker: 'Wren', cinder: 'Isolde', grave: 'Mordecai' }[cls];
      this.model = null;
      this.clear();
      G.game.play(newChar(cls, n));
    };
    $('input', e).focus();
  }

  // While playing -----------------------------------------------------------------
  hud(on) {
    this.hudEl.classList.toggle('on', on);
    this.hudEl.classList.remove('back');
    this.floats.length = 0;
    if (on) {
      this.bar();
      this.xpShown = 0;
    } else {
      this.bossOut();
      this.panel = null;
    }
  }
  bar() {
    const b = $('#slots'),
      c = G.player.ch;
    b.replaceChildren();
    this.cells = [];
    SLOT_KEYS.forEach((k, i) => {
      const id = G.player.skill(i),
        e = el('button', 'slot' + (id ? '' : ' empty'), `${id ? icon(id, TYPE[SKILLS[id].type][1]) : ''}<span class="cd"></span><kbd>${k}</kbd>`);
      e.style.setProperty('--hue', id ? TYPE[SKILLS[id].type][1] : '#555');
      e.onclick = () => this.assign(i, e);
      if (id) this.tipOn(e, () => this.skillText(id, true));
      else this.tipOn(e, () => '<p>Learn skills in the skill tree, then put them here.</p>');
      b.append(e);
      this.cells.push({ e, cd: $('.cd', e), id });
    });
    const n = pointsFor(c) - (c.nodes.length - 1);
    $('#open-tree').dataset.n = n > 0 ? n : '';
    $('#open-tree').classList.toggle('new', n > 0);
  }
  /** Choose which skill sits on a key. */
  assign(i, at) {
    if (this.pop) {
      this.pop.remove();
      this.pop = null;
      return;
    }
    this.hint();
    const c = G.player.ch,
      l = c.nodes
        .map((n) => n.split('.'))
        .filter(([, k]) => /^K\d$/.test(k))
        .map(([w, k]) => ({ w, k })),
      ids = ['basic', ...l.map(({ w, k }) => this.idOf(w, k))],
      p = (this.pop = el('div', 'pop', ''));
    for (const id of ids) {
      const s = id === 'basic' ? CLASSES[c.cls].basic : id,
        b = el('button', 'slot' + (c.slots[i] === id ? ' on' : ''), icon(s, TYPE[SKILLS[s].type][1]));
      b.style.setProperty('--hue', TYPE[SKILLS[s].type][1]);
      this.tipOn(b, () => this.skillText(s, true));
      b.onclick = () => {
        const j = c.slots.indexOf(id);
        if (j >= 0) c.slots[j] = c.slots[i] ?? null;
        c.slots[i] = id;
        p.remove();
        this.pop = null;
        this.hint();
        this.bar();
        G.game.save();
        G.audio.ui(1);
      };
      p.append(b);
    }
    if (ids.length < 2) p.append(el('p', 'dim', 'Learn more skills in the skill tree (T).'));
    const r = at.getBoundingClientRect();
    p.style.left = `${r.left + r.width / 2}px`;
    p.style.bottom = `${innerHeight - r.top + 12}px`;
    document.body.append(p);
    setTimeout(
      () =>
        addEventListener(
          'pointerdown',
          (e) => {
            if (!p.contains(e.target)) {
              p.remove();
              if (this.pop === p) this.pop = null;
            }
          },
          { once: true },
        ),
      0,
    );
  }
  idOf(w, k) {
    return {
      warden: ['faultline', 'bullrush', 'roar', 'magmaheart', 'titanfall'],
      stalker: ['splitwind', 'rimesnare', 'stormpin', 'shadowstep', 'starfall'],
      cinder: ['emberorb', 'rimering', 'arcstorm', 'cinderstep', 'fallingsun'],
      grave: ['raise', 'corpsebloom', 'bonegarden', 'soulleash', 'hollowstar'],
    }[w][+k[1]];
  }
  skillText(id, full) {
    const s = SKILLS[id],
      p = G.player,
      c = [
        s.cost ? `${Math.round(p ? s.cost * (1 + (p.ch.lvl - 1) * 0.035) : s.cost)} mana` : 'Free',
        s.cd ? `${(p ? p.cdOf(id) : s.cd).toFixed(1)} s cooldown` : '',
      ];
    return `<h4>${s.name}</h4><p class="kind" style="color:${TYPE[s.type][1]}">${full || !s.cost ? '' : 'New skill, '}${TYPE[s.type][0]}</p><p>${esc(s.text)}</p><p class="dim">${c.filter(Boolean).join(', ')}</p>`;
  }
  tipOn(e, html) {
    e.addEventListener('pointerenter', () => {
      this.tip.innerHTML = html();
      this.tip.classList.add('on');
      const r = e.getBoundingClientRect(),
        w = this.tip.offsetWidth,
        h = this.tip.offsetHeight,
        right = r.right + 12 + w < innerWidth;
      const low = r.bottom > innerHeight - 160;
      this.tip.style.transform = low
        ? `translate(${clamp(r.left + r.width / 2 - w / 2, 10, innerWidth - w - 10)}px,${r.top - h - 12}px)`
        : `translate(${right ? r.right + 12 : r.left - w - 12}px,${clamp(r.top, 10, innerHeight - h - 10)}px)`;
    });
    e.addEventListener('pointerleave', () => this.hint());
  }
  hint() {
    this.tip.classList.remove('on');
  }

  float(x, y, z, t, c, s) {
    if (this.floats.length > 90) this.floats.shift();
    this.floats.push({ x, y, z, t, c, s, a: 0, life: 1, dx: R.range(-18, 18), k: 0 });
  }
  damage(f, v, type, crit, dot) {
    if (!this.set.numbers || v < 0.5) return;
    const now = G.time; // small ticks add up into one number
    if (dot || v < f.max * 0.02) {
      if (f.sum && now - f.sum.at < 0.4) {
        f.sum.v += v;
        f.sum.at = now;
        f.sum.f.t = fmt(f.sum.v);
        f.sum.f.a = Math.min(f.sum.f.a, 0.25);
        return;
      }
      const e = { x: f.x, y: f.top * 0.8, z: f.z, t: fmt(v), c: TYPE[type]?.[1] || '#fff', s: 14, a: 0, life: 0.8, dx: R.range(-24, 24), k: 0 };
      f.sum = { v, at: now, f: e };
      this.floats.push(e);
      return;
    }
    if (this.floats.length > 90) this.floats.shift();
    this.floats.push({
      x: f.x,
      y: f.top * 0.85,
      z: f.z,
      t: fmt(v) + (crit ? '!' : ''),
      c: crit ? '#ffe27a' : TYPE[type]?.[1] || '#fff',
      s: crit ? 30 : 18 + clamp(v / f.max) * 8,
      a: 0,
      life: crit ? 1.1 : 0.8,
      dx: R.range(-34, 34),
      k: 1,
      crit,
    });
  }
  call(t, time = 3) {
    const e = $('#call');
    e.innerHTML = drift(t);
    stagger(e);
    e.classList.add('on');
    clearTimeout(this.callT);
    this.callT = setTimeout(() => e.classList.remove('on'), time * 1000);
  }
  place(a, b) {
    const e = $('#place');
    e.innerHTML = `<h1>${drift(a)}</h1><p>${drift(b || '')}</p>`;
    stagger(e);
    e.classList.add('on');
    clearTimeout(this.placeT);
    this.placeT = setTimeout(() => e.classList.remove('on'), 3200);
  }
  leveled(l, n) {
    this.place(`Level ${l}`, n === 1 ? 'One point for the skill tree. Press T' : `${n} points for the skill tree. Press T`);
    this.bar();
  }
  got(it) {
    const e = el('div', 'got', `${itemIcon(it)}<span>${esc(it.name)}</span>`);
    e.style.setProperty('--hue', RARITY[it.rar].c);
    const l = $('#gets');
    l.append(e);
    if (l.children.length > 5) l.firstChild.remove();
    setTimeout(() => e.remove(), it.rar > 1 ? 5000 : 3000);
  }
  bossIn(b) {
    this.b = b;
    this.bk = 1;
    $('#boss b').textContent = b.def.name;
    $('#boss').classList.add('on');
  }
  bossOut(won) {
    this.b = null;
    $('#boss').classList.remove('on');
    if (won) this.call('The dark lets go.', 3);
  }
  beacon(first, deep, id) {
    const n = G.player.ch.beacons.length;
    if (deep) this.place(`Depth ${deep} cleared`, 'The dark goes deeper');
    else if (first)
      this.place(
        n === 5 ? 'The sun remembers' : 'A beacon burns again',
        n === 5 ? 'All five burn. The Waygate now leads into the Deep Dark' : 'It gives you one more point for the skill tree',
      );
    this.bar();
    void id;
  }
  fallen(src, lost) {
    this.panel = 'dead';
    const n = src?.boss ? src.def.name : src?.title || src?.def?.rig,
      e = this.layer(
        `<div class="dead"><h1>${drift('You fell')}</h1><p>${n ? `${esc(String(n).replace(/^./, (c) => c.toUpperCase()))} put out your light. ` : ''}${lost ? `You lost ${fmt(lost)} experience.` : ''}</p><div class="row"><button class="btn main" data-r>${G.world.type === 'arena' ? 'Try again' : 'Get up'}</button><button class="btn quiet" data-c>Return to Lastlight</button></div></div>`,
        'dim',
      );
    const go = (f) => {
      this.panel = null;
      this.clear();
      f();
    };
    $('[data-r]', e).onclick = () => go(() => G.game.rise());
    $('[data-c]', e).onclick = () =>
      go(() => {
        G.ui.bossOut();
        G.game.camp();
      });
    $('[data-r]', e).focus();
  }

  // Windows ----------------------------------------------------------------------------
  toggle(k) {
    if (this.panel === 'dead' || G.state !== 'play') return;
    this.panel === k ? this.close() : this.open(k);
  }
  toggleMap() {
    this.big = !this.big;
    $('#mini').classList.toggle('big', this.big);
  }
  close() {
    if (this.panel === 'dead') return;
    this.tree?.off();
    this.tree = null;
    this.panel = null;
    this.hudEl.classList.remove('back');
    this.clear();
    this.sheetEl = null;
    G.input.held.clear();
    G.input.down = {};
    G.player?.refresh();
  }
  open(k) {
    if (this.panel === 'dead' || !G.player || G.player.dead) return;
    this.close();
    this.panel = k;
    this.hudEl.classList.add('back');
    $('#call').classList.remove('on');
    G.audio.start();
    G.audio.ui(0);
    ({
      bag: () => this.bag(),
      tree: () => {
        const e = this.layer('', 'full');
        this.tree = new TreeUI(e, this);
        this.x(e);
      },
      map: () => this.map(),
      menu: () => this.menu(),
      smith: () => this.bag('smith'),
      sage: () => this.sage(),
    })[k]();
  }
  x(e) {
    const b = el('button', 'btn small quiet close', 'Close');
    b.onclick = () => this.close();
    e.append(b);
  }

  itemText(it, cmp) {
    const c = G.player.ch,
      cur = cmp && c.eq[it.slot];
    let h = `<div class="itemhead">${itemIcon(it)}<div><h4 style="color:${RARITY[it.rar].c}">${esc(it.name)}</h4><p class="kind">${RARITY[it.rar].n} ${esc(it.base)}, level ${it.il}</p></div></div>`;
    if (it.dmg) h += `<p class="mod"><b>${it.dmg}</b> weapon damage</p>`;
    if (it.cls && it.cls !== c.cls) h += `<p class="bad">Only for the ${CLASSES[it.cls].name}</p>`;
    if (it.imp) h += `<p class="mod">${statLine(...it.imp)}</p>`;
    h += Object.entries(it.mods)
      .map(([k, v]) => `<p class="mod blue">${statLine(k, v)}</p>`)
      .join('');
    if (it.f) {
      const u = this.uniq(it);
      h += `<p class="rule">${u}</p>`;
    }
    if (cur && cur !== it && (!it.cls || it.cls === c.cls)) {
      // Everything on either of the two, so that what you would lose is listed as well.
      const all = (i) => {
          const o = { ...i.mods };
          if (i.imp) o[i.imp[0]] = (o[i.imp[0]] || 0) + i.imp[1];
          return o;
        },
        a = all(cur),
        b = all(it),
        line = (d, t) => [d > 0, `<p class="${d > 0 ? 'good' : 'bad'}">${d > 0 ? '+' : '&minus;'}${t.replace(/^\+/, '')}</p>`],
        rows = [],
        w = (it.dmg || 0) - (cur.dmg || 0);
      if (w) rows.push(line(w, `${Math.abs(w)} weapon damage`));
      for (const k in { ...b, ...a }) {
        const d = Math.round(((b[k] || 0) - (a[k] || 0)) * 10) / 10;
        if (d) rows.push(line(d, statLine(k, Math.abs(d))));
      }
      if (it.f !== cur.f) {
        if (it.f) rows.push([true, `<p class="good">Gains: ${this.uniq(it)}</p>`]);
        if (cur.f) rows.push([false, `<p class="bad">Loses: ${this.uniq(cur)}</p>`]);
      }
      rows.sort((x, y) => y[0] - x[0]);
      h += `<div class="cmp"><p class="dim">If you wear it instead of ${esc(cur.name)}</p>${rows.map((x) => x[1]).join('') || '<p>Nothing changes</p>'}</div>`;
    }
    return h;
  }
  uniq(it) {
    return esc(this.un?.[it.u] ?? ((this.un = Object.fromEntries(UN.map((u) => [u.id, u.text]))), this.un[it.u]) ?? '');
  }
  bag(smith) {
    const c = G.player.ch,
      e = this.layer(
        `<div class="panel wide${smith ? ' forging' : ''}"><header><h2>${smith ? 'Orla, the smith' : 'Gear'}</h2><p class="dim em"></p></header>${rune(9, 50)}<div class="cols"><section><div class="worn"></div><div class="stats"></div></section><section><div class="grid"></div><div class="row tools"><button class="btn small" data-j="0">Salvage common</button><button class="btn small" data-j="1">Salvage common and magic</button><button class="btn small quiet" data-sort>Sort</button></div><p class="dim how">${smith ? 'Click an item to work on it.' : 'Click to wear. Right-click to salvage for embers.'}</p></section>${smith ? '<section class="forge"></section>' : ''}</div></div>`,
      );
    this.x($('.panel', e));
    let sel = null;
    const cell = (it, slot) => {
      const b = el(
        'button',
        'cell' + (it ? '' : ' empty') + (it?.fresh ? ' fresh' : '') + (it && it === sel ? ' on' : '') + (it?.cls && it.cls !== c.cls ? ' off' : ''),
        it ? itemIcon(it) : slot ? emptyIcon(slot, c.cls) : '',
      );
      if (it) {
        b.style.setProperty('--hue', RARITY[it.rar].c);
        if (!smith || it !== sel) this.tipOn(b, () => this.itemText(it, !slot));
      }
      return b;
    };
    const draw = () => {
      $('.em', e).textContent = `${fmt(c.embers)} embers`;
      const w = $('.worn', e);
      w.replaceChildren();
      for (const s in SLOTS) {
        const d = el('div', 'wear', `<small>${SLOTS[s]}</small>`),
          b = cell(c.eq[s], s);
        b.onclick = () => {
          const it = c.eq[s];
          if (!it) return;
          if (smith) {
            sel = it;
            this.hint();
            draw();
            return;
          }
          if (c.inv.length < BAG && s !== 'weapon') {
            c.inv.push(it);
            delete c.eq[s];
            G.player.refresh();
            this.hint();
            draw();
          }
        };
        d.prepend(b);
        w.append(d);
      }
      const g = $('.grid', e);
      g.replaceChildren();
      for (let i = 0; i < BAG; i++) {
        const it = c.inv[i],
          b = cell(it);
        if (it) {
          b.onclick = () => {
            if (smith) {
              sel = it;
              this.hint();
              draw();
              return;
            }
            if (G.game.equip(it)) {
              this.hint();
              draw();
            }
          };
          b.oncontextmenu = () => {
            if (it.rar === 3 && !it.ask) {
              it.ask = true;
              this.call('That one is unique. Right-click again to salvage it.', 2.4);
              return;
            }
            G.game.scrap([it]);
            if (sel === it) sel = null;
            this.hint();
            draw();
          };
        }
        g.append(b);
      }
      const s = G.player.sheet,
        rows = [
          ['Life', s.life],
          ['Mana', s.mana],
          ['Ward', s.ward],
          ['Hit damage', s.weapon * (1 + s.s.dmg / 100) * s.more],
          ['Critical', `${s.crit.toFixed(1)}% for ${Math.round(s.critM * 100)}%`],
          ['Attack speed', `${Math.round(s.speed * 100)}%`],
          ['Armour', s.armour],
          ['Move speed', `${Math.round((s.move / 6) * 100)}%`],
          ...['fire', 'cold', 'light', 'shadow'].map((k) => [TYPE[k][0] + ' resistance', `${s.res[k]}%`]),
        ];
      $('.stats', e).innerHTML =
        `<p><b>${esc(c.name)}</b>, level ${c.lvl} ${CLASSES[c.cls].name}</p><dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${typeof b === 'number' ? fmt(b) : b}</dd></div>`).join('')}</dl>`;
      if (smith) {
        const f = $('.forge', e);
        f.innerHTML = sel
          ? `<div class="card">${this.itemText(sel)}</div>`
          : '<p class="dim">Orla does not look up. &ldquo;Put it on the anvil, then.&rdquo;</p>';
        if (sel)
          for (const k in CRAFT) {
            const q = CRAFT[k],
              ok = q.ok(sel, c.lvl),
              cost = q.cost(sel),
              b = el('button', 'btn work', `<b>${q.name}</b><small>${q.text}</small><span>${cost} embers</span>`);
            b.disabled = !ok || c.embers < cost;
            b.onclick = () => {
              c.embers -= cost;
              q.run(sel, c.lvl);
              G.player.refresh();
              G.audio.hit('crit');
              G.audio.drop(Math.min(3, sel.rar + 1));
              G.game.save();
              draw();
              $('.card', e)?.classList.add('hit');
            };
            f.append(b);
          }
      }
      for (const it of c.inv) delete it.fresh;
    };
    draw();
    e.querySelectorAll('[data-j]').forEach(
      (b) =>
        (b.onclick = () => {
          const n = G.game.scrap(c.inv.filter((i) => i.rar <= +b.dataset.j));
          this.call(n ? `${n} embers from the scrap.` : 'Nothing to salvage.', 1.6);
          sel = null;
          draw();
        }),
    );
    $('[data-sort]', e).onclick = () => {
      c.inv.sort((a, b) => b.rar - a.rar || a.slot.localeCompare(b.slot) || b.il - a.il);
      draw();
    };
  }
  map() {
    const c = G.player.ch,
      run = c.run,
      open = (i) => i === 0 || c.beacons.includes(ZONES[i - 1].id),
      all = c.beacons.length === 5,
      e = this.layer(
        `<div class="panel wide"><header><h2>The Waygate</h2><p class="dim">${run ? 'Your last path is still open.' : 'Where will you carry the light?'}</p></header>${rune(1, 50)}${run ? `<button class="btn main cont">Continue in ${run.deep ? `the Deep Dark, depth ${run.deep}` : BIOMES[run.id].name}<small>${run.lit.length} of 3 braziers lit</small></button>` : ''}<div class="lands">${ZONES.map(
          (z, i) => {
            const m = BIOMES[z.id].mood;
            return `<button class="land" data-i="${i}" ${open(i) ? '' : 'disabled'} style="--a:${m.fog};--b:${m.rim}"><span class="n">${open(i) ? esc(BIOMES[z.id].name) : 'Unknown'}</span><small>${open(i) ? `Levels ${z.lvl} to ${z.top}` : 'Light the beacon before it'}</small><p>${open(i) ? esc(z.text) : ''}</p><span class="flame">${c.beacons.includes(z.id) ? 'Beacon lit' : ''}</span></button>`;
          },
        ).join(
          '',
        )}</div>${all ? `<div class="deep"><div><b>The Deep Dark</b><p class="dim">Endless, and harder with every step down. ${c.deep ? `Your deepest: ${c.deep}.` : ''}</p></div><button class="btn small quiet" data-d="-1">&minus;</button><span class="depth"></span><button class="btn small quiet" data-d="1">+</button><button class="btn" data-go>Go down</button></div>` : ''}</div>`,
      );
    this.x($('.panel', e));
    const go = (f) => {
      this.close();
      f();
    };
    if (run) $('.cont', e).onclick = () => go(() => G.game.zone(run.id, { resume: true }));
    e.querySelectorAll('.land').forEach((b) => (b.onclick = () => go(() => G.game.zone(ZONES[+b.dataset.i].id))));
    if (all) {
      let d = c.deep + 1;
      const show = () => ($('.depth', e).textContent = `Depth ${d}`);
      show();
      e.querySelectorAll('[data-d]').forEach(
        (b) =>
          (b.onclick = () => {
            d = clamp(d + +b.dataset.d, 1, c.deep + 1);
            show();
          }),
      );
      $('[data-go]', e).onclick = () => go(() => G.game.zone(R.pick(ZONES).id, { deep: d }));
    }
  }
  sage() {
    const c = G.player.ch,
      n = c.beacons.length,
      t = [
        'The sun did not set. It was put out. Five beacons used to answer it, one in each land. Light the first one in the Mourning Wood, and we will see if anything answers back.',
        'You feel it too? The air is warmer. The next beacon lies under water, in the Sunken Choir. Stand where they are silent.',
        'Two. I had forgotten what my own shadow looks like. Go on to the Cinder Reach, and when the floor melts, look for the stones that stay cool.',
        'Three. The widow in the Pale Reach will not thank you for it. Stay near the fires, and trust only the one that glows.',
        'Four. There is one left, and it is the throne itself. When it takes your light away, gather the embers. It is afraid of them.',
        'Look up. It is faint, but it is there. Now there is only the Deep Dark, where all of it came from. Nobody has found the bottom.',
      ][n],
      e = this.layer(
        `<div class="panel talk"><h2>Emric, keeper of the fire</h2>${rune(7)}<p>${drift(t, 'quick')}</p><div class="row"><button class="btn" data-t>Take back skill points</button><button class="btn quiet" data-x>Leave</button></div></div>`,
      );
    $('[data-t]', e).onclick = () => this.open('tree');
    $('[data-x]', e).onclick = () => this.close();
  }
  menu() {
    const camp = G.world.type === 'camp',
      e = this.layer(
        `<div class="panel talk"><h2>Paused</h2>${rune(9)}<div class="stack"><button class="btn main" data-a>Continue</button>${camp ? '' : '<button class="btn" data-c>Return to Lastlight</button>'}<button class="btn" data-s>Settings</button><button class="btn" data-h>Controls</button><button class="btn quiet" data-q>Save and quit to title</button></div></div>`,
        'dim',
      );
    $('[data-a]', e).onclick = () => this.close();
    if (!camp)
      $('[data-c]', e).onclick = () => {
        this.close();
        this.bossOut();
        G.game.camp();
      };
    $('[data-s]', e).onclick = () => this.settings(() => this.menu());
    $('[data-q]', e).onclick = () => {
      this.close();
      G.game.quit();
    };
    $('[data-h]', e).onclick = () => {
      const k = this.layer(
        `<div class="panel talk"><h2>Controls</h2>${rune(11)}<dl class="keys">${[
          ['W A S D', 'Move'],
          ['Mouse', 'Aim'],
          ['Left button', 'Basic attack'],
          ['Right button, Q, E, R, F', 'Skills'],
          ['Space', 'Dodge. Nothing can hurt you while you roll'],
          ['1 and 2', 'Drink life or mana. Kills refill the flasks'],
          ['G', 'Use what is near'],
          ['I or Tab', 'Gear'],
          ['T', 'Skill tree'],
          ['M', 'Bigger map'],
          ['F11', 'Full screen'],
        ]
          .map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`)
          .join('')}</dl><button class="btn" data-b>Back</button></div>`,
        'dim',
      );
      $('[data-b]', k).onclick = () => this.menu();
    };
  }
  settings(back) {
    const s = this.set,
      e = this.layer(
        `<div class="panel talk"><h2>Settings</h2>${rune(13)}<div class="opts"><div class="opt"><span>Graphics</span><div class="seg">${['low', 'medium', 'high'].map((q) => `<button data-q="${q}" class="${s.quality === q ? 'on' : ''}">${q[0].toUpperCase() + q.slice(1)}</button>`).join('')}</div></div><div class="opt"><span>Pixels</span><div class="seg">${['off', 'fine', 'coarse'].map((q) => `<button data-p="${q}" class="${s.pixels === q ? 'on' : ''}">${q[0].toUpperCase() + q.slice(1)}</button>`).join('')}</div></div><label class="opt"><span>Light effects</span><input type="range" min="0" max="1.6" step="0.1" value="${s.glow}" data-k="glow"></label><label class="opt"><span>Sounds</span><input type="range" min="0" max="1" step="0.05" value="${s.vol}" data-k="vol"></label><label class="opt"><span>Music</span><input type="range" min="0" max="1" step="0.05" value="${s.mus}" data-k="mus"></label><label class="opt"><span>Screen shake</span><input type="range" min="0" max="1" step="0.1" value="${s.shake}" data-k="shake"></label><label class="opt"><span>Damage numbers</span><input type="checkbox" ${s.numbers ? 'checked' : ''} data-n></label></div><p class="dim note"></p><div class="row"><button class="btn" data-b>Done</button><button class="btn quiet" data-f>Full screen</button></div></div>`,
        'dim',
      );
    e.querySelectorAll('[data-q]').forEach(
      (b) =>
        (b.onclick = () => {
          s.quality = b.dataset.q;
          e.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('on', x === b));
          $('.note', e).textContent = 'Graphics change the next time you open the game.';
          Save.store();
        }),
    );
    e.querySelectorAll('[data-p]').forEach(
      (b) =>
        (b.onclick = () => {
          s.pixels = G.gfx.pixels = b.dataset.p;
          e.querySelectorAll('[data-p]').forEach((x) => x.classList.toggle('on', x === b));
          G.gfx.resize();
          Save.store();
        }),
    );
    e.querySelectorAll('[data-k]').forEach(
      (i) =>
        (i.oninput = () => {
          s[i.dataset.k] = +i.value;
          G.audio.vol = s.vol;
          G.audio.mus = s.mus;
          G.audio.level();
          G.gfx.shakeOn = s.shake;
          G.gfx.glow = s.glow;
          if (i.dataset.k === 'shake') G.gfx.shake(0.4);
        }),
    );
    $('[data-n]', e).onchange = (ev) => (s.numbers = ev.target.checked);
    $('[data-b]', e).onclick = () => {
      Save.store();
      back();
    };
    $('[data-f]', e).onclick = fullscreen;
  }

  // Each frame ------------------------------------------------------------------------------
  frame(dt) {
    const g = this.g,
      p = G.player;
    g.setTransform(this.d, 0, 0, this.d, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    if (this.model && G.state === 'title') {
      /* the figure is drawn by the scene */
    }
    if (this.tree) this.tree.frame(dt);
    if (!p || G.state !== 'play') return;
    if (this.panel && this.panel !== 'dead') {
      this.orbs(g, dt, p);
      return;
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const f of G.near) {
      if (f.gone || f.away || f.boss || !(f.elite === 2 || f.hp < f.max)) continue;
      const s = G.gfx.toScreen(f.x, f.top + 0.35, f.z);
      if (!s.on) continue;
      const w = f.elite === 2 ? 92 : 46,
        h = f.elite === 2 ? 6 : 4;
      f.hpS = damp(f.hpS ?? 1, f.hp / f.max, 7, dt);
      g.fillStyle = '#000a';
      g.fillRect(s.x - w / 2 - 1, s.y - 1, w + 2, h + 2);
      g.fillStyle = '#f0e0c0';
      g.fillRect(s.x - w / 2, s.y, w * f.hpS, h);
      g.fillStyle = f.elite ? '#ffb347' : '#c2322a';
      g.fillRect(s.x - w / 2, s.y, w * (f.hp / f.max), h);
      if (f.shell > 0) {
        g.fillStyle = '#ffe9a0';
        g.fillRect(s.x - w / 2, s.y - 3, w * clamp(f.shell / (f.max * 0.6)), 2);
      }
      if (f.stunK > 0.05) {
        g.fillStyle = '#fff';
        g.fillRect(s.x - w / 2, s.y + h + 2, w * clamp(f.stunK), 1.5);
      }
      if (f.elite === 2) {
        g.font = '20px Jersey';
        g.fillStyle = '#ffd890';
        g.strokeStyle = '#000c';
        g.lineWidth = 3;
        g.strokeText(f.title, s.x, s.y - 25);
        g.fillText(f.title, s.x, s.y - 25);
        g.font = '17px Jersey';
        const t = f.traits.map((x) => x.name).join(', ');
        g.strokeText(t, s.x, s.y - 11);
        g.fillStyle = '#d8c8a8';
        g.fillText(t, s.x, s.y - 11);
      }
    }
    for (const m of G.minions)
      if (m.raised && m.hp < m.max) {
        const s = G.gfx.toScreen(m.x, 2.2, m.z);
        g.fillStyle = '#000a';
        g.fillRect(s.x - 17, s.y, 34, 4);
        g.fillStyle = '#a878ff';
        g.fillRect(s.x - 16, s.y + 1, 32 * clamp(m.hp / m.max), 2);
      }
    const used = [];
    g.font = '18px Jersey';
    for (const d of G.drops) {
      if (!d.item || d.t < 0.4 || dist(d, p) > 17) continue;
      const s = G.gfx.toScreen(d.x, 0.9, d.z);
      if (!s.on) continue;
      const w = g.measureText(d.item.name).width + 14,
        hit = (y) => used.some((u) => Math.abs(u.x - s.x) < (u.w + w) / 2 + 2 && Math.abs(u.y - y) < 23),
        // Above its item, or in the next free place around it.
        y = [0, 74, -24, 98, -48, 122, -72].map((o) => s.y - 34 + o).find((v) => !hit(v)) ?? s.y - 34;
      used.push({ x: s.x, y, w });
      g.fillStyle = '#0a0809d8';
      g.fillRect(Math.round(s.x - w / 2), Math.round(y - 11), Math.round(w), 22);
      g.fillStyle = RARITY[d.item.rar].c;
      if (d.item.rar > 1) {
        g.fillRect(Math.round(s.x - w / 2), Math.round(y - 11), Math.round(w), 2);
        g.fillRect(Math.round(s.x - w / 2), Math.round(y + 9), Math.round(w), 2);
      }
      g.fillText(d.item.name, s.x, y + 0.5);
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.a += dt;
      if (f.a > f.life) {
        this.floats.splice(i, 1);
        continue;
      }
      const s = G.gfx.toScreen(f.x, f.y, f.z),
        u = f.a / f.life,
        pop = f.k ? 1 + (f.crit ? 0.9 : 0.35) * Math.max(0, 1 - f.a * 9) : 1;
      g.globalAlpha = clamp((1 - u) * 2.4);
      g.font = `${Math.round(f.s * pop * 1.2)}px Jersey`;
      g.lineWidth = 3.5;
      g.strokeStyle = '#000b';
      const x = s.x + f.dx * Math.sqrt(u),
        y = s.y - 46 * (1 - (1 - u) ** 2);
      g.strokeText(f.t, x, y);
      g.fillStyle = f.c;
      g.fillText(f.t, x, y);
    }
    g.globalAlpha = 1;
    const sp = G.game.spot;
    if (sp && !p.dead) {
      const s = G.gfx.toScreen(sp.x, 3.1, sp.z),
        key = G.world.type === 'camp' ? 'G or click' : 'G';
      g.font = '26px Jersey';
      g.lineWidth = 4;
      g.strokeStyle = '#000c';
      g.strokeText(sp.name, s.x, s.y - 24);
      g.fillStyle = '#f1e6cc';
      g.fillText(sp.name, s.x, s.y - 24);
      g.font = '20px Jersey';
      const t = `${key}: ${sp.key}`;
      g.strokeText(t, s.x, s.y - 2);
      g.fillStyle = '#ffb65c';
      g.fillText(t, s.x, s.y - 2);
    }
    if (this.b) {
      const b = this.b,
        k = clamp(b.hp / b.max);
      this.bk = damp(this.bk, k, 3, dt);
      $('#boss .fill').style.transform = `scaleX(${k})`;
      $('#boss .lag').style.transform = `scaleX(${this.bk})`;
      $('#boss .stun').style.transform = `scaleX(${b.stun > 0 ? clamp(b.stun / b.stunMax) : clamp(b.stunK || 0)})`;
      $('#boss').classList.toggle('open', b.stun > 0 || b.open > 0);
      $('#boss').classList.toggle('hard', !!b.immune);
    }
    this.orbs(g, dt, p);
    this.arrow(g, p);
    this.miniT = (this.miniT || 0) - dt;
    if (this.miniT <= 0) {
      this.miniT = 0.08;
      this.minimap(p);
    }
    for (const c of this.cells) {
      const id = c.id;
      if (!id) continue;
      const cd = p.cds[id] > 0 ? p.cds[id] : 0,
        k = cd / (p.cdOf(id) || 1);
      if (c.k !== k) {
        c.k = k;
        c.cd.style.setProperty('--k', clamp(k));
        c.cd.textContent = cd > 0.95 ? Math.ceil(cd) : '';
      }
      const dry = !p.sheet.f.has('blood') && p.mana < p.cost(id);
      if (dry !== c.dry) {
        c.dry = dry;
        c.e.classList.toggle('dry', dry);
      }
    }
    const xk = p.ch.lvl >= MAX_LEVEL ? 1 : clamp(p.ch.xp / xpFor(p.ch.lvl));
    if (this.xk !== xk) {
      this.xk = xk;
      $('#xp i').style.transform = `scaleX(${xk})`;
    }
    const l = `Level ${p.ch.lvl}`;
    if (this.lv !== l) {
      this.lv = l;
      $('#lvl').textContent = l;
    }
    const em = fmt(p.ch.embers);
    if (this.em !== em) {
      this.em = em;
      $('#ember').textContent = em;
    }
  }
  orbs(g, dt, p) {
    const s = p.sheet,
      y = innerHeight - 96;
    this.life = damp(this.life, p.hp / s.life, 9, dt);
    this.mana = damp(this.mana, p.mana / s.mana, 9, dt);
    this.wt = (this.wt || 0) + dt;
    const B = (this.bowls ||= [0, 1].map(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 54;
      return c;
    }));
    g.imageSmoothingEnabled = false;
    const orb = (n, x, k, c, text, w) => {
      const q = B[n].getContext('2d'),
        top = 49 - 45 * clamp(k);
      q.clearRect(0, 0, 54, 54);
      for (let i = 4; i < 50; i++) {
        const u = i - 26.5,
          h = Math.sqrt(Math.max(0, 23 * 23 - u * u)),
          y0 = Math.round(26.5 - h),
          y1 = Math.round(27.5 + h),
          l = Math.max(y0, Math.round(top + Math.sin(i * 0.28 + this.wt * 2.2) * 1.4 * Math.min(1, k * 5))),
          low = Math.round(26 + h * 0.6);
        q.fillStyle = '#0c0a0b';
        q.fillRect(i, y0, 1, y1 - y0);
        if (l >= y1) continue;
        // Flat tones and a bright brim, as if painted.
        q.fillStyle = c[1];
        q.fillRect(i, l, 1, y1 - l);
        q.fillStyle = c[2];
        q.fillRect(i, Math.max(l, low), 1, y1 - Math.max(l, low));
        q.fillStyle = c[0];
        q.fillRect(i, l, 1, 1);
        if (i > 11 && i < 21 && l < y0 + 6) q.fillRect(i, y0 + 5, 1, 2);
      }
      q.drawImage(bowl(), 0, 0);
      q.fillStyle = '#ffe9a0';
      for (let i = 0; i < 40 * clamp(w); i++) {
        const a = -Math.PI / 2 + (i / 40) * Math.PI * 2;
        q.fillRect(Math.round(26 + Math.cos(a) * 25), Math.round(26 + Math.sin(a) * 25), 2, 2);
      }
      g.drawImage(B[n], x - 81, y - 81, 162, 162);
      g.font = '28px Jersey';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 5;
      g.strokeStyle = '#0a0809';
      g.strokeText(text, x, y);
      g.fillStyle = '#fff6e6';
      g.fillText(text, x, y);
    };
    orb(0, 100, this.life, ['#ff9a84', '#c83a30', '#7c1a1c'], fmt(p.hp), s.ward ? p.ward / s.ward : 0);
    orb(1, innerWidth - 100, this.mana, ['#a0c4ff', '#3a68d0', '#1c2f86'], fmt(p.mana), 0);
    const fl = (x, n, c, k) => {
      for (let i = 0; i < 3; i++) g.drawImage(flask(c, i < n), x + (i - 1) * 32 - 15, y - 126, 30, 39);
      g.font = '20px Jersey';
      g.lineWidth = 4;
      g.strokeText(k, x, y - 138);
      g.fillStyle = '#e0d4b6';
      g.fillText(k, x, y - 138);
    };
    fl(100, p.flasks[0], '#d8443a', '1');
    fl(innerWidth - 100, p.flasks[1], '#4478e0', '2');
  }
  /** Points to the next goal when it is off the screen. */
  arrow(g, p) {
    if (G.world.type !== 'zone' || !p.ch.run) return;
    const run = p.ch.run,
      l = run.lit.length >= 3 ? [G.world.gate] : G.game.shrines.filter((s) => !s.lit);
    let t = null;
    for (const s of l) if (!t || dist(s, p) < dist(t, p)) t = s;
    if (!t || dist(t, p) < 14) return;
    const y = G.gfx.yaw,
      dx = t.x - p.x,
      dz = t.z - p.z,
      sx = dx * Math.cos(y) - dz * Math.sin(y),
      sy = (dx * Math.sin(y) + dz * Math.cos(y)) * 0.8,
      a = Math.atan2(sy, sx),
      q = Math.min(innerWidth, innerHeight) * 0.36,
      x = innerWidth / 2 + Math.cos(a) * q * 1.25,
      Y = innerHeight / 2 + Math.sin(a) * q;
    g.save();
    g.translate(x, Y);
    g.rotate(a);
    g.globalAlpha = 0.6 + 0.2 * Math.sin(G.time * 3);
    g.fillStyle = run.lit.length >= 3 ? '#b088ff' : '#ffb65c';
    g.beginPath();
    g.moveTo(13, 0);
    g.lineTo(-7, -8);
    g.lineTo(-3, 0);
    g.lineTo(-7, 8);
    g.fill();
    g.restore();
  }
  minimap(p) {
    const c = this.mini,
      big = this.big,
      S = big ? 560 : 190;
    if (c.width !== S / 2) c.width = c.height = S / 2;
    const g = c.getContext('2d'),
      w = G.world,
      k = big ? 3.4 : 2.7,
      y = G.gfx.yaw;
    g.setTransform(0.5, 0, 0, 0.5, 0, 0);
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 2, 0, 7);
    g.clip();
    g.fillStyle = big ? '#07080bb0' : '#07080bc8';
    g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2);
    g.transform(Math.cos(y) * k, Math.sin(y) * k * 0.9, -Math.sin(y) * k, Math.cos(y) * k * 0.9, 0, 0);
    g.translate(-p.x, -p.z);
    const R2 = Math.ceil(S / k / 2 / 2) + 3,
      cx = Math.floor(p.x / 2),
      cz = Math.floor(p.z / 2);
    g.fillStyle = '#8f866e70';
    for (let z = Math.max(0, cz - R2); z < Math.min(w.n, cz + R2); z++)
      for (let x = Math.max(0, cx - R2); x < Math.min(w.n, cx + R2); x++) {
        const i = z * w.n + x;
        if (w.seen[i] && w.open[i] && !w.blocked[i]) g.fillRect(x * 2, z * 2, 2.08, 2.08);
      }
    const dot = (x, z, r, col) => {
      g.fillStyle = col;
      g.beginPath();
      g.arc(x, z, r / k, 0, 7);
      g.fill();
    };
    for (const f of G.near)
      if (f.woke && !f.away) dot(f.x, f.z, f.elite === 2 || f.boss ? 4.5 : 2.2, f.elite === 2 || f.boss ? '#ffb347' : '#e0453a');
    for (const m of G.minions) dot(m.x, m.z, 2.2, '#b088ff');
    for (const d of G.drops) if (d.item?.rar >= 2) dot(d.x, d.z, 3.2, RARITY[d.item.rar].c);
    for (const s of G.game.shrines || []) if (w.type === 'zone') dot(s.x, s.z, 5, s.lit ? '#ffb65c' : '#6c6452');
    if (w.type === 'zone') dot(w.gate.x, w.gate.z, 5.5, p.ch.run?.lit.length >= 3 ? '#b088ff' : '#4b4560');
    if (w.type === 'camp') for (const s of G.game.spots) dot(s.x, s.z, 4, '#ffb65c');
    dot(p.x, p.z, 4, '#ffffff');
    g.restore();
    g.strokeStyle = '#8d7443';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 2, 0, 7);
    g.stroke();
  }
}
import { UNIQUES as UN } from './data.js';
export { blank, salvage };
