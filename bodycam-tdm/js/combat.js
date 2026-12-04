// ---------------------------------------------------------------
// combat.js  -  hitscan, line-of-sight, damage. Pure logic: effects and
// audio are called through ctx and are optional (null in tests).
// ---------------------------------------------------------------
import { rayBox, raySphere, lerp } from './utils.js';

// Is the straight line o -> t free of world geometry?
export function losClear(boxes, o, t) {
  let dx = t.x - o.x, dy = t.y - o.y, dz = t.z - o.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-4) return true;
  dx /= dist; dy /= dist; dz /= dist;
  const lim = dist - 0.15;
  for (let i = 0; i < boxes.length; i++) {
    if (rayBox(o.x, o.y, o.z, dx, dy, dz, boxes[i], lim) < lim) return false;
  }
  return true;
}

function boxNormal(b, x, y, z) {
  const c = [
    [Math.abs(x - b.minX), -1, 0, 0], [Math.abs(x - b.maxX), 1, 0, 0],
    [Math.abs(y - b.minY), 0, -1, 0], [Math.abs(y - b.maxY), 0, 1, 0],
    [Math.abs(z - b.minZ), 0, 0, -1], [Math.abs(z - b.maxZ), 0, 0, 1],
  ];
  let m = c[0];
  for (const e of c) if (e[0] < m[0]) m = e;
  return { x: m[1], y: m[2], z: m[3] };
}

// Returns { type: 'none'|'world'|'ground'|'actor', dist, x,y,z, normal?, actor?, head? }
export function hitscan(ctx, shooter, ox, oy, oz, dx, dy, dz, maxRange) {
  let best = { type: 'none', dist: maxRange };
  const boxes = ctx.world.boxes;

  for (let i = 0; i < boxes.length; i++) {
    const t = rayBox(ox, oy, oz, dx, dy, dz, boxes[i], best.dist);
    if (t < best.dist) best = { type: 'world', dist: t, box: boxes[i] };
  }
  if (dy < -1e-6) {
    const tg = -oy / dy;
    if (tg > 0 && tg < best.dist) best = { type: 'ground', dist: tg };
  }
  for (const a of ctx.actors) {
    if (a === shooter || !a.alive || a.team === shooter.team) continue;
    const h = a.height, px = a.pos.x, py = a.pos.y, pz = a.pos.z;
    const th = raySphere(ox, oy, oz, dx, dy, dz, px, py + h - 0.13, pz, 0.17, best.dist);
    if (th < best.dist) { best = { type: 'actor', dist: th, actor: a, head: true }; continue; }
    const body = { minX: px - 0.28, maxX: px + 0.28, minY: py, maxY: py + h - 0.26, minZ: pz - 0.28, maxZ: pz + 0.28 };
    const tb = rayBox(ox, oy, oz, dx, dy, dz, body, best.dist);
    if (tb < best.dist) best = { type: 'actor', dist: tb, actor: a, head: false };
  }

  best.x = ox + dx * best.dist;
  best.y = oy + dy * best.dist;
  best.z = oz + dz * best.dist;
  if (best.type === 'world') best.normal = boxNormal(best.box, best.x, best.y, best.z);
  if (best.type === 'ground') best.normal = { x: 0, y: 1, z: 0 };
  return best;
}

// random direction inside a cone of half-angle `spread` around dir
export function spreadDir(d, spread) {
  if (spread <= 0) return { x: d.x, y: d.y, z: d.z };
  let rx = d.z, ry = 0, rz = -d.x; // right = dir x up
  let rl = Math.hypot(rx, rz);
  if (rl < 1e-4) { rx = 1; rz = 0; rl = 1; }
  rx /= rl; rz /= rl;
  const ux = ry * d.z - rz * d.y, uy = rz * d.x - rx * d.z, uz = rx * d.y - ry * d.x;
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * spread;
  const ca = Math.cos(a) * r, sa = Math.sin(a) * r;
  const x = d.x + rx * ca + ux * sa, y = d.y + ry * ca + uy * sa, z = d.z + rz * ca + uz * sa;
  const l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
}

// Fire one trigger pull. origin = eye, dir = unit aim vector, muzzle = where the
// tracer starts. Handles damage, effects and sound for any shooter.
export function fire(ctx, shooter, origin, dir, wcfg, spread, muzzle) {
  const pellets = wcfg.pellets || 1;
  const mz = muzzle || origin;

  ctx.audio?.shot(wcfg.sound, mz.x, mz.y, mz.z, !!shooter.isPlayer, !!wcfg.suppressed);
  ctx.effects?.shotFX(mz, dir, !!shooter.isPlayer, !!wcfg.suppressed);
  shooter.lastShotTime = ctx.time;
  // a suppressed weapon doesn't give its position away to bots listening for gunfire
  shooter.lastShotPos = wcfg.suppressed ? null : { x: shooter.pos.x, z: shooter.pos.z };

  // the player's bullets punch through thin cover (walls, crates, barriers) and lose damage doing so
  const canPen = !!shooter.isPlayer && pellets === 1 && !wcfg.melee;
  const penMax = Math.min(1.2, 0.35 + (wcfg.damage || 20) / 60);

  for (let p = 0; p < pellets; p++) {
    const d = spreadDir(dir, spread);
    let ox = origin.x, oy = origin.y, oz = origin.z, travelled = 0, mult = 1, passes = 0, from = mz;
    for (;;) {
      const hit = hitscan(ctx, shooter, ox, oy, oz, d.x, d.y, d.z, wcfg.range - travelled);
      const total = travelled + hit.dist;

      // bullet streak toward the impact point
      if (ctx.effects && hit.dist > 2) ctx.effects.tracer(from, { x: hit.x, y: hit.y, z: hit.z });

      // supersonic crack/whiz when someone else's bullet passes close to the player (first segment only)
      const pl = ctx.player;
      if (passes === 0 && pl && pl.alive && shooter !== pl && ctx.audio) {
        const ex = pl.pos.x - origin.x, ey = pl.pos.y + pl.height - 0.1 - origin.y, ez = pl.pos.z - origin.z;
        const t = ex * d.x + ey * d.y + ez * d.z;
        if (t > 0 && t < hit.dist) {
          const px = ex - d.x * t, py = ey - d.y * t, pz = ez - d.z * t;
          const d2 = px * px + py * py + pz * pz;
          if (d2 < 2.4 * 2.4) {
            ctx.audio.whiz();
            if (hit.actor !== pl) pl.onSuppress?.(Math.sqrt(d2), t);   // near misses rattle you
          }
        }
      }

      if (hit.type === 'world' || hit.type === 'ground') {
        ctx.effects?.impact(hit, hit.normal, hit.type === 'world' && hit.box.mat === 'metal' ? 'metal' : 'concrete');
        ctx.audio?.impact(hit.x, hit.y, hit.z, 'hard');
        if (canPen && hit.type === 'world' && passes < 2) {
          const exitT = boxExit(hit.box, ox, oy, oz, d.x, d.y, d.z);
          const thick = exitT - hit.dist;
          if (thick > 0 && thick <= penMax && total + thick < wcfg.range) {
            passes++; mult *= 0.55;
            ox = ox + d.x * (exitT + 0.03); oy = oy + d.y * (exitT + 0.03); oz = oz + d.z * (exitT + 0.03);
            from = { x: ox, y: oy, z: oz };
            travelled = total + thick + 0.03;
            ctx.effects?.impact({ x: ox, y: oy, z: oz }, { x: -hit.normal.x, y: -hit.normal.y, z: -hit.normal.z }, 'concrete');   // splinters out the far side
            continue;
          }
        }
      } else if (hit.type === 'actor') {
        const falloff = total <= wcfg.falloffStart
          ? 1
          : lerp(1, wcfg.falloffMin, Math.min(1, (total - wcfg.falloffStart) / (wcfg.range - wcfg.falloffStart)));
        const dmg = wcfg.damage * (hit.head ? wcfg.headMult : 1) * falloff * mult;
        ctx.effects?.blood(hit, d);
        ctx.audio?.impact(hit.x, hit.y, hit.z, 'flesh');
        ctx.match.damage(hit.actor, dmg, shooter, hit.head, wcfg.name);
      }
      break;
    }
  }
}

// distance along the ray (from its origin) at which it leaves box b
function boxExit(b, ox, oy, oz, dx, dy, dz) {
  let t = Infinity;
  const ax = (o, dd, mn, mx) => {
    if (dd > 1e-9) t = Math.min(t, (mx - o) / dd);
    else if (dd < -1e-9) t = Math.min(t, (mn - o) / dd);
  };
  ax(ox, dx, b.minX, b.maxX); ax(oy, dy, b.minY, b.maxY); ax(oz, dz, b.minZ, b.maxZ);
  return t;
}
