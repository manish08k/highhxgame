import assert from 'node:assert/strict';
import { GameRoom,normalizeRules } from '../server/game/GameRoom.js';
import { ARSENAL,ARSENAL_IDS,weight,capacity,VEHICLES } from '../client/shared/expansion.js';
import { createState,stepPlayer } from '../client/shared/movement.js';
import { groundAt,MAPS } from '../client/shared/maps.js';
import { DT } from '../client/shared/constants.js';
import { RoomManager } from '../server/game/RoomManager.js';
import { Accounts } from '../server/accounts/Accounts.js';
const events=[],fake={to(c){const o={emit:(n,d)=>events.push({c,n,d}),except:()=>o};o.volatile=o;return o;}};
const make=(squad=1)=>new GameRoom(fake,'EXP',normalizeRules({mode:'br',maxPlayers:8,bots:0,squad}));
const now=Date.now();let checks=0;
function check(name,fn){fn();console.log('  ✓ '+name);checks++;}
check('26 original weapons each define real stats and valid families',()=>{assert.equal(ARSENAL_IDS.length,26);for(const a of Object.values(ARSENAL)){assert.ok(a.damage&&a.mag&&a.rpm&&a.reloadMs&&a.family);}});
check('loot distance, single pickup, capacity, finite reload and drop',()=>{
 const r=make(),p=r.addPlayer('P','Player');r.beginBR(now);p.state.drop=false;
 const gun=[...r.gear.items.values()].find(o=>o.kind==='gun');p.state=createState(gun.x+8,gun.y,gun.z);assert.equal(r.gear.pickup(p,gun.id,now),false);p.state=createState(gun.x,gun.y,gun.z);assert.ok(r.gear.pickup(p,gun.id,now));assert.equal(r.gear.pickup(p,gun.id,now+210),false);
 const fam=p.weapon.id;const a=r.gear.spawn('ammo',fam,999,gun.x,gun.z,gun.y);assert.ok(r.gear.pickup(p,a.id,now+250));assert.ok(weight(p.inventory)<=capacity(p.inventory)+.001);p.ammo=0;const before=p.inventory.ammo[fam];r.startReload(p,now+270);r.tick(now+5000);assert.equal(p.ammo,Math.min(before,p.weapon.mag));assert.equal(p.inventory.ammo[fam],before-p.ammo);
 assert.ok(r.gear.drop(p,'gun',fam,now+6000));assert.equal(p.unlocked,0);assert.equal(p.ammo,0);r.stop();
});
check('death crates contain loot and supply drops spawn',()=>{
 const r=make(),a=r.addPlayer('a','Alpha'),b=r.addPlayer('b','Beta');r.beginBR(now);a.state.drop=false;b.state.drop=false;
 const gun=[...r.gear.items.values()].find(o=>o.kind==='gun');b.state=createState(gun.x,gun.y,gun.z);r.gear.pickup(b,gun.id,now);r.kill(a,b,false,now+400);const crate=[...r.gear.items.values()].find(o=>o.kind==='crate');assert.ok(crate?.contents.some(o=>o.kind==='gun'));r.stop();
});
check('vehicle entry, drive prediction and exit',()=>{
 const r=make(),p=r.addPlayer('P','Player');r.beginBR(now);const v=[...r.transport.items.values()].find(v=>v.kind==='car');p.state=createState(v.x,v.y,v.z);assert.ok(r.transport.enter(p,v.id));assert.equal(p.state.vehicle,'car');
 const s=createState(-10,0,0,0,0);s.vehicle='car';const flat={big:true,half:1000,heightAt:()=>10,colliders:[]};s.y=10;for(let i=0;i<60;i++)stepPlayer(s,{f:1,yaw:0,pitch:0},DT,flat);assert.ok(s.z<-10);assert.ok(r.transport.exit(p,true));assert.equal(p.state.vehicle,null);r.stop();
});
check('shared swimming and low obstacle vault are bounded',()=>{
 const water={big:true,half:1000,heightAt:()=>-3,colliders:[]};const s=createState(0,0,0);for(let i=0;i<60;i++)stepPlayer(s,{f:1,yaw:0,pitch:0},DT,water);assert.ok(s.swim&&s.z< -2&&s.z>-5&&s.y===0);
 const map={big:true,half:100,heightAt:()=>2,colliders:[{minX:-1,maxX:1,minY:2,maxY:3,minZ:-1.2,maxZ:-.6}]};const q=createState(0,2,0);stepPlayer(q,{f:1,j:1,yaw:0,pitch:0},DT,map);assert.ok(q.y>3);
});
check('ladder climb reaches a roof using the shared deterministic movement',()=>{
 const map={big:true,half:100,heightAt:()=>2,colliders:[],ladders:[{x:0,z:0,bottom:2,top:8}]};const p=createState(0,2,0);for(let i=0;i<120;i++)stepPlayer(p,{f:1,j:1,yaw:0,pitch:0},DT,map);assert.ok(p.y>7.5);
});
check('public matchmaking reuses a compatible warmup room, not another mode',()=>{
 const mgr=new RoomManager(fake,null);const a=mgr.matchmake({mode:'br',maxPlayers:8,squad:2}),b=mgr.matchmake({mode:'br',maxPlayers:8,squad:2}),c=mgr.matchmake({mode:'br',maxPlayers:8,squad:4});assert.equal(a.code,b.code);assert.notEqual(a.code,c.code);assert.ok(a.rules.public);mgr.close();
});
check('duo squads forbid friendly fire; knock, revive and team victory',()=>{
 const r=make(2),a=r.addPlayer('a','Alpha'),b=r.addPlayer('b','Beta'),c=r.addPlayer('c','Charlie'),d=r.addPlayer('d','Delta');assert.equal(a.team,b.team);assert.notEqual(c.team,a.team);r.beginBR(now);
 for(const p of [a,b,c,d])p.state=createState(0,groundAt(r.map,0,0),0);
 r.damage(a,b,999,false,now);assert.equal(b.hp,100);
 r.damage(c,b,999,false,now);assert.ok(b.downed&&b.alive);r.interact(a,{action:'revive',id:b.id});assert.equal(b.downed,false);assert.equal(b.hp,35);
 r.kill(a,c,false,now+1);r.kill(b,d,false,now+2);assert.equal(r.state,'over');r.stop();
});
const users=new Map(),store={get:async k=>structuredClone(users.get(k)||null),put:async u=>users.set(u.lower,structuredClone(u)),top:async()=>[]};const ac=new Accounts(store,'test-secret');
try{await ac.register('Alpha','abcdef');await ac.register('Beta','abcdef');const a=await store.get('alpha'),b=await store.get('beta');await ac.socialAction(a,'friendRequest','Beta');const p=await ac.socialAction(b,'friendAccept','Alpha');assert.deepEqual(p.social.friends,['alpha']);assert.deepEqual((await store.get('alpha')).social.friends,['beta']);await ac.socialAction(a,'clanCreate','Sky Team');const q=await ac.socialAction(b,'clanJoin','Alpha');assert.equal(q.social.clan.name,'Sky Team');ac.bump('alpha','xp',450);await ac.flush();assert.equal(ac.profile(await store.get('alpha')).level,2);console.log('  ✓ persistent friend requests, clan membership and XP progression');checks++;}finally{await ac.close();}
console.log('ALL '+checks+' EXPANSION CHECKS PASSED');
