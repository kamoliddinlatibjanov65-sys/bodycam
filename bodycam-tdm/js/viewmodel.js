// ---------------------------------------------------------------
// viewmodel.js  -  first-person weapons + hands (detailed M4A1 carbine and M9 pistol)
// ---------------------------------------------------------------
import * as THREE from 'three';
import { damp, lerp, rand } from './utils.js';
import { starTexture } from './effects.js';

// ---------- procedural surface textures ----------
function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// worn black anodised aluminium: fine grain, scratches, bright edge wear
const anodTex = canvasTex(256, (g, s) => {
  g.fillStyle = '#1d1f21'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 5000; i++) {
    const v = 20 + Math.random() * 38;
    g.fillStyle = `rgba(${v},${v},${v + 3},0.55)`;
    g.fillRect(Math.random() * s, Math.random() * s, 1, 1);
  }
  for (let i = 0; i < 45; i++) {
    g.strokeStyle = `rgba(150,150,155,${rand(0.05, 0.18)})`;
    g.lineWidth = 1;
    const x = Math.random() * s, y = Math.random() * s;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand(-30, 30), y + rand(-8, 8)); g.stroke();
  }
});

// stippled polymer (pistol grip, stock)
const stippleTex = canvasTex(128, (g, s) => {
  g.fillStyle = '#1f2021'; g.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 4) {
    for (let x = 0; x < s; x += 4) {
      g.fillStyle = 'rgba(70,72,75,0.7)';
      g.beginPath(); g.arc(x + (y % 8 ? 2 : 0), y, 1.1, 0, 6.28); g.fill();
    }
  }
});

// woven glove fabric
const gloveTex = canvasTex(64, (g, s) => {
  g.fillStyle = '#2a2c2a'; g.fillRect(0, 0, s, s);
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < s; i += 3) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, s); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(s, i); g.stroke(); }
});

const M = {
  anod: new THREE.MeshStandardMaterial({ color: 0xffffff, map: anodTex, bumpMap: anodTex, bumpScale: 0.6, roughness: 0.5, metalness: 0.78 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.32, metalness: 0.92 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9, metalness: 0.2 }),
  poly: new THREE.MeshStandardMaterial({ color: 0xffffff, map: stippleTex, roughness: 0.88, metalness: 0.05 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 1, metalness: 0 }),
  glove: new THREE.MeshStandardMaterial({ color: 0xffffff, map: gloveTex, roughness: 0.95 }),
  knuckle: new THREE.MeshStandardMaterial({ color: 0x151616, roughness: 0.7, metalness: 0.1 }),
  sleeve: new THREE.MeshStandardMaterial({ color: 0x34475c, roughness: 0.96 }),
  lens: new THREE.MeshStandardMaterial({
    color: 0x7fb4e0, transparent: true, opacity: 0.16, roughness: 0.04, metalness: 0.9, side: THREE.DoubleSide, depthWrite: false,
  }),
  tube: new THREE.MeshStandardMaterial({ color: 0xffffff, map: anodTex, roughness: 0.5, metalness: 0.78, side: THREE.DoubleSide }),
  white: new THREE.MeshBasicMaterial({ color: 0xe8e8dc }),
};

const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const Cz = (r, len, seg = 18, open = false) => {
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, open);
  g.rotateX(Math.PI / 2); // axis along z
  return g;
};
function add(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}
// limb segment from point a to point b (used for sleeves/forearms)
function limb(parent, mat, a, b, w) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  const m = new THREE.Mesh(B(w, w * 0.9, len), mat);
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  m.rotation.order = 'YXZ';
  m.rotation.set(-Math.asin(dy / len), Math.atan2(dx, dz), 0);
  parent.add(m);
  return m;
}
// a gloved finger: two knuckle segments
function finger(parent, x, y, z, w, len, rx = 0) {
  add(parent, B(w, w, len), M.glove, x, y, z, rx);
  add(parent, B(w * 0.9, w * 0.5, len * 0.5), M.knuckle, x, y + w * 0.4, z, rx);
}

// Left (support) hand that can leave the gun during a reload. Children are added in normal
// gun-local coordinates; the pivot sits at the palm so the whole hand can move and roll.
function leftPivot(g, P) {
  const pivot = new THREE.Group();
  pivot.position.set(P[0], P[1], P[2]);
  g.add(pivot);
  const inner = new THREE.Group();
  inner.position.set(-P[0], -P[1], -P[2]);
  pivot.add(inner);
  g.userData.lpivot = pivot;
  g.userData.lrest = P;
  return inner;
}

// flash sprite + light attached to a gun at its muzzle
function attachFlash(g, muzzle, size) {
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({
    map: starTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false,
  }));
  spr.position.copy(muzzle);
  spr.scale.setScalar(size);
  spr.visible = false;
  g.add(spr);
  const light = new THREE.PointLight(0xffa850, 0, 7, 2);
  light.position.copy(muzzle);
  g.add(light);
  g.userData.flashSprite = spr;
  g.userData.flashLight = light;
}

// =============================================================
//  M4A1 carbine: free-float rail, red-dot sight, STANAG magazine
//  gun-local axes: -z = forward (muzzle), +y = up, +x = right
// =============================================================
function buildRifle() {
  const g = new THREE.Group();

  // ---- lower receiver, magwell, trigger group ----
  add(g, B(0.036, 0.056, 0.19), M.anod, 0, 0, 0.005);
  add(g, B(0.034, 0.05, 0.072), M.anod, 0, -0.05, -0.045);                 // magwell
  add(g, B(0.003, 0.004, 0.075), M.steel, 0, -0.041, 0.005);               // trigger guard (bottom)
  add(g, B(0.003, 0.026, 0.004), M.steel, 0, -0.029, -0.032);              // guard front
  add(g, B(0.003, 0.02, 0.0035), M.steel, 0, -0.024, 0.0, 0.32);           // trigger
  add(g, B(0.006, 0.009, 0.012), M.steel, 0.019, -0.012, -0.028);          // mag release
  add(g, B(0.003, 0.012, 0.03), M.steel, -0.0185, 0.012, 0.02, 0, 0, 0.3); // selector lever
  add(g, B(0.03, 0.1, 0.042), M.poly, 0, -0.085, 0.078, -0.4);             // pistol grip
  add(g, B(0.032, 0.012, 0.045), M.poly, 0, -0.138, 0.098, -0.4);          // grip bottom

  // ---- upper receiver, charging handle, ejection port ----
  add(g, B(0.038, 0.05, 0.25), M.anod, 0, 0.054, -0.04);
  add(g, B(0.0425, 0.008, 0.025), M.anod, 0, 0.082, 0.1);                  // rear receiver step
  add(g, B(0.022, 0.011, 0.05), M.steel, 0, 0.088, 0.1);                   // charging handle latch
  add(g, B(0.002, 0.021, 0.05), M.dark, 0.0192, 0.056, -0.02);             // ejection port
  add(g, B(0.0015, 0.022, 0.054), M.anod, 0.0198, 0.062, -0.02, 0, 0, 0.12); // dust cover (cracked open)
  add(g, B(0.009, 0.012, 0.018), M.anod, 0.0225, 0.042, 0.03);             // forward assist

  // ---- flat-top rail running over receiver and handguard ----
  add(g, B(0.021, 0.007, 0.5), M.anod, 0, 0.0865, -0.17);
  for (let i = 0; i < 22; i++) add(g, B(0.0225, 0.0032, 0.0055), M.dark, 0, 0.0905, 0.075 - i * 0.0225);

  // ---- free-float handguard (octagonal profile) + M-LOK slots ----
  add(g, B(0.046, 0.044, 0.255), M.anod, 0, 0.054, -0.29);
  add(g, B(0.036, 0.036, 0.255), M.anod, 0, 0.054, -0.29, 0, 0, Math.PI / 4);
  for (let i = 0; i < 5; i++) {
    for (const sx of [-1, 1]) add(g, B(0.002, 0.011, 0.034), M.dark, sx * 0.0232, 0.054, -0.2 - i * 0.045);
    add(g, B(0.011, 0.002, 0.034), M.dark, 0, 0.0305, -0.2 - i * 0.045);   // bottom slots
  }
  add(g, B(0.05, 0.006, 0.012), M.anod, 0, 0.054, -0.425);                 // handguard end cap
  add(g, B(0.006, 0.014, 0.014), M.steel, 0, 0.026, -0.395);               // QD sling socket

  // ---- barrel, gas block, flash hider ----
  add(g, Cz(0.0085, 0.22), M.steel, 0, 0.054, -0.53);
  add(g, Cz(0.0115, 0.03), M.steel, 0, 0.054, -0.445);                      // gas block
  add(g, Cz(0.0125, 0.07), M.steel, 0, 0.054, -0.605);                      // flash hider
  for (let i = 0; i < 3; i++) {
    const a = i * (Math.PI * 2 / 3);
    add(g, B(0.0035, 0.014, 0.042), M.dark, Math.sin(a) * 0.0126, 0.054 + Math.cos(a) * 0.0126, -0.608, 0, 0, -a);
  }
  add(g, Cz(0.0062, 0.004, 12), M.dark, 0, 0.054, -0.641);                  // bore

  // folded backup iron sights
  add(g, B(0.012, 0.012, 0.03), M.anod, 0, 0.095, -0.4);
  add(g, B(0.014, 0.012, 0.03), M.anod, 0, 0.095, 0.065);

  // ---- buffer tube + collapsible stock ----
  add(g, Cz(0.0165, 0.2), M.anod, 0, 0.026, 0.19);
  add(g, B(0.04, 0.066, 0.15), M.poly, 0, 0.022, 0.21);
  add(g, B(0.03, 0.014, 0.12), M.poly, 0, 0.062, 0.215);                    // cheek rest
  add(g, B(0.038, 0.09, 0.018), M.rubber, 0, 0.012, 0.292);                 // butt pad
  add(g, B(0.012, 0.012, 0.012), M.steel, 0, -0.018, 0.17);                 // stock lever

  // ---- Aimpoint-style red dot sight (open tube so you see through it) ----
  const optic = new THREE.Group();
  g.add(optic);
  add(optic, B(0.021, 0.014, 0.065), M.anod, 0, 0.1, -0.11);                // mount
  add(optic, B(0.025, 0.007, 0.07), M.steel, 0, 0.0945, -0.11);             // rail clamp
  add(optic, Cz(0.0165, 0.082, 20, true), M.tube, 0, 0.1175, -0.11);        // main tube
  add(optic, Cz(0.0182, 0.014, 20, true), M.tube, 0, 0.1175, -0.147);       // front objective bell
  add(optic, Cz(0.0172, 0.012, 20, true), M.tube, 0, 0.1175, -0.073);       // rear eyepiece ring
  add(optic, new THREE.CircleGeometry(0.0158, 20), M.lens, 0, 0.1175, -0.1535); // front lens
  add(optic, new THREE.CircleGeometry(0.0150, 20), M.lens, 0, 0.1175, -0.0665); // rear lens
  add(optic, B(0.011, 0.011, 0.013), M.anod, 0.0195, 0.12, -0.11);          // brightness turret
  add(optic, B(0.011, 0.007, 0.011), M.steel, 0, 0.1365, -0.11);            // battery cap
  const dot = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture((() => {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const x = c.getContext('2d'); const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(255,60,40,1)'); gr.addColorStop(0.35, 'rgba(255,40,30,0.9)'); gr.addColorStop(1, 'rgba(255,0,0,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 32, 32); return c;
    })()),
    blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, fog: false,
  }));
  dot.position.set(0, 0.1175, -0.1);
  dot.scale.setScalar(0.0045);
  dot.renderOrder = 10;
  optic.add(dot);

  // ---- 30-round STANAG magazine with the characteristic forward curve ----
  const mag = new THREE.Group();
  mag.position.set(0, -0.075, -0.045);
  mag.userData.baseY = mag.position.y;
  mag.userData.hold = [-0.045, -0.095, -0.02];   // where the support hand grips it
  g.add(mag);
  for (let i = 0; i < 6; i++) {
    const seg = add(mag, B(0.0265, 0.034, 0.047), M.anod, 0, -i * 0.0295, -(i * i) * 0.0018, i * 0.075);
    for (let r = 0; r < 2; r++) add(seg, B(0.0272, 0.002, 0.036), M.dark, 0, -0.008 + r * 0.014, 0);
  }
  add(mag, B(0.028, 0.012, 0.05), M.rubber, 0, -0.178, -0.049, 0.42);       // floorplate
  g.userData.mag = mag;

  // ---- hands + sleeves (gloved, tactical) ----
  // right hand: wraps the pistol grip, index finger indexed along the receiver
  add(g, B(0.046, 0.062, 0.036), M.glove, 0.002, -0.075, 0.104, -0.4);      // palm / backstrap
  for (let i = 0; i < 3; i++) finger(g, 0.004, -0.062 - i * 0.017, 0.052 - i * 0.004, 0.0165, 0.04, -0.4);
  finger(g, 0.0105, -0.025, -0.002, 0.0158, 0.07);                          // index along guard
  finger(g, -0.021, -0.0, 0.07, 0.019, 0.055, 0.1);                         // thumb over the left side
  add(g, B(0.05, 0.04, 0.05), M.knuckle, 0.018, -0.04, 0.115, -0.4);        // wrist guard
  limb(g, M.sleeve, [0.02, -0.07, 0.125], [0.13, -0.3, 0.52], 0.066);
  add(g, B(0.07, 0.05, 0.03), M.glove, 0.026, -0.085, 0.135, -0.4);         // cuff

  // left hand: C-clamp under the handguard, thumb along the left side (leaves the gun on reload)
  const lh = leftPivot(g, [0, 0.018, -0.3]);
  add(lh, B(0.062, 0.03, 0.09), M.glove, 0, 0.018, -0.3);
  for (let i = 0; i < 4; i++) finger(lh, 0.0345, 0.034 + 0.0, -0.265 - i * 0.021, 0.0175, 0.032, 0);
  finger(lh, -0.034, 0.055, -0.3, 0.02, 0.07);                              // thumb
  add(lh, B(0.05, 0.012, 0.07), M.knuckle, 0, 0.001, -0.3);
  limb(lh, M.sleeve, [-0.01, 0.0, -0.255], [-0.22, -0.2, 0.2], 0.068);

  g.userData.muzzle = new THREE.Vector3(0, 0.054, -0.645);
  attachFlash(g, g.userData.muzzle.clone().add(new THREE.Vector3(0, 0, -0.04)), 0.26);
  return g;
}

// =============================================================
//  M9 pistol: serrated slide, 3-dot sights, ejection port
// =============================================================
function buildPistol() {
  const g = new THREE.Group();

  // frame, dust cover, trigger guard, trigger
  add(g, B(0.026, 0.026, 0.17), M.anod, 0, 0, -0.02);
  add(g, B(0.026, 0.018, 0.055), M.anod, 0, -0.008, -0.088);
  add(g, B(0.0035, 0.004, 0.062), M.steel, 0, -0.037, -0.052);
  add(g, B(0.0035, 0.026, 0.004), M.steel, 0, -0.025, -0.082);
  add(g, B(0.0035, 0.018, 0.004), M.steel, 0, -0.02, -0.043, 0.3);
  add(g, B(0.0035, 0.01, 0.022), M.steel, -0.0148, 0.012, 0.02);            // decocker / safety lever

  // grip with wrap-around panels and magazine base
  add(g, B(0.029, 0.09, 0.05), M.poly, 0, -0.068, 0.052, -0.17);
  add(g, B(0.0015, 0.075, 0.042), M.poly, 0.0155, -0.068, 0.052, -0.17);
  add(g, B(0.0015, 0.075, 0.042), M.poly, -0.0155, -0.068, 0.052, -0.17);
  // magazine: sits inside the grip, drops out the bottom on reload
  const pmag = new THREE.Group();
  pmag.userData.baseY = 0;
  pmag.userData.hold = [-0.04, -0.07, 0.05];
  g.add(pmag);
  add(pmag, B(0.0235, 0.098, 0.04), M.anod, 0, -0.07, 0.055, -0.17);        // magazine body
  add(pmag, B(0.032, 0.008, 0.054), M.rubber, 0, -0.118, 0.073, -0.17);     // magazine floorplate
  g.userData.mag = pmag;
  add(g, B(0.004, 0.012, 0.012), M.steel, 0, -0.112, 0.092);                // lanyard loop

  // slide (animated: moves back when you fire)
  const slide = new THREE.Group();
  slide.userData.baseZ = 0;
  g.add(slide);
  add(slide, B(0.03, 0.032, 0.19), M.anod, 0, 0.03, -0.02);                 // main slide body
  add(slide, B(0.0262, 0.024, 0.05), M.anod, 0, 0.026, -0.13);              // tapered nose
  for (let i = 0; i < 7; i++) {
    for (const sx of [-1, 1]) add(slide, B(0.0012, 0.026, 0.0022), M.dark, sx * 0.0151, 0.03, 0.064 - i * 0.0052); // rear serrations
  }
  add(slide, B(0.0018, 0.014, 0.046), M.dark, 0.0151, 0.037, -0.028);       // ejection port
  add(slide, B(0.0045, 0.01, 0.007), M.anod, 0, 0.0535, -0.1);              // front sight
  add(slide, B(0.0012, 0.003, 0.0012), M.white, 0, 0.056, -0.1);
  for (const sx of [-1, 1]) add(slide, B(0.0058, 0.008, 0.01), M.anod, sx * 0.0052, 0.0535, 0.068); // rear sight blades
  add(slide, B(0.0014, 0.0022, 0.0014), M.white, -0.0074, 0.0575, 0.064);
  add(slide, B(0.0014, 0.0022, 0.0014), M.white, 0.0074, 0.0575, 0.064);
  add(slide, B(0.0014, 0.0022, 0.0014), M.white, 0, 0.0577, -0.1);
  add(slide, B(0.007, 0.011, 0.012), M.steel, 0, 0.044, 0.083);             // exposed hammer
  g.userData.slide = slide;

  add(g, Cz(0.0068, 0.02, 14), M.steel, 0, 0.026, -0.143);                  // barrel tip
  add(g, Cz(0.0045, 0.004, 10), M.dark, 0, 0.026, -0.1535);                 // bore

  // ---- two-handed grip ----
  // right hand wraps the grip
  add(g, B(0.03, 0.07, 0.03), M.glove, 0.014, -0.058, 0.095, -0.17);
  for (let i = 0; i < 3; i++) finger(g, 0.0, -0.05 - i * 0.017, 0.028, 0.0165, 0.036, 0);
  finger(g, 0.0125, -0.022, -0.04, 0.0145, 0.06);                           // trigger finger along the frame
  // left hand wraps over/around the right, thumb forward on the frame (leaves the gun on reload)
  const lh = leftPivot(g, [-0.025, -0.052, 0.06]);
  add(lh, B(0.022, 0.06, 0.05), M.glove, -0.025, -0.052, 0.06, -0.17);
  for (let i = 0; i < 3; i++) finger(lh, -0.003, -0.056 - i * 0.017, 0.022, 0.0165, 0.036, 0);
  finger(lh, -0.0185, 0.004, -0.03, 0.0175, 0.075);                         // left thumb
  limb(g, M.sleeve, [0.02, -0.06, 0.115], [0.14, -0.24, 0.5], 0.062);
  limb(lh, M.sleeve, [-0.03, -0.055, 0.09], [-0.15, -0.24, 0.5], 0.062);

  g.userData.muzzle = new THREE.Vector3(0, 0.026, -0.155);
  attachFlash(g, g.userData.muzzle.clone().add(new THREE.Vector3(0, 0, -0.03)), 0.17);
  return g;
}

// =============================================================
//  Desert Eagle .50 AE: big shroud, ribbed top rail, heavy slide
// =============================================================
function buildDeagle() {
  const g = new THREE.Group();
  add(g, B(0.03, 0.03, 0.2), M.steel, 0, 0, -0.03);
  add(g, B(0.03, 0.02, 0.07), M.steel, 0, -0.012, -0.125);
  add(g, B(0.0035, 0.004, 0.066), M.steel, 0, -0.04, -0.05);
  add(g, B(0.0035, 0.028, 0.004), M.steel, 0, -0.027, -0.085);
  add(g, B(0.0035, 0.018, 0.004), M.steel, 0, -0.021, -0.043, 0.3);
  add(g, B(0.0035, 0.011, 0.024), M.steel, -0.0158, 0.013, 0.03);
  add(g, B(0.0035, 0.008, 0.012), M.steel, -0.0158, 0.0, 0.06);
  add(g, B(0.033, 0.1, 0.056), M.poly, 0, -0.072, 0.06, -0.17);
  add(g, B(0.0015, 0.08, 0.046), M.rubber, 0.0172, -0.072, 0.06, -0.17);
  add(g, B(0.0015, 0.08, 0.046), M.rubber, -0.0172, -0.072, 0.06, -0.17);
  const pmag = new THREE.Group();
  pmag.userData.baseY = 0;
  pmag.userData.hold = [-0.04, -0.07, 0.05];
  g.add(pmag);
  add(pmag, B(0.025, 0.105, 0.044), M.dark, 0, -0.075, 0.063, -0.17);
  add(pmag, B(0.034, 0.008, 0.058), M.rubber, 0, -0.127, 0.082, -0.17);
  g.userData.mag = pmag;

  const slide = new THREE.Group();
  slide.userData.baseZ = 0;
  g.add(slide);
  add(slide, B(0.034, 0.036, 0.215), M.anod, 0, 0.033, 0.0);
  add(slide, B(0.032, 0.034, 0.1), M.anod, 0, 0.032, -0.155);
  add(slide, B(0.018, 0.006, 0.3), M.dark, 0, 0.0525, -0.075);
  for (let i = 0; i < 14; i++) add(slide, B(0.019, 0.0025, 0.004), M.steel, 0, 0.0562, -0.205 + i * 0.0205);
  for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) add(slide, B(0.0012, 0.03, 0.0024), M.dark, sx * 0.0172, 0.033, 0.075 - i * 0.0055);
  add(slide, B(0.0018, 0.016, 0.05), M.dark, 0.0172, 0.04, -0.03);
  add(slide, B(0.005, 0.011, 0.008), M.anod, 0, 0.0605, -0.2);
  add(slide, B(0.0012, 0.003, 0.0012), M.white, 0, 0.0635, -0.2);
  for (const sx of [-1, 1]) add(slide, B(0.0065, 0.009, 0.01), M.anod, sx * 0.0058, 0.0605, 0.09);
  add(slide, B(0.0014, 0.0022, 0.0014), M.white, -0.0082, 0.0645, 0.086);
  add(slide, B(0.0014, 0.0022, 0.0014), M.white, 0.0082, 0.0645, 0.086);
  g.userData.slide = slide;

  add(g, Cz(0.0105, 0.016, 14), M.steel, 0, 0.032, -0.208);
  add(g, Cz(0.0072, 0.004, 12), M.dark, 0, 0.032, -0.217);

  add(g, B(0.032, 0.075, 0.032), M.glove, 0.014, -0.06, 0.1, -0.17);
  for (let i = 0; i < 3; i++) finger(g, 0.0, -0.052 - i * 0.017, 0.03, 0.0165, 0.038, 0);
  finger(g, 0.0125, -0.022, -0.04, 0.0145, 0.06);
  const lh = leftPivot(g, [-0.025, -0.055, 0.065]);
  add(lh, B(0.022, 0.06, 0.05), M.glove, -0.025, -0.055, 0.065, -0.17);
  for (let i = 0; i < 3; i++) finger(lh, -0.003, -0.058 - i * 0.017, 0.024, 0.0165, 0.036, 0);
  finger(lh, -0.0185, 0.004, -0.03, 0.0175, 0.075);
  limb(g, M.sleeve, [0.02, -0.062, 0.12], [0.14, -0.24, 0.5], 0.062);
  limb(lh, M.sleeve, [-0.03, -0.058, 0.095], [-0.15, -0.24, 0.5], 0.062);

  g.userData.muzzle = new THREE.Vector3(0, 0.032, -0.22);
  attachFlash(g, g.userData.muzzle.clone().add(new THREE.Vector3(0, 0, -0.03)), 0.26);
  return g;
}

// =============================================================
//  shared pieces for the long guns below
// =============================================================
const woodTex = canvasTex(128, (g, s) => {
  g.fillStyle = '#6a482a'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = `rgba(${rand(25, 50)},${rand(15, 30)},8,${rand(0.15, 0.4)})`;
    g.lineWidth = rand(0.6, 2);
    const y = Math.random() * s;
    g.beginPath(); g.moveTo(0, y);
    g.bezierCurveTo(s * 0.3, y + rand(-6, 6), s * 0.6, y + rand(-6, 6), s, y + rand(-4, 4));
    g.stroke();
  }
});
M.wood = new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodTex, roughness: 0.55, metalness: 0.02 });

// lower receiver + magwell + trigger group + pistol grip
function baseLower(g, len = 0.19, gripZ = 0.078) {
  add(g, B(0.036, 0.056, len), M.anod, 0, 0, 0.005);
  add(g, B(0.034, 0.05, 0.072), M.anod, 0, -0.05, -0.045);
  add(g, B(0.003, 0.004, 0.075), M.steel, 0, -0.041, 0.005);
  add(g, B(0.003, 0.026, 0.004), M.steel, 0, -0.029, -0.032);
  add(g, B(0.003, 0.02, 0.0035), M.steel, 0, -0.024, 0.0, 0.32);
  add(g, B(0.03, 0.1, 0.042), M.poly, 0, -0.085, gripZ, -0.4);
  add(g, B(0.032, 0.012, 0.045), M.poly, 0, -0.138, gripZ + 0.02, -0.4);
}

// right hand on the pistol grip, left hand cupped under the fore-end at (foreZ, foreY)
function gripHandsLong(g, foreZ, foreY) {
  add(g, B(0.046, 0.062, 0.036), M.glove, 0.002, -0.075, 0.104, -0.4);
  for (let i = 0; i < 3; i++) finger(g, 0.004, -0.062 - i * 0.017, 0.052 - i * 0.004, 0.0165, 0.04, -0.4);
  finger(g, 0.0105, -0.025, -0.002, 0.0158, 0.07);
  finger(g, -0.021, 0.0, 0.07, 0.019, 0.055, 0.1);
  add(g, B(0.05, 0.04, 0.05), M.knuckle, 0.018, -0.04, 0.115, -0.4);
  limb(g, M.sleeve, [0.02, -0.07, 0.125], [0.13, -0.3, 0.52], 0.066);
  add(g, B(0.07, 0.05, 0.03), M.glove, 0.026, -0.085, 0.135, -0.4);
  leftHandUnder(g, g, foreZ, foreY, true);
}
function leftHandUnder(g, parent, foreZ, foreY, animated = false) {
  let host = parent, arm = g;
  if (animated) { host = arm = leftPivot(g, [0, foreY - 0.036, foreZ]); }
  add(host, B(0.062, 0.03, 0.09), M.glove, 0, foreY - 0.036, foreZ);
  for (let i = 0; i < 4; i++) finger(host, 0.0345, foreY - 0.02, foreZ + 0.035 - i * 0.021, 0.0175, 0.032, 0);
  finger(host, -0.034, foreY + 0.001, foreZ, 0.02, 0.07);
  add(host, B(0.05, 0.012, 0.07), M.knuckle, 0, foreY - 0.053, foreZ);
  limb(arm, M.sleeve, [-0.01, foreY - 0.054, foreZ + 0.045], [-0.22, -0.2, 0.2], 0.068);
}

// curved/straight magazine as an animatable group (drops out on reload)
function buildMag(g, x, y, z, segs, w, segH, depth, curve, curveZ) {
  const mag = new THREE.Group();
  mag.position.set(x, y, z);
  mag.userData.baseY = y;
  mag.userData.hold = [-0.045, -0.095, -0.02];
  g.add(mag);
  for (let i = 0; i < segs; i++) {
    const seg = add(mag, B(w, segH + 0.004, depth), M.anod, 0, -i * segH, -(i * i) * curveZ, i * curve);
    add(seg, B(w + 0.0007, 0.002, depth * 0.76), M.dark, 0, 0.007, 0);
  }
  add(mag, B(w + 0.002, 0.012, depth + 0.004), M.rubber, 0, -segs * segH - 0.004, -((segs - 1) ** 2) * curveZ - 0.003, (segs - 1) * curve);
  g.userData.mag = mag;
}

// =============================================================
//  H&K UMP45: polymer receiver, top Picatinny rail, vented handguard, skeletal folding stock
// =============================================================
function buildSMG() {
  const g = new THREE.Group();
  baseLower(g, 0.17, 0.07);
  add(g, B(0.046, 0.06, 0.31), M.poly, 0, 0.044, -0.06);                   // polymer upper receiver
  add(g, B(0.02, 0.008, 0.3), M.steel, 0, 0.0795, -0.07);                  // top rail
  for (let i = 0; i < 11; i++) add(g, B(0.021, 0.0026, 0.007), M.dark, 0, 0.0838, -0.2 + i * 0.026);
  add(g, B(0.002, 0.02, 0.045), M.dark, 0.0232, 0.055, -0.03);             // ejection port (right)
  add(g, B(0.003, 0.012, 0.012), M.steel, 0.0236, 0.05, 0.0);              // deflector
  add(g, B(0.013, 0.016, 0.055), M.steel, -0.0265, 0.066, -0.16);          // charging handle (left, forward)
  add(g, B(0.056, 0.056, 0.17), M.poly, 0, 0.036, -0.275);                 // vented handguard
  for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) add(g, B(0.0016, 0.022, 0.012), M.dark, sx * 0.0284, 0.036, -0.215 - i * 0.026);
  add(g, B(0.012, 0.012, 0.1), M.steel, 0, 0.0035, -0.28);                 // under-rail stub
  add(g, Cz(0.0105, 0.05), M.steel, 0, 0.038, -0.388);                     // barrel
  add(g, Cz(0.0125, 0.026, 14), M.dark, 0, 0.038, -0.42);                  // muzzle device
  for (let i = 0; i < 3; i++) add(g, Cz(0.0132, 0.003, 14), M.steel, 0, 0.038, -0.412 - i * 0.008);
  add(g, Cz(0.0072, 0.004, 12), M.dark, 0, 0.038, -0.434);                 // bore
  // front sight: post inside a hood ring
  add(g, B(0.0018, 0.016, 0.012), M.steel, -0.008, 0.092, -0.35);
  add(g, B(0.0018, 0.016, 0.012), M.steel, 0.008, 0.092, -0.35);
  add(g, B(0.018, 0.002, 0.012), M.steel, 0, 0.1, -0.35);
  add(g, B(0.002, 0.015, 0.002), M.steel, 0, 0.09, -0.35);
  // rear aperture on the rail
  add(g, B(0.006, 0.02, 0.012), M.steel, -0.009, 0.093, 0.02);
  add(g, B(0.006, 0.02, 0.012), M.steel, 0.009, 0.093, 0.02);
  add(g, B(0.024, 0.005, 0.012), M.steel, 0, 0.1, 0.02);
  // skeletal folding stock (polymer frame, rubber pad)
  add(g, B(0.034, 0.05, 0.03), M.poly, 0, 0.04, 0.115);                    // hinge block
  add(g, B(0.012, 0.012, 0.2), M.poly, 0, 0.064, 0.22);
  add(g, B(0.012, 0.012, 0.22), M.poly, 0, 0.0, 0.215, -0.08);
  add(g, B(0.012, 0.07, 0.012), M.poly, 0, 0.03, 0.2);
  add(g, B(0.036, 0.1, 0.014), M.rubber, 0, 0.016, 0.325);
  buildMag(g, 0, -0.07, -0.045, 6, 0.027, 0.032, 0.056, 0.02, 0.0008);   // straight .45 magazine
  gripHandsLong(g, -0.275, 0.036);
  g.userData.muzzle = new THREE.Vector3(0, 0.038, -0.435);
  attachFlash(g, g.userData.muzzle.clone().add(new THREE.Vector3(0, 0, -0.04)), 0.22);
  return g;
}

// =============================================================
//  DBS double-barrel shotgun (side-by-side): break action, wood stock + forend, twin triggers.
//  The barrels + forend hinge down on reload (userData.barrels, pivot at the hinge pin).
// =============================================================
const DBS_PIVOT = { y: 0.04, z: -0.07 };
function buildShotgun() {
  const g = new THREE.Group();
  add(g, B(0.048, 0.064, 0.15), M.steel, 0, 0.022, 0.0);                   // action body
  add(g, B(0.0022, 0.03, 0.09), M.dark, 0.0245, 0.026, 0.0);               // engraving panel (right)
  add(g, B(0.0022, 0.03, 0.09), M.dark, -0.0245, 0.026, 0.0);              // engraving panel (left)
  add(g, B(0.006, 0.004, 0.05), M.steel, 0, 0.056, 0.035, 0, 0.45);        // top lever
  add(g, B(0.01, 0.006, 0.012), M.steel, 0, 0.056, 0.012);                 // safety slide
  add(g, B(0.004, 0.004, 0.09), M.steel, 0, -0.01, 0.03);                  // trigger guard (bottom)
  add(g, B(0.004, 0.03, 0.004), M.steel, 0, -0.025, -0.012);               // guard front
  add(g, B(0.004, 0.03, 0.004), M.steel, 0, -0.025, 0.07);                 // guard rear
  add(g, B(0.003, 0.02, 0.003), M.steel, 0, -0.014, 0.02, 0.3);            // front trigger
  add(g, B(0.003, 0.02, 0.003), M.steel, 0, -0.014, 0.042, 0.3);           // rear trigger
  // wooden stock with checkering panel and recoil pad
  add(g, B(0.04, 0.055, 0.11), M.wood, 0, 0.012, 0.135, 0.03);
  add(g, B(0.042, 0.09, 0.21), M.wood, 0, -0.004, 0.285, 0.1);
  for (let i = 0; i < 6; i++) add(g, B(0.0432, 0.002, 0.02), M.dark, 0, 0.013 - i * 0.0004, 0.2 + i * 0.0, 0.1);
  add(g, B(0.044, 0.1, 0.02), M.rubber, 0, -0.005, 0.395, 0.1);

  // hinged barrel assembly
  const bar = new THREE.Group();
  g.add(bar);
  for (const sx of [-1, 1]) {
    add(bar, Cz(0.0118, 0.55), M.steel, sx * 0.0125, 0.04, -0.345);
    add(bar, Cz(0.0082, 0.004, 14), M.dark, sx * 0.0125, 0.04, -0.62);      // bores
    add(bar, Cz(0.0122, 0.012, 14), M.steel, sx * 0.0125, 0.04, -0.612);    // muzzle bands
  }
  add(bar, B(0.014, 0.0045, 0.54), M.steel, 0, 0.0555, -0.345);            // rib
  add(bar, Cz(0.0034, 0.003, 8), M.white, 0, 0.0618, -0.6);                // bead
  add(bar, B(0.05, 0.034, 0.2), M.wood, 0, 0.0, -0.21);                    // forend
  for (let i = 0; i < 6; i++) add(bar, B(0.0522, 0.0022, 0.006), M.dark, 0, 0.012, -0.135 - i * 0.026);
  add(bar, B(0.012, 0.022, 0.02), M.steel, 0, 0.0, -0.325);                // forend tip
  add(bar, B(0.056, 0.028, 0.03), M.steel, 0, 0.04, -0.075);               // lug at the hinge
  g.userData.barrels = bar;
  leftHandUnder(g, bar, -0.21, 0.0);

  // shells that appear in the open breech while reloading
  const shells = new THREE.Group();
  for (const sx of [-1, 1]) {
    add(shells, new THREE.CylinderGeometry(0.0105, 0.0105, 0.07, 12).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb02a22, roughness: 0.6 }), sx * 0.0125, 0.052, -0.04);
    add(shells, new THREE.CylinderGeometry(0.0108, 0.0108, 0.016, 12).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc8a24a, metalness: 0.8, roughness: 0.35 }), sx * 0.0125, 0.052, -0.0);
  }
  shells.visible = false;
  g.add(shells);
  g.userData.shells = shells;

  // right hand around the slim stock wrist
  add(g, B(0.046, 0.06, 0.05), M.glove, 0.002, -0.02, 0.105);
  for (let i = 0; i < 3; i++) finger(g, 0.004, -0.014 - i * 0.017, 0.062, 0.0165, 0.04);
  finger(g, 0.0105, -0.03, 0.03, 0.0158, 0.06);
  finger(g, -0.021, 0.012, 0.09, 0.019, 0.05, 0.1);
  add(g, B(0.05, 0.04, 0.05), M.knuckle, 0.018, 0.0, 0.12);
  limb(g, M.sleeve, [0.02, -0.03, 0.14], [0.13, -0.3, 0.52], 0.066);

  g.userData.muzzle = new THREE.Vector3(0, 0.04, -0.625);
  attachFlash(g, g.userData.muzzle.clone().add(new THREE.Vector3(0, 0, -0.05)), 0.46);
  return g;
}

// =============================================================
//  SR-25 marksman rifle: long free-float barrel, bipod, 3-9x scope
//  (when you aim, the game switches to a full scope overlay)
// =============================================================
function buildDMR() {
  const g = new THREE.Group();
  baseLower(g, 0.2, 0.08);
  add(g, B(0.038, 0.05, 0.28), M.anod, 0, 0.054, -0.05);                   // upper
  add(g, B(0.002, 0.021, 0.05), M.dark, 0.0192, 0.056, -0.03);             // ejection port
  add(g, B(0.021, 0.007, 0.62), M.anod, 0, 0.0865, -0.2);                  // rail
  for (let i = 0; i < 26; i++) add(g, B(0.0225, 0.0032, 0.0055), M.dark, 0, 0.0905, 0.1 - i * 0.0225);
  add(g, B(0.046, 0.044, 0.34), M.anod, 0, 0.054, -0.34);                  // long handguard
  add(g, B(0.036, 0.036, 0.34), M.anod, 0, 0.054, -0.34, 0, 0, Math.PI / 4);
  for (let i = 0; i < 7; i++) for (const sx of [-1, 1]) add(g, B(0.002, 0.011, 0.034), M.dark, sx * 0.0232, 0.054, -0.2 - i * 0.045);
  add(g, Cz(0.0095, 0.34), M.steel, 0, 0.054, -0.64);                      // heavy barrel
  add(g, Cz(0.0135, 0.07), M.steel, 0, 0.054, -0.805);                     // flash hider
  for (let i = 0; i < 3; i++) {
    const a = i * (Math.PI * 2 / 3);
    add(g, B(0.0035, 0.015, 0.042), M.dark, Math.sin(a) * 0.0136, 0.054 + Math.cos(a) * 0.0136, -0.808, 0, 0, -a);
  }
  // folded bipod
  add(g, B(0.03, 0.016, 0.022), M.anod, 0, 0.026, -0.5);
  for (const sx of [-1, 1]) add(g, B(0.007, 0.007, 0.15), M.steel, sx * 0.013, 0.014, -0.57);
  // buffer tube + fixed stock with adjustable cheek riser
  add(g, Cz(0.0165, 0.18), M.anod, 0, 0.026, 0.19);
  add(g, B(0.04, 0.078, 0.2), M.poly, 0, 0.022, 0.23);
  add(g, B(0.03, 0.022, 0.12), M.poly, 0, 0.076, 0.22);
  add(g, B(0.038, 0.096, 0.018), M.rubber, 0, 0.01, 0.335);
  buildMag(g, 0, -0.075, -0.045, 4, 0.028, 0.03, 0.05, 0.03, 0.0008);

  // ---- 3-9x scope on rings ----
  const sc = new THREE.Group();
  g.add(sc);
  for (const z of [-0.13, -0.01]) {
    add(sc, B(0.024, 0.02, 0.02), M.anod, 0, 0.105, z);
    add(sc, Cz(0.0205, 0.018, 18, true), M.tube, 0, 0.13, z);
  }
  add(sc, Cz(0.0165, 0.27, 20, true), M.tube, 0, 0.13, -0.07);             // main tube
  add(sc, Cz(0.0275, 0.075, 20, true), M.tube, 0, 0.13, -0.225);           // objective bell
  add(sc, Cz(0.0215, 0.05, 20, true), M.tube, 0, 0.13, 0.085);             // eyepiece
  add(sc, new THREE.CircleGeometry(0.0268, 20), M.lens, 0, 0.13, -0.2625);
  add(sc, new THREE.CircleGeometry(0.0205, 20), M.lens, 0, 0.13, 0.06);
  add(sc, B(0.016, 0.014, 0.016), M.anod, 0, 0.1555, -0.07);               // elevation turret
  add(sc, B(0.014, 0.016, 0.016), M.anod, 0.0215, 0.13, -0.07);            // windage turret
  add(sc, B(0.006, 0.006, 0.05), M.steel, -0.0215, 0.13, -0.15);           // parallax knob
  g.userData.scopeAxisY = 0.13;
  // bolt handle on the right side of the receiver (animated after each shot)
  const bolt = new THREE.Group();
  g.add(bolt);
  add(bolt, B(0.006, 0.006, 0.03), M.steel, 0.026, 0.058, -0.04);
  add(bolt, Cz(0.008, 0.01), M.steel, 0.034, 0.058, -0.04);
  g.userData.bolt = bolt;

  gripHandsLong(g, -0.36, 0.054);
  g.userData.muzzle = new THREE.Vector3(0, 0.054, -0.845);
  attachFlash(g, g.userData.muzzle.clone().add(new THREE.Vector3(0, 0, -0.04)), 0.34);
  return g;
}

// ---------------------------------------------------------------
// Reload choreography. `p` is the plan from player.js (t = seconds into the reload).
// Everything is expressed in "magazine space": mo = how far below the magwell (1 = 20 cm),
// x = sideways offset. The support hand follows the magazine while it holds it.
//
//   grab   hand leaves the handguard and closes on the mag
//   pull   mag is dragged out of the well and let go (falls to the floor)
//   pouch  hand dips away to fetch a fresh mag
//   fetch  fresh mag comes up into view
//   miss*  mag jabs at the wrong spot, strikes the side of the well, bounces off
//   slip   mag squirts out of the fingers and falls; hand scrabbles for another
//   seat   mag pushed home, palm slap
//   bolt   hand returns to the handguard, bolt released (gun jolts)
//
// vis = is the magazine in the gun/hand (false while it is falling or in the pouch)
// grab = 0 hand on its resting hold .. 1 hand at the magazine (hmo/hx say where)
// bump = impulse (0..1) that jolts the whole gun: a strike, the slap, the bolt release
// ---------------------------------------------------------------
const ease = (k) => k * k * (3 - 2 * k);
const clamp01 = (k) => Math.max(0, Math.min(1, k));
const mixv = (a, b, u) => a + (b - a) * u;
export function reloadPose(p) {
  const t = p.t;
  const T1 = p.tGrab, Td = T1 + 0.4 * p.tEject, T2 = T1 + p.tEject, T3 = T2 + p.tFetch;
  const o = { vis: true, mo: 0, x: 0, rz: 0, grab: 1, hmo: 0, hx: 0, bump: 0 };
  const strike = (k) => Math.exp(-Math.pow((k - 0.5) / 0.09, 2));

  if (t < T1) { o.grab = ease(clamp01(t / T1)); return o; }                                      // grab
  if (t < Td) { const e = ease((t - T1) / (Td - T1)); o.mo = o.hmo = 0.7 * e; o.rz = Math.sin(e * 6) * 0.03; return o; } // pull
  if (t < T2) { const e = ease((t - Td) / (T2 - Td)); o.vis = false; o.hmo = mixv(0.7, 1.8, e); o.hx = -0.05 * e; return o; } // pouch
  if (t < T3) {                                                                                  // fetch
    const k = (t - T2) / p.tFetch, e = ease(k);
    o.vis = k > 0.3; o.mo = o.hmo = mixv(1.8, 0.4, e); o.x = o.hx = -0.05 * (1 - e);
    return o;
  }
  let s = T3;
  for (let i = 0; i < p.misses; i++) {                                                           // missed attempts
    if (t < s + p.missT) {
      const k = (t - s) / p.missT, xs = p.xs[i];
      if (k < 0.45) { const u = ease(k / 0.45); o.mo = o.hmo = mixv(0.4, 0.07, u); o.x = o.hx = xs * u; o.rz = xs * 4 * u; }
      else if (k < 0.55) { o.mo = o.hmo = 0.07; o.x = o.hx = xs; o.rz = xs * 4; }                // strikes the side of the well
      else {
        const u = ease((k - 0.55) / 0.45);
        o.mo = o.hmo = mixv(0.07, 0.4, u); o.x = o.hx = xs * (1 - u);
        o.rz = xs * 4 * (1 - u) + Math.sin(u * 10) * 0.05 * (1 - u);                              // wobbles as it bounces off
      }
      o.bump = strike(k);
      return o;
    }
    s += p.missT;
  }
  if (p.slip) {                                                                                  // slips out of the hand
    if (t < s + p.slipT) {
      const k = (t - s) / p.slipT;
      if (k < 0.1) { o.mo = o.hmo = 0.4; o.rz = Math.sin(k * 260) * 0.05; }                      // loosening grip, fingers twitching
      else if (k < 0.35) { const u = ease((k - 0.1) / 0.25); o.vis = false; o.hmo = mixv(0.4, 1.0, u); } // hand snatches at the falling mag
      else if (k < 0.55) { const u = ease((k - 0.35) / 0.2); o.vis = false; o.hmo = mixv(1.0, 1.8, u); o.hx = -0.05 * u; } // back to the pouch
      else { const u = ease((k - 0.55) / 0.45); o.mo = o.hmo = mixv(1.8, 0.4, u); o.x = o.hx = -0.05 * (1 - u); }       // fresh mag up again
      return o;
    }
    s += p.slipT;
  }
  if (t < s + p.tIns) {                                                                          // seat
    const k = (t - s) / p.tIns;
    if (k < 0.7) { const u = ease(k / 0.7); o.mo = o.hmo = mixv(0.4, 0, u); o.x = o.hx = Math.sin(u * 14) * 0.003 * (1 - u); }
    else { const u = (k - 0.7) / 0.3; o.mo = o.hmo = -0.05 * Math.sin(u * Math.PI); o.bump = 0.8 * Math.exp(-u * 5); } // palm slap
    return o;
  }
  const k = clamp01((t - s - p.tIns) / p.tBolt);                                                 // bolt
  o.grab = 1 - ease(clamp01(k / 0.65));
  o.bump = 0.9 * Math.exp(-Math.pow((k - 0.25) / 0.1, 2));
  return o;
}

// =============================================================
//  Karambit: curved claw blade, finger ring, textured handle, reverse grip
// =============================================================
function buildKarambit() {
  const g = new THREE.Group();
  // handle with finger grooves
  add(g, B(0.03, 0.034, 0.11), M.poly, 0, 0, 0);
  for (let i = 0; i < 4; i++) add(g, B(0.032, 0.006, 0.012), M.dark, 0, 0.0, -0.035 + i * 0.024);
  add(g, B(0.034, 0.038, 0.012), M.steel, 0, 0, -0.058);               // bolster
  // finger ring at the back
  add(g, B(0.006, 0.05, 0.008), M.steel, 0, -0.03, 0.075);
  add(g, B(0.006, 0.008, 0.04), M.steel, 0, -0.052, 0.092);
  add(g, B(0.006, 0.05, 0.008), M.steel, 0, -0.03, 0.109);
  add(g, B(0.006, 0.008, 0.04), M.steel, 0, -0.008, 0.092);
  // blade: arc that sweeps forward and curls down into a hooked tip
  const R = 0.13;
  for (let i = 0; i < 9; i++) {
    const a = i * 0.2, len = 0.04, taper = 1 - i * 0.085;
    const y = -0.01 - (1 - Math.cos(a)) * R * 0.9;
    const z = -0.068 - Math.sin(a) * R;
    const seg = add(g, B(0.004, 0.032 * taper, len), M.steel, 0, y, z, a * 0.9, 0, 0);
    seg.position.y -= 0.0;
    add(g, B(0.0046, 0.004, len), M.dark, 0, y + 0.014 * taper, z, a * 0.9, 0, 0);   // spine
  }
  add(g, Cz(0.004, 0.006, 8), M.dark, 0, 0.0, -0.065);                  // blade pivot screw
  // gloved fist wrapped round the handle, forearm angling back and down
  add(g, B(0.056, 0.05, 0.085), M.glove, 0, 0.012, 0.0);
  for (let i = 0; i < 4; i++) add(g, B(0.014, 0.014, 0.05), M.glove, 0.032, -0.02 + i * 0.0, -0.03 + i * 0.022, 0, 0, 0);
  add(g, B(0.03, 0.03, 0.04), M.glove, -0.026, 0.02, -0.04);            // thumb
  add(g, B(0.05, 0.02, 0.07), M.knuckle, 0, 0.04, 0.0);                 // back of hand
  limb(g, M.sleeve, [0.01, 0.03, 0.04], [0.07, -0.08, 0.5], 0.075);
  g.userData.muzzle = new THREE.Vector3(0, -0.12, -0.3);
  return g;
}

// balisong (butterfly knife): two hinged handles, blade swings out of the channel
function buildBalisong() {
  const g = new THREE.Group();
  const bladeG = new THREE.Group();                       // blade + pivot at the hinge
  const h1 = new THREE.Group(), h2 = new THREE.Group();   // two handles
  add(bladeG, B(0.004, 0.03, 0.15), M.steel, 0, 0, -0.075);
  add(bladeG, B(0.0046, 0.006, 0.15), M.dark, 0, 0.014, -0.075);
  add(bladeG, B(0.004, 0.022, 0.03), M.steel, 0, 0.002, -0.165, 0.35, 0, 0);   // tip
  add(h1, B(0.012, 0.03, 0.115), M.poly, 0.012, 0, -0.057);
  add(h2, B(0.012, 0.03, 0.115), M.poly, -0.012, 0, -0.057);
  for (let i = 0; i < 4; i++) { add(h1, B(0.0125, 0.006, 0.01), M.dark, 0.012, 0, -0.02 - i * 0.022); add(h2, B(0.0125, 0.006, 0.01), M.dark, -0.012, 0, -0.02 - i * 0.022); }
  add(g, Cz(0.005, 0.04, 8), M.steel, 0, 0, 0, 0, 0, Math.PI / 2);      // hinge pins
  g.add(bladeG); g.add(h1); g.add(h2);
  // gloved hand + forearm
  add(g, B(0.056, 0.05, 0.085), M.glove, 0, 0.012, 0.03);
  add(g, B(0.05, 0.02, 0.07), M.knuckle, 0, 0.04, 0.03);
  limb(g, M.sleeve, [0.01, 0.03, 0.07], [0.07, -0.08, 0.5], 0.075);
  g.userData.bal = { bladeG, h1, h2 };
  g.userData.muzzle = new THREE.Vector3(0, -0.02, -0.24);
  return g;
}

// =============================================================
//  AK-74: stamped receiver, gas tube, wooden furniture, slant muzzle brake, curved mag
// =============================================================
function buildAK() {
  const g = new THREE.Group();
  baseLower(g, 0.2, 0.078);
  add(g, B(0.038, 0.034, 0.3), M.steel, 0, 0.044, -0.03);                  // receiver body
  add(g, B(0.034, 0.016, 0.26), M.anod, 0, 0.068, -0.05);                  // dust cover
  add(g, B(0.002, 0.02, 0.05), M.dark, 0.0195, 0.05, -0.02);               // ejection port
  add(g, B(0.012, 0.012, 0.03), M.steel, 0.026, 0.05, -0.05);              // charging handle
  add(g, Cz(0.0125, 0.26), M.steel, 0, 0.081, -0.34);                      // gas tube
  add(g, B(0.046, 0.034, 0.2), M.wood, 0, 0.03, -0.3);                     // lower handguard
  add(g, B(0.04, 0.03, 0.2), M.wood, 0, 0.058, -0.3);                      // upper handguard
  add(g, Cz(0.0085, 0.36), M.steel, 0, 0.044, -0.42);                      // barrel
  add(g, B(0.012, 0.045, 0.03), M.steel, 0, 0.068, -0.545);                // front sight tower
  add(g, B(0.0022, 0.02, 0.002), M.steel, 0, 0.1, -0.545);                 // front post (top y=0.11)
  for (const sx of [-1, 1]) add(g, B(0.002, 0.014, 0.012), M.steel, sx * 0.011, 0.1, -0.545); // post guards
  add(g, Cz(0.0145, 0.075), M.steel, 0, 0.044, -0.62);                     // muzzle brake
  add(g, B(0.03, 0.002, 0.03), M.dark, 0, 0.044, -0.65);
  add(g, B(0.012, 0.014, 0.05), M.steel, 0, 0.088, -0.12);                 // rear sight base
  for (const sx of [-1, 1]) add(g, B(0.005, 0.01, 0.012), M.steel, sx * 0.006, 0.098, -0.125); // notch blades
  add(g, B(0.04, 0.075, 0.24), M.wood, 0, 0.0, 0.21);                      // wooden stock
  add(g, B(0.038, 0.09, 0.014), M.rubber, 0, -0.005, 0.335);
  buildMag(g, 0, -0.075, -0.06, 7, 0.028, 0.03, 0.05, 0.11, 0.0042);
  gripHandsLong(g, -0.3, 0.03);
  g.userData.muzzle = new THREE.Vector3(0, 0.044, -0.655);
  attachFlash(g, g.userData.muzzle.clone().add(new THREE.Vector3(0, 0, -0.04)), 0.3);
  return g;
}

// =============================================================
//  AS VAL: integrally suppressed carbine, perforated can, side-folding skeletal stock
// =============================================================
function buildVAL() {
  const g = new THREE.Group();
  baseLower(g, 0.18, 0.074);
  add(g, B(0.04, 0.056, 0.3), M.dark, 0, 0.042, -0.04);                    // stamped receiver
  add(g, B(0.036, 0.012, 0.27), M.steel, 0, 0.074, -0.05);                 // dust cover
  add(g, B(0.002, 0.02, 0.05), M.steel, 0.0205, 0.05, -0.02);              // ejection port
  add(g, B(0.014, 0.012, 0.03), M.steel, 0.026, 0.05, -0.06);              // charging handle
  add(g, B(0.046, 0.05, 0.16), M.poly, 0, 0.04, -0.26);                    // handguard
  for (let i = 0; i < 4; i++) add(g, B(0.0475, 0.004, 0.012), M.dark, 0, 0.04, -0.2 - i * 0.03); // grip ribs
  add(g, Cz(0.0265, 0.06), M.dark, 0, 0.044, -0.37);                       // expansion chamber
  add(g, Cz(0.0215, 0.3), M.dark, 0, 0.044, -0.52);                        // integral suppressor
  for (let i = 0; i < 6; i++) add(g, Cz(0.0222, 0.004), M.steel, 0, 0.044, -0.42 - i * 0.045);   // can rings
  add(g, Cz(0.0075, 0.004, 12), M.dark, 0, 0.044, -0.672);                 // bore
  // sights (same line as the AK so the ADS pose matches)
  add(g, B(0.012, 0.045, 0.03), M.steel, 0, 0.068, -0.345);
  add(g, B(0.0022, 0.02, 0.002), M.steel, 0, 0.1, -0.345);
  for (const sx of [-1, 1]) add(g, B(0.002, 0.014, 0.012), M.steel, sx * 0.011, 0.1, -0.345);
  add(g, B(0.012, 0.014, 0.05), M.steel, 0, 0.088, -0.12);
  for (const sx of [-1, 1]) add(g, B(0.005, 0.01, 0.012), M.steel, sx * 0.006, 0.098, -0.125);
  add(g, B(0.003, 0.02, 0.05), M.steel, -0.0215, 0.07, -0.08);              // side rail
  // folding skeletal stock
  add(g, B(0.03, 0.05, 0.03), M.dark, 0, 0.04, 0.12);
  add(g, B(0.01, 0.01, 0.22), M.steel, 0, 0.055, 0.235);
  add(g, B(0.01, 0.01, 0.24), M.steel, 0, 0.0, 0.235, -0.12);
  add(g, B(0.01, 0.06, 0.01), M.steel, 0, 0.028, 0.27);
  add(g, B(0.036, 0.1, 0.014), M.rubber, 0, 0.012, 0.36);
  buildMag(g, 0, -0.075, -0.05, 6, 0.026, 0.03, 0.046, 0.09, 0.0035);
  gripHandsLong(g, -0.26, 0.032);
  g.userData.muzzle = new THREE.Vector3(0, 0.044, -0.676);
  g.userData.noFlash = true;
  attachFlash(g, g.userData.muzzle.clone().add(new THREE.Vector3(0, 0, -0.03)), 0.1);
  return g;
}

// =============================================================
//  M249-style LMG: belt-fed from an ammo box, heavy barrel, heat shield, carry handle, bipod
// =============================================================
function buildLMG() {
  const g = new THREE.Group();
  baseLower(g, 0.24, 0.08);
  add(g, B(0.05, 0.06, 0.34), M.anod, 0, 0.05, -0.06);                     // receiver
  add(g, B(0.046, 0.026, 0.22), M.anod, 0, 0.096, -0.1);                   // feed tray cover
  add(g, B(0.004, 0.02, 0.05), M.dark, 0.0255, 0.05, -0.02);               // ejection port
  add(g, B(0.014, 0.012, 0.045), M.steel, -0.03, 0.07, -0.18);             // charging handle
  add(g, B(0.062, 0.05, 0.22), M.poly, 0, 0.034, -0.34);                   // fore-end
  add(g, B(0.05, 0.014, 0.19), M.anod, 0, 0.07, -0.34);                    // heat shield
  for (let i = 0; i < 6; i++) add(g, B(0.052, 0.002, 0.005), M.dark, 0, 0.078, -0.26 - i * 0.03);
  add(g, Cz(0.0105, 0.42), M.steel, 0, 0.05, -0.58);                       // barrel
  add(g, Cz(0.0145, 0.07), M.steel, 0, 0.05, -0.8);                        // flash hider
  add(g, B(0.014, 0.034, 0.03), M.steel, 0, 0.08, -0.74);                  // front sight tower
  add(g, B(0.002, 0.014, 0.002), M.steel, 0, 0.1, -0.74);
  add(g, B(0.016, 0.022, 0.05), M.steel, 0, 0.12, -0.02);                  // rear sight
  for (const sx of [-1, 1]) add(g, B(0.005, 0.008, 0.012), M.steel, sx * 0.006, 0.134, -0.02);
  // folded bipod + carry handle
  add(g, B(0.03, 0.016, 0.022), M.anod, 0, 0.008, -0.62);
  for (const sx of [-1, 1]) add(g, B(0.007, 0.007, 0.17), M.steel, sx * 0.014, -0.004, -0.7);
  add(g, B(0.012, 0.03, 0.02), M.steel, 0, 0.128, -0.45);
  add(g, B(0.012, 0.012, 0.22), M.steel, 0, 0.148, -0.42);
  // stock
  add(g, B(0.04, 0.085, 0.24), M.poly, 0, 0.012, 0.23);
  add(g, B(0.038, 0.1, 0.016), M.rubber, 0, 0.005, 0.36);
  // ammo box under the gun (this is the "magazine": drops out on reload) and the belt that feeds up into the tray
  const mag = new THREE.Group();
  mag.position.set(0, -0.09, -0.02);
  mag.userData.baseY = mag.position.y;
  mag.userData.hold = [-0.07, -0.05, 0.0];
  g.add(mag);
  add(mag, B(0.07, 0.085, 0.13), M.anod, 0, -0.03, 0);
  add(mag, B(0.072, 0.012, 0.132), M.steel, 0, 0.016, 0);                  // box lid seam
  add(mag, B(0.026, 0.01, 0.04), M.steel, 0.0, -0.075, 0);                 // handle
  for (let i = 0; i < 7; i++) {                                           // belt of brass rounds + links
    add(mag, B(0.012, 0.016, 0.026), i % 2 ? M.steel : new THREE.MeshStandardMaterial({ color: 0xb8892f, metalness: 0.9, roughness: 0.3 }),
      0.0, 0.04 + i * 0.012, -0.01 - i * 0.002, 0, 0, i * 0.1);
  }
  g.userData.mag = mag;
  gripHandsLong(g, -0.36, 0.034);
  g.userData.muzzle = new THREE.Vector3(0, 0.05, -0.84);
  attachFlash(g, g.userData.muzzle.clone().add(new THREE.Vector3(0, 0, -0.04)), 0.32);
  return g;
}

// =============================================================
//  .357 revolver: swing-out cylinder, wood grip, ejector rod
//  rounds are loaded one at a time with the cylinder open (see update())
// =============================================================
function buildRevolver() {
  const g = new THREE.Group();
  add(g, B(0.026, 0.046, 0.11), M.steel, 0, 0.0, 0.0);                      // frame
  add(g, B(0.024, 0.016, 0.07), M.steel, 0, 0.032, 0.02);                   // top strap
  add(g, B(0.012, 0.008, 0.012), M.dark, 0, 0.044, 0.05);                   // rear sight
  add(g, B(0.004, 0.008, 0.012), M.dark, -0.004, 0.047, 0.05);
  add(g, B(0.004, 0.008, 0.012), M.dark, 0.004, 0.047, 0.05);
  add(g, Cz(0.0095, 0.17), M.steel, 0, 0.022, -0.165);                      // barrel
  add(g, B(0.008, 0.007, 0.17), M.steel, 0, 0.0345, -0.165);                // top rib
  add(g, B(0.004, 0.012, 0.006), M.steel, 0, 0.042, -0.245);                // front sight
  add(g, Cz(0.007, 0.15), M.steel, 0, -0.004, -0.15);                       // ejector shroud
  add(g, B(0.006, 0.014, 0.014), M.steel, 0, 0.002, -0.07);                 // crane
  add(g, B(0.003, 0.012, 0.014), M.steel, 0, 0.02, 0.058, 0.4);             // hammer
  add(g, B(0.003, 0.005, 0.05), M.steel, 0, -0.03, 0.0);                    // trigger guard
  add(g, B(0.003, 0.02, 0.005), M.steel, 0, -0.022, 0.0, 0.3);              // trigger
  add(g, B(0.03, 0.1, 0.046), M.wood, 0, -0.07, 0.065, -0.25);              // wooden grip
  add(g, B(0.034, 0.012, 0.05), M.steel, 0, -0.12, 0.08, -0.25);            // grip butt

  // cylinder: hinged below the barrel; swings out to the left while reloading
  const swing = new THREE.Group();
  swing.position.set(0, -0.026, -0.02);
  g.add(swing);
  const spin = new THREE.Group();
  spin.position.set(0, 0.026, 0);
  swing.add(spin);
  add(spin, Cz(0.0215, 0.056, 14), M.steel, 0, 0, 0);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    add(spin, B(0.004, 0.012, 0.04), M.dark, Math.sin(a) * 0.0215, Math.cos(a) * 0.0215, 0.0, 0, 0, -a); // flutes
    add(spin, Cz(0.0042, 0.006, 8), M.dark, Math.sin(a + 0.52) * 0.0125, Math.cos(a + 0.52) * 0.0125, 0.03); // chambers
  }
  g.userData.cylSwing = swing;
  g.userData.cylSpin = spin;

  // hands: right wraps the grip, left supports from beneath
  add(g, B(0.03, 0.07, 0.03), M.glove, 0.014, -0.06, 0.09, -0.25);
  for (let i = 0; i < 3; i++) finger(g, 0.0, -0.05 - i * 0.017, 0.024, 0.0165, 0.036, 0);
  finger(g, 0.0125, -0.022, -0.03, 0.0145, 0.06);
  const lh = leftPivot(g, [-0.025, -0.055, 0.06]);
  add(lh, B(0.022, 0.06, 0.05), M.glove, -0.025, -0.055, 0.06, -0.25);
  for (let i = 0; i < 3; i++) finger(lh, -0.003, -0.056 - i * 0.017, 0.022, 0.0165, 0.036, 0);
  finger(lh, -0.0185, 0.004, -0.03, 0.0175, 0.075);
  limb(g, M.sleeve, [0.02, -0.06, 0.115], [0.14, -0.24, 0.5], 0.062);
  limb(lh, M.sleeve, [-0.03, -0.055, 0.09], [-0.15, -0.24, 0.5], 0.062);

  g.userData.muzzle = new THREE.Vector3(0, 0.022, -0.255);
  attachFlash(g, g.userData.muzzle.clone().add(new THREE.Vector3(0, 0, -0.03)), 0.22);
  return g;
}

// =============================================================
//  The wearer's head, seen from a camera clipped to the side of the helmet.
//  Mostly you see the helmet's front edge, NVG shroud, goggles, cheek and nose at the screen edge.
//  Head-local axes: -z faces forward, camera sits CAM_SIDE to the side of the head centre.
// =============================================================
export const CAM_SIDE = 0.12;

const camoHelmetTex = canvasTex(256, (g, s) => {
  g.fillStyle = '#4a5240'; g.fillRect(0, 0, s, s);
  const cols = ['#343b2c', '#5d6650', '#2b3027', '#6b6a52'];
  for (let i = 0; i < 70; i++) {
    g.fillStyle = cols[i % 4];
    g.beginPath(); g.ellipse(Math.random() * s, Math.random() * s, rand(10, 34), rand(6, 20), Math.random() * 3, 0, 6.28); g.fill();
  }
  for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(0,0,0,${rand(0.03, 0.12)})`; g.fillRect(Math.random() * s, Math.random() * s, 1.5, 1.5); }
});

function buildHead() {
  const H = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xc69a7a, roughness: 0.78 });
  const skinDark = new THREE.MeshStandardMaterial({ color: 0xa87f62, roughness: 0.85 });
  const cover = new THREE.MeshStandardMaterial({ color: 0xffffff, map: camoHelmetTex, roughness: 0.96 });
  const plastic = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.55, metalness: 0.25 });
  const foam = new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 1 });
  const strap = new THREE.MeshStandardMaterial({ color: 0x20221f, roughness: 0.95 });
  const tint = new THREE.MeshStandardMaterial({ color: 0x23323d, roughness: 0.08, metalness: 0.9, transparent: true, opacity: 0.85 });
  const ir = new THREE.MeshBasicMaterial({ color: 0x661008 });
  const E = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = add(H, geo, mat, x, y, z); m.scale.set(sx, sy, sz); return m; };

  // ---- face: skull, jaw, cheeks, nose, ears ----
  E(new THREE.SphereGeometry(0.085, 18, 14), skin, 0, 0, 0, 0.92, 1.08, 1.2);
  E(B(0.1, 0.045, 0.11), skin, 0, -0.078, -0.03);                                    // jaw
  for (const sx of [-1, 1]) {
    E(new THREE.SphereGeometry(0.026, 10, 8), skin, sx * 0.05, -0.028, -0.085, 1, 0.9, 1);   // cheekbone
    E(B(0.012, 0.04, 0.03), skinDark, sx * 0.083, -0.008, 0.02);                     // ear
    E(B(0.01, 0.012, 0.014), skin, sx * 0.087, -0.03, 0.036);                       // lobe
  }
  E(B(0.02, 0.034, 0.032), skin, 0, -0.012, -0.106, 1, 1, 1).rotation.x = 0.35;      // nose bridge
  E(B(0.024, 0.014, 0.022), skin, 0, -0.03, -0.118);                                 // nose tip
  E(B(0.014, 0.024, 0.012), skinDark, -0.014, -0.034, -0.116);                       // nostrils
  E(B(0.014, 0.024, 0.012), skinDark, 0.014, -0.034, -0.116);
  // face gaiter pulled up over the nose/mouth
  E(B(0.15, 0.07, 0.1), foam, 0, -0.05, -0.062);
  E(B(0.1, 0.03, 0.04), foam, 0, -0.025, -0.105);
  for (let i = 0; i < 4; i++) E(B(0.15, 0.002, 0.1), strap, 0, -0.025 - i * 0.015, -0.062);   // weave lines

  // ---- ballistic goggles tucked under the helmet brim ----
  E(B(0.176, 0.054, 0.045), foam, 0, 0.002, -0.1);                                    // foam seal
  E(B(0.17, 0.046, 0.012), plastic, 0, 0.002, -0.126);                                // frame
  E(B(0.15, 0.036, 0.006), tint, 0, 0.002, -0.133);                                   // tinted lens
  E(B(0.15, 0.004, 0.006), plastic, 0, 0.026, -0.13);                                 // frame brow
  for (let i = 0; i < 5; i++) E(B(0.014, 0.004, 0.006), foam, -0.056 + i * 0.028, 0.0285, -0.128); // vent slots
  for (const sx of [-1, 1]) {
    E(B(0.012, 0.05, 0.06), plastic, sx * 0.088, 0.002, -0.095);                       // side frame
    E(B(0.012, 0.034, 0.12), strap, sx * 0.094, 0.0, -0.015);                          // strap along the temple
    E(B(0.016, 0.024, 0.012), plastic, sx * 0.096, 0.0, -0.062);                       // strap buckle
  }

  // ---- helmet: fabric-covered shell, brim, NVG shroud, ARC rails ----
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.118, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.6), cover);
  shell.scale.set(0.95, 0.9, 1.2);
  shell.position.set(0, 0.05, 0.012);
  H.add(shell);
  E(B(0.19, 0.012, 0.05), plastic, 0, 0.032, -0.128);                                 // front edge reinforcement
  E(B(0.082, 0.05, 0.045), plastic, 0, 0.056, -0.138);                                // NVG shroud
  E(B(0.07, 0.034, 0.012), strap, 0, 0.056, -0.162);                                  // NVG bracket plate
  E(B(0.012, 0.012, 0.014), plastic, 0, 0.07, -0.168);                                // bracket latch
  for (const sx of [-1, 1]) E(B(0.006, 0.01, 0.01), plastic, sx * 0.03, 0.056, -0.164);  // shroud screws
  // helmet cover bungee cord over the front
  for (let i = 0; i < 5; i++) E(B(0.1, 0.002, 0.002), strap, 0, 0.074 + i * 0.002, -0.12 + i * 0.0);
  // side rails with teeth, strobe + IR beacon, velcro patch
  for (const sx of [-1, 1]) {
    E(B(0.012, 0.028, 0.11), plastic, sx * 0.112, 0.045, -0.02);
    for (let i = 0; i < 7; i++) E(B(0.014, 0.03, 0.004), foam, sx * 0.1125, 0.045, -0.065 + i * 0.0165);
    E(B(0.022, 0.026, 0.04), plastic, sx * 0.122, 0.048, -0.075);                      // strobe/IR light
    E(B(0.004, 0.012, 0.016), ir, sx * 0.134, 0.048, -0.082);                          // IR lens
    E(B(0.004, 0.042, 0.06), strap, sx * 0.1135, 0.07, 0.07);                          // velcro patch
  }
  // rear counterweight pouch, chinstrap
  E(B(0.11, 0.06, 0.04), strap, 0, 0.04, 0.155);
  E(B(0.1, 0.014, 0.02), plastic, 0, 0.04, 0.178);
  for (const sx of [-1, 1]) {
    E(B(0.008, 0.075, 0.008), strap, sx * 0.075, -0.07, -0.01).rotation.z = sx * 0.12;
    E(B(0.014, 0.014, 0.014), plastic, sx * 0.08, -0.04, -0.01);                       // strap clip
  }
  E(B(0.15, 0.008, 0.008), strap, 0, -0.112, -0.03);                                  // under the chin
  // headset ear cups under the helmet (rails clip them on)
  for (const sx of [-1, 1]) {
    const cup = E(new THREE.CylinderGeometry(0.036, 0.036, 0.028, 14), plastic, sx * 0.1, -0.012, 0.03);
    cup.rotation.z = Math.PI / 2;
    E(B(0.01, 0.05, 0.016), plastic, sx * 0.098, 0.02, 0.0);
  }
  E(B(0.006, 0.006, 0.075), plastic, -0.098, -0.04, -0.03);                           // boom mic
  E(new THREE.SphereGeometry(0.011, 8, 6), foam, -0.098, -0.045, -0.075);
  // neck + collar of the plate carrier
  E(new THREE.CylinderGeometry(0.046, 0.05, 0.1, 12), skin, 0, -0.14, 0.03);
  E(B(0.2, 0.03, 0.12), strap, 0, -0.19, 0.03);
  H.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return H;
}

// =============================================================
//  detail pass: engraved markings on the left side (the side you actually see), pins,
//  selector marks, rear sights, ammunition, etc.
// =============================================================
function marking(g, text, x, y, z, w, h, color = 'rgba(225,225,215,0.55)') {
  const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w);
  const x2 = c.getContext('2d');
  x2.fillStyle = color; x2.font = `bold ${Math.round(c.height * 0.62)}px monospace`;
  x2.textAlign = 'center'; x2.textBaseline = 'middle';
  x2.fillText(text, c.width / 2, c.height / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
    map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  }));
  m.rotation.y = -Math.PI / 2;
  m.position.set(x, y, z);
  g.add(m);
  return m;
}
const pin = (g, x, y, z, r = 0.0042) => add(g, new THREE.CylinderGeometry(r, r, 0.003, 10).rotateZ(Math.PI / 2), M.steel, x, y, z);
const brass = new THREE.MeshStandardMaterial({ color: 0xc09a45, metalness: 0.95, roughness: 0.28 });
const shellRed = new THREE.MeshStandardMaterial({ color: 0xa8221a, roughness: 0.6 });

const isKnife = (id) => id === 'knife' || id === 'balisong';
function polishGun(g, kind) {
  if (kind === 'rifle') {
    marking(g, 'M4A1  CAL 5.56 NATO', -0.0193, 0.054, -0.02, 0.12, 0.016);
    marking(g, 'SAFE  SEMI  AUTO', -0.0187, 0.012, 0.02, 0.05, 0.008, 'rgba(225,225,215,0.4)');
    pin(g, -0.0183, 0.0, -0.06); pin(g, -0.0183, 0.0, 0.07);                       // takedown pins
    add(g, B(0.014, 0.01, 0.006), M.steel, 0.0, 0.01, 0.1);                          // bolt catch
    add(g, Cz(0.0035, 0.01, 8), brass, 0.012, 0.062, -0.02, 0, 0, 0);               // case in the ejection port
    add(g, B(0.006, 0.006, 0.022), M.steel, 0, 0.0, -0.275);                         // sling point
  } else if (kind === 'smg') {
    marking(g, 'UMP45  .45 ACP', -0.0233, 0.05, -0.06, 0.12, 0.016);
    pin(g, -0.0183, 0.0, -0.05); pin(g, -0.0183, 0.0, 0.06);
    add(g, B(0.012, 0.004, 0.03), M.steel, -0.0215, -0.01, 0.012);                  // selector lever
    add(g, B(0.008, 0.016, 0.004), M.steel, -0.019, -0.03, -0.075);                 // mag release
    for (let i = 0; i < 3; i++) add(g, B(0.002, 0.002, 0.012), M.dark, -0.0206, 0.0, 0.0 + i * 0.016); // selector marks
  } else if (kind === 'shotgun') {
    marking(g, 'DBS  12 GA', -0.0258, 0.03, 0.0, 0.1, 0.016);
    pin(g, -0.0258, 0.012, -0.03, 0.005);
  } else if (kind === 'dmr') {
    marking(g, 'SR-25  7.62 NATO  MATCH', -0.0193, 0.054, -0.05, 0.14, 0.016);
    pin(g, -0.0183, 0.0, -0.06); pin(g, -0.0183, 0.0, 0.08);
    add(g, B(0.014, 0.01, 0.006), M.steel, 0.0, 0.01, 0.105);                        // bolt catch
    add(g, B(0.008, 0.008, 0.07), M.steel, 0, -0.012, -0.55);                        // bipod pivot spring
    add(g, B(0.004, 0.012, 0.012), M.white, 0.0, 0.07, -0.30);                       // zero-stop tick
  } else if (kind === 'val') {
    marking(g, 'AS VAL  9x39', -0.0206, 0.046, -0.04, 0.12, 0.016);
    pin(g, -0.02, 0.03, 0.08, 0.005);
    add(g, B(0.002, 0.02, 0.1), M.steel, -0.0215, 0.044, 0.08);                    // selector bar
  } else if (kind === 'ak') {
    marking(g, 'AK-74  5.45x39', -0.0201, 0.044, -0.03, 0.12, 0.016);
    add(g, B(0.003, 0.003, 0.2), M.steel, 0, 0.02, -0.3);                            // cleaning rod
    add(g, B(0.003, 0.012, 0.03), M.steel, 0, 0.098, -0.14, 0.4);                    // rear sight leaf
    add(g, B(0.016, 0.01, 0.02), M.steel, 0, 0.0, -0.45);                            // bayonet lug
    add(g, B(0.002, 0.026, 0.14), M.steel, -0.0215, 0.044, 0.1);                     // selector bar (big AK safety)
    pin(g, -0.02, 0.03, 0.08, 0.005);
  } else if (kind === 'lmg') {
    marking(g, 'M249  SAW  5.56', -0.0255, 0.05, -0.06, 0.15, 0.018);
    add(g, B(0.01, 0.014, 0.04), M.steel, -0.026, 0.096, -0.14);                     // feed tray latch
    for (let i = 0; i < 5; i++) add(g, B(0.014, 0.01, 0.01), i % 2 ? M.steel : brass, -0.028, 0.07 - i * 0.012, -0.07 + i * 0.002); // links hanging out
    pin(g, -0.0255, 0.03, 0.1, 0.005);
  } else if (kind === 'deagle') {
    marking(g.userData.slide || g, '.50 AE  DESERT EAGLE', -0.0173, 0.034, -0.03, 0.14, 0.014);
  } else if (kind === 'pistol') {
    marking(g.userData.slide || g, 'M9  9mm', -0.0153, 0.03, -0.02, 0.1, 0.014);
    add(g, B(0.003, 0.006, 0.01), M.steel, -0.0138, 0.003, 0.0);                     // slide lock
    pin(g, -0.0135, -0.01, -0.07, 0.003);
  } else if (kind === 'revolver') {
    marking(g, 'M66  .357 MAGNUM', -0.0133, 0.0, -0.01, 0.09, 0.012);
    add(g, B(0.004, 0.012, 0.022), M.steel, -0.0135, 0.004, 0.03);                   // cylinder latch
    add(g, B(0.014, 0.01, 0.03), M.steel, 0, 0.0, -0.23, 0.35);                      // front ramp
    pin(g, -0.0135, 0.02, 0.04, 0.003);
  }
}

// hip / aim-down-sights positions per weapon (camera space)
const POSE = {
  rifle: { hip: [0.13, -0.19, -0.4], ads: [0.0, -0.1175, -0.2] },   // optic axis y=0.1175 -> centred on screen
  pistol: { hip: [0.09, -0.14, -0.3], ads: [0.0, -0.057, -0.2] },
  deagle: { hip: [0.09, -0.145, -0.3], ads: [0.0, -0.0635, -0.2] },
  smg: { hip: [0.12, -0.17, -0.34], ads: [0.0, -0.082, -0.2] },
  shotgun: { hip: [0.13, -0.18, -0.36], ads: [0.0, -0.0705, -0.2] },
  dmr: { hip: [0.13, -0.2, -0.4], ads: [0.0, -0.13, -0.2] },
  ak: { hip: [0.13, -0.19, -0.4], ads: [0.0, -0.0935, -0.2] },
  val: { hip: [0.13, -0.19, -0.4], ads: [0.0, -0.0935, -0.2] },
  lmg: { hip: [0.13, -0.2, -0.42], ads: [0.0, -0.0975, -0.2] },
  revolver: { hip: [0.09, -0.14, -0.3], ads: [0.0, -0.052, -0.2] },
  knife: { hip: [0.14, -0.15, -0.28], ads: [0.14, -0.15, -0.28] },
  balisong: { hip: [0.14, -0.15, -0.28], ads: [0.14, -0.15, -0.28] },
};

export class ViewModel {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    camera.add(this.root);
    this.guns = {
      rifle: buildRifle(), pistol: buildPistol(), smg: buildSMG(), shotgun: buildShotgun(), dmr: buildDMR(), knife: buildKarambit(), balisong: buildBalisong(),
      ak: buildAK(), val: buildVAL(), lmg: buildLMG(), revolver: buildRevolver(), deagle: buildDeagle(),
    };
    for (const k in this.guns) { polishGun(this.guns[k], k); this.guns[k].visible = false; this.root.add(this.guns[k]); }
    this.id = 'rifle';
    this.guns.rifle.visible = true;

    // the wearer's helmet, seen from a camera mounted on the side of the head
    // weapon-mounted flashlight (toggle with L)
    this.torch = new THREE.SpotLight(0xfff0d0, 0, 45, 0.3, 0.55, 1.4);
    this.torch.position.set(0.1, -0.06, -0.25);
    this.torchTarget = new THREE.Object3D();
    this.torchTarget.position.set(0.1, -0.06, -10);
    camera.add(this.torch, this.torchTarget);
    this.torch.target = this.torchTarget;

    this.head = buildHead();
    camera.add(this.head);
    this.head.visible = false;
    this.side = 1;      // +1 camera on right of head, -1 left, 0 = true first person
    this.boltK = 0;
    this.slashK = 0; this.slashDir = 1;

    // hand used for throwing grenades / bandaging
    this.actHand = new THREE.Group();
    add(this.actHand, B(0.06, 0.034, 0.09), M.glove, 0, 0, 0);
    add(this.actHand, B(0.03, 0.03, 0.04), M.glove, -0.034, 0.012, -0.03, 0, 0.4);
    for (let i = 0; i < 4; i++) add(this.actHand, B(0.013, 0.014, 0.05), M.glove, 0.022 - i * 0.015, 0.0, -0.065, 0.5);
    add(this.actHand, B(0.07, 0.06, 0.34), M.sleeve, 0.0, -0.01, 0.2, 0.08);
    this.nadeMesh = new THREE.Group();
    add(this.nadeMesh, new THREE.SphereGeometry(0.036, 14, 10), new THREE.MeshStandardMaterial({ color: 0x3a4630, roughness: 0.55, metalness: 0.4 }), 0, 0.05, -0.02);
    add(this.nadeMesh, B(0.02, 0.012, 0.05), M.steel, 0.0, 0.092, -0.02);
    this.nadeBody = this.nadeMesh.children[0];
    this.bandMesh = new THREE.Group();
    add(this.bandMesh, new THREE.CylinderGeometry(0.03, 0.03, 0.07, 14), new THREE.MeshStandardMaterial({ color: 0xd9d2bc, roughness: 0.9 }), 0, 0.05, -0.02, 0, 0, Math.PI / 2);
    add(this.bandMesh, B(0.07, 0.012, 0.012), new THREE.MeshStandardMaterial({ color: 0xb0302a }), 0, 0.083, -0.02);
    this.actHand.add(this.nadeMesh, this.bandMesh);
    this.actHand.visible = false;
    this.root.add(this.actHand);
    this.actK = 0; this.supp = {}; this.laserMods = {};
    this.flashT = 0;
    this.kickZ = 0; this.kickRot = 0; this.slideK = 0;
    this.adsK = 0; this.sprintK = 0; this.pull = 0; this.swapT = 0;
    this.swayX = 0; this.swayY = 0; this.bob = 0;
    this.t = 0;
  }

  setWeapon(id) {
    if (id === this.id) return;
    this.id = id;
    for (const k in this.guns) this.guns[k].visible = k === id;
    this.swapT = 0.4;
  }

  kick(a = 1) {
    if (isKnife(this.id)) return;
    this.kickZ = Math.min(0.09, this.kickZ + (this.id === 'rifle' ? 0.026 : 0.04) * a);
    this.kickRot = Math.min(0.2, this.kickRot + (this.id === 'rifle' ? 0.04 : 0.07) * a);
    this.slideK = 1;
    if (this.id === 'dmr') this.boltK = 1;
    if (this.id === 'revolver') this.cylTarget = (this.cylTarget || 0) + Math.PI / 3;
  }

  // knife swing; dir alternates left-to-right / right-to-left
  slash(dir = 1) { this.slashK = 1; this.slashDir = dir; }

  // camera placement: side = +1 right of head, -1 left, 0 first person (eye-level, centred)
  setMount(side, adsK, hideAll) {
    this.side = side;
    const off = CAM_SIDE * side;
    // the gun stays in front of the body, so it shifts the opposite way to the camera; aiming pulls it in
    this.root.position.set(-off * (1 - adsK * 0.65), 0, 0);
    this.head.visible = side !== 0 && !hideAll && this.root.visible;
    this.head.position.set(-off, 0.0, 0.03);
  }

  flash() {
    if (this.supp[this.id] || this.guns[this.id].userData.noFlash) return;   // suppressed: no flash
    this.flashT = 0.05;
    const g = this.guns[this.id];
    g.userData.flashSprite.material.rotation = rand(0, 6.28);
    g.userData.flashSprite.scale.setScalar(this.id === 'rifle' ? rand(0.2, 0.32) : rand(0.14, 0.22));
  }

  // build / remove attachment meshes according to each WeaponState.att
  setAttachments(weapons) {
    for (const w of weapons) {
      const g = this.guns[w.id];
      if (!g) continue;
      const att = w.att || [];
      const ud = g.userData;
      if (att.includes('suppressor') && !ud.supp) {
        const m = ud.muzzle;
        ud.supp = new THREE.Group();
        add(ud.supp, Cz(0.02, 0.2, 16), M.steel, 0, 0, 0);
        add(ud.supp, Cz(0.0215, 0.012, 16), M.dark, 0, 0, 0.1);
        add(ud.supp, Cz(0.0215, 0.012, 16), M.dark, 0, 0, -0.1);
        ud.supp.position.set(m.x, m.y, m.z - 0.09);
        g.add(ud.supp);
      }
      if (ud.supp) ud.supp.visible = att.includes('suppressor');
      this.supp[w.id] = att.includes('suppressor');
      if (att.includes('laser') && !ud.laserMod) {
        ud.laserMod = new THREE.Group();
        add(ud.laserMod, B(0.022, 0.026, 0.05), M.dark, 0, 0, 0);
        add(ud.laserMod, B(0.008, 0.008, 0.006), new THREE.MeshBasicMaterial({ color: 0xff2a1a }), 0, 0, -0.027);
        const m = ud.muzzle;
        ud.laserMod.position.set(0.0, m.y - 0.05, m.z + 0.14);
        g.add(ud.laserMod);
      }
      if (ud.laserMod) ud.laserMod.visible = att.includes('laser');
      if (att.includes('thermal') && !ud.thermalMod) {       // thermal optic, hidden while aiming (you look through it)
        ud.thermalMod = new THREE.Group();
        add(ud.thermalMod, Cz(0.024, 0.15, 16), M.dark, 0, 0, 0);
        add(ud.thermalMod, Cz(0.029, 0.03, 16), M.dark, 0, 0, -0.085);
        add(ud.thermalMod, Cz(0.022, 0.004, 16), new THREE.MeshBasicMaterial({ color: 0x3a6a5a }), 0, 0, -0.1);
        add(ud.thermalMod, B(0.03, 0.02, 0.06), M.dark, 0, -0.022, 0.0);
        ud.thermalMod.position.set(0, 0.115, -0.05);
        g.add(ud.thermalMod);
      }
      if (att.includes('reddot') && !ud.rdMod) {            // reflex sight: glass centre on the iron-sight line
        const sy = -(POSE[w.id]?.ads?.[1] ?? -0.08);
        ud.rdMod = new THREE.Group();
        add(ud.rdMod, B(0.034, 0.008, 0.05), M.dark, 0, -0.026, 0);          // base
        add(ud.rdMod, B(0.004, 0.05, 0.05), M.dark, 0.018, -0.003, 0);        // side walls
        add(ud.rdMod, B(0.004, 0.05, 0.05), M.dark, -0.018, -0.003, 0);
        add(ud.rdMod, B(0.034, 0.008, 0.012), M.dark, 0, 0.024, -0.02);       // hood
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.04), new THREE.MeshBasicMaterial({ color: 0x66aaff, transparent: true, opacity: 0.12, depthWrite: false }));
        glass.position.set(0, -0.003, -0.027); ud.rdMod.add(glass);
        const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0025, 12), new THREE.MeshBasicMaterial({ color: 0xff1a1a, depthTest: false, transparent: true }));
        dot.position.set(0, -0.003, -0.0275); dot.renderOrder = 999; ud.rdMod.add(dot);
        ud.rdMod.position.set(0, sy + 0.003 + 0.0, -0.02);
        ud.rdMod.position.y = sy + 0.003;
        g.add(ud.rdMod);
      }
      if (ud.rdMod) ud.rdMod.visible = att.includes('reddot') && !att.includes('thermal');
      if (ud.thermalMod) ud.thermalMod.visible = att.includes('thermal');
      ud.hasThermal = att.includes('thermal');
      if (ud.mag) {
        const ext = att.includes('extmag');
        const mg = ud.mag;
        if (mg.userData.origScaleY === undefined) { mg.userData.origScaleY = mg.scale.y; mg.userData.origBaseY = mg.userData.baseY; }
        mg.scale.y = mg.userData.origScaleY * (ext ? 1.35 : 1);
        mg.userData.baseY = mg.userData.origBaseY - (ext ? 0.03 : 0);
      }
    }
  }

  setVisible(v) { this.root.visible = v; }
  setTorch(on) { this.torch.intensity = on ? 220 : 0; }

  // world position of the magazine well (where a dropped mag starts falling from)
  magWorld(target = new THREE.Vector3()) {
    const g = this.guns[this.id];
    this.root.updateWorldMatrix(true, true);
    target.set(0, -0.1, -0.04);
    g.localToWorld(target);
    return target;
  }

  // unit vector the barrel points along, in world space
  muzzleDir(target = new THREE.Vector3()) {
    const g = this.guns[this.id];
    this.root.updateWorldMatrix(true, true);
    return target.set(0, 0, -1).transformDirection(g.matrixWorld);
  }

  muzzleWorld(target = new THREE.Vector3()) {
    const g = this.guns[this.id];
    this.root.updateWorldMatrix(true, true);
    target.copy(g.userData.muzzle);
    g.localToWorld(target);
    return target;
  }

  // st: { ads, sprint, speed01, reloadK, lookDX, lookDY, turnLag, pull }
  update(dt, st) {
    this.adsK = damp(this.adsK, st.ads ? 1 : 0, 14, dt);
    this.sprintK = damp(this.sprintK, st.sprint ? 1 : 0, 9, dt);
    this.pull = damp(this.pull, st.pull || 0, 14, dt);
    this.kickZ = damp(this.kickZ, 0, 16, dt);
    this.kickRot = damp(this.kickRot, 0, 14, dt);
    this.slideK = damp(this.slideK, 0, 26, dt);
    this.swapT = Math.max(0, this.swapT - dt);

    // weapon sway lags behind mouse movement
    this.swayX = damp(this.swayX, 0, 9, dt) + (st.lookDX || 0) * -0.0006;
    this.swayY = damp(this.swayY, 0, 9, dt) + (st.lookDY || 0) * -0.0006;
    this.swayX = Math.max(-0.05, Math.min(0.05, this.swayX));
    this.swayY = Math.max(-0.05, Math.min(0.05, this.swayY));

    this.bob += dt * (6 + st.speed01 * 6);
    const bobAmt = st.speed01 * lerp(1, 0.2, this.adsK);

    const P = POSE[this.id];
    const g = this.guns[this.id];
    const k = this.adsK;
    let x = lerp(P.hip[0], P.ads[0], k);
    let y = lerp(P.hip[1], P.ads[1], k);
    let z = lerp(P.hip[2], P.ads[2], k);

    x += this.swayX + Math.cos(this.bob) * 0.006 * bobAmt;
    y += this.swayY + Math.abs(Math.sin(this.bob)) * 0.01 * bobAmt;
    z += this.kickZ + this.pull * 0.18;

    // sprint pose: gun lowered and angled across the body
    x -= this.sprintK * 0.08;
    y -= this.sprintK * 0.07;

    // reload: gun tilts toward you while the magazine is swapped
    const rp = st.reload || null;
    const r = st.reloadK || 0;
    let rl = r > 0 ? Math.sin(r * Math.PI) : 0;   // tube-fed guns just hold a loading pose
    if (rp) rl = Math.max(0, Math.min(1, Math.min(rp.t / 0.25, (rp.total - rp.t) / 0.3)));
    y -= rl * 0.09;
    x += rl * 0.04;
    const pose = rp ? reloadPose(rp) : null;
    const bump = pose ? pose.bump : 0;
    y -= bump * 0.012;                  // the gun is jolted by a strike / slap / bolt release
    z += bump * 0.012;

    // weapon swap: drop and raise
    const sw = this.swapT > 0 ? Math.sin((this.swapT / 0.4) * Math.PI) : 0;
    y -= sw * 0.18;

    // distress: the weapon trembles. Gets worse the more stressed you are, a bit worse still while aiming
    this.t += dt * (1 + (st.stress || 0) * 1.5);
    // (hands shake even more while fiddling with a magazine)
    const tr = Math.pow(st.stress || 0, 1.1) * (st.tremor ?? 1) * (1 + this.adsK * 0.6) * (1 + (rp ? rl * 1.3 : 0));
    const T = this.t;
    const tx = (Math.sin(T * 19.1) + Math.sin(T * 31.7 + 1.3) * 0.6) * 0.0032 * tr;
    const ty = (Math.cos(T * 17.3) + Math.sin(T * 27.9 + 0.4) * 0.6) * 0.0032 * tr;
    const trot = (Math.sin(T * 23.3) + Math.cos(T * 13.7) * 0.7) * 0.012 * tr;
    x += tx; y += ty;

    // grenade throw / bandage: gun drops away while the free hand works
    const act = st.action && st.action !== 'inspect' ? st.action : null;
    this.actK = damp(this.actK, act ? 1 : 0, 12, dt);
    y -= this.actK * 0.3; x += this.actK * 0.05;
    // weapon inspect: bring it to the middle, show the side, roll it, bring it back
    let insRY = 0, insRZ = 0, insRX = 0;
    if (st.action === 'inspect') {
      const p = st.actP, e = Math.sin(Math.min(1, p / 0.18) * Math.PI / 2) * Math.min(1, (1 - p) / 0.15);
      x -= e * 0.1; y += e * 0.045; z += e * 0.04;
      if (isKnife(this.id)) { insRZ = Math.sin(p * Math.PI) * p * 14 * e; insRX = Math.sin(p * 9) * 0.3 * e; }
      else {
        insRY = -e * (0.8 + Math.sin(p * Math.PI * 2) * 0.55);
        insRZ = e * (Math.sin(p * Math.PI * 3) * 0.35);
        insRX = e * 0.25 * Math.sin(p * Math.PI * 2);
      }
    }
    g.position.set(x, y, z);
    g.rotation.set(
      this.kickRot - this.sprintK * 0.5 - rl * 0.45 + this.pull * 0.6 + sw * 0.4 + trot + bump * 0.07 + insRX,
      this.sprintK * 0.7 + rl * 0.2 + (st.turnLag || 0) * 0.4 + trot * 0.8 + insRY,
      -this.sprintK * 0.25 + rl * 0.3 + trot * 1.2 + insRZ,
    );

    // magazine drops out and a fresh one slides in
    const mag = g.userData.mag;
    const lp = g.userData.lpivot;
    // a shaky hand makes both the hand and the mag it holds chatter
    const sv = st.stress || 0;
    const jx = pose ? Math.sin(this.t * 41) * 0.0022 * sv : 0;
    const jy = pose ? Math.cos(this.t * 37) * 0.0022 * sv : 0;
    if (mag) {
      const ud = mag.userData;
      if (ud.baseX === undefined) { ud.baseX = mag.position.x; ud.baseZ = mag.position.z; }
      let mo = 0, mx = 0, mrz = 0, vis = true;
      if (pose) { mo = pose.mo; mx = pose.x + jx; mrz = pose.rz; vis = pose.vis; }
      mag.visible = vis;
      mag.position.y = ud.baseY - mo * 0.2 + jy;
      mag.position.x = ud.baseX + mx;
      mag.rotation.x = Math.min(mo, 1) * 0.35;
      mag.rotation.z = mrz;
    }
    // support hand: rests on the fore-end, reaches for the mag, pulls it, fetches another, returns
    if (lp) {
      const R = g.userData.lrest;
      if (pose && mag) {
        const ud = mag.userData, h = ud.hold || [-0.045, -0.095, -0.02];
        const Hx = ud.baseX + pose.hx + jx + h[0];
        const Hy = ud.baseY - pose.hmo * 0.2 + jy + h[1];
        const Hz = ud.baseZ + h[2];
        const e = pose.grab;
        lp.position.set(lerp(R[0], Hx, e), lerp(R[1], Hy, e), lerp(R[2], Hz, e));
        lp.rotation.set(-0.3 * e, 0, 0.35 * e);
      } else {
        lp.position.set(R[0], R[1], R[2]);
        lp.rotation.set(0, 0, 0);
      }
    }
    // pistol slide cycles back on each shot
    const slide = g.userData.slide;
    if (slide) slide.position.z = this.slideK * 0.034;
    if (g.userData.thermalMod) g.userData.thermalMod.visible = g.userData.hasThermal && this.adsK < 0.35;
    // double-barrel: break open on reload, shells show while it is open
    const bar = g.userData.barrels;
    if (bar) {
      this.breakK = damp(this.breakK || 0, (st.reloadK || 0) > 0 ? 1 : 0, 9, dt);
      const th = -0.55 * this.breakK;
      const c = Math.cos(th), sn = Math.sin(th), py = DBS_PIVOT.y, pz = DBS_PIVOT.z;
      bar.rotation.x = th;
      bar.position.y = py - (py * c - pz * sn);
      bar.position.z = pz - (py * sn + pz * c);
      g.userData.shells.visible = this.breakK > 0.6 && (st.mag ?? 2) < 2;
    }
    // shotgun pump slides back then forward after each shot
    const pump = g.userData.pump;
    if (pump) pump.position.z = Math.sin(Math.min(1, (1 - this.slideK) * 1.0) * Math.PI) * 0.07 * (this.slideK > 0.01 ? 1 : 0);

    // bolt-action cycling (SR-25): the hand reaches up, throws the bolt back and forward over ~1 s
    const bolt = g.userData.bolt;
    if (bolt) {
      this.boltK = Math.max(0, this.boltK - dt / 0.95);
      const u = 1 - this.boltK;
      const act = this.boltK > 0 && this.boltK < 1;
      const back = act ? Math.sin(clamp01((u - 0.25) / 0.5) * Math.PI) : 0;
      bolt.position.z = back * 0.06;
      g.rotation.z += back * 0.12;
      g.position.y -= back * 0.008;
    }

    // revolver: cylinder rotates a chamber per shot, and swings out while loading
    const cs = g.userData.cylSwing;
    if (cs) {
      this.cylTarget = (this.cylTarget || 0);
      this.cylAng = damp(this.cylAng || 0, this.cylTarget, 22, dt);
      g.userData.cylSpin.rotation.z = this.cylAng;
      this.cylOpen = damp(this.cylOpen || 0, (st.reloadK || 0) > 0 ? 1 : 0, 10, dt);
      cs.rotation.z = this.cylOpen * 1.25;
    }

    // karambit slash: sweeps across the view with a flick of the wrist
    if (isKnife(this.id)) {
      this.slashK = Math.max(0, this.slashK - dt / 0.38);
      const u = 1 - this.slashK;
      const on = this.slashK > 0 && this.slashK < 1;
      const e = on ? ease(u) : 0.5, sw = on ? Math.sin(u * Math.PI) : 0;
      const d = this.slashDir;
      g.position.x += (e - 0.5) * 0.34 * d * (on ? 1 : 0) - sw * 0.02 * d;
      g.position.y += sw * 0.04;
      g.position.z -= sw * 0.16;
      g.rotation.y += -(e - 0.5) * 1.5 * d * (on ? 1 : 0);
      g.rotation.z += (e - 0.5) * 1.2 * d * (on ? 1 : 0);
      g.rotation.x += sw * 0.3;
      // idle: the blade turns slowly in the hand
      if (!on) g.rotation.z += Math.sin(this.t * 0.9) * 0.05;
      const bal = g.userData.bal;
      if (bal) {   // handles fan open while the blade is out; inspect = flip them closed and open again
        let open = 1;
        if (st.action === 'inspect') open = Math.abs(Math.cos(st.actP * Math.PI * 3));
        open *= 1 - Math.max(0, 1 - this.swapT / 0.4) * 0 ;
        const a = (1 - open) * 3.0;
        bal.h1.rotation.z = 0.0; bal.h2.rotation.z = 0.0;
        bal.h1.rotation.x = 0; bal.h2.rotation.x = 0;
        bal.bladeG.rotation.x = -a * 0.0;
        bal.h1.rotation.y = 0.35 + (1 - open) * -0.35;
        bal.h2.rotation.y = -(0.35 + (1 - open) * -0.35);
        bal.bladeG.visible = open > 0.15;
        bal.h1.position.z = 0.0; bal.h2.position.z = 0.0;
        bal.h1.rotation.x = a * 0.0;
      }
    }

    // free hand animation
    const ah = this.actHand;
    ah.visible = this.actK > 0.02 && this.root.visible;
    if (ah.visible) {
      const p = st.actP || 0;
      const kind = act || this.lastAct || 'throw';
      if (act) this.lastAct = act;
      this.nadeMesh.visible = kind === 'throw' && p < 0.5;
      this.bandMesh.visible = kind === 'bandage';
      let hx, hy, hz, rx = 0, rz = 0;
      if (kind === 'throw') {
        const raise = Math.min(1, p / 0.4), swing = Math.max(0, Math.min(1, (p - 0.4) / 0.14)), back = Math.max(0, (p - 0.55) / 0.45);
        hx = lerp(0.2, 0.15, raise); hy = lerp(-0.4, -0.06, raise); hz = lerp(-0.25, -0.12, raise);
        hx = lerp(hx, 0.04, swing); hy = lerp(hy, -0.1, swing); hz = lerp(hz, -0.62, swing);
        hy = lerp(hy, -0.45, back); hz = lerp(hz, -0.3, back); hx = lerp(hx, 0.2, back);
        rx = lerp(0.6, -0.2, swing);
      } else {
        const wob = Math.sin(p * 26) * 0.012;
        const e = Math.min(1, p / 0.12) * Math.min(1, (1 - p) / 0.1);
        hx = lerp(0.2, -0.06, e) + wob; hy = lerp(-0.45, -0.17, e) + Math.abs(wob) * 0.4; hz = lerp(-0.3, -0.3, e);
        rx = 0.3; rz = Math.sin(p * 18) * 0.15;
      }
      ah.position.set(hx, hy, hz); ah.rotation.set(rx, 0, rz);
    }

    // muzzle flash
    const spr = g.userData.flashSprite, light = g.userData.flashLight;
    if (!spr) return;
    if (this.flashT > 0) {
      this.flashT -= dt;
      spr.visible = true;
      light.intensity = Math.max(0, this.flashT / 0.05) * 14;
    } else {
      spr.visible = false;
      light.intensity = 0;
    }
  }
}
