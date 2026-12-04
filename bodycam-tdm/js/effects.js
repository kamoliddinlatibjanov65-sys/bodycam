// ---------------------------------------------------------------
// effects.js  -  bullets, muzzle flash, shell casings, impacts, blood, decals
// ---------------------------------------------------------------
import * as THREE from 'three';
import { rand } from './utils.js';

// ---------- textures ----------
function radialTex(inner, outer, size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const h = size / 2;
  const gr = g.createRadialGradient(h, h, 0, h, h, h);
  gr.addColorStop(0, inner);
  gr.addColorStop(1, outer);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Star-shaped muzzle flash: hot white core, orange glow, jagged spikes
export function starTexture() {
  const s = 128, h = s / 2;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(h, h, 0, h, h, h * 0.75);
  gr.addColorStop(0, 'rgba(255,252,235,1)');
  gr.addColorStop(0.25, 'rgba(255,214,130,0.95)');
  gr.addColorStop(0.6, 'rgba(255,130,40,0.35)');
  gr.addColorStop(1, 'rgba(255,90,20,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, s, s);
  g.translate(h, h);
  for (let i = 0; i < 9; i++) {
    g.save();
    g.rotate((i / 9) * Math.PI * 2 + Math.random() * 0.3);
    const len = h * (0.55 + Math.random() * 0.45);
    const sp = g.createLinearGradient(0, 0, len, 0);
    sp.addColorStop(0, 'rgba(255,240,200,0.95)');
    sp.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = sp;
    g.beginPath();
    g.moveTo(0, -3.2);
    g.lineTo(len, 0);
    g.lineTo(0, 3.2);
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function holeTexture() {
  const s = 64, h = s / 2;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  // chipped, lighter halo around the impact
  let gr = g.createRadialGradient(h, h, 4, h, h, h);
  gr.addColorStop(0, 'rgba(190,185,172,0.55)');
  gr.addColorStop(1, 'rgba(190,185,172,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, s, s);
  // radial cracks
  g.strokeStyle = 'rgba(25,25,25,0.55)';
  g.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    const a = Math.random() * 6.28, l = rand(8, 20);
    g.beginPath(); g.moveTo(h, h); g.lineTo(h + Math.cos(a) * l, h + Math.sin(a) * l); g.stroke();
  }
  // dark crater
  gr = g.createRadialGradient(h, h, 0, h, h, 9);
  gr.addColorStop(0, 'rgba(0,0,0,1)');
  gr.addColorStop(0.7, 'rgba(8,8,8,0.9)');
  gr.addColorStop(1, 'rgba(8,8,8,0)');
  g.fillStyle = gr;
  g.beginPath(); g.arc(h, h, 10, 0, 6.28); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Box whose colour fades from black (tail, -z) to `head` colour (+z).
// With additive blending the black end is invisible, which gives a streak.
function streakGeo(r, g, b) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = pos.getZ(i) > 0 ? 1 : 0;
    col[i * 3] = r * k; col[i * 3 + 1] = g * k; col[i * 3 + 2] = b * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

const BULLET_SPEED = 520; // m/s, visual only
const STREAK_LEN = 7;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    const up = new THREE.Vector3(0, 1, 0);
    this.up = up;

    // ---- brief point lights so gunfire / sparks light up nearby walls at night ----
    this.night = false;
    this.fxLights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffb060, 0, 11, 1.8);
      l.life = 0; l.peak = 0;
      scene.add(l);
      this.fxLights.push(l);
    }
    this.lIdx = 0;

    // ---- bullet tracers (travelling streaks with hot core + orange glow) ----
    const glowMat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const glowGeo = streakGeo(1.0, 0.45, 0.12);
    const coreGeo = streakGeo(1.0, 0.97, 0.85);
    this.tracers = [];
    for (let i = 0; i < 60; i++) {
      const glow = new THREE.Mesh(glowGeo, glowMat);
      const core = new THREE.Mesh(coreGeo, glowMat);
      for (const m of [glow, core]) { m.visible = false; m.frustumCulled = false; scene.add(m); }
      this.tracers.push({ glow, core, active: false, head: 0, total: 0, dir: new THREE.Vector3(), o: new THREE.Vector3() });
    }
    this.tIdx = 0;

    // ---- particles ----
    const pg = new THREE.BoxGeometry(1, 1, 1);
    this.pMats = {
      dust: new THREE.MeshBasicMaterial({ color: 0x9a968c, transparent: true, opacity: 0.55 }),
      smoke: new THREE.MeshBasicMaterial({ color: 0xb8b8b8, transparent: true, opacity: 0.16, depthWrite: false }),
      spark: new THREE.MeshBasicMaterial({ color: 0xffb050, blending: THREE.AdditiveBlending, fog: false }),
      blood: new THREE.MeshBasicMaterial({ color: 0x6a0b0b }),
      debris: new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 1 }),
    };
    this.parts = [];
    for (let i = 0; i < 420; i++) {
      const m = new THREE.Mesh(pg, this.pMats.dust);
      m.visible = false;
      scene.add(m);
      this.parts.push({ m, vx: 0, vy: 0, vz: 0, life: 0, max: 1, grav: 0, size: 0.05, grow: false, bounce: false });
    }
    this.pIdx = 0;

    // ---- brass casings ----
    const cg = new THREE.CylinderGeometry(0.0057, 0.0057, 0.045, 8);
    const cm = new THREE.MeshStandardMaterial({ color: 0xc9953a, metalness: 0.9, roughness: 0.3 });
    this.casings = [];
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(cg, cm);
      m.visible = false;
      m.castShadow = false;
      scene.add(m);
      this.casings.push({ m, v: new THREE.Vector3(), s: new THREE.Vector3(), life: 0 });
    }
    this.cIdx = 0;

    // ---- dropped magazines (ejected on reload, or slipped from a shaky hand) ----
    const mg = new THREE.BoxGeometry(0.026, 0.14, 0.05);
    const mm = new THREE.MeshStandardMaterial({ color: 0x2a2c2f, roughness: 0.55, metalness: 0.7 });
    this.mags = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(mg, mm);
      m.visible = false;
      scene.add(m);
      this.mags.push({ m, v: new THREE.Vector3(), s: new THREE.Vector3(), life: 0, rest: false });
    }
    this.mIdx = 0;

    // ---- bullet holes ----
    const dm = new THREE.MeshBasicMaterial({
      map: holeTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
    });
    const dg = new THREE.PlaneGeometry(0.16, 0.16);
    this.decals = [];
    for (let i = 0; i < 160; i++) {
      const m = new THREE.Mesh(dg, dm);
      m.visible = false;
      scene.add(m);
      this.decals.push(m);
    }
    this.dIdx = 0;

    // ---- muzzle flash (other shooters) + impact flashes ----
    this.flashLight = new THREE.PointLight(0xffa850, 0, 18, 2);
    scene.add(this.flashLight);
    this.flashT = 0;
    const star = starTexture();
    const mkSprite = () => new THREE.Sprite(new THREE.SpriteMaterial({
      map: star, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false,
    }));
    this.flashes = [];
    for (let i = 0; i < 8; i++) { const s = mkSprite(); s.visible = false; scene.add(s); this.flashes.push({ s, life: 0, max: 0.05 }); }
    this.fIdx = 0;
    this.sparksFlash = [];
    for (let i = 0; i < 10; i++) { const s = mkSprite(); s.visible = false; scene.add(s); this.sparksFlash.push({ s, life: 0 }); }
    this.sIdx = 0;
  }

  _spawn(type, x, y, z, vx, vy, vz, life, size, grav, opts = {}) {
    const p = this.parts[this.pIdx++ % this.parts.length];
    p.m.material = this.pMats[type];
    p.m.position.set(x, y, z);
    p.m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    p.m.visible = true;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = p.max = life;
    p.size = size;
    p.grav = grav;
    p.grow = !!opts.grow;
    p.bounce = !!opts.bounce;
  }

  // Visible bullet: a bright streak that flies from muzzle to impact point.
  tracer(from, to) {
    const t = this.tracers[this.tIdx++ % this.tracers.length];
    t.o.set(from.x, from.y, from.z);
    t.dir.set(to.x - from.x, to.y - from.y, to.z - from.z);
    t.total = t.dir.length();
    if (t.total < 0.5) return;
    t.dir.divideScalar(t.total);
    t.head = Math.min(t.total, 25);
    t.active = true;
    for (const m of [t.glow, t.core]) {
      m.position.copy(t.o);
      m.lookAt(to.x, to.y, to.z);
      m.visible = true;
    }
  }

  // everything that happens at the muzzle when a shot goes off
  _light(x, y, z, peak, life, color = 0xffb060) {
    if (!this.night) return;
    const l = this.fxLights[this.lIdx++ % this.fxLights.length];
    l.position.set(x, y, z); l.color.setHex(color);
    l.peak = peak; l.life = life; l.max = life; l.intensity = peak;
  }

  shotFX(pos, dir, isPlayer, suppressed = false) {
    if (!isPlayer && !suppressed) this._light(pos.x + dir.x * 0.5, pos.y + dir.y * 0.5, pos.z + dir.z * 0.5, 14, 0.07);
    if (!isPlayer && !suppressed) this.muzzleFlash(pos, dir);
    this.casing(pos, dir);
    // little puff of gas / smoke
    for (let i = 0; i < 2; i++) {
      this._spawn('smoke', pos.x + dir.x * 0.1, pos.y + dir.y * 0.1, pos.z + dir.z * 0.1,
        dir.x * rand(0.3, 1.2) + rand(-0.15, 0.15), rand(0.15, 0.5), dir.z * rand(0.3, 1.2) + rand(-0.15, 0.15),
        rand(0.6, 1.1), rand(0.05, 0.09), -0.05, { grow: true });
    }
  }

  // red laser sight: a thin additive beam plus a dot where it lands
  setLaser(on, from, to) {
    if (!on && !this.laserLine) return;
    if (!this.laserLine) {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
      this.laserLine = new THREE.Line(geo, new THREE.LineBasicMaterial({
        color: 0xff2a1a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      }));
      this.laserLine.frustumCulled = false;
      this.laserDot = new THREE.Sprite(new THREE.SpriteMaterial({
        map: starTexture(), color: 0xff3020, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false,
      }));
      this.scene.add(this.laserLine, this.laserDot);
    }
    this.laserLine.visible = this.laserDot.visible = on;
    if (!on) return;
    const p = this.laserLine.geometry.attributes.position;
    p.setXYZ(0, from.x, from.y, from.z); p.setXYZ(1, to.x, to.y, to.z); p.needsUpdate = true;
    this.laserDot.position.set(to.x, to.y, to.z);
    const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    this.laserDot.scale.setScalar(0.04 + d * 0.006);
  }

  // grenade blast: fireball, sparks, dust, debris, smoke and a flash of light
  explosion(x, y, z) {
    for (let i = 0; i < 26; i++) {
      this._spawn('spark', x, y, z, rand(-9, 9), rand(2, 11), rand(-9, 9), rand(0.3, 0.8), rand(0.05, 0.12), 9, { bounce: true });
    }
    for (let i = 0; i < 18; i++) {
      this._spawn('dust', x, y, z, rand(-4, 4), rand(0.5, 4), rand(-4, 4), rand(0.8, 1.6), rand(0.25, 0.55), 1, { grow: true });
    }
    for (let i = 0; i < 14; i++) {
      this._spawn('smoke', x, y + 0.3, z, rand(-1.6, 1.6), rand(0.8, 3), rand(-1.6, 1.6), rand(1.6, 3), rand(0.5, 0.9), -0.2, { grow: true });
    }
    for (let i = 0; i < 12; i++) {
      this._spawn('debris', x, y, z, rand(-7, 7), rand(3, 9), rand(-7, 7), rand(0.8, 1.6), rand(0.04, 0.1), 12, { bounce: true });
    }
    this.flashLight.position.set(x, y + 0.6, z);
    this.flashLight.color.setHex(0xffb060);
    this.flashT = 0.22;
    this.bigFlash = 0.22;
    const f = this.flashes[this.fIdx++ % this.flashes.length];
    f.s.position.set(x, y + 0.5, z); f.s.scale.setScalar(5); f.s.visible = true; f.life = f.max = 0.18;
  }

  muzzleFlash(pos, dir) {
    this.flashLight.position.set(pos.x, pos.y, pos.z);
    this.flashT = 0.06;
    const f = this.flashes[this.fIdx++ % this.flashes.length];
    f.s.position.set(pos.x + dir.x * 0.18, pos.y + dir.y * 0.18, pos.z + dir.z * 0.18);
    f.s.scale.setScalar(rand(0.55, 0.9));
    f.s.material.rotation = rand(0, 6.28);
    f.s.visible = true;
    f.life = f.max = 0.05;
  }

  // ejected brass: tumbles out to the right, bounces on the floor
  casing(pos, dir) {
    const c = this.casings[this.cIdx++ % this.casings.length];
    const right = new THREE.Vector3().crossVectors(dir.isVector3 ? dir : new THREE.Vector3(dir.x, dir.y, dir.z), this.up);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    c.m.position.set(
      pos.x - dir.x * 0.42 + right.x * 0.035,
      pos.y - dir.y * 0.42 + 0.02,
      pos.z - dir.z * 0.42 + right.z * 0.035,
    );
    c.v.set(
      right.x * rand(1.5, 2.6) - dir.x * rand(0.1, 0.5),
      rand(0.9, 1.9),
      right.z * rand(1.5, 2.6) - dir.z * rand(0.1, 0.5),
    );
    c.s.set(rand(-18, 18), rand(-18, 18), rand(-18, 18));
    c.m.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
    c.life = 6;
    c.m.visible = true;
  }

  // an empty (or slipped) magazine tumbling to the floor
  dropMag(pos) {
    const c = this.mags[this.mIdx++ % this.mags.length];
    c.m.position.set(pos.x, pos.y, pos.z);
    c.m.rotation.set(rand(-0.3, 0.3), rand(0, 6.28), rand(-0.3, 0.3));
    c.v.set(rand(-0.4, 0.4), rand(-0.6, -0.1), rand(-0.5, 0.2));
    c.s.set(rand(-5, 5), rand(-3, 3), rand(-5, 5));
    c.life = 12;
    c.rest = false;
    c.m.visible = true;
  }

  impact(hit, n, kind) {
    const { x, y, z } = hit;
    const d = this.decals[this.dIdx++ % this.decals.length];
    d.position.set(x + n.x * 0.012, y + n.y * 0.012, z + n.z * 0.012);
    d.lookAt(x + n.x, y + n.y, z + n.z);
    d.rotateZ(rand(0, 6.28));
    d.scale.setScalar(rand(0.7, 1.15));
    d.visible = true;

    // bright flash at the point of impact
    const f = this.sparksFlash[this.sIdx++ % this.sparksFlash.length];
    f.s.position.set(x + n.x * 0.05, y + n.y * 0.05, z + n.z * 0.05);
    f.s.scale.setScalar(kind === 'metal' ? 0.28 : 0.16);
    f.s.material.rotation = rand(0, 6.28);
    f.s.visible = true;
    f.life = 0.06;

    // dust puff that billows out
    for (let i = 0; i < 6; i++) {
      this._spawn('dust', x, y, z,
        n.x * rand(0.4, 2) + rand(-0.9, 0.9), n.y * rand(0.4, 2) + rand(0, 1.2), n.z * rand(0.4, 2) + rand(-0.9, 0.9),
        rand(0.4, 0.9), rand(0.05, 0.1), 0.6, { grow: true });
    }
    // flying chips
    for (let i = 0; i < 4; i++) {
      this._spawn('debris', x, y, z,
        n.x * rand(1.5, 4) + rand(-2, 2), n.y * rand(1.5, 4) + rand(0, 2.5), n.z * rand(1.5, 4) + rand(-2, 2),
        rand(0.5, 1.0), rand(0.012, 0.03), 11, { bounce: true });
    }
    if (kind === 'metal') this._light(x + n.x * 0.2, y + n.y * 0.2, z + n.z * 0.2, 7, 0.09, 0xffd090);
    // sparks
    const sparks = kind === 'metal' ? 11 : 4;
    for (let i = 0; i < sparks; i++) {
      this._spawn('spark', x, y, z,
        n.x * rand(2, 6) + rand(-3, 3), n.y * rand(2, 6) + rand(0, 3), n.z * rand(2, 6) + rand(-3, 3),
        rand(0.15, 0.45), 0.018, 9, { bounce: true });
    }
  }

  blood(hit, dir) {
    for (let i = 0; i < 9; i++) {
      this._spawn('blood', hit.x, hit.y, hit.z,
        dir.x * rand(1, 3) + rand(-1, 1), dir.y * rand(0.5, 2) + rand(0, 1.5), dir.z * rand(1, 3) + rand(-1, 1),
        rand(0.35, 0.8), rand(0.03, 0.07), 9);
    }
  }

  update(dt) {
    for (const l of this.fxLights) if (l.life > 0) { l.life -= dt; l.intensity = l.life > 0 ? l.peak * (l.life / l.max) : 0; }
    // bullets in flight
    for (const t of this.tracers) {
      if (!t.active) continue;
      t.head += BULLET_SPEED * dt;
      const tail = Math.max(0, t.head - STREAK_LEN);
      if (tail >= t.total) {
        t.active = false;
        t.glow.visible = t.core.visible = false;
        continue;
      }
      const hd = Math.min(t.head, t.total);
      const len = Math.max(0.05, hd - tail);
      const mid = (tail + hd) / 2;
      const px = t.o.x + t.dir.x * mid, py = t.o.y + t.dir.y * mid, pz = t.o.z + t.dir.z * mid;
      t.glow.position.set(px, py, pz);
      t.core.position.set(px, py, pz);
      t.glow.scale.set(0.07, 0.07, len);
      t.core.scale.set(0.02, 0.02, len);
    }

    // particles
    for (const p of this.parts) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.m.visible = false; continue; }
      p.vy -= p.grav * dt;
      const pos = p.m.position;
      pos.x += p.vx * dt; pos.y += p.vy * dt; pos.z += p.vz * dt;
      if (pos.y < 0.02) {
        pos.y = 0.02;
        if (p.bounce && Math.abs(p.vy) > 0.8) { p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; }
        else { p.vx = p.vz = p.vy = 0; }
      }
      const k = p.life / p.max;
      p.m.scale.setScalar(p.grow ? p.size * (1 + 2.6 * (1 - k)) : p.size * Math.sqrt(k));
    }

    // casings
    for (const c of this.casings) {
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0) { c.m.visible = false; continue; }
      c.v.y -= 9.8 * dt;
      c.m.position.addScaledVector(c.v, dt);
      c.m.rotation.x += c.s.x * dt; c.m.rotation.y += c.s.y * dt; c.m.rotation.z += c.s.z * dt;
      if (c.m.position.y < 0.01) {
        c.m.position.y = 0.01;
        c.v.y *= -0.32; c.v.x *= 0.55; c.v.z *= 0.55;
        c.s.multiplyScalar(0.5);
        if (Math.abs(c.v.y) < 0.4) { c.v.set(0, 0, 0); c.s.set(0, 0, 0); }
      }
    }

    // dropped magazines: fall, bounce once or twice, lie on the floor
    for (const c of this.mags) {
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0) { c.m.visible = false; continue; }
      if (c.rest) continue;
      c.v.y -= 9.8 * dt;
      c.m.position.addScaledVector(c.v, dt);
      c.m.rotation.x += c.s.x * dt; c.m.rotation.y += c.s.y * dt; c.m.rotation.z += c.s.z * dt;
      if (c.m.position.y < 0.025) {
        c.m.position.y = 0.025;
        c.v.y *= -0.28; c.v.x *= 0.5; c.v.z *= 0.5;
        c.s.multiplyScalar(0.4);
        if (Math.abs(c.v.y) < 0.5) {
          c.rest = true;
          c.m.rotation.x = Math.PI / 2; c.m.rotation.z = rand(0, 6.28); // settles on its side
        }
      }
    }

    // flashes
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.flashLight.intensity = Math.max(0, this.flashT / 0.06) * 110;
    } else this.flashLight.intensity = 0;
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) f.s.visible = false;
    }
    for (const f of this.sparksFlash) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) f.s.visible = false;
    }
  }
}
