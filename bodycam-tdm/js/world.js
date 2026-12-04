// ---------------------------------------------------------------
// world.js  -  turns the layout data into three.js meshes, lights, textures
// ---------------------------------------------------------------
import * as THREE from 'three';
import { CFG } from './config.js';
import { rand } from './utils.js';

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function speckle(g, s, count, base, spread, alpha) {
  for (let i = 0; i < count; i++) {
    const v = base + rand(-spread, spread);
    g.fillStyle = `rgba(${v},${v},${v - 4},${alpha})`;
    g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

function stains(g, s, n, color) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = rand(15, 70);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, color);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

const TEX = {
  concrete: { tile: 4, make: () => canvasTex(512, (g, s) => {
    g.fillStyle = '#8c8b86'; g.fillRect(0, 0, s, s);
    speckle(g, s, 9000, 130, 30, 0.35);
    stains(g, s, 14, 'rgba(60,58,52,0.22)');
    g.strokeStyle = 'rgba(40,40,38,0.5)'; g.lineWidth = 2;
    g.strokeRect(0, 0, s, s);
    g.beginPath(); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke();
  }) },
  brick: { tile: 3, make: () => canvasTex(512, (g, s) => {
    g.fillStyle = '#6f6a62'; g.fillRect(0, 0, s, s);
    const rows = 16, bh = s / rows, bw = s / 8;
    for (let r = 0; r < rows; r++) {
      for (let c = -1; c < 9; c++) {
        const off = r % 2 ? bw / 2 : 0;
        const v = rand(-14, 14);
        g.fillStyle = `rgb(${138 + v},${74 + v * 0.6},${58 + v * 0.5})`;
        g.fillRect(c * bw + off + 1.5, r * bh + 1.5, bw - 3, bh - 3);
      }
    }
    speckle(g, s, 5000, 120, 40, 0.2);
    stains(g, s, 8, 'rgba(20,20,20,0.2)');
  }) },
  crate: { tile: 1.2, make: () => canvasTex(256, (g, s) => {
    g.fillStyle = '#8b6b3e'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(60,40,15,${rand(0.1, 0.3)})`;
      g.beginPath(); g.moveTo(0, Math.random() * s); g.lineTo(s, Math.random() * s); g.stroke();
    }
    g.strokeStyle = '#4a3418'; g.lineWidth = 14; g.strokeRect(7, 7, s - 14, s - 14);
    g.lineWidth = 10; g.beginPath(); g.moveTo(10, 10); g.lineTo(s - 10, s - 10); g.stroke();
    speckle(g, s, 1500, 90, 30, 0.25);
  }) },
  metal: { tile: 3, make: () => canvasTex(512, (g, s) => {
    g.fillStyle = '#5a6068'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 32) {
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y, s, 3);
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, y + 3, s, 2);
    }
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = `rgba(200,200,200,${rand(0.05, 0.2)})`;
      g.beginPath(); const x = Math.random() * s, y = Math.random() * s;
      g.moveTo(x, y); g.lineTo(x + rand(-40, 40), y + rand(-4, 4)); g.stroke();
    }
    stains(g, s, 10, 'rgba(110,55,25,0.3)');
  }) },
  ground: { tile: 8, make: () => canvasTex(512, (g, s) => {
    g.fillStyle = '#4b4b4d'; g.fillRect(0, 0, s, s);
    speckle(g, s, 20000, 85, 30, 0.45);
    stains(g, s, 20, 'rgba(25,25,25,0.25)');
    g.strokeStyle = 'rgba(15,15,15,0.5)'; g.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      g.beginPath(); let x = Math.random() * s, y = Math.random() * s; g.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += rand(-25, 25); y += rand(-25, 25); g.lineTo(x, y); }
      g.stroke();
    }
  }) },
};

function containerTex(hex, text) {
  return () => canvasTex(512, (g, s) => {
    g.fillStyle = hex; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 16) {                         // corrugation
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x, 0, 5, s);
      g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(x + 6, 0, 4, s);
    }
    stains(g, s, 16, 'rgba(25,15,8,0.30)');
    for (let i = 0; i < 14; i++) {                            // rust streaks running down
      const x = Math.random() * s, y = Math.random() * s * 0.6, l = rand(40, 200);
      const gr = g.createLinearGradient(0, y, 0, y + l);
      gr.addColorStop(0, 'rgba(120,60,20,0.35)'); gr.addColorStop(1, 'rgba(120,60,20,0)');
      g.fillStyle = gr; g.fillRect(x, y, rand(3, 10), l);
    }
    g.fillStyle = 'rgba(235,235,225,0.78)'; g.font = 'bold 54px sans-serif'; g.textAlign = 'center';
    g.fillText(text, s / 2, s * 0.42);
    g.font = 'bold 26px monospace'; g.fillText(String(Math.floor(100000 + Math.random() * 899999)) + ' 4', s / 2, s * 0.58);
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, s, 10); g.fillRect(0, s - 10, s, 10);
    speckle(g, s, 4000, 120, 40, 0.18);
  });
}

const TEX_EXTRA = {
  cont_red:    { tile: 6, make: containerTex('#8c2a22', 'HARBOR LINE') },
  cont_blue:   { tile: 6, make: containerTex('#24467a', 'NORDMAR') },
  cont_green:  { tile: 6, make: containerTex('#2f6b45', 'EVERGREEN') },
  cont_rust:   { tile: 6, make: containerTex('#7a4a2a', 'TRANSOCEAN') },
  cont_yellow: { tile: 6, make: containerTex('#c9a227', 'GANTRY 04') },
  hull: { tile: 4, make: () => canvasTex(512, (g, s) => {
    g.fillStyle = '#251b1a'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 64) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, y, s, 3); }
    for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(Math.random() * s, Math.random() * s, 3, 3); }
    stains(g, s, 20, 'rgba(110,60,30,0.28)');
  }) },
};
Object.assign(TEX, TEX_EXTRA);

const SURF = {
  cont_red: { rough: 0.6, metal: 0.35 }, cont_blue: { rough: 0.6, metal: 0.35 }, cont_green: { rough: 0.6, metal: 0.35 },
  cont_rust: { rough: 0.7, metal: 0.3 }, cont_yellow: { rough: 0.55, metal: 0.35 }, hull: { rough: 0.5, metal: 0.5 },
  concrete: { rough: 0.95, metal: 0.0 },
  brick: { rough: 0.9, metal: 0.0 },
  crate: { rough: 0.85, metal: 0.0 },
  metal: { rough: 0.5, metal: 0.55 },
  ground: { rough: 1.0, metal: 0.0 },
};

// BoxGeometry with UVs scaled to world metres so textures never stretch
function texturedBox(sx, sy, sz, tile) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  const uv = g.attributes.uv;
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]]; // +x -x +y -y +z -z
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile);
    }
  }
  return g;
}

export class World {
  constructor(scene, layout) {
    this.scene = scene;
    this.layout = layout;
    const S = layout.size || CFG.world.size;
    const T = layout.theme || {
      sky: CFG.world.skyColor, fog: CFG.world.skyColor, fogDensity: CFG.world.fogDensity,
      hemiSky: CFG.world.skyColor, hemiGround: 0x4a4540, hemiInt: 0.8,
      sunColor: CFG.world.sunColor, sunInt: 2.6, stripes: true,
    };
    this.theme = T;
    this.group = new THREE.Group();
    scene.add(this.group);
    const G = this.group;

    scene.background = new THREE.Color(T.sky);
    scene.fog = new THREE.FogExp2(T.fog, T.fogDensity);

    // materials (only those this map actually uses)
    this.mats = {};
    const need = new Set(['ground', 'concrete']);
    for (const b of layout.boxes) need.add(b.mat);
    for (const d of layout.decor || []) if (d.mat) need.add(d.mat);
    for (const k of need) {
      if (!TEX[k] || this.mats[k]) continue;
      this.mats[k] = new THREE.MeshStandardMaterial({
        map: TEX[k].make(), roughness: SURF[k].rough, metalness: SURF[k].metal,
      });
    }

    // ground
    const gt = this.mats.ground.map;
    gt.repeat.set((S + 40) / TEX.ground.tile, (S + 40) / TEX.ground.tile);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(S + 40, S + 40), this.mats.ground);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    G.add(ground);

    // road stripe markings
    if (T.stripes !== false) {
      const stripeMat = new THREE.MeshBasicMaterial({ color: 0xc8b24a });
      for (let z = -40; z <= 40; z += 6) {
        const st = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 2.5), stripeMat);
        st.rotation.x = -Math.PI / 2;
        st.position.set(0, 0.012, z);
        G.add(st);
      }
    }

    // solid geometry
    for (const b of layout.boxes) {
      const sx = b.maxX - b.minX, sy = b.maxY - b.minY, sz = b.maxZ - b.minZ;
      const key = b.mat in this.mats ? b.mat : 'concrete';
      const m = new THREE.Mesh(texturedBox(sx, sy, sz, TEX[key].tile), this.mats[key]);
      m.position.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
      m.castShadow = true;
      m.receiveShadow = true;
      G.add(m);
    }

    // visual-only decor: water, ships, glowing lamps
    this.water = [];
    this.mist = [];
    for (const d of layout.decor || []) {
      if (d.kind === 'water') {
        const wt = canvasTex(256, (g, s) => {
          g.fillStyle = '#0a1622'; g.fillRect(0, 0, s, s);
          for (let i = 0; i < 160; i++) {
            g.strokeStyle = `rgba(120,160,200,${rand(0.04, 0.16)})`; g.lineWidth = rand(1, 2.5);
            const x = Math.random() * s, y = Math.random() * s;
            g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand(10, 50), y + rand(-2, 2)); g.stroke();
          }
        });
        wt.repeat.set((d.x1 - d.x0) / 6, (d.z1 - d.z0) / 6);
        const wm = new THREE.MeshStandardMaterial({ map: wt, color: 0x9ab4d0, roughness: 0.12, metalness: 0.85 });
        const w = new THREE.Mesh(new THREE.PlaneGeometry(d.x1 - d.x0, d.z1 - d.z0), wm);
        w.rotation.x = -Math.PI / 2;
        w.position.set((d.x0 + d.x1) / 2, -0.35, (d.z0 + d.z1) / 2);
        G.add(w);
        this.water.push(wt);
        if (T.night) {   // low fog drifting off the water
          if (!this.mistTex) {
            const c = document.createElement('canvas'); c.width = c.height = 64;
            const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
            gr.addColorStop(0, 'rgba(170,190,210,0.55)'); gr.addColorStop(1, 'rgba(170,190,210,0)');
            g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
            this.mistTex = new THREE.CanvasTexture(c);
          }
          const n = Math.round(((d.x1 - d.x0) * (d.z1 - d.z0)) / 45);
          for (let i = 0; i < n; i++) {
            const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.mistTex, transparent: true, depthWrite: false, opacity: rand(0.08, 0.16), color: 0x9fb2c4 }));
            sp.position.set(rand(d.x0, d.x1), rand(0.15, 0.9), rand(d.z0, d.z1));
            sp.scale.set(rand(7, 13), rand(1.6, 2.8), 1);
            G.add(sp);
            this.mist.push({ sp, d, vx: rand(-0.25, 0.25), vz: rand(-0.15, 0.15) });
          }
        }
        continue;
      }
      let mat;
      if (d.glow) mat = new THREE.MeshBasicMaterial({ color: d.glow });
      else { const key = d.mat in this.mats ? d.mat : 'concrete'; mat = this.mats[key]; }
      const geo = d.mat && TEX[d.mat] ? texturedBox(d.sx, d.sy, d.sz, TEX[d.mat].tile) : new THREE.BoxGeometry(d.sx, d.sy, d.sz);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(d.cx, d.cy, d.cz);
      m.castShadow = !d.glow && d.sy < 12;
      G.add(m);
    }
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe2b0 });
    for (const l of layout.lamps || []) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 0.5), lampMat);
      head.position.set(l.x, l.h + 0.1, l.z);
      G.add(head);
    }

    // lights
    G.add(new THREE.HemisphereLight(T.hemiSky, T.hemiGround, T.hemiInt));
    this.sun = new THREE.DirectionalLight(T.sunColor, T.sunInt);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42; sc.near = 1; sc.far = 140;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    G.add(this.sun, this.sun.target);

    for (const l of layout.lights) {
      const p = new THREE.PointLight(l.color, l.intensity, l.dist, 2);
      p.position.set(l.x, l.y, l.z);
      G.add(p);
    }
  }

  // keep the shadow frustum centred on the player; ripple the water
  update(px, pz, t = 0) {
    this.sun.target.position.set(px, 0, pz);
    this.sun.position.set(px + 35, 60, pz + 22);
    for (const m of this.mist) {
      const p = m.sp.position;
      p.x += m.vx * 0.016; p.z += m.vz * 0.016;
      if (p.x < m.d.x0 - 4) p.x = m.d.x1 + 4; else if (p.x > m.d.x1 + 4) p.x = m.d.x0 - 4;
      if (p.z < m.d.z0 - 4) p.z = m.d.z1 + 4; else if (p.z > m.d.z1 + 4) p.z = m.d.z0 - 4;
    }
    for (const wt of this.water) { wt.offset.x = t * 0.01; wt.offset.y = Math.sin(t * 0.3) * 0.02; }
  }

  // wet look: shinier, darker ground and walls (k 0..1)
  setWet(k) {
    for (const id in this.mats) {
      const m = this.mats[id];
      if (m.userData.r0 === undefined) { m.userData.r0 = m.roughness; m.userData.c0 = m.color.clone(); }
      m.roughness = m.userData.r0 * (1 - 0.6 * k);
      m.color.copy(m.userData.c0).multiplyScalar(1 - 0.28 * k);
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { o.geometry?.dispose?.(); });
    for (const k in this.mats) { this.mats[k].map?.dispose?.(); this.mats[k].dispose?.(); }
  }
}
