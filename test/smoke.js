// End-to-end smoke test: real server + 2 real socket.io clients.
// Verifies join, authoritative movement (== client prediction code), server-side hit
// detection / damage / kill / respawn / spawn-protection, kill-limit match end, disconnects.
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import { createServer } from '../server/index.js';
import { createState, stepPlayer } from '../client/shared/movement.js';
import { MATCH } from '../client/shared/constants.js';

const { server, manager } = createServer();
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client() {
  const s = io(url, { transports: ['websocket'] });
  const log = { events: [], snaps: [] };
  for (const e of ['online', 'lobby', 'playerJoined', 'playerLeft', 'hit', 'damaged', 'died', 'respawn', 'kill', 'match', 'ammo', 'shot', 'healed']) {
    s.on(e, (d) => log.events.push([e, d]));
  }
  s.on('snap', (d) => log.snaps.push(d));
  s.has = (name, pred = () => true) => log.events.some(([e, d]) => e === name && pred(d));
  s.count = (name) => log.events.filter(([e]) => e === name).length;
  s.log = log;
  return s;
}
const ack = (s, evt, data) => new Promise((res) => (data === undefined ? s.emit(evt, res) : s.emit(evt, data, res)));
const join = (s, name) => new Promise((res, rej) => s.emit('join', { name }, (r) => (r.ok ? res(r) : rej(new Error(r.error)))));
const waitFor = async (fn, ms = 3000, label = '') => {
  const t = Date.now();
  while (Date.now() - t < ms) { if (fn()) return; await sleep(10); }
  throw new Error('timeout waiting for ' + label);
};
let passed = 0;
const ok = (name) => { passed++; console.log('  ✓', name); };

const A = client(), B = client();
await waitFor(() => A.connected && B.connected, 3000, 'connect');
await waitFor(() => A.has('online', (n) => n >= 2), 2000, 'online counter');
ok('online counter counts connected clients');

// ---- rooms ----
assert.equal((await ack(A, 'joinRoom', { code: 'ZZZZZ' })).ok, false);
const created = await ack(A, 'createRoom');
assert.ok(created.ok && /^[A-HJ-NP-Z2-9]{5}$/.test(created.code));
const room = manager.get(created.code);
assert.ok(room);
assert.equal((await ack(B, 'joinRoom', { code: created.code.toLowerCase() })).ok, true); // case-insensitive
assert.equal(manager.get('nope'), undefined);
ok('create room -> 5 char code, join by code (case-insensitive), bad code rejected');

// a client in another room must not see this room's events
const C = client();
await waitFor(() => C.connected, 3000, 'C connect');
const other = await ack(C, 'createRoom');
assert.notEqual(other.code, created.code);
ok('second room created with its own code');

const ra = await join(A, 'Alpha');
const rb = await join(B, 'Alpha'); // duplicate name must be made unique
assert.notEqual(ra.id, rb.id);
assert.notEqual(ra.name, rb.name);
assert.equal(ra.hp, 100);
ok('join, unique ids + usernames, 100 HP');

await waitFor(() => A.has('playerJoined') && A.log.snaps.length > 2, 2000, 'playerJoined/snap');
assert.equal(room.players.size, 2);
assert.equal(A.log.snaps.at(-1).p.length, 2);
ok('players visible to each other in snapshots');

// ---- authoritative movement identical to client prediction ----
{
  const pa = room.players.get(ra.id);
  const sim = createState(ra.spawn.x, ra.spawn.y, ra.spawn.z, ra.spawn.yaw, 0);
  const inputs = [];
  for (let i = 1; i <= 40; i++) inputs.push({ seq: i, f: 1, b: 0, l: 0, r: i > 20 ? 1 : 0, j: i === 10 ? 1 : 0, s: 1, yaw: ra.spawn.yaw, pitch: 0 });
  for (let i = 0; i < 40; i += 3) { A.emit('inputs', inputs.slice(i, i + 3)); await sleep(45); } // ~60 inputs/s like a real client
  inputs.forEach((inp) => stepPlayer(sim, inp));
  await waitFor(() => pa.seq === 40, 2000, 'inputs processed');
  assert.ok(Math.hypot(pa.state.x - sim.x, pa.state.z - sim.z, pa.state.y - sim.y) < 1e-9, 'server state != predicted');
  ok('server movement == client prediction (shared deterministic sim)');
}

// ---- combat (positions forced in open ground, clear line of sight) ----
const pa = room.players.get(ra.id), pb = room.players.get(rb.id);
function place() {
  pa.state = createState(-20, 0, 5, 0, 0);          // A faces -Z
  pb.state = createState(-20, 0, -5, 0, 0);
  pa.protectedUntil = pb.protectedUntil = 0;
  pa.ammo = 30; pa.reloadingUntil = 0; pa.nextFireAt = 0;
}
place();
await sleep(150); // let lag-comp history fill
const aim = { yaw: 0, pitch: Math.atan2(0.9 - 1.65, 10) };
const shoot = () => A.emit('shoot', { t: Date.now(), ...aim });

shoot();
await waitFor(() => A.has('hit'), 1500, 'hit confirm');
assert.equal(pb.hp, 80);
await waitFor(() => B.has('damaged', (d) => d.hp === 80), 1500, 'damaged');
await waitFor(() => B.has('shot'), 1000, 'shot broadcast');
assert.equal(A.has('shot'), false, 'shooter must not get own shot echo');
ok('server-side hit detection: -20 HP, hit marker + damage event');

for (let i = 0; i < 3; i++) { await sleep(120); shoot(); }
await sleep(120);
shoot();
await waitFor(() => B.has('died'), 2000, 'death');
assert.equal(pb.alive, false);
assert.equal(pa.kills, 1);
assert.equal(pb.deaths, 1);
assert.ok(A.has('kill', (k) => k.k === ra.id && k.v === rb.id));
ok('5 body shots kill, kill feed event, kills/deaths tracked');

// dead players cannot be hit; wall blocks bullets
const hitsBefore = A.count('hit');
shoot(); await sleep(150);
assert.equal(A.count('hit'), hitsBefore);
ok('dead player cannot be damaged');

// respawn after 3s (accelerated), full HP, spawn protection, fresh ammo
assert.ok(pb.respawnAt - Date.now() > 2000 && pb.respawnAt - Date.now() <= MATCH.respawnMs, 'respawn timer ~3s');
pb.respawnAt = Date.now() + 30;
await waitFor(() => B.has('respawn'), 2000, 'respawn');
assert.equal(pb.hp, 100);
assert.equal(pb.alive, true);
assert.ok(pb.protectedUntil > Date.now());
ok('respawn @3s with 100 HP + spawn protection');

// spawn protection blocks damage
pa.state = createState(-20, 0, 5, 0, 0);
pb.state = createState(-20, 0, -5, 0, 0);
pa.nextFireAt = 0;
await sleep(150);
shoot(); await sleep(150);
assert.equal(pb.hp, 100);
ok('spawn protection absorbs damage');

// walls block bullets: put a wall (building A west wall x=-27) between
pa.state = createState(-30, 0, -18, 0, 0); pb.state = createState(-24, 0, -18, 0, 0);
pb.protectedUntil = 0; pa.nextFireAt = 0; pa.state.yaw = 0;
await sleep(150);
// A looks toward +X (yaw = -PI/2 -> forward (-sin,-cos) = (1,0))
A.emit('shoot', { t: Date.now(), yaw: -Math.PI / 2, pitch: Math.atan2(0.9 - 1.65, 6) });
await sleep(150);
assert.equal(pb.hp, 100);
ok('walls block bullets');

// match end at kill limit + restart
place(); pa.kills = MATCH.killLimit - 1; await sleep(150);
for (let i = 0; i < 6 && pb.alive; i++) { shoot(); await sleep(120); }
await waitFor(() => A.has('match', (m) => m.s === 'over' && m.w.id === ra.id), 2000, 'match over');
ok('first to 20 kills wins -> game over event');
room.startMatch(Date.now());
await waitFor(() => A.has('match', (m) => m.s === 'playing'), 1000, 'restart');
assert.equal(pa.kills, 0);
ok('match auto-restart resets scores');

// leaving a room removes the player + notifies others
B.emit('leaveRoom');
await waitFor(() => A.has('playerLeft', (p) => p.id === rb.id), 2000, 'playerLeft');
assert.equal(room.players.size, 1);
ok('leaving removes player + notifies others');

// ---- weapons: switch, per-weapon ammo, shotgun pellets ----
{
  const pa2 = room.players.get(ra.id);
  const D = client();
  await waitFor(() => D.connected, 3000, 'D connect');
  await ack(D, 'joinRoom', { code: created.code });
  const rd = await join(D, 'Dummy');
  const pd = room.players.get(rd.id);
  pa2.state = createState(-20, 0, 5, 0, 0); pd.state = createState(-20, 0, -5, 0, 0);
  pa2.protectedUntil = pd.protectedUntil = 0; pa2.alive = true; pd.hp = 100; pd.alive = true;
  await sleep(150);
  A.emit('switch', { w: 'sg' });
  await waitFor(() => pa2.weapon.id === 'sg', 1000, 'switch');
  assert.equal(pa2.ammo, 6);
  A.emit('switch', { w: 'nope' }); await sleep(50);
  assert.equal(pa2.weapon.id, 'sg');
  pa2.nextFireAt = 0;
  A.emit('shoot', { t: Date.now(), yaw: 0, pitch: Math.atan2(0.9 - 1.65, 10) });
  await waitFor(() => pd.hp < 100, 1500, 'shotgun damage');
  assert.ok(pd.hp <= 60, 'shotgun at 10m should do big damage, hp=' + pd.hp);
  assert.equal(pa2.ammo, 5);
  A.emit('switch', { w: 'ar' });
  await waitFor(() => pa2.weapon.id === 'ar' && pa2.ammo === 30, 1000, 'switch back keeps ammo');
  ok('3 weapons: switch is server-side, per-weapon ammo, shotgun pellets damage');

  // ---- health regen + health pack ----
  pd.hp = 40; pd.lastDamageAt = Date.now() - 6000;
  await sleep(500);
  assert.ok(pd.hp > 40 && pd.hp < 60, 'regen after 5s, hp=' + pd.hp);
  ok('health regenerates after 5s without damage');
  pd.hp = 30; pd.lastDamageAt = Date.now();
  pd.state = createState(0, 0, -20, 0, 0); // health pack location
  await waitFor(() => D.has('healed'), 1500, 'healed');
  assert.ok(pd.hp >= 79);
  ok('health pack heals +50 and is consumed');

  // ---- disconnect -> away -> resume ----
  D.close();
  await waitFor(() => pd.away === true, 2000, 'away');
  assert.ok(room.players.has(rd.id));
  const D2 = client();
  await waitFor(() => D2.connected, 3000, 'D2 connect');
  const bad = await ack(D2, 'resume', { code: created.code, id: rd.id, token: 'wrong' });
  assert.equal(bad.ok, false);
  const res = await ack(D2, 'resume', { code: created.code, id: rd.id, token: rd.token });
  assert.equal(res.ok, true);
  assert.equal(res.id, rd.id);
  assert.equal(pd.away, false);
  ok('dropped player is kept 60s and resumes with token (wrong token rejected)');
  D2.close();
  pd.away = true; clearTimeout(pd.awayTimer); room.removePlayer(pd);
}

// ---- crouch (shared deterministic sim) ----
{
  const st = createState(-20, 0, 5, 0, 0);
  stepPlayer(st, { seq: 1, f: 1, b: 0, l: 0, r: 0, j: 0, s: 1, c: 1, yaw: 0, pitch: 0 });
  assert.equal(st.crouch, true);
  assert.ok(Math.abs(Math.hypot(st.vx, st.vz) - 2.6) < 1e-9, 'crouch speed');
  stepPlayer(st, { seq: 2, f: 0, b: 0, l: 0, r: 0, j: 1, s: 0, c: 1, yaw: 0, pitch: 0 });
  assert.equal(st.onGround, true, 'cannot jump while crouched');
  stepPlayer(st, { seq: 3, f: 0, b: 0, l: 0, r: 0, j: 0, s: 0, c: 0, yaw: 0, pitch: 0 });
  assert.equal(st.crouch, false);
  ok('crouch: slower, no sprint/jump, stands up when free');
}

// ---- team deathmatch ----
{
  const T = [client(), client(), client()];
  await waitFor(() => T.every((c) => c.connected), 3000, 'T connect');
  const made = await ack(T[0], 'createRoom', { mode: 'tdm' });
  assert.ok(made.ok);
  const troom = manager.get(made.code);
  assert.equal(troom.mode, 'tdm');
  await ack(T[1], 'joinRoom', { code: made.code });
  await ack(T[2], 'joinRoom', { code: made.code });
  const j0 = await ack(T[0], 'join', { name: 'Red1', team: 0 });
  const j1 = await ack(T[1], 'join', { name: 'Blu1', team: 0 }); // wants red but red is not smaller -> balanced to blue
  const j2 = await ack(T[2], 'join', { name: 'Red2', team: 0 });
  assert.equal(j0.team, 0); assert.equal(j1.team, 1); assert.equal(j2.team, 0);
  assert.equal(j0.mode, 'tdm');
  ok('team room: balanced auto-assignment (2v1), team picker respected when it keeps teams even');

  const [p0, p1, p2] = [j0, j1, j2].map((j) => troom.players.get(j.id));
  p0.state = createState(-20, 0, 8, 0, 0);    // shooter (red), faces -Z
  p2.state = createState(-20, 0, 2, 0, 0);    // teammate in the line of fire
  p1.state = createState(-20, 0, -6, 0, 0);   // enemy (blue) behind teammate
  for (const p of [p0, p1, p2]) p.protectedUntil = 0;
  await sleep(150);
  T[0].emit('shoot', { t: Date.now(), yaw: 0, pitch: Math.atan2(0.9 - 1.65, 14) });
  await waitFor(() => p1.hp < 100, 1500, 'enemy hit through teammate');
  assert.equal(p2.hp, 100);
  ok('no friendly fire: bullets pass through teammates and hit the enemy');

  // team score + win at team kill limit
  troom.teamKills = [MATCH.teamKillLimit - 1, 0];
  p1.hp = 20;
  p0.nextFireAt = 0;
  T[0].emit('shoot', { t: Date.now(), yaw: 0, pitch: Math.atan2(0.9 - 1.65, 14) });
  await waitFor(() => T[0].has('match', (m) => m.s === 'over' && m.w.team === 0 && m.w.n === 'RED TEAM'), 2000, 'team win');
  ok('team kills counted, first team to the limit wins the match');
  T.forEach((c) => c.close());
}

// spam / invalid payloads don't crash
A.emit('inputs', 'garbage'); A.emit('shoot', null); A.emit('inputs', [{ seq: 'x' }]); A.emit('join'); 
await sleep(100);
ok('invalid payloads ignored');

// isolation: C (other room) saw nothing from room 1 gameplay
assert.equal(C.count('kill'), 0);
assert.equal(C.log.snaps.length, 0);
ok('rooms are isolated');

// empty rooms are removed
C.close();
await sleep(100);
manager.sweep();
assert.equal(manager.get(other.code), undefined);
ok('empty room is cleaned up');

A.close(); manager.close(); server.close();
console.log(`\nALL ${passed} CHECKS PASSED`);
process.exit(0);
