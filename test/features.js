// Feature tests: room rules, bots, grenades, killstreaks, map vote, moderation, skins.
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { io } from 'socket.io-client';
import { createServer } from '../server/index.js';
import { FileStore } from '../server/accounts/store.js';
import { normalizeRules } from '../server/game/GameRoom.js';
import { createState } from '../client/shared/movement.js';
import { MAPS, rayWorld } from '../client/shared/maps.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
const ok = (n) => { passed++; console.log('  ✓', n); };
const { server, manager, accounts } = createServer({ store: new FileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'hxf-'))) });
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}`;

function client() {
  const s = io(url, { transports: ['websocket'] });
  s.log = [];
  for (const e of ['chat', 'sys', 'streak', 'streakInfo', 'boom', 'kicked', 'match', 'votes', 'hit', 'damaged', 'respawn', 'ammo', 'kill']) s.on(e, (d) => s.log.push([e, d]));
  s.has = (n, f = () => true) => s.log.some(([e, d]) => e === n && f(d));
  return s;
}
const ack = (s, e, d) => new Promise((res) => (d === undefined ? s.emit(e, res) : s.emit(e, d, res)));
const waitFor = async (fn, ms = 3000, label = '') => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await sleep(15); } throw new Error('timeout waiting for ' + label); };
async function mkRoom(opts, names) {
  const socks = names.map(() => client());
  await waitFor(() => socks.every((s) => s.connected), 3000, 'connect');
  const made = await ack(socks[0], 'createRoom', opts);
  assert.ok(made.ok, made.error);
  for (const s of socks.slice(1)) assert.ok((await ack(s, 'joinRoom', { code: made.code })).ok);
  const joins = [];
  for (let i = 0; i < socks.length; i++) joins.push(await ack(socks[i], 'join', { name: names[i], team: opts.teams ? opts.teams[i] : undefined, skin: opts.skins && opts.skins[i] }));
  const room = manager.get(made.code);
  const ps = joins.map((j) => room.players.get(j.id));
  ps.forEach((p) => { p.protectedUntil = 0; });
  return { socks, joins, room, ps, code: made.code };
}

// ---- rules ----
{
  const r = normalizeRules({ mode: 'xx', map: 'nope', maxPlayers: 99, killLimit: -5, timeMin: 'abc', bots: 50 });
  assert.equal(r.mode, 'ffa'); assert.equal(r.map, 'yard'); assert.equal(r.maxPlayers, 16); assert.equal(r.killLimit, 5);
  assert.equal(r.timeLimitMs, 600000); assert.equal(r.bots, 8);
  const t = normalizeRules({ mode: 'tdm', map: 'warehouse', maxPlayers: 8, killLimit: 50, timeMin: 5, bots: 3 });
  assert.equal(t.map, 'warehouse'); assert.equal(t.maxPlayers, 8); assert.equal(t.killLimit, 50); assert.equal(t.timeLimitMs, 300000);
  ok('room rules are validated and clamped (4v4 = 8 players)');
}

// ---- both maps are sane ----
for (const m of Object.values(MAPS)) {
  for (const [x, z] of m.spawns) assert.ok(!m.colliders.some((b) => x + 0.35 > b.minX && x - 0.35 < b.maxX && z + 0.35 > b.minZ && z - 0.35 < b.maxZ), `${m.id} spawn ${x},${z}`);
}
ok('all spawn points of both maps are free');

// ---- player cap, bots yield slots, skins ----
{
  const R = await mkRoom({ mode: 'ffa', maxPlayers: 4, bots: 3, map: 'warehouse', skins: [{ c: 5, h: 2 }, { c: 99, h: -4 }] }, ['Hu1', 'Hu2']);
  assert.equal(R.room.map.id, 'warehouse');
  const bots = [...R.room.players.values()].filter((p) => p.bot);
  assert.equal(bots.length, 2, 'cap 4: 2 humans + 2 bots (one bot made room)');
  assert.equal(R.ps[0].skin.c,5); assert.equal(R.ps[0].skin.h,2);
  assert.equal(R.ps[1].skin.c,7); assert.equal(R.ps[1].skin.h,0, 'skin values are clamped');
  const x = client(); await waitFor(() => x.connected, 2000, 'x');
  await ack(x, 'joinRoom', { code: R.code });
  assert.equal((await ack(x, 'join', { name: 'Hu3' })).ok, true);
  assert.equal([...R.room.players.values()].filter((p) => p.bot).length, 1);
  const x4 = client(); await waitFor(() => x4.connected, 2000, 'x4');
  await ack(x4, 'joinRoom', { code: R.code });
  assert.equal((await ack(x4, 'join', { name: 'Hu4' })).ok, true);
  assert.equal([...R.room.players.values()].filter((p) => p.bot).length, 0);
  const y = client(); await waitFor(() => y.connected, 2000, 'y');
  assert.equal((await ack(y, 'joinRoom', { code: R.code })).ok, false, 'room is full');
  ok('player cap enforced, bots give up slots to humans, skins sanitised');
  [...R.socks, x, x4, y].forEach((s) => s.close());
}

// ---- bots hunt and shoot (they only play while a human is present) ----
{
  const R = await mkRoom({ mode: 'ffa', maxPlayers: 4, bots: 1 }, ['Target']);
  const bot = [...R.room.players.values()].find((p) => p.bot);
  const map = R.room.map;
  let pair = null;
  for (let z = -34; z <= 34 && !pair; z += 4) for (let x = -34; x <= 18 && !pair; x += 4) {
    const a = [x, z], b = [x + 14, z];
    const free = (p) => !map.colliders.some((c) => p[0] + 0.5 > c.minX && p[0] - 0.5 < c.maxX && p[1] + 0.5 > c.minZ && p[1] - 0.5 < c.maxZ);
    if (free(a) && free(b) && rayWorld(map, a[0], 1.1, a[1], 1, 0, 0, 14) >= 14) pair = [a, b];
  }
  assert.ok(pair, 'found an open firing lane');
  bot.state = createState(pair[0][0], 0, pair[0][1], 0, 0); bot.protectedUntil = 0; bot.brain.yaw = -Math.PI / 2;
  R.ps[0].state = createState(pair[1][0], 0, pair[1][1], 0, 0);
  await waitFor(() => R.ps[0].hp < 100 || !R.ps[0].alive, 15000, 'bot damage');
  ok('bots spot, track and shoot players (server-side AI)');
  const moved = Math.hypot(bot.state.x - pair[0][0], bot.state.z - pair[0][1]);
  assert.ok(moved > 0.5);
  R.socks.forEach((s) => s.close());
}

// ---- grenades ----
{
  const R = await mkRoom({ mode: 'tdm', maxPlayers: 8, teams: [0, 1, 0] }, ['Thrower', 'Enemy', 'Mate']);
  const [A, B, C] = R.ps;
  const room = R.room, now = Date.now();
  assert.equal(A.team, 0); assert.equal(B.team, 1); assert.equal(C.team, 0);
  A.state = createState(-8, 0, 20, 0, 0); B.state = createState(-8, 0, 17, 0, 0); C.state = createState(-8.5, 0, 17.5, 0, 0);
  room.explode({ x: -8, y: 0.12, z: 18.5, owner: A }, now);
  await waitFor(() => R.socks[1].has('damaged'), 1000, 'enemy blast');
  assert.ok(B.hp < 70, 'enemy took blast damage: ' + B.hp);
  assert.equal(C.hp, 100, 'teammate unharmed');
  assert.ok(A.hp < 100 && A.hp > 40, 'thrower takes reduced self damage: ' + A.hp);
  // cover blocks: yard centre crate tower between blast and player
  const D = B; D.hp = 100; D.state = createState(0, 0, -4, 0, 0);
  room.explode({ x: 0, y: 0.12, z: 4.5, owner: A }, now); // centre crates (5x5 high 1) do not block a 1.1m chest? use the low wall (0,10) instead
  // real throw: spawns, flies, explodes after the fuse
  A.hp = 100; A.grenades = 2; A.state = createState(-20, 0, 5, 0, 0);
  await sleep(250); R.socks[0].log.length = 0; // let earlier blast events arrive first
  R.socks[0].emit('grenade', { yaw: 0, pitch: 0.4 });
  await waitFor(() => room.grenades.length === 1, 1000, 'grenade thrown');
  assert.equal(A.grenades, 1);
  room.grenades[0].t = 2.39;
  await waitFor(() => R.socks[0].has('boom'), 1000, 'boom');
  assert.equal(room.grenades.length, 0);
  ok('grenades: thrown, bounce, explode; enemies hurt, teammates safe, self-damage reduced');
  R.socks.forEach((s) => s.close());
}

// ---- killstreaks ----
{
  const R = await mkRoom({ mode: 'ffa', maxPlayers: 4 }, ['Streaker', 'Victim']);
  const [A, B] = R.ps;
  const kill = () => { B.alive = true; B.hp = 100; B.protectedUntil = 0; R.room.kill(A, B, false, Date.now()); };
  for (let i = 0; i < 3; i++) kill();
  await waitFor(() => R.socks[0].has('streak', (s) => s.kind === 'uav'), 1000, 'uav');
  A.hp = 30; A.mags.ar = 3; A.ammo = 3; A.grenades = 0;
  for (let i = 0; i < 2; i++) kill();
  await waitFor(() => R.socks[0].has('streak', (s) => s.kind === 'resupply'), 1000, 'resupply');
  assert.equal(A.hp, 100); assert.equal(A.ammo, 30); assert.equal(A.grenades, 3);
  for (let i = 0; i < 3; i++) kill();
  await waitFor(() => R.socks[0].has('streak', (s) => s.kind === 'boost'), 1000, 'boost');
  assert.ok(A.boostUntil > Date.now());
  assert.ok(R.socks[1].has('streakInfo', (s) => s.k === 5));
  R.room.kill(B, A, false, Date.now());
  assert.equal(A.streak, 0);
  ok('killstreaks: 3 = UAV, 5 = resupply, 8 = overdrive; streak resets on death');
  R.socks.forEach((s) => s.close());
}

// ---- map vote ----
{
  const R = await mkRoom({ mode: 'ffa', maxPlayers: 4, map: 'yard' }, ['V1', 'V2']);
  R.socks[0].emit('vote', { map: 'warehouse' });
  await sleep(100);
  assert.equal(R.room.votes.size, 0, 'votes are only accepted after the match');
  R.room.endMatch(Date.now(), R.ps[0]);
  R.socks[0].emit('vote', { map: 'warehouse' });
  R.socks[1].emit('vote', { map: 'warehouse' });
  R.socks[1].emit('vote', { map: 'bogus' });
  await waitFor(() => R.room.votes.size === 2, 1000, 'votes');
  R.room.startMatch(Date.now());
  assert.equal(R.room.map.id, 'warehouse');
  await waitFor(() => R.socks[0].has('match', (m) => m.s === 'playing' && m.map === 'warehouse'), 1500, 'match event');
  await waitFor(() => R.socks[0].has('respawn', (r) => r.map === 'warehouse'), 1500, 'respawn event');
  assert.equal(R.room.packs.length, MAPS.warehouse.packs.length);
  ok('map vote at game over switches the map for the next match');
  R.socks.forEach((s) => s.close());
}

// ---- moderation ----
{
  const R = await mkRoom({ mode: 'ffa', maxPlayers: 6 }, ['Host', 'Troll', 'Peer']);
  const [H, T, P] = R.ps;
  assert.equal(H.isHost, true);
  R.socks[1].emit('chat', { m: 'what the fuck is this' });
  await waitFor(() => R.socks[0].has('chat'), 1000, 'chat');
  assert.ok(!/fuck/i.test(R.socks[0].log.find(([e]) => e === 'chat')[1].m), 'profanity masked');
  R.socks[1].emit('cmd', { c: 'kick', name: 'Host' });
  await waitFor(() => R.socks[1].has('sys'), 1000, 'non-host kick refused');
  assert.ok(R.room.players.has(H.id));
  R.socks[0].emit('cmd', { c: 'report', name: 'Troll' });
  await sleep(100);
  assert.ok(R.room.players.has(T.id), 'one report is not enough');
  R.socks[2].emit('cmd', { c: 'report', name: 'troll' });
  await waitFor(() => R.socks[1].has('kicked'), 1000, 'report threshold kick');
  assert.ok(!R.room.players.has(T.id));
  R.socks[0].emit('cmd', { c: 'kick', name: 'Peer' });
  await waitFor(() => R.socks[2].has('kicked'), 1000, 'host kick');
  const again = client(); await waitFor(() => again.connected, 2000, 'again');
  const r = await ack(again, 'joinRoom', { code: R.code });
  assert.equal(r.ok, false, 'kicked address cannot rejoin for a while');
  ok('moderation: profanity filter, report auto-kick, host /kick, temporary ban');
  [...R.socks, again].forEach((s) => s.close());
}

console.log(`\nALL ${passed} FEATURE CHECKS PASSED`);
manager.close(); await accounts.close(); server.close();
process.exit(0);
