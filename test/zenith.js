import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {NavMesh} from '../server/game/NavMesh.js';
import {ReplayVault,ReplayRecorder} from '../server/game/Replay.js';
import {createServer} from '../server/index.js';
import {regionConfig} from '../server/regions.js';
import {sampleGait,validateGait} from '../client/js/entities/MotionCapture.js';
import {io as connect} from 'socket.io-client';

let checks=0;const pass=s=>{checks++;console.log(' ✓ '+s);};
const obstacle={minX:-1,maxX:1,minY:0,maxY:3,minZ:-4,maxZ:4};
const map={half:25,colliders:[obstacle],broken:new Set()};
const nav=new NavMesh(map);const start={x:-6,y:0,z:0},end={x:6,y:0,z:0};assert.equal(nav.segment(start,end),false);
const route=nav.path(start,end);assert.ok(route?.length>1);let previous=start;for(const step of route){assert.ok(nav.segment(previous,step));previous=step;}
map.colliders=[];map.broken.add('one');assert.equal(nav.path(start,end).length,1);pass('triangulated navigation routes around obstruction and invalidates after destruction');

const fake={mode:'br',map:{id:'island'},players:new Map([['a',{id:'a',name:'Alpha',state:{x:0,y:1,z:0,yaw:0},weapon:{id:'ar'},alive:true,hp:100,kills:0}]])};
const rec=new ReplayRecorder(fake,1000);rec.sample(1000);fake.players.get('a').state.x=9;rec.event('elimination',{att:'a',victim:'b'},1300);rec.sample(1500);const vault=new ReplayVault({ttl:100});
const id=vault.add(rec.finish(2000,{id:'a'}),2000);const data=JSON.parse(gunzipSync(vault.get(id,2050).data));assert.equal(data.frames[0][0],0);assert.equal(data.frames.at(-1)[0],1000);assert.equal(data.frames[1][1][0][1],90);assert.equal(data.events.length,1);assert.equal(vault.get(id,2200),null);pass('full recording timeline, events, compression and expiry');

const bad=regionConfig({HX_REGION:'west',HX_REGIONS:JSON.stringify([{id:'west',url:'https://west.example.com'},{id:'bad',url:'https://foo:secret@example.com'},{id:'wrong',url:'http://example.com'}])});assert.equal(bad.regions.length,1);assert.equal(bad.region,'west');pass('regional config sanitizes invalid endpoints');

const g=readFileSync(new URL('../client/assets/operator-shell.glb',import.meta.url));assert.equal(g.toString('ascii',0,4),'glTF');const doc=JSON.parse(g.toString('utf8',20,20+g.readUInt32LE(12)));assert.equal(doc.skins[0].joints.length,9);assert.ok(doc.meshes[0].primitives[0].attributes.WEIGHTS_0);assert.equal(validateGait({version:1,frames:[]}),null);const synthetic=Array.from({length:12},(_,i)=>Array(6).fill(i/12));assert.equal(sampleGait(Math.PI,validateGait({version:1,frames:synthetic}))[0],.5);pass('original skinned GLB and optional gait resampling');

function memory(){const users=new Map();return {get:async k=>structuredClone(users.get(k)||null),put:async u=>users.set(u.lower,structuredClone(u)),top:async()=>[]};}
const a=createServer({store:memory(),regions:{region:'west',regions:[]}}),b=createServer({store:memory(),regions:{region:'east',regions:[]}});
const sockets=[];
try{
  await Promise.all([a,b].map(x=>new Promise(r=>x.server.listen(0,'127.0.0.1',r))));
  const url=x=>'http://127.0.0.1:'+x.server.address().port,base=url(a);
  const request=async(path,body,token)=>{const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
  assert.equal((await fetch(base+'/health').then(r=>r.json())).region,'west');assert.equal((await fetch(url(b)+'/health').then(r=>r.json())).region,'east');
  pass('two independently listening regional servers identify their actual region');
  const users=[];for(const name of ['Alpha','Bravo','Charlie','Delta']){const r=await request('/api/register',{name,password:'password123'});assert.equal(r.status,200);users.push(r.data);}
  assert.equal((await request('/api/tournaments',{size:4})).status,401);
  const t=(await request('/api/tournaments',{size:4},users[0].token)).data;assert.ok(t.id);
  for(let i=1;i<4;i++)assert.equal((await request('/api/tournaments/'+t.id+'/join',{},users[i].token)).status,200);
  assert.equal((await request('/api/tournaments/'+t.id+'/start',{},users[1].token)).status,403);
  const started=await request('/api/tournaments/'+t.id+'/start',{},users[0].token);assert.equal(started.status,200);const event=a.manager.tournaments.get(t.id);
  assert.equal(event.rounds[0].length,2);assert.equal(b.manager.rooms.size,0);
  const join=async(token,room,name)=>{const s=connect(base,{transports:['websocket'],forceNew:true});sockets.push(s);await new Promise((resolve,reject)=>{s.once('connect',resolve);s.once('connect_error',reject);});const send=(n,d)=>new Promise(r=>s.emit(n,d,r));const lobby=await send('joinRoom',{code:room.code});assert.equal(lobby.ok,true);return await send('join',{token,name});};
  for(let round=0;round<2;round++){
    for(const match of event.rounds[round]){
      if(round===0&&match===event.rounds[0][0]){const denied=await join(null,match.room,'Intruder');assert.equal(denied.ok,false);}
      const left=users.find(u=>u.profile.name.toLowerCase()===match.a),right=users.find(u=>u.profile.name.toLowerCase()===match.b);
      assert.equal((await join(left.token,match.room,left.profile.name)).ok,true);assert.equal(match.room.state,'waiting');
      assert.equal((await join(right.token,match.room,right.profile.name)).ok,true);assert.equal(match.room.state,'playing');
      match.room.tick(Date.now());const winner=[...match.room.players.values()].find(p=>p.userLower===match.a);winner.kills=5;match.room.endMatch(Date.now()+1000,winner);
      assert.equal(match.winner,match.a);assert.ok(match.replayId);const response=await fetch(base+'/api/replay/'+match.replayId);assert.equal(response.status,200);const recorded=await response.json();assert.equal(recorded.winner.id,winner.id);assert.ok(recorded.frames.length>=2);
    }
  }
  assert.equal(event.status,'complete');assert.equal(event.winner,'alpha');pass('authenticated 4-person bracket, reserved real Socket.IO duels, results, final and downloaded replay');
}finally{for(const s of sockets)s.disconnect();for(const x of [a,b]){x.manager.close();await x.accounts.close();x.io.close();x.server.close();}}
console.log('ALL '+checks+' ZENITH CHECKS PASSED');
