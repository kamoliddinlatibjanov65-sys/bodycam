// ---------------------------------------------------------------
// grenades.js  -  frag / flashbang / smoke grenades
//   physics (bounce off walls + floor), fuse, blast damage with line of sight,
//   flash blindness (player + bots), smoke clouds that block bot vision.
// ---------------------------------------------------------------
import * as THREE from 'three';
import { CFG } from './config.js';
import { losClear } from './combat.js';
import { rand } from './utils.js';

const G = 9.8, R = 0.07;

function smokeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(235,235,235,0.95)');
  gr.addColorStop(0.55, 'rgba(200,200,200,0.55)');
  gr.addColorStop(1, 'rgba(180,180,180,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const BODY = { frag: 0x3a4630, flash: 0x9a9a98, smoke: 0x5d7a62 };

export class Grenades {
  constructor(scene, ctx) {
    this.scene = scene;
    this.ctx = ctx;
    this.list = [];
    ctx.smokes = [];
    this.smokeTex = smokeTexture();
  }

  // Start a grenade. vel = initial velocity vector {x,y,z}.
  throwGrenade(thrower, type, pos, vel) {
    const cfg = CFG.grenades[type];
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(
      type === 'frag' ? new THREE.SphereGeometry(0.035, 10, 8) : new THREE.CylinderGeometry(0.028, 0.028, 0.12, 10),
      new THREE.MeshStandardMaterial({ color: BODY[type], roughness: 0.6, metalness: 0.4 }),
    );
    mesh.add(body);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.014), new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.8, roughness: 0.4 }));
    cap.position.y = 0.04;
    mesh.add(cap);
    mesh.position.set(pos.x, pos.y, pos.z);
    this.scene.add(mesh);
    this.list.push({
      type, cfg, thrower, mesh, t: cfg.fuse,
      x: pos.x, y: pos.y, z: pos.z, vx: vel.x, vy: vel.y, vz: vel.z,
      spin: { x: rand(-9, 9), y: rand(-9, 9), z: rand(-9, 9) }, still: false, bounces: 0,
    });
    this.ctx.audio?.click('out');
  }

  update(dt) {
    const boxes = this.ctx.world.boxes;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const g = this.list[i];
      g.t -= dt;
      if (!g.still) {
        // sub-step so fast grenades can't tunnel through thin walls
        const steps = Math.max(1, Math.ceil((Math.hypot(g.vx, g.vy, g.vz) * dt) / 0.12));
        const h = dt / steps;
        for (let s = 0; s < steps; s++) {
          g.vy -= G * h;
          g.x += g.vx * h; g.y += g.vy * h; g.z += g.vz * h;
          for (const b of boxes) {
            if (g.x < b.minX - R || g.x > b.maxX + R || g.y < b.minY - R || g.y > b.maxY + R || g.z < b.minZ - R || g.z > b.maxZ + R) continue;
            // push out along the axis of least penetration and reflect
            const pen = [
              [g.x - (b.minX - R), -1, 0, 0], [(b.maxX + R) - g.x, 1, 0, 0],
              [g.y - (b.minY - R), 0, -1, 0], [(b.maxY + R) - g.y, 0, 1, 0],
              [g.z - (b.minZ - R), 0, 0, -1], [(b.maxZ + R) - g.z, 0, 0, 1],
            ];
            let m = pen[0];
            for (const p of pen) if (p[0] < m[0]) m = p;
            g.x += m[1] * m[0]; g.y += m[2] * m[0]; g.z += m[3] * m[0];
            const vn = g.vx * m[1] + g.vy * m[2] + g.vz * m[3];
            if (vn < 0) {
              g.vx -= 1.45 * vn * m[1]; g.vy -= 1.45 * vn * m[2]; g.vz -= 1.45 * vn * m[3];   // restitution 0.45
              g.vx *= 0.8; g.vz *= 0.8;
              if (Math.abs(vn) > 1.5) { this.ctx.audio?.impact(g.x, g.y, g.z, 'hard'); g.bounces++; }
            }
          }
          if (g.y < R) {
            g.y = R;
            if (g.vy < 0) {
              if (g.vy < -1.5) { this.ctx.audio?.impact(g.x, g.y, g.z, 'hard'); g.bounces++; }
              g.vy *= -0.38; g.vx *= 0.72; g.vz *= 0.72;
              if (Math.abs(g.vy) < 0.8) g.vy = 0;
              if (Math.hypot(g.vx, g.vz) < 0.35 && g.vy === 0) { g.vx = g.vz = 0; g.still = true; break; }
            }
          }
        }
        g.mesh.rotation.x += g.spin.x * dt; g.mesh.rotation.y += g.spin.y * dt; g.mesh.rotation.z += g.spin.z * dt;
        g.spin.x *= 0.985; g.spin.y *= 0.985; g.spin.z *= 0.985;
      }
      g.mesh.position.set(g.x, g.y, g.z);
      if (g.t <= 0) {
        this.scene.remove(g.mesh);
        this.list.splice(i, 1);
        this.detonate(g);
      }
    }
    this.updateSmoke(dt);
  }

  detonate(g) {
    const ctx = this.ctx, boxes = ctx.world.boxes;
    const o = { x: g.x, y: Math.max(0.3, g.y + 0.15), z: g.z };
    if (g.type === 'frag') {
      ctx.effects?.explosion(g.x, Math.max(0.2, g.y), g.z);
      ctx.audio?.explosion(g.x, g.y, g.z, 'frag');
      const R2 = g.cfg.radius;
      for (const a of ctx.actors) {
        if (!a.alive) continue;
        if (a.team === g.thrower.team && a !== g.thrower) continue;   // no team damage
        const tp = { x: a.pos.x, y: a.pos.y + a.height * 0.55, z: a.pos.z };
        const d = Math.hypot(tp.x - o.x, tp.y - o.y, tp.z - o.z);
        if (d > R2 || !losClear(boxes, o, tp)) continue;
        let dmg = g.cfg.damage * Math.pow(1 - d / R2, 1.5);
        if (a === g.thrower) dmg *= 0.7;
        if (dmg < 4) continue;
        ctx.match.damage(a, dmg, g.thrower, false, g.cfg.name);
      }
      // the player always feels it: shake + ears ringing
      const pl = ctx.player;
      if (pl?.alive) {
        const d = Math.hypot(pl.pos.x - g.x, pl.pos.z - g.z);
        if (d < 16) pl.onBlast?.(1 - d / 16);
      }
    } else if (g.type === 'flash') {
      ctx.effects?.explosion(g.x, Math.max(0.2, g.y), g.z);
      ctx.audio?.explosion(g.x, g.y, g.z, 'flash');
      for (const a of ctx.actors) {
        if (!a.alive) continue;
        const eye = { x: a.pos.x, y: a.pos.y + a.height - 0.15, z: a.pos.z };
        const dx = o.x - eye.x, dy = o.y - eye.y, dz = o.z - eye.z;
        const d = Math.hypot(dx, dy, dz);
        if (d > g.cfg.radius || !losClear(boxes, o, eye)) continue;
        // looking at it is far worse than having your back turned
        let facing = 0.3;
        if (a.isPlayer) {
          const fx = -Math.sin(a.yaw) * Math.cos(a.pitch), fy = Math.sin(a.pitch), fz = -Math.cos(a.yaw) * Math.cos(a.pitch);
          facing = Math.max(0.15, (fx * dx + fy * dy + fz * dz) / (d || 1));
        } else {
          const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw);
          facing = Math.max(0.15, (fx * dx + fz * dz) / (Math.hypot(dx, dz) || 1));
        }
        const k = Math.min(1, (1 - d / g.cfg.radius) * 0.55 + facing * 0.6);
        if (a.isPlayer) a.onFlashed?.(k);
        else a.blindT = Math.max(a.blindT || 0, 1.2 + 4.5 * k);
      }
    } else if (g.type === 'smoke') {
      ctx.audio?.explosion(g.x, g.y, g.z, 'smoke');
      this.spawnSmoke(g.x, Math.max(0.5, g.y), g.z, g.cfg);
    }
  }

  spawnSmoke(x, y, z, cfg) {
    const puffs = [];
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.smokeTex, transparent: true, depthWrite: false, opacity: 0, color: 0xcfcfcf });
      const s = new THREE.Sprite(mat);
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * cfg.radius * 0.55;
      s.position.set(x + Math.cos(a) * r, y + rand(0.2, 2.6), z + Math.sin(a) * r);
      const size = rand(3.2, 5.6);
      s.scale.setScalar(size);
      this.scene.add(s);
      puffs.push({ s, size, drift: { x: rand(-0.12, 0.12), y: rand(0.02, 0.12), z: rand(-0.12, 0.12) } });
    }
    this.ctx.smokes.push({ x, y: 1.2, z, r: cfg.radius, t: 0, max: cfg.life, puffs });
  }

  updateSmoke(dt) {
    const L = this.ctx.smokes;
    for (let i = L.length - 1; i >= 0; i--) {
      const c = L[i];
      c.t += dt;
      const fadeIn = Math.min(1, c.t / 1.2), fadeOut = Math.min(1, (c.max - c.t) / 3.5);
      const op = 0.7 * Math.min(fadeIn, Math.max(0, fadeOut));
      for (const p of c.puffs) {
        p.s.material.opacity = op;
        p.s.position.x += p.drift.x * dt; p.s.position.y += p.drift.y * dt; p.s.position.z += p.drift.z * dt;
        p.s.scale.setScalar(p.size * (1 + 0.25 * Math.min(1, c.t / 4)));
      }
      c.active = c.t < c.max - 1.5 && c.t > 0.6;   // thin enough to see through at the edges of its life
      if (c.t >= c.max) {
        for (const p of c.puffs) { this.scene.remove(p.s); p.s.material.dispose(); }
        L.splice(i, 1);
      }
    }
  }

  clear() {
    for (const g of this.list) this.scene.remove(g.mesh);
    this.list.length = 0;
    for (const c of this.ctx.smokes) for (const p of c.puffs) { this.scene.remove(p.s); p.s.material.dispose(); }
    this.ctx.smokes.length = 0;
  }
}

// Does the line o -> t pass through a smoke cloud? (used by bot vision)
export function smokeBlocks(smokes, o, t) {
  if (!smokes || !smokes.length) return false;
  const dx = t.x - o.x, dz = t.z - o.z, len = Math.hypot(dx, dz) || 1;
  const ux = dx / len, uz = dz / len;
  for (const c of smokes) {
    if (!c.active) continue;
    const ex = c.x - o.x, ez = c.z - o.z;
    const tt = Math.max(0, Math.min(len, ex * ux + ez * uz));
    const px = o.x + ux * tt - c.x, pz = o.z + uz * tt - c.z;
    if (px * px + pz * pz < (c.r * 0.7) * (c.r * 0.7)) return true;
  }
  return false;
}
