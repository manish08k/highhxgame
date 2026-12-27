import { rayAABB } from './ray.js';
import { ISLAND_HALF, buildIsland } from './island.js';

// All maps are made of axis-aligned boxes so ONE data set drives rendering (client), movement
// collision (client + server) and bullet blocking (server). Each room owns a map instance.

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

const DIMS = { couch: [2.2, 0.95, 0.9], table: [1.1, 0.7, 0.6], shelf: [2.0, 0.45, 2.0], barrel: [0.8, 0.8, 1.0], sandbag: [3.0, 0.8, 0.9], car: [4.4, 1.9, 1.5], lamp: [0.3, 0.3, 4.5] };

function makeKit(map) {
  const mk = (cx, cz, w, d, h, y = 0, type = 'wall') => {
    map.colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minY: y, maxY: y + h, minZ: cz - d / 2, maxZ: cz + d / 2, type });
  };
  // Hollow building with doorways (side: n|s|e|w, pos = offset from side centre) and a roof.
  function building(cx, cz, w, d, h, doors, t = 0.5) {
    const along = (fixed, axis, c, len, side) => {
      const gaps = doors.filter((dr) => dr.side === side).map((dr) => [c + dr.pos - dr.width / 2, c + dr.pos + dr.width / 2]);
      for (const [a, b] of split(c - len / 2 - t / 2, c + len / 2 + t / 2, gaps)) {
        if (axis === 'x') mk((a + b) / 2, fixed, b - a, t, h); else mk(fixed, (a + b) / 2, t, b - a, h);
      }
      for (const g of gaps) {
        if (axis === 'x') mk((g[0] + g[1]) / 2, fixed, g[1] - g[0], t, h - 2.6, 2.6); else mk(fixed, (g[0] + g[1]) / 2, t, g[1] - g[0], h - 2.6, 2.6);
      }
    };
    along(cz - d / 2, 'x', cx, w, 'n');
    along(cz + d / 2, 'x', cx, w, 's');
    along(cx - w / 2, 'z', cz, d, 'w');
    along(cx + w / 2, 'z', cz, d, 'e');
    mk(cx, cz, w + t, d + t, 0.4, h, 'roof');
  }
  function prop(type, x, z, rot = 0, color = 0) {
    let [w, d, h] = DIMS[type];
    if (Math.abs(rot) % 180 === 90) [w, d] = [d, w];
    mk(x, z, w, d, h, 0, 'prop');
    map.props.push({ type, x, z, rot, color });
  }
  const boundary = () => {
    const H = map.half;
    mk(0, -H - 0.5, 2 * H + 3, 1, 8, 0, 'boundary');
    mk(0, H + 0.5, 2 * H + 3, 1, 8, 0, 'boundary');
    mk(-H - 0.5, 0, 1, 2 * H + 3, 8, 0, 'boundary');
    mk(H + 0.5, 0, 1, 2 * H + 3, 8, 0, 'boundary');
  };
  return { mk, building, prop, boundary };
}

function createMap(id, name, half, fn) {
  const map = { id, name, half, colliders: [], props: [], spawns: [], packs: [] };
  fn(makeKit(map), map);
  return map;
}

// ------------------------------------------------------------------ YARD
const yard = createMap('yard', 'The Yard', 40, ({ mk, building, prop, boundary }, map) => {
  boundary();
  building(-20, -18, 14, 10, 3.6, [{ side: 'n', pos: -3, width: 3 }, { side: 's', pos: 3, width: 3 }, { side: 'e', pos: 0, width: 3 }]);
  building(20, 18, 12, 12, 3.6, [{ side: 'w', pos: 0, width: 3 }, { side: 'n', pos: 2, width: 3 }, { side: 's', pos: -2, width: 3 }]);
  building(22, -22, 8, 8, 3.6, [{ side: 's', pos: 0, width: 3 }, { side: 'w', pos: 0, width: 3 }]);
  building(-24, 22, 8, 8, 3.6, [{ side: 'e', pos: 0, width: 3 }, { side: 'n', pos: 0, width: 3 }]);
  mk(6, -31, 7, 2.5, 2.6, 0, 'container'); mk(-8, -34, 2.5, 7, 2.6, 0, 'container');
  mk(10, 31, 7, 2.5, 2.6, 0, 'container'); mk(-12, 33, 2.5, 7, 2.6, 0, 'container');
  mk(33, 0, 2.5, 8, 2.6, 0, 'container'); mk(-33, 2, 2.5, 8, 2.6, 0, 'container');
  mk(0, 0, 5, 5, 1, 0, 'crate'); mk(0, 0, 2.5, 2.5, 1, 1, 'crate');
  mk(-9, 0, 1, 6, 1.4, 0, 'wall'); mk(9, 0, 1, 6, 1.4, 0, 'wall'); mk(0, -10, 6, 1, 1.4, 0, 'wall'); mk(0, 10, 6, 1, 1.4, 0, 'wall');
  mk(14, -8, 1.4, 1.4, 4.5, 0, 'pillar'); mk(-14, 8, 1.4, 1.4, 4.5, 0, 'pillar');
  mk(-10, -24, 1.4, 1.4, 4.5, 0, 'pillar'); mk(10, 24, 1.4, 1.4, 4.5, 0, 'pillar');
  [[-6, -14, 1.6, 1], [8, -16, 1.4, 1], [-4, 14, 1.6, 1], [7, 12, 1.4, 1], [-30, -6, 1.6, 1], [30, 8, 1.6, 1],
   [28, -8, 1.4, 1], [-28, 10, 1.4, 1], [16, -3, 1.2, 1], [-16, 3, 1.2, 1], [3, -22, 1.6, 1], [-2, 24, 1.6, 1],
   [36, -30, 2, 1], [-36, 30, 2, 1], [-36, -30, 2, 1], [36, 30, 2, 1]].forEach(([x, z, s, h]) => mk(x, z, s, s, h, 0, 'crate'));
  mk(-34, -18, 3, 3, 1, 0, 'crate'); mk(-37, -18, 3, 3, 2, 0, 'crate'); mk(34, 22, 3, 3, 1, 0, 'crate'); mk(37, 22, 3, 3, 2, 0, 'crate');
  prop('couch', -25.3, -18, 90); prop('table', -22.3, -18); prop('shelf', -16, -22.45);
  prop('couch', 24.85, 19, 270); prop('table', 22.3, 19); prop('shelf', 15.3, 22.7);
  prop('couch', 25.1, -22.5, 270); prop('barrel', 19.2, -24.8); prop('barrel', 20.1, -24.9);
  prop('couch', -27.2, 23.5, 90); prop('table', -23.5, 24.6);
  prop('barrel', 12, -12); prop('barrel', 12.9, -11.5); prop('barrel', 11.4, -11.1);
  prop('sandbag', -18, 8); prop('sandbag', 30, -14, 90); prop('sandbag', 4, 17); prop('sandbag', -5, -27);
  prop('car', 14, -27, 0, 0); prop('car', -26, 31, 90, 1);
  [[16, 28], [-16, -30], [-16, 28], [16, -30], [30, 28], [-30, -28]].forEach(([x, z]) => prop('lamp', x, z));
  map.spawns = [[-36, -36], [0, -37], [36, -36], [37, 0], [36, 36], [0, 37], [-36, 36], [-37, 0], [-12, -6], [12, 6], [-10, 16], [10, -18]];
  map.packs = [[0, -20], [0, 20], [28, 0], [-28, -12], [-20, -20.5], [17, 15]];
});

// ------------------------------------------------------------------ WAREHOUSE
const warehouse = createMap('warehouse', 'Warehouse 7', 40, ({ mk, building, prop, boundary }, map) => {
  boundary();
  // big hall with 6 doors and shelving rows
  building(0, 0, 40, 24, 5.4, [
    { side: 'n', pos: -10, width: 4 }, { side: 'n', pos: 10, width: 4 },
    { side: 's', pos: -10, width: 4 }, { side: 's', pos: 10, width: 4 },
    { side: 'w', pos: 0, width: 4 }, { side: 'e', pos: 0, width: 4 },
  ]);
  for (const z of [-6, 6]) for (const x of [-17, -14.6, -6.5, -4.1, 4.1, 6.5, 14.6, 17]) prop('shelf', x, z);
  mk(0, 0, 3, 3, 1, 0, 'crate'); mk(0, 0, 1.6, 1.6, 1, 1, 'crate');       // centre pallet tower
  mk(-15.6, 0, 2, 2, 1, 0, 'crate'); mk(-18.2, 0, 3, 4, 2, 0, 'crate');    // stairs to the west platform
  mk(12, 9.5, 1.6, 1.6, 1, 0, 'crate'); mk(-11, -9.5, 1.6, 1.6, 1, 0, 'crate'); mk(12, -2.5, 1.2, 1.2, 1, 0, 'crate');
  // yard around the hall
  [[-14, -30], [14, -30], [-14, 30], [14, 30]].forEach(([x, z]) => mk(x, z, 7, 2.5, 2.6, 0, 'container'));
  [[30, -14], [30, 14], [-30, -14], [-30, 14]].forEach(([x, z]) => mk(x, z, 2.5, 7, 2.6, 0, 'container'));
  [[-26, -6, 1.6], [26, 6, 1.6], [-8, -18, 1.4], [8, 18, 1.4], [34, -30, 2], [-34, 30, 2], [34, 30, 2], [-34, -30, 2]].forEach(([x, z, s]) => mk(x, z, s, s, 1, 0, 'crate'));
  mk(-20, -27, 1.4, 1.4, 4.5, 0, 'pillar'); mk(20, 27, 1.4, 1.4, 4.5, 0, 'pillar');
  prop('car', -6, -20, 0, 1); prop('car', 8, 20, 0, 0);
  prop('barrel', 22, -18); prop('barrel', 22.9, -17.5); prop('barrel', -22, 18);
  prop('sandbag', -24, 14); prop('sandbag', 25, 6, 90); prop('sandbag', 0, -28); prop('sandbag', 0, 28);
  [[-26, -26], [26, -26], [-26, 26], [26, 26], [0, -18], [0, 18]].forEach(([x, z]) => prop('lamp', x, z));
  map.spawns = [[-36, -36], [0, -36], [36, -36], [36, 0], [36, 36], [0, 36], [-36, 36], [-36, 0], [-24, -22], [24, -22], [-24, 22], [24, 22]];
  map.packs = [[0, -9.5], [0, 9.5], [-17, 9], [0, -24], [0, 24], [30, 0], [-30, 0]];
});

const island = buildIsland({ id: 'island', name: 'Operation Island', half: ISLAND_HALF, colliders: [], props: [], spawns: [], packs: [] });
const CELL=32;
function indexMap(map) {
  map.grid=new Map();
  for(const b of map.colliders) for(let x=Math.floor(b.minX/CELL);x<=Math.floor(b.maxX/CELL);x++) for(let z=Math.floor(b.minZ/CELL);z<=Math.floor(b.maxZ/CELL);z++) {
    const k=x+':'+z;if(!map.grid.has(k))map.grid.set(k,[]);map.grid.get(k).push(b);
  }
}
indexMap(island);
export const groundAt=(map,x,z)=>map.heightAt?map.heightAt(x,z):0;
export function nearbyBoxes(map,x,z,r=1) {
  if(!map.grid)return map.colliders;
  const active=b=>!b.breakId||!map.broken?.has(b.breakId);
  const minX=Math.floor((x-r)/CELL),maxX=Math.floor((x+r)/CELL),minZ=Math.floor((z-r)/CELL),maxZ=Math.floor((z+r)/CELL);
  if(minX===maxX&&minZ===maxZ)return (map.grid.get(minX+':'+minZ)||[]).filter(active);
  const out=new Set();for(let i=minX;i<=maxX;i++)for(let j=minZ;j<=maxZ;j++)for(const b of map.grid.get(i+':'+j)||[])if(active(b))out.add(b);return out;
}
function rayBoxes(map,x,z,dx,dz,t) {
  if(!map.grid)return map.colliders;
  const out=new Set();const steps=Math.max(1,Math.ceil(t*Math.hypot(dx,dz)/16));
  for(let i=0;i<=steps;i++)for(const b of nearbyBoxes(map,x+dx*t*i/steps,z+dz*t*i/steps,12))out.add(b);
  return out;
}
export const STD_MAP_IDS = ['yard', 'warehouse'];
export const MAPS = { yard, warehouse, island };
export const MAP_IDS = Object.keys(MAPS);
export const DEFAULT_MAP = yard;
export const getMap = (id) => MAPS[id] || DEFAULT_MAP;
export const matchMap=map=>map.big?{...map,broken:new Set()}:map;
export const spawnYaw = (x, z) => Math.atan2(x, z); // face the arena centre

// Nearest world hit (boxes + floor) along a ray, capped at maxT.
export function rayWorld(map, ox, oy, oz, dx, dy, dz, maxT) {
  let best = maxT;
  for (const b of rayBoxes(map, ox, oz, dx, dz, maxT)) {
    const t = rayAABB(ox, oy, oz, dx, dy, dz, b);
    if (t < best) best = t;
  }
  if (map.heightAt) {
    const sample=t=>oy+dy*t-groundAt(map,ox+dx*t,oz+dz*t);
    const dt=2; let last=0;
    if(sample(0)<-0.01)return 0;
    for(let t=Math.min(dt,best);t<=best;t=Math.min(t+dt,best)) {
      if(sample(t)<=0){let lo=last,hi=t;for(let j=0;j<10;j++){const m=(lo+hi)/2;if(sample(m)>0)lo=m;else hi=m;}return hi;}
      if(t===best)break;last=t;
    }
  } else if (dy < 0) {
    const t = -oy / dy;
    if (t >= 0 && t < best) best = t;
  }
  return best;
}

export function hasLineOfSight(map, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay - 0.4, dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return true;
  return rayWorld(map, ax, ay + 1.5, az, dx / len, dy / len, dz / len, len) >= len - 1e-3;
}
