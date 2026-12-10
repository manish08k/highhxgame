# HIGHHXGAME

Browser multiplayer FPS. Three.js client · Node + Express + Socket.IO server · server-authoritative.

## Run locally
```bash
npm install
npm start            # http://localhost:3000
npm test             # e2e smoke test (14 checks)
```
Open the URL in 2+ tabs/devices. LAN play: `http://<your-LAN-IP>:3000`.

Quick internet play (no deploy): `npx cloudflared tunnel --url http://localhost:3000` (or `ngrok http 3000`) and share the URL.

## Controls
WASD move · Shift sprint · Space jump · LMB fire · **RMB aim / scope** · R reload · 1-4 or wheel switch weapon ·
**C crouch** (Shift+C while sprinting = slide) · **Z prone** · Enter/T chat · Y team chat · B quick messages · Tab scoreboard · Esc pause
Phones/tablets get on-screen touch controls automatically.

## Rooms, bots, maps
Create a room with: mode (FFA / Team Deathmatch), map (The Yard / Warehouse 7 / random), max players (2-16, e.g. 8 = 4v4),
kill limit, time limit and 0-7 bots. After each match players vote for the next map.
Extras: grenades (G), killstreaks (3 = UAV radar, 5 = resupply, 8 = overdrive), kill cam + spectate after death (arrows / click),
skins (colour + hat), chat moderation: `/mute NAME`, `/unmute NAME`, `/report NAME` (auto-removes after enough reports), `/kick NAME` (room host).

## Always-on server
Render free sleeps when idle. For lowest ping and no sleeping use a paid always-on instance in Singapore
(`plan: starter` in render.yaml, ~$7/mo) or Fly.io (`fly launch --region sin`).

## Accounts & saved stats
Optional. Register/login on the menu; kills, deaths, headshots, wins and matches are saved and a Top-10 leaderboard is shown.
Set `AUTH_SECRET` (random string) and, for storage that survives restarts on free hosting, a free Upstash Redis:
`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`. Without them a local JSON file (`data/users.json`) is used.

## Structure
```
server/            index.js (express+socket.io) · network/socketHandler.js
  game/            GameRoom (match, combat, respawn) · Player · SpawnManager · hitscan
client/
  index.html css/style.css
  shared/          constants · weapons · map · movement · ray   (used by BOTH client & server)
  js/              main.js · config.js
    core/Game.js   net/Network.js   input/Input.js   audio/AudioManager.js
    world/ (MapBuilder, Effects)   entities/ (LocalPlayer, RemotePlayers)
    weapons/ViewModel.js           ui/UI.js
```

## Netcode
- Client sends inputs @60Hz; server simulates with the same `shared/movement.js`; snapshots @20Hz.
- Client prediction + reconciliation for self; 100 ms interpolation for others.
- Shots: client only sends aim + render-time; server raycasts (walls block), lag-compensates (≤350 ms), applies damage/kill/respawn. Client never reports hits.
- Anti-cheat basics: input budget (no speed-hacking), fire-rate/ammo enforced server-side, input validation, rate limits.
- Respawn 3 s, 2.5 s spawn protection, spawn picked far from enemies and out of their line of sight.

## Deploy (anyone can join)
**Option A — one service (easiest):** the Node server also serves the client.
1. Push this folder to GitHub.
2. Render / Railway / Fly.io → New Web Service from the repo.
   - Build: `npm install` · Start: `npm start` (Render/Railway set `PORT` automatically; WebSockets work out of the box).
   - Or use the included `Dockerfile` (Fly.io: `fly launch`, `fly deploy`).
3. Share the public URL. Keep it at **1 instance** (match state lives in memory).

**Option B — split frontend / server:**
1. Deploy the server as above, set env `ALLOWED_ORIGINS=https://your-frontend.app`.
2. Edit `client/js/config.js` → `SERVER_URL = 'https://your-server.onrender.com'`
   (or open the frontend with `?server=https://your-server.onrender.com`).
3. Deploy the `client/` folder as a static site (Netlify / Vercel / Cloudflare Pages / GitHub Pages; no build step).

Env vars: `PORT`, `ALLOWED_ORIGINS` (comma separated). Health check: `/health`. Status: `/api/status`.
Free tiers sleep when idle — first load may take ~30–60 s ("CONNECTING TO SERVER…").

## Tuning
`client/shared/constants.js` (speed, jump, kill limit, match time, respawn, max players) · `client/shared/weapons.js` (damage, RPM, mag, spread) · `client/shared/map.js` (layout, spawns).
