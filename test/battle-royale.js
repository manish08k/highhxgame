import assert from 'node:assert/strict';
import { MAPS, groundAt, rayWorld, nearbyBoxes } from '../client/shared/maps.js';
import { ISLAND_HALF } from '../client/shared/island.js';
import { createState, stepPlayer } from '../client/shared/movement.js';
import { normalizeCosmetics, GUN_SKINS, OUTFITS, HEADWEAR, BACKPACKS, CHUTES } from '../client/shared/cosmetics.js';
import { WEAPON_ORDER } from '../client/shared/weapons.js';
import { DT } from '../client/shared/constants.js';
import { GameRoom, normalizeRules } from '../server/game/GameRoom.js';
import { Zone } from '../server/game/Zone.js';
import { createServer } from '../server/index.js';
import { io as client } from 'socket.io-client';

let passed=0;
function check(label,fn){fn();console.log('  ✓ '+label);passed++;}
const map=MAPS.island;const now=Date.now();
const events=[];
const fake={to(channel){const o={emit:(name,data)=>events.push({channel,name,data}),except:()=>o};o.volatile=o;return o;}};
function room(opts={}){return new GameRoom(fake,'ISLE1',normalizeRules({mode:'br',maxPlayers:50,bots:0,...opts}));}
check('BR uses a separate 2 km terrain; arena maps remain 80 m',()=>{assert.equal(ISLAND_HALF,1000);assert.equal(map.half,1000);assert.equal(MAPS.yard.half,40);assert.equal(MAPS.warehouse.half,40);assert.equal(normalizeRules({mode:'br',map:'yard',maxPlayers:999,bots:999}).bots,49);assert.equal(normalizeRules({map:'island'}).map,'yard');});
check('each named settlement has enterable structures, loot and supplies',()=>{assert.equal(map.locations.length,10);assert.ok(map.houses.length>=60);assert.ok(map.nature.length>=1000);for(const p of map.locations){assert.ok(map.houses.some(h=>Math.hypot(h.x-p.x,h.z-p.z)<90));assert.ok(map.packs.some(([x,z])=>Math.hypot(x-p.x,z-p.z)<90));assert.ok(map.loot.some(([x,z])=>Math.hypot(x-p.x,z-p.z)<90));}assert.ok(map.packs.length<=31&&map.loot.length<=31);});
check('all spawn points are above sea level and clear of solid obstacles',()=>{for(const [x,z] of map.spawns){const y=groundAt(map,x,z);assert.ok(y>0);assert.ok(![...nearbyBoxes(map,x,z)].some(b=>x+.35>b.minX&&x-.35<b.maxX&&z+.35>b.minZ&&z-.35<b.maxZ&&y<b.maxY&&y+1.8>b.minY));}});
check('terrain has true elevation and rays hit the same surface',()=>{let min=Infinity,max=-Infinity;for(let x=-900;x<=900;x+=45)for(let z=-900;z<=900;z+=45){let h=groundAt(map,x,z);min=Math.min(min,h);max=Math.max(max,h);const t=rayWorld(map,x,h+100,z,0,-1,0,120);assert.ok(t<=100.01&&t>0);}assert.ok(min<0&&max>50);});
check('shared movement traverses slopes and stays above the terrain',()=>{let s=createState(-220,groundAt(map,-220,140),140,0,0);for(let i=0;i<900;i++){stepPlayer(s,{f:true,s:true,yaw:0,pitch:0},DT,map);assert.ok(s.y>=Math.max(0,groundAt(map,s.x,s.z))-.001);assert.ok(Number.isFinite(s.y));}});
check('deployment descends, steers and lands without tunneling',()=>{const [x,z]=map.spawns[0];const y=groundAt(map,x,z);const s=createState(x,y+115,z,0,0);s.drop=true;s.onGround=false;for(let i=0;i<1000&&s.drop;i++)stepPlayer(s,{f:true,yaw:0,pitch:0},DT,map);assert.equal(s.drop,false);assert.ok(s.onGround);assert.ok(Math.hypot(s.x-x,s.z-z)>100);assert.ok(s.y>=groundAt(map,s.x,s.z)-.01);});
check('unarmed deployment, nearby loot, finite ammunition and medical supplies are authoritative',()=>{
const r=room(),p=r.addPlayer('s','Alpha');r.beginBR(now);p.state.drop=false;assert.equal(p.unlocked,0);assert.equal(p.ammo,0);r.handleSwitch(p,'sn');assert.equal(p.unlocked,0);
const gun=[...r.gear.items.values()].find(o=>o.kind==='gun');assert.ok(gun);p.state=createState(gun.x,gun.y,gun.z);assert.ok(r.gear.pickup(p,gun.id,now));assert.ok(!r.gear.items.has(gun.id));assert.ok(p.unlocked);assert.ok(p.ammo>0);
const med=r.gear.spawn('med','med',1,gun.x,gun.z,gun.y);assert.ok(r.gear.pickup(p,med.id,now+201));p.hp=30;assert.ok(r.gear.use(p,'med',now+402));assert.equal(p.hp,85);assert.equal(p.inventory.med,0);r.stop();});
check('safe zone scales to island and all phases remain nested',()=>{const z=new Zone(1000);z.start(now);let prev=z.r;for(let i=0;i<5;i++){assert.ok(z.nr<prev);assert.ok(Math.hypot(z.nx-z.cx,z.nz-z.cz)+z.nr<=z.r+1e-6);z.update(z.until);z.update(z.until);prev=z.r;}assert.equal(z.stage,'final');});
check('elimination, last-survivor victory, and next-round respawn',()=>{const r=room({maxPlayers:4});const a=r.addPlayer('a','Alpha'),b=r.addPlayer('b','Beta');r.beginBR(now);r.damage(a,b,500,false,now,'test');assert.equal(b.respawnAt,0);assert.equal(b.place,2);assert.equal(r.state,'over');assert.equal(events.filter(e=>e.name==='match'&&e.data.s==='over').at(-1).data.w.id,a.id);r.startMatch(now+10000);assert.equal(r.state,'warmup');assert.equal(r.aliveCount(),2);assert.ok(b.alive&&!b.eliminated);r.stop();});
check('late joins spectate, and an active full room cannot evict living bots',()=>{const r=room({maxPlayers:3,bots:1});r.addPlayer('a','Alpha');r.beginBR(now);const b=r.addPlayer('b','Late');assert.ok(b.spectator&&!b.alive);assert.equal(r.hasSlot(),false);r.stop();});
check('50-player room starts and server snapshots include BR data',()=>{const r=room({bots:49});const p=r.addPlayer('a','Alpha');assert.equal(r.players.size,50);r.beginBR(now);assert.equal(r.aliveCount(),50);assert.ok(p.state.drop);r.snapshot(now);const s=events.filter(e=>e.name==='snap'&&e.channel==='a').at(-1).data;assert.equal(s.al,50);assert.equal(s.z.length,10);assert.equal(typeof s.lo,'number');assert.ok(s.p.some(row=>row.i===p.id&&row.drop===1));const start=performance.now();for(let i=0;i<180;i++){r.tick(now+i*1000/60);}console.log('    180 simulated ticks (50 participants): '+(performance.now()-start).toFixed(1)+' ms');r.stop();});
check('zone damages and eliminates without automatic respawn',()=>{const r=room({maxPlayers:4});const a=r.addPlayer('a','Alpha'),b=r.addPlayer('b','Beta');r.beginBR(now);a.state=createState(990,10,990);a.hp=.001;r.zone.r=1;r.zone.cx=0;r.zone.cz=0;r.tick(now+10);assert.equal(a.alive,false);assert.equal(a.respawnAt,0);assert.equal(r.state,'over');r.stop();});
check('cosmetic catalog validates unique IDs and legacy or hostile inputs',()=>{
  assert.ok(GUN_SKINS.length>=100);assert.ok(OUTFITS.length>=50);assert.equal(HEADWEAR.length,7);assert.equal(BACKPACKS.length,17);assert.equal(CHUTES.length,17);
  for(const list of [GUN_SKINS,OUTFITS,BACKPACKS,CHUTES])assert.equal(new Set(list.map(a=>a.id)).size,list.length);
  const old=normalizeCosmetics({c:3,h:2});assert.equal(old.c,3);assert.equal(old.h,2);assert.equal(old.outfit,'ranger');assert.ok(WEAPON_ORDER.every(w=>old.guns[w]==='field'));
  const invalid=normalizeCosmetics({c:Infinity,h:-4,outfit:'<bad>',guns:{ar:'ember',smg:'bogus',extra:'gold'},chute:{id:'night'},backpack:'rescue'});
  assert.deepEqual(invalid,{c:0,h:0,body:'field',tone:'warm',outfit:'ranger',guns:{ar:'ember',smg:'field',sg:'field',sn:'field'},hair:'crop',face:'standard',accessory:'none',chute:'sand',backpack:'rescue',pet:'none',vehiclePaint:'field'});
  assert.deepEqual(normalizeCosmetics(null),normalizeCosmetics([]));
});
check('cosmetics do not change movement, armor, health or weapon stats',()=>{
  const r=room();const a=r.addPlayer('a','Alpha',null,{outfit:'arctic',guns:{smg:'gold'},chute:'flame'}),b=r.addPlayer('b','Beta');
  assert.equal(a.skin.guns.smg,'gold');assert.equal(a.hp,b.hp);assert.equal(a.armor,b.armor);assert.equal(a.weapon,b.weapon);assert.deepEqual(a.mags,b.mags);r.stop();
});
const {server,io,manager,accounts}=createServer();const sockets=[];
try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 const open=async()=>{const s=client(url,{transports:['websocket']});sockets.push(s);await new Promise(r=>s.on('connect',r));return s;};
 const ack=(s,event,data)=>new Promise((resolve,reject)=>s.timeout(5000).emit(event,data,(err,result)=>err?reject(err):resolve(result)));
 const a=await open(),b=await open();const c=await ack(a,'createRoom',{mode:'br',maxPlayers:50,bots:0});
 assert.ok(c.ok);assert.equal(c.info.mode,'br');assert.equal(c.info.mapName,'Operation Island');
 assert.ok((await ack(b,'joinRoom',{code:c.code})).ok);
 const skin={c:4,h:5,outfit:'crimson',guns:{ar:'ember',smg:'glacier'},backpack:'rescue',chute:'flame'};const A=await ack(a,'join',{name:'Alpha',skin}),B=await ack(b,'join',{name:'Beta'});assert.ok(A.ok&&B.ok);assert.equal(A.mapRevision,3);assert.equal(A.map,'island');
 assert.deepEqual(A.skin,normalizeCosmetics(skin));assert.deepEqual(B.players.find(p=>p.id===A.id).skin,A.skin);a.disconnect();
 const resumed=await open();const R=await ack(resumed,'resume',{code:c.code,id:A.id,token:A.token});assert.ok(R.ok);assert.deepEqual(R.skin,A.skin);
 console.log('  ✓ equipped skins travel through join, other player metadata and reconnection');passed++;
 const r=manager.get(c.code);r.beginBR(Date.now());const s=await new Promise(resolve=>b.once('snap',resolve));assert.equal(s.al,2);assert.ok(s.p.some(p=>p.i===B.id&&p.drop===1));
 console.log('  ✓ real Socket.IO clients join the same BR room and receive deployment snapshots');passed++;
}finally{sockets.forEach(s=>s.disconnect());manager.close();await accounts.close();io.close();server.close();}
console.log('ALL '+passed+' BATTLE ROYALE CHECKS PASSED');
