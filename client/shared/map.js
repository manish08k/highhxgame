import { rayAABB } from './ray.js';

// Single battlefield map. Everything is an axis-aligned box so the same data drives
// rendering (client), movement collision (client + server) and bullet blocking (server).
export const ARENA_HALF = 40;
export const COLLIDERS = [];

const mk = (cx, cz, w, d, h, y = 0, type = 'wall') => {
  COLLIDERS.push({
    minX: cx - w / 2, maxX: cx + w / 2,
    minY: y, maxY: y + h,
    minZ: cz - d / 2, maxZ: cz + d / 2,
    type,
  });
};

function split(a, b, gaps) {
  const out = [];
  let cur = a;
  for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (g0 > cur) out.push([cur, g0]);
    cur = Math.max(cur, g1);
  }
  if (cur < b) out.push([cur, b]);
  return out;
}

// Hollow building with doorways (side: n|s|e|w, pos = offset from side centre) and a roof.
function building(cx, cz, w, d, h, doors, t = 0.5) {
  const along = (fixed, axis, c, len, side) => {
    const list = doors.filter((dr) => dr.side === side);
    const gaps = list.map((dr) => [c + dr.pos - dr.width / 2, c + dr.pos + dr.width / 2]);
    for (const [a, b] of split(c - len / 2 - t / 2, c + len / 2 + t / 2, gaps)) {
      if (axis === 'x') mk((a + b) / 2, fixed, b - a, t, h);
      else mk(fixed, (a + b) / 2, t, b - a, h);
    }
    for (const g of gaps) {
      if (axis === 'x') mk((g[0] + g[1]) / 2, fixed, g[1] - g[0], t, h - 2.6, 2.6);
      else mk(fixed, (g[0] + g[1]) / 2, t, g[1] - g[0], h - 2.6, 2.6);
    }
  };
  along(cz - d / 2, 'x', cx, w, 'n');
  along(cz + d / 2, 'x', cx, w, 's');
  along(cx - w / 2, 'z', cz, d, 'w');
  along(cx + w / 2, 'z', cz, d, 'e');
  mk(cx, cz, w + t, d + t, 0.4, h, 'roof');
}

// Boundary
mk(0, -40.5, 83, 1, 8, 0, 'boundary');
mk(0, 40.5, 83, 1, 8, 0, 'boundary');
mk(-40.5, 0, 1, 83, 8, 0, 'boundary');
mk(40.5, 0, 1, 83, 8, 0, 'boundary');

// Buildings
building(-20, -18, 14, 10, 3.6, [{ side: 'n', pos: -3, width: 3 }, { side: 's', pos: 3, width: 3 }, { side: 'e', pos: 0, width: 3 }]);
building(20, 18, 12, 12, 3.6, [{ side: 'w', pos: 0, width: 3 }, { side: 'n', pos: 2, width: 3 }, { side: 's', pos: -2, width: 3 }]);
building(22, -22, 8, 8, 3.6, [{ side: 's', pos: 0, width: 3 }, { side: 'w', pos: 0, width: 3 }]);
building(-24, 22, 8, 8, 3.6, [{ side: 'e', pos: 0, width: 3 }, { side: 'n', pos: 0, width: 3 }]);

// Containers
mk(6, -31, 7, 2.5, 2.6, 0, 'container');
mk(-8, -34, 2.5, 7, 2.6, 0, 'container');
mk(10, 31, 7, 2.5, 2.6, 0, 'container');
mk(-12, 33, 2.5, 7, 2.6, 0, 'container');
mk(33, 0, 2.5, 8, 2.6, 0, 'container');
mk(-33, 2, 2.5, 8, 2.6, 0, 'container');

// Centre tower + low cover walls
mk(0, 0, 5, 5, 1, 0, 'crate');
mk(0, 0, 2.5, 2.5, 1, 1, 'crate');
mk(-9, 0, 1, 6, 1.4, 0, 'wall');
mk(9, 0, 1, 6, 1.4, 0, 'wall');
mk(0, -10, 6, 1, 1.4, 0, 'wall');
mk(0, 10, 6, 1, 1.4, 0, 'wall');

// Pillars
mk(14, -8, 1.4, 1.4, 4.5, 0, 'pillar');
mk(-14, 8, 1.4, 1.4, 4.5, 0, 'pillar');
mk(-10, -24, 1.4, 1.4, 4.5, 0, 'pillar');
mk(10, 24, 1.4, 1.4, 4.5, 0, 'pillar');

// Crates (x, z, size, height)
[[-6, -14, 1.6, 1], [8, -16, 1.4, 1], [-4, 14, 1.6, 1], [7, 12, 1.4, 1], [-30, -6, 1.6, 1], [30, 8, 1.6, 1],
 [28, -8, 1.4, 1], [-28, 10, 1.4, 1], [16, -3, 1.2, 1], [-16, 3, 1.2, 1], [3, -22, 1.6, 1], [-2, 24, 1.6, 1],
 [36, -30, 2, 1], [-36, 30, 2, 1], [-36, -30, 2, 1], [36, 30, 2, 1]].forEach(([x, z, s, h]) => mk(x, z, s, s, h, 0, 'crate'));

// Climbable stairs to sniper platforms (jump height ~1.2m)
mk(-34, -18, 3, 3, 1, 0, 'crate');
mk(-37, -18, 3, 3, 2, 0, 'crate');
mk(34, 22, 3, 3, 1, 0, 'crate');
mk(37, 22, 3, 3, 2, 0, 'crate');

// ---- Props (furniture, vehicles, barrels...). Each gets an invisible AABB collider; visuals live in client/js/world/Props.js
export const PROPS = [];
const DIMS = { couch: [2.2, 0.95, 0.9], table: [1.1, 0.7, 0.6], shelf: [2.0, 0.45, 2.0], barrel: [0.8, 0.8, 1.0], sandbag: [3.0, 0.8, 0.9], car: [4.4, 1.9, 1.5], lamp: [0.3, 0.3, 4.5] };
function prop(type, x, z, rot = 0, color = 0) {
  let [w, d, h] = DIMS[type];
  if (Math.abs(rot) % 180 === 90) [w, d] = [d, w];
  mk(x, z, w, d, h, 0, 'prop');
  PROPS.push({ type, x, z, rot, color });
}
// building A
prop('couch', -25.3, -18, 90); prop('table', -22.3, -18); prop('shelf', -16, -22.45);
// building B
prop('couch', 24.85, 19, 270); prop('table', 22.3, 19); prop('shelf', 15.3, 22.7);
// NE hut
prop('couch', 25.1, -22.5, 270); prop('barrel', 19.2, -24.8); prop('barrel', 20.1, -24.9);
// SW hut
prop('couch', -27.2, 23.5, 90); prop('table', -23.5, 24.6);
// outdoors
prop('barrel', 12, -12); prop('barrel', 12.9, -11.5); prop('barrel', 11.4, -11.1);
prop('sandbag', -18, 8); prop('sandbag', 30, -14, 90); prop('sandbag', 4, 17); prop('sandbag', -5, -27);
prop('car', 14, -27, 0, 0); prop('car', -26, 31, 90, 1);
[[16, 28], [-16, -30], [-16, 28], [16, -30], [30, 28], [-30, -28]].forEach(([x, z]) => prop('lamp', x, z));

// Health packs: heal +50, respawn 25s (server-authoritative)
export const HEALTH_PACKS = [[0, -20], [0, 20], [28, 0], [-28, -12], [-20, -20.5], [17, 15]];

export const SPAWNS = [
  [-36, -36], [0, -37], [36, -36], [37, 0], [36, 36], [0, 37], [-36, 36], [-37, 0],
  [-12, -6], [12, 6], [-10, 16], [10, -18],
];

export function spawnYaw(x, z) {
  return Math.atan2(x, z); // face arena centre
}

// Nearest world hit (boxes + floor) along a ray, capped at maxT.
export function rayWorld(ox, oy, oz, dx, dy, dz, maxT) {
  let best = maxT;
  for (const b of COLLIDERS) {
    const t = rayAABB(ox, oy, oz, dx, dy, dz, b);
    if (t < best) best = t;
  }
  if (dy < 0) {
    const t = -oy / dy;
    if (t >= 0 && t < best) best = t;
  }
  return best;
}

export function hasLineOfSight(ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return true;
  return rayWorld(ax, ay + 1.5, az, dx / len, dy / len, dz / len, len) >= len - 1e-3;
}
