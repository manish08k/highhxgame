import assert from 'node:assert/strict';
import {MAPS,groundAt,nearbyBoxes} from '../client/shared/maps.js';
import {createState,stepPlayer} from '../client/shared/movement.js';
import {DT} from '../client/shared/constants.js';
import {GameRoom,normalizeRules} from '../server/game/GameRoom.js';
const m=MAPS.island;
let checks=0;
function check(name,fn){fn();console.log('  ✓ '+name);checks++;}
check('dense original island has 20 settlements, varied buildings, furnishings and safe loot positions',()=>{
  assert.equal(m.locations.length+m.districts.length,20);
  assert.ok(m.houses.length>=280);
  assert.ok(new Set(m.houses.map(h=>h.style)).size>=5);
  assert.ok(m.houses.reduce((n,h)=>n+h.lootSpots.length,0)>1700);
  for(const h of m.houses)for(const o of h.lootSpots){
    assert.ok(![...nearbyBoxes(m,o.x,o.z)].some(b=>o.x+.3>b.minX&&o.x-.3<b.maxX&&o.z+.3>b.minZ&&o.z-.3<b.maxZ&&o.y+.90>b.minY&&o.y+.05<b.maxY),'loot obstructed');
  }
});
check('main and local roads have bounded grades throughout the island',()=>{
  for(const [[ax,az],[bx,bz]] of m.roads){
    const len=Math.hypot(bx-ax,bz-az);let prev=groundAt(m,ax,az);
    for(let t=2;t<len;t+=2){const y=groundAt(m,ax+(bx-ax)*t/len,az+(bz-az)*t/len);assert.ok(Math.abs(y-prev)/2<.65,'road grade exceeds 65%');prev=y;}
  }
});
check('wall contact, idle contact and jumping under ceilings cannot teleport to roof',()=>{
  const map={half:100,big:true,heightAt:()=>0,colliders:[
    {minX:-3,maxX:3,minY:0,maxY:6,minZ:-2.2,maxZ:-1.8},
    {minX:-3,maxX:3,minY:2.8,maxY:3.2,minZ:-1.8,maxZ:3}
  ]};
  const p=createState(0,0,0);for(let i=0;i<180;i++)stepPlayer(p,{f:1,s:1,j:i===40,yaw:0,pitch:0},DT,map);
  assert.ok(p.z>=-1.451&&p.y<.001);
  const q=createState(0,0,0);for(let i=0;i<90;i++){stepPlayer(q,{j:i===0,yaw:0,pitch:0},DT,map);assert.ok(q.y<=1.001);}
  const roof=createState(0,5,0);roof.onGround=false;for(let i=0;i<90;i++)stepPlayer(roof,{yaw:0,pitch:0},DT,map);assert.ok(Math.abs(roof.y-3.2)<1e-6);
});
check('ground-floor entrances are walkable and allow actual weapon pickup',()=>{
  const io={to(){const o={emit(){},except:()=>o};o.volatile=o;return o;}};
  const room=new GameRoom(io,'ENTRY',normalizeRules({mode:'br',bots:0,maxPlayers:2}));
  try{
    const p=room.addPlayer('human','Tester'),now=Date.now();room.beginBR(now);
    for(const h of m.houses.filter(h=>h.style==='villa').slice(0,16)){
      p.state=createState(h.x,h.y,h.z+h.d/2+1.5,0,0);
      const gun=[...room.gear.items.values()].find(o=>o.kind==='gun'&&Math.abs(o.x-h.x)<h.w/2&&Math.abs(o.z-h.z)<h.d/2);
      assert.ok(gun);for(let i=0;i<65;i++)stepPlayer(p.state,{f:1,yaw:0,pitch:0},DT,m);
      assert.ok(p.state.z<h.z+h.d/2-.5,'front entry blocked');
      assert.ok(p.state.y<h.y+.6,'teleported');
      assert.ok(room.gear.near(p,gun),'gun not reachable');
    }
  }finally{room.stop();}
});
check('50-player match: spread bot drops, landing, looting and no wall/roof teleportation',()=>{
  const realNow=Date.now,random=Math.random,now=realNow();let rng=31711;Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
  let clock=now;Date.now=()=>clock;
  const io={to(){const o={emit(){},except:()=>o};o.volatile=o;return o;}};
  let room;
  try{
    room=new GameRoom(io,'FIELD',normalizeRules({mode:'br',maxPlayers:50,bots:49}));room.addPlayer('human','Tester');room.beginBR(now);room.gear.nextDrop=Infinity;
    const goals=[...room.players.values()].filter(p=>p.bot).map(p=>p.brain.dropGoal);
    assert.ok(new Set(goals.map(o=>o.join(','))).size>40);
    let invalid=0,roof=0;
    for(let i=0;i<60*60;i++){
      clock=now+i*1000/60;room.tick(clock);
      if(i%60===0)for(const p of room.players.values())if(p.alive&&p.bot&&!p.state.drop){
        const s=p.state;if(s.y>groundAt(m,s.x,s.z)+2.8)roof++;
        if([...nearbyBoxes(room.map,s.x,s.z)].some(b=>s.x+.33>b.minX&&s.x-.33<b.maxX&&s.z+.33>b.minZ&&s.z-.33<b.maxZ&&s.y+1.77>b.minY&&s.y+.02<b.maxY))invalid++;
      }
    }
    const bots=[...room.players.values()].filter(p=>p.bot&&p.alive);
    const armed=bots.filter(p=>p.unlocked).length;
    console.log('    60s: '+bots.length+' alive bots; '+armed+' armed; '+invalid+' wall intersections; '+roof+' elevated samples');
    assert.ok(bots.every(p=>!p.state.drop));assert.ok(armed>=bots.length*.9);assert.equal(invalid,0);assert.ok(roof<10);
  }finally{room?.stop();Date.now=realNow;Math.random=random;}
});
console.log('ALL '+checks+' WORLD REBUILD CHECKS PASSED');
