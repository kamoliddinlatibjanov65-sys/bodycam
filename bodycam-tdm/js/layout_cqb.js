// ---------------------------------------------------------------
// layout_cqb.js  -  WAREHOUSE (close quarters) map as pure data
//   60 x 60 m. One big warehouse with four wide doors, racks and a
//   central block inside; a street ring with cars and barriers outside.
//   Point-symmetric (x,z) -> (-x,-z). BLUE spawns south, RED north.
// ---------------------------------------------------------------
import { makeBox } from './utils.js';

export function buildWarehouse() {
  const S = 60, H = S / 2;
  const boxes = [], decor = [], lamps = [], lights = [];
  const add = (cx, cz, sx, sz, h, mat = 'concrete', y0 = 0, tag = 'solid') => {
    const b = makeBox(cx, y0 + h / 2, cz, sx, h, sz);
    b.mat = mat; b.tag = tag;
    boxes.push(b);
  };
  // place a box and its point-mirror
  const pair = (cx, cz, sx, sz, h, mat, y0, tag) => {
    add(cx, cz, sx, sz, h, mat, y0, tag);
    if (Math.abs(cx) > 1e-6 || Math.abs(cz) > 1e-6) add(-cx, -cz, sx, sz, h, mat, y0, tag);
  };

  // outer wall
  add(0, -H - 0.5, S + 2, 1, 6, 'concrete');
  add(0, H + 0.5, S + 2, 1, 6, 'concrete');
  add(-H - 0.5, 0, 1, S, 6, 'concrete');
  add(H + 0.5, 0, 1, S, 6, 'concrete');

  // ---- the warehouse (36 x 30) with wide doors ----
  function building(cx, cz, w, d, h, doors, t = 0.5, mat = 'brick') {
    const sides = [
      { k: 'n', fixed: cz - d / 2, len: w, c: cx, horiz: true },
      { k: 's', fixed: cz + d / 2, len: w, c: cx, horiz: true },
      { k: 'w', fixed: cx - w / 2, len: d, c: cz, horiz: false },
      { k: 'e', fixed: cx + w / 2, len: d, c: cz, horiz: false },
    ];
    for (const s of sides) {
      const gaps = (doors[s.k] || []).map(([off, wd]) => [s.c + off - wd / 2, s.c + off + wd / 2]).sort((a, b) => a[0] - b[0]);
      let cur = s.c - s.len / 2; const end = s.c + s.len / 2, segs = [];
      for (const [g0, g1] of gaps) { if (g0 > cur) segs.push([cur, g0]); cur = g1; }
      if (cur < end) segs.push([cur, end]);
      for (const [a, b] of segs) {
        const mid = (a + b) / 2, len = b - a;
        if (s.horiz) add(mid, s.fixed, len, t, h, mat); else add(s.fixed, mid, t, len, h, mat);
      }
    }
    add(cx, cz, w + t + 0.2, d + t + 0.2, 0.4, 'metal', h, 'roof');
  }
  building(0, 0, 36, 30, 5.5, { n: [[-9, 4.4], [9, 4.4]], s: [[-9, 4.4], [9, 4.4]], w: [[0, 5]], e: [[0, 5]] });

  // ---- inside: central block, racks, pillars, crates ----
  add(0, 0, 6, 6, 3, 'crate');
  pair(-10, -8, 8, 1.4, 2.6, 'crate');
  pair(9, -6, 6, 1.4, 2.6, 'crate');
  pair(-4, -11.5, 1.4, 5, 2.6, 'crate');
  pair(-13, -6, 1, 1, 5.5, 'concrete', 0, 'pillar');
  pair(-16, -11, 2.4, 2.4, 2.4, 'crate');
  pair(3, -8, 2, 2, 1.2, 'crate');

  // ---- outside: street cover ----
  pair(24, -20, 2.2, 4.6, 1.5, 'metal');
  pair(-23, -6, 2.2, 4.6, 1.5, 'metal');
  pair(-26, -25, 3, 1.6, 1.4, 'metal');
  pair(-8, -23, 3.6, 0.8, 1.0, 'concrete');
  pair(6, -21, 3.6, 0.8, 1.0, 'concrete');
  pair(0, -22, 4, 0.8, 1.0, 'concrete');
  pair(12, -21, 2.4, 2.4, 1.2, 'crate');
  pair(-18.5 - 4, -20, 2.4, 2.4, 2.4, 'crate');

  // ---- light ----
  for (const [x, z] of [[-8, -6], [8, -6], [8, 6], [-8, 6]]) {
    lights.push({ x, y: 4.8, z, color: 0xe4ecff, intensity: 38, dist: 20 });
    decor.push({ cx: x, cy: 5.2, cz: z, sx: 2.6, sy: 0.1, sz: 0.4, glow: 0xf2f6ff });
  }
  for (const [x, z] of [[-21, -22], [21, -22], [21, 22], [-21, 22]]) {
    lamps.push({ x, z, h: 8 });
    add(x, z, 0.3, 0.3, 8, 'metal', 0, 'pole');
    lights.push({ x, y: 7.6, z, color: 0xffd49a, intensity: 110, dist: 30 });
  }

  // ---- spawns ----
  const spawns = { 0: [], 1: [] };
  for (const x of [-12, -6, 0, 6, 12]) { spawns[0].push({ x, z: 25, yaw: 0 }); spawns[1].push({ x: -x, z: -25, yaw: Math.PI }); }
  for (const x of [-16, 16]) { spawns[0].push({ x, z: 21, yaw: 0 }); spawns[1].push({ x: -x, z: -21, yaw: Math.PI }); }

  // ---- bot roam points (north half, mirrored) ----
  const WP = [
    [-10, -12], [0, -9], [10, -12], [-15, -4], [14, -3], [4.5, -4.5], [-24, -14], [24, -14], [-10, -26], [10, -26], [0, -26],
    [-9, -17], [9, -17], [-26, 0], [26, -6], [-5, -3],
  ];
  const waypoints = [];
  for (const [x, z] of WP) { waypoints.push({ x, z }); waypoints.push({ x: -x, z: -z }); }

  return {
    id: 'cqb', size: S, boxes, spawns, waypoints, lights, decor, lamps,
    theme: {
      night: true,
      sky: 0x0b0e16, fog: 0x10141d, fogDensity: 0.02,
      hemiSky: 0x2a3550, hemiGround: 0x101014, hemiInt: 0.95,
      sunColor: 0x8fa6d8, sunInt: 0.9, stripes: false,
    },
  };
}
