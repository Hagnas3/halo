import { R, clamp, weighted } from './util.js';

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
    ['gnawer', 4],
    ['archer', 2],
    ['bloater', 2],
    ['brute', 1],
  ],
  crypt: [
    ['husk', 2],
    ['archer', 4],
    ['shield', 3],
    ['acolyte', 2],
    ['wraith', 2],
  ],
  cinder: [
    ['imp', 4],
    ['gnawer', 3],
    ['brute', 3],
    ['worm', 2],
    ['bloater', 1],
  ],
  pale: [
    ['sentinel', 3],
    ['archer', 3],
    ['wraith', 2],
    ['gnawer', 3],
    ['shield', 2],
  ],
  void: [
    ['ooze', 4],
    ['wraith', 3],
    ['acolyte', 2],
    ['worm', 2],
    ['sentinel', 1],
    ['brute', 1],
  ],
};

export const xpFor = (l) => Math.round((11 + 6.5 * Math.pow(l, 1.08)) * (6 + 2.2 * l));
export const foeXp = (l) => 6 + 2.2 * l;
export const foeLife = (l) => 30 * (1 + 0.32 * (l - 1) + 0.055 * (l - 1) ** 2) * (l > 35 ? 1.06 ** (l - 35) : 1);
export const foeDmg = (l) => 6.5 * (1 + 0.2 * (l - 1) + 0.014 * (l - 1) ** 2) * (l > 35 ? 1.04 ** (l - 35) : 1);
export const weaponDmg = (l) => 7 * (1 + 0.2 * (l - 1) + 0.012 * (l - 1) ** 2);

// Items ----------------------------------------------------------------------
export const SLOTS = { weapon: 'Weapon', helm: 'Helm', chest: 'Chest', gloves: 'Gloves', boots: 'Boots', amulet: 'Amulet', ring: 'Ring' };
const WEAPON = {
  warden: ['Rusted Maul', 'Bell Hammer', 'Anvilhead', 'Gravebreaker', 'Sunfall Maul'],
  stalker: ['Bent Bow', 'Yew Longbow', 'Hornbow', 'Wraithstring', 'Eclipse Bow'],
  cinder: ['Charred Staff', 'Coalheart Staff', 'Ember Crook', 'Pyre Sceptre', 'Dawnless Staff'],
  grave: ['Worn Sickle', 'Bone Scythe', "Mourner's Hook", 'Tithe Scythe', 'Hollow Reaper'],
};
const BASES = {
  helm: [['Leather Hood', 'Iron Casque', 'Horned Helm', 'Frosted Visage', 'Crown of Ash'], 'armour', 4],
  chest: [['Patched Coat', 'Chain Hauberk', 'Lamellar Plate', 'Wardweave Robe', 'Eclipse Plate'], 'armour', 9],
  gloves: [['Rag Wraps', 'Studded Gloves', 'Plated Grips', 'Rimed Gauntlets', 'Voidhide Gloves'], 'armour', 3],
  boots: [['Worn Boots', 'Trail Boots', 'Iron Greaves', 'Frostwalkers', 'Umbral Treads'], 'move', 4],
  amulet: [['Tin Locket', 'Jade Eye', 'Amber Tear', 'Moonstone Pendant', 'Sunshard'], 'regen', 0.8],
  ring: [['Copper Band', 'Silver Loop', 'Garnet Ring', 'Opal Ring', 'Eventide Band'], 'dmg', 5],
};
/** [stat, slots, base, gain per level, prefix or suffix words, weight] */
const AFFIX = [
  ['wdmg', 'weapon', 1.4, 0.55, 'Jagged', 6],
  ['dmg', 'weapon,ring,amulet,gloves', 6, 0.9, 'Cruel', 6],
  ['phys', 'weapon,ring,gloves', 8, 1.2, 'Heavy', 3],
  ['fire', 'weapon,ring,amulet', 8, 1.2, 'Smouldering', 3],
  ['cold', 'weapon,ring,amulet', 8, 1.2, 'Rimed', 3],
  ['light', 'weapon,ring,amulet', 8, 1.2, 'Crackling', 3],
  ['shadow', 'weapon,ring,amulet', 8, 1.2, 'Umbral', 3],
  ['minion', 'weapon,helm,amulet', 8, 1.2, 'Commanding', 2],
  ['life', 'helm,chest,gloves,boots,ring,amulet', 7, 2.0, 'Hale', 8],
  ['lifeP', 'chest,amulet', 3, 0.16, 'Vital', 2],
  ['mana', 'helm,ring,amulet,weapon', 6, 1.0, 'Lucid', 4],
  ['ward', 'helm,chest,gloves,amulet', 6, 1.6, 'Warding', 4],
  ['armour', 'helm,chest,gloves,boots', 5, 1.7, 'Stout', 5],
  ['resAll', 'chest,ring,amulet', 3, 0.22, 'Prismatic', 2],
  ['fireR', 'helm,chest,gloves,boots,ring', 6, 0.55, 'of Embers', 3],
  ['coldR', 'helm,chest,gloves,boots,ring', 6, 0.55, 'of Thaw', 3],
  ['lightR', 'helm,chest,gloves,boots,ring', 6, 0.55, 'of Grounding', 3],
  ['shadowR', 'helm,chest,gloves,boots,ring', 6, 0.55, 'of Dawn', 3],
  ['crit', 'weapon,gloves,amulet,ring', 1.5, 0.1, 'of Precision', 4],
  ['critM', 'weapon,amulet,gloves', 9, 0.7, 'of Ruin', 4],
  ['speed', 'weapon,gloves,ring', 4, 0.22, 'of Haste', 4],
  ['move', 'boots', 4, 0.28, 'of the Hare', 8],
  ['area', 'weapon,helm,amulet', 5, 0.35, 'of Reach', 2],
  ['cdr', 'helm,amulet,boots', 4, 0.28, 'of Echoes', 3],
  ['leech', 'weapon,ring,gloves', 0.6, 0.025, 'of the Leech', 2],
  ['kill', 'weapon,ring', 2, 0.35, 'of Feasting', 3],
  ['regen', 'chest,ring,amulet,helm', 0.8, 0.22, 'of Mending', 4],
  ['manaR', 'ring,amulet,helm', 8, 0.7, 'of Focus', 3],
  ['stun', 'weapon,gloves', 10, 0.8, 'of Thunder', 2],
  ['ail', 'weapon,amulet', 8, 0.8, 'of Torment', 2],
  ['find', 'ring,boots,amulet', 5, 0.35, 'of Fortune', 2],
  ['flask', 'chest,boots', 8, 0.7, 'of the Vintner', 2],
];
export const RARITY = [
  { n: 'Common', c: '#c8c8c0' },
  { n: 'Magic', c: '#7a9cff' },
  { n: 'Rare', c: '#ffd75c' },
  { n: 'Unique', c: '#ff8a3c' },
];
/** Named items. `f` switches on a special rule. */
export const UNIQUES = [
  {
    id: 'antler',
    name: "Hollowhorn's Crown",
    slot: 'helm',
    boss: 'stag',
    mods: { life: 1.6, stun: 1.5, armour: 2 },
    f: 'roots',
    text: 'Your critical hits call roots from the ground',
  },
  {
    id: 'hoof',
    name: 'Stagstride',
    slot: 'boots',
    boss: 'stag',
    mods: { move: 1.7, life: 1.2 },
    f: 'longroll',
    text: 'Your dodge carries you much further and knocks enemies over',
  },
  {
    id: 'hymn',
    name: 'The Last Verse',
    slot: 'amulet',
    boss: 'choir',
    mods: { cdr: 1.6, mana: 1.8, shadow: 1.5 },
    f: 'echo',
    text: 'Every fourth skill you use is repeated for free',
  },
  {
    id: 'jaw',
    name: "Chorister's Jaw",
    slot: 'ring',
    boss: 'choir',
    mods: { crit: 1.5, minion: 1.8, kill: 2 },
    f: 'wisps',
    text: 'Kills release a wisp that hunts another enemy',
  },
  {
    id: 'core',
    name: 'Everburning Core',
    slot: 'chest',
    boss: 'forge',
    mods: { lifeP: 1.8, fire: 2, fireR: 2.2 },
    f: 'burnaura',
    text: 'You burn everything near you',
  },
  {
    id: 'grip',
    name: 'Tongs of the Forge',
    slot: 'gloves',
    boss: 'forge',
    mods: { speed: 1.6, critM: 1.8, dmg: 1.4 },
    f: 'exploders',
    text: 'Burning enemies explode when they die',
  },
  {
    id: 'veil',
    name: "The Widow's Veil",
    slot: 'helm',
    boss: 'widow',
    mods: { ward: 2.4, cold: 2, coldR: 2 },
    f: 'frostward',
    text: 'When your ward breaks, a frost nova freezes everything around you',
  },
  {
    id: 'vow',
    name: 'Broken Vow',
    slot: 'ring',
    boss: 'widow',
    mods: { critM: 2.2, cold: 1.8, leech: 1.3 },
    f: 'shatterer',
    text: 'You deal 60% more damage to chilled and frozen enemies',
  },
  {
    id: 'dawn',
    name: 'What Was the Sun',
    slot: 'amulet',
    boss: 'unlit',
    mods: { dmg: 2.4, area: 2, resAll: 2 },
    f: 'orbitals',
    text: 'Three small suns circle you and burn what they touch',
  },
  {
    id: 'dusk',
    name: 'Mantle of the Unlit',
    slot: 'chest',
    boss: 'unlit',
    mods: { life: 2.2, ward: 2.2, move: 1 },
    f: 'secondlife',
    text: 'Once every 60 seconds, a killing blow heals you instead',
  },
];
let uid = Date.now() % 1e9;
const roll = (a, il, k = 1) => {
  const v = (a[2] + a[3] * il) * R.range(0.72, 1.1) * k;
  return ['leech', 'regen', 'crit'].includes(a[0]) ? Math.max(0.1, Math.round(v * 10) / 10) : Math.max(1, Math.round(v));
};
export function makeItem(il, o = {}) {
  il = clamp(Math.round(il), 1, 80);
  const slot =
      o.slot ||
      weighted([
        ['weapon', 5],
        ['helm', 3],
        ['chest', 3],
        ['gloves', 3],
        ['boots', 3],
        ['amulet', 2],
        ['ring', 3],
      ]),
    tier = clamp(Math.floor((il - 1) / 7), 0, 4);
  const it = {
    id: (++uid).toString(36),
    slot,
    il,
    rar:
      o.rar ??
      weighted([
        [0, 50],
        [1, 36],
        [2, 12 + (o.luck || 0)],
      ]),
    mods: {},
  };
  if (o.unique) {
    const u = o.unique;
    it.slot = u.slot;
    it.rar = 3;
    it.name = u.name;
    it.u = u.id;
    it.f = u.f;
    for (const k in u.mods)
      it.mods[k] = roll(
        AFFIX.find((a) => a[0] === k),
        il,
        u.mods[k],
      );
  }
  if (it.slot === 'weapon') {
    it.cls = o.cls || R.pick(Object.keys(CLASSES));
    it.base = WEAPON[it.cls][tier];
    it.dmg = Math.round(weaponDmg(il) * R.range(0.92, 1.12) * [1, 1.05, 1.1, 1.2][it.rar]);
  } else {
    const [names, k, v] = BASES[it.slot];
    it.base = names[tier];
    it.imp = [
      k,
      k === 'regen'
        ? Math.round((v + il * 0.12) * 10) / 10
        : k === 'move'
          ? v + tier * 2
          : k === 'dmg'
            ? v + Math.round(il * 0.4)
            : Math.round(v * (1 + il * 0.32) * R.range(0.9, 1.1)),
    ];
  }
  if (it.rar < 3) {
    const n = [0, R.int(1, 2), R.int(3, 5), 0][it.rar],
      names = [];
    for (let i = 0; i < n; i++) addMod(it, names);
    it.name =
      it.rar === 2
        ? `${R.pick(['Grim', 'Hollow', 'Ashen', 'Raven', 'Doom', 'Widow', 'Storm', 'Bone', 'Ember', 'Night', 'Gale', 'Sorrow'])} ${R.pick({ weapon: ['Bane', 'Call', 'Song', 'Bite', 'Wrath'], helm: ['Gaze', 'Brow', 'Crest'], chest: ['Shell', 'Shroud', 'Hide'], gloves: ['Grasp', 'Touch', 'Fist'], boots: ['Step', 'March', 'Trail'], amulet: ['Heart', 'Charm', 'Oath'], ring: ['Loop', 'Whorl', 'Knot'] }[it.slot])}`
        : it.rar === 1
          ? `${names.find((x) => !x.startsWith('of')) || ''} ${it.base} ${names.find((x) => x.startsWith('of')) || ''}`.trim()
          : it.base;
  }
  return it;
}
function addMod(it, names = []) {
  const l = AFFIX.filter((a) => a[1].split(',').includes(it.slot) && !(a[0] in it.mods));
  if (!l.length) return;
  const a = weighted(l.map((x) => [x, x[5]]));
  it.mods[a[0]] = roll(a, it.il);
  names.push(a[4]);
}
/** The smith's work. Costs embers. */
export const CRAFT = {
  reforge: {
    name: 'Reforge',
    text: 'Rolls all its properties again',
    cost: (i) => 8 + i.il * 2,
    ok: (i) => i.rar > 0 && i.rar < 3,
    run: (i) => {
      const n = Object.keys(i.mods).length;
      i.mods = {};
      for (let k = 0; k < n; k++) addMod(i);
    },
  },
  temper: {
    name: 'Temper',
    text: 'Raises it one rarity and adds properties',
    cost: (i) => 20 + i.il * (i.rar ? 7 : 2),
    ok: (i) => i.rar < 2,
    run: (i) => {
      i.rar++;
      const n = i.rar === 1 ? 2 : 4;
      while (Object.keys(i.mods).length < n) addMod(i);
      if (i.rar === 2) i.name = `${R.pick(['Tempered', 'Oathbound', 'Kindled', 'Blackened'])} ${i.base}`;
    },
  },
  hone: {
    name: 'Hone',
    text: 'Raises its level by 2, up to your own level',
    cost: (i) => 14 + i.il * 5,
    ok: (i, l) => i.il < l,
    run: (i, l) => {
      const to = Math.min(l, i.il + 2),
        k = to / i.il;
      if (i.dmg) i.dmg = Math.max(i.dmg + 1, Math.round((i.dmg * weaponDmg(to)) / weaponDmg(i.il)));
      const g = 1 + (k - 1) * 0.6;
      for (const m in i.mods) {
        const v = i.mods[m] * g;
        i.mods[m] = i.mods[m] % 1 || v < 3 ? Math.round(v * 10) / 10 : Math.ceil(v);
      }
      if (i.imp && i.imp[0] === 'armour') i.imp[1] = Math.ceil(i.imp[1] * k);
      i.il = to;
    },
  },
};
export const salvage = (i) => Math.round([2, 6, 16, 60][i.rar] * (1 + i.il * 0.08));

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
  ['M2', 556, 6, 'mut', 'K2'],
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
    TREE[c + '.S'] = { id: c + '.S', kind: 'start', cls: c, x: Math.cos(ang(c)) * 82, y: -Math.sin(ang(c)) * 82, link: [], name: CLASSES[c].name };
    for (const [id, d, a, kind, links] of LAYOUT) {
      const th = ang(c) - (a * Math.PI) / 180,
        n = { id: `${c}.${id}`, cls: c, x: Math.cos(th) * d, y: -Math.sin(th) * d, link: links.split(',').map((l) => `${c}.${l}`), kind, mods: {} };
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
    add(i.mods);
    if (i.imp) s[i.imp[0]] += i.imp[1];
    if (i.dmg) w = i.dmg;
    if (i.f) f.add(i.f);
  }
  const l = ch.lvl - 1,
    o = { s, f };
  o.life = (c.base.life + c.grow.life * l + s.life) * (1 + s.lifeP / 100);
  o.mana = (c.base.mana + c.grow.mana * l + s.mana) * (1 + s.manaP / 100);
  o.ward = s.ward * (1 + s.wardP / 100);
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
/** Whether every taken node still connects to the start without `skip`. */
export function connected(ch, skip) {
  const has = new Set(ch.nodes.filter((n) => n !== skip)),
    s = ch.cls + '.S',
    seen = new Set([s]),
    q = [s];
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
  return !ch.nodes.includes(id) && n.kind !== 'start' && n.link.some((l) => ch.nodes.includes(l));
};
