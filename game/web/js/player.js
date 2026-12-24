import { G, R, TAU, angDiff, angTo, clamp, col, damp, dampAng, dist } from './util.js';
import { after, blast, foesIn, hurt, inCone, roll } from './combat.js';
import { CLASSES, foeDmg, foeLife, pointsFor, sheet, xpFor, MAX_LEVEL } from './data.js';
import { SKILLS } from './skills.js';
import { motion } from './moves.js';
import { GLOW } from './particles.js';
import { SEAT_HUE, several } from './party.js';

export class Player {
  /** seat: the place on the screen, 0 for the host. input: what steers this one. */
  constructor(ch, seat = 0, input = G.input) {
    Object.assign(this, {
      ch,
      seat,
      input,
      hero: true,
      x: 0,
      z: 0,
      y: 0,
      vx: 0,
      vz: 0,
      r: 0.45,
      rot: Math.PI / 4,
      clock: 0,
      seed: 0,
      walk: 0,
      run: 0,
      scale: 1,
      flash: 0,
      ghost: 0,
      rolls: 2,
      lock: 0,
      cds: {},
      buffs: {},
      flasks: [3, 3],
      flaskK: 0,
      chill: 0,
      casts: 0,
      boost: 1,
      orbit: 0,
      heals: 0,
      fills: 0,
    });
    this.refresh();
    this.hp = this.sheet.life;
    this.mana = this.sheet.mana;
    this.ward = this.sheet.ward;
  }
  refresh() {
    const a = this.sheet?.life;
    this.sheet = sheet(this.ch);
    G.rigs?.dress('me' + this.seat, this.ch.cls, this.ch.eq);
    if (a) this.hp = clamp((this.hp * this.sheet.life) / a, 1, this.sheet.life);
    this.mana = Math.min(this.mana ?? 0, this.sheet.mana);
    this.ward = Math.min(this.ward ?? 0, this.sheet.ward);
  }
  get hue() {
    return SEAT_HUE[this.seat];
  }
  /** Friends far below the host's level hit as hard as the host's level asks for, and are
   * hurt as little, so that everybody can come along. */
  get lift() {
    return this.lent(foeLife);
  }
  lent(f) {
    const h = G.players[0],
      to = h && h !== this ? Math.min(h.ch.lvl, G.game.level) : 0;
    return to > this.ch.lvl ? f(to) / f(this.ch.lvl) : 1;
  }
  get cls() {
    return CLASSES[this.ch.cls];
  }
  /** What burning life, frenzy and nearness to death add to every blow. */
  get might() {
    const f = this.sheet.f,
      left = clamp(this.hp / this.sheet.life);
    let v = 1;
    if (this.rite) v *= 1.4 + (f.has('m:redrite') ? Math.min(0.35, this.rite.t * 0.03) : 0);
    if (this.buffs.frenzy) v *= 1 + this.frenzy * 0.04;
    if (f.has('red')) v *= 1 + 0.8 * (1 - left);
    if (f.has('z:blot') && left < 0.25) v *= 1.6;
    return v;
  }
  get haste() {
    return (this.rite ? 1.15 : 1) * (this.buffs.frenzy ? 1 + this.frenzy * 0.04 : 1);
  }
  skill(slot) {
    const k = this.ch.slots[slot];
    return k === 'basic' ? this.cls.basic : k;
  }
  cost(k) {
    const s = SKILLS[k];
    if (!s.cost) return 0;
    const c = s.cost * (1 + (this.ch.lvl - 1) * 0.035);
    return this.sheet.f.has('storm') && (this.casts + 1) % 3 === 0 ? 0 : c;
  }
  heal(v, quiet) {
    if (this.dead) return;
    const over = this.hp + v - this.sheet.life;
    if (over > 0 && this.sheet.f.has('r:gebo')) this.gainWard(over * 0.5);
    this.hp = Math.min(this.sheet.life, this.hp + v);
    if (!quiet) G.ui.float(this.x, 2.3, this.z, '+' + Math.round(v), '#80f090', 16);
  }
  gainWard(v) {
    if (this.sheet.f.has('red')) return;
    this.ward = Math.min(Math.max(this.sheet.ward, this.sheet.life * 0.5), this.ward + v);
  }

  /** Starts a skill if nothing stands in the way. */
  use(slot) {
    const k = this.skill(slot),
      s = SKILLS[k];
    if (!s || this.dead || this.lock > 0 || this.dash || this.rollT > 0 || this.act) return false;
    if (this.cds[k] > 0) return false;
    const cost = this.cost(k),
      blood = this.sheet.f.has('blood');
    if (blood ? cost && this.hp <= cost * 1.2 + 1 : this.mana < cost) {
      if (G.time - (this.dry || 0) > 0.8) {
        this.dry = G.time;
        G.ui.float(this.x, 2.4, this.z, blood ? 'Not enough life' : 'Not enough mana', '#7aa8ff', 15);
        G.audio.ui(2);
      }
      return false;
    }
    if (blood) this.hp -= cost;
    else this.mana -= cost;
    if (s.cd) this.cds[k] = this.cdOf(k);
    if (s.cost) this.skillCount();
    const a = this.input.aim;
    this.rot = Math.atan2(a.x - this.x, a.z - this.z);
    this.now = {
      k,
      s,
      t: 0,
      len: s.time / ((s.cost ? Math.sqrt(this.sheet.speed) : this.sheet.speed) * this.haste),
      n: s.anim?.(this) || s.act,
      slot,
    };
    this.act = { n: this.now.n, t: 0 };
    if (s.cost && s.time > 0.5) G.fx.motes(this.x, 1.2, this.z, 1.3, 8, s.type === 'phys' ? 'holy' : s.type);
    return true;
  }
  cdOf(k) {
    return SKILLS[k].cd * this.sheet.cdr;
  }
  skillCount() {
    this.casts++;
    const f = this.sheet.f;
    if (f.has('storm') && this.casts % 3 === 0) {
      this.boost = 1.7;
      this.boostT = 1.4;
      G.fx.star(this.x, 1.6, this.z, 'light', 1.5);
    }
    if (f.has('echo') && this.casts % 4 === 0) this.echo = true;
  }
  aimFor(s) {
    const a = this.input.aim,
      d = dist(this, a),
      m = s.range || 99,
      k = d > m ? m / d : 1;
    return { x: this.x + (a.x - this.x) * k, z: this.z + (a.z - this.z) * k, dist: Math.min(d, m) };
  }
  roll() {
    if (this.dead || this.lock > 0 || this.dash || this.rollT > 0 || this.rollCd > 0 || this.rolls < 1) return;
    const i = this.input,
      m = Math.hypot(i.mx, i.mz);
    this.now = null;
    this.act = null;
    this.rollRot = m > 0.1 ? Math.atan2(i.mx, i.mz) : this.rot;
    this.rollT = 0.4;
    this.rollCd = 0.6;
    this.rolls--;
    this.ghost = Math.max(this.ghost, 0.3);
    this.dodged = true;
    if (this.sheet.f.has('r:dagaz')) this.fromDodge = 2.5;
    this.far = this.sheet.f.has('longroll');
    this.seen = new Set();
    G.audio.whoosh(0.8);
    G.fx.smoke(this.x, 0.1, this.z, '#5a5048', 3, 0.4, 0.7, 0.6, 0.5);
  }
  nearMiss() {
    if (!this.dodged || !this.sheet.f.has('dodge') || this.missCd > 0) return;
    this.missCd = 5;
    G.slowFor = 1.2;
    this.sure = true;
    G.ui.float(this.x, 2.6, this.z, 'Perfect', '#a0ffd0', 22);
    G.audio.cast('cold', 0.7);
  }
  flask(i) {
    if (this.dead || this.flasks[i] < 1 || this.ch.lvl < 1) return;
    if (i === 0 ? this.hp >= this.sheet.life : this.mana >= this.sheet.mana) return;
    this.flasks[i]--;
    const k = 1 + this.sheet.s.flask / 100;
    if (i === 0) this.heals = this.sheet.life * 0.45 * k;
    else this.fills = this.sheet.mana * 0.5 * k;
    G.fx.embers(this.x, 0.2, this.z, 0.7, 24, i ? 'cold' : 'fire', 2.6);
    G.audio.ui(1);
    G.audio.chime(0);
  }

  struck(dmg, type, src, o = {}) {
    if (this.dead || G.state !== 'play') return;
    if (this.ghost > 0) {
      this.nearMiss();
      return;
    }
    if (this.safe > 0) return;
    const s = this.sheet,
      f = s.f;
    let v = (dmg * R.range(0.9, 1.1)) / this.lent(foeDmg);
    v *= type === 'phys' ? 1 - Math.min(0.75, s.armour / (s.armour + 9 * v + 20)) : 1 - (s.res[type] || 0) / 100;
    if (f.has('r:isa') && Math.hypot(this.vx, this.vz) < 0.6 && !this.dash) v *= 0.75;
    if (f.has('z:blot') && this.hp < s.life * 0.25) v *= 0.75;
    if (f.has('flesh')) {
      const l = G.minions.filter((m) => m.raised && m.by === this);
      if (l.length) {
        const q = v * 0.35;
        v -= q;
        for (const m of l) {
          m.hp -= q / l.length;
          m.flash = 0.5;
          if (m.hp <= 0) m.fall();
        }
      }
    }
    if (this.shell) {
      const q = Math.min(this.shell.left, v * 0.75);
      this.shell.left -= q;
      this.shell.took += q;
      v -= q;
    }
    if (f.has('mind')) {
      const q = Math.min(this.mana, v * 0.4);
      this.mana -= q;
      v -= q;
    }
    const full = v;
    if (this.ward > 0) {
      const q = Math.min(this.ward, v);
      this.ward -= q;
      v -= q;
      if (this.ward <= 0 && f.has('frostward') && !(this.veil > 0)) {
        this.veil = 8;
        G.fx.explode(this.x, this.z, 5, 'cold', { shake: 0.4 });
        foesIn(this.x, this.z, 5).forEach((e) => hurt(e, roll(1.2, 'cold'), 'cold', { ail: 9, kb: 4 }));
      }
    }
    this.hp -= v;
    this.wardT = 4;
    if (type === 'cold') this.chill = Math.max(this.chill, o.chill || 1.2);
    if (o.push && src) {
      const n = o.rot ?? angTo(src, this);
      this.px = Math.sin(n) * o.push;
      this.pz = Math.cos(n) * o.push;
    }
    const big = full / s.life;
    if (!o.tick) {
      this.flash = 0.9;
      // The whole screen is shared, so one of several being hit moves it less.
      const k = several() ? 0.45 : 1;
      G.gfx.hurt = Math.max(G.gfx.hurt * (k < 1), Math.min(1, 0.25 + big * 3) * k);
      G.gfx.shake((0.12 + big * 1.5) * k);
      G.pads.rumble(this, 0.25 + big * 2.5, 0.5, 130 + big * 500);
      G.fx.spray(this.x, 1.1, this.z, src ? angTo(src, this) : 0, 'blood', 8, 6);
      if (big > 0.2 && k === 1) G.stop = Math.max(G.stop, 0.05);
      G.audio.hit('phys', this.x, this.z);
    } else {
      this.flash = 0.35;
      G.gfx.hurt = Math.max(G.gfx.hurt, 0.22);
    }
    if (this.hp <= 0) {
      if (f.has('secondlife') && !(this.again > 0)) {
        this.again = 60;
        this.hp = s.life * 0.6;
        this.ghost = 1.2;
        G.fx.explode(this.x, this.z, 5, 'holy', { shake: 0.6 });
        G.ui.float(this.x, 2.6, this.z, 'Not yet', '#ffd070', 24);
        return;
      }
      this.hp = 0;
      this.die(src);
    }
  }
  die(src) {
    this.dead = 0.001;
    this.now = null;
    this.act = null;
    this.dash = null;
    this.rollT = 0;
    this.y = 0;
    this.sky = null;
    this.shell = null;
    this.rite = null;
    G.audio.roar(0.4);
    this.src = src;
    // Never out of reach of a friend, wherever a leap would have ended.
    Object.assign(this, (({ x, z }) => ({ x, z }))(G.world.near(this.x, this.z, 6)));
    this.lifted = 0;
    G.pads.rumble(this, 1, 1, 500);
    G.game.died(this, src);
  }

  xp(v) {
    const c = this.ch;
    if (c.lvl >= MAX_LEVEL) return;
    c.xp += v * (1 + this.sheet.s.xp / 100);
    while (c.xp >= xpFor(c.lvl) && c.lvl < MAX_LEVEL) {
      c.xp -= xpFor(c.lvl);
      c.lvl++;
      this.refresh();
      this.hp = this.sheet.life;
      this.mana = this.sheet.mana;
      this.flasks = [3, 3];
      G.audio.level_up();
      G.fx.ring(this.x, this.z, 7, '#ffc860', 0.9, 4);
      G.fx.explode(this.x, this.z, 3.4, 'holy', { shake: 0.3 });
      G.fx.embers(this.x, 0.2, this.z, 1.2, 70, 'holy', 5);
      G.gfx.flash = 0.18;
      foesIn(this.x, this.z, 5).forEach((f) => {
        if (!f.heavy) {
          const n = angTo(this, f);
          f.kx += Math.sin(n) * 9;
          f.kz += Math.cos(n) * 9;
        }
      });
      G.ui.leveled(c.lvl, pointsFor(c) - (c.nodes.length - 1), this);
      G.game.save();
    }
  }

  update(dt) {
    const w0 = Math.sin(this.walk);
    this.live(dt);
    if (this.dead) return;
    motion(this, dt, 'hero');
    if (this.run > 0.2 && !(this.rollT > 0) && w0 * Math.sin(this.walk) < 0) G.audio.step_(R.range(0.8, 1.2));
  }
  live(dt) {
    const i = this.input,
      s = this.sheet;
    this.clock += dt;
    this.flash = damp(this.flash, 0, 10, dt);
    if (this.dead) {
      this.dead = Math.min(1, this.dead + dt * 1.1);
      this.run = 0;
      return;
    }
    for (const k in this.cds) if (this.cds[k] > 0) this.cds[k] -= dt;
    for (const k in this.buffs) if ((this.buffs[k] -= dt) <= 0) delete this.buffs[k];
    for (const k of ['ghost', 'lock', 'rollCd', 'missCd', 'veil', 'again', 'chill', 'rootAt', 'safe', 'fromDodge'])
      if (this[k] > 0) this[k] = Math.max(0, this[k] - dt);
    if (this.boostT > 0 && (this.boostT -= dt) <= 0) this.boost = 1;
    if (!(this.ghost > 0)) this.dodged = false;
    // Breath for two rolls. It comes back while you do not roll.
    if (!(this.rollT > 0)) this.rolls = Math.min(2, this.rolls + dt / 1.3);
    this.hp = Math.min(s.life, this.hp + (s.regen + (G.world.type === 'camp' ? s.life * 0.1 : 0)) * dt);
    this.mana = Math.min(s.mana, this.mana + s.manaR * dt);
    if (this.heals > 0) {
      const h = Math.min(this.heals, s.life * 0.12 * dt);
      this.heals -= h;
      this.hp = Math.min(s.life, this.hp + h);
    }
    if (this.fills > 0) {
      const h = Math.min(this.fills, s.mana * 0.16 * dt);
      this.fills -= h;
      this.mana = Math.min(s.mana, this.mana + h);
    }
    if ((this.wardT = (this.wardT || 0) - dt) <= 0 && this.ward < s.ward) this.ward = Math.min(s.ward, this.ward + s.ward * 0.22 * dt);
    let mx = i.mx,
      mz = i.mz,
      v = s.move * (this.chill > 0 ? 0.75 : 1) * (this.rite ? 1.15 : 1);
    const m = Math.hypot(mx, mz),
      x0 = this.x,
      z0 = this.z;
    if (m > 1) {
      mx /= m;
      mz /= m;
    }
    if (this.dash) {
      const d = this.dash;
      this.x += Math.sin(d.rot) * d.v * dt;
      this.z += Math.cos(d.rot) * d.v * dt;
      this.rot = d.rot;
      d.step?.();
      if ((d.t -= dt) <= 0) {
        this.dash = null;
        d.end?.();
      }
    } else if (this.rollT > 0) {
      this.rollT -= dt;
      const u = 1 - this.rollT / 0.4,
        q = (this.far ? 19 : 12.5) * (1.25 - u * 0.65);
      this.x += Math.sin(this.rollRot) * q * dt;
      this.z += Math.cos(this.rollRot) * q * dt;
      this.rot = this.rollRot;
      this.rollK = clamp(u);
      if (this.far)
        for (const f of foesIn(this.x, this.z, 1))
          if (!this.seen.has(f)) {
            this.seen.add(f);
            hurt(f, roll(0.6, 'phys'), 'phys', { kb: 9, stun: 3 });
          }
      if (this.rollT <= 0) this.rollK = 0;
    } else if (!(this.lock > 0)) {
      if (this.now) v *= this.now.s.cost && this.now.s.time > 0.7 ? 0.2 : 0.5;
      const vx = mx * v,
        vz = mz * v;
      this.vx = damp(this.vx, vx, 16, dt);
      this.vz = damp(this.vz, vz, 16, dt);
      this.x += this.vx * dt;
      this.z += this.vz * dt;
      const sp = Math.hypot(this.vx, this.vz),
        go = Math.atan2(this.vx, this.vz);
      if (this.now) this.rot = dampAng(this.rot, Math.atan2(i.aim.x - this.x, i.aim.z - this.z), 14, dt);
      else if (sp > 0.4) this.rot = dampAng(this.rot, go, 13, dt);
      else this.rot = dampAng(this.rot, Math.atan2(i.aim.x - this.x, i.aim.z - this.z), 5, dt);
    }
    if (this.px || this.pz) {
      this.x += this.px * dt;
      this.z += this.pz * dt;
      const f = Math.exp(-8 * dt);
      this.px *= f;
      this.pz *= f;
      if (Math.abs(this.px) + Math.abs(this.pz) < 0.2) this.px = this.pz = 0;
    }
    if (!this.sky) G.world.collide(this);
    if (this.dash || this.rollT > 0) {
      this.vx = (this.x - x0) / dt;
      this.vz = (this.z - z0) / dt;
    }
    for (const f of G.near)
      if (!this.dash && !(this.ghost > 0) && !f.away) {
        const d = dist(this, f),
          q = this.r + f.r * 0.85;
        if (d < q && d > 0.01) {
          const k = (q - d) * (f.heavy ? 1 : 0.5);
          this.x += ((this.x - f.x) / d) * k;
          this.z += ((this.z - f.z) / d) * k;
        }
      }
    if (!this.sky) G.world.collide(this);
    const n = this.now;
    if (n) {
      n.t += dt;
      const h = n.s.hit * n.len;
      this.act = { n: n.n, t: n.t < h ? (0.5 * n.t) / h : 0.5 + (0.5 * (n.t - h)) / (n.len - h) };
      if (!n.did && n.t >= h) {
        n.did = true;
        const a = this.aimFor(n.s);
        if (Math.hypot(a.x - this.x, a.z - this.z) > 0.05) this.rot = Math.atan2(this.input.aim.x - this.x, this.input.aim.z - this.z);
        if (!n.s.cost) this.swing = { t: G.time };
        n.s.fire(this, a);
        if (!n.s.cost && s.f.has('z:stalker') && R() < 0.5)
          after(0.13, () => {
            if (this.dead) return;
            G.fx.star(this.x, 1.5, this.z, 'light', 0.8);
            n.s.fire(this, this.aimFor(n.s));
          });
        if (this.echo && n.s.cost) {
          this.echo = false;
          after(0.38, () => {
            if (!this.dead) {
              G.fx.star(this.x, 1.8, this.z, 'poison', 1.4);
              n.s.fire(this, this.aimFor(n.s));
            }
          });
        }
      }
      if (this.now && n.t >= n.len) {
        this.now = null;
        this.act = null;
      }
    }
    if (this.rite) {
      const q = this.rite,
        low = s.life * 0.08;
      q.t += dt;
      if (G.world.type === 'camp') this.rite = null;
      else if (this.hp > low) this.hp = Math.max(low, this.hp - s.life * 0.07 * dt);
      G.gfx.light(this.x, 1.2, this.z, '#ff2030', 12, 5);
      if (R() < dt * 26) G.fx.flames(this.x, R.range(0.1, 1.5), this.z, 0.45, 1, 'red', 0.7, 2.2);
      if (R() < dt * 5) G.fx.spray(this.x, 1, this.z, R() * TAU, 'blood', 2, 2);
    }
    if (this.buffs.frenzy && R() < dt * this.frenzy * 2) G.fx.embers(this.x, 0.3, this.z, 0.5, 1, 'holy', 3);
    // Lasting rules from named items.
    if (s.f.has('burnaura')) {
      if (R() < dt * 12) G.fx.flames(this.x, 0.1, this.z, 2.4, 1, 'fire', 0.7, 1.4);
      if ((this.ba = (this.ba || 0) + dt) > 0.5) {
        this.ba = 0;
        for (const f of foesIn(this.x, this.z, 3.2)) hurt(f, roll(0.22, 'fire'), 'fire', { dot: true });
      }
    }
    if (s.f.has('orbitals')) {
      this.orbit += dt * 2.6;
      for (let q = 0; q < 3; q++) {
        const a = this.orbit + (q * TAU) / 3,
          x = this.x + Math.cos(a) * 2.7,
          z = this.z + Math.sin(a) * 2.7;
        G.rigs.add('gold', { x, y: 1.1, z, rot: 0, clock: 0, seed: 0, scale: 1.1 });
        G.fx.p.emit({ p: [x, 1.1, z], life: 0.3, s0: 0.24, s1: 0.03, c0: col('#ffc050', 2), k: GLOW });
        if ((G.frame + q) % 6 === 0) for (const f of foesIn(x, z, 0.8)) hurt(f, roll(0.28, 'fire'), 'fire', { kb: 0 });
      }
    }
    if (this.buffs.roar && R() < dt * 14) G.fx.flames(this.x, 1, this.z, 0.5, 1, 'fire', 0.6, 2);
    if (this.boost > 1 && R() < dt * 9)
      G.fx.bolt([this.x, 1.4, this.z], [this.x + R.range(-1, 1), R.range(0.2, 2.2), this.z + R.range(-1, 1)], { w: 0.05, life: 0.1 });
  }
  draw() {
    this.ice = damp(this.ice || 0, this.chill > 0 ? 0.35 : 0, 8, 0.016);
    this.aura = this.shell ? 1 : this.rite ? 0.6 : this.buffs.roar ? 0.5 : this.ghost > 0 && this.dodged ? 0.2 : 0;
    if (this.y > 22) return;
    G.rigs.add('me' + this.seat, {
      ...this,
      act: this.act && this.act.n === 'roll' ? null : this.act,
      roll: this.rollT > 0 ? this.rollK : 0,
      dead: this.dead ? this.dead : 0,
    });
    // One lantern throws the shadows and the wide light. Friends carry a smaller one.
    if (this.seat) {
      // Lights next to each other do not add up.
      const near = Math.min(...G.players.filter((p) => p.seat < this.seat).map((p) => dist(p, this)));
      G.gfx.light(this.x + 0.3, 2.3 + this.y, this.z + 0.3, '#ffb060', (this.dead ? 12 : 46) * clamp(near / 7, 0.05), 11);
      return;
    }
    G.gfx.lantern.position.set(this.x + 0.3, 2.3 + this.y, this.z + 0.3);
    G.gfx.lantern.intensity = (G.gfx.lanternI || 40) * (1 + (G.gfx.dark || 0) * 0.35) * (1 + Math.sin(this.clock * 11) * 0.03);
  }
}
export { blast, foeDmg, inCone };
