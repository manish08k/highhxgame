import { SPAWNS, spawnYaw, hasLineOfSight } from '../../client/shared/map.js';

// Picks a spawn far from living enemies, out of their line of sight and not recently used
// (anti spawn-camping). Spawn protection is applied by the room.
export class SpawnManager {
  constructor() {
    this.lastUsed = SPAWNS.map(() => 0);
  }
  pick(players, self, now) {
    const enemies = [];
    for (const p of players.values()) if (p !== self && p.alive && (self.team < 0 || p.team !== self.team)) enemies.push(p);
    let best = -Infinity;
    let bi = 0;
    SPAWNS.forEach(([x, z], i) => {
      let minD = 60;
      let los = 0;
      for (const e of enemies) {
        const d = Math.hypot(e.state.x - x, e.state.z - z);
        if (d < minD) minD = d;
        if (d < 50 && hasLineOfSight(x, 0, z, e.state.x, e.state.y, e.state.z)) los++;
      }
      const recent = now - this.lastUsed[i] < 5000 ? 20 : 0;
      const score = (enemies.length ? minD : 30) - los * 30 - recent + Math.random() * 8;
      if (score > best) { best = score; bi = i; }
    });
    this.lastUsed[bi] = now;
    const [x, z] = SPAWNS[bi];
    return { x, y: 0, z, yaw: spawnYaw(x, z) };
  }
}
