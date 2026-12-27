import { spawnYaw, hasLineOfSight, groundAt } from '../../client/shared/maps.js';

// Picks a spawn far from living enemies, out of their line of sight and not recently used
// (anti spawn-camping). Spawn protection is applied by the room.
export class SpawnManager {
  constructor() { this.lastUsed = new Map(); }
  pick(players, self, now, map) {
    const used = this.lastUsed.get(map.id) || map.spawns.map(() => 0);
    this.lastUsed.set(map.id, used);
    const enemies = [];
    for (const p of players.values()) if (p !== self && p.alive && (self.team < 0 || p.team !== self.team)) enemies.push(p);
    let best = -Infinity;
    let bi = 0;
    map.spawns.forEach(([x, z], i) => {
      let minD = map.big ? 500 : 60;
      let los = 0;
      for (const e of enemies) {
        const d = Math.hypot(e.state.x - x, e.state.z - z);
        if (d < minD) minD = d;
        if (d < 50 && hasLineOfSight(map, x, groundAt(map,x,z), z, e.state.x, e.state.y, e.state.z)) los++;
      }
      const recent = now - used[i] < 5000 ? 20 : 0;
      const score = (enemies.length ? minD : 30) - los * 30 - recent + Math.random() * 8;
      if (score > best) { best = score; bi = i; }
    });
    used[bi] = now;
    const [x, z] = map.spawns[bi];
    return { x, y: Math.max(0,groundAt(map,x,z)), z, yaw: spawnYaw(x, z) };
  }
}
