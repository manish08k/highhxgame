import { BattleInventory } from './BattleInventory.js';
import { BattleVehicles } from './BattleVehicles.js';
import { weaponFor } from '../../client/shared/expansion.js';
import { normalizeCosmetics, OUTFITS, GUN_SKINS, CHUTES, BACKPACKS, HEADWEAR } from '../../client/shared/cosmetics.js';
import { randomUUID } from 'node:crypto';
import { TICK_RATE, DT, SNAPSHOT_RATE, MATCH, PLAYER, MAX_NAME, PACK, REGEN } from '../../client/shared/constants.js';
import { stepPlayer, createState, eyeOf } from '../../client/shared/movement.js';
import { WEAPONS, WEAPON_ORDER } from '../../client/shared/weapons.js';
import { MAPS, MAP_IDS, STD_MAP_IDS, rayWorld, groundAt, nearbyBoxes } from '../../client/shared/maps.js';
import { VOICE_LINES } from '../../client/shared/chat.js';
import { Player } from './Player.js';
import { SpawnManager } from './SpawnManager.js';
import { hitscan } from './hitscan.js';
import { Bot } from './Bot.js';
import { Zone } from './Zone.js';
const WARMUP_MS = 40000;
import { clamp, num, r2, r3 } from '../util.js';

const BOT_NAMES = ['Viper', 'Reaper', 'Ghost', 'Falcon', 'Rook', 'Nova', 'Blaze', 'Echo', 'Raven', 'Titan'];
const BAD_WORDS = /\b(fuck\w*|shit\w*|bitch\w*|asshole\w*|bastard\w*|cunt\w*|dick\w*|whore\w*|slut\w*)\b/gi;
const NADE = { radius: 6, damage: 120, fuse: 2.4, gravity: 18, r: 0.12 };

const clampInt = (v, a, b, d) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? clamp(n, a, b) : d; };

// Validates room options coming from the client.
export function normalizeRules(o = {}) {
  const mode = o.mode === 'tdm' ? 'tdm' : o.mode === 'br' ? 'br' : 'ffa';
  let map = o.map;
  if (map === 'random') map = STD_MAP_IDS[Math.floor(Math.random() * STD_MAP_IDS.length)];
  if (!MAPS[map] || MAPS[map].big) map = 'yard';
  if (mode === 'br') map = 'island';
  const cap = mode === 'br' ? 50 : MATCH.maxPlayers;
  const maxPlayers = clampInt(o.maxPlayers, 2, cap, cap);
  return {
    mode, map, maxPlayers, squad: mode==='br'&&[2,4].includes(Number(o.squad))?Number(o.squad):1, public: o.public===true,
    killLimit: clampInt(o.killLimit, 5, 100, mode === 'tdm' ? MATCH.teamKillLimit : MATCH.killLimit),
    timeLimitMs: mode === 'br' ? 16 * 60000 : clampInt(o.timeMin, 2, 30, MATCH.timeLimitMs / 60000) * 60000,
    bots: clampInt(o.bots, 0, Math.min(mode === 'br' ? 49 : 8, maxPlayers - 1), 0),
  };
}

// One authoritative room. All damage, health, kills, deaths, ammo, grenades, pickups and
// respawns are decided here; clients only send inputs and fire/switch/reload/grenade requests.
export class GameRoom {
  constructor(io, code, rules = normalizeRules(), accounts = null) {
    this.io = io;
    this.accounts = accounts;
    this.code = code;
    this.channel = `room:${code}`;
    this.rules = rules;
    this.mode = rules.mode;
    this.map = MAPS[rules.map];
    this.teamKills = [0, 0];
    this.players = new Map();
    this.spawns = new SpawnManager();
    this.zone = rules.mode === 'br' ? new Zone(this.map.half) : null;
    this.state = rules.mode === 'br' ? 'warmup' : 'playing';
    this.startAt = Date.now() + WARMUP_MS;
    this.matchEndsAt = Date.now() + rules.timeLimitMs;
    this.restartAt = 0;
    this.lastSnapAt = 0;
    this.acc = 0;
    this.lastTick = Date.now();
    this.colorCounter = 0;
    this.timer = null;
    this.packs = this.map.packs.map(() => ({ active: true, at: 0 }));
    this.loot = (this.map.loot||[]).map(()=>true);
    this.grenades = [];
    this.gear=this.mode==='br'?new BattleInventory(this):null;this.transport=this.mode==='br'?new BattleVehicles(this):null;
    this.gid = 0;
    this.votes = new Map();
    this.kicked = new Map(); // ip -> banned until
    for (let i = 0; i < rules.bots; i++) this.addBot();
  }

  rec(p, field, n = 1) { if (this.accounts && p.userLower) this.accounts.bump(p.userLower, field, n); }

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
    if (this.state === 'warmup') { if (this.hasHumans() && now >= this.startAt) this.beginBR(now); }
    else if (this.state === 'playing' && now >= this.matchEndsAt) this.endMatch(now);
    else if (this.state === 'over' && now >= this.restartAt) this.startMatch(now);
    if (this.zone && this.state === 'playing') { this.zone.update(now); if(this.zone.stage==='final'&&now>=this.zone.until)this.zone.r=0; }
    const live = this.state === 'playing' || this.state === 'warmup';

    for (const pk of this.packs) if (!pk.active && now >= pk.at) pk.active = true;
    const humans = this.hasHumans();

    for (const p of this.players.values()) {
      if (p.away) { p.queue.length = 0; if(this.mode==='br'&&this.state==='playing'&&p.alive&&this.zone.active&&!this.zone.contains(p.state.x,p.state.z)){p.hp=Math.max(0,p.hp-this.zone.dps()*DT);if(!p.hp)this.kill(p,p,false,now,'ZONE');} continue; }
      if (p.bot && humans && p.alive) p.brain.think(now);
      if (p.reloadingUntil && now >= p.reloadingUntil) {
        if(this.gear){const reserve=p.inventory.ammo[p.weapon.id];const n=Math.min(reserve,p.weapon.mag-p.ammo);p.ammo+=n;p.inventory.ammo[p.weapon.id]-=n;this.gear.sync(p);}
        else p.ammo = p.weapon.mag;
        p.reloadingUntil = 0;
        this.sendAmmo(p, now);
      }
      if (p.alive) {
        if (live && this.state!=='over') {
          p.bank = Math.min(5, p.bank + 1);
          let n = 0;
          while (p.queue.length && p.bank >= 1 && n < 3) {
            const inp = p.queue.shift();
            if(p.downed){inp.z=1;inp.s=0;inp.j=0;}stepPlayer(p.state, inp, DT, this.map);
            this.transport?.update(p);
            p.seq = inp.seq;
            p.bank -= 1;
            n++;
          }
          const z = this.zone;
          const outside = z && this.state === 'playing' && z.active && !z.contains(p.state.x, p.state.z);
          if (outside) {
            p.hp = Math.max(0, p.hp - z.dps() * DT);
            p.lastDamageAt = now;
            if (p.hp <= 0) { this.kill(p, p, false, now, 'ZONE'); continue; }
          } else if (this.mode!=='br' && p.hp < PLAYER.maxHealth && now - p.lastDamageAt > REGEN.delayMs) {
            p.hp = Math.min(PLAYER.maxHealth, p.hp + REGEN.perSec * DT);
          }
          if (p.state.drop && n===0) stepPlayer(p.state,{yaw:p.state.yaw,pitch:p.state.pitch},DT,this.map);
          if(this.mode==='br'&&!p.state.drop&&this.state==='playing'){if(p.bot)this.gear.botLoot(p,now);if(p.downed&&now>=p.bleedUntil){this.kill(p,p,false,now,'BLEED');continue;}}
          else if (this.mode!=='br' && p.hp < PLAYER.maxHealth) this.tryPickup(p,now);
        } else p.queue.length = 0;
        p.history.push({ t: now, x: p.state.x, y: p.state.y, z: p.state.z, c: p.state.stance, yw: p.state.yaw });
        while (p.history.length && p.history[0].t < now - 1000) p.history.shift();
      } else {
        p.queue.length = 0;
        if (this.state === 'playing' && p.respawnAt && now >= p.respawnAt) this.respawn(p, now);
      }
    }

    if(this.state==='playing'){this.stepGrenades(now);this.gear?.tick(now);if(this.mode==='br'&&this.brField>1&&this.brGroups>1&&this.remainingGroups()<=1)this.endMatch(now);}

    if (now - this.lastSnapAt >= 1000 / SNAPSHOT_RATE - 2) {
      this.lastSnapAt = now;
      if (this.players.size) this.snapshot(now);
    }
  }

  aliveCount() { let n = 0; for (const p of this.players.values()) if (p.alive && !p.spectator) n++; return n; }
  remainingGroups(){return this.rules.squad>1?new Set([...this.players.values()].filter(p=>p.alive&&!p.spectator).map(p=>p.team)).size:this.aliveCount();}
  assignSquad(){const counts=new Map();for(const p of this.players.values())if(p.team>=0)counts.set(p.team,(counts.get(p.team)||0)+1);for(let i=0;i<this.rules.maxPlayers;i++)if((counts.get(i)||0)<this.rules.squad)return i;return 0;}
  interact(p,d){if(!d||typeof d!=='object'||!this.gear)return;
    if(d.action==='pickup')this.gear.pickup(p,d.id);
    else if(d.action==='use')this.gear.use(p,d.kind);
    else if(d.action==='drop')this.gear.drop(p,d.kind,d.key);
    else if(d.action==='vehicle')this.transport.enter(p,d.id);
    else if(d.action==='revive'&&this.state==='playing'&&p.alive&&!p.downed&&!p.away&&!p.vehicle&&!p.state.drop&&this.rules.squad>1){
      const q=this.players.get(String(d.id));if(q&&q!==p&&q.alive&&q.downed&&q.team===p.team&&Math.hypot(q.state.x-p.state.x,q.state.z-p.state.z)<2.5&&Math.abs(q.state.y-p.state.y)<1.5){q.downed=false;q.hp=35;q.bleedUntil=0;this.toPlayer(q,'revived',{hp:35});this.sys(p,'Teammate revived');}
    }
    else if(d.action==='marker'&&p.alive&&p.team>=0&&Number.isFinite(d.x)&&Number.isFinite(d.z)&&Math.abs(d.x)<=this.map.half&&Math.abs(d.z)<=this.map.half){for(const q of this.players.values())if(q.team===p.team&&!q.bot)this.toPlayer(q,'teamMarker',{id:p.id,name:p.name,x:d.x,z:d.z});}
  }
  timeLeft(now = Date.now()) { return Math.max(0, (this.state === 'warmup' ? this.startAt : this.matchEndsAt) - now); }

  beginBR(now) {
    this.state = 'playing';
    this.matchEndsAt = now + this.rules.timeLimitMs;
    this.zone.reset();
    this.zone.start(now);this.gear.reset();this.transport.reset();
    const anchors=new Map();
    for(const p of this.players.values())if(p.alive){
      const a=this.rules.squad>1?anchors.get(p.team):null;
      const override=a?{x:a.x+Math.cos(a.n*2)*8,z:a.z+Math.sin(a.n*2)*8,yaw:a.yaw}:null;
      if(override){override.y=groundAt(this.map,override.x,override.z);a.n++;}
      const sp=this.respawn(p,now,false,true,override);if(this.rules.squad>1&&!a)anchors.set(p.team,{...sp,n:1});
      p.protectedUntil=now+16000;
    }
    this.brField=this.aliveCount();this.brGroups=this.remainingGroups();
    this.io.to(this.channel).emit('match', { s: 'playing', tl: this.rules.timeLimitMs, map: this.map.id });
    this.broadcastLobby();
  }

  tryLoot(p,now) {
    for(let i=0;i<this.loot.length;i++){if(!this.loot[i])continue; const [x,z,id]=this.map.loot[i];if(Math.hypot(x-p.state.x,z-p.state.z)>2.5||Math.abs(p.state.y-groundAt(this.map,x,z))>2)continue;
      const bit=1<<WEAPON_ORDER.indexOf(id);if(p.unlocked&bit)continue; this.loot[i]=false;p.unlocked|=bit;p.mags[id]=WEAPONS[id].mag;this.toPlayer(p,'loot',{id,unlocked:p.unlocked});break;
    }
  }

  tryPickup(p, now) {
    const list = this.map.packs;
    for (let i = 0; i < list.length; i++) {
      const pk = this.packs[i];
      if (!pk.active) continue;
      const [px, pz] = list[i];
      if (Math.abs(p.state.x - px) < (this.mode==='br'?2.5:PACK.radius) && Math.abs(p.state.z - pz) < (this.mode==='br'?2.5:PACK.radius) && Math.abs(p.state.y-groundAt(this.map,px,pz)) < 1.3 && (p.hp<PLAYER.maxHealth||(this.mode==='br'&&p.armor<50))) {
        p.hp = Math.min(PLAYER.maxHealth, p.hp + PACK.heal);
        pk.active = false;
        pk.at = this.mode==='br'?Infinity:now + PACK.respawnMs;
        if(this.mode==='br')p.armor=Math.min(50,p.armor+35);
        this.toPlayer(p, 'healed', { hp: Math.ceil(p.hp), i });
        break;
      }
    }
  }

  // ---- players ----
  hasHumans() { for (const p of this.players.values()) if (!p.bot && !p.away) return true; return false; }
  humanCount() { let n = 0; for (const p of this.players.values()) if (!p.bot) n++; return n; }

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

  hasSlot() {
    if (this.players.size < this.rules.maxPlayers) return true;
    for (const p of this.players.values()) if (p.bot && (this.mode!=='br'||this.state==='warmup'||!p.alive)) return true;
    return false;
  }

  resetMatchState(now) {
    this.state = this.mode === 'br' ? 'warmup' : 'playing';
    this.startAt = now + WARMUP_MS;
    if (this.zone) this.zone.reset();
    this.matchEndsAt = now + this.rules.timeLimitMs;
    this.packs.forEach((pk) => { pk.active = true; });
    this.teamKills = [0, 0];
    this.grenades.length = 0;
    this.loot.fill(true);
    for (const p of this.players.values()) { p.kills = 0; p.deaths = 0; p.streak = 0; p.spectator = false; p.eliminated = false; p.place = 0; p.diedAt=0; p.boostUntil=0; this.respawn(p, now, false); }
  }

  addPlayer(socketId, name, prefTeam, skin) {
    const now = Date.now();
    if (this.players.size >= this.rules.maxPlayers) {
      const bot = [...this.players.values()].find((p) => p.bot && (this.mode!=='br'||this.state==='warmup'||!p.alive));
      if (bot) this.removePlayer(bot); // humans take a bot's slot
    }
    if (!this.humanCount()) this.resetMatchState(now); // a room with only bots starts fresh when the first player arrives
    const team = this.mode === 'tdm' ? this.assignTeam(prefTeam) : this.rules.squad>1?this.assignSquad():-1;
    const sk = normalizeCosmetics(skin);
    const p = new Player(randomUUID().slice(0, 8), socketId, this.uniqueName(name), team>=0?team%8:sk.c);
    p.team = team;
    p.skin = sk;
    this.players.set(p.id, p);
    if (this.mode === 'br' && this.state !== 'warmup') {
      this.gear.start(p);
      p.alive = false; p.spectator = true; p.eliminated = true; p.respawnAt = 0; // joined too late: watch the match
      p.state = createState(this.zone.cx, groundAt(this.map,this.zone.cx,this.zone.cz), this.zone.cz, 0, 0);
    } else this.respawn(p, now, true);
    if (this.mode === 'br' && this.state === 'warmup' && this.players.size >= this.rules.maxPlayers) this.startAt = Math.min(this.startAt, now + (this.humanCount()===this.rules.maxPlayers?5000:20000));
    this.ensureHost();
    return p;
  }

  addBot() {
    const now = Date.now();
    const base = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
    const team = this.mode === 'tdm' ? this.assignTeam(null) : this.rules.squad>1?this.assignSquad():-1;
    const random=items=>items[Math.floor(Math.random()*items.length)].id;
    const skin = normalizeCosmetics({c:Math.floor(Math.random()*8),h:Math.floor(Math.random()*HEADWEAR.length),outfit:random(OUTFITS),guns:Object.fromEntries(WEAPON_ORDER.map(w=>[w,random(GUN_SKINS)])),chute:random(CHUTES),backpack:random(BACKPACKS)});
    const p = new Player(randomUUID().slice(0, 8), null, this.uniqueName(`BOT_${base}`), team>=0?team%8:skin.c);
    p.team = team; p.skin = skin; p.bot = true;
    this.players.set(p.id, p);
    this.respawn(p, now, true);
    p.brain = new Bot(this, p);
    p.brain.yaw = p.state.yaw;
    this.io.to(this.channel).emit('playerJoined', p.pub());
    return p;
  }

  removePlayer(p) {
    clearTimeout(p.awayTimer);this.transport?.exit(p,true);
    if (!this.players.delete(p.id)) return;
    this.votes.delete(p.id);
    this.io.to(this.channel).emit('playerLeft', { id: p.id, name: p.name });
    this.ensureHost();
    this.broadcastScores();
    this.broadcastLobby();
  }

  ensureHost() {
    const humans = [...this.players.values()].filter((p) => !p.bot);
    if (humans.some((p) => p.isHost && !p.away)) return;
    humans.forEach((p) => { p.isHost = false; });
    const next = humans.find((p) => !p.away);
    if (next) { next.isHost = true; this.sys(next, 'You are the room host. Use /kick NAME to remove a player.'); }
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
    this.ensureHost();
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

  respawn(p, now, silent = false, drop = false, override=null) {
    const sp = override||this.spawns.pick(this.players, p, now, this.map);
    p.state = createState(sp.x, sp.y+(drop?(p.bot?60:115):0), sp.z, sp.yaw, 0);
    p.state.drop=drop;p.state.onGround=!drop;p.armor=0;p.unlocked=this.mode==='br'?2:15;p.nextFireAt=0;p.nextNadeAt=0;
    p.hp = PLAYER.maxHealth;
    p.alive = true;
    for (const w of Object.values(WEAPONS)) p.mags[w.id] = w.mag;
    if(this.mode==='br') p.weapon=WEAPONS.smg;
    else if (p.bot) p.weapon = WEAPONS[['ar', 'smg', 'sg'][Math.floor(Math.random() * 3)]];
    p.ammo = p.mags[p.weapon.id];
    p.grenades = 2;p.vehicle=null;p.downed=false;p.bleedUntil=0;if(this.gear)this.gear.start(p);
    p.reloadingUntil = 0;
    p.respawnAt = 0;
    p.lastDamageAt = 0;
    p.protectedUntil = now + MATCH.protectMs;
    p.queue.length = 0;
    p.bank = 5;
    p.history.length = 0;
    if (p.brain) { p.brain.yaw = sp.yaw; p.brain.pitch = 0; p.brain.target = null; p.brain.wp = null; }
    if (!silent || this.mode==='br'&&drop) {
      this.toPlayer(p, 'respawn', { x: sp.x, y: p.state.y, z: sp.z, yaw: sp.yaw, drop: !!drop, unlocked:p.unlocked, armor:p.armor, hp: p.hp, ammo: p.ammo, mags: p.mags, weapon: p.weapon.id, g: p.grenades, inventory:p.inventory, map: this.map.id });
    }
    return sp;
  }

  toPlayer(p, evt, data) {
    if (p.socketId) this.io.to(p.socketId).emit(evt, data);
  }
  sys(p, m) { this.toPlayer(p, 'sys', { m }); }

  // ---- combat ----
  handleShoot(p, data) {
    const now = Date.now();
    if (this.state !== 'playing' || !p.alive || p.away || p.state.drop || p.downed || p.vehicle || p.state.swim || p.state.climb || (this.gear&&!p.inventory.guns[p.weapon.id]) || now < p.reloadingUntil) return;
    const w = p.weapon;
    if (p.ammo <= 0) { this.startReload(p, now); return; }
    if (now < p.nextFireAt - 20) return;
    p.nextFireAt = Math.max(p.nextFireAt, now - 30) + 60000 / w.rpm;
    p.ammo--;

    const st = p.state;
    const speed = Math.hypot(st.vx, st.vz);
    const spread = ((w.spreadBase + (speed > 0.5 ? w.spreadMove : 0) + (st.onGround ? 0 : w.spreadAir)) * (st.stance === 1 ? 0.6 : st.stance === 2 ? 0.4 : 1) * (data.ads ? w.adsSpread*(p.inventory?.optics[w.id] ? .85 : 1) : 1) * Math.PI) / 180;
    const baseYaw = num(data.yaw, st.yaw);
    const basePitch = clamp(num(data.pitch, st.pitch), -1.55, 1.55);
    const eye = eyeOf(st);
    const o = [eye.x, eye.y, eye.z];
    const T = clamp(num(data.t, now - 100), now - 350, now);
    const boost = (now < p.boostUntil ? 1.3 : 1) * (p.bot && this.mode === 'br' ? 0.4 : 1); // BR bots hit softer so rounds last

    const ends = [];
    const kinds = [];
    const hits = new Map();
    for (let i = 0; i < w.pellets; i++) {
      const yaw = baseYaw + (Math.random() - 0.5) * spread;
      const pitch = clamp(basePitch + (Math.random() - 0.5) * spread, -1.55, 1.55);
      const cp = Math.cos(pitch);
      const d = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
      const hit = hitscan(o, d, p, this.players, T, w.range, this.map);
      ends.push([r2(o[0] + d[0] * hit.t), r2(o[1] + d[1] * hit.t), r2(o[2] + d[2] * hit.t)]);
      if (hit.player) {
        kinds.push(1);
        const e = hits.get(hit.player) || { dmg: 0, head: false };
        e.dmg += w.damage * (hit.head ? w.headMult : 1) * boost;
        e.head = e.head || hit.head;
        hits.set(hit.player, e);
      } else kinds.push(hit.t < w.range - 0.01 ? 2 : 0);
    }
    const event={id:p.id,w:w.id,es:ends,ks:kinds};
    if(this.mode==='br'){
      for(const h of this.players.values()) if(h!==p&&!h.bot&&!h.away&&h.socketId&&(!h.alive||Math.hypot(st.x-h.state.x,st.z-h.state.z)<320))this.toPlayer(h,'shot',event);
    }else{
      const op=this.io.to(this.channel);(p.socketId?op.except(p.socketId):op).emit('shot',event);
    }

    for (const [vic, info] of hits) {
      if (now >= vic.protectedUntil && vic.alive) this.damage(p, vic, Math.round(info.dmg), info.head, now);
    }
    this.sendAmmo(p, now);
    if (p.ammo === 0) this.startReload(p, now);
  }

  handleSwitch(p, id) {
    if(!WEAPON_ORDER.includes(id))return;
    const w = this.gear&&WEAPON_ORDER.includes(id)?weaponFor(p.inventory,id):WEAPONS[id];
    const now = Date.now();
    if (!w || (this.mode==='br' && !(p.unlocked&(1<<WEAPON_ORDER.indexOf(id)))) || this.state !== 'playing' || !p.alive || p.away || p.downed || p.vehicle || w === p.weapon) return;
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
    if (!p.alive || p.downed || p.vehicle || (this.gear&&(!p.inventory.guns[p.weapon.id]||!p.inventory.ammo[p.weapon.id])) || now < p.reloadingUntil || p.ammo >= p.weapon.mag) return;
    p.reloadingUntil = now + p.weapon.reloadMs;
    this.sendAmmo(p, now);
  }

  sendAmmo(p, now) {
    this.toPlayer(p, 'ammo', { w: p.weapon.id, a: p.ammo, r: Math.max(0, p.reloadingUntil - now), g: p.grenades, reserve:p.inventory?.ammo[p.weapon.id] });
  }

  // ---- grenades ----
  handleGrenade(p, data) {
    const now = Date.now();
    if (this.state !== 'playing' || !p.alive || p.away || p.state.drop || p.downed || p.vehicle || p.grenades <= 0 || now < p.nextNadeAt) return;
    const st = p.state;
    const yaw = num(data.yaw, st.yaw), pitch = clamp(num(data.pitch, st.pitch), -1.4, 1.4);
    const cp = Math.cos(pitch);
    const d = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
    const eye = eyeOf(st);
    p.grenades--;if(this.gear){p.inventory.frag--;this.gear.sync(p);}
    p.nextNadeAt = now + 900;
    this.grenades.push({
      id: ++this.gid, owner: p, t: 0,
      x: eye.x + d[0] * 0.5, y: eye.y + d[1] * 0.5 - 0.1, z: eye.z + d[2] * 0.5,
      vx: d[0] * 15 + st.vx * 0.5, vy: d[1] * 15 + 3, vz: d[2] * 15 + st.vz * 0.5,
    });
    this.sendAmmo(p, now);
  }

  gHit(g) {
    const r = NADE.r;
    for (const b of nearbyBoxes(this.map,g.x,g.z,r)) {
      if (g.x + r > b.minX && g.x - r < b.maxX && g.y + r > b.minY && g.y - r < b.maxY && g.z + r > b.minZ && g.z - r < b.maxZ) return b;
    }
    return null;
  }

  stepGrenades(now) {
    const r = NADE.r;
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.t += DT;
      g.vy -= NADE.gravity * DT;
      g.x += g.vx * DT; if (this.gHit(g)) { g.x -= g.vx * DT; g.vx *= -0.45; g.vz *= 0.8; }
      g.z += g.vz * DT; if (this.gHit(g)) { g.z -= g.vz * DT; g.vz *= -0.45; g.vx *= 0.8; }
      g.y += g.vy * DT;
      if (this.gHit(g)) { g.y -= g.vy * DT; g.vy *= -0.4; g.vx *= 0.9; g.vz *= 0.9; if (Math.abs(g.vy) < 1.2) g.vy = 0; }
      if (g.y <= groundAt(this.map,g.x,g.z)+r) {
        g.y = groundAt(this.map,g.x,g.z)+r;
        g.vy = Math.abs(g.vy) > 1.5 ? -g.vy * 0.4 : 0;
        g.vx *= 0.9; g.vz *= 0.9;
      }
      const lim = this.map.half - r;
      if (Math.abs(g.x) > lim) { g.x = Math.sign(g.x) * lim; g.vx *= -0.4; }
      if (Math.abs(g.z) > lim) { g.z = Math.sign(g.z) * lim; g.vz *= -0.4; }
      if (g.t >= NADE.fuse) { this.grenades.splice(i, 1); this.explode(g, now); }
    }
  }

  explode(g, now) {
    this.io.to(this.channel).emit('boom', { x: r2(g.x), y: r2(g.y), z: r2(g.z) });
    for (const v of this.players.values()) {
      if (!v.alive || v.away || now < v.protectedUntil) continue;
      if (this.mode === 'tdm' && v !== g.owner && v.team === g.owner.team) continue;
      const cy = v.state.y + (v.state.stance === 0 ? 0.9 : v.state.stance === 1 ? 0.6 : 0.3);
      const dx = v.state.x - g.x, dy = cy - g.y, dz = v.state.z - g.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > NADE.radius) continue;
      if (dist > 0.3 && rayWorld(this.map, g.x, g.y, g.z, dx / dist, dy / dist, dz / dist, dist) < dist - 0.2) continue; // cover blocks the blast
      const falloff = Math.pow(1 - dist / NADE.radius, 1.2);
      const dmg = Math.round(NADE.damage * falloff * (v === g.owner ? 0.5 : 1));
      if (dmg > 0) this.damage(g.owner, v, dmg, false, now, 'FRAG');
    }
  }

  damage(att, vic, dmg, head, now, tag) {
    if(this.state!=='playing'||!vic.alive||(att!==vic&&att.team>=0&&att.team===vic.team))return;
    if(this.mode==='br'){const absorbed=Math.min(vic.armor||0,Math.ceil(dmg*.45));vic.armor-=absorbed;dmg-=absorbed;}
    vic.hp = Math.max(0, vic.hp - dmg);
    vic.lastDamageAt = now;
    this.toPlayer(att, 'hit', { d: dmg, h: head ? 1 : 0, k: vic.hp <= 0 ? 1 : 0 });
    this.toPlayer(vic, 'damaged', { hp: Math.ceil(vic.hp), f: [r2(att.state.x), r2(att.state.z)] });
    if(vic.hp<=0){if(this.rules.squad>1&&!vic.downed&&att!==vic&&[...this.players.values()].some(q=>q!==vic&&q.team===vic.team&&q.alive&&!q.downed)){vic.downed=true;vic.hp=35;vic.bleedUntil=now+30000;this.transport?.exit(vic,true);this.toPlayer(vic,'downed',{ms:30000});}else this.kill(att,vic,head,now,tag);}
  }

  kill(att, vic, head, now, tag) {
    if(!vic.alive||this.state!=='playing')return;
    this.transport?.exit(vic,true);this.gear?.death(vic);vic.downed=false;
    vic.alive = false;
    vic.deaths++;
    vic.streak = 0;
    vic.respawnAt = now + MATCH.respawnMs;
    vic.queue.length = 0;
    vic.history.length = 0;
    vic.reloadingUntil = 0;
    if (att !== vic) {
      att.kills++; att.streak++;
      this.rec(att, 'kills'); if (head) this.rec(att, 'headshots');
    }
    this.rec(vic, 'deaths');
    if (this.mode === 'tdm' && att !== vic && att.team >= 0) this.teamKills[att.team]++;
    this.io.to(this.channel).emit('kill', {
      k: att.id, kn: att.name, kt: att.team, v: vic.id, vn: vic.name, vt: vic.team, w: tag || att.weapon.tag, hs: head ? 1 : 0,
    });
    if (this.mode === 'br') {
      vic.respawnAt = 0; vic.eliminated = true; vic.diedAt = now;
      vic.place = this.aliveCount() + 1;
      this.toPlayer(vic, 'elim', { place: vic.place, of: this.players.size });
    }
    this.toPlayer(vic, 'died', { by: att.id, bn: att.name, ms: this.mode === 'br' ? 0 : MATCH.respawnMs });
    if (att !== vic && this.mode!=='br') this.checkStreak(att, now);
    this.broadcastScores();
    if (this.mode === 'br') {
      if (this.remainingGroups() <= 1&&this.brGroups>1) this.endMatch(now, [...this.players.values()].find((q) => q.alive && !q.spectator) || null);
    } else if (this.mode === 'tdm') { if (att.team >= 0 && this.teamKills[att.team] >= this.rules.killLimit) this.endMatch(now); }
    else if (att.kills >= this.rules.killLimit) this.endMatch(now, att);
  }

  // 3 kills: UAV (radar shows enemies 15s) · 5: resupply (full health, ammo, 3 grenades) · 8: overdrive (+30% damage 15s)
  checkStreak(att, now) {
    const n = att.streak;
    if (n === 3) this.toPlayer(att, 'streak', { kind: 'uav', ms: 15000, n });
    else if (n === 5) {
      att.hp = PLAYER.maxHealth;
      for (const w of Object.values(WEAPONS)) att.mags[w.id] = w.mag;
      att.ammo = att.mags[att.weapon.id];
      att.reloadingUntil = 0;
      att.grenades = 3;
      this.toPlayer(att, 'streak', { kind: 'resupply', n });
      this.sendAmmo(att, now);
    } else if (n === 8) {
      att.boostUntil = now + 15000;
      this.toPlayer(att, 'streak', { kind: 'boost', ms: 15000, n });
    }
    if (n === 3 || n === 5 || n === 8 || (n > 8 && n % 5 === 0)) this.io.to(this.channel).emit('streakInfo', { n: att.name, k: n });
  }

  // ---- chat / moderation ----
  handleChat(p, data) {
    let text;
    let voice = 0;
    if (Number.isInteger(data.v) && VOICE_LINES[data.v]) { text = VOICE_LINES[data.v]; voice = 1; }
    else {
      text = String(data.m ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 100);
      text = text.replace(BAD_WORDS, (m) => '*'.repeat(m.length));
      if (!text) return;
    }
    const team = !!data.team && (this.mode === 'tdm'||this.rules.squad>1) && p.team >= 0;
    const msg = { id: p.id, n: p.name, t: p.team, m: text, tm: team ? 1 : 0, v: voice };
    if (team) { for (const q of this.players.values()) if (q.team === p.team && !q.away) this.toPlayer(q, 'chat', msg); }
    else this.io.to(this.channel).emit('chat', msg);
  }

  handleCmd(p, data) {
    const name = String(data.name || '').trim().toLowerCase();
    const target = [...this.players.values()].find((q) => !q.bot && q !== p && q.name.toLowerCase() === name);
    if (!target) return this.sys(p, 'Player not found.');
    if (data.c === 'report') {
      target.reports.add(p.id);
      this.sys(p, `Reported ${target.name}. Thank you.`);
      console.warn(`[report] ${p.name} reported ${target.name} in room ${this.code}`);
      const need = Math.max(2, Math.ceil((this.humanCount() - 1) / 2));
      if (target.reports.size >= need) this.kick(target, 'removed by player reports');
    } else if (data.c === 'kick') {
      if (!p.isHost) return this.sys(p, 'Only the room host can kick players.');
      this.kick(target, 'kicked by the host');
    }
  }

  kick(target, reason) {
    if (target.ip) this.kicked.set(target.ip, Date.now() + 5 * 60000);
    this.toPlayer(target, 'kicked', { reason });
    const s = target.socketId && this.io.sockets.sockets.get(target.socketId);
    if (s) { s.leave(this.channel); s.data.room = null; s.data.player = null; }
    this.removePlayer(target);
    this.io.to(this.channel).emit('sys', { m: `${target.name} was ${reason}.` });
  }
  isBanned(ip) {
    const until = this.kicked.get(ip);
    if (!until) return false;
    if (Date.now() > until) { this.kicked.delete(ip); return false; }
    return true;
  }

  // ---- map vote ----
  handleVote(p, mapId) {
    if (this.state !== 'over' || this.mode === 'br' || !STD_MAP_IDS.includes(mapId)) return;
    this.votes.set(p.id, mapId);
    this.io.to(this.channel).emit('votes', this.voteTally());
  }
  voteTally() {
    const t = Object.fromEntries(STD_MAP_IDS.map((m) => [m, 0]));
    for (const v of this.votes.values()) t[v]++;
    return t;
  }

  // ---- match ----
  sorted() {
    const br = this.mode === 'br';
    return [...this.players.values()]
      .sort((a, b) => (br ? (a.place || 0) - (b.place || 0) : 0) || b.kills - a.kills || a.deaths - b.deaths)
      .map((p) => ({ id: p.id, n: p.name, t: p.team, k: p.kills, d: p.deaths, pl: p.alive && !p.spectator ? 1 : p.place || 0 }));
  }

  endMatch(now, winner) {
    if (this.state !== 'playing') return;
    this.state = 'over';
    this.restartAt = now + MATCH.restartMs;
    this.votes.clear();
    const board = this.sorted();
    let w;
    if(this.mode==='br'){const q=winner||[...this.players.values()].filter(p=>p.alive&&!p.spectator).sort((a,b)=>b.hp-a.hp||b.kills-a.kills)[0];w=q?{id:q.id,n:this.rules.squad>1?'SQUAD '+(q.team+1):q.name,k:q.kills,team:q.team}:null;}
    else if (this.mode === 'tdm') {
      const [r, b] = this.teamKills;
      w = r === b ? { n: 'DRAW', k: r, team: -1 } : { n: r > b ? 'RED TEAM' : 'BLUE TEAM', k: Math.max(r, b), team: r > b ? 0 : 1 };
    } else {
      w = winner
        ? { id: winner.id, n: winner.name, k: winner.kills }
        : board[0] ? { id: board[0].id, n: board[0].n, k: board[0].k } : null;
    }
    for (const p of this.players.values()) {
      if (p.spectator) continue;
      this.rec(p, 'matches');
      const won = this.mode === 'tdm'||this.rules.squad>1 ? w&&w.team >= 0 && p.team === w.team : w && w.id === p.id;
      this.rec(p,'xp',100+p.kills*35+(won?200:0));
      if (won) this.rec(p, 'wins');
      if (this.mode === 'br') {
        const total = this.brField || this.players.size, place = won ? 1 : p.place || total;
        this.rec(p, 'rp', won ? 30 : Math.round(Math.max(0, total - place) / Math.max(1, total) * 15));
      }
    }
    this.io.to(this.channel).emit('match', { s: 'over', w, board, tk: this.teamKills, mode: this.mode, maps: this.mode === 'br' ? [] : STD_MAP_IDS, map: this.map.id, restartIn: MATCH.restartMs });
    this.broadcastLobby();
  }

  startMatch(now) {
    if (this.mode === 'br') {
      this.resetMatchState(now);
      this.io.to(this.channel).emit('match', { s: 'warmup', tl: WARMUP_MS, map: this.map.id });
      this.broadcastScores(); this.broadcastLobby(); return;
    }
    // apply the map vote (ties broken randomly); no votes = same map
    const tally = this.voteTally();
    const top = Math.max(...Object.values(tally));
    if (top > 0) {
      const winners = Object.keys(tally).filter((m) => tally[m] === top);
      const next = MAPS[winners[Math.floor(Math.random() * winners.length)]];
      if (next !== this.map) { this.map = next; this.packs = next.packs.map(() => ({ active: true, at: 0 })); }
    }
    this.votes.clear();
    this.state = 'playing';
    this.matchEndsAt = now + this.rules.timeLimitMs;
    this.packs.forEach((pk) => { pk.active = true; });
    this.teamKills = [0, 0];
    this.grenades.length = 0;
    for (const p of this.players.values()) { p.kills = 0; p.deaths = 0; p.streak = 0; p.boostUntil = 0; }
    for (const p of this.players.values()) this.respawn(p, now);
    this.io.to(this.channel).emit('match', { s: 'playing', tl: this.rules.timeLimitMs, map: this.map.id });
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
      max: this.rules.maxPlayers,
      state: this.state,
      tl: this.timeLeft(),
      mode: this.mode,
      alive: this.aliveCount(),
      map: this.map.id,
      mapName: this.map.name,
      killLimit: this.rules.killLimit,
      timeMin: Math.round(this.rules.timeLimitMs / 60000),
      bots: this.rules.bots, squad:this.rules.squad,
      tk: this.teamKills,
      names: [...this.players.values()].map((p) => ({ n: p.name, k: p.kills, t: p.team })),
    };
  }
  broadcastLobby() { this.io.to(this.channel).emit('lobby', this.lobbyInfo()); }

  row(p, now) {
    const s = p.state;
    return {
      i: p.id,
        x: r3(s.x), y: r3(s.y), z: r3(s.z),
        vx: r2(s.vx), vy: r2(s.vy), vz: r2(s.vz),
        yaw: r3(s.yaw), pitch: r3(s.pitch),
        hp: Math.ceil(p.hp), a: p.alive ? 1 : 0, g: s.onGround ? 1 : 0,
        sq: p.seq, pr: now < p.protectedUntil ? 1 : 0,
        w: WEAPON_ORDER.indexOf(p.weapon.id), drop:s.drop?1:0, armor:p.armor||0, unlocked:p.unlocked??15, armed:!this.gear||!!p.inventory?.guns[p.weapon.id], vehicle:s.vehicle||null, down:p.downed?1:0, swim:s.swim?1:0, climb:s.climb?1:0,
        c: s.stance, sl: r2(s.slide), sd: r2(s.slideCd), sx: r2(s.sx), sz: r2(s.sz), tm: p.team,
    };
  }

  snapshot(now) {
    if (this.mode === 'br') return this.snapshotBR(now);
    const arr = [];
    for (const p of this.players.values()) arr.push(this.row(p, now));
    let pk = 0;
    this.packs.forEach((x, i) => { if (x.active) pk |= 1 << i; });
    this.io.to(this.channel).volatile.emit('snap', {
      t: now,
      m: { s: this.state, tl: this.timeLeft(now) },
      pk,
      tk: this.teamKills,
      gr: this.grenades.map((g) => [g.id, r2(g.x), r2(g.y), r2(g.z)]),
      p: arr,
    });
  }

  // Battle royale (up to 50 players): per-client interest management - everyone only receives players
  // within 110 m (dead players / spectators receive everyone), which keeps bandwidth and CPU sane.
  snapshotBR(now) {
    const rows = [];
    for (const p of this.players.values()) {
      if (p.spectator) continue;
      if (!p.alive && !(p.diedAt && now - p.diedAt < 3000)) continue; // keep dead rows 3s so clients play the death animation
      rows.push({ p, row: this.row(p, now) });
    }
    let pk = 0;
    this.packs.forEach((x, i) => { if (x.active) pk |= 1 << i; });
    let lo=0;pk=0;
    const base = { lo, t: now, m: { s: this.state, tl: this.timeLeft(now) }, pk, tk: this.teamKills, z: this.zone.pack(now), al: this.aliveCount() };
    for (const h of this.players.values()) {
      if (h.bot || h.away || !h.socketId) continue;
      const hx = h.state.x, hz = h.state.z, all = !h.alive;
      const near = [];
      for (const { p, row } of rows) if (all || p === h || (h.team>=0&&h.team===p.team) || Math.hypot(p.state.x - hx, p.state.z - hz) < 320) near.push(row);
      const gr = this.grenades.filter((g) => Math.hypot(g.x - hx, g.z - hz) < 320).map((g) => [g.id, r2(g.x), r2(g.y), r2(g.z)]);
      this.io.to(h.socketId).volatile.emit('snap', { ...base, gr, p: near, items:this.gear.nearby(h).map(({contents,...o})=>o), vehicles:this.transport.nearby(h) });
    }
  }
}
