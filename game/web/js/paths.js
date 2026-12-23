/** What stands between the four wings of the tree, open to every class, and the
 * hidden stones that only show once the right runes are lit. data.js plants both. */
export const PATHS = {
  blot: {
    name: 'The Red Offering',
    hue: '#f0384c',
    between: ['warden', 'grave'],
    small: {
      a: { life: 12, leech: 0.2 },
      b: { dmg: 8 },
      c: { lifeP: 4, kill: 2 },
    },
    skills: ['redrite', 'gungnir'],
    big: ["Kvasir's Mead", { dmg: 18, leech: 1.2 }, 'Brewed from the wisest blood there was.'],
    key: ['The Hanged God', 'red', 'The less life you have left, the more damage you deal, up to 80% more. You cannot have ward.'],
    mut: {
      redrite: ['Nine Nights', 'The longer the rite burns, the harder you hit, up to 35% more. Each kill gives back 4% of your life'],
      gungnir: ['It Never Misses', 'The spear flies back to you and heals you for every enemy it passes through'],
    },
    runes: { a: 'uruz', b: 'tiwaz', c: 'berkano', big: 'gebo+laguz', key: 'nauthiz' },
  },
  wolf: {
    name: 'Wolfskins',
    hue: '#f0c040',
    between: ['stalker', 'warden'],
    small: {
      a: { speed: 3 },
      b: { phys: 9, crit: 0.8 },
      c: { minion: 8, move: 2 },
    },
    skills: ['axedance', 'wolves'],
    big: ['Ulfhednar', { speed: 8, dmg: 14, move: 4 }, 'They bit their shields and felt no iron.'],
    key: ['Bitten Shield', 'frenzy', 'Every kill makes you attack and cast 4% faster and deal 4% more damage for 6 seconds. This stacks 10 times.'],
    mut: {
      axedance: ['Skeggold', 'Two more axes join in, and all of them fly outwards at the end'],
      wolves: ['Brood of Fenrir', 'A third and greater wolf comes along, and their bites heal you'],
    },
    runes: { a: 'ehwaz', b: 'tiwaz', c: 'mannaz', big: 'fehu+ehwaz', key: 'uruz' },
  },
  rime: {
    name: 'The Long Winter',
    hue: '#58b4ff',
    between: ['cinder', 'stalker'],
    small: {
      a: { cold: 9 },
      b: { ail: 8, cold: 5 },
      c: { area: 4, cdr: 3 },
    },
    skills: ['lances', 'blizzard'],
    big: ['Hrimthurs', { cold: 24, ail: 22 }, 'The first of them grew out of the frost itself.'],
    key: ['Heart of Rime', 'rime', 'All your hits chill. You deal 30% more damage to chilled and frozen enemies.'],
    mut: {
      lances: ['Splinters', 'Each spear breaks into three when it hits'],
      blizzard: ['Three Winters', 'The storm follows your cursor, grows, and ends in a blast'],
    },
    runes: { a: 'isa', b: 'hagalaz', c: 'ansuz', big: 'isa+hagalaz', key: 'isa' },
  },
  seidr: {
    name: 'Seidr',
    hue: '#38d8b8',
    between: ['grave', 'cinder'],
    small: {
      a: { shadow: 8, manaR: 5 },
      b: { ail: 10 },
      c: { ward: 10, dmg: 4 },
    },
    skills: ['hex', 'serpent'],
    big: ["Gullveig's Craft", { ail: 30, dmg: 14 }, 'Three times burned, three times born.'],
    key: ["Volva's Staff", 'volva', 'Burning, chill, shock and rot are 60% stronger. You deal 10% more damage for each of them on an enemy.'],
    mut: {
      hex: ['Evil Eye', 'Cursed enemies burst when they die and pass the curse on'],
      serpent: ['Midgard Shakes', 'Two serpents come instead of one'],
    },
    runes: { a: 'laguz', b: 'perthro', c: 'algiz', big: 'perthro+ansuz', key: 'othala' },
  },
};
/** id, distance, degrees from the middle, kind, links. "<" and ">" are the wings on either side. */
export const PATH_LAYOUT = [
  ['a0', 175, 0, 'a', '<t1,>t1'],
  ['a1', 232, 0, 'a', 'a0'],
  ['K0', 300, 0, 'skill', 'a1'],
  ['M0', 352, -9, 'mut', 'K0'],
  ['a2', 462, 0, 'b', '<b2'],
  ['a3', 505, 6, 'b', 'a2'],
  ['B', 560, 8, 'big', 'a3'],
  ['a4', 500, -8, 'c', 'a2'],
  ['K1', 558, -9, 'skill', 'a4'],
  ['M1', 618, -13, 'mut', 'K1'],
  ['X', 625, 3, 'key', 'B'],
  ['b0', 359, 1, 'c', 'K0,<b2'],
];
/** need: the stones whose runes must be lit. at: where the hidden stones stand. */
export const SECRETS = {
  warden: {
    home: 'warden',
    need: ['B0', 'B1', 'B2'],
    from: 'B1',
    at: [
      [760, -27],
      [820, -31],
      [890, -27],
    ],
    small: { phys: 14, area: 5 },
    rune: 'thurisaz',
    key: ['Echo in the Rock', 'z:warden', 'Every slam is followed by a second, wider shockwave.', 'uruz'],
  },
  stalker: {
    home: 'stalker',
    need: ['B0', 'B1', 'B2'],
    from: 'B1',
    at: [
      [760, -27],
      [820, -31],
      [890, -27],
    ],
    small: { crit: 2, speed: 4 },
    rune: 'ehwaz',
    key: ['Second String', 'z:stalker', 'Half of your basic attacks strike a second time.', 'ansuz'],
  },
  cinder: {
    home: 'cinder',
    need: ['B0', 'B1', 'B2'],
    from: 'B1',
    at: [
      [760, -27],
      [820, -31],
      [890, -27],
    ],
    small: { dmg: 10, manaR: 8 },
    rune: 'sowilo',
    key: ['Tears of Sol', 'z:cinder', 'One in eight enemies you kill calls down a burning star.', 'sowilo'],
  },
  grave: {
    home: 'grave',
    need: ['B0', 'B1', 'B2'],
    from: 'B1',
    at: [
      [760, -27],
      [820, -31],
      [890, -27],
    ],
    small: { minion: 12, shadow: 8 },
    rune: 'jera',
    key: ['They Die Twice', 'z:grave', 'Your dead burst when they fall, and take what stands around them along.', 'eihwaz'],
  },
  blot: {
    home: 'blot',
    need: ['B', 'X', 'M1'],
    from: 'B',
    at: [
      [562, 19],
      [497, 18],
    ],
    small: { leech: 1, dmg: 10 },
    rune: 'dagaz',
    key: ['The Last Drop', 'z:blot', 'Below a quarter of your life you deal 60% more damage and take 25% less.', 'jera'],
  },
};
