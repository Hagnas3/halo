import { G, R, TAU, angDiff, angTo, clamp, col, damp, dist, turnTo } from './util.js';
import { BLOOD, CONE, DISC, HUE, LINE } from './fx.js';
import { FLAME, GLOW, SMOKE } from './particles.js';
import { as, living, nearestHero } from './party.js';

/** Runs fn after `t` seconds of game time. Cleared when the map changes. */
export const after = (t, fn) => G.later.push({ t, fn, by: G.player });
/** Something that lasts: update(dt, zone) each frame, end(zone) when over. */
export const zone = (z) => {
  G.zones.push(Object.assign(z, { t: 0, by: G.player }));
  return z;
};
export const foesIn = (x, z, r) => G.foes.filter((f) => !f.gone && !f.away && Math.hypot(f.x - x, f.z - z) < r + f.r);
export const nearest = (x, z, r, not) => {
  let b = null,
    bd = r;
  for (const f of G.foes)
    if (!f.gone && !f.away && !f.hush && !(not && not.has(f))) {
      const d = Math.hypot(f.x - x, f.z - z) - f.r;
      if (d < bd) {
        bd = d;
        b = f;
      }
    }
  return b;
};
export const allies = () => [...living(), ...G.minions];

/** The player's hit: weapon damage times `mult`, with everything that raises it. */
export function roll(mult, type, o = {}) {
  const p = G.player,
    s = p.sheet;
  let v = s.weapon * mult * (1 + (s.s.dmg + (s.s[type] || 0) + (o.minion ? s.s.minion : 0)) / 100) * s.more * R.range(0.88, 1.12) * (p.boost || 1);
  if (p.buffs.roar && !o.minion) v *= 1.3;
  if (p.buffs.saga) v *= 1.15; // an old runestone was read
  // Traits of great runes.
  if (s.f.has('r:wunjo') && p.hp > s.life * 0.9) v *= 1.25;
  v *= p.might;
  if (s.f.has('r:nauthiz')) v *= 1 + 0.5 * (1 - clamp(p.hp / s.life));
  return v;
}

// Damage to enemies ----------------------------------------------------------
export function hurt(f, dmg, type, o = {}) {
  if (f.gone || f.away) return 0;
  const p = G.player,
    s = p.sheet,
    own = !o.foe;
  if (own) f.by = p;
  if (f.immune) {
    if (R() < 0.3) G.ui.float(f.x, f.top, f.z, 'Immune', '#a0a8b0', 13);
    return 0;
  }
  let v = dmg,
    crit = false;
  const n = o.dir ?? angTo(p, f);
  if (f.block && !o.dot && f.block(n)) {
    G.fx.spray(f.x + Math.sin(f.rot) * 0.8, 1.2, f.z + Math.cos(f.rot) * 0.8, f.rot, 'phys', 6, 6);
    G.audio.hit('block', f.x, f.z);
    f.bk = 1;
    if (!f.heavy) {
      f.kx += (Math.sin(n) * 2.4) / f.mass;
      f.kz += (Math.cos(n) * 2.4) / f.mass;
    }
    f.jolt(8 + (o.stun || 0) * 2);
    if (R() < 0.3) G.ui.float(f.x, f.top, f.z, 'Blocked', '#a0a8b0', 13);
    return 0;
  }
  // Caught on a weapon: most of it is gone.
  const caught = f.parryT > 0 && !o.dot && !(f.stun > 0) && !(f.frozen > 0) && Math.abs(angDiff(f.rot + Math.PI, n)) < 1.1;
  if (caught) {
    v *= 0.35;
    f.bk = 1;
    G.fx.spray(f.x + Math.sin(f.rot) * 0.6, 1.3 * f.scale, f.z + Math.cos(f.rot) * 0.6, f.rot, 'phys', 7, 6);
    G.audio.hit('block', f.x, f.z);
    if (R() < 0.5) G.ui.float(f.x, f.top, f.z, 'Parried', '#c0c8d0', 13);
  }
  // Somebody far below the host fights with borrowed strength.
  if (own) v *= p.lift;
  if (own && !o.dot && !o.minion) {
    crit = o.crit || p.sure || R() * 100 < s.crit + (o.critUp || 0);
    if (crit) {
      v *= s.critM;
      if (p.sure) p.sure = false;
    }
  }
  if (own && !o.dot && !o.minion && p.fromDodge > 0) {
    v *= 1.8;
    G.fx.star(f.x, 1.4 * f.scale, f.z, 'light', 1.3);
    // One blow, though it may strike several at once.
    after(0.06, () => (p.fromDodge = 0));
  }
  if (f.shock > 0) v *= 1.25;
  if (f.stun > 0 && f.boss) v *= 1.5;
  if (f.hex > 0) v *= 1.35;
  if (own && s.f.has('rime') && (f.chill > 0 || f.frozen > 0)) v *= 1.3;
  if (own && s.f.has('volva')) v *= 1 + 0.1 * ((f.burn > 0) + (f.chill > 0 || f.frozen > 0) + (f.shock > 0) + (f.rot_ > 0));
  if (f.open > 0) v *= 2;
  if (own && s.f.has('shatterer') && (f.chill > 0 || f.frozen > 0)) v *= 1.6;
  v *= 1 - (f.res?.[type] || 0) - (f.guard > 0 ? 0.5 : 0);
  if (f.shell > 0) {
    const a = Math.min(f.shell, v);
    f.shell -= a;
    v -= a;
    if (f.shell <= 0) {
      G.fx.shards(f.x, 1.2, f.z, 16, 6, 'holy');
      f.shell = 0;
    }
  }
  v = Math.max(0, v);
  f.hp -= v;
  if (own && s.f.has('r:tiwaz') && f.hp > 0 && f.hp < f.max * (f.boss ? 0.04 : 0.12)) {
    f.hp = 0;
    G.fx.star(f.x, 1.6 * f.scale, f.z, 'holy', 2.2, 0.35);
    G.fx.bolt([f.x, 9, f.z], [f.x, 0.4, f.z], { c: '#ffc860', w: 0.12, life: 0.2, forks: 0 });
  }
  f.woke = true;
  if (!o.dot) {
    f.flash = Math.min(1, 0.55 + (crit ? 0.45 : 0));
    f.hitAt = G.time;
    const k = v / f.max,
      firm = f.boss ? 0.3 : f.mass > 2 ? 0.55 : 1;
    if (!caught) f.flinch = { t: 0, len: 0.26 + 0.2 * clamp(k * 2), a: angDiff(f.rot, n), k: Math.min(1.15, 0.45 + k * 2 + (crit ? 0.3 : 0)) * firm };
    if (type === 'phys') {
      G.fx.spray(f.x, 1 * f.scale, f.z, n, f.blood || 'blood', crit ? 14 : 7, crit ? 9 : 6);
      if (f.blood === 'blood' && R() < 0.4)
        G.fx.mark({
          x: f.x + Math.sin(n) * R.range(0.3, 1.4),
          z: f.z + Math.cos(n) * R.range(0.3, 1.4),
          r: R.range(0.4, 0.9),
          kind: BLOOD,
          life: 14,
          c: '#5c0c08',
        });
    } else G.fx.burst(f.x, 1.1 * f.scale, f.z, type, crit ? 12 : 6, 5);
    if (crit) {
      G.fx.star(f.x, 1.3 * f.scale, f.z, type === 'phys' ? 'holy' : type, 1.1);
      G.gfx.shake(0.12);
      G.stop = Math.max(G.stop, 0.035);
    }
    G.audio.hit(crit ? 'crit' : type, f.x, f.z);
    if (f.hp > 0 && G.time - (f.criedAt || -9) > (f.boss ? 2.4 : 0.45)) {
      f.criedAt = G.time;
      G.audio.voice(f.boss ? f.id : f.def.name, 'hurt', f.x, f.z, f.scale / (f.def.scale || 1));
    }
    f.jolt((o.stun ?? 1) * k * 100 * (type === 'phys' ? 1.25 : 0.8) * (1 + s.s.stun / 100));
    if (o.kb && !f.heavy) {
      const q = o.kb / f.mass;
      f.kx += Math.sin(n) * q;
      f.kz += Math.cos(n) * q;
    }
    ail(f, type, v, o.ail ?? 1);
    if (own && s.f.has('rime') && type !== 'cold') f.chill = Math.max(f.chill || 0, 2);
    if (own) {
      if (s.leech) p.heal((v * s.leech) / 100 / p.lift, true);
      if (crit && s.f.has('roots') && !p.rootAt) {
        p.rootAt = 0.35;
        for (let i = 0; i < 5; i++) G.fx.spike('root', f.x + R.range(-1, 1), f.z + R.range(-1, 1), { s: R.range(0.8, 1.3), delay: i * 0.03 });
        foesIn(f.x, f.z, 2.4).forEach((e) => hurt(e, roll(0.6, 'phys'), 'phys', { dot: true }));
      }
    }
  }
  G.ui.damage(f, v, type, crit, o.dot);
  if (own && !o.dot && !o.minion && s.f.has('r:ingwaz') && p.swing && !p.swing.hit && G.time - p.swing.t < 1.2) {
    p.swing.hit = true;
    if ((p.seeds = (p.seeds || 0) + 1) % 5 === 0) {
      G.fx.explode(f.x, f.z, 2.8, 'holy', { shake: 0.15 });
      after(0.02, () => foesIn(f.x, f.z, 2.8).forEach((e) => hurt(e, roll(0.7, 'phys'), 'phys', { kb: 3 })));
    }
  }
  if (f.hp <= 0 && !f.gone) die(f, type, o);
  return v;
}
/** Burning, chill and freeze, shock, poison. */
function ail(f, type, v, k) {
  const s = G.player.sheet,
    m = k * (1 + s.s.ail / 100) * (s.f.has('volva') ? 1.6 : 1);
  if (!m) return;
  if (type === 'fire') {
    const d = v * 0.16 * m;
    f.burn = 4;
    f.burnD = Math.max(f.burnD || 0, d);
  }
  if (type === 'shadow') {
    f.rot_ = 4;
    f.rotD = Math.min((f.rotD || 0) + v * 0.05 * m, v * 0.4 + 1);
  }
  if (type === 'light' && R() < 0.25 + (v / f.max) * 2 * m) f.shock = 4;
  if (type === 'cold') {
    f.chill = 3;
    f.frost = (f.frost || 0) + ((v / f.max) * 2.2 + 0.12) * m * (f.boss ? 0.15 : f.elite ? 0.55 : 1);
    if (f.frost >= 1 && !(f.frozen > 0) && !f.thaw) {
      f.frost = 0;
      f.frozen = f.boss ? 0.9 : 2.4;
      f.thaw = f.boss ? 14 : 2;
      G.audio.hit('freeze', f.x, f.z);
      G.fx.shards(f.x, 0.8, f.z, 10, 3);
    }
  }
}
function die(f, type, o) {
  if (f.saveMe?.()) {
    f.hp = 1;
    return;
  }
  const p = G.player,
    s = p.sheet;
  f.gone = true;
  f.goneT = 0;
  f.hp = 0;
  f.act = null;
  f.fell = angDiff(f.rot, o.dir ?? angTo(p, f)) + R.range(-0.5, 0.5);
  f.onDeath?.(type);
  G.audio.voice(f.boss ? f.id : f.def.name, 'die', f.x, f.z, f.scale / (f.def.scale || 1));
  if (f.boss) {
    G.game.bossDown(f);
    return;
  }
  const shatter = f.frozen > 0;
  G.game.credit(f);
  if (shatter) {
    f.quick = true;
    G.fx.shards(f.x, 1, f.z, 26, 8, 'cold', 1.4);
    G.fx.chunk(f.x, 0.9, f.z, '#80b8e0', 8, 6, 0.9);
    if (s.f.has('m:rimesnare')) {
      G.fx.explode(f.x, f.z, 3, 'cold', { shake: 0.12 });
      after(0.05, () => foesIn(f.x, f.z, 3).forEach((e) => hurt(e, f.max * 0.25 + roll(0.3, 'cold'), 'cold')));
    }
  } else {
    if (f.blood === 'blood') G.fx.mark({ x: f.x, z: f.z, r: R.range(1, 1.5) * f.scale, kind: BLOOD, life: 16, c: '#5c0c08' });
    G.fx.chunk(f.x, 0.8, f.z, f.gib || '#5c2018', 3, 5, 0.55);
    if (!f.noCorpse) G.corpses.push({ f, x: f.x, z: f.z, max: f.max, lvl: f.lvl });
  }
  if (f.burn > 0 && s.f.has('exploders'))
    after(0.12, () => {
      G.fx.explode(f.x, f.z, 2.6, 'fire', { shake: 0.1 });
      foesIn(f.x, f.z, 2.6).forEach((e) => hurt(e, f.max * 0.15 + roll(0.3, 'fire'), 'fire'));
    });
  if (f.shock > 0 && s.f.has('m:arcstorm'))
    after(0.1, () => {
      G.fx.explode(f.x, f.z, 2.4, 'light', { shake: 0.08 });
      foesIn(f.x, f.z, 2.4).forEach((e) => hurt(e, roll(0.6, 'light'), 'light'));
    });
  if (o.bloom && s.f.has('m:corpsebloom')) after(0.15, () => G.skills.bloom(f, 1));
  if (s.f.has('r:othala') && R() < 0.2) wisp(f.x, f.z, 0.9);
  if (s.f.has('wisps') && R() < 0.5) wisp(f.x, f.z, 0.7);
  if (s.s.kill) p.heal(s.s.kill, true);
  if (p.rite && s.f.has('m:redrite')) p.heal(s.life * 0.04, true);
  if (s.f.has('frenzy')) {
    p.frenzy = Math.min(10, (p.buffs.frenzy ? p.frenzy : 0) + 1);
    p.buffs.frenzy = 6;
  }
  if (s.f.has('z:cinder') && R() < 0.125) after(0.1, () => G.skills.tear(f));
  if (f.hex > 0 && s.f.has('m:hex'))
    after(0.12, () => {
      G.fx.explode(f.x, f.z, 2.8, 'seidr', { shake: 0.12 });
      for (const e of foesIn(f.x, f.z, 2.8)) {
        G.skills.curse(e);
        hurt(e, f.max * 0.12 + roll(0.6, 'shadow'), 'shadow', { kb: 3 });
      }
    });
}
/** A small hunting spirit. */
export function wisp(x, z, mult) {
  const h = R() * TAU;
  shoot({ rig: 'skull', scale: 0.7, x, z, rot: h, v: 7, r: 0.4, life: 4, home: 6, type: 'shadow', dmg: () => roll(mult, 'shadow'), trail: 'shadow' });
}

/** Where somebody will be in so many seconds if they keep going the way they go.
 * k: how far whoever takes aim thinks ahead, 0 to 1. A roll counts as a run, so that
 * nobody aims far past it. */
export function ahead(t, time, k = 1) {
  const vx = t.vx || 0,
    vz = t.vz || 0,
    v = Math.hypot(vx, vz),
    q = v > 0.5 ? k * Math.min(time, 1.3) * Math.min(1, 7 / v) : 0;
  return { x: t.x + vx * q, z: t.z + vz * q };
}

// Damage to the player and minions ----------------------------------------------
export function strike(t, dmg, type, src, o = {}) {
  if (t.hero) return as(t, () => t.struck(dmg, type, src, o));
  if (t.gone) return;
  t.hp -= dmg * 0.6;
  t.flash = 0.8;
  G.fx.burst(t.x, 1, t.z, type, 4, 4);
  if (t.hp <= 0) t.fall();
}
/** Hurts the player and minions inside a round area. */
export const blast = (x, z, r, dmg, type, src, o) => {
  for (const t of allies()) if (Math.hypot(t.x - x, t.z - z) < r + t.r * 0.6) strike(t, dmg, type, src, o);
};
export const inCone = (o, t, rot, r, half) => {
  const d = Math.hypot(t.x - o.x, t.z - o.z);
  return d < r + t.r && (d < 0.6 || Math.abs(angDiff(rot, angTo(o, t))) < half + Math.atan2(t.r * 0.7, d));
};
export const inLine = (x, z, rot, len, w, t) => {
  const dx = t.x - x,
    dz = t.z - z,
    s = Math.sin(rot),
    c = Math.cos(rot),
    f = dx * s + dz * c,
    l = Math.abs(dx * c - dz * s);
  return f > -t.r && f < len + t.r && l < w / 2 + t.r * 0.7;
};

/** An area that will be hit, then calls fn. The heart of every enemy attack.
 * A great blow (from a boss, or out of the sky) darkens the ground first. Ordinary
 * enemies show nothing there: their bodies tell what is coming, and the area
 * turns with them until they commit. */
export function warn(shape, time, fn, src) {
  const kind = shape.kind ?? DISC,
    own = src && !src.boss && !shape.fixed,
    w = G.fx.warn({ ...shape, kind, time, hide: own || shape.hide });
  if (own) {
    const turn = (shape.rot ?? src.rot) - src.rot,
      d = dist(src, shape),
      side = d > 0.05 ? angTo(src, shape) - src.rot : 0;
    w.sync = () => {
      if (src.gone) return;
      w.rot = shape.rot = src.rot + turn;
      w.x = shape.x = src.x + Math.sin(src.rot + side) * d;
      w.z = shape.z = src.z + Math.cos(src.rot + side) * d;
    };
  } else if (shape.track) {
    // A boss follows you with its weapon as well, for the first part of the blow.
    w.sync = () => {
      if (src.gone || src.stun > 0) return;
      const left = time - w.t,
        to = angTo(src, ahead(G.player, left + (shape.fly || 0), 0.8));
      if (w.t < time * 0.62) shape.rot = turnTo(shape.rot, to, 4.2 * Math.min(0.05, w.t - (w.was || 0)));
      w.was = w.t;
      w.rot = src.rot = shape.rot;
      w.x = shape.x = src.x;
      w.z = shape.z = src.z;
    };
  }
  // A boss shows its own blows with its body: sparks while it winds up, a glint when it is about to land.
  if (shape.hide) {
    const top = 1.9 * (src.scale || 1),
      sure = () => !src.gone && !(src.stun > 0);
    for (let t = 0; t < time - 0.1; t += 0.12) after(t, () => sure() && G.fx.motes(src.x, 0.7, src.z, 1.6, 2, 'fire'));
    after(
      Math.max(0, time - 0.3),
      () => sure() && G.fx.p.emit({ p: [src.x, top, src.z], life: 0.22, s0: 1.1, s1: 0.2, c0: col('#fff0d0', 0.9), k: 6, spin: 4 }),
    );
  }
  after(time, () => {
    if (src && (src.gone || (src.stun > 0 && !shape.keep))) {
      w.off = true;
      return;
    }
    w.sync?.();
    fn(shape);
  });
  return w;
}
export const warnDisc = (x, z, r, time, dmg, type, src, o = {}) =>
  warn(
    { x, z, r, c: o.c, keep: o.keep, fixed: o.fixed },
    time,
    ({ x, z }) => {
      (o.boom || ((X, Z) => G.fx.explode(X, Z, r, type, { shake: o.shake })))(x, z);
      blast(x, z, r, dmg, type, src, o);
      o.then?.();
    },
    src,
  );

// Things that fly -------------------------------------------------------------
/** o: rig x z y rot v r life team dmg type pierce home trail hit(target) end() spin */
export function shoot(o) {
  const s = {
    y: 1.1,
    scale: 1,
    r: 0.3,
    life: 2,
    team: 1,
    pierce: 0,
    turn: 0,
    t: 0,
    hits: new Set(),
    clock: R() * 9,
    seed: 0,
    trailT: 0,
    by: G.player,
    ...o,
  };
  s.vx = Math.sin(s.rot) * s.v;
  s.vz = Math.cos(s.rot) * s.v;
  G.shots.push(s);
  return s;
}

function trail(s, dt) {
  s.trailT += dt * 60;
  const P = G.fx.p,
    h = HUE[s.trail];
  if (!h) return;
  while (s.trailT > 1) {
    s.trailT--;
    const k = s.scale * (s.glow || 1);
    P.emit({
      p: [s.x + R.range(-0.08, 0.08), s.y + R.range(-0.08, 0.08), s.z + R.range(-0.08, 0.08)],
      v: [-s.vx * 0.06, R.range(0, 0.4), -s.vz * 0.06],
      life: R.range(0.2, 0.45),
      s0: 0.24 * k,
      s1: 0.03,
      c0: col(h[0], 1.6),
      c1: col(h[1], 0.9),
      k: s.trail === 'fire' || s.trail === 'shadow' ? FLAME : GLOW,
      spin: 2,
    });
  }
}
export function updateShots(dt) {
  for (let i = G.shots.length - 1; i >= 0; i--) {
    const s = G.shots[i];
    if (!s) continue;
    G.player = s.by || G.player;
    s.t += dt;
    s.clock += dt;
    let off = s.t > s.life;
    if (s.home && s.t > 0.15) {
      const t = s.team ? nearest(s.x, s.z, 11, s.hits) : G.player.dead ? nearestHero(s) : G.player;
      if (t) {
        s.rot = turnTo(s.rot, angTo(s, t), s.home * dt);
        s.vx = Math.sin(s.rot) * s.v;
        s.vz = Math.cos(s.rot) * s.v;
      }
    }
    s.move?.(s, dt);
    if (s.acc) {
      s.v = Math.max(0, s.v + s.acc * dt);
      s.vx = Math.sin(s.rot) * s.v;
      s.vz = Math.cos(s.rot) * s.v;
    }
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    if (s.trail) trail(s, dt);
    if (s.light) G.gfx.light(s.x, 1.4, s.z, HUE[s.light][1], s.lightK || 9, 6);
    if (!s.ghost && !G.world.free(s.x, s.z) && !(G.world.b.kind === 4)) {
      off = true;
      s.wall = true;
    }
    if (!off && !s.idle) {
      const l = s.team ? G.foes : allies();
      for (const t of l) {
        if (t.gone || t.away || s.hits.has(t) || Math.hypot(t.x - s.x, t.z - s.z) > s.r + t.r) continue;
        if (!s.team && t.hero && t.ghost > 0) {
          as(t, () => t.nearMiss());
          continue;
        }
        s.hits.add(t);
        if (s.team) hurt(t, s.dmg(t), s.type, { dir: s.rot, kb: s.kb ?? 2, minion: s.minion, foe: false, stun: s.stun });
        else strike(t, s.dmg, s.type, s.src);
        s.hit?.(t, s);
        if (s.pierce-- <= 0) {
          off = true;
          break;
        }
      }
    }
    if (off) {
      const at = G.shots.indexOf(s);
      if (at >= 0) G.shots.splice(at, 1);
      if (s.end) s.end(s);
      else if (s.trail && s.trail !== 'none') G.fx.burst(s.x, s.y, s.z, s.trail, 6, 4);
      else if (s.wall) G.fx.spray(s.x, s.y, s.z, s.rot + Math.PI, 'phys', 4, 4);
    }
  }
}
export function updateZones(dt) {
  for (let i = G.later.length - 1; i >= 0; i--)
    if (G.later[i] && (G.later[i].t -= dt) <= 0) {
      const [l] = G.later.splice(i, 1);
      G.player = l.by || G.player;
      l.fn();
    }
  for (let i = G.zones.length - 1; i >= 0; i--) {
    const z = G.zones[i];
    if (!z) continue;
    G.player = z.by || G.player;
    z.t += dt;
    z.update?.(dt, z);
    if (z.t >= z.life || z.off) {
      const at = G.zones.indexOf(z);
      if (at >= 0) G.zones.splice(at, 1);
      z.end?.(z);
    }
  }
  for (let i = G.corpses.length - 1; i >= 0; i--) {
    const c = G.corpses[i];
    if (c.used || c.f.goneT > 11) G.corpses.splice(i, 1);
  }
}
/** Every `gap` seconds, as part of a zone. */
export const every = (z, gap, dt, fn) => {
  z.k = (z.k ?? gap) + dt;
  while (z.k >= gap) {
    z.k -= gap;
    fn();
  }
};
export const smokeAt = (x, z, c, n = 5) => G.fx.smoke(x, 0.3, z, c, n, 0.7);
export { CONE, DISC, LINE, SMOKE, damp, dist, clamp };
