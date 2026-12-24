/** A small picture for every stat, so that lists can be read at a glance. */
import { STAT, statLine } from './data.js';

/** Eleven rows each. a: main colour, b: its shade, c: its light, w white, r red, y gold, k dark. */
const SHAPES = {
  heart: '..aa...aa..|.acca.aaaa.|accaaaaaaaa|acaaaaaaaab|aaaaaaaaaab|.aaaaaaaab.|..aaaaaab..|...aaaab...|....aab....|.....b.....|...........',
  heartUp: '..aa...aa..|.acca.aaaa.|accaaaaaaab|acaaaaaaaab|aaaaaaa.w..|.aaaaaa.w..|..aaaa.www.|...aaaa.w..|....ab..w..|.....b.....|...........',
  drop: '.....a.....|.....a.....|....aaa....|....aaa....|...acaaa...|..acaaaab..|..acaaaab..|..aaaaaab..|...aaaab...|....bbb....|...........',
  dropUp: '....a......|....a......|...aaa.....|...aaa.....|..acaaa....|.acaaaab.w.|.acaaaab.w.|.aaaaab.www|..aaaab..w.|...bbb...w.|...........',
  shield: 'aa...a...aa|acaaaaaaaab|acaaaaaaaab|acaaaaaaaab|aaaaaaaaaab|.aaaaaaaab.|.aaaaaaaab.|..aaaaaab..|...aaaab...|.....b.....|...........',
  ward: '.....a.....|...aa.aa...|.aa..c..aa.|a...ccc...b|a..cc.cc..b|a.cc...cc.b|a..cc.cc..b|a...ccc...b|.aa..c..bb.|...aa.bb...|.....b.....',
  resist: 'kk...k...kk|kkkkkkkkkkk|kkkkkakkkkk|kkkkaaakkkk|kkkaacaakkk|.kkaccaakk.|.kkaaaaakk.|..kkaaakk..|...kkkkk...|.....k.....|...........',
  resistAll: 'kk...k...kk|krrrrkbbbbk|krrrrkbbbbk|krrrrkbbbbk|kkkkkkkkkkk|.kyyykppkk.|.kyyykpppk.|..kyykppk..|...kykpk...|.....k.....|...........',
  sword: '.........cc|........cca|.......cca.|......cca..|.....cca...|.y..cca....|.yycca.....|..yya......|..byyy.....|.bb..y.....|bb.........',
  hammer: '...bbbbb...|..aaaaaaa..|.accaaaaab.|.accaaaaab.|..aaaaaab..|....yk.....|....yk.....|....yk.....|....yk.....|....yk.....|....yk.....',
  flame: '.....a.....|....aa.....|....aaa..a.|..a.aaa.aa.|.aa.aacaaa.|.aaaaccaaa.|aaaaccccaab|aaaccwccaab|.aaccwwcab.|..aacwcab..|...bbbbb...',
  flake: '.....a.....|.a...a...a.|..a.aaa.a..|...a.a.a...|.a..aca..a.|aaaaccccaaa|.a..aca..a.|...a.a.a...|..a.aaa.a..|.a...a...a.|.....a.....',
  bolt: '......aaa..|.....aaa...|....aaa....|...aac.....|..aacccc...|.aaacccaa..|....acaa...|....aaa....|...aaa.....|...aa......|...a.......',
  void_: '...........|...aaaaa...|..abbbbba..|.abbcccbba.|abbcwkwcbba|abbckkkcbba|abbcwkwcbba|.abbcccbba.|..abbbbba..|...aaaaa...|...........',
  skull: '..aaaaaaa..|.aaaaaaaab.|.aaaaaaaab.|.akkaaakkb.|.akkaaakkb.|.aaaakaaab.|..aaakaab..|...aaaab...|...akakb...|...akakb...|...........',
  skullUp: '..aaaaaaa..|.aaaaaaaab.|.akkaaakkb.|.akkaaakkb.|.aaaakaaab.|..aaaaab.r.|...akab..r.|...akab.rrr|.........r.|.........r.|...........',
  cross: '.....a.....|.....a.....|...aa.aa...|..a..a..a..|..a.....a..|aa.a.c.a.aa|..a.....a..|..a..a..a..|...aa.aa...|.....a.....|.....a.....',
  crossBig: '....a.a....|.a..a.a..a.|..a.ccc.a..|...ccwcc...|aaccwwwccaa|...cwwwc...|aaccwwwccaa|...ccwcc...|..a.ccc.a..|.a..a.a..a.|....a.a....',
  swift: 'a....a.....|aa...aa....|.aa...aa...|..aac..aac.|...aac..aac|....aac..aa|...aab..aab|..aab..aab.|.aa...aa...|aa...aa....|a....a.....',
  boot: '..aaaaa....|..acaab....|..acaab....|..acaab....|..acaab....|..acaabb...|..aaaaaab..|w.aaaaaaab.|.waaaaaaaab|w.kkkkkkkkk|...........',
  area: '...aaaaa...|..a.....a..|.a..ccc..a.|a..c...c..a|a.c..w..c.a|a.c.www.c.a|a.c..w..c.a|a..c...c..a|.a..ccc..a.|..a.....a..|...aaaaa...',
  glass: 'kkkkkkkkkkk|.acccccccb.|.aaccccaab.|..aaccaab..|...aacab...|....acb....|...aacab...|..aa.c.ab..|.aa.ccc.ab.|.aacccccab.|kkkkkkkkkkk',
  fangs: 'kkkkkkkkkkk|kwwkkkkkwwk|kwwkkkkkwwk|.ww..a..ww.|.ww.....ww.|..w..a..w..|..w.aaa.w..|....aca....|...aacaa...|...aaaab...|....bbb....',
  stars: '.....a.....|.....a.....|....aca....|.aaaccaaaa.|..aacccaa..|...acccb...|..aaacaab..|..aab.aab..|.aa.....ab.|...........|...........',
  flask: '...kkkkk...|....www....|....w.w....|....w.w....|...w...w...|..w.....w..|.waaaaaaaw.|.wacaaaabw.|.waacaaabw.|..wwwwwww..|...........',
  coin: '...aaaaa...|..acccccb..|.accaaaccb.|acca.a.aacb|aca.aaa..ab|aca..aaa.ab|acca.a.aacb|.accaaaccb.|..acccccb..|...bbbbb...|...........',
  book: '.....a.....|....aca....|...accca...|..accccca..|.aaacccaaa.|...accca...|...accca...|...accca...|...aaaaa...|...........|...ccccc...',
};
const RED = ['#e04050', '#8c1c2c', '#ff9ca0'],
  BLUE = ['#4c88f0', '#24489c', '#a8d0ff'],
  STEEL = ['#98a2b0', '#565e6c', '#e0e8f0'],
  GOLD = ['#e8b84c', '#8c6420', '#ffe8a0'],
  FIRE = ['#f07828', '#a03810', '#ffc850'],
  ICE = ['#80d0f8', '#3c7cac', '#e8faff'],
  BOLT = ['#f0d850', '#a08420', '#ffffc0'],
  DARK = ['#a868e8', '#5c2c94', '#e0b8ff'],
  BONE = ['#dcd4b8', '#8d8468', '#ffffff'],
  GREEN = ['#70c860', '#347830', '#c8f8a8'],
  WARD = ['#8890e8', '#484c9c', '#d0d8ff'];
const ICON = {
  life: ['heart', RED],
  lifeP: ['heart', RED],
  regen: ['heartUp', RED],
  mana: ['drop', BLUE],
  manaP: ['drop', BLUE],
  manaR: ['dropUp', BLUE],
  ward: ['ward', WARD],
  wardP: ['ward', WARD],
  armour: ['shield', STEEL],
  armourP: ['shield', STEEL],
  resAll: ['resistAll', STEEL],
  fireR: ['resist', FIRE],
  coldR: ['resist', ICE],
  lightR: ['resist', BOLT],
  shadowR: ['resist', DARK],
  wdmg: ['sword', STEEL],
  dmg: ['sword', STEEL],
  phys: ['hammer', STEEL],
  fire: ['flame', FIRE],
  cold: ['flake', ICE],
  light: ['bolt', BOLT],
  shadow: ['void_', DARK],
  minion: ['skull', BONE],
  minLife: ['skullUp', BONE],
  crit: ['cross', GOLD],
  critM: ['crossBig', FIRE],
  speed: ['swift', GOLD],
  move: ['boot', ['#a87848', '#5c3c20', '#dcb484']],
  area: ['area', FIRE],
  cdr: ['glass', ['#b8c8d8', '#687888', '#f0d080']],
  leech: ['fangs', RED],
  stun: ['stars', GOLD],
  ail: ['flask', GREEN],
  kill: ['skullUp', BONE],
  flask: ['flask', RED],
  find: ['coin', GOLD],
  xp: ['book', GREEN],
};
const FIXED = { w: '#ffffff', r: '#e04050', y: '#d8a840', p: '#a868e8', k: '#3c3430' };
const seen = new Map();
/** The picture as an <img>. */
export function statIcon(k) {
  if (!ICON[k]) return '';
  if (!seen.has(k)) {
    const [name, [a, b, c]] = ICON[k],
      rows = SHAPES[name].split('|'),
      own = { a, b: name === 'resistAll' ? '#4c88f0' : b, c, ...FIXED },
      v = document.createElement('canvas'),
      at = (x, y) => (rows[y]?.[x] ?? '.') !== '.';
    v.width = v.height = 13;
    const g = v.getContext('2d');
    for (let y = -1; y < 12; y++)
      for (let x = -1; x < 12; x++) {
        if (at(x, y)) g.fillStyle = own[rows[y][x]];
        else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) g.fillStyle = '#0c0907';
        else continue;
        g.fillRect(x + 1, y + 1, 1, 1);
      }
    seen.set(k, `<img class="si" alt="" draggable="false" src="${v.toDataURL()}">`);
  }
  return seen.get(k);
}
/** One line of a list of stats. */
export const statRow = (k, v, cls = 'mod') => `<p class="${cls}">${statIcon(k)}<span>${statLine(k, v)}</span></p>`;
export const missing = () => Object.keys(STAT).filter((k) => !ICON[k]);
