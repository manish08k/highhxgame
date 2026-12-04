import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import { PORT, ALLOWED_ORIGINS } from './config.js';
import { RoomManager } from './game/RoomManager.js';
import { registerSocketHandlers } from './network/socketHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: ALLOWED_ORIGINS, methods: ['GET', 'POST'] },
    pingInterval: 20000,
    pingTimeout: 60000,
    maxHttpBufferSize: 1e5,
  });

  const manager = new RoomManager(io);
  registerSocketHandlers(io, manager);

  app.disable('x-powered-by');
  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/status', (_req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.json({ online: io.engine.clientsCount, ...manager.stats() });
  });
  app.use(express.static(path.join(__dirname, '../client')));

  return { app, server, io, manager };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const { server } = createServer();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[highhxgame] listening on http://localhost:${PORT}`);
  });
  // Render free tier sleeps after 15 min without inbound traffic: ping our own public URL.
  const self = process.env.RENDER_EXTERNAL_URL;
  if (self) {
    setInterval(() => fetch(`${self}/health`).catch(() => {}), 10 * 60 * 1000);
  }
}
