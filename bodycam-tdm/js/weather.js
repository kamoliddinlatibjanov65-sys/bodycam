// ---------------------------------------------------------------
// weather.js  -  rain / storm: falling streaks, heavier fog, wet surfaces,
//                lightning + thunder, rain on the bodycam lens (via bodycam.setRain)
// ---------------------------------------------------------------
import * as THREE from 'three';
import { rand } from './utils.js';

const MAX = 1600, BOX = 36, H = 16;
const LEVEL = { clear: 0, rain: 0.7, storm: 1 };

export class Weather {
  constructor(scene, ctx) {
    this.scene = scene;
    this.ctx = ctx;
    this.mode = 'clear';
    this.k = 0;
    this.pos = new Float32Array(MAX * 6);
    this.d = [];
    for (let i = 0; i < MAX; i++) this.d.push({ x: rand(-BOX / 2, BOX / 2), y: rand(0, H), z: rand(-BOX / 2, BOX / 2), v: rand(15, 22) });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb8c6d4, transparent: true, opacity: 0.32, fog: false, depthWrite: false }));
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    scene.add(this.lines);
    this.amb = new THREE.AmbientLight(0xaabbff, 0);   // lightning flash fill
    scene.add(this.amb);
    this.strike = 0; this.nextStrike = rand(6, 14); this.pulse = 0;
    this.base = null; this.lastWet = -1;
  }

  // call after the world (re)builds so fog/background baselines are re-read
  attach(world) {
    this.world = world;
    this.base = { density: this.scene.fog.density, bg: this.scene.background.clone() };
    this.lastWet = -1;
  }

  setMode(mode) { this.mode = LEVEL[mode] !== undefined ? mode : 'clear'; }

  update(dt, cam, audio) {
    const target = LEVEL[this.mode];
    this.k += (target - this.k) * Math.min(1, dt * 0.5);
    if (Math.abs(this.k - target) < 0.004) this.k = target;
    const k = this.k;
    this.lines.visible = k > 0.02;
    if (this.base) {
      this.scene.fog.density = this.base.density * (1 + 1.3 * k);
      this.scene.background.copy(this.base.bg).multiplyScalar(1 - 0.3 * k);
      if (Math.abs(k - this.lastWet) > 0.01) { this.world?.setWet?.(k); this.lastWet = k; }
    }
    audio?.rain?.(k);
    if (k > 0.02) {
      const n = Math.floor(MAX * (0.3 + 0.7 * Math.min(1, k)));
      const p = this.pos, wind = this.mode === 'storm' ? 0.12 : 0.04;
      for (let i = 0; i < n; i++) {
        const o = this.d[i];
        o.y -= o.v * dt;
        if (o.y < 0) o.y += H;
        if (o.x - cam.x > BOX / 2) o.x -= BOX; else if (o.x - cam.x < -BOX / 2) o.x += BOX;
        if (o.z - cam.z > BOX / 2) o.z -= BOX; else if (o.z - cam.z < -BOX / 2) o.z += BOX;
        const j = i * 6, len = 0.5 + o.v * 0.02;
        p[j] = o.x; p[j + 1] = o.y; p[j + 2] = o.z;
        p[j + 3] = o.x + wind * len; p[j + 4] = o.y + len; p[j + 5] = o.z;
      }
      this.lines.geometry.setDrawRange(0, n * 2);
      this.lines.geometry.attributes.position.needsUpdate = true;
    }
    // lightning
    this.pulse = Math.max(0, this.pulse - dt * 3.2);
    if (this.mode === 'storm') {
      this.nextStrike -= dt;
      if (this.nextStrike <= 0) {
        this.nextStrike = rand(9, 26);
        this.pulse = 1; this.double = 0.18;
        audio?.thunder?.(rand(0.25, 2.6));
      }
      if (this.double > 0) { this.double -= dt; if (this.double <= 0) this.pulse = Math.max(this.pulse, 0.8); }
    }
    this.amb.intensity = this.pulse * 5;
  }
}
