// ---------------------------------------------------------------
// botview.js  -  detailed 3D soldier model that mirrors a Bot's state
//   camo uniforms, plate carrier with pouches, helmet + goggles / NVG mount,
//   gloves, boots, knee pads, pack, radio, own bodycam, per-weapon models.
//   Animation: walk cycle, breathing, aim tracking, recoil, hit flinch,
//   reload gesture, and the reactive death animations (see updateDeath).
// ---------------------------------------------------------------
import * as THREE from 'three';

const PALETTE = [
  { base: '#3c4a5a', dark: '#26303c', light: '#586a7e', pants: '#2f3a48', helmet: 0x2a4a78, band: 0x3d7bff }, // BLUE
  { base: '#5b4036', dark: '#382620', light: '#7d5a4a', pants: '#46322b', helmet: 0x6a2a22, band: 0xff4a33 }, // RED
];
const SKINS = [0xc69a7a, 0x8d5c3f, 0xe0b595, 0x6b4430, 0xb88868];

const bloodMat = new THREE.MeshBasicMaterial({
  color: 0x4a0606, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
});
const poolGeo = new THREE.CircleGeometry(1, 20);
poolGeo.rotateX(-Math.PI / 2);

const std = (color, rough = 0.85, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
const black = std(0x151517, 0.6, 0.4);
const metal = std(0x2b2d30, 0.45, 0.7);
const wood = std(0x5a3d26, 0.7);
const plate = std(0x2b2e2a, 0.6, 0.3);
const vestMat = std(0x20231f);
const pouchMat = std(0x34382c);
const bootMat = std(0x1c1713, 0.7);
const gogLens = std(0x1b2b36, 0.15, 0.6);
const lensMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.2, metalness: 0.8 });
const ledMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a });

// procedural digital camo, one texture per team
const camoCache = [];
function camoMat(team, rough = 0.9) {
  if (!camoCache[team]) {
    const p = PALETTE[team], S = 128;
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d');
    g.fillStyle = p.base; g.fillRect(0, 0, S, S);
    const cols = [p.dark, p.light, p.dark, p.base];
    for (let i = 0; i < 90; i++) {
      g.fillStyle = cols[i % 4];
      const w = 6 + Math.floor(Math.random() * 4) * 5, h = 5 + Math.floor(Math.random() * 3) * 5;
      g.fillRect(Math.floor(Math.random() * S / 5) * 5, Math.floor(Math.random() * S / 5) * 5, w, h);
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    camoCache[team] = t;
  }
  return new THREE.MeshStandardMaterial({ map: camoCache[team], roughness: rough });
}

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// ---- per-weapon models, muzzle toward -z, grip area at the origin ----
function makeGun(kind) {
  const g = new THREE.Group();
  const mag = (w, h, d, x, y, z, rx) => { const m = box(w, h, d, black, x, y, z); m.rotation.x = rx; g.add(m); return m; };
  if (kind === 'rifle') {
    g.add(box(0.045, 0.07, 0.24, black, 0, 0, -0.2), box(0.05, 0.05, 0.3, metal, 0, 0.005, -0.5),
      box(0.02, 0.012, 0.5, metal, 0, 0.045, -0.35), box(0.028, 0.03, 0.09, black, 0, 0.07, -0.3),
      box(0.02, 0.016, 0.02, metal, 0, 0.04, -0.7), box(0.016, 0.016, 0.22, metal, 0, 0.005, -0.76),
      box(0.026, 0.026, 0.07, black, 0, 0.005, -0.89), box(0.04, 0.08, 0.2, black, 0, -0.005, 0.0),
      box(0.03, 0.04, 0.05, black, 0, -0.03, 0.1));
    g.userData.mag = mag(0.032, 0.12, 0.045, 0, -0.09, -0.12, 0.1);
    mag(0.03, 0.09, 0.04, 0, -0.08, -0.04, -0.3);
  } else if (kind === 'smg') {                                   // UMP45: polymer body, rail, straight mag, skeletal stock
    g.add(box(0.048, 0.066, 0.26, black, 0, 0, -0.17), box(0.054, 0.05, 0.17, black, 0, -0.003, -0.38),
      box(0.02, 0.008, 0.28, metal, 0, 0.04, -0.2), box(0.016, 0.016, 0.07, metal, 0, 0.005, -0.52),
      box(0.03, 0.03, 0.035, metal, 0, 0.005, -0.565), box(0.012, 0.025, 0.014, metal, 0, 0.055, -0.5),
      box(0.012, 0.012, 0.2, black, 0, 0.03, 0.14), box(0.012, 0.012, 0.2, black, 0, -0.03, 0.14), box(0.034, 0.1, 0.014, black, 0, 0.0, 0.25));
    g.userData.mag = mag(0.036, 0.15, 0.05, 0, -0.11, -0.2, 0.05);
    mag(0.03, 0.09, 0.04, 0, -0.08, -0.04, -0.3);
  } else if (kind === 'shotgun') {                               // DBS: side-by-side barrels, wood forend and stock
    g.add(box(0.05, 0.065, 0.16, metal, 0, 0, -0.1), box(0.019, 0.019, 0.6, metal, -0.0125, 0.012, -0.5),
      box(0.019, 0.019, 0.6, metal, 0.0125, 0.012, -0.5), box(0.05, 0.034, 0.2, wood, 0, -0.012, -0.4),
      box(0.012, 0.012, 0.012, metal, 0, 0.03, -0.78), box(0.04, 0.07, 0.24, wood, 0, -0.02, 0.12),
      box(0.03, 0.05, 0.05, black, 0, -0.05, 0.0));
    g.userData.mag = null;
  } else if (kind === 'dmr') {
    g.add(box(0.045, 0.07, 0.26, black, 0, 0, -0.2), box(0.05, 0.05, 0.34, metal, 0, 0.005, -0.55),
      box(0.02, 0.012, 0.6, metal, 0, 0.045, -0.4), box(0.016, 0.016, 0.34, metal, 0, 0.005, -0.9),
      box(0.026, 0.026, 0.08, black, 0, 0.005, -1.1), box(0.04, 0.09, 0.22, black, 0, -0.005, 0.02),
      box(0.03, 0.03, 0.05, black, 0, -0.03, 0.14));
    const sc = box(0.036, 0.036, 0.3, black, 0, 0.1, -0.28);
    g.add(sc, box(0.048, 0.048, 0.06, black, 0, 0.1, -0.44), box(0.03, 0.03, 0.04, black, 0, 0.1, -0.1));
    g.add(box(0.012, 0.012, 0.12, metal, -0.03, -0.04, -0.75), box(0.012, 0.012, 0.12, metal, 0.03, -0.04, -0.75));
    g.userData.mag = mag(0.03, 0.1, 0.045, 0, -0.085, -0.12, 0.05);
    mag(0.03, 0.09, 0.04, 0, -0.08, -0.04, -0.3);
  } else if (kind === 'ak') {
    g.add(box(0.045, 0.07, 0.26, metal, 0, 0, -0.18), box(0.05, 0.05, 0.22, wood, 0, 0.0, -0.45),
      box(0.04, 0.025, 0.2, wood, 0, 0.04, -0.45), box(0.014, 0.014, 0.4, metal, 0, 0.02, -0.7),
      box(0.012, 0.03, 0.02, metal, 0, 0.045, -0.82), box(0.024, 0.024, 0.07, black, 0, 0.02, -0.95),
      box(0.04, 0.08, 0.22, wood, 0, -0.005, 0.02), box(0.03, 0.05, 0.05, wood, 0, -0.03, 0.14));
    const m = mag(0.032, 0.13, 0.045, 0, -0.1, -0.15, 0.35); g.userData.mag = m;
    mag(0.03, 0.09, 0.04, 0, -0.08, -0.04, -0.3);
  } else if (kind === 'lmg') {
    g.add(box(0.05, 0.07, 0.34, black, 0, 0, -0.2), box(0.06, 0.05, 0.22, black, 0, -0.01, -0.5),
      box(0.05, 0.02, 0.2, metal, 0, 0.05, -0.5), box(0.016, 0.016, 0.42, metal, 0, 0.01, -0.85),
      box(0.03, 0.03, 0.07, black, 0, 0.01, -1.07), box(0.04, 0.09, 0.22, black, 0, -0.005, 0.04),
      box(0.012, 0.012, 0.2, metal, 0, 0.1, -0.45), box(0.012, 0.012, 0.18, metal, -0.03, -0.05, -0.9),
      box(0.012, 0.012, 0.18, metal, 0.03, -0.05, -0.9));
    g.userData.mag = box(0.075, 0.09, 0.13, black, 0, -0.1, -0.15); g.add(g.userData.mag);
    mag(0.03, 0.09, 0.04, 0, -0.08, -0.04, -0.3);
  } else if (kind === 'deagle') {
    g.add(box(0.034, 0.05, 0.3, black, 0, 0.01, -0.06), box(0.03, 0.04, 0.16, metal, 0, 0.0, -0.26),
      box(0.04, 0.12, 0.06, black, 0, -0.08, 0.05));
  } else if (kind === 'revolver') {
    g.add(box(0.028, 0.045, 0.1, metal, 0, 0.03, -0.06), box(0.02, 0.02, 0.15, metal, 0, 0.03, -0.18),
      box(0.04, 0.04, 0.05, metal, 0, 0.03, -0.07), box(0.03, 0.08, 0.04, wood, 0, -0.03, 0.0));
    g.userData.mag = null;
  } else { // pistol
    g.add(box(0.03, 0.04, 0.2, metal, 0, 0.03, -0.1), box(0.032, 0.05, 0.1, black, 0, 0.0, -0.02));
    g.userData.mag = mag(0.026, 0.08, 0.035, 0, -0.06, -0.03, 0.1);
  }
  return g;
}

// where the support hand / trigger hand sit, per weapon (in torso space)
const HANDS = {
  rifle: { l: [0.04, 0.3, -0.52], z: 0 }, smg: { l: [0.04, 0.3, -0.4], z: 0 },
  shotgun: { l: [0.04, 0.28, -0.5], z: 0 }, dmr: { l: [0.04, 0.3, -0.6], z: 0 },
  pistol: { l: [0.1, 0.3, -0.34], z: -0.2 },
  ak: { l: [0.04, 0.3, -0.52], z: 0 }, lmg: { l: [0.04, 0.28, -0.62], z: 0 },
  revolver: { l: [0.1, 0.3, -0.34], z: -0.2 },
  deagle: { l: [0.1, 0.3, -0.34], z: -0.2 },
};

export class BotView {
  constructor(scene, bot) {
    this.bot = bot;
    const team = bot.team, p = PALETTE[team];
    const camo = camoMat(team);
    const pants = camoMat(team, 0.95);
    pants.color = new THREE.Color(0xbbbbbb);
    const helmet = std(p.helmet, 0.8);
    const band = std(p.band, 0.6);
    const skin = std(SKINS[Math.floor(Math.random() * SKINS.length)], 0.8);
    this.camo = camo;
    this.band = band;

    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';

    // ---- legs: camo trousers, knee pads, tucked boots, thigh holster ----
    const mkLeg = (x) => {
      const l = new THREE.Group(); l.position.set(x, 0.88, 0);
      l.add(box(0.17, 0.88, 0.2, pants, 0, -0.44, 0));
      l.add(box(0.19, 0.13, 0.06, black, 0, -0.5, -0.11));            // knee pad
      l.add(box(0.2, 0.24, 0.31, bootMat, 0, -0.76, -0.03));          // boot shaft + foot
      l.add(box(0.2, 0.04, 0.34, black, 0, -0.875, -0.04));           // sole
      l.add(box(0.19, 0.07, 0.1, bootMat, 0, -0.74, -0.2));           // toe
      return l;
    };
    this.legL = mkLeg(-0.11); this.legR = mkLeg(0.11);
    this.legR.add(box(0.05, 0.16, 0.1, pouchMat, 0.11, -0.2, 0));     // drop-leg holster
    this.legL.add(box(0.05, 0.12, 0.12, pouchMat, -0.11, -0.2, 0));   // utility pouch

    // ---- torso: camo shirt under a plate carrier ----
    this.upper = new THREE.Group();
    this.upper.position.set(0, 0.88, 0);
    const U = this.upper;
    U.add(box(0.44, 0.58, 0.25, camo, 0, 0.29, 0));
    U.add(box(0.46, 0.4, 0.28, vestMat, 0, 0.32, 0));
    U.add(box(0.3, 0.3, 0.03, plate, 0, 0.37, -0.15));                // front plate
    U.add(box(0.3, 0.3, 0.03, plate, 0, 0.37, 0.15));                 // back plate
    for (const x of [-0.09, 0, 0.09]) U.add(box(0.075, 0.1, 0.05, pouchMat, x, 0.2, -0.17)); // mag pouches
    U.add(box(0.12, 0.05, 0.03, pouchMat, 0.0, 0.1, -0.16));          // admin pouch
    U.add(box(0.05, 0.09, 0.07, pouchMat, -0.25, 0.18, -0.04), box(0.05, 0.09, 0.07, pouchMat, 0.25, 0.18, -0.04)); // side pouches
    U.add(box(0.48, 0.05, 0.3, vestMat, 0, 0.06, 0));                 // cummerbund
    for (const x of [-0.12, 0.12]) U.add(box(0.07, 0.04, 0.29, vestMat, x, 0.52, 0)); // shoulder straps
    U.add(box(0.05, 0.1, 0.04, black, -0.19, 0.46, -0.16));           // radio
    U.add(box(0.008, 0.2, 0.008, black, -0.205, 0.6, -0.16));         // antenna
    // the soldier's own bodycam on the chest, with a blinking REC light
    U.add(box(0.06, 0.04, 0.025, black, 0.04, 0.5, -0.175));
    this.led = box(0.008, 0.008, 0.005, ledMat, 0.06, 0.52, -0.19);
    U.add(this.led);
    U.add(box(0.1, 0.1, 0.05, band, 0.18, 0.43, -0.16));              // team armband patch on chest
    if (Math.random() < 0.6) {                                        // assault pack
      U.add(box(0.34, 0.38, 0.16, pouchMat, 0, 0.32, 0.22));
      U.add(box(0.3, 0.1, 0.05, vestMat, 0, 0.22, 0.31));
    }
    U.add(box(0.08, 0.07, 0.08, skin, 0, 0.62, 0));                   // neck

    // ---- head ----
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.108, 12, 10), skin);
    head.position.set(0, 0.72, 0); head.castShadow = true;
    this.head = head;
    U.add(head);
    const hel = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), helmet);
    hel.scale.set(1, 0.95, 1.12); hel.position.set(0, 0.02, 0.01); hel.castShadow = true;
    head.add(hel);
    head.add(box(0.2, 0.012, 0.04, black, 0, 0.03, -0.13));           // helmet front rim
    head.add(box(0.06, 0.05, 0.03, black, 0, 0.07, -0.13));           // NVG shroud
    if (Math.random() < 0.55) {                                       // flipped-up NVG tube
      const n = box(0.07, 0.05, 0.08, black, 0, 0.12, -0.1); n.rotation.x = 0.6; head.add(n);
    }
    head.add(box(0.03, 0.08, 0.07, black, -0.125, -0.005, 0.0), box(0.03, 0.08, 0.07, black, 0.125, -0.005, 0.0)); // headset
    head.add(box(0.19, 0.045, 0.05, black, 0, 0.0, -0.095));          // goggle frame
    head.add(box(0.16, 0.032, 0.012, gogLens, 0, 0.0, -0.124));       // goggle lens
    head.add(box(0.025, 0.035, 0.12, black, -0.108, 0.0, -0.03), box(0.025, 0.035, 0.12, black, 0.108, 0.0, -0.03)); // goggle strap
    head.add(box(0.15, 0.06, 0.05, black, 0, -0.065, -0.075));        // face gaiter
    head.add(box(0.012, 0.07, 0.012, black, -0.1, -0.08, -0.02), box(0.012, 0.07, 0.012, black, 0.1, -0.08, -0.02)); // chin strap

    // ---- weapons (all built once, one shown) and arms (rebuilt per weapon) ----
    this.gun = new THREE.Group();
    this.gun.position.set(0.07, 0.3, 0);
    this.guns = {};
    for (const k of ['rifle', 'ak', 'lmg', 'smg', 'shotgun', 'dmr', 'pistol', 'revolver', 'deagle']) {
      this.guns[k] = makeGun(k);
      this.guns[k].visible = false;
      this.gun.add(this.guns[k]);
    }
    U.add(this.gun);
    this.armGroup = new THREE.Group();
    U.add(this.armGroup);
    this.camoSleeve = camo;
    this.glove = black;
    this.shownGun = null;
    this.setGun('rifle');

    this.root.add(this.legL, this.legR, this.upper);
    this.root.visible = false;
    scene.add(this.root);

    // pool of blood under a corpse
    this.pool = new THREE.Mesh(poolGeo, bloodMat);
    this.pool.visible = false;
    scene.add(this.pool);

    this.phase = Math.random() * 6;
    this.breath = Math.random() * 6;
    this.deathReady = false;
    this.kick = 0; this.flinch = 0; this.pitch = 0; this.reloadK = 0;
  }

  // switch the visible gun model and re-pose both arms around it
  setGun(kind) {
    kind = this.guns[kind] ? kind : 'rifle';
    if (this.shownGun === kind) return;
    this.shownGun = kind;
    for (const k in this.guns) this.guns[k].visible = k === kind;
    const H = HANDS[kind];
    this.gun.position.set(0.07, 0.3, H.z);
    this.curMag = this.guns[kind].userData.mag;
    this.curMagY = this.curMag ? this.curMag.position.y : 0;

    const A = this.armGroup;
    for (const o of this.armParts || []) A.remove(o);
    this.armParts = [];
    const limb = (a, b, mat, w) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      const m = box(w, w, len, mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      m.rotation.order = 'YXZ';
      m.rotation.set(-Math.asin(dy / len), Math.atan2(dx, dz), 0);
      A.add(m); this.armParts.push(m);
      return m;
    };
    const arm = (shoulder, hand, side) => {
      const d = Math.hypot(hand[0] - shoulder[0], hand[1] - shoulder[1], hand[2] - shoulder[2]);
      const L = 0.3, h = Math.sqrt(Math.max(0, L * L - (d / 2) * (d / 2)));
      const mid = shoulder.map((v, i) => (v + hand[i]) / 2);
      const elbow = [mid[0] + side * 0.6 * h, mid[1] - 0.8 * h, mid[2] + 0.1 * h];
      const up = limb(shoulder, elbow, this.camoSleeve, 0.1);
      limb(elbow, hand, this.camoSleeve, 0.085);
      const pad = box(0.07, 0.1, 0.085, this.glove, elbow[0], elbow[1], elbow[2]);   // elbow pad
      const glove = box(0.1, 0.09, 0.11, this.glove, hand[0], hand[1], hand[2]);     // glove
      A.add(pad, glove); this.armParts.push(pad, glove);
      return up;
    };
    const lUp = arm([-0.26, 0.52, 0], H.l, -1);
    arm([0.26, 0.52, 0], [0.07, 0.24, -0.1 + H.z], 1);
    const ab = box(0.12, 0.09, 0.12, this.band, lUp.position.x, lUp.position.y, lUp.position.z); // armband
    A.add(ab); this.armParts.push(ab);
  }

  update(dt) {
    const b = this.bot;
    this.root.visible = b.spawned;
    if (!b.spawned) return;

    this.setGun(b.weapon.id);

    if (!b.alive) { this.updateDeath(b); return; }

    // ---- alive: reset any death pose, then animate ----
    if (this.deathReady) {
      this.deathReady = false;
      this.pool.visible = false;
      this.upper.rotation.set(0, 0, 0);
      this.head.rotation.set(0, 0, 0);
    }
    this.root.position.set(b.pos.x, b.pos.y, b.pos.z);
    this.root.rotation.set(0, b.yaw, 0);
    const sp = Math.min(1, b.speedNow / 3);
    this.phase += b.speedNow * dt * 2.4;
    this.breath += dt * 1.9;
    this.legL.rotation.x = Math.sin(this.phase) * 0.8 * sp;
    this.legR.rotation.x = -Math.sin(this.phase) * 0.8 * sp;

    // events written by Bot / Match
    if (b.kick) { this.kick = Math.max(this.kick, b.kick); b.kick = 0; }
    if (b.flinch) { this.flinch = 1; b.flinch = 0; this.flinchSide = Math.random() < 0.5 ? -1 : 1; }
    this.kick = Math.max(0, this.kick - dt * 9);
    this.flinch = Math.max(0, this.flinch - dt * 5);

    // aim tracking: head and gun follow the target's height
    let pitch = 0;
    if ((b.state === 'combat') && b.target && b.target.alive) {
      const eyeY = b.pos.y + 1.45, ty = b.target.pos.y + (b.target.height || 1.7) * 0.7;
      pitch = Math.atan2(ty - eyeY, Math.hypot(b.target.pos.x - b.pos.x, b.target.pos.z - b.pos.z) || 1);
    }
    this.pitch += (pitch - this.pitch) * Math.min(1, dt * 10);

    // reload gesture: gun cants over while the mag drops out and a new one comes in
    const rel = b.weapon.reloading ? 1 : 0;
    this.reloadK += (rel - this.reloadK) * Math.min(1, dt * 8);
    const rp = b.weapon.reloading ? Math.sin((b.weapon.reloadProgress ?? 0.5) * Math.PI) : 0;

    const breathe = Math.sin(this.breath) * 0.012 * (1 - sp * 0.7);
    this.upper.position.y = 0.88 + Math.abs(Math.sin(this.phase)) * 0.03 * sp + breathe * 0.4;
    this.upper.rotation.set(
      this.flinch * 0.22 + this.kick * 0.03 + breathe * 0.6,
      0,
      (this.flinch * 0.12 * (this.flinchSide || 1)),
    );
    this.head.rotation.x = this.pitch * 0.7 - this.flinch * 0.15;
    this.gun.rotation.x = this.pitch * 0.9 + this.kick * 0.05 - this.reloadK * 0.3;
    this.gun.position.z = (HANDS[this.shownGun].z || 0) + this.kick * 0.045;
    this.gun.position.y = 0.3 - this.reloadK * 0.04;
    if (this.curMag) {
      // mag slides out, drops, and a fresh one slides in
      this.curMag.position.y = this.curMagY - (rp > 0.25 && rp < 0.6 ? 0.18 : 0) * this.reloadK;
    }
    this.led.visible = (Math.floor(this.breath * 0.5) % 2) === 0;
  }

  // Death pose. Direction depends on where the killing shot came from:
  //   from the front -> falls over backwards     from behind -> face-plants
  //   from the side  -> topples sideways          headshot    -> head snaps back
  //   ~28% of kills  -> "crumple": knees buckle first, then the body drops
  updateDeath(b) {
    const info = b.deathInfo;
    const t = b.deathT;

    if (!this.deathReady) {
      this.deathReady = true;
      const a = Math.abs(info.rel);
      this.kind = a < 1.0 ? 'back' : a > 2.1 ? 'forward' : 'side';
      this.side = info.rel > 0 ? -1 : 1;   // shooter on the left -> fall to the right
      this.delay = info.variant === 'crumple' ? 0.32 : 0;
      this.landed = false;
      this.upper.position.y = 0.88;
      this.gun.rotation.set(0, 0, 0);
      this.gun.position.set(0.07, 0.3, HANDS[this.shownGun].z || 0);
      this.led.visible = false;
    }

    // knees buckle (crumple variant)
    const ek = this.delay ? Math.min(1, t / this.delay) : 0;
    this.legL.rotation.x = 1.0 * ek;
    this.legR.rotation.x = -0.5 * ek;
    this.upper.rotation.x = -0.45 * ek;

    // main fall
    const fk = Math.min(1, Math.max(0, (t - this.delay) / 0.55));
    const ease = fk * fk;
    const since = t - this.delay - 0.55;
    const land = since > 0 ? Math.sin(since * 16) * Math.exp(-since * 8) * 0.07 : 0;

    this.root.rotation.set(0, b.yaw, 0);
    if (this.kind === 'back') this.root.rotation.x = 1.5 * ease + land;
    else if (this.kind === 'forward') this.root.rotation.x = -1.5 * ease - land;
    else this.root.rotation.z = this.side * 1.5 * ease + this.side * land;

    // body is knocked away from the shooter, and settles flat on the floor
    const slide = (1 - Math.exp(-5 * t)) * (info.head ? 0.35 : 0.6);
    const dx = info.dir ? info.dir.x * slide : 0, dz = info.dir ? info.dir.z * slide : 0;
    const drop = -0.25 * ek * (1 - ease);
    this.root.position.set(b.pos.x + dx, b.pos.y + 0.12 * ease + drop, b.pos.z + dz);

    // headshot: head whips back
    this.head.rotation.x = info.head ? 0.7 * Math.min(1, t * 8) : 0;
    if (this.kind !== 'side') this.upper.rotation.x += (this.kind === 'back' ? 0.25 : -0.2) * ease;

    // thud + blood pool when the body hits the ground
    if (!this.landed && since > 0) {
      this.landed = true;
      b.ctx.audio?.impact(b.pos.x + dx, 0.1, b.pos.z + dz, 'flesh');
    }
    if (t > 0.35) {
      const grow = Math.min(1, (t - 0.35) / 2.4);
      this.pool.visible = true;
      this.pool.position.set(b.pos.x + dx, 0.016, b.pos.z + dz);
      this.pool.scale.setScalar((info.head ? 0.95 : 0.7) * (0.15 + 0.85 * grow));
    }
  }
}
