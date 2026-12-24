import { G, R, TAU, clamp, col, damp, dist, rng, weighted } from './util.js';
import { Gfx, U } from './gfx.js';
import { Fx, RUNE, VOID } from './fx.js';
import { Rigs } from './rigs.js';
import { World, BIOMES } from './world.js';
import { Audio } from './audio.js';
import { Player } from './player.js';
import { Boss, BOSSES } from './bosses.js';
import { FOES, Turns, spawn } from './foes.js';
import { after, foesIn, updateShots, updateZones } from './combat.js';
import {
  CLASSES,
  FAUNA,
  RARITY,
  SLOTS,
  GEMS,
  UNIQUES,
  ZONES,
  commonRunes,
  fitOut,
  foeXp,
  gemKey,
  gemName,
  greatRunes,
  makeItem,
  runeName,
  salvage,
  BAG,
  give,
} from './data.js';
import { GLOW } from './particles.js';
import { Save } from './save.js';
import { UI } from './ui.js';
import { gemCanvas, heartCanvas, itemCanvas, runeStone } from './sprites.js';
import { Pads } from './pad.js';
import { SEATS, allDown, as, leash, living, middle, nearestHero, several, tougher } from './party.js';
import * as T from '../lib/three.js';

/** What the old stones say. */
const VERSES = [
  'It was not swallowed. It was put out, and by a hand.',
  'Five fires stood where the sun went down. Light them, and it will remember.',
  'Halvard walked north with forty men. The snow has them still.',
  'The choir sang until the water reached their mouths. Then the water sang.',
  'Do not follow the bell. Nobody rings it.',
  'The smith of giants made one key and one sword. He broke the key.',
  'Leave bread at the crossing. Leave none at the mound.',
  'He sits on a throne with nothing under it, and he is afraid.',
  'When the ravens are silent, stand still. When they laugh, run.',
  'My sister went to Lastlight. If you read this, tell her I was slow, not lost.',
];
const lit = (s) => {
  G.world.lamps.push({ x: s.x, y: 1.1, z: s.z, c: '#ff9040', k: 20 });
  G.world.fires.push({ x: s.x, z: s.z });
};
/** The places on the way where one can do something. */
const PLACES = {
  caravan: {
    name: {
      any: 'Stranded caravan',
      crypt: 'Pilgrims\u2019 caravan',
      cinder: 'Slavers\u2019 wagons',
      pale: 'Snowed-in sleds',
      void: 'Caravan out of time',
    },
    key: 'Search it',
    use(s) {
      const g = G.game;
      G.fx.burst(s.x, 0.8, s.z, 'fire', 10, 3);
      g.loot(s.x, s.z, 1);
      for (let i = 0; i < 2; i++) g.loot(s.x, s.z);
      if (R() < 0.35) g.gem(s.x, s.z);
      g.embers(s.x, s.z, 14);
      if (R() < 0.45) {
        G.ui.call('Something was hiding under the canvas!');
        G.audio.roar(0.5);
        g.wake(s, null, 5);
      } else G.ui.call('They got this far.');
    },
  },
  mound: {
    name: { any: 'Burial mound' },
    key: 'Open the door',
    use(s) {
      G.ui.call('The dead were not done with it.');
      G.audio.roar(0.7);
      G.gfx.shake(0.3);
      G.fx.explode(s.x, s.z, 3, 'shadow', { shake: 0.2 });
      G.game.wake(s, ['husk', 'thrall', 'shield', 'archer'], 7, 2);
      after(0.8, () => G.game.rune(s.x, s.z));
    },
  },
  altar: {
    name: { any: 'Blood stone' },
    key: 'Give a third of your life',
    can(p) {
      if (p.hp > p.sheet.life * 0.4) return true;
      G.ui.call('You have too little left to give.');
    },
    use(s) {
      const p = G.player;
      p.hp -= p.sheet.life / 3;
      G.gfx.hurt = 0.7;
      G.fx.explode(s.x, s.z, 2.4, 'blood', { shake: 0.2 });
      G.audio.chime(2);
      if (R() < 0.5) G.game.rune(s.x, s.z);
      else G.game.gem(s.x, s.z, 1);
      G.game.loot(s.x, s.z, 1);
      G.ui.call('The stone drinks, and gives back.');
    },
  },
  camp: {
    name: { any: 'Cold campfire' },
    key: 'Light it and rest',
    after: lit,
    use(s) {
      for (const p of living()) {
        p.flasks = [3, 3];
        p.hp = p.sheet.life;
        p.mana = p.sheet.mana;
      }
      lit(s);
      G.fx.embers(s.x, 0.4, s.z, 0.5, 40, 'fire', 4);
      G.audio.chime(3);
      G.ui.call('For a moment it is warm. Life, mana and flasks are full.');
    },
  },
  well: {
    name: { any: 'Old well', cinder: 'Warm well', pale: 'Well that never froze' },
    key: 'Fill your flasks',
    use(s) {
      for (const p of living()) p.flasks = [3, 3];
      G.fx.burst(s.x, 1, s.z, 'cold', 14, 3);
      G.audio.chime(2);
      G.ui.call('Cold, clear water. Your flasks are full.');
    },
  },
  stone: {
    name: { any: 'Runestone' },
    key: 'Read it',
    use(s, run) {
      for (const p of living()) p.buffs.saga = 90;
      G.fx.explode(s.x, s.z, 2.4, 'holy', { shake: 0.05 });
      G.audio.chime(1);
      G.ui.call(`\u201c${VERSES[(run.seed + run.lvl) % VERSES.length]}\u201d`, 7);
      after(7.2, () => G.ui.call('The words stay with you: 15% more damage for a while.', 3));
    },
  },
};

/** Name, rank and picture of anything that can lie on the ground. */
const faceOf = ({ item, rune, gem, heart }) =>
  item
    ? { name: item.name, rar: item.rar, pic: () => itemCanvas(item) }
    : rune
      ? {
          name: `${greatRunes.includes(rune) ? 'Great rune' : 'Rune'} ${runeName(rune)}`,
          rar: greatRunes.includes(rune) ? 3 : 1,
          pic: () => runeStone(rune),
        }
      : gem
        ? { name: gemName(gem), rar: 1, pic: () => gemCanvas(gem) }
        : heart
          ? { name: 'Boss heart', rar: 2, pic: heartCanvas }
          : null;
/** An item on the ground is its own little drawing, standing up. */
const show = (d) => {
    const t = new T.CanvasTexture(d.face.pic());
    t.magFilter = t.minFilter = T.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = T.SRGBColorSpace;
    d.pic = new T.Sprite(new T.SpriteMaterial({ map: t, alphaTest: 0.5, transparent: false, color: new T.Color(1.5, 1.5, 1.5) }));
    d.pic.center.set(0.5, 0);
    d.pic.scale.setScalar((d.item ? 0.95 : 0.7) + d.face.rar * 0.06);
    G.gfx.scene.add(d.pic);
  },
  unshow = (d) => {
    if (!d.pic) return;
    G.gfx.scene.remove(d.pic);
    d.pic.material.map.dispose();
    d.pic.material.dispose();
    d.pic = null;
  };
const wipe = () => {
  Turns.clear();
  for (const d of G.drops || []) unshow(d);
  Object.assign(G, {
    foes: [],
    near: [],
    minions: [],
    shots: [],
    zones: [],
    later: [],
    corpses: [],
    drops: [],
    stats: { kills: G.stats?.kills || 0 },
  });
};
wipe();
Object.assign(G, { time: 0, stop: 0, slowFor: 0, frame: 0, state: 'title', player: null, players: [], mid: { x: 0, z: 0 } });
G.input = { mx: 0, mz: 0, aim: { x: 0, z: 0 }, nx: 0, ny: 0, down: {}, held: new Set() };

G.game = {
  // Coming and going -----------------------------------------------------------
  /** Fades out, changes the place, and fades in again. */
  async travel(fn, title) {
    if (this.moving) return;
    this.moving = true;
    G.gfx.fadeTo = 0;
    await new Promise((r) => setTimeout(r, 420));
    fn();
    G.gfx.look.copy(G.gfx.focus);
    this.save();
    await new Promise((r) => setTimeout(r, 120));
    G.gfx.fadeTo = 1;
    this.moving = false;
    if (title) G.ui.place(...title);
    this.hint();
  },
  /** Tells a new player what to do, once in each kind of place. */
  hint() {
    const c = G.player?.ch,
      k = G.world.type,
      t = {
        camp: G.pads.on(G.player)
          ? `Move with the left stick. Walk to the blue Waygate and press ${G.pads.key('use')}.`
          : 'Move with W A S D. Walk to the blue Waygate and press G.',
        zone: G.pads.on(G.player)
          ? `Aim with the right stick, attack with ${G.pads.key(0)} and dodge with ${G.pads.key('roll')}. Light three braziers to open the way to the boss.`
          : 'Attack with the left mouse button and dodge with Space. Light three braziers to open the way to the boss.',
        arena: 'Coloured ground is about to hurt. Step out of it, or dodge through.',
      }[k];
    if (!c || !t || c.tips[k]) return;
    c.tips[k] = true;
    const say = () => {
      if (G.player?.ch !== c || G.world.type !== k) return;
      if (G.ui.panel) setTimeout(say, 800);
      else G.ui.call(t, 9);
    };
    setTimeout(say, 3400);
  },
  enter(biome, seed, type, at) {
    wipe();
    G.fx.clear();
    G.gfx.dark = 0;
    G.gfx.zoomTo = 1;
    G.world.build(biome, seed, type);
    G.audio.mood = biome;
    G.audio.boss = false;
    this.boss = null;
    this.spots = [];
    for (const p of G.players)
      Object.assign(p, {
        dead: 0,
        y: 0,
        now: null,
        act: null,
        dash: null,
        rollT: 0,
        lock: 0,
        sky: null,
        shell: null,
        buffs: {},
        px: 0,
        pz: 0,
        safe: 1.5,
        chill: 0,
        heals: 0,
        fills: 0,
        spot: null,
      });
    this.gather(at || G.world.start);
    this.level = 1;
  },
  /** Everybody to one place, next to each other. */
  gather(at) {
    G.players.forEach((p, i) => {
      const a = Math.PI * 0.75 + (i * TAU) / 3,
        q = i ? G.world.near(at.x + Math.cos(a) * 1.5, at.z + Math.sin(a) * 1.5, 3) : at;
      p.x = q.x;
      p.z = q.z;
    });
    G.gfx.focus.set(at.x, 0, at.z);
  },
  /** Full life, mana and flasks for everybody. */
  restore() {
    for (const p of G.players) {
      p.hp = p.sheet.life;
      p.mana = p.sheet.mana;
      p.ward = p.sheet.ward;
      p.flasks = [3, 3];
    }
  },

  // Together ---------------------------------------------------------------------
  /** `G.player` between two frames: whose window is open, or else the host. */
  settle() {
    G.player = (G.ui.panel && G.players.includes(G.ui.who) && G.ui.who) || G.players[0] || null;
  },
  /** Somebody uses what is near. */
  use(p) {
    const s = p.spot;
    if (!s || p.dead || s.off?.(s)) return;
    G.player = p;
    s.use(s);
    this.settle();
  },
  /** Changes who plays, and how much the enemies around can take. */
  regroup(fn) {
    const a = tougher(),
      b = tougher(true);
    fn();
    for (const f of G.foes) {
      const k = f.boss ? tougher(true) / b : tougher() / a;
      f.hp *= k;
      f.max *= k;
    }
  },
  join(ch, input) {
    const seat = Array.from({ length: SEATS }, (_, i) => i).find((i) => !G.players.some((p) => p.seat === i));
    if (seat == null || G.players.some((p) => p.ch === ch)) return null;
    ch.slots ||= ['basic'];
    fitOut(ch);
    const p = new Player(ch, seat, input),
      h = nearestHero(G.players[0]) || G.players[0],
      q = G.world.near(h.x + R.range(-1.5, 1.5), h.z + R.range(-1.5, 1.5), 3);
    Object.assign(p, { x: q.x, z: q.z, safe: 2.5 });
    this.regroup(() => G.players.push(p));
    p.hp = p.sheet.life;
    G.fx.explode(p.x, p.z, 2.6, 'holy', { shake: 0.1 });
    G.fx.embers(p.x, 0.2, p.z, 0.8, 40, 'holy', 5);
    G.audio.chime(3);
    this.save();
    return p;
  },
  leave(p) {
    if (p === G.players[0] || !G.players.includes(p)) return;
    this.save();
    for (const m of G.minions.filter((m) => m.by === p)) m.fall(true);
    G.fx.burst(p.x, 1, p.z, 'holy', 20, 5);
    this.regroup(() => G.players.splice(G.players.indexOf(p), 1));
    G.ui.crowd();
    G.ui.call(`${p.ch.name} left.`, 2.5);
    this.settle();
    if (allDown() && G.ui.panel !== 'dead') this.lost(G.players[0].src);
  },
  /** Whoever fell gets up while a friend stands next to them, or slowly alone once it is quiet. */
  lift(dt) {
    if (allDown()) return;
    for (const p of G.players) {
      if (!p.dead) continue;
      const n = living().filter((o) => dist(o, p) < 2.3).length,
        calm = !G.foes.some((f) => !f.gone && (f.boss || (f.woke && !f.away)) && Math.min(dist(f, p), dist(f, G.mid)) < 20);
      p.lifted = clamp((p.lifted || 0) + (n ? n / 2.6 : calm ? 0.1 : -0.4) * dt);
      if (n && R() < dt * 20) G.fx.embers(p.x, 0.2, p.z, 0.6, 1, 'holy', 3);
      if (p.lifted >= 1) this.raise(p, 0.4);
    }
  },
  raise(p, k) {
    p.dead = p.lifted = 0;
    p.hp = p.sheet.life * k;
    p.mana = Math.max(p.mana, p.sheet.mana * k);
    p.safe = 2;
    G.fx.explode(p.x, p.z, 2.4, 'holy', { shake: 0.15 });
    G.fx.embers(p.x, 0.2, p.z, 0.8, 40, 'holy', 5);
    G.audio.chime(4);
  },
  camp() {
    return this.travel(() => {
      this.enter('camp', 11, 'camp');
      const w = G.world;
      this.restore();
      this.spots = [
        { ...w.way, r: 3, name: 'The Waygate', key: 'Choose where to go', use: () => G.ui.open('map') },
        { ...w.smith, r: 2.8, name: 'Orla, the smith', key: 'Work on your gear', use: () => G.ui.open('smith') },
        { ...w.gems, r: 2.8, name: 'Dvalin, the gem cutter', key: 'Set and cut gems', use: () => G.ui.open('gems') },
        { ...w.sage, r: 2.8, name: 'Emric, keeper of the fire', key: 'Talk', use: () => G.ui.open('sage') },
      ];
    }, ['Lastlight', G.players[0].ch.beacons.length ? `${G.players[0].ch.beacons.length} of 5 beacons burn` : 'The last fire in the world']);
  },
  /** A land to fight through. deep: how far down the endless dark. */
  zone(id, o = {}) {
    const c = G.players[0].ch,
      z = ZONES.find((x) => x.id === id),
      old = c.run,
      keep = o.resume && old;
    if (!keep)
      c.run = {
        id,
        seed: (Math.random() * 1e9) | 0,
        lvl: o.deep ? 35 + o.deep : clamp(c.lvl, z.lvl, z.top),
        lit: [],
        dead: [],
        deep: o.deep || 0,
        boss: o.deep ? R.pick(ZONES).boss : z.boss,
      };
    const run = c.run;
    return this.travel(() => {
      this.enter(run.id, run.seed, 'zone');
      this.level = run.lvl;
      this.populate(run);
      this.shrines = G.world.shrines.map((s, i) => ({ ...s, i, lit: run.lit.includes(i) }));
      for (const s of this.shrines) {
        s.mesh = G.world.thing('brazier', s.x, s.z, { solid: 1.1 });
        this.spots.push({
          x: s.x,
          z: s.z,
          r: 3.2,
          shrine: s,
          name: 'Dead brazier',
          key: 'Light it',
          use: () => this.ambush(s),
          off: () => s.lit || s.busy,
        });
      }
      G.world.thing('gate', G.world.gate.x, G.world.gate.z, { rot: Math.PI / 4, see: true });
      this.spots.push({ ...G.world.gate, r: 3.2, name: BOSSES[run.boss].name, key: 'Enter', use: () => this.arena(), off: () => run.lit.length < 3 });
      for (const n of G.world.nooks) {
        const id2 = 'c' + Math.round(n.x);
        if (run.dead.includes(id2)) continue;
        const m = G.world.thing('chest', n.x, n.z, { rot: R() * 6 });
        this.spots.push({
          x: n.x,
          z: n.z,
          r: 2,
          name: 'Old chest',
          key: 'Open',
          id: id2,
          use: (s) => {
            run.dead.push(id2);
            s.done = true;
            G.world.group.remove(m);
            G.fx.explode(n.x, n.z, 1.6, 'holy', { shake: 0.1 });
            for (let i = 0; i < 2; i++) this.loot(n.x, n.z, i ? 0 : 1);
            if (R() < 0.6) this.gem(n.x, n.z);
            this.embers(n.x, n.z, 12);
          },
          off: (s) => s.done,
        });
      }
      for (const n of G.world.places) this.place(n, run);
      if (o.resume && run.lit.length) {
        const s = this.shrines[run.lit[run.lit.length - 1]],
          q = G.world.near(s.x, s.z + 3);
        this.gather(q);
      }
    }, [run.deep ? `The Deep Dark, depth ${run.deep}` : BIOMES[run.id].name, run.deep ? BIOMES[run.id].name : `Level ${run.lvl}`]);
  },
  /** Something to do on the way: a caravan to search, a stone to read, a grave to open. Each works once. */
  place(n, run) {
    const k = PLACES[n.kind],
      id = `${n.kind}${Math.round(n.x)}`,
      s = { x: n.x, z: n.z, r: 2.9, name: k.name[run.id] || k.name.any, key: k.key, place: n.kind, done: run.dead.includes(id), off: (s) => s.done };
    s.use = () => {
      if (k.can && !k.can(G.player)) return;
      s.done = true;
      run.dead.push(id);
      k.use(s, run);
      this.save();
    };
    if (s.done) k.after?.(s);
    this.spots.push(s);
  },
  /** Enemies that were lying in wait. */
  wake(s, kinds, n, lead) {
    const run = G.players[0].ch.run;
    for (let i = 0; i < n; i++)
      after(0.25 + i * 0.16, () => {
        const a = R() * TAU,
          q = G.world.near(s.x + Math.cos(a) * R.range(2.5, 5), s.z + Math.sin(a) * R.range(2.5, 5), 6),
          f = spawn(kinds ? R.pick(kinds) : weighted(run.deep ? Object.values(FAUNA).flat() : FAUNA[run.id]), q.x, q.z, run.lvl);
        f.woke = true;
        if (lead && i === 0) f.promote(lead);
      });
  },
  arena() {
    const run = G.players[0].ch.run;
    return this.travel(() => {
      this.enter(run.id, run.seed + 1, 'arena');
      this.level = run.lvl;
      const c = G.world.center;
      this.restore();
      for (const p of G.players) p.safe = 3;
      const b = (this.boss = new Boss(run.boss, c.x, c.z - 5, run.lvl + (run.deep ? 1 : 0), { tough: run.deep ? 1.15 : 1 }));
      G.foes.push(b);
      G.audio.boss = true;
      G.gfx.zoomTo = 1.16;
      G.ui.bossIn(b);
    }, [BOSSES[run.boss].name, BOSSES[run.boss].intro]);
  },
  populate(run) {
    const r = rng(run.seed + 77),
      w = G.world,
      spots = [],
      cells = [];
    for (let z = 0; z < w.n; z++)
      for (let x = 0; x < w.n; x++) {
        const k = z * w.n + x;
        if (w.open[k] && !w.blocked[k]) cells.push({ x: x * 2 + 1, z: z * 2 + 1 });
      }
    r.shuffle(cells);
    let gap = 10.5;
    for (const c of cells) {
      if (spots.length >= 38) break;
      if (dist(c, w.start) < 17 || w.shrines.some((s) => dist(s, c) < 10) || spots.some((s) => dist(s, c) < gap)) continue;
      spots.push(c);
    }
    const fauna = run.deep ? Object.values(FAUNA).flat() : FAUNA[run.id],
      dead = new Set(run.dead);
    spots.forEach((s, i) => {
      const main = weighted(fauna, r),
        size = FOES[main].pack ||
          { gnawer: [5, 8], imp: [4, 6], husk: [4, 7], brute: [1, 2], sentinel: [1, 3], worm: [1, 3], shield: [2, 3], ooze: [2, 4] }[main] || [2, 4],
        n = r.int(...size),
        side = r() < 0.55 ? weighted(fauna, r) : null,
        m = side && side !== main ? r.int(1, ['gnawer', 'husk', 'imp', 'raven', 'howler', 'thrall'].includes(side) ? 3 : 1) : 0,
        tier = r(),
        pack = [];
      for (let k = 0; k < n + m; k++) {
        const id = `${i}.${k}`,
          a = r() * TAU,
          d = r.range(0.4, 2.8),
          el = tier < 0.15 ? (k === 0 ? 2 : 0) : tier < 0.33 ? 1 : 0;
        if (dead.has(id)) continue;
        const q = w.near(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, 5),
          f = spawn(k < n ? main : side, q.x, q.z, run.lvl, { quiet: true });
        f.id = id;
        f.pack = pack;
        if (el) f.promote(el);
        pack.push(f);
      }
    });
  },
  /** Lighting a brazier wakes everything around it. */
  ambush(s) {
    const run = G.players[0].ch.run,
      l = [],
      fauna = run.deep ? Object.values(FAUNA).flat() : FAUNA[run.id];
    s.busy = true;
    G.ui.call('The dark comes for the flame. Hold on!');
    G.audio.roar(0.7);
    G.gfx.shake(0.3);
    G.fx.mark({ x: s.x, z: s.z, r: 9, kind: RUNE, life: 24, c: '#ffb050', k: 0.8 });
    const wave = (n, boss) => {
      for (let i = 0; i < n; i++)
        after(i * 0.12, () => {
          const a = R() * TAU,
            q = G.world.near(s.x + Math.cos(a) * R.range(6, 9), s.z + Math.sin(a) * R.range(6, 9), 6);
          const f = spawn(weighted(fauna), q.x, q.z, run.lvl);
          f.woke = true;
          if (boss && i === 0) f.promote(2);
          l.push(f);
        });
    };
    wave(7);
    let t = 0,
      second = false;
    G.zones.push({
      t: 0,
      life: 1e9,
      update: (dt, z) => {
        t += dt;
        G.gfx.light(s.x, 2.2, s.z, '#ffb050', 20 + Math.min(40, t * 3), 12);
        G.fx.flames(s.x, 1.6, s.z, 0.3, 1, 'fire', 0.6 + Math.min(1, t / 14), 2.5);
        if (!living().some((p) => dist(p, s) <= 26)) {
          s.busy = false;
          z.off = true;
          for (const f of l)
            if (!f.gone) {
              f.quick = f.gone = true;
              f.goneT = 0;
            }
          if (!allDown()) G.ui.call('The flame went out. Try again.');
          return;
        }
        for (const f of l) if (!f.gone && !f.away && !f.coming && dist(f, s) > 24) f.jump(G.world.near(s.x + R.range(-8, 8), s.z + R.range(-8, 8)));
        const left = l.filter((f) => !f.gone).length;
        if (!second && t > 2 && (left <= 2 || t > 14)) {
          second = true;
          wave(8, true);
          t = 2;
        } else if (second && t > 4 && !left) {
          z.off = true;
          this.light(s);
        }
      },
    });
  },
  light(s) {
    const run = G.players[0].ch.run;
    s.busy = false;
    s.lit = true;
    if (!run.lit.includes(s.i)) run.lit.push(s.i);
    for (const p of G.players) {
      if (p.dead) this.raise(p, 0.6);
      p.flasks = [3, 3];
    }
    G.fx.explode(s.x, s.z, 7, 'holy', { shake: 0.5 });
    G.fx.embers(s.x, 1.6, s.z, 0.8, 90, 'fire', 7);
    G.gfx.flash = 0.25;
    G.audio.chime(4);
    for (let i = 0; i < 2; i++) this.loot(s.x, s.z + 2.4, i ? 0 : 1);
    this.rune(s.x, s.z + 2.4);
    this.embers(s.x, s.z + 2, 14 + run.lvl);
    const n = run.lit.length;
    G.ui.call(n < 3 ? `${n} of 3 braziers burn. If you fall, you wake here.` : 'All three burn. The gate is open!', 4);
    this.save();
  },

  // Rewards ------------------------------------------------------------------------
  credit(f) {
    const run = G.players[0].ch.run;
    G.stats.kills++;
    G.player.ch.kills++;
    if (f.id && run) run.dead.push(f.id);
    if (f.called || f.def.name === 'heartbloom' || f.def.name === 'mirror') return;
    const size = f.gen ? 0.4 : 1;
    // Everybody who stands learns from it, and gets closer to a full flask.
    for (const p of living()) {
      const gap = p.ch.lvl - f.lvl,
        k = gap > 4 ? Math.max(0.08, 1 - (gap - 4) * 0.13) : 1;
      p.xp(foeXp(Math.min(f.lvl, p.ch.lvl + 5)) * [1, 2, 6][f.elite] * (0.55 + 0.45 * f.def.life) * k * size);
      p.flaskK += f.elite ? 3 : size;
      if (p.flaskK >= 12) {
        p.flaskK = 0;
        const i = p.flasks[0] <= p.flasks[1] ? 0 : 1;
        if (p.flasks[i] < 3) p.flasks[i]++;
        else if (p.flasks[1 - i] < 3) p.flasks[1 - i]++;
      }
    }
    // More people, more to find.
    const luck = (1 + G.player.sheet.s.find / 100) * size * (1 + (G.players.length - 1) * 0.5);
    if (f.elite === 2) {
      this.loot(f.x, f.z, R() < 0.55 * luck ? 1 : 0);
      if (R() < 0.35 * luck) this.loot(f.x, f.z, 0);
      if (R() < 0.3) this.rune(f.x, f.z);
      if (R() < 0.3) this.gem(f.x, f.z);
      this.embers(f.x, f.z, 6);
    } else {
      if (R() < (f.elite ? 0.4 : 0.105) * luck) this.loot(f.x, f.z, 0);
      if (R() < (f.elite ? 0.03 : 0.005) * size) this.rune(f.x, f.z);
      if (R() < (f.elite ? 0.03 : 0.006) * size) this.gem(f.x, f.z);
    }
    if (R() < 0.24 * size) this.embers(f.x, f.z, R.int(1, 3));
  },
  /** tier 0: common, now and then magic. 1: magic. 2: rare, which only bosses leave behind. */
  loot(x, z, tier = 0, unique) {
    // Often something for one of those who play.
    const c = R.pick(G.players).ch,
      it = makeItem(this.level + (tier ? 1 : 0), {
        rar: tier || undefined,
        luck: G.player.sheet.s.find / 4,
        unique,
        cls: R() < 0.7 ? c.cls : undefined,
      });
    this.drop({ item: it }, x, z);
    if (it.rar >= 2) G.audio.drop(it.rar);
  },
  rune(x, z, great) {
    this.drop({ rune: R.pick(great ? greatRunes : commonRunes) }, x, z);
    if (great) G.audio.drop(3);
  },
  gem(x, z, up = 0) {
    const g = 1 + up + (this.level > 13 && R() < 0.3 ? 1 : 0) + (this.level > 26 && R() < 0.3 ? 1 : 0);
    this.drop({ gem: gemKey(R.pick(Object.keys(GEMS)), Math.min(5, g)) }, x, z);
  },
  embers(x, z, n) {
    this.drop({ embers: n }, x, z);
  },
  drop(d, x, z) {
    // Items land apart from each other, so that each one can be seen and picked up.
    d.face = faceOf(d);
    let q;
    for (let i = 0; i < 30; i++) {
      const a = R() * TAU,
        r = R.range(0.6, 1.6 + i * 0.13);
      q = G.world.near(x + Math.cos(a) * r, z + Math.sin(a) * r, 4);
      if (!d.face || !G.drops.some((o) => o.face && !o.done && Math.hypot(o.tx - q.x, o.tz - q.z) < 1.7)) break;
    }
    G.drops.push({ ...d, x, z, tx: q.x, tz: q.z, t: 0 });
  },
  grab(d) {
    const c = G.player.ch;
    if (d.embers) {
      // Enough for everybody.
      for (const p of G.players) p.ch.embers += d.embers;
      d.done = true;
      G.fx.burst(d.x, 0.6, d.z, 'fire', 6, 3);
      G.audio.ui(1);
      return;
    }
    if (!d.item) {
      const [st, k] = d.rune ? ['rune', d.rune] : d.gem ? ['gem', d.gem] : ['heart', 'heart'];
      if (!give(c, st, k)) return this.tooFull();
      c.inv.find((i) => i.st === st && i.k === k).fresh = true;
      d.done = true;
      G.audio.drop(d.face.rar);
      G.ui.got(d.face);
      return;
    }
    if (c.inv.length >= BAG) return this.tooFull();
    c.inv.push(d.item);
    d.item.fresh = true;
    d.done = true;
    G.audio.drop(d.item.rar);
    G.ui.got(d.face, d.item);
    if (!c.eq[d.item.slot] && (d.item.slot !== 'weapon' || d.item.cls === c.cls)) {
      this.equip(d.item, true);
    }
  },
  tooFull() {
    if (this.full > G.time) return;
    this.full = G.time + 4;
    G.ui.call('Your bag is full. Salvage something first.', 2);
  },
  equip(it, quiet) {
    const c = G.player.ch;
    if (it.slot === 'weapon' && it.cls !== c.cls) {
      G.ui.call(`Only a ${CLASSES[it.cls].name} can use this.`, 1.8);
      return false;
    }
    const i = c.inv.indexOf(it),
      old = c.eq[it.slot];
    if (i >= 0) old ? c.inv.splice(i, 1, old) : c.inv.splice(i, 1);
    c.eq[it.slot] = it;
    delete it.fresh;
    G.player.refresh();
    if (!quiet) G.audio.ui(1);
    return true;
  },
  scrap(l) {
    const c = G.player.ch;
    let n = 0;
    for (const it of l) {
      const i = c.inv.indexOf(it);
      if (i >= 0) {
        c.inv.splice(i, 1);
        n += salvage(it);
        // Gems are never lost.
        for (const g of it.sok || []) if (g) give(c, 'gem', g, 1, true);
      }
    }
    c.embers += n;
    if (n) G.audio.hit('block');
    return n;
  },
  bossDown(b) {
    const c = G.players[0].ch,
      run = c.run;
    b.deadT = 0;
    G.audio.boss = false;
    G.gfx.dark = 0;
    G.zones.length = 0;
    G.later.length = 0;
    G.fx.tele.length = 0;
    G.shots = G.shots.filter((s) => s.team);
    for (const f of G.foes)
      if (f !== b && !f.gone) {
        f.gone = f.quick = true;
        f.goneT = 0;
      }
    G.stop = 0.25;
    G.slowFor = 2.2;
    G.gfx.flash = 0.7;
    G.gfx.shake(1);
    for (const p of G.players) {
      if (p.dead) this.raise(p, 0.5);
      p.safe = 6;
    }
    G.ui.bossOut(true);
    for (let i = 0; i < 9; i++)
      after(i * 0.2, () => {
        G.fx.explode(b.x + R.range(-1.5, 1.5), b.z + R.range(-1.5, 1.5), 2.4, 'holy', { shake: 0.25, y: R.range(0.5, 3) });
      });
    after(2, () => {
      G.fx.explode(b.x, b.z, 9, 'holy', { shake: 1 });
      G.gfx.ripple(b.x, 1, b.z, 0.09);
      G.fx.embers(b.x, 1, b.z, 2, 160, 'holy', 9);
      G.audio.level_up();
      this.embers(b.x, b.z, 40 + run.lvl * 3);
      const own = UNIQUES.filter((u) => u.boss === b.id),
        first = !run.deep && !c.beacons.includes(run.id);
      this.loot(b.x, b.z, 2);
      if (first || R() < 0.4 + run.deep * 0.01) this.loot(b.x, b.z, 2);
      // A rare one more for every friend.
      for (let i = 1; i < G.players.length; i++) this.loot(b.x, b.z, 2);
      for (let i = 0; i < 1 + G.players.length; i++) this.loot(b.x, b.z, 1);
      if (R() < (first ? 0.35 : 0.1 + Math.min(0.1, run.deep * 0.005))) this.loot(b.x, b.z, 0, R.pick(own));
      this.drop({ heart: true }, b.x, b.z);
      if (first || R() < 0.45) this.rune(b.x, b.z, true);
      this.rune(b.x, b.z);
      for (let i = 0; i < 2; i++) this.gem(b.x, b.z, 1);
    });
    for (const p of G.players) p.xp(foeXp(Math.min(b.lvl, p.ch.lvl + 5)) * 45);
    G.player.ch.kills++;
    if (run.deep) for (const p of G.players) if (p.ch.beacons.length === 5) p.ch.deep = Math.max(p.ch.deep, run.deep);
    const id = run.id,
      deep = run.deep;
    let first = false;
    if (!deep && !c.beacons.includes(id)) {
      c.beacons.push(id);
      first = true;
    }
    // It counts in a friend's own story too, if it is the next one there.
    if (!deep) for (const p of G.players) if (ZONES[p.ch.beacons.length]?.id === id) p.ch.beacons.push(id);
    c.run = null;
    this.save();
    after(4.2, () => {
      const w = G.world.center;
      G.world.thing('portal', w.x, w.z, { rot: Math.PI / 4, see: true });
      G.fx.explode(w.x, w.z, 3, 'light', { shake: 0.2 });
      this.spots.push({ x: w.x, z: w.z, r: 3, name: 'Way back', key: 'Return to Lastlight', use: () => this.camp() });
      G.gfx.zoomTo = 1;
      G.ui.beacon(first, deep, id);
    });
  },
  died(p, src) {
    p.ch.deaths++;
    G.gfx.shake(0.8);
    if (!allDown()) {
      G.ui.call(`${p.ch.name} fell. Stand next to them to lift them up.`, 4);
      this.save();
      return;
    }
    G.slowFor = 1.5;
    this.lost(src);
  },
  /** Nobody stands any more. */
  lost(src) {
    let lost = 0;
    for (const p of G.players) {
      const n = Math.round(p.ch.xp * 0.1);
      p.ch.xp -= n;
      if (p === G.players[0]) lost = n;
    }
    this.save();
    setTimeout(() => G.state === 'play' && G.players.length && allDown() && G.ui.panel !== 'dead' && G.ui.fallen(src, lost), 1700);
  },
  /** After a fall: back to the last brazier, or to the boss's door. */
  rise() {
    const c = G.players[0].ch;
    G.ui.bossOut();
    this.restore();
    if (!c.run) return this.camp();
    return G.world.type === 'arena' ? this.arena() : this.zone(c.run.id, { resume: true });
  },
  save() {
    for (const { ch: c, seat } of G.players) {
      // The host stays on top of the list.
      c.seen = Date.now() - seat;
      if (!Save.data.chars.includes(c)) Save.data.chars.push(c);
    }
    Save.store();
  },
  play(ch) {
    ch.slots ||= ['basic'];
    fitOut(ch);
    G.players = [];
    G.player = new Player(ch, 0, G.pads.last == null ? G.input : G.pads.input(G.pads.last));
    G.players.push(G.player);
    G.state = 'play';
    G.ui.hud(true);
    const friends = G.ui.together;
    G.ui.together = false;
    return this.camp().then(() => friends && G.ui.openLobby());
  },
  quit() {
    this.save();
    return this.travel(() => {
      G.player = null;
      G.players = [];
      G.state = 'title';
      G.ui.hud(false);
      this.backdrop();
      G.ui.title();
    });
  },
  /** The scene behind the title. */
  backdrop() {
    wipe();
    G.fx.clear();
    this.spots = [];
    G.gfx.dark = 0;
    G.gfx.zoomTo = 0.8;
    G.world.build('camp', 11, 'camp');
    G.audio.mood = 'camp';
    G.audio.boss = false;
    G.gfx.focus.set(G.world.center.x - 3.2, 0, G.world.center.z - 3.2);
    G.gfx.look.copy(G.gfx.focus);
  },
  mods: { FOES },
};

// Each frame ------------------------------------------------------------------------
const NPCS = { t: 0 };
/** The chosen class steps up to the fire while a character is made. */
function model(dt) {
  const k = G.ui.model,
    w = G.world,
    g = G.gfx,
    s = Math.sin(g.yaw),
    c = Math.cos(g.yaw),
    x = w.center.x + s * 5.2,
    z = w.center.z + c * 5.2;
  g.zoomTo = k ? 0.38 : 0.8;
  if (!k) {
    g.focus.set(w.center.x - s * 4.6, 0, w.center.z - c * 4.6);
    return;
  }
  const q = innerWidth > 900 ? 2.9 : 0;
  g.focus.set(x + c * q, 0, z - s * q);
  if (NPCS.k !== k) {
    NPCS.k = k;
    NPCS.a = 0;
    G.fx.explode(x, z, 1.6, { warden: 'phys', stalker: 'poison', cinder: 'fire', grave: 'shadow' }[k], { shake: 0.05 });
  }
  NPCS.a += dt;
  const u = (NPCS.a % 4.5) / 0.9;
  G.gfx.light(x + s * 2, 3, z + c * 2, '#ffd8b0', 34, 9);
  G.rigs.add(k, {
    x,
    z,
    rot: g.yaw + 0.35,
    clock: NPCS.t,
    seed: 0,
    walk: 0,
    run: 0,
    scale: 1,
    act: u < 1 ? { n: { warden: 'slam', stalker: 'bow', cinder: 'cast', grave: 'cast' }[k], t: u } : null,
  });
}
/** Looks at everybody at once, a bit ahead of where a single player aims. */
function camera(host) {
  const at = middle(),
    f = G.gfx.focus,
    I = host.input,
    solo = !several(),
    b = G.game.boss;
  f.set(at.x, 0, at.z);
  // Far enough away for all of them, with some room at the edges.
  let z = solo ? 1 : Math.max(1.04, (at.w / 2 + 4.8) / 14.8, (at.h / 2 + 4.4) / 10.3);
  if (solo) {
    const a = I.look || I.aim,
      lead = 0.13;
    f.x += clamp(a.x - host.x, -9, 9) * lead;
    f.z += clamp(a.z - host.z, -9, 9) * lead;
  }
  if (b && !b.gone) {
    const far = clamp(dist(b, at) / 22),
      k = (0.2 + far * 0.2) * (solo ? 1 : 0.6);
    z = Math.max(1.1, z) + far * (solo ? 0.24 : 0.14);
    f.x += (b.x - at.x) * k;
    f.z += (b.z - at.z) * k;
  }
  if (!solo) {
    // The cards of the players cover the lower edge.
    f.x += Math.sin(G.gfx.yaw) * 1.5 * z;
    f.z += Math.cos(G.gfx.yaw) * 1.5 * z;
  }
  if (!solo || (b && !b.gone)) G.gfx.zoomTo = z;
  else if (G.world.type !== 'arena') G.gfx.zoomTo = 1;
}
export function tick(dt, real) {
  const g = G.game,
    all = G.players,
    host = all[0],
    I = G.input,
    far = several() ? 8 : 0;
  g.settle();
  G.time += dt;
  G.frame++;
  G.mid = host ? middle() : G.gfx.focus;
  G.world.update(dt, G.mid, host ? (living().length ? living() : all) : [G.mid]);
  if (G.world.type === 'camp') campLife(dt);
  if (!host) model(dt);
  else {
    const y = G.gfx.yaw,
      r = (I.down.right ? 1 : 0) - (I.down.left ? 1 : 0),
      u = (I.down.up ? 1 : 0) - (I.down.down ? 1 : 0);
    I.mx = r * Math.cos(y) - u * Math.sin(y);
    I.mz = -r * Math.sin(y) - u * Math.cos(y);
    G.gfx.pick(I.nx, I.ny, I.aim);
    for (const p of all) {
      G.player = p;
      p.wasX = p.x;
      p.wasZ = p.z;
      if (G.state === 'play' && !p.dead) {
        for (let i = 0; i < 6; i++) if (p.input.held.has(i) && !(G.world.type === 'camp' && !I.free)) p.use(i);
      }
      p.update(dt);
    }
    if (far) leash();
    g.lift(dt);
    const m = G.mid;
    G.near = G.foes.filter((f) => !f.gone && Math.abs(f.x - m.x) < 24 + far && Math.abs(f.z - m.z) < 24 + far);
    for (let i = G.foes.length - 1; i >= 0; i--) {
      const f = G.foes[i];
      if (f.gone || f.boss || (Math.abs(f.x - m.x) < 32 + far && Math.abs(f.z - m.z) < 32 + far)) {
        // Fire and poison count for whoever hit it last.
        G.player = all.includes(f.by) ? f.by : host;
        if (!f.update(dt)) G.foes.splice(G.foes.indexOf(f), 1);
      }
    }
    for (const s of [...G.minions]) {
      G.player = s.by || host;
      s.update(dt);
    }
    updateZones(dt);
    updateShots(dt);
    G.player = host;
    drops(dt);
    for (const p of all) p.draw();
    for (const f of G.foes)
      if (Math.abs(f.x - m.x) < 26 + far && Math.abs(f.z - m.z) < 26 + far) {
        f.draw();
        if (f.elite === 2 && !f.gone && R() < dt * 8) G.fx.embers(f.x, 0.2, f.z, f.r, 1, 'fire', 1.6);
      }
    for (const s of G.minions) s.draw?.();
    for (const s of G.shots) G.rigs.add(s.rig, s);
    camera(host);
    for (const p of all) {
      p.spot = null;
      if (!p.dead) for (const s of g.spots) if (!s.off?.(s) && dist(s, p) < s.r && (!p.spot || dist(s, p) < dist(p.spot, p))) p.spot = s;
    }
    G.gfx.low = Math.max(...all.map((p) => (p.dead ? 0 : clamp(1 - p.hp / p.sheet.life / 0.33)))) * (far ? 0.5 : 1);
    for (const s of g.shrines || [])
      if (s.lit && G.world.type === 'zone' && dist(s, m) < 28 + far) {
        G.gfx.light(s.x, 2.4, s.z, '#ffb050', 46, 14);
        if (R() < dt * 50) G.fx.flames(s.x, 1.6, s.z, 0.35, 1, 'fire', 1.7, 3.2);
        if (R() < dt * 8) G.fx.embers(s.x, 1.8, s.z, 0.3, 1, 'fire', 3);
      }
    const run = host.ch.run,
      w = G.world;
    if (w.type === 'zone' && run?.lit.length >= 3 && dist(w.gate, m) < 28 + far) {
      G.gfx.light(w.gate.x, 2, w.gate.z, '#a070ff', 40, 12);
      if (R() < dt * 24) G.fx.motes(w.gate.x, 1.8, w.gate.z, 1.8, 1, 'shadow');
      if (!w.gm || w.gm.t > 0.8) w.gm = G.fx.mark({ x: w.gate.x, z: w.gate.z, r: 2.2, kind: VOID, life: 1.2, c: '#a070ff', fin: 0.4, fout: 0.4 });
    }
    for (const p of all) if (!p.dead) p.ch.time += real;
    if ((g.auto = (g.auto || 0) + real) > 20) {
      g.auto = 0;
      g.save();
    }
    g.settle();
  }
  // A darker world, for the fights that ask for it.
  const m = G.world.b.mood,
    d = (g.darkness = damp(g.darkness || 0, G.gfx.dark || 0, 2.5, dt));
  G.gfx.sun.intensity = m.sunI * (1 - d * 0.97);
  G.gfx.hemi.intensity = m.hemiI * (1 - d * 0.93);
  G.fx.update(dt);
  G.rigs.done();
}
function campLife(dt) {
  const w = G.world,
    c = w.center,
    n = G.players[0]?.ch.beacons.length ?? 2,
    k = 1 + n * 0.16;
  NPCS.t += dt;
  if (R() < dt * 55 * k) G.fx.flames(c.x, 0.5, c.z, 0.5 * k, 1, 'fire', 1.15 * k, 4.4);
  if (R() < dt * 16) G.fx.embers(c.x, 0.8, c.z, 0.9, 1, 'fire', 4);
  if (R() < dt * 4) G.fx.smoke(c.x, 3.4, c.z, '#201c1a', 1, 0.7, 2.4, 2.4, 0.5);
  G.gfx.light(c.x, 2.6, c.z, '#ff8a38', 95 * k + Math.sin(NPCS.t * 9) * 7, 26);
  const stand = (rig, s, o) => {
    const look = (G.player && nearestHero(s)) || c;
    G.rigs.add(rig, {
      x: s.x + (o.dx || 0),
      z: s.z + (o.dz || 0),
      rot: Math.atan2(look.x - s.x, look.z - s.z),
      clock: NPCS.t,
      seed: o.seed,
      walk: 0,
      run: 0,
      scale: o.s || 1,
      tint: o.tint,
      act: o.act,
    });
  };
  if (w.smith) {
    const u = (NPCS.t * 0.55) % 1;
    stand('warden', w.smith, { dx: -1.1, dz: -0.3, seed: 2, tint: [1.15, 0.8, 0.65], s: 1.02, act: { n: 'swing', t: u } });
    if (u > 0.5 && !NPCS.hit) {
      NPCS.hit = true;
      G.fx.spray(w.smith.x, 1.1, w.smith.z, R() * TAU, 'fire', 7, 4, 3);
      if (G.player && dist(G.mid, w.smith) < 9) G.audio.hit('block', w.smith.x, w.smith.z);
    }
    if (u < 0.5) NPCS.hit = false;
    stand('dwarf', w.gems, { dx: 0.95, dz: -0.6, seed: 6, act: { n: 'tinker', t: (NPCS.t * 0.4) % 1 } });
    G.gfx.light(w.gems.x, 1.5, w.gems.z, ['#ff5060', '#5080ff', '#c070ff', '#50e080'][Math.floor(NPCS.t / 3) % 4], 9, 5);
    if (R() < dt * 3)
      G.fx.p.emit({
        p: [w.gems.x + R.range(-0.4, 0.4), 1.1, w.gems.z + R.range(-0.3, 0.3)],
        life: 0.5,
        s0: 0.22,
        s1: 0.03,
        c0: col(R.pick(['#ff7080', '#80a0ff', '#e0b0ff', '#90ffb0']), 1.6),
        k: 6,
        spin: 3,
      });
    stand('cinder', w.sage, { seed: 4, tint: [0.8, 0.85, 1.1] });
    G.fx.p.emit({
      p: [w.way.x + R.range(-1, 1), 1.8 + R.range(-1, 1), w.way.z + R.range(-1, 1)],
      life: 0.8,
      s0: 0.35,
      s1: 0.05,
      c0: col('#5080e0', 0.7),
      k: GLOW,
    });
    G.gfx.light(w.way.x, 1.8, w.way.z, '#6090ff', 20, 8);
  }
}
function drops(dt) {
  const l = living();
  for (let i = G.drops.length - 1; i >= 0; i--) {
    const d = G.drops[i];
    d.t += dt;
    const u = clamp(d.t / 0.45);
    if (u < 1) {
      d.y = Math.sin(u * Math.PI) * 1.6;
      d.x += (d.tx - d.x) * Math.min(1, dt * 7);
      d.z += (d.tz - d.z) * Math.min(1, dt * 7);
    } else d.y = 0;
    const p = nearestHero(d, l) || G.mid,
      e = dist(d, p),
      r = d.face ? d.face.rar : 0,
      c = d.embers ? '#ff9a40' : RARITY[r].c;
    if (d.t > 0.5 && l.length) {
      if (e < (d.embers ? 3.2 : 1.5)) {
        if (d.embers && e > 0.6) {
          d.x += ((p.x - d.x) / e) * dt * 14;
          d.z += ((p.z - d.z) / e) * dt * 14;
        } else as(p, () => G.game.grab(d));
      }
    }
    if (d.done) {
      unshow(d);
      G.drops.splice(i, 1);
      continue;
    }
    if (d.face) {
      if (!d.pic) show(d);
      d.pic.visible = e < 30;
      d.pic.position.set(d.x, (d.y || 0) + 0.12 + Math.sin(d.t * 2.4) * 0.05, d.z);
    }
    if (e > 30) continue;
    if (d.embers)
      G.rigs.add('loot', {
        x: d.x,
        y: (d.y || 0) + 0.15 + Math.sin(d.t * 3) * 0.06,
        z: d.z,
        rot: d.t * 1.5,
        clock: 0,
        seed: 0,
        scale: 0.6,
        tint: col(c, 1),
      });
    if (r >= 2) {
      G.gfx.light(d.x, 1, d.z, c, r === 3 ? 22 : 9, 5);
      G.fx.p.emit({
        p: [d.x + R.range(-0.05, 0.05), 0.2, d.z + R.range(-0.05, 0.05)],
        v: [0, 9, 0],
        life: 0.42,
        s0: 0.07 + r * 0.02,
        s1: 0.02,
        c0: col(c, 0.8),
        k: GLOW,
      });
      if (R() < dt * 3) G.fx.embers(d.x, 0.3, d.z, 0.3, 1, r === 3 ? 'fire' : 'holy', 2);
    }
  }
}

// Start ------------------------------------------------------------------------------
const KEYS = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' },
  SLOT = { KeyQ: 2, KeyE: 3, KeyR: 4, KeyF: 5 };
function listen() {
  const I = G.input,
    live = () => G.state === 'play' && !G.ui.panel;
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (
      ['F5', 'F7'].includes(e.key) ||
      (e.ctrlKey && !['c', 'v'].includes(e.key.toLowerCase())) ||
      e.key === 'Tab' ||
      e.key === ' ' ||
      e.key === 'Alt'
    )
      e.preventDefault();
    if (e.ctrlKey || e.repeat) return;
    if (e.key === 'F11') {
      e.preventDefault();
      fullscreen();
      return;
    }
    if (KEYS[e.code]) I.down[KEYS[e.code]] = true;
    G.pads.keys();
    if (e.code in SLOT && live()) I.held.add(SLOT[e.code]);
    if (G.state !== 'play') return;
    // Whoever plays with the keyboard. Windows can always be opened and closed with it.
    const p = G.players.find((q) => q.input === I),
      who = p || G.players[0];
    if (p && live()) {
      if (e.code === 'Space') p.roll();
      if (e.code === 'Digit1') p.flask(0);
      if (e.code === 'Digit2') p.flask(1);
      if (e.code === 'KeyG') G.game.use(p);
    }
    if (G.ui.lobby?.key(e.code)) return;
    if (e.code === 'KeyI' || e.code === 'Tab') G.ui.toggle('bag', who);
    if (e.code === 'KeyT') G.ui.toggle('tree', who);
    if (e.code === 'KeyM') G.ui.toggleMap();
    if (e.code === 'Escape') G.ui.panel ? G.ui.close() : G.ui.open('menu', who);
  });
  addEventListener('keyup', (e) => {
    if (KEYS[e.code]) I.down[KEYS[e.code]] = false;
    if (e.code in SLOT) I.held.delete(SLOT[e.code]);
  });
  addEventListener('pointermove', (e) => {
    G.pads.keys(Math.hypot(e.movementX, e.movementY));
    I.nx = (e.clientX / innerWidth) * 2 - 1;
    I.ny = 1 - (e.clientY / innerHeight) * 2;
  });
  const cv = document.getElementById('view');
  cv.addEventListener('pointerdown', (e) => {
    G.audio.start();
    if (!live()) return;
    G.pads.keys();
    const p = G.players.find((q) => q.input === I);
    if (G.world.type === 'camp' && p?.spot && e.button === 0) return G.game.use(p);
    if (e.button === 0) I.held.add(0);
    if (e.button === 2) I.held.add(1);
  });
  addEventListener('pointerup', (e) => {
    if (e.button === 0) I.held.delete(0);
    if (e.button === 2) I.held.delete(1);
  });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('wheel', (e) => e.ctrlKey && e.preventDefault(), { passive: false });
  addEventListener('blur', () => {
    I.down = {};
    I.held.clear();
    if (G.state === 'play' && !G.ui.panel && !G.player.dead && !G.test) G.ui.open('menu', G.players[0]);
  });
  addEventListener('pagehide', () => G.player && G.game.save());
  addEventListener('pointerdown', () => G.audio.start(), { once: true });
}
export function fullscreen() {
  if (window.gravelightFullscreen) window.gravelightFullscreen();
  else if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}

export async function boot() {
  const data = await Save.load(),
    q = new URLSearchParams(location.search);
  G.test = q.has('test');
  G.audio = new Audio();
  Object.assign(G.audio, { vol: data.set.vol, mus: data.set.mus });
  G.gfx = new Gfx(document.getElementById('view'), q.get('q') || 'high');
  G.gfx.glow = data.set.glow;
  G.gfx.shakeOn = data.set.shake;
  G.fx = new Fx(G.gfx.scene);
  G.rigs = new Rigs(G.gfx.scene);
  G.world = new World(G.gfx.scene);
  G.pads = new Pads();
  G.ui = new UI();
  G.game.backdrop();
  listen();
  let last = performance.now();
  const frame = (now) => {
    requestAnimationFrame(frame);
    const real = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (real <= 0) return;
    G.pads.update(real);
    step(real);
    G.gfx.render();
    G.ui.frame(real);
    G.fps = damp(G.fps || 60, 1 / real, 2, real);
  };
  G.step = step;
  G.gfx.renderer.compileAsync?.(G.gfx.scene, G.gfx.camera).catch(() => {});
  document.body.classList.add('ready');
  G.ui.title();
  if (!G.test || !q.has('still')) requestAnimationFrame(frame);
  // In a browser window, tell the program behind it that the game is still open.
  if (q.has('k')) setInterval(() => fetch('/alive').catch(() => {}), 20000);
  setTimeout(
    () => window.gravelightReady?.(`${G.gfx.renderer.getContext().getParameter(7937)}, ${G.gfx.renderer.info.render.triangles} triangles`),
    1500,
  );
}
function step(real) {
  const pause = G.state === 'play' && G.ui.panel;
  if (G.stop > 0) G.stop -= real;
  if (G.slowFor > 0) G.slowFor -= real;
  G.gfx.slow = G.slowFor > 0 ? 1 : 0;
  const dt = pause ? 0 : G.stop > 0 ? real * 0.04 : G.slowFor > 0 ? real * 0.3 : real;
  if (dt) tick(dt, real);
  G.gfx.update(dt, real);
}
export { SLOTS, U, foesIn };
