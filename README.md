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

## Operation Island — Battle Royale

Select **Battle Royale** from the mode menu. The default room is 50 slots with up to
49 server-side bots; friends joining during warmup replace bots if needed. Bot
count and player cap are configurable. The new island is a 2 × 2 km terrain extent,
not a 2 km-wide concrete arena. It is generated from the same deterministic map
data on client and server (10 named regions, 68 enterable structures, terrain,
roads, vegetation, coast, water and collision geometry).

- **WASD**: steer during automatic parachute deployment; walk after landing.
- **M**: open/close the full island map; click to set a personal waypoint and
  right-click to clear it. Blue is the current safe zone, white the next one.
- Start unarmed in Battle Royale. Collect weapons, separate ammunition and supplies using the Expedition inventory (see below).
- Watch the alive counter and zone warnings; players outside the zone lose HP.
  Eliminated players spectate until the next round (no respawns mid-match).
- Original FFA and TDM modes retain the arena maps and their normal respawns.

Deploy the updated Node backend **and** static client together. The client checks
the BR map revision and refuses to render against the older backend. No additional
runtime npm dependencies or paid assets/services are needed. The visuals are
original procedural, low-poly 3D rather than photorealistic commercial assets.
The subsequent Expedition upgrade adds vehicles, inventory and squad modes. Aircraft flight is still not implemented.

Automated checks: `npm test` includes `test/battle-royale.js` for terrain, shared
physics, loot, zone lifecycle, elimination, 50 participants, and actual Socket.IO
multiplayer. The 50-player simulated room test is not a hosted 50-human load test.

## Graphics and cosmetic locker
- Open **Locker** in the main menu or room lobby. Equip original weapon finishes individually for AR, SMG, shotgun and sniper, plus outfits, headwear, backpacks and parachutes. Every cosmetic is free; selection is saved in this browser. Other players see the server-validated look in multiplayer.
- Drag the 3D preview to rotate. Press **I** in a match to inspect your equipped weapon; skins have no effect on combat stats.
- Select graphics before joining: **Low**, **Balanced**, **High** (default) or **Ultra**. The Island uses layered procedural ground, road shoulders, animated water, clouds, foliage, near-camera grass and improved weapon materials. High and Ultra enable tree shadows; Ultra adds denser foliage; choose Balanced or Low on weaker hardware. Changes from pause settings apply on the next match load.
- Deploy the updated client and server together. No asset downloads or new runtime packages are required.

## Third-person view (TPP)
Battle Royale defaults to an over-the-shoulder camera; arena modes default to first person. **V** toggles TPP/FPP and **X** changes shoulders. Select either camera in the pause menu; the choice is remembered separately for BR and arena. Mobile players have View and Side controls. Your original, equipped outfit, headwear, backpack, parachute and weapon finishes are visible on your own animated character.

The camera retracts near walls and terrain (switching to first person in tight spaces), and right-click/Q aim or weapon inspection temporarily uses the first-person view before returning to TPP. The centre reticle converges on visible geometry; shots remain server-authoritative and originate at the player's eye, not the displaced camera. A cover warning is shown if the player's aim line is obstructed. TPP is optional for every player.

## Operations HQ — operator and lobby update

The home screen now opens an interactive original 3D operations bay. Drag the
operator to rotate the preview, select a weapon, and use the three lobby gestures.
Wardrobe and Armory open the existing free cosmetic collections, and three
saved cosmetic loadouts can be restored in the same browser. Profile, leaderboard,
graphics, camera, sensitivity, FOV and audio have dedicated controls.

- **Start match** creates and enters a room with the selected mode and options.
- **Custom room** and **Join** retain the invite-code multiplayer flow.
- **Bot practice** starts a four-slot arena room with three server-controlled bots.
- The room lobby shares the live operator preview and displays its real roster.
- Local and remote avatars use the same original fitted body geometry with
  connected joints, equipment, and animated elbows, knees and feet. The third-person
  camera is nearer to the character. Animations reflect existing movement and
  stance inputs; lobby gestures are local previews, not networked emotes.

These are procedural stylized characters, not scanned or motion-captured assets.
The lobby uses existing account and room APIs. Public matchmaking, ranked play,
team-based BR, character abilities, pets and traversal such as vaulting are not
implemented by this patch. No additional runtime dependencies or paid services
are required.


## Expedition expansion

Battle Royale now uses an authoritative randomized inventory system: all houses
have weapons, ammunition and consumables, 26 fictional weapon variants with
different stats (four shared optimized weapon model families), finite reserve
ammo, capacity-limited backpacks, armor, medkits, optics, grenades, death crates
and periodic supply crates. The lobby display weapon is purely cosmetic. Arena
FFA/TDM retain the original ammunition/loadout rules.

**Controls:** F picks up the closest reachable item, enters/exits a vehicle or
revives a nearby knocked teammate. K opens the backpack (pick/drop/use buttons),
H uses a medkit, J uses armor, O cycles an equipped optic's zoom, N toggles the
opt-in team microphone. WASD drives; Space + W vaults low cover or mounts the
Signal Peak ladder, W/S climb. M opens the island map; clicking shares a waypoint
with squadmates. Enter/T sends all-chat; Y sends team chat. Existing V/X and
aiming, movement and weapon keys are retained.

Select Solo, Duo or Squad under BR Party in room options. Start Match finds
a compatible public room or creates one; Custom Room remains invite-only.
Squadmates are assigned by the server and deployed near one another, cannot
damage teammates, and can revive downed teammates before bleed-out. Public
matching is room-based, not skill-rated matchmaking. Vehicles have one driver
and shared deterministic movement/collision; passengers, vehicle damage and fuel
are not implemented.

Friends, open clans, XP/levels/ranks and milestone missions use the existing
signed-in account store. The free shop opens the free cosmetics collection;
there is no payment, currency or loot-box system. Account durability on an
ephemeral host depends on the repository's existing persistent store config.
Team microphone uses opt-in WebRTC mesh connections with public STUN; no media
is recorded by the game server. Relayed TURN connectivity and cross-network mic
quality have not been validated. Team text and markers work without microphone.

The island has furnished structures, extra town buildings, water traversal,
a climbable ladder, seasonal-looking weather phases, and distance-based remote
avatar detail reduction. Models and textures remain original procedural stylized
3D, not commercial photorealistic assets. Weapons share four underlying models;
animations and vehicle physics are simplified. No new npm runtime dependencies.
Deploy both updated static client and Node backend together; an expansion
revision check prevents connecting a new BR client to the old game server.

The automated suite includes test/expansion.js, covering weapon catalog,
pickup/reload/drop and limits, death crates, vehicle movement, swimming, ladder
climbing, matchmaking, squads/revives and social/XP persistence. Hosted
50-human-load performance and microphone connectivity still require real-device
testing.

## Vanguard update (expansion protocol 2)

This source patch applies on top of the Expedition expansion. Deploy the client
and server together; the client rejects an older server protocol.

### Battle Royale
* Server-clock transport aircraft, a 24-second traversing flight path shown on
  the full island map, Space to jump, and automatic exit at the end. WASD steers
  parachuting. Players start unarmed as before.
* Moving cargo aircraft and a falling parachute supply crate. The crate only
  enters the authoritative loot inventory once it lands.
* Tall buildings have accessible lofts, balconies and rooftop ladders. Signal
  Peak has a five-second lift between ground level and the tower platform
  (F near the lift). Service Bunker is a below-grade, open-ended corridor with
  cover and loot. Breakable doors, window glass and fences have per-room damage
  and collision; F opens the rear doors. They reset on the next match.
* L attempts short-range melee with a server cooldown; U uses a 20-HP field
  recovery ability on a 60-second cooldown. Existing frag grenades, recoil,
  reserve ammo and optics remain. Damage has range falloff in BR.
* Vehicle paints, parachute ribbon, additional season cosmetics, and optional
  decorative companion drones in the lobby. Weapon variants add distinct trim
  to the four existing base model families. Bodies have additional detail.
* A short client-side last-moments snapshot replay on elimination; then normal
  spectating. It is not a full server-recorded replay or video editor.

### Modes
- Ranked BR: signed-in quick matchmaking separates account rank bands, with
  placement and elimination-based RP; bots can fill empty slots.
- Clash Arena: 4v4, first to four round wins, no mid-round respawn.
- Gun Game: eight weapon tiers, automatic progression on eliminations.
- Sniper Arena: sniper-only weapons.
- Capture the Flag: steal, drop, return and capture opposing flags; first to three.
- Zombie Survival: human team against melee AI, three waves, round resets.
- Training Ground: respawning arena practice with bots, no account stat gain.
- Custom Tournament: three consecutive matches with aggregate points announced
  between matches. It is not a bracket organizer.

### Progression and settings
Signed-in accounts earn free season XP and unlock two actual cosmetic skins;
the server checks eligibility for those two selections. Milestone titles are
displayed in Missions. Players opt into a region from the leaderboard; regional
kill leaderboards use the stored choice rather than physical location. Touch
loot/backpack/melee buttons, HUD sizes, sensitivity presets and surface-specific
footsteps complement the existing camera, quality and communication controls.

### Limitations
The game remains a browser-based original procedural 3D game, not an AAA asset
pack. Several gun silhouettes share family rigs. Animations, melee, zombie
navigation, lift movement, cover destruction and replay are simplified. Arena shots use server-authoritative hitscan. Revision 4 BR uses server-simulated time-of-flight projectiles. No real-money purchases, commercial assets, advanced
anti-cheat detection service, full tournament brackets, or player-operated
training vehicles outside BR. No human-load/production or cross-device mobile
certification. Existing account storage and client/server deployment requirements
still apply.

### Operation Island — world rebuild (revision 3)
This update replaces the sparse settlement layout rather than enlarging empty
terrain. The 2 × 2 km island now has 10 major locations, 10 satellite hamlets,
an inland swimmable lake, dense street blocks, multiple building styles, real
window and door openings, furnished interiors and additional upper-floor loot.
The server and browser generate the same terrain and collider geometry. Road
meshes are clipped to the actual heightfield triangles to prevent terrain
cut-through. The full map (M) shows the real building footprints, grid,
settlements, flight route, zones and waypoints.

Movement collision only lands on a surface crossed from above; touching a wall
cannot snap a character to that wall's top. Explicit vaulting remains restricted
to low reachable obstacles with headroom. Bots receive distributed ground
landing targets, use entrance routes, and seek nearby accessible weapons.
Local and remote characters use contact/recovery leg animation, natural
unarmed arm swing and bounded compass headings. Loot has a spatial index and
is replicated less frequently than moving players.

Run `npm test` to include the world-rebuild suite (including a deterministic
60-second 50-participant match simulation). This is still an original
procedural browser game, not a mocap or AAA art asset pipeline. Real 50-human
production load, all device GPUs, and prolonged live matches are not certified.
Both the client and backend must deploy revision 3; stale builds are rejected.

### Operation Apex — gameplay and customization (protocol revision 4)
Apply this patch after world rebuild revision 3. Deploy both client and server.
- BR loot now includes four attachment slots (optic, handling, stability, reload). Equip from K inventory; remove or drop them freely. They never come from the lobby loadout. Equipment modifies fictional in-game handling/reload stats; the server validates ownership and weight.
- BR projectile simulation uses swept segments, travel time, game gravity and range falloff. Solid walls block shots; only a destroyed glass panel admits one reduced-damage continuation. Arena hit detection stays unchanged.
- 107 weapon finishes, 57 uniform color/pattern variations, 17 parachute colors, 17 backpack colors, 16 vehicle paint options, 5 hair styles, 3 face shapes, 4 accessories, and optional cosmetic companions. Search the locker catalog. New choices are free; existing earned skins retain their requirements.
- Procedural movement, reload and emote animation updates. Avatar movement is driven by authoritative velocity; reload and climb state are replicated. Controller support uses standard browser gamepad mapping (sticks, trigger aim/fire, A jump, B crouch, X reload, Y interact, L3 sprint, shoulders weapons 1/2, View map). Click Deploy to activate the game first. Touch and keyboard are still supported.
- Distance/stereo footsteps, sustained-FPS adaptive render scale, and bots choosing nearby occluded cover when reloading or hurt.
- Friends can exchange messages or share room codes within the social panel. Stored daily objectives reset at UTC midnight and award XP once when achieved. The mailbox retains at most 40 recent entries per account.
- Tests include server-side projectile/attachment ownership, glass vs walls, validated cosmetics, friend-only messages, invitation payloads and one-time daily XP. Existing tests cover world generation, 50-bot simulation, movement and rooms.
- Still procedural Three.js WebGL, not motion capture, photorealistic GLB actors or WebGPU; no production-scale regional cluster, full-match replay, persistent party matchmaking or elimination bracket system. Gamepad mapping is implemented but hardware-specific testing remains necessary.

## Operation Zenith — core upgrade

This incremental update requires the Operation Apex revision and both the client and
server must be redeployed together (join protocol revision 5).

### Included and how to use

- **Original skinned operator:** `client/assets/operator-shell.glb` is a 97 KiB
  continuous UV-mapped cloth mesh with nine weighted skeletal joints. It uses the
  existing customizable head, boots, equipment and weapons, and follows the existing
  limb animation in HQ, locker and multiplayer. If the GLB cannot load, the old
  articulated mesh is retained. The asset is generated by
  `python3 scripts/build_operator_asset.py`; no third-party commercial game assets
  are used. This is a stylized uniform, **not a photorealistic scanned human**.
- **Motion capture input:** the empty `client/assets/locomotion.json` means procedural
  IK remains active. To import a properly licensed, single-cycle BVH gait, select
  start/end frames and use Blender:
  ```sh
  blender -b --python scripts/import_bvh_gait.py -- licensed-walk.bvh client/assets/locomotion.json 1 60 --forward -Y
  ```
  If the source uses different bone names, pass `--bones` followed by left thigh,
  left shin, left foot, right thigh, right shin, right foot names. Review the source
  license and adjust the forward direction/cycle; the receiver samples the six
  sagittal leg angles during forward locomotion. It does not retarget full-body
  combat, facial, finger or sideways mocap. No capture footage or animation from
  another game is included.
- **WebGPU:** Settings → Game renderer → WebGPU. The game initializes the actual
  Three.js experimental WebGPU renderer and probes a PBR mesh. Standard material
  sky/texture replacements avoid the legacy GLSL shaders on this path. If the
  adapter/initialization is unsupported, the renderer falls back to stable WebGL;
  a runtime render rejection attempts to swap back to WebGL in the same match,
  returning to HQ only if the replacement fails. Lobby/locker preview remains
  WebGL. WebGPU availability/performance varies with browser/device; choose WebGL
  for stable play. Both paths preserve shared world geometry and server physics.
- **Navigation:** server-side, lazily cached local triangular walkable surface,
  bounded A* with collision/slope validation and path smoothing. It supplements
  existing bot navigation; not a whole-island, multi-story or vehicle navmesh.
- **Full-match tactical replay:** the server records players and safe zone at
  2–4 Hz throughout the active match, with elimination events. At match end,
  choose Watch full replay or return to HQ → Match replays. Scrub the timeline,
  change playback speed, follow a player, export JSON, or reopen saved JSON.
  This is a top-down reconstruction, not a full 3D video/killcam. A replay is
  available only after the match finishes. The in-memory archive is bounded to
  ten matches, 18 MiB compressed, and one hour, whichever is reached first.
  Export immediately if you want to keep it; server restart clears the archive.
- **Competitive elimination:** HQ → Tournaments. Sign in, create or join a
  4/8-person event. When full, the host starts the bracket. Each pair gets an
  isolated server-authoritative duel (first to 5 kills, 3 minutes); both registered
  players must join before play starts. The server advances the winner to the
  next round. If a player misses the five-minute join window or disconnects
  beyond the existing reconnect window, the opponent advances; if both miss a
  duel, the event is cancelled, not awarded a fabricated winner. Brackets live
  in this regional instance for at most four hours; no cross-region prizes,
  paid entry, persistent seasonal bracket or automatic cross-region queue.
- **Regional routing:** set `HX_REGION` on each independently deployed server,
  and `HX_REGIONS` to one shared JSON directory, e.g.
  `[{"id":"west","label":"West","url":"https://west.your-domain.example"},{"id":"east","label":"East","url":"https://east.your-domain.example"}]`.
  HQ Settings → Measure latency → select a reachable region → Connect to region.
  Shared invite links carry the regional URL. Authentication tokens are scoped to
  the selected server. For production, deploy the same revision to each desired
  geographic location with HTTPS, a long shared AUTH_SECRET, frontend CORS origin,
  and an appropriately configured shared account store; do not expose service
  credentials in client code. The existing Upstash REST adapter can be configured
  with UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN. Account stat updates
  are not globally serialized across processes; concurrent accounts, matchmaking,
  replays and brackets remain regional. Do not use a multi-worker proxy for a
  single region without sticky room routing and shared state.
  `deploy/compose.regions.yml` demonstrates two isolated local endpoints for
  development (separate account stores). It is NOT two deployed geographic regions.
  Actual hosting account, supported free-tier regions, domain URLs and secrets
  must be supplied independently.

### Checks

Run `npm run test:zenith` for navigation, replay/export, GLB validation and
optional gait input, regional routing and authenticated bracket lifecycle.
`npm test` also runs all previous Apex and gameplay tests.

## Operation TITAN — movement and presentation

- Both the lobby and in-match operators use the same original skinned uniform, smoother facial sculpt, and directional locomotion. The two-bone leg solver plants boots against reachable terrain/floors and drives strides by distance travelled. Walk, sprint, crouch walk, strafe and backpedal are supported; transitions blend into jumping, sliding, climbing and deployment poses. This is procedural animation (the existing optional licensed gait import is retained), not motion-capture data.
- In the lobby select **Motion preview** to inspect Idle, Walk, Sprint, Side step, Backpedal, Crouch walk and Jump. Turn on **Unarmed** to see arm swing, and drag to rotate the operator.
- The island keeps its 286 building layout, with collision-backed courtyard furnishings, additional architectural detail, smaller denser grass, refined trees and crosswalk markings. Shared terrain and collision are authoritative.
- Client prediction replays unacknowledged inputs from the exact server state; render-only correction eases toward it without moving through a wall. Remote player timing adapts to packet jitter, stale packets are rejected, and lag compensation uses the rendered snapshot time.
- Deploy the updated client and game server together (expansion protocol revision 6). `npm run test:titan` runs focused locomotion/collision/reconciliation checks; `npm test` runs all regression suites. No paid assets are required.

## Operation NEXUS — browser rendering and animation

- Original 9-joint skinned GLB in high, medium and low detail variants (6,300 /
  2,185 / 650 uniform vertices). Remote players change geometry and animation
  sample rates with distance and hysteresis. Close-up facial features, helmet,
  hands, head aim, blinking and fixed-length arm IK share the operator rig in
  the lobby and the match. Ground contact is controlled by procedural leg IK;
  a licensed optional gait clip can influence swing-foot roll without replacing
  planted feet. No scanned human, downloaded animation or actual mocap is included.
- Lobby **Motion preview → Sprint**, **Unarmed**, and **View → Portrait** inspect
  locomotion and face details. Drag the operator to rotate it.
- Island terrain uses coarse resident tiles with near-detail tiles and spatially
  batched world objects loaded/unloaded around the camera; the authoritative
  collision/loot data remains complete. Roads, ocean and coarse terrain remain
  resident, and only decorative batches may be conservatively occlusion-culled.
- Original BC1/ETC2 KTX2 textures with full mip chains use native GPU compression
  when supported. Unsupported GPUs use the existing procedural CanvasTexture.
  No universal Basis transcoder or paid textures are required.
- Settings → Game renderer → WebGPU tries actual WebGPU and validates the initial
  world. On errors the game rebuilds render resources using WebGL and retains
  the match. WebGL remains the recommended stable default, especially on Safari.
- A bounded set of HRTF spatial voices handles nearby footsteps, gunfire and
  explosions with direction, distance and wall muffling. Stereo is the fallback.
- A real module Web Worker replays large pending-input reconciliation backlogs
  using the shared movement/collision solver. Small jobs, unsupported browsers,
  changed map data, and timeouts use the main thread. Server physics stays
  authoritative and single-threaded.
- Run `npm run test:nexus` for IK, LOD, chunk, compression, and replay invariants;
  `npm run test:nexus:load` starts an isolated local server and 50 real Socket.IO
  clients (override with PLAYERS=20, for example), tests movement acknowledgement,
  snapshot delivery, isolation, and prints event-loop delay. This brief local
  test does not certify internet hosting capacity or browser hardware FPS.
  `npm test` includes the previous regression suites and the new focused checks.
