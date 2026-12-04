import { PLAYER, DT } from './constants.js';
import { COLLIDERS, ARENA_HALF } from './map.js';

// Deterministic movement step shared by the client (prediction) and the server (authority).
const R = PLAYER.radius;
const H = PLAYER.height;
const CH = PLAYER.crouchHeight;
const EPS = 1e-4;

export function createState(x = 0, y = 0, z = 0, yaw = 0, pitch = 0) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, onGround: true, crouch: false, yaw, pitch };
}
export const cloneState = (s) => ({ ...s });

function overlaps(s, b, h) {
  return s.x + R > b.minX + EPS && s.x - R < b.maxX - EPS &&
         s.y + h > b.minY + EPS && s.y < b.maxY - EPS &&
         s.z + R > b.minZ + EPS && s.z - R < b.maxZ - EPS;
}
function blocked(s, h) {
  for (const b of COLLIDERS) if (overlaps(s, b, h)) return true;
  return false;
}

export function stepPlayer(s, inp, dt = DT) {
  s.yaw = inp.yaw;
  s.pitch = inp.pitch;
  // crouch (hold). Standing up is refused while there is no headroom.
  if (inp.c) s.crouch = true;
  else if (s.crouch && !blocked(s, H)) s.crouch = false;
  const h = s.crouch ? CH : H;

  const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
  const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
  const mf = (inp.f ? 1 : 0) - (inp.b ? 1 : 0);
  const mr = (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
  let wx = fx * mf + rx * mr;
  let wz = fz * mf + rz * mr;
  const len = Math.hypot(wx, wz);
  if (len > 0) { wx /= len; wz /= len; }
  const speed = s.crouch ? PLAYER.crouchSpeed : inp.s && mf > 0 ? PLAYER.sprint : PLAYER.walk;
  const tx = wx * speed, tz = wz * speed;
  if (s.onGround) { s.vx = tx; s.vz = tz; }
  else { const k = Math.min(1, 3 * dt); s.vx += (tx - s.vx) * k; s.vz += (tz - s.vz) * k; }

  if (inp.j && s.onGround && !s.crouch) { s.vy = PLAYER.jump; s.onGround = false; }
  s.vy -= PLAYER.gravity * dt;

  s.x += s.vx * dt;
  for (const b of COLLIDERS) {
    if (overlaps(s, b, h)) s.x = (s.vx > 0 || (s.vx === 0 && s.x < (b.minX + b.maxX) / 2)) ? b.minX - R : b.maxX + R;
  }
  s.z += s.vz * dt;
  for (const b of COLLIDERS) {
    if (overlaps(s, b, h)) s.z = (s.vz > 0 || (s.vz === 0 && s.z < (b.minZ + b.maxZ) / 2)) ? b.minZ - R : b.maxZ + R;
  }
  s.y += s.vy * dt;
  s.onGround = false;
  if (s.y <= 0) { s.y = 0; if (s.vy < 0) s.vy = 0; s.onGround = true; }
  for (const b of COLLIDERS) {
    if (overlaps(s, b, h)) {
      if (s.vy <= 0) { s.y = b.maxY; s.vy = 0; s.onGround = true; }
      else { s.y = b.minY - h; s.vy = 0; }
    }
  }
  const lim = ARENA_HALF - R;
  if (s.x < -lim) s.x = -lim; else if (s.x > lim) s.x = lim;
  if (s.z < -lim) s.z = -lim; else if (s.z > lim) s.z = lim;
  return s;
}
