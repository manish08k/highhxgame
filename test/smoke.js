// End-to-end smoke test: real server + 2 real socket.io clients.
// Verifies join, authoritative movement (== client prediction code), server-side hit
// detection / damage / kill / respawn / spawn-protection, kill-limit match end, disconnects.
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import { createServer } from '../server/index.js';
import { createState, stepPlayer } from '../client/shared/movement.js';
import { MATCH } from '../client/shared/constants.js';

const { server, room } = createServer();
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client() {
  const s = io(url, { transports: ['websocket'] });
  const log = { events: [], snaps: [] };
  for (const e of ['lobby', 'playerJoined', 'playerLeft', 'hit', 'damaged', 'died', 'respawn', 'kill', 'match', 'ammo', 'shot']) {
    s.on(e, (d) => log.events.push([e, d]));
  }
  s.on('snap', (d) => log.snaps.push(d));
  s.has = (name, pred = () => true) => log.events.some(([e, d]) => e === name && pred(d));
  s.count = (name) => log.events.filter(([e]) => e === name).length;
  s.log = log;
  return s;
}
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
await waitFor(() => A.has('lobby'), 2000, 'lobby event');
ok('connect + lobby info before joining');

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

// disconnect handling
B.close();
await waitFor(() => A.has('playerLeft', (p) => p.id === rb.id), 2000, 'playerLeft');
assert.equal(room.players.size, 1);
ok('disconnect removes player + notifies others');

// spam / invalid payloads don't crash
A.emit('inputs', 'garbage'); A.emit('shoot', null); A.emit('inputs', [{ seq: 'x' }]); A.emit('join'); 
await sleep(100);
ok('invalid payloads ignored');

A.close(); room.stop(); server.close();
console.log(`\nALL ${passed} CHECKS PASSED`);
process.exit(0);
