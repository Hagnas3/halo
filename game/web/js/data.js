import { itemMods, makeItem, RUNE_TRAITS } from './gear.js';
import { PATHS, PATH_LAYOUT, SECRETS } from './paths.js';

export const VERSION = 1;
export const MAX_LEVEL = 60;

/** Every number a tree node or an item can raise. # is the amount. */
export const STAT = {
  life: '+# maximum life',
  lifeP: '#% increased maximum life',
  mana: '+# maximum mana',
  manaP: '#% increased maximum mana',
  regen: '# life regenerated every 2 seconds',
  manaR: '#% faster mana regeneration',
  ward: '+# maximum ward',
  wardP: '#% increased maximum ward',
  armour: '+# armour',
  armourP: '#% increased armour',
  resAll: '+#% to all resistances',
  fireR: '+#% fire resistance',
  coldR: '+#% cold resistance',
  lightR: '+#% lightning resistance',
  shadowR: '+#% shadow resistance',
  wdmg: '+# weapon damage',
  dmg: '#% increased damage',
  phys: '#% increased physical damage',
  fire: '#% increased fire damage',
  cold: '#% increased cold damage',
  light: '#% increased lightning damage',
  shadow: '#% increased shadow damage',
  minion: '#% increased minion damage',
  minLife: '#% increased minion life',
  crit: '+#% critical hit chance',
  critM: '+#% critical hit damage',
  speed: '#% increased attack and cast speed',
  move: '#% increased movement speed',
  area: '#% increased area of effect',
  cdr: '#% faster cooldowns',
  leech: '#% of damage leeched as life',
  stun: '#% increased stun',
  ail: '#% stronger burning, chill, shock and poison',
  kill: '+# life for each kill',
  flask: '#% stronger flasks',
  find: '#% more items found',
  xp: '#% more experience',
};
export const statLine = (k, v) => STAT[k].replace('#', Number.isInteger(v) ? v : v.toFixed(1));

export const CLASSES = {
  warden: {
    name: 'Ironbound',
    hue: '#ff9040',
    angle: Math.PI / 2,
    blurb: 'A living fortress. Splits the ground, breaks lines and turns the damage it takes into fire.',
    trait: 'Slow, heavy, very hard to kill',
    base: { life: 95, mana: 45, armour: 12, move: 6.0 },
    grow: { life: 15, mana: 3 },
    basic: 'cleave',
  },
  stalker: {
    name: 'Stalker',
    hue: '#70e890',
    angle: 0,
    blurb: 'Fast hunter with a bow. Sets traps and lightning pins, then lets the pack run into them.',
    trait: 'Quick, precise, fragile',
    base: { life: 75, mana: 50, armour: 5, move: 6.9 },
    grow: { life: 12, mana: 3.5 },
    basic: 'quickshot',
  },
  cinder: {
    name: 'Cindermage',
    hue: '#ff5838',
    angle: -Math.PI / 2,
    blurb: 'Fire, frost and storm in one pair of hands. Feeds small flames until the sky falls.',
    trait: 'Huge damage from far away',
    base: { life: 68, mana: 75, armour: 3, move: 6.3 },
    grow: { life: 11, mana: 6 },
    basic: 'emberbolt',
  },
  grave: {
    name: 'Gravecaller',
    hue: '#b070ff',
    angle: Math.PI,
    blurb: 'Every fallen enemy is a tool. Raises the dead, bursts corpses and opens a hole in the world.',
    trait: 'Fights with an army',
    base: { life: 72, mana: 70, armour: 4, move: 6.2 },
    grow: { life: 11.5, mana: 5.5 },
    basic: 'soulbolt',
  },
};

export const ZONES = [
  { id: 'wood', lvl: 1, top: 6, boss: 'stag', text: 'Fog took the forest the night the sun went out. Something with antlers wears its crown.' },
  { id: 'crypt', lvl: 7, top: 13, boss: 'choir', text: 'Beneath the drowned chapel the dead still sing. Their hymn keeps the light asleep.' },
  { id: 'cinder', lvl: 14, top: 20, boss: 'forge', text: 'A forge that was never told to stop. It walks now, and it is still making weapons.' },
  { id: 'pale', lvl: 21, top: 27, boss: 'widow', text: 'She froze the pass so that nobody could bring her the news a second time.' },
  {
    id: 'void',
    lvl: 28,
    top: 35,
    boss: 'unlit',
    text: 'Where the sun used to hang there is a throne. The one who sits there remembers being bright.',
  },
];
/** Enemies of each land, with how often they come. */
export const FAUNA = {
  wood: [
    ['husk', 5],
    ['gnawer', 3],
    ['raven', 3],
    ['archer', 2],
    ['tusker', 2],
    ['bloater', 1.5],
    ['seer', 1.5],
    ['brute', 1],
  ],
  crypt: [
    ['archer', 3],
    ['shield', 3],
    ['weaver', 3],
    ['husk', 2],
    ['acolyte', 2],
    ['wraith', 2],
    ['bellman', 1.5],
  ],
  cinder: [
    ['thrall', 4],
    ['imp', 3],
    ['salamander', 2.5],
    ['gnawer', 2],
    ['brute', 2],
    ['worm', 2],
    ['bloater', 1],
  ],
  pale: [
    ['howler', 3],
    ['berserk', 3],
    ['sentinel', 2.5],
    ['archer', 2.5],
    ['wraith', 1.5],
    ['shield', 1.5],
    ['raven', 1],
  ],
  void: [
    ['ooze', 3],
    ['vigil', 3],
    ['gazer', 2.5],
    ['wraith', 2],
    ['weaver', 1.5],
    ['acolyte', 1.5],
    ['worm', 1.5],
    ['sentinel', 1],
    ['brute', 1],
  ],
};

export const xpFor = (l) => Math.round((11 + 6.5 * Math.pow(l, 1.08)) * (6 + 2.2 * l));
export const foeXp = (l) => 6 + 2.2 * l;
export const foeLife = (l) => 30 * (1 + 0.28 * (l - 1) + 0.034 * (l - 1) ** 2) * (l > 35 ? 1.06 ** (l - 35) : 1);
export const foeDmg = (l) => 6.3 * (1 + 0.155 * (l - 1) + 0.0072 * (l - 1) ** 2) * (l > 35 ? 1.04 ** (l - 35) : 1);
const weaponDmg = (l) => 7 * (1 + 0.2 * (l - 1) + 0.012 * (l - 1) ** 2);

export * from './gear.js';
export { PATHS, SECRETS };
export { weaponDmg };

// The tree ---------------------------------------------------------------------
/** Four wings, one for each class, joined by bridges. Each small node gives a
 * little; skills, their changes and the big rules sit further and further out. */
const WING = {
  warden: {
    small: {
      t: { life: 10 },
      l: { armour: 9, lifeP: 2 },
      r: { phys: 9 },
      m: { stun: 10, phys: 6 },
      o: { fire: 9, area: 4 },
      p: { lifeP: 4, regen: 1 },
      u: { phys: 12, fire: 12 },
    },
    skills: ['faultline', 'bullrush', 'roar', 'magmaheart', 'titanfall'],
    big: [
      ['Blood of Ymir', { lifeP: 9, regen: 3 }, 'The mountain does not hurry.'],
      ["Jotunn's Stride", { area: 14, stun: 25 }, 'One stone, then all of them.'],
      ['Shieldwall', { armourP: 35, resAll: 8 }, 'Let it break on you.'],
      ["Brokkr's Forge", { fire: 28, phys: 28 }, 'Everything bends when it is hot enough.'],
    ],
    key: [
      ["Hrungnir's Weight", 'giant', 'Your hits deal 60% more damage and reach 30% further. You attack 25% slower.'],
      ['Blót', 'blood', 'Skills cost life instead of mana, and you leech 3% of all damage.'],
    ],
    mut: {
      faultline: ['Three Roots', 'The rift tears open in three directions'],
      bullrush: ['Gallop of Sleipnir', 'The rush can be used again at once if it kills'],
      roar: ['Howl of Fenrir', 'Your roar drags enemies to you and gives ward for each one'],
      magmaheart: ['Wrath of Surtr', 'The heart also hurls burning rock while it lasts'],
      titanfall: ['Ragnarök', 'The hammer leaves a lake of fire'],
    },
  },
  stalker: {
    small: {
      t: { speed: 3 },
      l: { move: 2, life: 7 },
      r: { crit: 1.2 },
      m: { cold: 9, ail: 6 },
      o: { light: 9, crit: 0.8 },
      p: { move: 2, life: 10 },
      u: { critM: 12, dmg: 6 },
    },
    skills: ['splitwind', 'rimesnare', 'stormpin', 'shadowstep', 'starfall'],
    big: [
      ["Ratatoskr's Haste", { move: 8, speed: 5 }, 'Be somewhere else.'],
      ["Skadi's Patience", { cdr: 14, ail: 20 }, 'Patience has teeth.'],
      ['Eye of Odin', { crit: 5, critM: 20 }, 'There is always a gap.'],
      ['The Wild Hunt', { dmg: 28, kill: 5 }, 'Nobody counts the arrows.'],
    ],
    key: [
      ['Mistletoe Arrow', 'glass', 'You deal 50% more damage. Your maximum life is 35% lower.'],
      ['Blink of the Norns', 'dodge', 'Dodging an attack at the last moment slows time, and your next hit is critical.'],
    ],
    mut: {
      splitwind: ['Draupnir', 'The ravens fly in every direction'],
      rimesnare: ['Heart of Frost', 'Enemies that die frozen shatter and hurt everything around them'],
      stormpin: ['Storm Herd', 'You can place three nails, and lightning runs between them'],
      shadowstep: ['Sons of Loki', 'Your double fights with its own bow for 5 seconds'],
      starfall: ['Sparks of Muspel', 'Comets fall among the arrows'],
    },
  },
  cinder: {
    small: {
      t: { mana: 8, manaR: 5 },
      l: { cold: 9, ward: 6 },
      r: { fire: 9 },
      m: { light: 9, cdr: 2 },
      o: { speed: 3, dmg: 4 },
      p: { ward: 12, mana: 8 },
      u: { fire: 12, cold: 12, light: 12 },
    },
    skills: ['emberorb', 'rimering', 'arcstorm', 'cinderstep', 'fallingsun'],
    big: [
      ["Mimir's Well", { manaP: 18, manaR: 25 }, 'It has no bottom.'],
      ["Logi's Hunger", { fire: 20, ail: 25 }, 'Start small.'],
      ['Vafrlogi', { wardP: 25, resAll: 8 }, 'Touch it and see.'],
      ['Three Norns', { fire: 20, cold: 20, light: 20 }, 'Three voices, one word.'],
    ],
    key: [
      ["Thor's Breath", 'storm', 'Every third skill costs nothing and deals 70% more damage.'],
      ["Odin's Offering", 'mind', '40% of the damage you take is taken from mana first.'],
    ],
    mut: {
      emberorb: ['Sol and Mani', 'The ember sends out two orbs that circle each other'],
      rimering: ['Fimbulwinter', 'The frost bursts again, wider'],
      arcstorm: ['Broken Bifrost', 'The chain jumps four more times, and shocked enemies burst when they die'],
      cinderstep: ['Wake of Logi', 'The step leaves a wall of fire along its path'],
      fallingsun: ['Bite of Skoll', 'The sun breaks into six more'],
    },
  },
  grave: {
    small: {
      t: { shadow: 6, mana: 5 },
      l: { minLife: 9, life: 6 },
      r: { shadow: 9 },
      m: { minion: 9 },
      o: { minion: 6, shadow: 6 },
      p: { regen: 1.2, life: 9 },
      u: { shadow: 14, minion: 12 },
    },
    skills: ['raise', 'corpsebloom', 'bonegarden', 'soulleash', 'hollowstar'],
    big: [
      ['Oath of the Fallen', { minLife: 30, minion: 15 }, 'They remember who called.'],
      ['Root of Nidhogg', { area: 14, ail: 25 }, 'The garden needs feeding.'],
      ["Draugr's Breath", { leech: 1.2, lifeP: 6 }, 'You will not be needing it.'],
      ["Naglfar's Crew", { minion: 28, shadow: 20 }, 'Behind you, always.'],
    ],
    key: [
      ['Shared Barrow', 'flesh', 'Your minions take 35% of the damage meant for you.'],
      ['Half of Hel', 'lich', 'Your maximum life is halved. Your ward is doubled and grows by 60.'],
    ],
    mut: {
      raise: ['Bows of Valhalla', 'You can hold two more of the dead, and half of them shoot'],
      corpsebloom: ['Endless Feast', 'Whatever the feast kills bursts as well'],
      bonegarden: ['Jaws of Garm', 'The ribs keep tearing and pull enemies in'],
      soulleash: ['Toll of the Valkyries', 'Bound enemies release hunting wisps as they suffer'],
      hollowstar: ['The Yawning Gap', 'The gap lasts longer and hits harder for each enemy it holds'],
    },
  },
};
/** Which runes are cut into the stones of each wing. */
const RUNE = {
  warden: { t: 'uruz', l: 'algiz', r: 'tiwaz', m: 'thurisaz', o: 'kenaz', p: 'berkano', u: 'sowilo' },
  stalker: { t: 'ehwaz', l: 'raido', r: 'nauthiz', m: 'isa', o: 'hagalaz', p: 'eihwaz', u: 'dagaz' },
  cinder: { t: 'laguz', l: 'isa', r: 'kenaz', m: 'hagalaz', o: 'ansuz', p: 'algiz', u: 'dagaz' },
  grave: { t: 'perthro', l: 'mannaz', r: 'eihwaz', m: 'othala', o: 'ingwaz', p: 'berkano', u: 'jera' },
};
const BIND = {
  warden: ['uruz+berkano', 'thurisaz+raido', 'algiz+algiz', 'kenaz+tiwaz'],
  stalker: ['ehwaz+raido', 'isa+nauthiz', 'ansuz+tiwaz', 'fehu+dagaz'],
  cinder: ['laguz+ansuz', 'kenaz+uruz', 'algiz+sowilo', 'kenaz+hagalaz'],
  grave: ['othala+mannaz', 'jera+ingwaz', 'perthro+laguz', 'mannaz+raido'],
};
const KEY = { warden: ['thurisaz', 'fehu'], stalker: ['tiwaz', 'perthro'], cinder: ['ansuz', 'mannaz'], grave: ['othala', 'hagalaz'] };
const TURN = ['gebo', 'wunjo', 'jera', 'fehu', 'dagaz'];
const LAYOUT = [
  // id, distance, angle, kind, links
  ['t1', 140, 0, 't', 'S'],
  ['K0', 200, 0, 'skill', 't1'],
  ['M0', 238, 19, 'mut', 'K0'],
  ['l1', 252, -15, 'l', 'K0'],
  ['l2', 300, -25, 'l', 'l1'],
  ['B0', 352, -31, 'big', 'l2'],
  ['r1', 262, 6, 'r', 'K0'],
  ['r2', 312, 14, 'r', 'r1'],
  ['r5', 352, 20, 'r', 'r2'],
  ['K1', 402, 25, 'skill', 'r5'],
  ['M1', 430, 34, 'mut', 'K1'],
  ['l3', 410, -24, 'l', 'B0'],
  ['l4', 455, -16, 'm', 'l3'],
  ['r3', 452, 17, 'm', 'K1'],
  ['r4', 482, 8, 'm', 'r3'],
  ['K2', 520, -2, 'skill', 'l4,r4'],
  ['M2', 582, 0, 'mut', 'K2'],
  ['o1', 566, -9, 'o', 'K2'],
  ['o2', 608, -16, 'o', 'o1'],
  ['B1', 655, -22, 'big', 'o2'],
  ['o3', 705, -17, 'o', 'B1'],
  ['o7', 742, -10, 'o', 'o3'],
  ['K3', 785, -4, 'skill', 'o7,p4'],
  ['M3', 822, -11, 'mut', 'K3'],
  ['p1', 592, 13, 'p', 'K2'],
  ['p2', 630, 20, 'p', 'p1'],
  ['B2', 678, 25, 'big', 'p2'],
  ['p3', 725, 19, 'p', 'B2'],
  ['p4', 760, 9, 'p', 'p3'],
  ['X0', 742, 30, 'key', 'B2'],
  ['u1', 840, 2, 'u', 'K3'],
  ['u2', 885, 7, 'u', 'u1'],
  ['B3', 935, 5, 'big', 'u2'],
  ['u3', 975, -2, 'u', 'B3'],
  ['u4', 1015, -7, 'u', 'u3'],
  ['K4', 1070, 0, 'skill', 'u4'],
  ['M4', 1125, 5, 'mut', 'K4'],
  ['X1', 935, -14, 'key', 'u1'],
  ['b1', 392, -39, 'l', 'B0'],
  ['b2', 402, -47, 'p', 'b1'],
  ['c1', 690, 34, 'p', 'B2'],
  ['c2', 700, 44, 'o', 'c1'],
];
export const TREE = {};
export const SKILL_HOME = {};
{
  const names = ['stalker', 'cinder', 'grave', 'warden'],
    ang = (c) => CLASSES[c].angle;
  for (const c in WING) {
    const w = WING[c];
    TREE[c + '.S'] = {
      id: c + '.S',
      kind: 'start',
      cls: c,
      x: Math.cos(ang(c)) * 82,
      y: -Math.sin(ang(c)) * 82,
      link: [],
      name: CLASSES[c].name,
      hue: CLASSES[c].hue,
    };
    for (const [id, d, a, kind, links] of LAYOUT) {
      const th = ang(c) - (a * Math.PI) / 180,
        n = {
          id: `${c}.${id}`,
          cls: c,
          hue: CLASSES[c].hue,
          x: Math.cos(th) * d,
          y: -Math.sin(th) * d,
          link: links.split(',').map((l) => `${c}.${l}`),
          kind,
          mods: {},
        };
      if (w.small[kind]) {
        n.mods = w.small[kind];
        n.rune = RUNE[c][kind];
        n.kind = 'small';
      } else if (kind === 'big') {
        const [nm, mods, text] = w.big[+id[1]];
        Object.assign(n, { name: nm, mods, text, rune: BIND[c][+id[1]] });
      } else if (kind === 'key') {
        const [nm, f, text] = w.key[+id[1]];
        Object.assign(n, { name: nm, f, rule: text, rune: KEY[c][+id[1]] });
      } else if (kind === 'skill') {
        n.skill = w.skills[+id[1]];
        SKILL_HOME[n.skill] = n.id;
      } else if (kind === 'mut') {
        const s = w.skills[+id[1]];
        Object.assign(n, { name: w.mut[s][0], rule: w.mut[s][1], f: 'm:' + s, of: s, rune: TURN[+id[1]] });
      }
      TREE[n.id] = n;
    }
  }
  // Bridges between neighbours: b2 meets the next wing's K1 side, c2 its B1 side.
  const order = names
    .map((n) => [n, ang(n)])
    .sort((a, b) => a[1] - b[1])
    .map((x) => x[0]);
  order.forEach((c, i) => {
    const next = order[(i + 1) % 4],
      prev = order[(i + 3) % 4];
    TREE[c + '.b2'].link.push(next + '.K1');
    TREE[c + '.c2'].link.push(prev + '.B1');
  });
  // The paths between the wings.
  for (const c in PATHS) {
    const w = PATHS[c],
      [first, other] = w.between;
    w.angle = ang(first) + Math.PI / 4;
    for (const [id, d, a, kind, links] of PATH_LAYOUT) {
      const th = w.angle - (a * Math.PI) / 180,
        n = { id: `${c}.${id}`, cls: c, hue: w.hue, x: Math.cos(th) * d, y: -Math.sin(th) * d, kind, mods: {} };
      n.link = links.split(',').map((l) => (l[0] === '<' ? `${first}.${l.slice(1)}` : l[0] === '>' ? `${other}.${l.slice(1)}` : `${c}.${l}`));
      if (w.small[kind]) Object.assign(n, { mods: w.small[kind], rune: w.runes[kind], kind: 'small' });
      else if (kind === 'big') Object.assign(n, { name: w.big[0], mods: w.big[1], text: w.big[2], rune: w.runes.big });
      else if (kind === 'key') Object.assign(n, { name: w.key[0], f: w.key[1], rule: w.key[2], rune: w.runes.key });
      else {
        const s = w.skills[+id[1]];
        if (kind === 'skill') {
          n.skill = s;
          SKILL_HOME[s] = n.id;
        } else Object.assign(n, { name: w.mut[s][0], rule: w.mut[s][1], f: 'm:' + s, of: s, rune: TURN[+id[1]] });
      }
      TREE[n.id] = n;
    }
  }
  // Hidden stones. Each knows what must be lit before it shows.
  for (const c in SECRETS) {
    const w = SECRETS[c],
      hue = TREE[`${c}.${w.from}`].hue,
      base = PATHS[c]?.angle ?? ang(c);
    w.need = w.need.map((n) => `${c}.${n}`);
    let last = `${c}.${w.from}`;
    w.at.forEach(([d, a], i) => {
      const th = base - (a * Math.PI) / 180,
        end = i === w.at.length - 1,
        n = { id: `${c}.z${i}`, cls: c, hue, secret: c, need: w.need, x: Math.cos(th) * d, y: -Math.sin(th) * d, link: [last], mods: {} };
      if (end) Object.assign(n, { kind: 'key', name: w.key[0], f: w.key[1], rule: w.key[2], rune: w.key[3] });
      else Object.assign(n, { kind: 'small', mods: w.small, rune: w.rune });
      TREE[n.id] = n;
      last = w.goal = n.id;
    });
  }
  for (const n of Object.values(TREE)) for (const l of n.link) if (!TREE[l].link.includes(n.id)) TREE[l].link.push(n.id);
}

/** Adds everything up for a character. */
export function sheet(ch) {
  const c = CLASSES[ch.cls],
    s = Object.fromEntries(Object.keys(STAT).map((k) => [k, 0])),
    f = new Set(),
    add = (m) => {
      for (const k in m) s[k] += m[k];
    };
  for (const id of ch.nodes) {
    const n = TREE[id];
    if (!n) continue;
    if (n.mods) add(n.mods);
    if (n.f) f.add(n.f);
  }
  let w = 0;
  for (const k in ch.eq) {
    const i = ch.eq[k];
    if (!i) continue;
    add(itemMods(i));
    if (i.dmg) w = i.dmg;
    if (RUNE_TRAITS[i.rune]) f.add('r:' + i.rune);
    if (i.f) f.add(i.f);
  }
  const l = ch.lvl - 1,
    o = { s, f };
  o.life = (c.base.life + c.grow.life * l + s.life) * (1 + s.lifeP / 100);
  o.mana = (c.base.mana + c.grow.mana * l + s.mana) * (1 + s.manaP / 100);
  o.ward = s.ward * (1 + s.wardP / 100);
  if (f.has('red')) o.ward = 0;
  if (f.has('glass')) o.life *= 0.65;
  if (f.has('lich')) {
    o.life *= 0.5;
    o.ward = (o.ward + 60) * 2;
  }
  o.life = Math.round(o.life);
  o.mana = Math.round(o.mana);
  o.ward = Math.round(o.ward);
  o.weapon = (w || weaponDmg(1) * 0.8) + s.wdmg;
  o.armour = (c.base.armour + l * 1.5 + s.armour) * (1 + s.armourP / 100);
  o.regen = o.life * 0.001 + s.regen * 0.5;
  o.manaR = (1.4 + o.mana * 0.012) * (1 + s.manaR / 100);
  o.res = Object.fromEntries(['fire', 'cold', 'light', 'shadow'].map((k) => [k, Math.min(75, s[k + 'R'] + s.resAll)]));
  o.move = c.base.move * (1 + Math.min(60, s.move) / 100);
  o.crit = Math.min(75, 5 + s.crit);
  o.critM = 1.5 + s.critM / 100;
  o.speed = (1 + s.speed / 100) * (f.has('giant') ? 0.75 : 1);
  o.area = (1 + s.area / 100) * (f.has('giant') ? 1.3 : 1);
  o.cdr = 1 / (1 + s.cdr / 100);
  o.leech = s.leech + (f.has('blood') ? 3 : 0);
  o.more = (f.has('giant') ? 1.6 : 1) * (f.has('glass') ? 1.5 : 1);
  return o;
}
export const pointsFor = (ch) => ch.lvl - 1 + ch.beacons.length;
export function newChar(cls, name) {
  const w = makeItem(1, { slot: 'weapon', cls, rar: 0 });
  return {
    id: Math.random().toString(36).slice(2, 10),
    name,
    cls,
    lvl: 1,
    xp: 0,
    nodes: [cls + '.S'],
    slots: ['basic', null, null, null, null, null],
    inv: [],
    eq: { weapon: w },
    embers: 0,
    beacons: [],
    best: 0,
    deep: 0,
    deaths: 0,
    kills: 0,
    time: 0,
    run: null,
    tips: {},
    made: Date.now(),
  };
}
/** Whether a hidden stone shows itself yet. Everything else always does. */
export const shown = (ch, id) => !TREE[id].need || TREE[id].need.every((n) => ch.nodes.includes(n));
/** Whether every taken node still connects to the start without `skip`. */
export function connected(ch, skip) {
  const has = new Set(ch.nodes.filter((n) => n !== skip)),
    s = ch.cls + '.S',
    seen = new Set([s]),
    q = [s];
  for (const id of has) if (TREE[id].need?.includes(skip)) return false;
  while (q.length)
    for (const l of TREE[q.pop()].link)
      if (has.has(l) && !seen.has(l)) {
        seen.add(l);
        q.push(l);
      }
  return seen.size === has.size;
}
export const canTake = (ch, id) => {
  const n = TREE[id];
  return !ch.nodes.includes(id) && n.kind !== 'start' && shown(ch, id) && n.link.some((l) => ch.nodes.includes(l));
};
