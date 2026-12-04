// ---------------------------------------------------------------
// bots.js  -  AI soldier logic (no rendering here, see botview.js)
// States: patrol -> (hear/see enemy) -> chase/combat -> patrol
// ---------------------------------------------------------------
import { CFG } from './config.js';
import { WeaponState } from './weapons.js';
import { fire, losClear } from './combat.js';
import { smokeBlocks } from './grenades.js';
import { resolveCircle, angleDiff, rand, randInt, damp, pick } from './utils.js';

const DIFF = {
  easy:   { aim: 1.8, react: 1.6, pause: 1.4 },
  normal: { aim: 1.0, react: 1.0, pause: 1.0 },
  hard:   { aim: 0.55, react: 0.65, pause: 0.7 },
};

// loadout pool (weighted by repetition) and the range each weapon wants to fight at
const BOT_GUNS = ['rifle', 'rifle', 'ak', 'ak', 'smg', 'smg', 'shotgun', 'dmr', 'lmg', 'pistol', 'revolver', 'deagle'];
const FAR = { rifle: 30, ak: 30, lmg: 32, smg: 20, shotgun: 12, dmr: 45, pistol: 20, revolver: 22, deagle: 24 };

export class Bot {
  constructor(team, name, ctx) {
    this.isPlayer = false;
    this.team = team;
    this.name = name;
    this.ctx = ctx;
    this.pos = { x: 0, y: 0, z: 0 };
    this.vel = { x: 0, z: 0 };
    this.yaw = 0;
    this.height = 1.75;
    this.radius = CFG.bot.radius;
    this.alive = false;
    this.spawned = false;
    this.health = CFG.bot.health;
    this.kills = 0;
    this.deaths = 0;
    this.respawnAt = 0;
    this.lastShotTime = -99;
    this.lastShotPos = null;
    this.lastDamageTime = -99;
    this.deathT = 0;
    this.weapon = new WeaponState(pick(BOT_GUNS), true);
    this.deathInfo = { rel: 0, head: false, variant: 'normal', dir: null };
    this.resetAI();
  }

  resetAI() {
    this.state = 'patrol';
    this.target = null;
    this.canSee = false;
    this.lastSeen = null;
    this.lastSeenT = -99;
    this.path = null;
    this.pathIdx = 0;
    this.pathGoal = null;
    this.repathT = 0;
    this.perceiveT = Math.random() * 0.2;
    this.react = 0;
    this.burst = 0;
    this.burstPause = 0;
    this.strafe = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = 0;
    this.patrolGoal = null;
    this.idleT = 0;
    this.stuckT = 0;
    this.stuckPos = { x: this.pos.x, z: this.pos.z };
    this.speedNow = 0;
    this.blindT = 0;
    this.nades = Math.random() < 0.6 ? 1 : 2;
    this.nadeCd = rand(6, 14);
    this.callCd = 0;
    this.wasSeeing = false;
    this.reloadCalled = false;
  }

  // team radio (only the player's own team is heard)
  say(text, cd = 3) {
    if (this.callCd > 0) return;
    this.callCd = cd;
    this.ctx.callout?.(this, text);
  }

  static compass(dx, dz) {
    const a = Math.atan2(dx, -dz);          // 0 = north (-z), clockwise
    const n = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
    return n[(Math.round(a / (Math.PI / 4)) + 8) % 8];
  }

  // tell nearby teammates where the enemy is
  shareIntel(tp) {
    for (const a of this.ctx.actors) {
      if (a === this || !a.alive || a.team !== this.team || a.isPlayer || a.canSee) continue;
      if (Math.hypot(a.pos.x - this.pos.x, a.pos.z - this.pos.z) > 45) continue;
      if (this.ctx.time - a.lastSeenT < 3) continue;
      a.lastSeen = { x: tp.x, z: tp.z }; a.lastSeenT = this.ctx.time - 2;
      a.state = 'chase'; a.path = null;
    }
  }

  // lob a grenade at a world point (arc speed from distance; 45 degrees)
  lob(tx, tz, type) {
    const ctx = this.ctx, e = this.eye;
    const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz) || 1;
    const v = Math.min(19, Math.sqrt(d * 9.8) * 1.08);
    const c = Math.SQRT1_2;
    this.nades--;
    this.yaw = Math.atan2(-dx, -dz);
    this.kick = 0.5;
    ctx.grenades?.throwGrenade(this, type, { x: e.x + (dx / d) * 0.5, y: e.y, z: e.z + (dz / d) * 0.5 },
      { x: (dx / d) * v * c, y: v * c, z: (dz / d) * v * c });
    this.say(type === 'frag' ? 'Frag out!' : 'Flashbang out!', 6);
  }

  get eye() { return { x: this.pos.x, y: this.pos.y + this.height - 0.15, z: this.pos.z }; }

  respawn(sp) {
    this.pos.x = sp.x; this.pos.z = sp.z; this.pos.y = 0;
    this.vel.x = this.vel.z = 0;
    this.yaw = sp.yaw;
    this.health = CFG.bot.health;
    this.alive = true;
    this.spawned = true;
    this.deathT = 0;
    this.weapon = new WeaponState(pick(BOT_GUNS), true); // new random loadout every life
    this.resetAI();
    this.aimMul = 1;
  }

  // Remember where the killing shot came from so the death animation can react to it.
  die(killer, head) {
    this.alive = false;
    this.deathT = 0;
    let rel = 0, dir = null;
    if (killer && killer !== this) {
      const dx = killer.pos.x - this.pos.x, dz = killer.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      rel = angleDiff(this.yaw, Math.atan2(-dx, -dz)); // >0: shooter is on our left
      dir = { x: -dx / d, z: -dz / d };               // direction the body is knocked
    }
    this.deathInfo = { rel, head: !!head, variant: Math.random() < 0.28 ? 'crumple' : 'normal', dir };
  }

  onHit(dmg, shooter) {
    if (shooter && shooter.alive && shooter.team !== this.team) {
      this.lastSeen = { x: shooter.pos.x, z: shooter.pos.z };
      this.lastSeenT = this.ctx.time;
      if (!this.canSee) { this.state = 'chase'; this.path = null; }
    }
  }

  turnToward(want, dt, rate) {
    const d = angleDiff(this.yaw, want);
    const step = Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    this.yaw += step;
  }

  perceive(diff) {
    const ctx = this.ctx, T = ctx.time, eye = this.eye;
    if (this.blindT > 0) { this.canSee = false; return; }
    let best = null, bd = Infinity;
    for (const a of ctx.actors) {
      if (!a.alive || a.team === this.team) continue;
      const dx = a.pos.x - this.pos.x, dz = a.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > CFG.bot.sightRange || d >= bd) continue;
      const ang = Math.abs(angleDiff(this.yaw, Math.atan2(-dx, -dz)));
      if (ang > (CFG.bot.fovDeg * Math.PI) / 360 && d > 5) continue;
      const tp = { x: a.pos.x, y: a.pos.y + a.height * 0.7, z: a.pos.z };
      if (!losClear(ctx.world.boxes, eye, tp)) continue;
      if (smokeBlocks(ctx.smokes, eye, tp)) continue;
      best = a; bd = d;
      if (a.isPlayer) a.seenAt = T;   // anyone with eyes on you means you are not hidden
    }
    if (best) {
      if (!this.wasSeeing) {
        this.say(`Contact! ${Bot.compass(best.pos.x - this.pos.x, best.pos.z - this.pos.z)}, ${Math.round(bd)} metres`, 5);
        this.shareIntel(best.pos);
      }
      if (this.target !== best || !this.canSee) this.react = CFG.bot.reactionTime * diff.react * rand(0.7, 1.3);
      this.target = best;
      this.canSee = true;
      this.lastSeen = { x: best.pos.x, z: best.pos.z };
      this.lastSeenT = T;
      this.state = 'combat';
      return;
    }
    this.canSee = false;
    // hearing: investigate recent gunfire
    for (const a of ctx.actors) {
      if (!a.alive || a.team === this.team || !a.lastShotPos || T - a.lastShotTime > 0.5) continue;
      if (Math.hypot(a.lastShotPos.x - this.pos.x, a.lastShotPos.z - this.pos.z) > CFG.bot.hearingRange) continue;
      if (T - this.lastSeenT > 1.5) {
        this.lastSeen = { x: a.lastShotPos.x, z: a.lastShotPos.z };
        this.lastSeenT = T;
        this.state = 'chase';
        this.path = null;
      }
      break;
    }
  }

  // returns desired unit move vector toward goal using A*, or null when arrived
  follow(goal, dt) {
    const nav = this.ctx.nav;
    this.repathT -= dt;
    const goalMoved = !this.pathGoal || Math.hypot(goal.x - this.pathGoal.x, goal.z - this.pathGoal.z) > 6;
    if (!this.path || this.repathT <= 0 || goalMoved) {
      this.path = nav.findPath(this.pos.x, this.pos.z, goal.x, goal.z);
      this.pathIdx = 0;
      this.pathGoal = { x: goal.x, z: goal.z };
      this.repathT = rand(1.2, 2.2);
      if (!this.path) return null;
    }
    let wp = this.path[this.pathIdx];
    while (wp && Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z) < 0.8) wp = this.path[++this.pathIdx];
    if (!wp) { this.path = null; return null; }
    const dx = wp.x - this.pos.x, dz = wp.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
    return { x: dx / d, z: dz / d };
  }

  update(dt) {
    if (!this.alive) { this.deathT += dt; return; }
    const ctx = this.ctx, T = ctx.time;
    const diff = DIFF[ctx.difficulty] || DIFF.normal;
    this.weapon.update(dt);
    this.callCd -= dt; this.nadeCd -= dt;
    if (this.blindT > 0) { this.blindT -= dt; this.canSee = false; }
    this.wasSeeing = this.canSee;
    if (this.weapon.reloading && !this.reloadCalled) { this.reloadCalled = true; if (Math.random() < 0.5) this.say('Reloading!', 5); }
    if (!this.weapon.reloading) this.reloadCalled = false;

    this.perceiveT -= dt;
    if (this.perceiveT <= 0) { this.perceiveT = 0.12 + Math.random() * 0.08; this.perceive(diff); }

    let move = null;
    let speed = CFG.bot.speed;

    if (this.canSee && this.target && this.target.alive) {
      // ---------- COMBAT ----------
      const t = this.target;
      const dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      const want = Math.atan2(-dx, -dz);
      this.turnToward(want, dt, 7);
      this.react -= dt;

      if (dist > FAR[this.weapon.id]) {
        move = this.follow({ x: t.pos.x, z: t.pos.z }, dt);
        speed = CFG.bot.runSpeed;
      } else {
        this.strafeT -= dt;
        if (this.strafeT <= 0) { this.strafe = Math.random() < 0.5 ? -1 : 1; this.strafeT = rand(0.6, 1.8); }
        const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
        const fwd = dist < 9 ? -0.5 : dist > 20 ? 0.4 : 0;
        const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
        move = { x: rx * this.strafe * 0.7 + fx * fwd, z: rz * this.strafe * 0.7 + fz * fwd };
        speed = CFG.bot.speed * 0.8;
      }

      // grenades: flush the enemy out from mid range
      if (this.nades > 0 && this.nadeCd <= 0 && dist > 9 && dist < 26 && this.react <= 0.2) {
        this.nadeCd = rand(10, 18);
        if (Math.random() < 0.35) this.lob(t.pos.x, t.pos.z, Math.random() < 0.7 ? 'frag' : 'flash');
      }

      // shooting
      const w = this.weapon;
      if (this.burstPause > 0) this.burstPause -= dt;
      else if (this.react <= 0 && Math.abs(angleDiff(this.yaw, want)) < 0.15 && dist < w.cfg.range * 0.75) {
        if (w.mag <= 0) w.startReload();
        else if (w.canFire()) {
          if (this.burst <= 0) {
            this.burst = (w.id === 'rifle' || w.id === 'smg' || w.id === 'ak' || w.id === 'lmg') ? randInt(CFG.bot.burstMin, CFG.bot.burstMax) : randInt(1, 2);
          }
          const eye = this.eye;
          const tp = { x: t.pos.x, y: t.pos.y + t.height * rand(0.55, 0.9), z: t.pos.z };
          let ax = tp.x - eye.x, ay = tp.y - eye.y, az = tp.z - eye.z;
          const al = Math.hypot(ax, ay, az) || 1;
          ax /= al; ay /= al; az /= al;
          const moving = Math.hypot(this.vel.x, this.vel.z) > 1;
          let spread = (CFG.bot.aimError + (moving ? CFG.bot.aimErrorMoving : 0)) * diff.aim * (this.aimMul || 1);
          if (w.cfg.pellets > 1) spread = Math.max(spread, w.cfg.spread); // shotgun pattern
          const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
          const muzzle = { x: eye.x + ax * 0.6 + rx * 0.18, y: eye.y - 0.15 + ay * 0.6, z: eye.z + az * 0.6 + rz * 0.18 };
          fire(ctx, this, eye, { x: ax, y: ay, z: az }, w.cfg, spread, muzzle);
          w.fired();
          this.kick = 1;   // visual recoil for the bot model
          this.aimPitch = Math.atan2(ay, Math.hypot(ax, az));
          if (--this.burst <= 0) this.burstPause = rand(0.3, 0.9) * diff.pause;
        }
      }
    } else {
      // ---------- CHASE / PATROL ----------
      if (this.weapon.mag < 12) this.weapon.startReload();
      let goal = null;
      if (this.state === 'chase' && this.lastSeen && T - this.lastSeenT < 9) {
        goal = this.lastSeen;
        if (Math.hypot(goal.x - this.pos.x, goal.z - this.pos.z) < 3) {
          this.state = 'patrol'; this.lastSeen = null; goal = null; this.idleT = rand(0.5, 1.5);
        }
        speed = CFG.bot.runSpeed;
      } else {
        this.state = 'patrol';
      }
      if (!goal) {
        if (this.idleT > 0) {
          this.idleT -= dt;
          this.yaw += Math.sin(T * 1.3 + this.pos.x) * dt * 0.8; // look around
        } else {
          if (!this.patrolGoal || Math.hypot(this.patrolGoal.x - this.pos.x, this.patrolGoal.z - this.pos.z) < 2.5) {
            this.patrolGoal = pick(ctx.world.waypoints);
            this.idleT = Math.random() < 0.4 ? rand(0.5, 2) : 0;
            this.path = null;
          }
          goal = this.patrolGoal;
        }
      }
      if (goal) {
        move = this.follow(goal, dt);
        if (!move) { this.patrolGoal = null; this.idleT = 0.2; }
        else this.turnToward(Math.atan2(-move.x, -move.z), dt, 5);
      }
    }

    if (this.blindT > 0) {   // blinded: stumbles around, can't aim
      speed *= 0.4;
      if (!move) move = { x: Math.sin(T * 3 + this.pos.x), z: Math.cos(T * 2.3 + this.pos.z) };
      this.yaw += Math.sin(T * 5) * dt * 2;
    }

    // ---------- movement ----------
    const wx = move ? move.x * speed : 0, wz = move ? move.z * speed : 0;
    this.vel.x = damp(this.vel.x, wx, 9, dt);
    this.vel.z = damp(this.vel.z, wz, 9, dt);
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    resolveCircle(this.pos, this.radius, ctx.world.boxes, 0, this.height);
    for (const a of ctx.actors) {
      if (a === this || !a.alive) continue;
      const dx = this.pos.x - a.pos.x, dz = this.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.75 && d > 1e-4) {
        const push = (0.75 - d) * 0.5;
        this.pos.x += (dx / d) * push;
        this.pos.z += (dz / d) * push;
      }
    }
    this.speedNow = Math.hypot(this.vel.x, this.vel.z);

    // stuck detection
    this.stuckT += dt;
    if (this.stuckT > 1.2) {
      const moved = Math.hypot(this.pos.x - this.stuckPos.x, this.pos.z - this.stuckPos.z);
      if (move && moved < 0.35) {
        this.path = null; this.patrolGoal = null; this.strafe = -this.strafe;
        if (this.state === 'chase') this.state = 'patrol';
      }
      this.stuckT = 0;
      this.stuckPos = { x: this.pos.x, z: this.pos.z };
    }
  }
}
