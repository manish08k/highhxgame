import { HIT } from '../../client/shared/constants.js';
import { rayAABB, raySphere } from '../../client/shared/ray.js';
import { rayWorld } from '../../client/shared/maps.js';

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
      const n = k < 0.5 ? a : b;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, c: n.c, yw: n.yw };
    }
  }
  return h[0];
}

// Nearest hit for one player: { t, head } or null. Stand/crouch use a box + head sphere,
// prone uses a chain of spheres lying along the facing direction.
function hitPlayer(o, d, pos) {
  const c = pos.c ?? pos.stance ?? 0;
  if (c === 2) {
    const yw = pos.yw ?? pos.yaw ?? 0;
    const fx = -Math.sin(yw), fz = -Math.cos(yw);
    const y = pos.y + HIT.proneY;
    let bt = Infinity;
    for (const [dist, r] of HIT.proneBody) {
      bt = Math.min(bt, raySphere(o[0], o[1], o[2], d[0], d[1], d[2], pos.x + fx * dist, y, pos.z + fz * dist, r));
    }
    const [hd, hr] = HIT.proneHead;
    const ht = raySphere(o[0], o[1], o[2], d[0], d[1], d[2], pos.x + fx * hd, y, pos.z + fz * hd, hr);
    if (ht < Infinity && ht <= bt + 0.25) return { t: ht, head: true };
    return bt < Infinity ? { t: bt, head: false } : null;
  }
  const crouch = c === 1;
  const bt = rayAABB(o[0], o[1], o[2], d[0], d[1], d[2], {
    minX: pos.x - HIT.bodyHalf, maxX: pos.x + HIT.bodyHalf,
    minY: pos.y, maxY: pos.y + (crouch ? HIT.crouchBodyHeight : HIT.bodyHeight),
    minZ: pos.z - HIT.bodyHalf, maxZ: pos.z + HIT.bodyHalf,
  });
  const ht = raySphere(o[0], o[1], o[2], d[0], d[1], d[2], pos.x, pos.y + (crouch ? HIT.crouchHeadY : HIT.headY), pos.z, HIT.headR);
  if (ht < Infinity && ht <= bt + 0.25) return { t: ht, head: true };
  return bt < Infinity ? { t: bt, head: false } : null;
}

// Returns { t, player, head } - nearest hit along the ray (walls block players).
export function hitscan(o, d, shooter, players, time, range, map) {
  const best = { t: rayWorld(map, o[0], o[1], o[2], d[0], d[1], d[2], range), player: null, head: false };
  for (const p of players.values()) {
    if (p === shooter || !p.alive || p.away || p.state.plane || p.state.drop) continue;
    if (shooter.team >= 0 && p.team === shooter.team) continue; // no friendly fire: bullets pass through teammates
    const h = hitPlayer(o, d, positionAt(p, time));
    if (h && h.t < best.t) { best.t = h.t; best.player = p; best.head = h.head; }
  }
  return best;
}
