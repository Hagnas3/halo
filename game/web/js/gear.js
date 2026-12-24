import { R, clamp, weighted } from './util.js';
import { CLASSES, weaponDmg } from './data.js';

export const SLOTS = { weapon: 'Weapon', helm: 'Helm', chest: 'Chest', gloves: 'Gloves', boots: 'Boots', amulet: 'Amulet', ring: 'Ring' };
/** Three ways to make a thing. Each has its own names, its own look, and leans
 * towards its own properties: steel to strength, rune to magic, hide to speed. */
export const STYLE = {
  steel: { name: 'Steel', likes: 'phys,wdmg,armour,life,lifeP,stun,leech,armourP', c: '#c9ced4' },
  rune: { name: 'Rune-woven', likes: 'fire,cold,light,shadow,minion,mana,ward,area,cdr,manaR,ail,regen', c: '#b48cff' },
  hide: { name: 'Hide', likes: 'crit,critM,speed,move,kill,find,flask,leech', c: '#8fce7a' },
};
const WEAPON = {
  warden: {
    steel: ['Rusted Maul', 'Bell Hammer', 'Anvilhead', 'Gravebreaker', 'Sunfall Maul'],
    rune: ['Carved Maul', 'Runestone Maul', 'Ember Maul', 'Rimeheart Maul', "Surtr's Maul"],
    hide: ['Bone Club', 'Tusk Maul', 'Horn Mallet', 'Frostjaw Maul', 'Nightfang Maul'],
  },
  stalker: {
    steel: ['Bent Bow', 'Iron Bow', 'Siege Bow', 'Steelwing', 'Eclipse Bow'],
    rune: ['Carved Bow', 'Singing Bow', 'Stormstring', 'Wraithstring', 'Bifrost Bow'],
    hide: ['Hunting Bow', 'Yew Longbow', 'Hornbow', 'Antler Bow', 'Nightfang Bow'],
  },
  cinder: {
    steel: ['Iron Rod', 'Battle Staff', 'Brazier Staff', 'Pyre Sceptre', 'Dawnless Staff'],
    rune: ['Charred Staff', 'Coalheart Staff', 'Ember Crook', 'Rimeglass Staff', 'Sunless Crook'],
    hide: ['Gnarled Branch', 'Root Staff', 'Horned Staff', 'Icewood Staff', 'Worldroot Staff'],
  },
  grave: {
    steel: ['Worn Sickle', 'War Scythe', "Mourner's Hook", 'Tithe Scythe', 'Hollow Reaper'],
    rune: ['Marked Sickle', 'Whisper Scythe', 'Soul Hook', 'Pale Scythe', "Hel's Reaper"],
    hide: ['Jawbone', 'Bone Scythe', 'Spine Hook', 'Rimebone Scythe', "Nidhogg's Fang"],
  },
};
const BASES = {
  helm: {
    steel: ['Dented Cap', 'Iron Casque', 'Horned Helm', 'Frosted Visage', 'Crown of Ash'],
    rune: ['Linen Hood', "Seer's Hood", 'Ember Cowl', "Völva's Veil", 'Starless Cowl'],
    hide: ['Leather Hood', 'Wolf Hood', 'Boar Mask', 'Fur Hood', 'Nightfang Mask'],
  },
  chest: {
    steel: ['Rusty Mail', 'Chain Hauberk', 'Lamellar Plate', 'Rimed Plate', 'Eclipse Plate'],
    rune: ['Worn Robe', "Seer's Robe", 'Ember Robe', 'Wardweave Robe', 'Starless Robe'],
    hide: ['Patched Coat', 'Wolf Coat', 'Scaled Jerkin', 'Fur Mantle', 'Nightfang Coat'],
  },
  gloves: {
    steel: ['Iron Mitts', 'Riveted Gauntlets', 'Plated Grips', 'Rimed Gauntlets', 'Eclipse Fists'],
    rune: ['Rag Wraps', "Seer's Wraps", 'Ember Wraps', 'Frostweave Gloves', 'Starless Gloves'],
    hide: ['Hide Mitts', 'Studded Gloves', 'Clawed Gloves', 'Fur Gloves', 'Voidhide Gloves'],
  },
  boots: {
    steel: ['Iron Shoes', 'Mail Boots', 'Iron Greaves', 'Rimed Sabatons', 'Eclipse Treads'],
    rune: ['Cloth Shoes', "Seer's Slippers", 'Ember Walkers', 'Frostwalkers', 'Starless Steps'],
    hide: ['Worn Boots', 'Trail Boots', 'Wolfskin Boots', 'Fur Boots', 'Umbral Treads'],
  },
  amulet: {
    steel: ['Iron Torc', "Thor's Hammer", 'Bronze Torc', 'Silver Torc', 'Eclipse Torc'],
    rune: ['Tin Locket', 'Jade Eye', 'Amber Tear', 'Moonstone Pendant', 'Sunshard'],
    hide: ['Tooth Cord', 'Wolf Fang', 'Claw Necklace', 'Ice Bear Claw', "Nidhogg's Tooth"],
  },
  ring: {
    steel: ['Iron Band', 'Plain Signet', 'Bronze Signet', 'Silver Signet', 'Eclipse Signet'],
    rune: ['Copper Band', 'Silver Loop', 'Garnet Ring', 'Opal Ring', 'Eventide Band'],
    hide: ['Bone Ring', 'Antler Ring', 'Snake Ring', 'Icebone Ring', 'Nightfang Ring'],
  },
};
/** What the thing itself gives: [stat, base, how it grows with the level]. */
const GIVES = (slot, sty, il, tier) => {
  const flat = (v, k) => Math.round(v * (1 + il * 0.32) * R.range(0.9, 1.1) * k),
    v = { helm: 4, chest: 9, gloves: 3 }[slot];
  if (v) return sty === 'steel' ? ['armour', flat(v, 1.15)] : sty === 'rune' ? ['ward', flat(v, 0.8)] : ['life', flat(v, 0.75)];
  if (slot === 'boots') return ['move', 4 + tier * 2 + (sty === 'hide' ? 1 : 0)];
  if (slot === 'ring') return ['dmg', 5 + Math.round(il * 0.4)];
  return sty === 'steel'
    ? ['life', Math.round(6 + il * 1.4)]
    : sty === 'rune'
      ? ['manaR', Math.round(8 + il * 0.7)]
      : ['regen', Math.round((0.8 + il * 0.12) * 10) / 10];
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
const UNIQUE_STYLE = {
  antler: 'steel',
  hoof: 'hide',
  hymn: 'rune',
  jaw: 'hide',
  core: 'steel',
  grip: 'steel',
  veil: 'rune',
  vow: 'rune',
  dawn: 'rune',
  dusk: 'rune',
};
export const tierOf = (it) => clamp(Math.floor((it.il - 1) / 7), 0, 4);
/** Things made before styles existed get the one that fits what they do. */
export const styleOf = (it) => {
  if (it.sty) return it.sty;
  if (it.u) return (it.sty = UNIQUE_STYLE[it.u]);
  const n = { steel: it.imp?.[0] === 'armour' ? 0.5 : 0, rune: it.slot === 'amulet' ? 0.4 : 0.1, hide: it.slot === 'boots' ? 0.4 : 0 };
  for (const m in it.mods) for (const s in n) if (STYLE[s].likes.split(',').includes(m)) n[s]++;
  return (it.sty = Object.keys(n).sort((a, b) => n[b] - n[a])[0]);
};
/** Holes for gems: how many a thing can have at most. */
export const maxSockets = (it) => (it.slot === 'weapon' || it.slot === 'chest' ? 2 : 1);

let uid = Date.now() % 1e9;
const roll = (a, il, k = 1) => {
  const v = (a[2] + a[3] * il) * R.range(0.72, 1.1) * k;
  return ['leech', 'regen', 'crit'].includes(a[0]) ? Math.max(0.1, Math.round(v * 10) / 10) : Math.max(1, Math.round(v));
};
/** Rare and unique things only come from the great ones; everything else finds common and magic ones. */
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
    ]);
  const it = {
    id: (++uid).toString(36),
    slot,
    il,
    rar:
      o.rar ??
      weighted([
        [0, 74],
        [1, 26 + (o.luck || 0)],
      ]),
    sty: o.sty || R.pick(['steel', 'rune', 'hide']),
    mods: {},
  };
  const tier = tierOf(it);
  if (o.unique) {
    const u = o.unique;
    it.slot = u.slot;
    it.rar = 3;
    it.name = u.name;
    it.u = u.id;
    it.f = u.f;
    it.sty = UNIQUE_STYLE[u.id];
    for (const k in u.mods)
      it.mods[k] = roll(
        AFFIX.find((a) => a[0] === k),
        il,
        u.mods[k],
      );
  }
  if (it.slot === 'weapon') {
    it.cls = o.cls || R.pick(Object.keys(CLASSES));
    it.base = WEAPON[it.cls][it.sty][tier];
    it.dmg = Math.round(weaponDmg(il) * R.range(0.92, 1.12) * [1, 1.05, 1.1, 1.2][it.rar]);
  } else {
    it.base = BASES[it.slot][it.sty][tier];
    it.imp = GIVES(it.slot, it.sty, il, tier);
  }
  const holes = [0, R() < 0.25 ? 1 : 0, R() < 0.2 ? 2 : R() < 0.55 ? 1 : 0, 1][it.rar];
  it.sok = Array(Math.min(holes, maxSockets(it))).fill(null);
  if (it.rar < 3) {
    const n = [0, R.int(1, 2), R.int(3, 5), 0][it.rar],
      names = [];
    for (let i = 0; i < n; i++) addMod(it, names);
    it.name =
      it.rar === 2
        ? rareName(it)
        : it.rar === 1
          ? `${names.find((x) => !x.startsWith('of')) || ''} ${it.base} ${names.find((x) => x.startsWith('of')) || ''}`.trim()
          : it.base;
  }
  return it;
}
const rareName = (it) =>
  `${R.pick(['Grim', 'Hollow', 'Ashen', 'Raven', 'Doom', 'Widow', 'Storm', 'Bone', 'Ember', 'Night', 'Gale', 'Sorrow'])} ${R.pick({ weapon: ['Bane', 'Call', 'Song', 'Bite', 'Wrath'], helm: ['Gaze', 'Brow', 'Crest'], chest: ['Shell', 'Shroud', 'Hide'], gloves: ['Grasp', 'Touch', 'Fist'], boots: ['Step', 'March', 'Trail'], amulet: ['Heart', 'Charm', 'Oath'], ring: ['Loop', 'Whorl', 'Knot'] }[it.slot])}`;
function addMod(it, names = []) {
  const l = AFFIX.filter((a) => a[1].split(',').includes(it.slot) && !(a[0] in it.mods));
  if (!l.length) return;
  const own = styleOf(it),
    lean = (k) => (STYLE[own].likes.split(',').includes(k) ? 4 : Object.values(STYLE).some((s) => s.likes.split(',').includes(k)) ? 0.4 : 1);
  const a = weighted(l.map((x) => [x, x[5] * lean(x[0])]));
  it.mods[a[0]] = roll(a, it.il);
  names.push(a[4]);
}

// Runes ------------------------------------------------------------------------
/** Runes to engrave: [stat, base, gain per level of the item]. */
const COMMON = {
  fehu: ['find', 6, 0.3],
  uruz: ['life', 10, 2],
  thurisaz: ['stun', 12, 0.8],
  ansuz: ['mana', 8, 1.2],
  raido: ['move', 3, 0.08],
  kenaz: ['fire', 9, 1.1],
  hagalaz: ['cold', 9, 1.1],
  jera: ['regen', 0.8, 0.2],
  eihwaz: ['armour', 7, 1.7],
  perthro: ['crit', 1.5, 0.08],
  algiz: ['ward', 7, 1.6],
  sowilo: ['light', 9, 1.1],
  berkano: ['minion', 9, 1.1],
  ehwaz: ['speed', 3, 0.15],
  mannaz: ['cdr', 3, 0.16],
  laguz: ['shadow', 9, 1.1],
};
/** Great runes change how you fight. Only the great ones carry them. */
export const RUNE_TRAITS = {
  tiwaz: 'Enemies below 12% life die at once when you hit them. Great ones below 4%',
  othala: 'One kill in five wakes a spirit that hunts your enemies',
  ingwaz: 'Every fifth basic attack that hits bursts and strikes all around',
  dagaz: 'Your first hit after a dodge deals 80% more damage',
  wunjo: 'You deal 25% more damage while your life is above 90%',
  isa: 'You take 25% less damage while you stand still',
  nauthiz: 'You deal up to 50% more damage the less life you have',
  gebo: 'Half of all life you would heal beyond full becomes ward',
};
export const RUNE_LIST = [...Object.keys(COMMON), ...Object.keys(RUNE_TRAITS)];
export const commonRunes = Object.keys(COMMON),
  greatRunes = Object.keys(RUNE_TRAITS);
export const runeName = (r) => r[0].toUpperCase() + r.slice(1);
const near = (k, v) => (['regen', 'crit', 'leech', 'lifeP', 'cdr', 'speed', 'move', 'resAll'].includes(k) ? Math.round(v * 10) / 10 : Math.round(v));
export const runeMod = (r, il) => {
  const c = COMMON[r];
  return c ? [c[0], near(c[0], c[1] + c[2] * il)] : null;
};

// Gems -------------------------------------------------------------------------
/** What a gem does in a weapon, in armour, and in a ring or amulet. */
export const GEMS = {
  ruby: {
    name: 'Ruby',
    c: '#e8384a',
    give: [
      ['fire', 8],
      ['life', 11],
      ['lifeP', 1.6],
    ],
  },
  sapphire: {
    name: 'Sapphire',
    c: '#4a80ff',
    give: [
      ['cold', 8],
      ['mana', 10],
      ['manaR', 8],
    ],
  },
  topaz: {
    name: 'Topaz',
    c: '#ffc83c',
    give: [
      ['light', 8],
      ['armour', 11],
      ['speed', 1.8],
    ],
  },
  amethyst: {
    name: 'Amethyst',
    c: '#b060ff',
    give: [
      ['shadow', 8],
      ['ward', 10],
      ['minion', 9],
    ],
  },
  emerald: {
    name: 'Emerald',
    c: '#40c868',
    give: [
      ['crit', 1.1],
      ['regen', 0.7],
      ['cdr', 2.4],
    ],
  },
  moonstone: {
    name: 'Moonstone',
    c: '#dfe8ff',
    give: [
      ['critM', 7],
      ['resAll', 2],
      ['area', 3],
    ],
  },
};
export const GRADE = ['', 'Chipped', 'Rough', 'Clear', 'Bright', 'Flawless'];
const GROW = [0, 1, 1.7, 2.6, 3.8, 5.5];
export const gemKey = (k, g) => `${k}${g}`,
  gemOf = (key) => [key.slice(0, -1), +key.slice(-1)],
  gemName = (key) => `${GRADE[gemOf(key)[1]]} ${GEMS[gemOf(key)[0]].name.toLowerCase()}`;
export const gemMod = (key, slot) => {
  const [k, g] = gemOf(key),
    [s, v] = GEMS[k].give[slot === 'weapon' ? 0 : slot === 'ring' || slot === 'amulet' ? 2 : 1];
  return [s, near(s, v * GROW[g])];
};
/** Everything a thing gives, with its rune and gems. */
export const itemMods = (it) => {
  const o = { ...it.mods },
    add = (m) => m && (o[m[0]] = Math.round(((o[m[0]] || 0) + m[1]) * 10) / 10);
  add(it.imp);
  if (it.rune) add(runeMod(it.rune, it.il));
  for (const g of it.sok || []) if (g) add(gemMod(g, it.slot));
  return o;
};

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
    text: 'Raises it one rarity and adds properties. A magic item also needs a boss heart',
    cost: (i) => 20 + i.il * (i.rar ? 7 : 2),
    hearts: (i) => (i.rar === 1 ? 1 : 0),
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
      if (i.imp && ['armour', 'ward', 'life'].includes(i.imp[0])) i.imp[1] = Math.ceil(i.imp[1] * g);
      i.il = to;
    },
  },
};
export const engraveCost = (i) => 12 + i.il * 3,
  drillCost = (i) => 30 + i.il * 7,
  cutCost = (g) => 10 * g * g;
export const salvage = (i) => (i.st ? worth(i) * i.n : Math.round([2, 6, 16, 60][i.rar] * (1 + i.il * 0.08)));
const worth = (s) => (s.st === 'heart' ? 40 : s.st === 'rune' ? (RUNE_TRAITS[s.k] ? 40 : 6) : 3 * gemOf(s.k)[1] ** 2);

// The bag ----------------------------------------------------------------------
/** Everything lies in one bag. Runes, gems and boss hearts of a kind share a cell:
 * { st: 'rune' | 'gem' | 'heart', k: which, n: how many }. */
export const BAG = 56;
const pile = (c, st, k) => c.inv.find((i) => i.st === st && i.k === k);
export const count = (c, st, k) => pile(c, st, k)?.n || 0;
/** False when there is no room. Pass `force` where something would be lost otherwise. */
export function give(c, st, k, n = 1, force) {
  const p = pile(c, st, k);
  if (p) p.n += n;
  else if (c.inv.length < BAG || force) c.inv.push({ st, k, n });
  else return false;
  return true;
}
export function spend(c, st, k, n = 1) {
  const p = pile(c, st, k);
  if (p && (p.n -= n) <= 0) c.inv.splice(c.inv.indexOf(p), 1);
}
const ORDER = ['heart', 'rune', 'gem'];
/** Gear by rarity and place, then hearts, runes and gems. */
export const sortBag = (c) =>
  c.inv.sort((a, b) => {
    if (!a.st !== !b.st) return a.st ? 1 : -1;
    if (!a.st) return b.rar - a.rar || a.slot.localeCompare(b.slot) || b.il - a.il;
    if (a.st !== b.st) return ORDER.indexOf(a.st) - ORDER.indexOf(b.st);
    if (a.st === 'rune') return RUNE_LIST.indexOf(b.k) - RUNE_LIST.indexOf(a.k);
    return a.k.slice(0, -1).localeCompare(b.k.slice(0, -1)) || (a.k < b.k ? 1 : -1);
  });
/** Characters from older versions: styles and sockets, and runes that were kept apart. */
export const fitOut = (c) => {
  if (c.hearts) give(c, 'heart', 'heart', c.hearts, true);
  for (const k in c.runes) if (c.runes[k] > 0) give(c, 'rune', k, c.runes[k], true);
  for (const k in c.gems) if (c.gems[k] > 0) give(c, 'gem', k, c.gems[k], true);
  delete c.runes;
  delete c.gems;
  delete c.hearts;
  for (const i of [...c.inv, ...Object.values(c.eq)])
    if (i && !i.st) {
      styleOf(i);
      i.sok ||= [];
    }
};
