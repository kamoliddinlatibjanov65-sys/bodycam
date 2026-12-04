// ---------------------------------------------------------------
// streaks.js  -  killstreak rewards: UAV (3), supply drop (5), airstrike (7)
//   use the oldest earned reward with the streak key (default X)
// ---------------------------------------------------------------
import * as THREE from 'three';
import { CFG } from './config.js';
import { rand } from './utils.js';

const $ = (id) => document.getElementById(id);

export class Streaks {
  constructor(scene, ctx, hud) {
    this.scene = scene; this.ctx = ctx; this.hud = hud;
    this.ready = [];
    this.uavT = 0;
    this.drops = [];
    this.strikes = [];
    this.marks = [];
    this.v = new THREE.Vector3();
    const box = $('uav-marks');
    for (let i = 0; i < 10; i++) {
      const d = document.createElement('div');
      d.className = 'uav-mark';
      box.appendChild(d);
      this.marks.push(d);
    }
    this.box = $('streakbox');
  }

  reset() {
    this.ready.length = 0; this.uavT = 0;
    for (const d of this.drops) this.scene.remove(d.mesh);
    for (const s of this.strikes) if (s.beam) this.scene.remove(s.beam);
    this.drops.length = 0; this.strikes.length = 0;
    for (const m of this.marks) m.style.display = 'none';
  }

  keyName() { return (this.ctx.player.binds.streak || 'KeyX').replace(/^Key|^Digit/, ''); }

  onKill(streak) {
    for (const d of Object.values(CFG.streaks)) {
      if (streak === d.at) {
        this.ready.push(Object.keys(CFG.streaks).find((k) => CFG.streaks[k] === d));
        this.hud.message(`${d.name} READY  ·  ${this.keyName()}`, 2.5);
        this.ctx.audio?.medal();
      }
    }
  }

  use() {
    const pl = this.ctx.player;
    if (!pl.alive || !this.ready.length) return;
    const id = this.ready.shift();
    this[id]();
  }

  // ---- UAV: enemies shown through walls ----
  uav() {
    this.uavT = CFG.streaks.uav.dur;
    this.hud.message('UAV ONLINE', 2);
    this.ctx.audio?.radio();
  }

  // ---- supply drop: crate falls near you; walk over it to resupply ----
  supply() {
    const pl = this.ctx.player, boxes = this.ctx.world.boxes;
    const free = (x, z) => !boxes.some((b) => x > b.minX - 1 && x < b.maxX + 1 && z > b.minZ - 1 && z < b.maxZ + 1 && b.minY < 2);
    const half = (this.ctx.world.size || CFG.world.size) / 2 - 3;
    let x = pl.pos.x - Math.sin(pl.yaw) * 6, z = pl.pos.z - Math.cos(pl.yaw) * 6;
    for (let i = 0; i < 30 && !(free(x, z) && Math.abs(x) < half && Math.abs(z) < half); i++) {
      const a = Math.random() * Math.PI * 2, r = rand(3, 9);
      x = pl.pos.x + Math.cos(a) * r; z = pl.pos.z + Math.sin(a) * r;
    }
    const mesh = new THREE.Group();
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.55, 0.55), new THREE.MeshStandardMaterial({ color: 0x4a5a3a, roughness: 0.7 }));
    mesh.add(crate);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.12, 0.57), new THREE.MeshStandardMaterial({ color: 0xd9b23a, roughness: 0.6 }));
    mesh.add(stripe);
    const chute = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xe9e4d2, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }));
    chute.position.y = 2.2;
    mesh.add(chute);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 40, 8), new THREE.MeshBasicMaterial({ color: 0x66ff88, transparent: true, opacity: 0.35, fog: false, depthWrite: false }));
    beam.position.y = 20;
    mesh.add(beam);
    mesh.position.set(x, 30, z);
    this.scene.add(mesh);
    this.drops.push({ mesh, chute, x, z, y: 30, landed: false, life: 70 });
    this.hud.message('SUPPLY DROP INBOUND', 2);
    this.ctx.audio?.radio();
  }

  // ---- airstrike: bombs walk along your line of sight at the spot you aim at ----
  airstrike() {
    const pl = this.ctx.player, cfg = CFG.streaks.airstrike;
    const o = pl.camera.position;
    const dx = -Math.sin(pl.yaw) * Math.cos(pl.pitch), dy = Math.sin(pl.pitch), dz = -Math.cos(pl.yaw) * Math.cos(pl.pitch);
    let tx = o.x + dx * 100, ty = 0, tz = o.z + dz * 100;
    for (let d = 2; d < 140; d += 0.75) {
      const x = o.x + dx * d, y = o.y + dy * d, z = o.z + dz * d;
      let hit = y < 0.1;
      if (!hit) for (const b of this.ctx.world.boxes) if (x > b.minX && x < b.maxX && y > b.minY && y < b.maxY && z > b.minZ && z < b.maxZ) { hit = true; break; }
      if (hit) { tx = x; tz = z; break; }
    }
    const hx = -Math.sin(pl.yaw), hz = -Math.cos(pl.yaw);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 40, 8), new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.4, fog: false, depthWrite: false }));
    beam.position.set(tx, 20, tz);
    this.scene.add(beam);
    this.strikes.push({ t: 0, tx, tz, hx, hz, fired: 0, beam, jet: false });
    const near = Math.hypot(tx - pl.pos.x, tz - pl.pos.z) < cfg.radius + cfg.bombs * cfg.spacing * 0.5 + 4;
    this.hud.message(near ? 'AIRSTRIKE INBOUND · DANGER CLOSE' : 'AIRSTRIKE INBOUND', 2.5);
    this.ctx.audio?.radio();
  }

  _bomb(s, i) {
    const ctx = this.ctx, cfg = CFG.streaks.airstrike, pl = ctx.player;
    const off = (i - (cfg.bombs - 1) / 2) * cfg.spacing;
    const x = s.tx + s.hx * off, z = s.tz + s.hz * off;
    ctx.effects?.explosion(x, 0.3, z);
    ctx.audio?.explosion(x, 0, z, 'frag');
    for (const a of ctx.actors) {
      if (!a.alive || (a.team === pl.team && a !== pl)) continue;   // allies are spared
      const d = Math.hypot(a.pos.x - x, a.pos.z - z);
      if (d > cfg.radius) continue;
      let dmg = cfg.damage * Math.pow(1 - d / cfg.radius, 1.3);
      if (a === pl) dmg *= 0.6;
      if (dmg >= 4) ctx.match.damage(a, dmg, pl, false, 'AIRSTRIKE');
    }
    if (pl.alive) {
      const d = Math.hypot(pl.pos.x - x, pl.pos.z - z);
      if (d < 22) pl.onBlast?.(1 - d / 22);
    }
  }

  update(dt, camera) {
    const ctx = this.ctx, pl = ctx.player;
    // UAV markers
    if (this.uavT > 0) this.uavT = Math.max(0, this.uavT - dt);
    let n = 0;
    if (this.uavT > 0 && pl.alive) {
      const blink = this.uavT < 3 ? (Math.floor(this.uavT * 6) % 2 === 0) : true;
      for (const a of ctx.actors) {
        if (a === pl || !a.alive || a.team === pl.team || n >= this.marks.length) continue;
        this.v.set(a.pos.x, a.pos.y + a.height + 0.35, a.pos.z).project(camera);
        if (this.v.z >= 1 || Math.abs(this.v.x) > 1 || Math.abs(this.v.y) > 1) continue;
        const m = this.marks[n++];
        m.style.display = blink ? 'block' : 'none';
        m.style.left = ((this.v.x * 0.5 + 0.5) * 100).toFixed(2) + '%';
        m.style.top = ((1 - (this.v.y * 0.5 + 0.5)) * 100).toFixed(2) + '%';
      }
    }
    for (let i = n; i < this.marks.length; i++) this.marks[i].style.display = 'none';

    // supply drops
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.life -= dt;
      if (!d.landed) {
        d.y = Math.max(0.28, d.y - 7 * dt);
        d.mesh.position.y = d.y;
        d.mesh.rotation.y += dt * 0.4;
        if (d.y <= 0.28) { d.landed = true; d.mesh.remove(d.chute); ctx.audio?.impact(d.x, 0.2, d.z, 'hard'); }
      } else if (pl.alive && Math.hypot(pl.pos.x - d.x, pl.pos.z - d.z) < 1.7) {
        pl.resupply();
        this.hud.message('SUPPLY DROP COLLECTED', 2);
        ctx.audio?.medal();
        d.life = 0;
      }
      if (d.life <= 0) { this.scene.remove(d.mesh); this.drops.splice(i, 1); }
    }

    // airstrikes
    const cfg = CFG.streaks.airstrike;
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      s.t += dt;
      if (!s.jet && s.t > cfg.delay - 2.2) { s.jet = true; ctx.audio?.jet(2.4); }
      if (s.t >= cfg.delay) {
        const want = Math.min(cfg.bombs, Math.floor((s.t - cfg.delay) / 0.22) + 1);
        while (s.fired < want) this._bomb(s, s.fired++);
      }
      if (s.fired >= cfg.bombs) { this.scene.remove(s.beam); this.strikes.splice(i, 1); }
    }

    // HUD line
    if (this.box) {
      const parts = [];
      if ((pl.streak || 0) > 0) parts.push(`STREAK ${pl.streak}`);
      if (this.ready.length) parts.push(`[${this.keyName()}] ${CFG.streaks[this.ready[0]].name} READY${this.ready.length > 1 ? ' +' + (this.ready.length - 1) : ''}`);
      if (this.uavT > 0) parts.push(`UAV ${Math.ceil(this.uavT)}s`);
      if (pl.nvgOn) parts.push('NVG');
      const t = parts.join('  ·  ');
      if (this.box.textContent !== t) this.box.textContent = t;
    }
  }
}
