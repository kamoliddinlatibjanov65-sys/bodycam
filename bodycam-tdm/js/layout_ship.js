// ---------------------------------------------------------------
// layout_ship.js  -  NIGHT SHIPYARD map as pure data (no three.js)
//   container yard, gantry crane over the centre lane, two offices,
//   quay edges on east and west with moored ships. The whole thing is
//   point-symmetric (x,z) -> (-x,-z), so both teams get the same map.
//   BLUE spawns south (z>0), RED north (z<0).
// ---------------------------------------------------------------
import { CFG } from './config.js';
import { makeBox } from './utils.js';

export function buildShipyard() {
  const boxes = [];
  const decor = [];     // visual only (no collision)
  const lamps = [];     // floodlight poles
  const add = (cx, cz, sx, sz, h, mat = 'concrete', y0 = 0, tag = 'solid') => {
    const b = makeBox(cx, y0 + h / 2, cz, sx, h, sz);
    b.mat = mat; b.tag = tag;
    boxes.push(b);
    return b;
  };
  const both = (fn) => ((...a) => { fn(...a); });   // readability helper
  void both;

  const S = CFG.world.size, H = S / 2;

  // ---- outer wall + quay rails (rails are too tall to vault, so nobody ends up in the water) ----
  add(0, -H - 0.5, S + 2, 1, 6, 'concrete');
  add(0, H + 0.5, S + 2, 1, 6, 'concrete');
  add(-H - 0.5, 0, 1, S, 6, 'concrete');
  add(H + 0.5, 0, 1, S, 6, 'concrete');
  add(36.6, 0, 0.4, S, 1.7, 'metal', 0, 'rail');
  add(-36.6, 0, 0.4, S, 1.7, 'metal', 0, 'rail');

  // generic building (same helper as the yard map)
  function building(cx, cz, w, d, h, doors = {}, t = 0.4, mat = 'concrete') {
    const sides = [
      { k: 'n', fixed: cz - d / 2, len: w, c: cx, horiz: true },
      { k: 's', fixed: cz + d / 2, len: w, c: cx, horiz: true },
      { k: 'w', fixed: cx - w / 2, len: d, c: cz, horiz: false },
      { k: 'e', fixed: cx + w / 2, len: d, c: cz, horiz: false },
    ];
    for (const s of sides) {
      const gaps = (doors[s.k] || []).map(([off, wd]) => [s.c + off - wd / 2, s.c + off + wd / 2]).sort((a, b) => a[0] - b[0]);
      let cursor = s.c - s.len / 2;
      const end = s.c + s.len / 2, segs = [];
      for (const [g0, g1] of gaps) { if (g0 > cursor) segs.push([cursor, g0]); cursor = g1; }
      if (cursor < end) segs.push([cursor, end]);
      for (const [a, b] of segs) {
        const mid = (a + b) / 2, len = b - a;
        if (s.horiz) add(mid, s.fixed, len, t, h, mat);
        else add(s.fixed, mid, t, len, h, mat);
      }
    }
    add(cx, cz, w + t + 0.2, d + t + 0.2, 0.4, 'metal', h, 'roof');
  }

  // ---- gantry crane straddling the centre lane ----
  for (const [x, z] of [[-9, -5], [9, -5], [-9, 5], [9, 5]]) add(x, z, 1.2, 1.2, 14, 'cont_yellow', 0, 'pillar');
  for (const z of [-5, 5]) add(0, z, 22, 1.4, 1.4, 'cont_yellow', 13.6, 'roof');
  add(0, 0, 1.4, 12, 1.0, 'cont_yellow', 14.2, 'roof');
  add(0, 0, 12, 2.4, 2.6, 'cont_yellow', 4.6, 'roof');           // container hanging from the spreader (passable underneath)
  decor.push({ cx: 0, cy: 10.5, cz: 0, sx: 0.12, sy: 7.2, sz: 0.12, mat: 'metal' });
  decor.push({ cx: 4, cy: 10.5, cz: 0, sx: 0.08, sy: 7.2, sz: 0.08, mat: 'metal' });
  decor.push({ cx: -4, cy: 10.5, cz: 0, sx: 0.08, sy: 7.2, sz: 0.08, mat: 'metal' });

  // ---- offices (point-symmetric pair) ----
  building(-26, -6, 10, 7, 3.2, { s: [[0, 4]], e: [[-1, 4]] });   // doors are 4 m so bots (1 m nav cells) can path through
  building(26, 6, 10, 7, 3.2, { n: [[0, 4]], w: [[1, 4]] });
  add(-27, -8.4, 3.0, 0.9, 0.9, 'metal');                  // desks (kept clear of the door lanes)
  add(27, 8.4, 3.0, 0.9, 0.9, 'metal');
  add(-22.6, -3.6, 0.9, 1.6, 1.0, 'crate');
  add(22.6, 3.6, 0.9, 1.6, 1.0, 'crate');

  // ---- shipping containers: [cx, cz, sx, sz, stack(1|2), colour] for the north half, mirrored for the south ----
  const CONT = [
    [-26, -32, 12, 2.4, 2, 'red'], [-26, -29.6, 12, 2.4, 1, 'blue'],
    [-8, -28, 2.4, 10, 1, 'green'], [9, -31, 12, 2.4, 2, 'rust'],
    [27, -30, 2.4, 8, 2, 'blue'], [30, -20, 12, 2.4, 1, 'red'],
    [-32, -17, 2.4, 10, 1, 'rust'], [-17, -20, 12, 2.4, 1, 'green'],
    [14, -16, 12, 2.4, 2, 'green'], [0, -22, 6, 2.4, 1, 'rust'],
    [-14, -8, 2.4, 6, 1, 'blue'], [22, -10, 2.4, 6, 1, 'red'],
  ];
  for (const [x, z, sx, sz, stack, col] of CONT) {
    for (const m of [1, -1]) {
      for (let s = 0; s < stack; s++) add(m * x, m * z, sx, sz, 2.6, 'cont_' + col, s * 2.6, s ? 'roof' : 'solid');
    }
  }

  // ---- low cover (vaultable) ----
  const LOW = [
    [-4, -8, 4, 0.8, 1.0, 'concrete'], [-20, -26, 0.8, 4, 1.0, 'concrete'], [18, -26, 3, 0.8, 1.0, 'concrete'],
    [8, -9, 2.6, 1.2, 1.8, 'metal'],          // forklift
    [-4, -17, 1.2, 1.2, 1.0, 'crate'], [-22, -14, 1.2, 1.2, 1.0, 'crate'], [34, -12, 1.4, 1.4, 1.4, 'crate'],
    [12, -24, 0.8, 0.8, 1.1, 'metal'], [12.9, -24, 0.8, 0.8, 1.1, 'metal'],     // drums
  ];
  for (const [x, z, sx, sz, h, mat] of LOW) { add(x, z, sx, sz, h, mat); add(-x, -z, sx, sz, h, mat); }
  add(0, 0, 2.4, 2.4, 1.2, 'crate');                       // centre crate under the hook

  // ---- floodlight poles (collidable) + the lights themselves ----
  const POLES = [[-15, -25], [9, -24], [31, -14], [-27, -14], [0, -14]];
  const lights = [];
  for (const [x, z] of POLES) {
    for (const m of [1, -1]) {
      lamps.push({ x: m * x, z: m * z, h: 9 });
      add(m * x, m * z, 0.3, 0.3, 9, 'metal', 0, 'pole');
      lights.push({ x: m * x, y: 8.6, z: m * z, color: 0xffd49a, intensity: 120, dist: 32 });
    }
  }
  lights.pop(); lights.pop();                               // drop the two (0,±14) lights near the crane to save GPU: the crane has its own
  lights.push({ x: 0, y: 12, z: -5, color: 0xff3a22, intensity: 18, dist: 16 });   // crane warning beacons
  lights.push({ x: 0, y: 12, z: 5, color: 0xff3a22, intensity: 18, dist: 16 });
  lights.push({ x: -26, y: 2.8, z: -6, color: 0xd6ecff, intensity: 14, dist: 10 });  // office strip lights
  lights.push({ x: 26, y: 2.8, z: 6, color: 0xd6ecff, intensity: 14, dist: 10 });
  lights.push({ x: 0, y: 6.5, z: 0, color: 0xffe2b8, intensity: 60, dist: 24 });     // work light under the crane

  // ---- quay: water, moored ships (visual only), dock lights ----
  decor.push({ kind: 'water', x0: 36.8, x1: 45, z0: -45, z1: 45 });
  decor.push({ kind: 'water', x0: -45, x1: -36.8, z0: -45, z1: 45 });
  for (const m of [1, -1]) {
    decor.push({ cx: m * 42, cy: 3, cz: -m * 22, sx: 7, sy: 10, sz: 34, mat: 'hull' });           // hull
    decor.push({ cx: m * 42, cy: 8.6, cz: -m * 22, sx: 6.6, sy: 1, sz: 33, mat: 'cont_rust' });    // deck
    decor.push({ cx: m * 42.5, cy: 13, cz: -m * 12, sx: 5, sy: 8, sz: 7, mat: 'concrete' });        // bridge block
    decor.push({ cx: m * 42.5, cy: 17.6, cz: -m * 12, sx: 5.4, sy: 1.2, sz: 7.4, mat: 'metal' });
    decor.push({ cx: m * 41, cy: 11.6, cz: -m * 28, sx: 3, sy: 2.6, sz: 12, mat: 'cont_blue' });    // deck cargo
    decor.push({ cx: m * 41, cy: 11.6, cz: -m * 38, sx: 3, sy: 2.6, sz: 6, mat: 'cont_red' });
    for (let k = 0; k < 7; k++) {                                                                   // port-hole / deck lights
      decor.push({ cx: m * 38.6, cy: 6.5, cz: -m * (8 + k * 4.6), sx: 0.2, sy: 0.35, sz: 0.9, glow: 0xffe6b0 });
    }
    decor.push({ cx: m * 42.5, cy: 15.5, cz: -m * 9, sx: 0.4, sy: 0.5, sz: 0.4, glow: 0xffffff });
    for (let z = -40; z <= 40; z += 10) {                                                          // quay-side lamps
      decor.push({ cx: m * 35.4, cy: 2.4, cz: z, sx: 0.12, sy: 4.8, sz: 0.12, mat: 'metal' });
      decor.push({ cx: m * 35.4, cy: 4.9, cz: z, sx: 0.5, sy: 0.12, sz: 0.5, glow: 0xffd9a0 });
    }
  }

  // ---- spawns: BLUE south apron, RED north apron (open ground beyond the containers) ----
  const spawns = { 0: [], 1: [] };
  for (const x of [-16, -8, 0, 8, 16]) {
    spawns[0].push({ x, z: 41, yaw: 0 });
    spawns[1].push({ x: -x, z: -41, yaw: Math.PI });
  }
  for (const x of [-12, 12]) {
    spawns[0].push({ x, z: 38, yaw: 0 });
    spawns[1].push({ x: -x, z: -38, yaw: Math.PI });
  }

  // ---- bot roam points (north half, mirrored) ----
  const WP = [
    [-16.5, -26.5], [-12, -32], [0, -28], [17.5, -24.5], [21, -33], [31, -27], [33, -15], [-27, -24], [-24, -12],
    [-6.5, -16.5], [10, -22], [16, -10], [0, -8], [4, 0], [-26, -6], [-4, -4], [-2, -34], [20, -38], [-30, -37],
  ];
  const waypoints = [];
  for (const [x, z] of WP) { waypoints.push({ x, z }); waypoints.push({ x: -x, z: -z }); }

  return {
    id: 'ship', size: S, boxes, spawns, waypoints, lights, decor, lamps,
    theme: {
      night: true,
      sky: 0x04060b, fog: 0x070b13, fogDensity: 0.016,
      hemiSky: 0x1b2a44, hemiGround: 0x0a0a0c, hemiInt: 0.75,
      sunColor: 0x7e9ad0, sunInt: 1.1, stripes: false,
    },
  };
}
