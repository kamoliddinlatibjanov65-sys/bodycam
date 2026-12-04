// ---------------------------------------------------------------
// match.js  -  team deathmatch rules: scoring, timer, respawns, kill events
// ---------------------------------------------------------------
import { CFG } from './config.js';
import { WeaponState } from './weapons.js';

export class Match {
  constructor(ctx) {
    this.ctx = ctx;
    this.score = [0, 0];
    this.timeLeft = CFG.match.timeLimit;
    this.state = 'playing';
    this.winner = null;
    this.handlers = {};
    this.mode = 'tdm';
    this.wave = 0; this.intermission = 0; this.champ = null;
  }

  get mcfg() { return CFG.modes[this.mode]; }
  // one line for the HUD
  status(player) {
    const c = this.mcfg;
    if (this.mode === 'gungame') {
      const l = Math.min(player.level || 0, c.ladder.length - 1);
      return `GUN GAME · LEVEL ${l + 1}/${c.ladder.length} · ${CFG.weapons[c.ladder[l]].name}`;
    }
    if (this.mode === 'laststand') {
      const red = this.ctx.actors.filter((a) => a.team === 1 && a.alive).length;
      return this.intermission > 0 ? `WAVE ${this.wave} CLEARED · NEXT IN ${Math.ceil(this.intermission)}` : `LAST STAND · WAVE ${this.wave}/${c.maxWave} · ${red} HOSTILES`;
    }
    return this.mode === 'hardcore' ? 'HARDCORE' : '';
  }
  endText() {
    if (this.mode === 'gungame') return this.champ ? `${this.champ.isPlayer ? 'YOU' : this.champ.name} FINISHED THE LADDER` : 'TIME UP';
    if (this.mode === 'laststand') return this.winner === 0 ? `ALL ${this.mcfg.maxWave} WAVES SURVIVED` : `OVERRUN ON WAVE ${this.wave}`;
    return `BLUE ${this.score[0]}  —  ${this.score[1]} RED`;
  }

  // mode-specific loadout after (re)spawning
  equip(a) {
    if (this.mode !== 'gungame') return;
    const L = this.mcfg.ladder, id = L[Math.min(a.level || 0, L.length - 1)];
    if (a.isPlayer) a.giveLadder(id);
    else a.weapon = new WeaponState(id === 'knife' ? 'pistol' : id, true);
  }
  spawn(a) { a.respawn(this.spawnPoint(a.team)); this.equip(a); }

  on(evt, fn) { (this.handlers[evt] ||= []).push(fn); }
  emit(evt, data) { (this.handlers[evt] || []).forEach((f) => f(data)); }

  // pick the spawn furthest from living enemies (with a little randomness)
  spawnPoint(team) {
    const list = this.ctx.world.spawns[team];
    const enemies = this.ctx.actors.filter((a) => a.alive && a.team !== team);
    let best = list[0], bestScore = -Infinity;
    for (const s of list) {
      let m = 1e9;
      for (const e of enemies) m = Math.min(m, Math.hypot(e.pos.x - s.x, e.pos.z - s.z));
      const sc = Math.min(m, 80) + Math.random() * 12;
      if (sc > bestScore) { bestScore = sc; best = s; }
    }
    return best;
  }

  start() {
    this.mode = this.ctx.mode?.id && CFG.modes[this.ctx.mode.id] ? this.ctx.mode.id : 'tdm';
    this.wave = 0; this.intermission = 0; this.champ = null;
    for (const a of this.ctx.actors) a.level = 0;
    if (this.mode === 'laststand') {
      this.timeLeft = 0;   // counts up
      for (const a of this.ctx.actors) if (a.team === 0) this.spawn(a);
      this.nextWave();
      return;
    }
    for (const a of this.ctx.actors) this.spawn(a);
  }

  // last stand: bring everyone back, resupply, send in the next wave
  nextWave() {
    const c = this.mcfg, acts = this.ctx.actors;
    this.wave++;
    this.intermission = 0;
    for (const a of acts) {
      if (a.team !== 0) continue;
      if (!a.alive) this.spawn(a);
      else if (a.isPlayer) a.resupply(); else { a.health = CFG.bot.health; a.weapon.refill(); }
    }
    const reds = acts.filter((a) => a.team === 1);
    const n = Math.min(reds.length, 2 + this.wave);
    reds.forEach((a, i) => {
      if (i < n) {
        this.spawn(a);
        a.health = CFG.bot.health * (1 + 0.12 * (this.wave - 1));
        a.aimMul = Math.max(0.55, 1 - 0.06 * (this.wave - 1));
        if (this.wave >= 3) a.nades = Math.max(a.nades, 1 + (this.wave >= 6 ? 1 : 0));
      } else { a.alive = false; a.spawned = false; a.respawnAt = Infinity; }
    });
    this.emit('wave', { wave: this.wave });
  }

  damage(target, dmg, shooter, head, weapon) {
    if (!target.alive || this.state !== 'playing') return;
    if (shooter?.isPlayer && shooter.stats) {
      shooter.stats.damage += Math.min(dmg, Math.max(0, target.health));
      if (shooter.lastHitShot !== shooter.shotId) { shooter.lastHitShot = shooter.shotId; shooter.stats.hitShots++; }
    }
    dmg *= this.mcfg.dmgMult || 1;
    target.health -= dmg;
    target.flinch = 1;   // bot model jerks when hit
    target.lastDamageTime = this.ctx.time;
    target.onHit?.(dmg, shooter, head);
    const killed = target.health <= 0;
    if (shooter?.isPlayer) this.emit('hit', { head, kill: killed });
    if (killed) this.kill(target, shooter, head, weapon);
  }

  kill(victim, killer, head, weapon) {
    victim.health = 0;
    victim.alive = false;
    victim.deaths++;
    victim.die?.(killer, head, weapon);
    victim.respawnAt = this.mode === 'laststand' ? Infinity : this.ctx.time + (victim.isPlayer ? CFG.match.playerRespawnDelay : CFG.match.respawnDelay);
    victim.streak = 0;
    if (killer && killer !== victim) {
      killer.kills++;
      killer.streak = (killer.streak || 0) + 1;
      killer.bestStreak = Math.max(killer.bestStreak || 0, killer.streak);
      if (head) killer.headshots = (killer.headshots || 0) + 1;
      this.score[killer.team]++;
      if (this.mode === 'gungame') {
        if ((weapon === CFG.weapons.knife.name || weapon === CFG.weapons.balisong.name) && victim.level > 0) { victim.level--; }   // humiliation: knifed = demoted
        killer.level = (killer.level || 0) + 1;
        if (killer.level >= this.mcfg.ladder.length) { this.champ = killer; this.finish(killer.team); }
        else { this.equip(killer); this.emit('level', { actor: killer }); }
      }
    }
    this.emit('kill', { killer, victim, head, weapon });
    this.checkEnd();
  }

  finish(winner) {
    if (this.state !== 'playing') return;
    this.state = 'ended';
    this.winner = winner;
    this.emit('end', { winner });
  }

  checkEnd() {
    if (this.state !== 'playing') return;
    if (this.mode === 'laststand') {
      const acts = this.ctx.actors;
      if (!acts.some((a) => a.team === 0 && a.alive)) this.finish(1);
      return;
    }
    if (this.mode === 'gungame') {
      if (this.timeLeft <= 0) {
        let top = null;
        for (const a of this.ctx.actors) if (!top || (a.level || 0) > (top.level || 0)) top = a;
        this.champ = top; this.finish(top.team);
      }
      return;
    }
    const lim = this.mcfg.killLimit || CFG.match.killLimit;
    if (this.score[0] >= lim || this.score[1] >= lim || this.timeLeft <= 0) {
      this.finish(this.score[0] === this.score[1] ? -1 : (this.score[0] > this.score[1] ? 0 : 1));
    }
  }

  update(dt) {
    if (this.state !== 'playing') return;
    if (this.mode === 'laststand') {
      this.timeLeft += dt;
      this.checkEnd();
      if (this.state !== 'playing') return;
      const redAlive = this.ctx.actors.some((a) => a.team === 1 && a.alive);
      if (!redAlive && this.intermission <= 0) {
        if (this.wave >= this.mcfg.maxWave) { this.finish(0); return; }
        this.intermission = this.mcfg.intermission;
        this.emit('clear', { wave: this.wave });
      }
      if (this.intermission > 0) { this.intermission -= dt; if (this.intermission <= 0) this.nextWave(); }
      return;
    }
    this.timeLeft -= dt;
    this.checkEnd();
    for (const a of this.ctx.actors) {
      if (!a.alive && this.ctx.time >= a.respawnAt) this.spawn(a);
    }
  }
}
