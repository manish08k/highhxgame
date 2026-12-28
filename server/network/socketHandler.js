import { normalizeCosmetics } from '../../client/shared/cosmetics.js';
import { MAX_NAME } from '../../client/shared/constants.js';
import { clamp } from '../util.js';

function sanitizeName(raw) {
  let n = String(raw ?? '')
    .replace(/[^\w\- ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);
  if (n.length < 2) n = 'Soldier' + Math.floor(1000 + Math.random() * 9000);
  return n;
}

function sanitizeSkin(raw,user) { const s=normalizeCosmetics(raw),xp=user?.stats?.seasonXP||0;if(s.outfit==='sentinel'&&xp<1500)s.outfit='ranger';if(xp<600)for(const id in s.guns)if(s.guns[id]==='vanguard')s.guns[id]='field';return s; }

function clientIp(socket) {
  const xf = String(socket.handshake.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xf || socket.handshake.address || '';
}

function sanitizeInput(raw, lastSeq) {
  if (!raw || typeof raw !== 'object') return null;
  const { seq, yaw, pitch } = raw;
  if (!Number.isInteger(seq) || seq <= lastSeq) return null;
  if (typeof yaw !== 'number' || !Number.isFinite(yaw)) return null;
  if (typeof pitch !== 'number' || !Number.isFinite(pitch)) return null;
  return {
    seq,
    f: !!raw.f, b: !!raw.b, l: !!raw.l, r: !!raw.r, j: !!raw.j, s: !!raw.s, c: !!raw.c, z: !!raw.z,
    yaw,
    pitch: clamp(pitch, -1.55, 1.55),
  };
}

function makeWindowLimiter(max, ms) {
  const hits = [];
  return () => {
    const now = Date.now();
    while (hits.length && now - hits[0] > ms) hits.shift();
    if (hits.length >= max) return false;
    hits.push(now);
    return true;
  };
}

function makeLimiter(max) {
  let n = 0;
  let t = Date.now();
  return () => {
    const now = Date.now();
    if (now - t >= 1000) { t = now; n = 0; }
    return ++n <= max;
  };
}

function joinAck(room, p) {
  const now = Date.now();
  p.mags[p.weapon.id] = p.ammo;
  return {
    ok: true,
    code: room.code,
    id: p.id,
    token: p.token,
    name: p.name,
    color: p.color,
    skin: p.skin,
    team: p.team,
    mode: room.mode, variant:room.variant,
    tk: room.teamKills,
    alive: p.alive,
    map: room.map.id,
    mapRevision:room.map.big?3:1, expansionRevision:6, inventory:p.inventory, squad:room.rules.squad,
    rules: { mode: room.mode, map: room.map.id, maxPlayers: room.rules.maxPlayers, killLimit: room.rules.killLimit, timeMin: Math.round(room.rules.timeLimitMs / 60000), bots: room.rules.bots },
    g: p.grenades,
    host: p.isHost,
    unlocked:p.unlocked, armor:p.armor, aliveCount:room.aliveCount(),
    spawn: { drop:!!p.state.drop, plane:!!p.state.plane, vehicle:p.state.vehicle, x: p.state.x, y: p.state.y, z: p.state.z, yaw: p.state.yaw },
    hp: Math.ceil(p.hp),
    ammo: p.ammo,
    mags: p.mags,
    weapon: p.weapon.id,
    protectMs: Math.max(0, p.protectedUntil - now),
    players: [...room.players.values()].filter((o) => o !== p).map((o) => o.pub()),
    scores: room.scoreboard(),
    match: { s: room.state, tl: room.timeLeft(now) },
    spectator: !!p.spectator,
    zone: room.zone ? room.zone.pack(now) : null,
  };
}

export function registerSocketHandlers(io, manager, accounts) {
  const pushOnline = () => io.emit('online', io.engine.clientsCount);

  io.on('connection', (socket) => {
    const okInputs = makeLimiter(150);
    const okShoot = makeLimiter(30);
    const okRoom = makeLimiter(5);
    const okSwitch = makeLimiter(10);
    const okChat = makeWindowLimiter(5, 6000);
    pushOnline();

    const leave = () => {
      const room = socket.data.room;
      if (!room) return;
      if (socket.data.player) { room.removePlayer(socket.data.player); socket.data.player = null; }
      socket.leave(room.channel);
      socket.data.room = null;
      setTimeout(() => manager.sweep(), 50);
    };
    const enter = (room) => {
      leave();
      socket.data.room = room;
      socket.join(room.channel);
    };

    socket.on('createRoom', (data, ack) => {
      if (typeof data === 'function') { ack = data; data = {}; }
      if (typeof ack !== 'function' || !okRoom()) return;
      if(data?.mode==='ranked')return ack({ok:false,error:'Ranked uses Start Match, not custom rooms'});
      const room = manager.create(data && typeof data === 'object' ? data : {});
      if (!room) return ack({ ok: false, error: 'Server is busy, try again in a minute' });
      enter(room);
      ack({ ok: true, code: room.code, info: room.lobbyInfo() });
    });

    socket.on('matchmake',async(data,ack)=>{
      if(typeof ack!=='function'||!okRoom())return;
      const opts=data&&typeof data==='object'?{...data}:{};
      if(opts.mode==='ranked'){let user=null;try{user=await accounts?.userFromToken(opts.token);}catch(_){}if(!user)return ack({ok:false,error:'Sign in to play Ranked BR'});opts.maxPlayers=50;opts.bots=49;opts.rankBand=Math.max(0,Math.min(6,Math.floor((user.stats.rp||0)/120)));if(!socket.connected)return;}
      const room=manager.matchmake(opts);
      if(!room)return ack({ok:false,error:'Server is busy'});
      enter(room);ack({ok:true,code:room.code,info:room.lobbyInfo()});
    });
    socket.on('interact', (data)=>{const p=socket.data.player;if(p&&okSwitch())socket.data.room.interact(p,data);});
    socket.on('joinRoom', (data, ack) => {
      if (typeof ack !== 'function' || !okRoom()) return;
      const room = manager.get(data && data.code);
      if (!room) return ack({ ok: false, error: 'Room not found — check the code' });
      if (room.isBanned(clientIp(socket))) return ack({ ok: false, error: 'You were removed from this room' });
      if (!room.hasSlot()) return ack({ ok: false, error: 'Room is full' });
      enter(room);
      ack({ ok: true, code: room.code, info: room.lobbyInfo() });
    });

    socket.on('leaveRoom', () => leave());

    socket.on('join', async (data, ack) => {
      if (typeof ack !== 'function') return;
      const room = socket.data.room;
      if (!room) return ack({ ok: false, error: 'Join a room first' });
      if (socket.data.player || socket.data.joining) return ack({ ok: false, error: 'Already joined' });
      if (!room.hasSlot()) return ack({ ok: false, error: 'Room is full' });
      socket.data.joining = true;
      try {
        let user = null;
        if (accounts && data && data.token) { try { user = await accounts.userFromToken(data.token); } catch (_) { user = null; } }
        if(room.bracketMatch&&(!user||room.bracketMatch.done||!room.bracketMatch.entrants.includes(user.lower)))return ack({ok:false,error:'This duel is reserved for its registered tournament entrants'});
        if(room.variant==='ranked'&&(!user||Math.max(0,Math.min(6,Math.floor((user.stats.rp||0)/120)))!==room.rules.rankBand))return ack({ok:false,error:'Ranked requires a matching account rank'});
        let name = sanitizeName(user ? user.name : data && data.name);
        if (user) {
          if ([...room.players.values()].some((q) => q.userLower === user.lower)) return ack({ ok: false, error: 'You are already in this room' });
        } else if (accounts && (await accounts.isRegistered(name.toLowerCase()))) {
          name = name.slice(0, 11) + '_guest'; // registered names are reserved
        }
        if (!socket.connected || socket.data.room !== room || socket.data.player) return ack({ ok: false, error: 'Join cancelled' });
        if (!room.hasSlot()) return ack({ ok: false, error: 'Room is full' });

        const p = room.addPlayer(socket.id, name, data && data.team, sanitizeSkin(data && data.skin,user));
        p.ip = clientIp(socket);
        p.userLower = user ? user.lower : null;
        socket.data.player = p;
        room.bracketReady?.();
        ack(joinAck(room, p));
        socket.to(room.channel).emit('playerJoined', p.pub());
        room.broadcastScores();
        room.broadcastLobby();
      } catch (e) {
        console.error('[join]', e);
        ack({ ok: false, error: 'Join failed' });
      } finally { socket.data.joining = false; }
    });

    socket.on('inputs', (arr) => {
      const p = socket.data.player;
      if (!p || !Array.isArray(arr) || !okInputs()) return;
      for (const raw of arr.slice(0, 12)) {
        if (p.queue.length >= 30) break;
        const inp = sanitizeInput(raw, p.lastQueuedSeq);
        if (inp) { p.queue.push(inp); p.lastQueuedSeq = inp.seq; }
      }
    });

    socket.on('shoot', (data) => {
      const p = socket.data.player;
      if (p && okShoot()) socket.data.room.handleShoot(p, data && typeof data === 'object' ? data : {});
    });

    socket.on('grenade', (data) => {
      const p = socket.data.player;
      if (p && okSwitch()) socket.data.room.handleGrenade(p, data && typeof data === 'object' ? data : {});
    });

    socket.on('vote', (data) => {
      const p = socket.data.player;
      if (p && okSwitch() && data && typeof data.map === 'string') socket.data.room.handleVote(p, data.map);
    });

    socket.on('cmd', (data) => {
      const p = socket.data.player;
      if (p && data && typeof data === 'object' && okChat()) socket.data.room.handleCmd(p, data);
    });

    socket.on('switch', (data) => {
      const p = socket.data.player;
      if (p && okSwitch() && data && typeof data.w === 'string') socket.data.room.handleSwitch(p, data.w);
    });

    socket.on('resume', (data, ack) => {
      if (typeof ack !== 'function' || !okRoom()) return;
      const room = manager.get(data && data.code);
      const p = room && room.players.get(String(data.id));
      if (!p || !p.away || p.token !== data.token) return ack({ ok: false, error: 'Session expired' });
      room.resume(p, socket.id, Date.now());
      socket.data.room = room;
      socket.data.player = p;
      socket.join(room.channel);
      ack(joinAck(room, p));
      pushOnline();
    });

    socket.on('chat', (data) => {
      const p = socket.data.player;
      if (p && data && typeof data === 'object' && okChat()) socket.data.room.handleChat(p, data);
    });

    socket.on('reload', () => {
      const p = socket.data.player;
      if (p) socket.data.room.handleReload(p);
    });

    const okVoice=makeLimiter(30);
    socket.on('voiceSignal',d=>{
      const p=socket.data.player,room=socket.data.room;
      if(!p||p.team<0||!d||typeof d!=='object'||!okVoice())return;
      const q=room.players.get(String(d.to));
      if(!q||q===p||q.team!==p.team||!q.socketId||q.bot||q.away)return;
      if(!['ready','bye','offer','answer','ice'].includes(d.kind))return;
      const payload=d.payload??null;if(JSON.stringify(payload).length>24000)return;
      room.toPlayer(q,'voiceSignal',{from:p.id,kind:d.kind,payload});
    });
    socket.on('latency', (cb) => { if (typeof cb === 'function') cb(Date.now()); });

    socket.on('disconnect', () => {
      const room = socket.data.room;
      const p = socket.data.player;
      if (room && p && p.socketId === socket.id) {
        room.markAway(p); // keep the player so the client can resume within a minute
        socket.data.player = null;
        socket.data.room = null;
      } else leave();
      setTimeout(pushOnline, 50);
      setTimeout(() => manager.sweep(), 100);
    });
  });
}
