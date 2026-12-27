import assert from 'node:assert/strict';
import {GameRoom,normalizeRules} from '../server/game/GameRoom.js';
import {createState,stepPlayer} from '../client/shared/movement.js';
import {MAPS,groundAt,nearbyBoxes,matchMap} from '../client/shared/maps.js';
import {WEAPONS} from '../client/shared/weapons.js';
import {RoomManager} from '../server/game/RoomManager.js';
const events=[],io={to(){const o={emit:(n,d)=>events.push([n,d]),except:()=>o};o.volatile=o;return o;}};
const now=Date.now();let count=0;
const room=(mode,opts={})=>new GameRoom(io,'TEST',normalizeRules({mode,maxPlayers:8,bots:0,...opts}));
const check=(name,fn)=>{fn();console.log('  ✓ '+name);count++;};
check('deployment aircraft moves, stays authoritative and supports manual or automatic exit',()=>{
 const r=room('br'),a=r.addPlayer('a','Alpha'),b=r.addPlayer('b','Beta');r.beginBR(now);
 assert.ok(a.state.plane&&a.state.drop&&!a.unlocked);const x=a.state.x;r.tick(now+2000);assert.notEqual(x,a.state.x);assert.equal(a.state.y,r.flight.y);
 a.queue.push({seq:1,j:1,yaw:0,pitch:0});r.tick(now+3000);assert.ok(!a.state.plane&&a.state.drop);assert.ok(b.state.plane);
 r.tick(now+25000);assert.ok(!b.state.plane&&b.state.drop);r.stop();
});
check('supply plane releases a falling crate which only becomes loot on landing',()=>{
 const r=room('br');r.addPlayer('a','Alpha');r.beginBR(now);r.zone.cx=0;r.zone.cz=0;r.zone.r=1;r.gear.nextDrop=now;
 r.gear.tick(now);assert.ok(r.gear.cargo?.plane);r.gear.tick(now+10000);assert.ok(r.gear.cargo.drop.y>r.gear.cargo.ty);assert.ok(![...r.gear.items.values()].some(v=>v.kind==='drop'));
 r.gear.tick(now+21000);assert.ok([...r.gear.items.values()].some(v=>v.kind==='drop'));assert.equal(r.gear.cargo,null);r.stop();
});
check('destructible geometry is isolated per match and removed from collision',()=>{
 const a=room('br'),b=room('br'),box=a.map.colliders.find(v=>v.type==='glass');const x=(box.minX+box.maxX)/2,z=(box.minZ+box.maxZ)/2;
 assert.ok([...nearbyBoxes(a.map,x,z,1)].includes(box));a.breakObject(box,100);assert.ok(![...nearbyBoxes(a.map,x,z,1)].includes(box));assert.ok([...nearbyBoxes(b.map,x,z,1)].includes(box));assert.equal(MAPS.island.broken,undefined);a.stop();b.stop();
});
check('lift requires proximity; travels to roof with authoritative vertical motion',()=>{
 const r=room('br'),p=r.addPlayer('a','Alpha');r.beginBR(now);const l=r.map.lifts[0];
 p.state=createState(0,0,0);r.interact(p,{action:'lift',id:l.id});assert.ok(!p.lift);
 p.state=createState(l.x,l.bottom,l.z);r.interact(p,{action:'lift',id:l.id});assert.ok(p.lift);const start=p.lift.start;r.tick(start+2500);assert.ok(p.state.y>l.bottom&&p.state.y<l.top);
 r.tick(start+5100);assert.ok(!p.lift&&Math.abs(p.state.y-l.top)<.1);r.stop();
});
check('bunker floor and upper story have real collision and enterable lower corridor',()=>{
 const m=MAPS.island,b=m.houses.find(o=>o.kind==='bunker');assert.ok(b);assert.equal(groundAt(m,b.x,b.z),13);
 assert.ok(m.colliders.some(v=>v.type==='houseroof'&&v.minY>13&&v.minX<=b.x&&v.maxX>=b.x&&v.minZ<=b.z&&v.maxZ>=b.z));
 assert.ok(m.ladders.length>1);
});
check('clash arena eliminates players until round reset and first four rounds wins',()=>{
 const r=room('clash'),a=r.addPlayer('a','Alpha'),b=r.addPlayer('b','Beta');assert.equal(r.rules.maxPlayers,8);assert.notEqual(a.team,b.team);
 for(let i=0;i<4;i++){r.kill(a,b,false,now+i*10000);if(i<3){assert.equal(b.respawnAt,0);assert.ok(r.roundAt);r.tick(r.roundAt+1);assert.ok(b.alive);}}
 assert.equal(r.state,'over');assert.equal(r.teamKills[a.team],4);r.stop();
});
check('gun game advances weapons and sniper mode blocks other weapons',()=>{
 const r=room('gun'),a=r.addPlayer('a','Alpha'),b=r.addPlayer('b','Beta');assert.equal(a.weapon.id,'smg');r.handleSwitch(a,'sn');assert.equal(a.weapon.id,'smg');r.kill(a,b,false,now);assert.equal(a.weapon.id,'ar');r.stop();
 const sn=room('sniper'),p=sn.addPlayer('a','Alpha');assert.equal(p.weapon.id,'sn');sn.handleSwitch(p,'ar');assert.equal(p.weapon.id,'sn');sn.stop();
});
check('CTF flags can be stolen, carried, captured and reset',()=>{
 const r=room('ctf'),a=r.addPlayer('a','Alpha'),b=r.addPlayer('b','Beta');r.stepFlags(now);const target=r.flags[1-a.team],home=r.flags[a.team];a.state=createState(target.x,0,target.z);b.state=createState(0,0,0);r.stepFlags(now+1);assert.equal(target.carrier,a.id);a.state=createState(home.x,0,home.z);r.stepFlags(now+2);assert.equal(r.teamKills[a.team],1);assert.equal(target.carrier,null);assert.equal(target.x,target.bx);r.stop();
});
check('zombie waves are cooperative and reset between waves',()=>{
 const r=room('zombie',{bots:2}),a=r.addPlayer('a','Alpha'),b=r.addPlayer('b','Beta');assert.equal(a.team,0);assert.equal(b.team,0);for(const p of r.players.values())if(p.bot){assert.equal(p.team,1);r.kill(a,p,false,now);}
 assert.ok(r.roundAt);r.tick(r.roundAt+1);assert.equal(r.round,2);assert.ok([...r.players.values()].every(p=>p.alive));r.stop();
});
check('rank bands and arena variants keep matchmaking rooms separate',()=>{
 const m=new RoomManager(io,null);const a=m.matchmake({mode:'ranked',rankBand:1}),b=m.matchmake({mode:'ranked',rankBand:2}),c=m.matchmake({mode:'br'});assert.notEqual(a.code,b.code);assert.notEqual(a.code,c.code);assert.equal(a.code,m.matchmake({mode:'ranked',rankBand:1}).code);m.close();
});
check('melee hits only a nearby enemy, and respects cooldown',()=>{
 const r=room('ffa'),a=r.addPlayer('a','Alpha'),b=r.addPlayer('b','Beta');a.state=createState(0,0,5,0,0);b.state=createState(0,0,3.4);a.history=[];b.history=[];b.protectedUntil=0;
 assert.ok(r.melee(a,now));assert.equal(b.hp,65);assert.equal(r.melee(a,now+100),false);r.stop();
});
console.log('ALL '+count+' VANGUARD CHECKS PASSED');
