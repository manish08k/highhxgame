import { randomUUID } from 'node:crypto';
import { TICK_RATE, DT, SNAPSHOT_RATE, MATCH, PLAYER, MAX_NAME } from '../../client/shared/constants.js';
import { stepPlayer, createState } from '../../client/shared/movement.js';
import { Player } from './Player.js';
import { SpawnManager } from './SpawnManager.js';
import { hitscan } from './hitscan.js';
import { clamp, num, r2, r3 } from '../util.js';

// Single authoritative deathmatch room. All damage, health, kills, deaths, ammo and
// respawns are decided here; clients only send inputs and "fire" requests.
export class GameRoom {
  constructor(io, code) {
    this.io = io;
    this.code = code;
    this.channel = `room:${code}`;
    this.players = new Map();
    this.spawns = new SpawnManager();
    this.state = 'playing';
    this.matchEndsAt = Date.now() + MATCH.timeLimitMs;
    this.restartAt = 0;
    this.lastSnapAt = 0;
    this.acc = 0;
    this.lastTick = Date.now();
    this.colorCounter = 0;
    this.timer = null;
  }

  // ---- loop ----
  start() {
    this.lastTick = Date.now();
    this.timer = setInterval(() => this.loop(), 4);
  }
  stop() { clearInterval(this.timer); }
  loop() {
    const now = Date.now();
    this.acc += now - this.lastTick;
    this.lastTick = now;
    const step = 1000 / TICK_RATE;
    let n = 0;
    while (this.acc >= step && n < 5) { this.tick(Date.now()); this.acc -= step; n++; }
    if (n === 5) this.acc = 0;
  }

  tick(now) {
    if (this.state === 'playing' && now >= this.matchEndsAt) this.endMatch(now);
    else if (this.state === 'over' && now >= this.restartAt) this.startMatch(now);

    for (const p of this.players.values()) {
      if (p.reloadingUntil && now >= p.reloadingUntil) {
        p.ammo = p.weapon.mag;
        p.reloadingUntil = 0;
        this.sendAmmo(p, now);
      }
      if (p.alive) {
        if (this.state === 'playing') {
          p.bank = Math.min(5, p.bank + 1);
          let n = 0;
          while (p.queue.length && p.bank >= 1 && n < 3) {
            const inp = p.queue.shift();
            stepPlayer(p.state, inp, DT);
            p.seq = inp.seq;
            p.bank -= 1;
            n++;
          }
        } else p.queue.length = 0;
        p.history.push({ t: now, x: p.state.x, y: p.state.y, z: p.state.z });
        while (p.history.length && p.history[0].t < now - 1000) p.history.shift();
      } else {
        p.queue.length = 0;
        if (this.state === 'playing' && p.respawnAt && now >= p.respawnAt) this.respawn(p, now);
      }
    }

    if (now - this.lastSnapAt >= 1000 / SNAPSHOT_RATE - 2) {
      this.lastSnapAt = now;
      if (this.players.size) this.snapshot(now);
    }
  }

  // ---- players ----
  uniqueName(name) {
    const taken = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
    let n = name;
    let i = 1;
    while (taken.has(n.toLowerCase())) { i++; n = `${name.slice(0, MAX_NAME - 4)}_${i}`; }
    return n;
  }

  addPlayer(socketId, name) {
    const now = Date.now();
    if (this.players.size === 0) {
      this.state = 'playing';
      this.matchEndsAt = now + MATCH.timeLimitMs;
    }
    const p = new Player(randomUUID().slice(0, 8), socketId, this.uniqueName(name), this.colorCounter++ % 8);
    this.players.set(p.id, p);
    this.respawn(p, now, true);
    return p;
  }

  removePlayer(p) {
    if (!this.players.delete(p.id)) return;
    this.io.to(this.channel).emit('playerLeft', { id: p.id, name: p.name });
    this.broadcastScores();
    this.broadcastLobby();
  }

  respawn(p, now, silent = false) {
    const sp = this.spawns.pick(this.players, p, now);
    p.state = createState(sp.x, sp.y, sp.z, sp.yaw, 0);
    p.hp = PLAYER.maxHealth;
    p.alive = true;
    p.ammo = p.weapon.mag;
    p.reloadingUntil = 0;
    p.respawnAt = 0;
    p.protectedUntil = now + MATCH.protectMs;
    p.queue.length = 0;
    p.bank = 5;
    p.history.length = 0;
    if (!silent) {
      this.toPlayer(p, 'respawn', { x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, hp: p.hp, ammo: p.ammo });
    }
    return sp;
  }

  toPlayer(p, evt, data) { this.io.to(p.socketId).emit(evt, data); }

  // ---- combat ----
  handleShoot(p, data) {
    const now = Date.now();
    if (this.state !== 'playing' || !p.alive || now < p.reloadingUntil) return;
    const w = p.weapon;
    if (p.ammo <= 0) { this.startReload(p, now); return; }
    if (now < p.nextFireAt - 20) return;
    p.nextFireAt = Math.max(p.nextFireAt, now - 30) + 60000 / w.rpm;
    p.ammo--;

    const st = p.state;
    const speed = Math.hypot(st.vx, st.vz);
    const spread = ((w.spreadBase + (speed > 0.5 ? w.spreadMove : 0) + (st.onGround ? 0 : w.spreadAir)) * Math.PI) / 180;
    let yaw = num(data.yaw, st.yaw);
    let pitch = clamp(num(data.pitch, st.pitch), -1.55, 1.55);
    yaw += (Math.random() - 0.5) * spread;
    pitch += (Math.random() - 0.5) * spread;
    const cp = Math.cos(pitch);
    const d = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
    const o = [st.x, st.y + PLAYER.eye, st.z];
    const T = clamp(num(data.t, now - 100), now - 350, now);

    const hit = hitscan(o, d, p, this.players, T, w.range);
    const end = [r2(o[0] + d[0] * hit.t), r2(o[1] + d[1] * hit.t), r2(o[2] + d[2] * hit.t)];
    const kind = hit.player ? 1 : hit.t < w.range - 0.01 ? 2 : 0;
    this.io.to(this.channel).except(p.socketId).emit('shot', { id: p.id, e: end, h: kind });

    if (hit.player && now >= hit.player.protectedUntil) {
      this.damage(p, hit.player, Math.round(w.damage * (hit.head ? w.headMult : 1)), hit.head, now);
    }
    this.sendAmmo(p, now);
    if (p.ammo === 0) this.startReload(p, now);
  }

  handleReload(p) {
    if (this.state === 'playing') this.startReload(p, Date.now());
  }

  startReload(p, now) {
    if (!p.alive || now < p.reloadingUntil || p.ammo >= p.weapon.mag) return;
    p.reloadingUntil = now + p.weapon.reloadMs;
    this.sendAmmo(p, now);
  }

  sendAmmo(p, now) {
    this.toPlayer(p, 'ammo', { a: p.ammo, r: Math.max(0, p.reloadingUntil - now) });
  }

  damage(att, vic, dmg, head, now) {
    vic.hp = Math.max(0, vic.hp - dmg);
    this.toPlayer(att, 'hit', { d: dmg, h: head ? 1 : 0, k: vic.hp <= 0 ? 1 : 0 });
    this.toPlayer(vic, 'damaged', { hp: vic.hp, f: [r2(att.state.x), r2(att.state.z)] });
    if (vic.hp <= 0) this.kill(att, vic, head, now);
  }

  kill(att, vic, head, now) {
    vic.alive = false;
    vic.deaths++;
    vic.respawnAt = now + MATCH.respawnMs;
    vic.queue.length = 0;
    vic.history.length = 0;
    vic.reloadingUntil = 0;
    if (att !== vic) att.kills++;
    this.io.to(this.channel).emit('kill', {
      k: att.id, kn: att.name, v: vic.id, vn: vic.name, w: att.weapon.name, hs: head ? 1 : 0,
    });
    this.toPlayer(vic, 'died', { by: att.id, bn: att.name, ms: MATCH.respawnMs });
    this.broadcastScores();
    if (att.kills >= MATCH.killLimit) this.endMatch(now, att);
  }

  // ---- match ----
  sorted() {
    return [...this.players.values()]
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
      .map((p) => ({ id: p.id, n: p.name, k: p.kills, d: p.deaths }));
  }

  endMatch(now, winner) {
    if (this.state !== 'playing') return;
    this.state = 'over';
    this.restartAt = now + MATCH.restartMs;
    const board = this.sorted();
    const w = winner
      ? { id: winner.id, n: winner.name, k: winner.kills }
      : board[0] ? { id: board[0].id, n: board[0].n, k: board[0].k } : null;
    this.io.to(this.channel).emit('match', { s: 'over', w, board, restartIn: MATCH.restartMs });
    this.broadcastLobby();
  }

  startMatch(now) {
    this.state = 'playing';
    this.matchEndsAt = now + MATCH.timeLimitMs;
    for (const p of this.players.values()) { p.kills = 0; p.deaths = 0; }
    for (const p of this.players.values()) this.respawn(p, now);
    this.io.to(this.channel).emit('match', { s: 'playing', tl: MATCH.timeLimitMs });
    this.broadcastScores();
    this.broadcastLobby();
  }

  // ---- broadcast ----
  scoreboard() { return this.sorted(); }
  broadcastScores() { this.io.to(this.channel).emit('scores', this.scoreboard()); }
  lobbyInfo() {
    return {
      code: this.code,
      count: this.players.size,
      max: MATCH.maxPlayers,
      state: this.state,
      tl: Math.max(0, this.matchEndsAt - Date.now()),
      killLimit: MATCH.killLimit,
      names: [...this.players.values()].map((p) => ({ n: p.name, k: p.kills })),
    };
  }
  broadcastLobby() { this.io.to(this.channel).emit('lobby', this.lobbyInfo()); }

  snapshot(now) {
    const arr = [];
    for (const p of this.players.values()) {
      const s = p.state;
      arr.push({
        i: p.id,
        x: r3(s.x), y: r3(s.y), z: r3(s.z),
        vx: r2(s.vx), vy: r2(s.vy), vz: r2(s.vz),
        yaw: r3(s.yaw), pitch: r3(s.pitch),
        hp: p.hp, a: p.alive ? 1 : 0, g: s.onGround ? 1 : 0,
        sq: p.seq, pr: now < p.protectedUntil ? 1 : 0,
      });
    }
    this.io.to(this.channel).volatile.emit('snap', {
      t: now,
      m: { s: this.state, tl: Math.max(0, this.matchEndsAt - now) },
      p: arr,
    });
  }
}
