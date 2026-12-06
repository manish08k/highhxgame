// Accounts test: REST (register/login/me/leaderboard), signed tokens, reserved names,
// stats saved after kills/wins, both storage backends (file + Upstash REST via a mock server).
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { io } from 'socket.io-client';
import { createServer } from '../server/index.js';
import { FileStore, UpstashStore } from '../server/accounts/store.js';
import { createState } from '../client/shared/movement.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
const ok = (n) => { passed++; console.log('  ✓', n); };

// ---- minimal Upstash REST mock (GET / SET / ZADD / ZREVRANGE) ----
function mockUpstash() {
  const kv = new Map(); const z = new Map();
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.headers.authorization !== 'Bearer tok') { res.writeHead(401); return res.end('{"error":"unauthorized"}'); }
      const [cmd, ...a] = JSON.parse(body);
      let result = null;
      if (cmd === 'GET') result = kv.get(a[0]) ?? null;
      else if (cmd === 'SET') { kv.set(a[0], a[1]); result = 'OK'; }
      else if (cmd === 'ZADD') { z.set(a[2], Number(a[1])); result = 1; }
      else if (cmd === 'ZREVRANGE') result = [...z].sort((x, y) => y[1] - x[1]).slice(Number(a[1]), Number(a[2]) + 1).map((e) => e[0]);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ result }));
    });
  });
  return new Promise((r) => srv.listen(0, () => r({ srv, url: `http://localhost:${srv.address().port}` })));
}

async function run(label, store) {
  console.log(`\n[${label}]`);
  const { server, manager, accounts } = createServer({ store });
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const api = async (p, method = 'GET', body, token) => {
    const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json() };
  };

  let r = await api('/api/register', 'POST', { name: 'ab', password: 'secret1' });
  assert.equal(r.status, 400);
  r = await api('/api/register', 'POST', { name: 'Alice', password: 'short' });
  assert.equal(r.status, 400);
  r = await api('/api/register', 'POST', { name: 'Alice', password: 'secret1' });
  assert.equal(r.status, 200);
  const alice = r.json;
  assert.equal((await api('/api/register', 'POST', { name: 'alice', password: 'secret1' })).status, 409);
  assert.equal((await api('/api/login', 'POST', { name: 'Alice', password: 'wrongpw' })).status, 401);
  r = await api('/api/login', 'POST', { name: 'ALICE', password: 'secret1' });
  assert.equal(r.status, 200);
  assert.equal(r.json.profile.name, 'Alice');
  r = await api('/api/me', 'GET', null, alice.token);
  assert.equal(r.json.profile.stats.kills, 0);
  assert.equal((await api('/api/me', 'GET', null, alice.token + 'x')).status, 401);
  assert.equal((await api('/api/me')).status, 401);
  ok('register / login / me, validation, duplicate + wrong password rejected, tampered token rejected');

  const bob = (await api('/api/register', 'POST', { name: 'Bob', password: 'secret2' })).json;

  const mk = () => io(base, { transports: ['websocket'] });
  const ack = (s, e, d) => new Promise((res) => (d === undefined ? s.emit(e, res) : s.emit(e, d, res)));
  const [A, B, G] = [mk(), mk(), mk()];
  await sleep(300);
  const made = await ack(A, 'createRoom', { mode: 'ffa' });
  await ack(B, 'joinRoom', { code: made.code });
  await ack(G, 'joinRoom', { code: made.code });
  const room = manager.get(made.code);
  const ja = await ack(A, 'join', { name: 'whatever', token: alice.token });
  const jb = await ack(B, 'join', { name: 'Bob', token: bob.token });
  const jg = await ack(G, 'join', { name: 'alice' });   // guest trying to use a registered name
  assert.equal(ja.name, 'Alice');
  assert.notEqual(jg.name.toLowerCase(), 'alice');
  assert.match(jg.name, /_guest$/);
  const dup = mk(); await sleep(200);
  await ack(dup, 'joinRoom', { code: made.code });
  assert.equal((await ack(dup, 'join', { name: 'x', token: alice.token })).ok, false);
  dup.close();
  ok('token sets the account name, guests cannot take registered names, no double login in a room');

  // alice kills bob -> stats saved
  const [pa, pb] = [ja, jb].map((j) => room.players.get(j.id));
  pa.protectedUntil = pb.protectedUntil = 0;
  pa.state = createState(-20, 0, 5, 0, 0); pb.state = createState(-20, 0, -5, 0, 0);
  await sleep(150);
  for (let i = 0; i < 6 && pb.alive; i++) { A.emit('shoot', { t: Date.now(), yaw: 0, pitch: Math.atan2(0.9 - 1.65, 10) }); await sleep(120); }
  assert.equal(pb.alive, false);
  room.endMatch(Date.now(), pa);
  await accounts.flush();
  r = await api('/api/me', 'GET', null, alice.token);
  assert.equal(r.json.profile.stats.kills, 1);
  assert.equal(r.json.profile.stats.wins, 1);
  assert.equal(r.json.profile.stats.matches, 1);
  r = await api('/api/me', 'GET', null, bob.token);
  assert.equal(r.json.profile.stats.deaths, 1);
  assert.equal(r.json.profile.stats.wins, 0);
  r = await api('/api/leaderboard');
  assert.equal(r.json.top[0].name, 'Alice');
  assert.equal(r.json.top[0].kills, 1);
  ok('kills / deaths / wins / matches are saved and the leaderboard is sorted');

  [A, B, G].forEach((s) => s.close());
  manager.close(); await accounts.close(); server.close();
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hxacc-'));
await run('file store', new FileStore(dir));
// reload from disk: data persisted
const again = new FileStore(dir);
assert.ok(await again.get('alice'));
ok('file store persists to disk');

const { srv, url } = await mockUpstash();
await run('upstash REST store (mock)', new UpstashStore(url, 'tok'));
srv.close();

console.log(`\nALL ${passed} ACCOUNT CHECKS PASSED`);
process.exit(0);
