// ---------------------------------------------------------------
// nav.js  -  2D grid pathfinding (A*) used by the bots
// ---------------------------------------------------------------
import { MinHeap, clamp } from './utils.js';

const DIRS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414],
];

export class NavGrid {
  constructor(boxes, size, cell = 1, inflate = 0.45) {
    this.size = size;
    this.cell = cell;
    this.half = size / 2;
    this.n = Math.ceil(size / cell);
    this.blocked = new Uint8Array(this.n * this.n);

    for (const b of boxes) {
      if (b.maxY <= 0.05 || b.minY >= 1.6) continue; // roofs etc. don't block walking
      const i0 = Math.max(0, Math.floor((b.minX - inflate + this.half) / cell));
      const i1 = Math.min(this.n - 1, Math.floor((b.maxX + inflate + this.half - 1e-6) / cell));
      const j0 = Math.max(0, Math.floor((b.minZ - inflate + this.half) / cell));
      const j1 = Math.min(this.n - 1, Math.floor((b.maxZ + inflate + this.half - 1e-6) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.blocked[j * this.n + i] = 1;
    }
  }

  cellOf(x, z) {
    return [
      clamp(Math.floor((x + this.half) / this.cell), 0, this.n - 1),
      clamp(Math.floor((z + this.half) / this.cell), 0, this.n - 1),
    ];
  }
  center(i, j) {
    return { x: (i + 0.5) * this.cell - this.half, z: (j + 0.5) * this.cell - this.half };
  }
  isBlockedCell(i, j) {
    return i < 0 || j < 0 || i >= this.n || j >= this.n || this.blocked[j * this.n + i] === 1;
  }
  isBlocked(x, z) {
    const [i, j] = this.cellOf(x, z);
    return this.isBlockedCell(i, j);
  }

  nearestFree(i, j, maxR = 8) {
    if (!this.isBlockedCell(i, j)) return [i, j];
    for (let r = 1; r <= maxR; r++) {
      for (let dj = -r; dj <= r; dj++) {
        for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
          if (!this.isBlockedCell(i + di, j + dj)) return [i + di, j + dj];
        }
      }
    }
    return null;
  }

  randomPoint() {
    for (let k = 0; k < 200; k++) {
      const i = Math.floor(Math.random() * this.n);
      const j = Math.floor(Math.random() * this.n);
      if (!this.isBlockedCell(i, j)) return this.center(i, j);
    }
    return { x: 0, z: 0 };
  }

  // sampled walkability test between two world points
  lineClear(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.ceil(d / (this.cell * 0.4)));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      if (this.isBlocked(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false;
    }
    return true;
  }

  // returns an array of {x,z} waypoints (start excluded) or null
  findPath(sx, sz, tx, tz) {
    const n = this.n;
    let [si, sj] = this.cellOf(sx, sz);
    let [gi, gj] = this.cellOf(tx, tz);
    const sf = this.nearestFree(si, sj);
    const gf = this.nearestFree(gi, gj);
    if (!sf || !gf) return null;
    [si, sj] = sf;
    [gi, gj] = gf;

    const start = sj * n + si;
    const goal = gj * n + gi;
    if (start === goal) return [{ x: tx, z: tz }];

    const g = new Float32Array(n * n).fill(Infinity);
    const came = new Int32Array(n * n).fill(-1);
    const closed = new Uint8Array(n * n);
    const heur = (i, j) => {
      const dx = Math.abs(i - gi), dz = Math.abs(j - gj);
      return dx + dz + (1.414 - 2) * Math.min(dx, dz);
    };

    const heap = new MinHeap();
    g[start] = 0;
    heap.push(start, heur(si, sj));
    let iter = 0;
    while (heap.size && iter++ < 9000) {
      const cur = heap.pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === goal) break;
      const ci = cur % n, cj = (cur / n) | 0;
      for (const [di, dj, c] of DIRS) {
        const ni = ci + di, nj = cj + dj;
        if (this.isBlockedCell(ni, nj)) continue;
        if (di && dj && (this.isBlockedCell(ci + di, cj) || this.isBlockedCell(ci, cj + dj))) continue;
        const nid = nj * n + ni;
        if (closed[nid]) continue;
        const ng = g[cur] + c;
        if (ng < g[nid]) {
          g[nid] = ng;
          came[nid] = cur;
          heap.push(nid, ng + heur(ni, nj));
        }
      }
    }
    if (came[goal] === -1) return null;

    const cells = [];
    for (let c = goal; c !== -1; c = came[c]) cells.push(c);
    cells.reverse();
    const pts = cells.map((c) => this.center(c % n, (c / n) | 0));

    // string-pulling: skip waypoints we can see straight past
    const out = [];
    let anchor = { x: sx, z: sz };
    let i = 1;
    while (i < pts.length) {
      let far = i;
      for (let k = pts.length - 1; k > i; k--) {
        if (this.lineClear(anchor.x, anchor.z, pts[k].x, pts[k].z)) { far = k; break; }
      }
      out.push(pts[far]);
      anchor = pts[far];
      i = far + 1;
    }
    if (!out.length) out.push(pts[pts.length - 1]);
    if (!this.isBlocked(tx, tz)) out[out.length - 1] = { x: tx, z: tz };
    return out;
  }
}
