export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const SNAPSHOT_RATE = 20;
export const MAX_NAME = 16;
export const PLAYER = { radius: 0.35, height: 1.8, eye: 1.65, walk: 5.2, sprint: 8.2, jump: 7.6, gravity: 24, maxHealth: 100, crouchHeight: 1.25, crouchEye: 1.15, crouchSpeed: 2.6 };
export const STANCE = [
  { h: 1.8, eye: 1.65, speed: 5.2 },   // 0 stand
  { h: 1.25, eye: 1.15, speed: 2.6 },  // 1 crouch
  { h: 0.7, eye: 0.5, speed: 1.3 },    // 2 prone
];
export const SLIDE = { time: 0.85, speed: 10.5, cooldown: 1.4, minSpeed: 6 };
export const PRONE_EYE_FWD = 0.3;
export const HIT = { bodyHalf: 0.4, bodyHeight: 1.45, headR: 0.25, headY: 1.62, crouchBodyHeight: 1.0, crouchHeadY: 1.12,
  // prone: lying along the facing direction; [forward distance from feet, radius], centre height 0.28
  proneBody: [[0.05, 0.22], [0.55, 0.28], [1.1, 0.3]], proneHead: [1.62, 0.25], proneY: 0.28 };
export const MATCH = { killLimit: 20, timeLimitMs: 600000, respawnMs: 3000, protectMs: 2500, restartMs: 10000, maxPlayers: 16, awayMs: 60000, teamKillLimit: 30 };
export const PACK = { heal: 50, radius: 1.3, respawnMs: 25000 };
export const REGEN = { delayMs: 5000, perSec: 15 };
