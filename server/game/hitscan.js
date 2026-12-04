import { HIT } from '../../client/shared/constants.js';
import { rayAABB, raySphere } from '../../client/shared/ray.js';
import { rayWorld } from '../../client/shared/map.js';

// Position of a player at server time t (lag compensation), interpolated from history.
export function positionAt(player, t) {
  const h = player.history;
  if (!h.length) return player.state;
  if (t >= h[h.length - 1].t) return h[h.length - 1];
  if (t <= h[0].t) return h[0];
  for (let i = h.length - 1; i > 0; i--) {
    if (h[i - 1].t <= t) {
      const a = h[i - 1];
      const b = h[i];
      const k = (t - a.t) / Math.max(1, b.t - a.t);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, c: k < 0.5 ? a.c : b.c };
    }
  }
  return h[0];
}

// Returns { t, player, head } - nearest hit along the ray (walls block players).
export function hitscan(o, d, shooter, players, time, range) {
  const best = { t: rayWorld(o[0], o[1], o[2], d[0], d[1], d[2], range), player: null, head: false };
  for (const p of players.values()) {
    if (p === shooter || !p.alive || p.away) continue;
    if (shooter.team >= 0 && p.team === shooter.team) continue; // no friendly fire: bullets pass through teammates
    const pos = positionAt(p, time);
    const cr = !!(pos.c || pos.crouch);
    const bt = rayAABB(o[0], o[1], o[2], d[0], d[1], d[2], {
      minX: pos.x - HIT.bodyHalf, maxX: pos.x + HIT.bodyHalf,
      minY: pos.y, maxY: pos.y + (cr ? HIT.crouchBodyHeight : HIT.bodyHeight),
      minZ: pos.z - HIT.bodyHalf, maxZ: pos.z + HIT.bodyHalf,
    });
    const ht = raySphere(o[0], o[1], o[2], d[0], d[1], d[2], pos.x, pos.y + (cr ? HIT.crouchHeadY : HIT.headY), pos.z, HIT.headR);
    if (ht < Infinity && ht <= bt + 0.25) {
      if (ht < best.t) { best.t = ht; best.player = p; best.head = true; }
    } else if (bt < best.t) {
      best.t = bt; best.player = p; best.head = false;
    }
  }
  return best;
}
