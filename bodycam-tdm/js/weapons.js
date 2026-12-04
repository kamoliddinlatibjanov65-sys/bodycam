// ---------------------------------------------------------------
// weapons.js  -  ammo / fire-rate / reload state (shared by player + bots)
// Supports normal magazine reloads and shell-by-shell tube reloads (shotgun).
// ---------------------------------------------------------------
import { CFG } from './config.js';

export class WeaponState {
  constructor(id, infinite = false) {
    this.id = id;
    this.cfg = CFG.weapons[id];
    this.infinite = infinite;
    this.refill();
  }

  // rebuild this weapon's stats with attachments applied (see CFG.attachments)
  applyAttachments(list) {
    let cfg = { ...CFG.weapons[this.id] };
    this.att = [];
    for (const k of list) {
      const a = CFG.attachments[k];
      if (!a || (a.guns && !a.guns.includes(this.id))) continue;
      this.att.push(k);
      cfg = a.mods(cfg);
    }
    this.cfg = cfg;
    this.refill();
  }

  refill() {
    this.mag = this.cfg.mag;
    this.reserve = this.infinite ? Infinity : this.cfg.reserve;
    this.cooldown = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.reloadTotal = 1;
    this.shellTime = this.cfg.shellTime || 0;
    this.spreadAdd = 0;
  }

  get interval() { return 60 / this.cfg.rpm; }
  // tube reloads have no clear start/end for the animation, so hold the "loading" pose
  get reloadProgress() {
    if (!this.reloading) return 0;
    return this.cfg.perShell ? 0.5 : 1 - this.reloadT / this.reloadTotal;
  }
  canFire() { return !this.reloading && this.cooldown <= 0 && this.mag > 0; }

  fired() {
    if (!this.cfg.melee) this.mag--;
    this.cooldown = this.interval;
  }

  // timeMult > 1 makes the reload slower (stress)
  startReload(timeMult = 1) {
    if (this.reloading || this.mag >= this.cfg.mag || this.reserve <= 0) return false;
    this.reloading = true;
    if (this.cfg.perShell) {
      this.shellTime = this.cfg.shellTime * timeMult;
      this.reloadT = this.shellTime;
      this.reloadTotal = this.reloadT;
    } else {
      this.reloadT = this.cfg.reload * timeMult;
      this.reloadTotal = this.reloadT;
    }
    return true;
  }

  // a fumbled magazine: adds time to the reload in progress
  addDelay(sec) {
    if (!this.reloading) return;
    this.reloadT += sec;
    this.reloadTotal += sec;
  }

  cancelReload() { this.reloading = false; this.reloadT = 0; }

  update(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.spreadAdd = Math.max(0, this.spreadAdd - dt * 0.05);
    if (!this.reloading) return;
    this.reloadT -= dt;
    if (this.reloadT > 0) return;

    if (this.cfg.perShell) {
      if (this.reserve > 0 && this.mag < this.cfg.mag) {
        this.mag++;
        if (!this.infinite) this.reserve--;
        this.reloadT = this.shellTime;
      }
      if (this.mag >= this.cfg.mag || this.reserve <= 0) { this.reloading = false; this.reloadT = 0; }
    } else {
      const take = Math.min(this.cfg.mag - this.mag, this.reserve);
      this.mag += take;
      if (!this.infinite) this.reserve -= take;
      this.reloading = false;
      this.reloadT = 0;
    }
  }
}
