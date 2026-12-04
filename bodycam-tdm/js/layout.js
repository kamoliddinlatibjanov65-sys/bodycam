// ---------------------------------------------------------------
// layout.js  -  the map as pure data (no three.js, so it is testable)
// Coordinates: x = east/west, z = north(-)/south(+), y = up.
// ---------------------------------------------------------------
import { CFG } from './config.js';
import { makeBox } from './utils.js';

export function buildLayout() {
  const boxes = [];
  const add = (cx, cz, sx, sz, h, mat = 'concrete', y0 = 0, tag = 'solid') => {
    const b = makeBox(cx, y0 + h / 2, cz, sx, h, sz);
    b.mat = mat;
    b.tag = tag;
    boxes.push(b);
    return b;
  };

  const S = CFG.world.size;
  const H = S / 2;

  // ---- outer perimeter wall ----
  add(0, -H - 0.5, S + 2, 1, 6, 'concrete');
  add(0, H + 0.5, S + 2, 1, 6, 'concrete');
  add(-H - 0.5, 0, 1, S, 6, 'concrete');
  add(H + 0.5, 0, 1, S, 6, 'concrete');

  // ---- generic building with door gaps ----
  // doors: { n|s|w|e: [[offsetFromSideCentre, width], ...] }
  function building(cx, cz, w, d, h, doors = {}, t = 0.5, mat = 'brick') {
    const sides = [
      { k: 'n', fixed: cz - d / 2, len: w, c: cx, horiz: true },
      { k: 's', fixed: cz + d / 2, len: w, c: cx, horiz: true },
      { k: 'w', fixed: cx - w / 2, len: d, c: cz, horiz: false },
      { k: 'e', fixed: cx + w / 2, len: d, c: cz, horiz: false },
    ];
    for (const s of sides) {
      const gaps = (doors[s.k] || [])
        .map(([off, wd]) => [s.c + off - wd / 2, s.c + off + wd / 2])
        .sort((a, b) => a[0] - b[0]);
      let cursor = s.c - s.len / 2;
      const end = s.c + s.len / 2;
      const segs = [];
      for (const [g0, g1] of gaps) {
        if (g0 > cursor) segs.push([cursor, g0]);
        cursor = g1;
      }
      if (cursor < end) segs.push([cursor, end]);
      for (const [a, b] of segs) {
        const mid = (a + b) / 2, len = b - a;
        if (s.horiz) add(mid, s.fixed, len, t, h, mat);
        else add(s.fixed, mid, t, len, h, mat);
      }
    }
    add(cx, cz, w + t + 0.2, d + t + 0.2, 0.4, 'metal', h, 'roof');
  }

  // central warehouse + interior pillars/cover
  building(0, 0, 20, 14, 5, { n: [[0, 4]], s: [[5, 4]], w: [[0, 4]], e: [[1, 4]] }, 0.6, 'concrete');
  for (const [x, z] of [[-5, -3], [5, -3], [-5, 3], [5, 3]]) add(x, z, 0.8, 0.8, 5, 'concrete', 0, 'pillar');
  add(-2, -3, 2.4, 1.2, 1.2, 'crate');
  add(2, 3, 2.4, 1.2, 1.2, 'crate');
  add(0, 0, 1.4, 1.4, 1.5, 'crate');

  // two side buildings (point-symmetric)
  building(-29, -9, 12, 8, 4, { s: [[0, 3]], e: [[-0.5, 3]] });
  building(29, 9, 12, 8, 4, { n: [[0, 3]], w: [[0.5, 3]] });

  // cover for one half, mirrored through the centre for fairness
  const half = [
    [-14, -20, 2.4, 1.2, 1.2, 'crate'],
    [-6, -26, 1.6, 1.6, 1.6, 'crate'],
    [8, -16, 3.0, 1.2, 1.0, 'crate'],
    [18, -24, 2.0, 2.0, 2.0, 'crate'],
    [-22, -30, 3.0, 1.5, 1.2, 'crate'],
    [0, -14, 1.2, 4.0, 1.0, 'concrete'],
    [-12, -12, 1.5, 1.5, 1.5, 'crate'],
    [14, -10, 2.0, 2.0, 1.2, 'crate'],
    [26, -30, 1.4, 1.4, 1.4, 'crate'],
    [-34, -24, 2.0, 2.0, 1.6, 'crate'],
    [35, -18, 4.0, 1.2, 1.0, 'concrete'],
    [-18, -6, 1.2, 3.0, 1.1, 'concrete'],
    [-9, -35, 6.0, 1.0, 1.0, 'concrete'],
    [9, -35, 6.0, 1.0, 1.0, 'concrete'],
    [20, -3, 4.2, 1.9, 1.5, 'metal'],        // parked vehicle
  ];
  for (const [x, z, sx, sz, h, mat] of half) {
    add(x, z, sx, sz, h, mat);
    add(-x, -z, sx, sz, h, mat);
  }

  // ---- spawns (BLUE south, RED north). yaw 0 = facing -z (north) ----
  const spawns = { 0: [], 1: [] };
  for (const x of [-12, -6, 0, 6, 12]) {
    spawns[0].push({ x, z: 40, yaw: 0 });
    spawns[1].push({ x: -x, z: -40, yaw: Math.PI });
  }
  for (const x of [-9, 9]) {
    spawns[0].push({ x, z: 37.5, yaw: 0 });
    spawns[1].push({ x: -x, z: -37.5, yaw: Math.PI });
  }

  // ---- roam waypoints for bots ----
  const waypoints = [
    [0, 0], [0, 10], [0, -10], [-20, 0], [20, 0], [-28, -1], [28, 1], [-30, -20], [30, 20],
    [-15, -25], [15, 25], [-15, 25], [15, -25], [0, 25], [0, -25], [-30, 25], [30, -25],
    [-6, 0], [6, 0], [-8, -16], [8, 16], [-38, 0], [38, 0], [-22, -9], [22, 9],
  ].map(([x, z]) => ({ x, z }));

  // ---- interior lights ----
  const lights = [
    { x: -5, y: 4, z: 0, color: 0xffd6a0, intensity: 28, dist: 16 },
    { x: 5, y: 4, z: 0, color: 0xffd6a0, intensity: 28, dist: 16 },
    { x: -29, y: 3, z: -9, color: 0xffe0b0, intensity: 16, dist: 12 },
    { x: 29, y: 3, z: 9, color: 0xffe0b0, intensity: 16, dist: 12 },
  ];

  return { id: 'yard', size: S, boxes, spawns, waypoints, lights };
}
