// ---------------------------------------------------------------
// player.js  -  input, movement, shooting, camera (bodycam mounted on chest)
// Distress system: getting hit (or being badly hurt) raises `distress` 0..1.
//   -> weapon + camera tremble, wider spread, slower / fumbled reloads,
//      tunnel vision, heartbeat and ragged breathing.
// ---------------------------------------------------------------
import * as THREE from 'three';
import { CFG, DEFAULT_BINDS, TEAM } from './config.js';
import { WeaponState } from './weapons.js';
import { fire, hitscan } from './combat.js';
import { resolveCircle, groundHeightAt, clamp, damp, rand, angleDiff } from './utils.js';
import { CAM_SIDE } from './viewmodel.js';

const P = CFG.player;
const lerp2 = (a, b, t) => a + (b - a) * t;

export class Player {
  constructor(camera, ctx, viewmodel, hud) {
    this.isPlayer = true;
    this.team = TEAM.BLUE;
    this.name = 'YOU';
    this.camera = camera;
    this.ctx = ctx;
    this.vm = viewmodel;
    this.hud = hud;

    this.pos = { x: 0, y: 0, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.radius = P.radius;
    this.curH = P.height;
    this.crouch = false;
    this.slideT = 0; this.slideCd = 0;
    this.onGround = true;
    this.alive = false;
    this.health = P.maxHealth;
    this.kills = 0;
    this.deaths = 0;
    this.respawnAt = 0;
    this.lastShotTime = -99;
    this.lastShotPos = null;
    this.lastDamageTime = -99;

    this.primary = 'rifle';
    this.weapons = [new WeaponState('rifle'), new WeaponState('pistol'), new WeaponState('knife', true)];
    this.prevSlot = 0;
    this.torchOn = false;
    this.slashSide = 1;
    this.cur = 0;

    this.keys = {};
    this.fireHeld = false;
    this.adsHeld = false;
    this.clicked = false;
    this.lookDX = 0; this.lookDY = 0;
    this.enabled = false;

    this.bobT = 0; this.stepAcc = 0;
    this.shake = 0;
    this.hurtVis = 0;
    this.distress = 0;      // what you feel right now (0..1), builds up gradually
    this.stats = { shots: 0, hitShots: 0, headshots: 0, damage: 0, bestStreak: 0 };
    this.shotId = 0; this.lastHitShot = -1;
    this.seenAt = -99;      // last time any enemy had line of sight to us
    this.lastShotAt = -99;
    this.concealed = false;
    this.stressTarget = 0;  // where distress is heading: hits raise it, calm lowers it
    this.glitch = 0;
    this.dGain = 0.6; this.dRise = 0.8;   // distress preset (default: mild)
    this.killer = null; this.killcam = false; this.stats0 = null;
    this.scoped = false;
    this.adsK = 0;
    this.deathT = 0;
    this.deathDir = null;
    this.fall = 'back';
    this.fallSide = 1;
    this.reloadPlan = null;
    this.lastMag = 0;
    this.turnLag = 0;
    this.camPos = new THREE.Vector3();
    this.tmp = new THREE.Vector3();
    this.view = 'right';
    this.side = 1;
    this.boltSnd = 0;
    // stage C: grenades, bleeding, attachments
    this.nades = { ...CFG.grenades.start };
    this.nadeType = 'frag';
    this.bandages = CFG.bleed.bandages;
    this.bleeding = false;
    this.act = null;            // { kind:'throw'|'bandage', t, total, released }
    this.attList = [];
    this.nvgOn = false;
    this.binds = { ...DEFAULT_BINDS };
    this.flashK = 0; this.flashHold = 0;
    this.suppressVis = 0;
  }

  get height() { return this.curH; }
  get weapon() { return this.weapons[this.cur]; }
  get eyeY() { return this.pos.y + this.curH - 0.1; } // head height (side-mounted cam or eyes)

  // 'right' / 'left' = bodycam on that side of the helmet (crosshair), 'fp' = true first person
  setView(v) {
    this.view = v;
    this.side = v === 'right' ? 1 : v === 'left' ? -1 : 0;
  }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  get sliding() { return this.slideT > 0; }

  // sprint + crouch: skid forward low to the ground, losing speed; jump or time ends it
  startSlide() {
    const sp = Math.max(this.speed, 7.0), k = sp / (this.speed || 1);
    this.vel.x *= k; this.vel.z *= k;
    this.slideT = 0.9; this.slideCd = 1.4;
    this.crouch = true;
    this.shake = Math.min(1, this.shake + 0.12);
    this.ctx.audio?.step(true);
  }

  // choose the sidearm (slot 2): M9 or the revolver
  setSidearm(id) {
    this.weapons[1] = new WeaponState(id);
    this.weapons[1].applyAttachments(this.attList);
    if (this.cur === 1) this.vm.setWeapon(id);
  }

  // choose the melee weapon (slot 3): karambit or balisong
  setKnife(id) {
    this.weapons[2] = new WeaponState(id, true);
    if (this.cur === 2) this.vm.setWeapon(id);
  }

  toggleTorch() {
    this.torchOn = !this.torchOn;
    this.vm.setTorch(this.torchOn);
    this.ctx.audio?.click('light');
  }

  // choose the primary weapon (slot 1); the sidearm is slot 2
  setPrimary(id) {
    this.primary = id;
    this.weapons[0] = new WeaponState(id);
    this.weapons[0].applyAttachments(this.attList);
    this.cur = 0;
    this.vm.setWeapon(id);
  }

  // attachments apply to primary + sidearm (only the ones that fit each gun)
  setAttachments(list) {
    this.attList = [...list];
    if (!this.attList.includes('nvg')) this.nvgOn = false;
    this.weapons[0].applyAttachments(this.attList);
    this.weapons[1].applyAttachments(this.attList);
    this.vm.setAttachments?.(this.weapons);
  }

  // gun game: the ladder gun replaces the primary slot
  giveLadder(id) {
    this.primary = id;
    this.weapons[0] = new WeaponState(id, !!CFG.weapons[id]?.melee);
    this.weapons[0].applyAttachments(this.attList);
    this.cur = 0;
    this.vm.setWeapon(id);
  }

  // last stand: between waves
  resupply() {
    this.health = P.maxHealth; this.bleeding = false;
    this.nades = { ...CFG.grenades.start }; this.bandages = CFG.bleed.bandages;
    this.stressTarget = Math.min(this.stressTarget, 0.3);
    for (const w of this.weapons) w.refill();
    this.ctx.audio?.click('in');
  }

  toggleNVG() {
    if (!this.alive) return;
    if (!this.attList.includes('nvg')) { this.hud?.message('NO NIGHT VISION · ADD IT IN LOADOUT', 1.5); return; }
    this.nvgOn = !this.nvgOn;
    this.ctx.audio?.click('in');
  }
  get thermalActive() { return this.alive && this.adsK > 0.6 && !!this.weapon.att?.includes('thermal'); }

  cycleNade() {
    const order = ['frag', 'flash', 'smoke'];
    for (let i = 1; i <= 3; i++) {
      const t = order[(order.indexOf(this.nadeType) + i) % 3];
      if (this.nades[t] > 0) { this.nadeType = t; this.ctx.audio?.click('in'); return; }
    }
  }

  // T: look the weapon over (knife flips). Cancelled by firing, aiming, sprinting, reloading.
  startInspect() {
    if (!this.alive || this.act || this.vm.swapT > 0 || this.weapon.reloading || this.scoped) return;
    this.act = { kind: 'inspect', t: 0, total: this.weapon.cfg.melee ? 2.4 : 3.0 };
    this.ctx.audio?.click('swish');
  }

  // G = frag, H = flash, J = smoke (one press, one throw)
  startThrow(type = 'frag') {
    if (this.act?.kind === 'inspect') this.act = null;
    if (!this.alive || this.act || this.vm.swapT > 0) return;
    if (this.nades[type] <= 0) { this.hud?.message(`NO ${type.toUpperCase()} LEFT`, 1); return; }
    this.nadeType = type;
    this.weapon.cancelReload();
    this.act = { kind: 'throw', t: 0, total: 0.62, released: false, type };
    this.ctx.audio?.click('out');
  }

  startBandage() {
    if (this.act?.kind === 'inspect') this.act = null;
    if (!this.alive || this.act || this.bandages <= 0) return;
    if (!this.bleeding && this.health >= P.maxHealth) return;
    this.weapon.cancelReload();
    const total = CFG.bleed.bandageTime * (1 + this.distress * 0.8);
    this.act = { kind: 'bandage', t: 0, total, fumbled: false };
    this.ctx.audio?.click('in');
  }

  onSuppress(dist) {
    this.suppressVis = Math.min(1, this.suppressVis + 0.35);
    this.shake = Math.min(1, this.shake + 0.12);
    this.stressTarget = Math.min(1, this.stressTarget + 0.025 * this.dGain * (1 - Math.min(1, dist / 2.4) * 0.5));
  }
  onBlast(k) {
    this.shake = Math.min(1, this.shake + 0.9 * k + 0.1);
    this.ctx.audio?.deafen(1.5 + 3.5 * k);
    this.stressTarget = Math.min(1, this.stressTarget + 0.18 * k * this.dGain);
  }
  onFlashed(k) {
    if (this.nvgOn) k = Math.min(1, k * 1.6);   // goggles amplify the flash
    this.flashK = Math.max(this.flashK, k);
    this.flashHold = Math.max(this.flashHold, 0.5 + 2.4 * k);
    this.ctx.audio?.deafen(1 + 4 * k);
    this.stressTarget = Math.min(1, this.stressTarget + 0.12 * k * this.dGain);
  }

  _doThrow(type) {
    const ctx = this.ctx, P2 = this.pitch, y = this.yaw;
    const fx = -Math.sin(y) * Math.cos(P2), fy = Math.sin(P2), fz = -Math.cos(y) * Math.cos(P2);
    const sp = CFG.grenades.throwSpeed;
    const o = this.camera.position;
    const pos = { x: o.x + fx * 0.45, y: o.y - 0.12 + fy * 0.45, z: o.z + fz * 0.45 };
    const vel = { x: fx * sp + this.vel.x * 0.6, y: fy * sp + 3.0, z: fz * sp + this.vel.z * 0.6 };
    this.nades[type]--;
    ctx.grenades?.throwGrenade(this, type, pos, vel);
    ctx.audio?.click('swish');
  }

  actionOf(code) {
    for (const a in this.binds) if (this.binds[a] === code) return a;
    return null;
  }
  down(a) { return !!this.keys[this.binds[a]]; }

  bind(el) {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      this.keys[e.code] = true;
      const act = this.actionOf(e.code);
      if (act === 'reload') this.reload();
      else if (act === 'slot1') this.switchTo(0);
      else if (act === 'slot2') this.switchTo(1);
      else if (act === 'slot3') this.switchTo(2);
      else if (act === 'torch') this.toggleTorch();
      else if (act === 'nadeFrag') this.startThrow('frag');
      else if (act === 'nadeFlash') this.startThrow('flash');
      else if (act === 'nadeSmoke') this.startThrow('smoke');
      else if (act === 'bandage') this.startBandage();
      else if (act === 'nvg') this.toggleNVG();
      else if (act === 'streak') this.ctx.streaks?.use();
      else if (act === 'inspect') this.startInspect();
      else if (act === 'knife') this.switchTo(this.cur === 2 ? this.prevSlot : 2);  // quick knife
      else if (act === 'crouch' || e.code === 'ControlLeft') {
        if (!this.crouch && this.onGround && this.slideT <= 0 && this.slideCd <= 0 && this.speed > P.sprintSpeed * 0.8 && this.down('forward')) this.startSlide();
        else if (this.slideT <= 0) this.crouch = !this.crouch;
      }
      else if (act === 'view') { // cycle: bodycam right -> bodycam left -> first person
        const order = ['right', 'left', 'fp'];
        this.setView(order[(order.indexOf(this.view) + 1) % 3]);
        this.onViewChange && this.onViewChange(this.view);
      }
      if (e.code === 'Tab') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 0) { this.fireHeld = true; this.clicked = true; }
      if (e.button === 2) this.adsHeld = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fireHeld = false;
      if (e.button === 2) this.adsHeld = false;
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', () => { if (this.enabled) this.switchTo(this.cur === 0 ? 1 : 0); });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled || !this.alive) return;
      // sensitivity scales with zoom so a 20 degree scope is still controllable
      const s = P.sensitivity * Math.max(0.2, this.camera.fov / P.fov);
      this.yaw -= e.movementX * s;
      this.pitch = clamp(this.pitch - e.movementY * s, -1.45, 1.45);
      this.lookDX += e.movementX;
      this.lookDY += e.movementY;
    });
  }

  releaseInput() {
    this.keys = {};
    this.fireHeld = this.adsHeld = false;
  }

  respawn(sp) {
    this.pos.x = sp.x; this.pos.z = sp.z; this.pos.y = 0;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.yaw = sp.yaw;
    this.pitch = 0;
    this.health = P.maxHealth;
    this.alive = true;
    this.crouch = false; this.slideT = 0; this.slideCd = 0;
    this.curH = P.height;
    this.hurtVis = 0;
    this.distress = 0;
    this.stressTarget = 0;
    this.deathT = 0;
    this.nvgOn = false;
    this.nades = { ...CFG.grenades.start }; this.nadeType = 'frag';
    this.bandages = CFG.bleed.bandages; this.bleeding = false; this.act = null;
    this.flashK = this.flashHold = 0; this.suppressVis = 0;
    this.ctx.audio?.deafT && (this.ctx.audio.deafT = 0);
    for (const w of this.weapons) w.refill();
    this.cur = 0;
    this.vm.setWeapon(this.weapon.id);
    this.vm.setVisible(true);
    this.camera.fov = P.fov;
    this.camera.updateProjectionMatrix();
    this.hud?.showDeath(false);
    this.killcam = false; this.killer = null;
  }

  // distress presets scale how fast hits / shots / low health push distress up
  setDistressPreset(id) {
    const T = { off: [0, 1], mild: [0.6, 0.8], realistic: [1, 1], brutal: [1.6, 1.4] }[id] || [1, 1];
    this.dGain = T[0]; this.dRise = T[1]; this.distressPreset = id;
    if (T[0] === 0) { this.stressTarget = 0; this.distress = 0; }
  }

  // killer = who shot us, so the death animation can fall away from them
  die(killer, head, weapon) {
    this.killer = killer && killer !== this ? killer : null;
    this.killcam = false;
    this.deathInfo = {
      name: killer?.name || 'unknown', weapon: weapon || '', head: !!head,
      dist: killer ? Math.round(Math.hypot(killer.pos.x - this.pos.x, killer.pos.z - this.pos.z)) : 0,
    };
    this.lastKiller = this.killer;
    this.alive = false;
    this.act = null; this.bleeding = false;
    this.ctx.effects?.setLaser(false);
    this.deathT = 0;
    this.releaseInput();
    this.scoped = false;
    this.vm.setVisible(false);
    this.camera.fov = P.fov;
    this.camera.updateProjectionMatrix();

    let rel = 0;
    this.deathDir = null;
    if (killer && killer !== this) {
      const dx = killer.pos.x - this.pos.x, dz = killer.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      rel = angleDiff(this.yaw, Math.atan2(-dx, -dz));
      this.deathDir = { x: -dx / d, z: -dz / d };
    }
    const a = Math.abs(rel);
    this.fall = a < 1.0 ? 'back' : a > 2.1 ? 'forward' : 'side';
    this.fallSide = this.fall === 'side' ? (rel > 0 ? -1 : 1) : (Math.random() < 0.5 ? -1 : 1);
    this.hud?.showDeath(true, killer?.name || 'unknown');
  }

  onHit(dmg, shooter) {
    this.hurtVis = Math.min(1, this.hurtVis + dmg / 45);
    this.shake = Math.min(1, this.shake + dmg / 40);
    this.stressTarget = Math.min(1, this.stressTarget + dmg * P.stressPerDamage * this.dGain);
    if (dmg >= CFG.bleed.minDamage && !this.bleeding && Math.random() < CFG.bleed.chance) {
      this.bleeding = true;
      this.hud?.message('BLEEDING  ·  B = BANDAGE', 2);
    }
    this.ctx.audio?.hurt();
    if (shooter && shooter !== this) {
      const a = Math.atan2(-(shooter.pos.x - this.pos.x), -(shooter.pos.z - this.pos.z));
      this.hud?.damageFrom(angleDiff(this.yaw, a));
    }
  }

  switchTo(i) {
    if (this.act?.kind === 'inspect') this.act = null;
    if (i === this.cur || !this.alive || this.act) return;
    this.weapon.cancelReload();
    if (this.cur !== 2) this.prevSlot = this.cur;
    this.cur = i;
    this.vm.setWeapon(this.weapon.id);
    this.ctx.audio?.click('out');
  }

  // Reloading is scripted as a sequence of phases:
  //   grab -> eject old mag -> fetch fresh mag -> [missed attempts] -> [slip] -> seat -> bolt
  // Distress slows every phase, and decides how many times the mag misses the magwell
  // (it clanks off the side) and whether it slips out of your hand and has to be fetched again.
  // The plan drives the magazine animation, the sounds and the mag that falls to the floor.
  reload() {
    if (this.act?.kind === 'inspect') this.act = null;
    if (!this.alive || this.act) return;
    const w = this.weapon;
    const d = this.distress;
    if (!w.startReload(1 + d * P.stressReloadPenalty)) return;
    this.lastMag = w.mag;
    this.reloadPlan = null;
    if (w.cfg.perShell) return; // tube-fed: shells are fumbled one by one in update()

    const B = w.cfg.reload * (1 + d * P.stressReloadPenalty);
    const misses = d > P.stressMissFrom ? Math.min(3, Math.floor((d - P.stressMissFrom) * P.stressMissScale + Math.random())) : 0;
    const slip = d > P.stressSlipFrom && Math.random() < (d - P.stressSlipFrom) / (1 - P.stressSlipFrom) * P.stressSlipChance;
    const missT = P.stressMissTime * (0.8 + d * 0.5);
    const slipT = slip ? P.stressSlipTime : 0;
    const plan = {
      B, misses, slip, missT, slipT,
      tGrab: 0.10 * B, tEject: 0.25 * B, tFetch: 0.20 * B, tIns: 0.25 * B, tBolt: 0.20 * B,
      xs: [0, 1, 2].map(() => (Math.random() < 0.5 ? -1 : 1) * rand(0.009, 0.016)),
      total: B + misses * missT + slipT,
      t: 0, events: [],
    };
    w.addDelay(misses * missT + slipT);

    // timeline of sounds / effects (seconds into the reload)
    const T1 = plan.tGrab, T2 = T1 + plan.tEject, T3 = T2 + plan.tFetch;
    const ev = plan.events;
    ev.push({ t: T1 * 0.5, type: 'grab' });
    ev.push({ t: T1 + plan.tEject * 0.4, type: 'eject' });
    let s = T3;
    for (let i = 0; i < misses; i++) { ev.push({ t: s + missT * 0.5, type: 'miss', first: i === 0 }); s += missT; }
    if (slip) { ev.push({ t: s + slipT * 0.1, type: 'slip' }); s += slipT; }
    ev.push({ t: s + plan.tIns * 0.7, type: 'seat' });
    ev.push({ t: s + plan.tIns + plan.tBolt * 0.3, type: 'bolt' });
    this.reloadPlan = plan;
  }

  // fire the sounds / effects whose time has come, keeping animation and audio in step
  runReloadEvents(elapsed) {
    const plan = this.reloadPlan;
    if (!plan) return;
    plan.t = elapsed;
    const audio = this.ctx.audio;
    while (plan.events.length && plan.events[0].t <= elapsed) {
      const e = plan.events.shift();
      if (e.type === 'grab') audio?.click('grab');
      else if (e.type === 'eject') { audio?.click('out'); this.dropMagNow(); }
      else if (e.type === 'miss') {
        audio?.click('miss');
        this.shake = Math.min(1, this.shake + 0.12);
        if (e.first) this.hud?.message("CAN'T SEAT THE MAG", 1.3);
      } else if (e.type === 'slip') {
        audio?.click('miss');
        this.shake = Math.min(1, this.shake + 0.2);
        this.dropMagNow();
        this.hud?.message('MAG SLIPPED!', 1.4);
      } else if (e.type === 'seat') audio?.click('in');
      else if (e.type === 'bolt') audio?.click('bolt');
    }
  }

  // spawn a magazine falling from the magwell, with a clatter when it lands
  dropMagNow() {
    const p = this.vm.magWorld();
    this.ctx.effects?.dropMag({ x: p.x, y: p.y, z: p.z });
    const x = p.x, z = p.z;
    setTimeout(() => this.ctx.audio?.impact(x, 0.05, z, 'hard'), 330);
  }

  hurtAmount() {
    const low = this.health < 40 ? (40 - this.health) / 40 * 0.6 : 0;
    return Math.max(this.hurtVis, low);
  }

  update(dt) {
    const ctx = this.ctx, boxes = ctx.world.boxes;
    if (!this.alive) { this.updateDeathCam(dt); return; }
    this.glitch = damp(this.glitch, 0, 6, dt); // signal re-syncs after respawn

    // ----- stance + speed -----
    const k = this.keys;
    if (this.act?.kind === 'inspect' && (this.fireHeld || this.adsHeld || this.down('sprint'))) this.act = null;   // any action cancels the inspect
    const f = (this.down('forward') ? 1 : 0) - (this.down('back') ? 1 : 0);
    const r = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    const moving = f !== 0 || r !== 0;
    const w = this.weapon;
    const ads = this.adsHeld && !w.reloading && !w.cfg.melee && !this.act;
    const sprint = this.down('sprint') && f > 0 && !this.crouch && !ads && this.onGround && !this.fireHeld;
    this.curH = damp(this.curH, this.crouch ? P.crouchHeight : P.height, 12, dt);

    let speed = this.crouch ? P.crouchSpeed : sprint ? P.sprintSpeed : P.walkSpeed;
    if (ads) speed *= w.cfg.scope ? 0.5 : 0.65;
    if (w.reloading) speed *= 0.85;

    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    let wx = 0, wz = 0;
    if (moving) {
      const l = Math.hypot(f, r);
      wx = (-sy * f + cy * r) / l * speed;
      wz = (-cy * f - sy * r) / l * speed;
    }
    if (this.slideCd > 0) this.slideCd -= dt;
    if (this.slideT > 0) {
      this.slideT -= dt;
      const d = Math.exp(-2.4 * dt);                      // skid: glide, bleeding speed
      this.vel.x *= d; this.vel.z *= d;
      if (this.slideT <= 0 || this.speed < 2.2 || !this.onGround) { this.slideT = 0; this.crouch = false; }
    } else {
      const kk = 1 - Math.exp(-(this.onGround ? 11 : 1.2) * dt);
      this.vel.x += (wx - this.vel.x) * kk;
      this.vel.z += (wz - this.vel.z) * kk;
    }

    if (this.down('jump') && this.onGround && (!this.crouch || this.slideT > 0)) {
      this.slideT = 0; this.crouch = false;
      this.vel.y = P.jumpSpeed;
      this.onGround = false;
    }

    // ----- integrate + collide -----
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    const step = groundHeightAt(this.pos.x, this.pos.z, this.radius, boxes, this.pos.y + 0.35);
    if (step > this.pos.y && this.vel.y <= 0.5) { this.pos.y = step; this.vel.y = Math.max(0, this.vel.y); }
    resolveCircle(this.pos, this.radius, boxes, this.pos.y, this.pos.y + this.curH);

    const prevY = this.pos.y;
    this.vel.y -= P.gravity * dt;
    this.pos.y += this.vel.y * dt;
    const floor = groundHeightAt(this.pos.x, this.pos.z, this.radius, boxes, prevY + 0.05);
    if (this.pos.y <= floor) {
      if (!this.onGround && this.vel.y < -4) this.shake = Math.min(1, this.shake + 0.25);
      this.pos.y = floor; this.vel.y = 0; this.onGround = true;
    } else this.onGround = false;

    const lim = CFG.world.size / 2 - this.radius;
    this.pos.x = clamp(this.pos.x, -lim, lim);
    this.pos.z = clamp(this.pos.z, -lim, lim);

    const sp = this.speed;
    const sp01 = this.onGround ? Math.min(1, sp / P.walkSpeed) : 0;

    if (this.onGround && sp > 0.6) {
      this.stepAcc += sp * dt;
      const stride = sprint ? 2.1 : this.crouch ? 1.6 : 1.7;
      if (this.stepAcc > stride) { this.stepAcc = 0; ctx.audio?.step(sprint); }
    }

    // ----- distress: floor rises as health drops, calms slowly once nobody is hitting you -----
    let stressFloor = this.health < 55 ? Math.min(1, ((55 - this.health) / 55) * 0.65 * this.dGain) : 0;
    if (this.bleeding) stressFloor = Math.max(stressFloor, 0.2 * this.dGain);
    // hidden = no enemy has seen us for a while and we aren't firing: calms down much faster
    this.concealed = this.alive && ctx.time - this.seenAt > P.concealTime && ctx.time - this.lastShotAt > 1.5
      && ctx.time - this.lastDamageTime > 2;
    if (this.concealed) {
      const rate = P.stressHideRate * (this.crouch ? P.stressHideCrouch : 1);
      this.stressTarget = Math.max(stressFloor, this.stressTarget - rate * dt);
    } else if (ctx.time - this.lastDamageTime > P.stressCalmDelay && ctx.time - this.lastShotAt > 1.5) {
      this.stressTarget = Math.max(stressFloor, this.stressTarget - P.stressCalmRate * dt);
    } else {
      this.stressTarget = Math.max(this.stressTarget, stressFloor);
    }
    // distress builds up gradually toward the target (so panic creeps in instead of snapping on),
    // and eases back down together with it
    if (this.distress < this.stressTarget) this.distress = Math.min(this.stressTarget, this.distress + P.stressRiseRate * this.dRise * dt);
    else this.distress = this.stressTarget;

    // ----- weapons -----
    w.update(dt);
    if (w.reloading) {
      if (w.cfg.perShell) {
        if (w.mag > this.lastMag) {
          ctx.audio?.click('in');
          this.lastMag = w.mag;
          // shaky hands drop or mis-thread a shell: the next one takes longer
          if (this.distress > 0.4 && Math.random() < (this.distress - 0.3) * P.stressShellFumble) {
            w.addDelay(0.45);
            ctx.audio?.click('miss');
            this.shake = Math.min(1, this.shake + 0.1);
          }
        }
      } else {
        this.runReloadEvents(w.reloadTotal - w.reloadT);
      }
    }
    // shotgun: firing interrupts a shell-by-shell reload
    if (w.cfg.perShell && w.reloading && w.mag > 0 && this.fireHeld) w.cancelReload();

    // ----- timed actions: grenade throw / bandaging -----
    if (this.act) {
      const a = this.act;
      a.t += dt;
      if (a.kind === 'throw') {
        if (!a.released && a.t >= 0.26) { a.released = true; this._doThrow(a.type); }
      } else if (a.kind === 'bandage') {
        if (!a.fumbled && a.t > a.total * 0.45 && this.distress > 0.45 && Math.random() < this.distress * 0.5 * dt * 6) {
          a.fumbled = true; a.total += 0.8;           // shaky hands drop the wrap
          ctx.audio?.click('miss'); this.shake = Math.min(1, this.shake + 0.12);
        }
      }
      if (a.t >= a.total) {
        if (a.kind === 'bandage') {
          this.bandages--; this.bleeding = false;
          this.health = Math.min(P.maxHealth, this.health + CFG.bleed.heal);
          this.stressTarget = Math.max(0, this.stressTarget - CFG.bleed.relief);
          ctx.audio?.click('in');
        }
        this.act = null;
      }
    }
    // an open wound keeps costing health (never below the floor) and blocks regen
    if (this.bleeding) {
      if (this.health > CFG.bleed.floor) this.health = Math.max(CFG.bleed.floor, this.health - CFG.bleed.rate * dt);
      this.lastDamageTime = Math.max(this.lastDamageTime, ctx.time - P.regenDelay + 1);
      this.hurtVis = Math.max(this.hurtVis, 0.08);
    }
    // flash-bang white-out and suppression vignette decay
    if (this.flashHold > 0) this.flashHold -= dt; else this.flashK = Math.max(0, this.flashK - dt * 0.35);
    this.suppressVis = Math.max(0, this.suppressVis - dt * 1.4);

    if (this.fireHeld && !sprint && this.vm.swapT <= 0 && !this.act) {
      if (w.mag <= 0 && !w.reloading) {
        if (this.clicked) ctx.audio?.click('dry');
        this.reload();
      } else if (w.canFire() && (w.cfg.auto || this.clicked)) this.shoot(moving, ads);
    }
    this.clicked = false;

    // ----- health regen -----
    if (!this.bleeding && ctx.time - this.lastDamageTime > P.regenDelay && this.health < P.maxHealth) {
      this.health = Math.min(P.maxHealth, this.health + P.regenRate * dt);
    }
    this.hurtVis = Math.max(0, this.hurtVis - dt * 0.5);
    this.shake = Math.max(0, this.shake - dt * 2.2);

    // ----- camera -----
    this.adsK = damp(this.adsK, ads ? 1 : 0, 14, dt);
    this.scoped = !!w.cfg.scope && this.adsK > 0.85;
    this.vm.setVisible(!this.scoped); // full-screen scope view replaces the gun model
    const fovT = lerp2(P.fov, w.cfg.adsFov || 58, this.adsK);
    if (Math.abs(this.camera.fov - fovT) > 0.01) { this.camera.fov = fovT; this.camera.updateProjectionMatrix(); }

    const C = CFG.cam;
    const bobMul = sprint ? 1.9 : this.crouch ? 0.6 : 1;
    this.bobT += dt * C.bobSpeed * (0.35 + sp01 * 0.65) * (sprint ? 1.25 : 1);
    const bobK = sp01 * bobMul * (1 - this.adsK * 0.7);
    const s = this.shake;
    const fp = this.side === 0;
    const bobScale = fp ? 0.45 : 1;   // eyes are steadier than a camera strapped to a helmet
    const sideOff = this.side * CAM_SIDE;
    this.camera.position.set(
      this.pos.x + Math.cos(this.yaw) * sideOff + Math.cos(this.bobT) * C.bobAmount * 0.5 * bobK * bobScale + rand(-1, 1) * s * 0.02,
      this.eyeY + Math.abs(Math.sin(this.bobT)) * C.bobAmount * bobK * bobScale + rand(-1, 1) * s * 0.02,
      this.pos.z - Math.sin(this.yaw) * sideOff,
    );
    this.vm.setMount(this.side, this.adsK, this.scoped);
    // laser sight: beam from the muzzle to wherever the camera is pointing
    if (w.cfg.laser && !this.scoped && !this.act) {
      // the beam follows the BARREL, not the crosshair
      const mzp = this.vm.muzzleWorld();
      const dd = this.vm.muzzleDir(this.laserDir ||= new THREE.Vector3());
      let tt = 80;
      for (const b of boxes) { const t2 = rayBoxSimple(mzp.x, mzp.y, mzp.z, dd.x, dd.y, dd.z, b, tt); if (t2 < tt) tt = t2; }
      if (dd.y < 0) { const tg = -mzp.y / dd.y; if (tg > 0 && tg < tt) tt = tg; }
      ctx.effects?.setLaser(true, { x: mzp.x, y: mzp.y, z: mzp.z }, { x: mzp.x + dd.x * tt, y: mzp.y + dd.y * tt, z: mzp.z + dd.z * tt });
    } else ctx.effects?.setLaser(false);
    if (this.boltSnd > 0) {
      const before = this.boltSnd;
      this.boltSnd -= dt;
      if (before > 0.5 && this.boltSnd <= 0.5) ctx.audio?.click('out');
      if (this.boltSnd <= 0) { this.boltSnd = 0; ctx.audio?.click('bolt'); }
    }
    const T = ctx.time;
    const breath = Math.sin(T * 1.7) * 0.0035;
    // stress tremor on the whole view; scopes magnify every wobble
    const tre = this.distress * 0.0045 * P.stressTremor * (1 + this.adsK * (w.cfg.scope ? 2.5 : 1));
    const scopeSway = this.scoped ? (0.0009 * (1 + this.distress * 3)) : 0;
    this.camera.rotation.set(
      this.pitch + breath + Math.sin(this.bobT * 2) * 0.006 * bobK + rand(-1, 1) * s * 0.01
        + Math.sin(T * 14.3) * tre + Math.sin(T * 1.1) * scopeSway,
      this.yaw + Math.cos(this.bobT) * 0.008 * bobK + Math.cos(T * 11.7) * tre + Math.cos(T * 0.8) * scopeSway,
      Math.cos(this.bobT) * 0.012 * bobK * bobMul + Math.sin(T * 9.1) * tre * 0.6,
      'YXZ',
    );

    // pull the gun back near walls so it never clips through them
    const d = this.camPos.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const ox = this.camera.position.x, oy = this.camera.position.y, oz = this.camera.position.z;
    let nearest = 1.0;
    for (const b of boxes) {
      const t = rayBoxSimple(ox, oy, oz, d.x, d.y, d.z, b, 1.0);
      if (t < nearest) nearest = t;
    }
    const pull = clamp((0.85 - nearest) / 0.45, 0, 1);

    this.turnLag = damp(this.turnLag, clamp(this.lookDX * -0.004, -0.4, 0.4), 12, dt);
    this.vm.update(dt, {
      ads, sprint, pull,
      speed01: sp01 * bobMul,
      reloadK: w.reloading ? w.reloadProgress : 0,
      mag: w.mag,
      reload: w.reloading && !w.cfg.perShell ? this.reloadPlan : null,
      lookDX: this.lookDX, lookDY: this.lookDY,
      turnLag: this.turnLag,
      stress: this.distress, tremor: P.stressTremor,
      action: this.act ? this.act.kind : null, actP: this.act ? Math.min(1, this.act.t / this.act.total) : 0,
    });
    this.lookDX = 0; this.lookDY = 0;
  }

  // karambit: short sweep of rays in front of the camera. Hits from behind kill instantly.
  melee() {
    const w = this.weapon, c = w.cfg, ctx = this.ctx;
    const o = this.camera.position;
    const f = this.tmp.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const fx = f.x, fy = f.y, fz = f.z;
    w.fired();
    this.vm.slash(this.slashSide);
    this.slashSide = -this.slashSide;
    ctx.audio?.click('swish');
    let best = null;
    for (const off of [0, -0.16, 0.16, -0.32, 0.32]) {   // forgiving arc, like a real swing
      const c2 = Math.cos(off), s2 = Math.sin(off);
      const dx = fx * c2 + fz * s2, dz = -fx * s2 + fz * c2;
      const h = hitscan(ctx, this, o.x, o.y, o.z, dx, fy, dz, c.range);
      if (h.type === 'actor' && (!best || h.dist < best.dist)) best = { ...h, dx, dz };
      else if (!best && (h.type === 'world' || h.type === 'ground') && off === 0) best = h;
    }
    if (best && best.type === 'actor') {
      const a = best.actor;
      const afx = -Math.sin(a.yaw), afz = -Math.cos(a.yaw);           // which way the victim is facing
      const behind = (afx * fx + afz * fz) > 0.35;                    // we look the way they face = their back
      const dmg = behind ? c.backstab : c.damage;
      this.lastBackstab = behind;
      ctx.effects?.blood(best, { x: best.dx, y: fy, z: best.dz });
      ctx.audio?.click('stab');
      ctx.audio?.impact(best.x, best.y, best.z, 'flesh');
      ctx.match.damage(a, dmg, this, !!best.head && behind, c.name);
      this.shake = Math.min(1, this.shake + 0.12);
    } else if (best) {
      ctx.effects?.impact(best, best.normal, 'concrete');
      ctx.audio?.click('dry');
    }
    this.lastShotTime = ctx.time - 99;   // knife is silent: don't alert bots by gunfire
  }

  shoot(moving, ads) {
    const w = this.weapon, c = w.cfg, ctx = this.ctx;
    if (c.melee) { this.melee(); return; }
    const dir = this.tmp.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const origin = this.camera.position;
    let spread = c.spread + w.spreadAdd + (moving && this.onGround ? c.spreadMove * Math.min(1, this.speed / P.walkSpeed) : 0);
    if (!this.onGround) spread += 0.03;
    if (this.crouch) spread *= 0.7;
    if (ads) spread *= c.pellets > 1 ? 0.8 : 0.4;
    spread *= 1 + this.distress * P.stressSpread; // shaky hands
    spread = Math.min(spread, c.spreadMax * (1 + this.distress));

    const mz = this.vm.muzzleWorld();
    fire(ctx, this, { x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z }, c, spread,
      { x: mz.x, y: mz.y, z: mz.z });
    w.fired();
    // every shot you fire winds you up (capped: only taking hits takes you higher)
    this.lastShotAt = ctx.time;
    this.stats.shots++; this.shotId++;
    const shotCap = P.stressShotCap * Math.min(1, this.dGain);
    if (this.stressTarget < shotCap) {
      this.stressTarget = Math.min(shotCap, this.stressTarget + P.stressPerShot * this.dGain * (c.stressShot ?? (c.pellets > 1 ? 4 : 1)));
    }
    w.spreadAdd = Math.min(c.spreadMax, w.spreadAdd + c.spreadPerShot);

    const m = (ads ? 0.65 : 1) * (1 + this.distress * 0.5);
    this.pitch = clamp(this.pitch + c.recoilPitch * m * rand(0.8, 1.2), -1.45, 1.45);
    this.yaw += rand(-1, 1) * c.recoilYaw * m;
    this.vm.kick(m);
    this.vm.flash();
    if (c.cycle) this.boltSnd = 0.85;   // bolt works back (clack), forward (clack)
    this.shake = Math.min(1, this.shake + (c.pellets > 1 ? 0.25 : 0.06));
  }

  // Falls away from whoever shot you. Shot from the front: you go over backwards and
  // stare at the sky. From behind: face down. From the side: you topple sideways.
  updateDeathCam(dt) {
    this.deathT += dt;
    this.hurtVis = Math.max(this.hurtVis, 0.9);
    const t = this.deathT;
    const k = Math.min(1, t / 0.9);
    const e = 1 - Math.pow(1 - k, 3);
    const bounce = t > 0.9 ? Math.sin((t - 0.9) * 14) * Math.exp(-(t - 0.9) * 7) * 0.05 : 0;
    const slide = this.deathDir ? e * 0.7 : 0;
    const dx = this.deathDir ? this.deathDir.x * slide : 0;
    const dz = this.deathDir ? this.deathDir.z * slide : 0;
    this.camera.position.set(this.pos.x + dx, lerp2(this.eyeY, 0.2, e * e) + Math.max(0, bounce), this.pos.z + dz);

    let pitch, roll;
    if (this.fall === 'back') { pitch = lerp2(this.pitch, 1.0, e); roll = 0.25 * this.fallSide * e; }
    else if (this.fall === 'forward') { pitch = lerp2(this.pitch, -1.25, e); roll = 0.2 * this.fallSide * e; }
    else { pitch = lerp2(this.pitch, -0.15, e); roll = 1.35 * this.fallSide * e; }
    this.camera.rotation.set(pitch, this.yaw, roll, 'YXZ');

    // the bodycam loses signal: tearing, static, colour split (shader reads this.glitch)
    this.glitch = Math.min(1, Math.max(0, (t - 0.35) / 2.2));

    // after the signal drops, the feed switches to the killer's bodycam (until you respawn)
    const K = this.killer;
    this.killcam = !!(K && K.pos && t > 2.3);
    if (this.killcam) {
      const kk = Math.min(1, (t - 2.3) / 0.35);
      this.glitch = Math.max(0, 1 - kk * 1.4) * 0.8;
      const fx = -Math.sin(K.yaw), fz = -Math.cos(K.yaw), rx = Math.cos(K.yaw), rz = -Math.sin(K.yaw);
      const cx = K.pos.x - fx * 0.55 + rx * 0.3, cz = K.pos.z - fz * 0.55 + rz * 0.3, cy = K.pos.y + (K.height || 1.7) - 0.05;
      const tx = this.pos.x, tz = this.pos.z, ty = 0.5;
      const yaw = Math.atan2(-(tx - cx), -(tz - cz));
      const pitch = Math.atan2(ty - cy, Math.hypot(tx - cx, tz - cz));
      const p = this.camera.position;
      p.set(lerp2(p.x, cx, kk), lerp2(p.y, cy, kk), lerp2(p.z, cz, kk));
      this.camera.rotation.set(lerp2(pitch * 0 + this.camera.rotation.x, pitch, kk), yaw, lerp2(this.camera.rotation.z, 0, kk), 'YXZ');
    }
  }
}

function rayBoxSimple(ox, oy, oz, dx, dy, dz, b, maxD) {
  let tmin = 0, tmax = maxD;
  const o = [ox, oy, oz], d = [dx, dy, dz];
  const lo = [b.minX, b.minY, b.minZ], hi = [b.maxX, b.maxY, b.maxZ];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return Infinity; continue; }
    let t1 = (lo[i] - o[i]) / d[i], t2 = (hi[i] - o[i]) / d[i];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}
