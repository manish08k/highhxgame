import { MATCH, MAX_NAME } from '../../client/shared/constants.js';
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

function sanitizeInput(raw, lastSeq) {
  if (!raw || typeof raw !== 'object') return null;
  const { seq, yaw, pitch } = raw;
  if (!Number.isInteger(seq) || seq <= lastSeq) return null;
  if (typeof yaw !== 'number' || !Number.isFinite(yaw)) return null;
  if (typeof pitch !== 'number' || !Number.isFinite(pitch)) return null;
  return {
    seq,
    f: !!raw.f, b: !!raw.b, l: !!raw.l, r: !!raw.r, j: !!raw.j, s: !!raw.s,
    yaw,
    pitch: clamp(pitch, -1.55, 1.55),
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

export function registerSocketHandlers(io, manager) {
  const pushOnline = () => io.emit('online', io.engine.clientsCount);

  io.on('connection', (socket) => {
    const okInputs = makeLimiter(150);
    const okShoot = makeLimiter(30);
    const okRoom = makeLimiter(5);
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

    socket.on('createRoom', (ack) => {
      if (typeof ack !== 'function' || !okRoom()) return;
      const room = manager.create();
      if (!room) return ack({ ok: false, error: 'Server is busy, try again in a minute' });
      enter(room);
      ack({ ok: true, code: room.code, info: room.lobbyInfo() });
    });

    socket.on('joinRoom', (data, ack) => {
      if (typeof ack !== 'function' || !okRoom()) return;
      const room = manager.get(data && data.code);
      if (!room) return ack({ ok: false, error: 'Room not found — check the code' });
      if (room.players.size >= MATCH.maxPlayers) return ack({ ok: false, error: 'Room is full' });
      enter(room);
      ack({ ok: true, code: room.code, info: room.lobbyInfo() });
    });

    socket.on('leaveRoom', () => leave());

    socket.on('join', (data, ack) => {
      if (typeof ack !== 'function') return;
      const room = socket.data.room;
      if (!room) return ack({ ok: false, error: 'Join a room first' });
      if (socket.data.player) return ack({ ok: false, error: 'Already joined' });
      if (room.players.size >= MATCH.maxPlayers) return ack({ ok: false, error: 'Room is full' });

      const p = room.addPlayer(socket.id, sanitizeName(data && data.name));
      socket.data.player = p;
      const now = Date.now();
      ack({
        ok: true,
        code: room.code,
        id: p.id,
        name: p.name,
        color: p.color,
        spawn: { x: p.state.x, y: p.state.y, z: p.state.z, yaw: p.state.yaw },
        hp: p.hp,
        ammo: p.ammo,
        protectMs: Math.max(0, p.protectedUntil - now),
        players: [...room.players.values()].filter((o) => o !== p).map((o) => o.pub()),
        scores: room.scoreboard(),
        match: { s: room.state, tl: Math.max(0, room.matchEndsAt - now) },
      });
      socket.to(room.channel).emit('playerJoined', p.pub());
      room.broadcastScores();
      room.broadcastLobby();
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

    socket.on('reload', () => {
      const p = socket.data.player;
      if (p) socket.data.room.handleReload(p);
    });

    socket.on('latency', (cb) => { if (typeof cb === 'function') cb(Date.now()); });

    socket.on('disconnect', () => {
      leave();
      setTimeout(pushOnline, 50);
    });
  });
}
