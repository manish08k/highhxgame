import {regionConfig} from './regions.js';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import { PORT, ALLOWED_ORIGINS } from './config.js';
import { RoomManager } from './game/RoomManager.js';
import { registerSocketHandlers } from './network/socketHandler.js';
import { Accounts, HttpError } from './accounts/Accounts.js';
import { createStore } from './accounts/store.js';
import { registerAccountRoutes } from './accounts/routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createServer({ store, regions=regionConfig() } = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: ALLOWED_ORIGINS, methods: ['GET', 'POST'] },
    pingInterval: 20000,
    pingTimeout: 60000,
    maxHttpBufferSize: 1e5,
  });

  const accounts = new Accounts(store || createStore(), process.env.AUTH_SECRET);
  const manager = new RoomManager(io, accounts);
  registerSocketHandlers(io, manager, accounts);

  app.disable('x-powered-by');
  registerAccountRoutes(app, accounts);
  const bracketRoute=fn=>async(req,res)=>{try{const m=/^Bearer (.+)$/.exec(req.get('Authorization')||'');const user=m&&await accounts.userFromToken(m[1]);if(!user)throw new HttpError(401,'Sign in first');if(req.method==='POST'&&!accounts.rateLimit('bracket:'+user.lower))throw new HttpError(429,'Too many tournament requests');res.json(fn(user,req));}catch(e){res.status(e.status||500).json({error:e.status?e.message:'Tournament request failed'});}};
  app.post('/api/tournaments',bracketRoute((u,r)=>manager.tournaments.create(u,r.body?.size)));
  app.get('/api/tournaments/:id',bracketRoute((u,r)=>manager.tournaments.view(manager.tournaments.get(r.params.id),u)));
  app.post('/api/tournaments/:id/join',bracketRoute((u,r)=>manager.tournaments.join(manager.tournaments.get(r.params.id),u)));
  app.post('/api/tournaments/:id/start',bracketRoute((u,r)=>manager.tournaments.start(manager.tournaments.get(r.params.id),u)));
  app.get('/api/replay/:id',(req,res)=>{const entry=manager.replays.get(req.params.id);if(!entry)return res.status(404).json({error:'Replay expired or not finished'});res.set({'Content-Type':'application/json','Content-Encoding':'gzip','Cache-Control':'private, max-age=60'});res.send(entry.data);});
  app.get('/api/regions',(_req,res)=>{res.set('Access-Control-Allow-Origin','*');res.json(regions);});
  app.get('/health', (_req, res) => {res.set('Access-Control-Allow-Origin','*');res.json({ ok: true,region:regions.region });});
  app.get('/api/status', (_req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.json({ online: io.engine.clientsCount, region:regions.region, ...manager.stats() });
  });
  app.use(express.static(path.join(__dirname, '../client')));

  return { app, server, io, manager, accounts };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const { server, accounts } = createServer();
  const bye = async () => { await accounts.close(); process.exit(0); };
  process.on('SIGTERM', bye);
  process.on('SIGINT', bye);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[highhxgame] listening on http://localhost:${PORT}`);
  });
  // Render free tier sleeps after 15 min without inbound traffic: ping our own public URL.
  const self = process.env.RENDER_EXTERNAL_URL;
  if (self) {
    setInterval(() => fetch(`${self}/health`).catch(() => {}), 10 * 60 * 1000);
  }
}
