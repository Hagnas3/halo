/** What a piece of gear is worth to this character. It looks at what they fight with
 * (the skills on the bar) and at how much they can take, and compares the whole
 * character with and without the piece. */
import { RUNE_TRAITS, foeDmg, foeLife, sheet } from './data.js';
import { SKILLS } from './skills.js';

const CALLS = new Set(['raise']);
const traits = (it) => [it?.f, RUNE_TRAITS[it?.rune] && it.rune].filter(Boolean);

/** How hard the character hits, and how much it takes to bring it down. */
function power(ch) {
  const o = sheet(ch),
    s = o.s;
  // The basic attack counts most, because it is always there.
  let sum = 0,
    all = 0;
  ch.slots.forEach((k, i) => {
    const q = SKILLS[k];
    if (i && !q) return;
    const w = i ? 1 : 1.5,
      type = q?.type || { warden: 'phys', stalker: 'phys', cinder: 'fire', grave: 'shadow' }[ch.cls],
      often = i ? 1 + (1 / o.cdr - 1) * 0.6 : 1;
    sum += w * often * (1 + (s.dmg + (s[type] || 0) + (CALLS.has(k) ? s.minion : 0)) / 100);
    all += w;
  });
  const hit = foeDmg(ch.lvl) * 1.3,
    steel = Math.min(0.75, o.armour / (o.armour + 9 * hit + 20)),
    res = Object.values(o.res).reduce((a, b) => a + b, 0) / 4,
    // Healing is worth as much life as it gives in a fight.
    heal = o.regen * 6 + (o.leech / 100) * foeLife(ch.lvl) * 0.5 + s.kill * 2;
  return {
    dmg: o.weapon * o.more * (sum / all) * (1 + (o.crit / 100) * (o.critM - 1)) * o.speed * (1 + s.area / 400 + s.ail / 800),
    life: ((o.life + o.ward * 0.8 + heal) / (1 - (steel * 0.5 + (res / 100) * 0.5))) * (1 + s.flask / 900),
    // What helps but neither hits nor holds.
    more: o.move * 0.03 + (o.manaR / 10) * 0.05 + o.mana * 0.0002 + (s.find + s.xp + s.stun) * 0.0006,
  };
}
const fits = (it, ch) => it && !it.st && (!it.cls || it.cls === ch.cls);

/** Compares wearing `it` with what is worn now. dmg and life are changes in percent.
 * sum: above 0 it is the better one. */
export function weigh(it, ch) {
  const cur = ch.eq[it.slot];
  if (!fits(it, ch) || it === cur) return null;
  const a = power(ch),
    b = power({ ...ch, eq: { ...ch.eq, [it.slot]: it } }),
    own = traits(it).filter((t) => !traits(cur).includes(t)).length,
    gone = traits(cur).filter((t) => !traits(it).includes(t)).length,
    d = Math.log(b.dmg / a.dmg),
    l = Math.log(b.life / a.life),
    // Powers of their own can't be weighed, so each counts as a fair share.
    sum = d + l * 0.8 + b.more - a.more + (own - gone) * 0.09;
  return { dmg: (b.dmg / a.dmg - 1) * 100, life: (b.life / a.life - 1) * 100, sum, own, gone };
}
const CLEAR = 0.015;
export const better = (it, ch) => (weigh(it, ch)?.sum ?? 0) > CLEAR;
/** The best piece in the bag for each place where something beats what is worn. */
export function best(ch) {
  const o = {};
  for (const it of ch.inv) {
    if (!fits(it, ch)) continue;
    const w = weigh(it, ch);
    if (w && w.sum > CLEAR && (!o[it.slot] || w.sum > o[it.slot].sum)) o[it.slot] = { it, sum: w.sum };
  }
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.it]));
}
const pct = (v) => Math.abs(Math.round(v));
/** The verdict in words: [mood, title, text] */
export function verdict(it, ch) {
  const w = weigh(it, ch);
  if (!w) return null;
  const cur = ch.eq[it.slot],
    parts = [],
    say = (v, up, down) => pct(v) && parts.push(`${pct(v)}% ${v > 0 ? up : down}`);
  say(w.dmg, 'more damage', 'less damage');
  say(w.life, 'tougher', 'frailer');
  let text = parts.length
    ? `${parts.join(', ')}.`
    : Math.abs(w.sum) > CLEAR && !w.own && !w.gone
      ? `About the same in a fight, but ${w.sum > 0 ? 'more' : 'less'} speed, mana or luck.`
      : 'Little changes.';
  if (w.own || w.gone) text += w.gone ? ' You would lose a power, which is hard to weigh.' : ' It has a power of its own, which is hard to weigh.';
  if (w.sum > CLEAR) return ['good', 'Better for you', text];
  if (cur && (cur.rune || cur.sok?.some(Boolean))) {
    // What is worn has been worked on. Would the new one win if it had the same?
    const n = it.sok?.length || 0,
      same = { ...it, rune: it.rune || cur.rune, sok: (it.sok || []).map((g, i) => g || (cur.sok || [])[i] || null) };
    if ((n || !it.rune) && weigh(same, ch).sum > 0.03)
      return ['even', 'Could be better', `${text} With a rune and gems like yours it would beat what you wear.`];
  }
  return w.sum < -CLEAR ? ['bad', 'Yours is better', text] : ['even', 'About as good', text];
}
