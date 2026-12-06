import { randomUUID } from 'node:crypto';
import { TICK_RATE, DT, SNAPSHOT_RATE, MATCH, PLAYER, MAX_NAME, PACK, REGEN } from '../../client/shared/constants.js';
import { stepPlayer, createState, eyeOf } from '../../client/shared/movement.js';
import { WEAPONS, WEAPON_ORDER } from '../../client/shared/weapons.js';
import { HEALTH_PACKS } from '../../client/shared/map.js';
import { VOICE_LINES } from '../../client/shared/chat.js';
import { Player } from './Player.js';
import { SpawnManager } from './SpawnManager.js';
import { hitscan } from './hitscan.js';
import { clamp, num, r2, r3 } from '../util.js';

// One authoritative deathmatch room. All damage, health, kills, deaths, ammo, pickups and
// respawns are decided here; clients only send inputs and "fire"/"switch"/"reload" requests.
export class GameRoom {
  constructor(io, code, mode = 'ffa', accounts = null) {
    this.io = io;
    this.accounts = accounts;
    this.mode = mode; // 'ffa' | 'tdm'
    this.teamKills = [0, 0];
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
    this.packs = HEALTH_PACKS.map(() => ({ active: true, at: 0 }));
  }

  rec(p, field) { if (this.accounts && p.userLower) this.accounts.bump(p.userLower, field); }

  // ---- loop ----
  start() {
    this.lastTick = Date.now();
    this.timer = setInterval(() => this.loop(), 4);
  }
  stop() {
    clearInterval(this.timer);
    for (const p of this.players.values()) clearTimeout(p.awayTimer);
  }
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

    for (const pk of this.packs) if (!pk.active && now >= pk.at) pk.active = true;

    for (const p of this.players.values()) {
      if (p.away) { p.queue.length = 0; continue; }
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
          // health regeneration after a few seconds without damage
          if (p.hp < PLAYER.maxHealth && now - p.lastDamageAt > REGEN.delayMs) {
            p.hp = Math.min(PLAYER.maxHealth, p.hp + REGEN.perSec * DT);
          }
          // health pack pickup
          if (p.hp < PLAYER.maxHealth) {
            for (let i = 0; i < HEALTH_PACKS.length; i++) {
              const pk = this.packs[i];
              if (!pk.active) continue;
              const [px, pz] = HEALTH_PACKS[i];
              if (Math.abs(p.state.x - px) < PACK.radius && Math.abs(p.state.z - pz) < PACK.radius && p.state.y < 1.3) {
                p.hp = Math.min(PLAYER.maxHealth, p.hp + PACK.heal);
                pk.active = false;
                pk.at = now + PACK.respawnMs;
                this.toPlayer(p, 'healed', { hp: Math.ceil(p.hp), i });
                break;
              }
            }
          }
        } else p.queue.length = 0;
        p.history.push({ t: now, x: p.state.x, y: p.state.y, z: p.state.z, c: p.state.stance, yw: p.state.yaw });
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

  assignTeam(pref) {
    const c = [0, 0];
    for (const p of this.players.values()) if (p.team >= 0) c[p.team]++;
    if ((pref === 0 || pref === 1) && c[pref] <= c[1 - pref]) return pref; // keep teams balanced (max diff 1)
    if (c[0] === c[1]) return Math.random() < 0.5 ? 0 : 1;
    return c[0] < c[1] ? 0 : 1;
  }

  addPlayer(socketId, name, prefTeam) {
    const now = Date.now();
    if (this.players.size === 0) {
      this.state = 'playing';
      this.matchEndsAt = now + MATCH.timeLimitMs;
      this.packs.forEach((pk) => { pk.active = true; });
      this.teamKills = [0, 0];
    }
    const team = this.mode === 'tdm' ? this.assignTeam(prefTeam) : -1;
    const p = new Player(randomUUID().slice(0, 8), socketId, this.uniqueName(name), team >= 0 ? team : this.colorCounter++ % 8);
    p.team = team;
    this.players.set(p.id, p);
    this.respawn(p, now, true);
    return p;
  }

  removePlayer(p) {
    clearTimeout(p.awayTimer);
    if (!this.players.delete(p.id)) return;
    this.io.to(this.channel).emit('playerLeft', { id: p.id, name: p.name });
    this.broadcastScores();
    this.broadcastLobby();
  }

  // Socket dropped: keep the player (invulnerable, frozen) so the client can resume.
  markAway(p) {
    if (!this.players.has(p.id)) return;
    p.away = true;
    p.socketId = null;
    p.queue.length = 0;
    p.protectedUntil = Number.MAX_SAFE_INTEGER;
    clearTimeout(p.awayTimer);
    p.awayTimer = setTimeout(() => this.removePlayer(p), MATCH.awayMs);
  }
  resume(p, socketId, now) {
    clearTimeout(p.awayTimer);
    p.away = false;
    p.socketId = socketId;
    p.protectedUntil = now + MATCH.protectMs;
    p.queue.length = 0;
    p.bank = 5;
    p.lastQueuedSeq = 0;
  }
  hasAway() {
    for (const p of this.players.values()) if (p.away) return true;
    return false;
  }

  respawn(p, now, silent = false) {
    const sp = this.spawns.pick(this.players, p, now);
    p.state = createState(sp.x, sp.y, sp.z, sp.yaw, 0);
    p.hp = PLAYER.maxHealth;
    p.alive = true;
    for (const w of Object.values(WEAPONS)) p.mags[w.id] = w.mag;
    p.ammo = p.mags[p.weapon.id];
    p.reloadingUntil = 0;
    p.respawnAt = 0;
    p.lastDamageAt = 0;
    p.protectedUntil = now + MATCH.protectMs;
    p.queue.length = 0;
    p.bank = 5;
    p.history.length = 0;
    if (!silent) {
      this.toPlayer(p, 'respawn', { x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, hp: p.hp, ammo: p.ammo, mags: p.mags, weapon: p.weapon.id });
    }
    return sp;
  }

  toPlayer(p, evt, data) {
    if (p.socketId) this.io.to(p.socketId).emit(evt, data);
  }

  // ---- combat ----
  handleShoot(p, data) {
    const now = Date.now();
    if (this.state !== 'playing' || !p.alive || p.away || now < p.reloadingUntil) return;
    const w = p.weapon;
    if (p.ammo <= 0) { this.startReload(p, now); return; }
    if (now < p.nextFireAt - 20) return;
    p.nextFireAt = Math.max(p.nextFireAt, now - 30) + 60000 / w.rpm;
    p.ammo--;

    const st = p.state;
    const speed = Math.hypot(st.vx, st.vz);
    const spread = ((w.spreadBase + (speed > 0.5 ? w.spreadMove : 0) + (st.onGround ? 0 : w.spreadAir)) * (st.stance === 1 ? 0.6 : st.stance === 2 ? 0.4 : 1) * (data.ads ? w.adsSpread : 1) * Math.PI) / 180;
    const baseYaw = num(data.yaw, st.yaw);
    const basePitch = clamp(num(data.pitch, st.pitch), -1.55, 1.55);
    const eye = eyeOf(st);
    const o = [eye.x, eye.y, eye.z];
    const T = clamp(num(data.t, now - 100), now - 350, now);

    const ends = [];
    const kinds = [];
    const hits = new Map();
    for (let i = 0; i < w.pellets; i++) {
      const yaw = baseYaw + (Math.random() - 0.5) * spread;
      const pitch = clamp(basePitch + (Math.random() - 0.5) * spread, -1.55, 1.55);
      const cp = Math.cos(pitch);
      const d = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
      const hit = hitscan(o, d, p, this.players, T, w.range);
      ends.push([r2(o[0] + d[0] * hit.t), r2(o[1] + d[1] * hit.t), r2(o[2] + d[2] * hit.t)]);
      if (hit.player) {
        kinds.push(1);
        const e = hits.get(hit.player) || { dmg: 0, head: false };
        e.dmg += w.damage * (hit.head ? w.headMult : 1);
        e.head = e.head || hit.head;
        hits.set(hit.player, e);
      } else kinds.push(hit.t < w.range - 0.01 ? 2 : 0);
    }
    this.io.to(this.channel).except(p.socketId).emit('shot', { id: p.id, w: w.id, es: ends, ks: kinds });

    for (const [vic, info] of hits) {
      if (now >= vic.protectedUntil && vic.alive) this.damage(p, vic, Math.round(info.dmg), info.head, now);
    }
    this.sendAmmo(p, now);
    if (p.ammo === 0) this.startReload(p, now);
  }

  handleChat(p, data) {
    let text;
    let voice = 0;
    if (Number.isInteger(data.v) && VOICE_LINES[data.v]) { text = VOICE_LINES[data.v]; voice = 1; }
    else {
      text = String(data.m ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 100);
      if (!text) return;
    }
    const team = !!data.team && this.mode === 'tdm' && p.team >= 0;
    const msg = { id: p.id, n: p.name, t: p.team, m: text, tm: team ? 1 : 0, v: voice };
    if (team) { for (const q of this.players.values()) if (q.team === p.team && !q.away) this.toPlayer(q, 'chat', msg); }
    else this.io.to(this.channel).emit('chat', msg);
  }

  handleSwitch(p, id) {
    const w = WEAPONS[id];
    const now = Date.now();
    if (!w || this.state !== 'playing' || !p.alive || p.away || w === p.weapon) return;
    p.mags[p.weapon.id] = p.ammo;
    p.weapon = w;
    p.ammo = p.mags[w.id];
    p.reloadingUntil = 0;
    p.nextFireAt = now + w.switchMs;
    this.sendAmmo(p, now);
  }

  handleReload(p) {
    if (this.state === 'playing' && !p.away) this.startReload(p, Date.now());
  }

  startReload(p, now) {
    if (!p.alive || now < p.reloadingUntil || p.ammo >= p.weapon.mag) return;
    p.reloadingUntil = now + p.weapon.reloadMs;
    this.sendAmmo(p, now);
  }

  sendAmmo(p, now) {
    this.toPlayer(p, 'ammo', { w: p.weapon.id, a: p.ammo, r: Math.max(0, p.reloadingUntil - now) });
  }

  damage(att, vic, dmg, head, now) {
    vic.hp = Math.max(0, vic.hp - dmg);
    vic.lastDamageAt = now;
    this.toPlayer(att, 'hit', { d: dmg, h: head ? 1 : 0, k: vic.hp <= 0 ? 1 : 0 });
    this.toPlayer(vic, 'damaged', { hp: Math.ceil(vic.hp), f: [r2(att.state.x), r2(att.state.z)] });
    if (vic.hp <= 0) this.kill(att, vic, head, now);
  }

  kill(att, vic, head, now) {
    vic.alive = false;
    vic.deaths++;
    vic.respawnAt = now + MATCH.respawnMs;
    vic.queue.length = 0;
    vic.history.length = 0;
    vic.reloadingUntil = 0;
    if (att !== vic) { att.kills++; this.rec(att, 'kills'); if (head) this.rec(att, 'headshots'); }
    this.rec(vic, 'deaths');
    if (this.mode === 'tdm' && att !== vic && att.team >= 0) this.teamKills[att.team]++;
    this.io.to(this.channel).emit('kill', {
      k: att.id, kn: att.name, kt: att.team, v: vic.id, vn: vic.name, vt: vic.team, w: att.weapon.tag, hs: head ? 1 : 0,
    });
    this.toPlayer(vic, 'died', { by: att.id, bn: att.name, ms: MATCH.respawnMs });
    this.broadcastScores();
    if (this.mode === 'tdm') { if (this.teamKills[att.team] >= MATCH.teamKillLimit) this.endMatch(now); }
    else if (att.kills >= MATCH.killLimit) this.endMatch(now, att);
  }

  // ---- match ----
  sorted() {
    return [...this.players.values()]
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
      .map((p) => ({ id: p.id, n: p.name, t: p.team, k: p.kills, d: p.deaths }));
  }

  endMatch(now, winner) {
    if (this.state !== 'playing') return;
    this.state = 'over';
    this.restartAt = now + MATCH.restartMs;
    const board = this.sorted();
    let w;
    if (this.mode === 'tdm') {
      const [r, b] = this.teamKills;
      w = r === b ? { n: 'DRAW', k: r, team: -1 } : { n: r > b ? 'RED TEAM' : 'BLUE TEAM', k: Math.max(r, b), team: r > b ? 0 : 1 };
    } else {
      w = winner
        ? { id: winner.id, n: winner.name, k: winner.kills }
        : board[0] ? { id: board[0].id, n: board[0].n, k: board[0].k } : null;
    }
    for (const p of this.players.values()) {
      this.rec(p, 'matches');
      const won = this.mode === 'tdm' ? w.team >= 0 && p.team === w.team : w && w.id === p.id;
      if (won) this.rec(p, 'wins');
    }
    this.io.to(this.channel).emit('match', { s: 'over', w, board, tk: this.teamKills, mode: this.mode, restartIn: MATCH.restartMs });
    this.broadcastLobby();
  }

  startMatch(now) {
    this.state = 'playing';
    this.matchEndsAt = now + MATCH.timeLimitMs;
    this.packs.forEach((pk) => { pk.active = true; });
    this.teamKills = [0, 0];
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
      mode: this.mode,
      killLimit: this.mode === 'tdm' ? MATCH.teamKillLimit : MATCH.killLimit,
      tk: this.teamKills,
      names: [...this.players.values()].map((p) => ({ n: p.name, k: p.kills, t: p.team })),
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
        hp: Math.ceil(p.hp), a: p.alive ? 1 : 0, g: s.onGround ? 1 : 0,
        sq: p.seq, pr: now < p.protectedUntil ? 1 : 0,
        w: WEAPON_ORDER.indexOf(p.weapon.id),
        c: s.stance, sl: r2(s.slide), sd: r2(s.slideCd), sx: r2(s.sx), sz: r2(s.sz), tm: p.team,
      });
    }
    let pk = 0;
    this.packs.forEach((x, i) => { if (x.active) pk |= 1 << i; });
    this.io.to(this.channel).volatile.emit('snap', {
      t: now,
      m: { s: this.state, tl: Math.max(0, this.matchEndsAt - now) },
      pk,
      tk: this.teamKills,
      p: arr,
    });
  }
}
