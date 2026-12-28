import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ChunkStreamer,occludedByBox} from '../client/js/world/ChunkStreamer.js';
import {solveArm,avatarLOD} from '../client/js/entities/Locomotion.js';
import {parseNativeKTX2} from '../client/shared/ktx2.js';
import {replayInputs} from '../client/shared/physicsReplay.js';
import {createState,stepPlayer} from '../client/shared/movement.js';
import {getMap,matchMap,groundAt} from '../client/shared/maps.js';
import {LocalPlayer} from '../client/js/entities/LocalPlayer.js';
let passed=0;const check=(name,fn)=>{fn();passed++;console.log(' ✓ '+name);};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
check('arm IK preserves both physical lengths through movement and unreachable targets',()=>{
  const shoulder={x:.216,y:-.008,z:.018};for(let i=0;i<1000;i++){const wrist={x:Math.sin(i)*.8,y:Math.cos(i)*.9,z:Math.sin(i*.3)*.75},pole={x:.32,y:-.25,z:.06},r=solveArm(shoulder,wrist,pole);
    assert(Math.abs(dist(r.elbow,shoulder)-.26)<1e-8);assert(Math.abs(dist(r.wrist,r.elbow)-.25)<1e-8);}
});
check('detail tiers use hysteresis',()=>{assert.equal(avatarLOD(35,0),1);assert.equal(avatarLOD(30,1),1);assert.equal(avatarLOD(25,1),0);assert.equal(avatarLOD(90,1),2);assert.equal(avatarLOD(80,2),2);assert.equal(avatarLOD(70,2),1);});
check('chunk residency is bounded and responds to movement, with cleanup',()=>{
  const stream=new ChunkStreamer({size:160,detail:120,view:200,budget:2});let active=0;for(let i=0;i<25;i++)stream.add(i*160,0,()=>{active++;return{remove(){active--;}};},{near:true});
  for(let i=0;i<10;i++)stream.update(0,0);assert(active>0&&active<6);const old=stream.stats.loaded;
  for(let i=0;i<10;i++)stream.update(2000,0);assert(active<6&&active>0);assert.equal(active,stream.stats.loaded);assert(old<6);stream.dispose();assert.equal(active,0);
});
check('occlusion is conservative: only fully hidden decoration qualifies',()=>{
  const c={x:0,y:1,z:0},box={minX:-2,maxX:2,minY:0,maxY:3,minZ:2,maxZ:3};
  assert(occludedByBox(c,[{x:.5,y:1,z:8},{x:-.5,y:2,z:8}],box));
  assert(!occludedByBox(c,[{x:0,y:1,z:1}],box));assert(!occludedByBox(c,[{x:12,y:1,z:6}],box));
});
check('all 6 native KTX2 textures contain valid BC1/ETC2 mips and reject corrupted files',()=>{
  for(const kind of ['grass','asphalt','textile'])for(const extension of ['bc1','etc2']){
    const b=fs.readFileSync(new URL('../client/assets/'+kind+'-'+extension+'.ktx2',import.meta.url));const buf=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),d=parseNativeKTX2(buf);
    assert.equal(d.width,256);assert.equal(d.height,256);assert.equal(d.mipmaps.length,9);assert.equal(d.format,extension==='bc1'?134:148);assert(d.mipmaps.at(-1).width===1);assert(d.mipmaps.reduce((a,m)=>a+m.data.length,0)<45000);assert.throws(()=>parseNativeKTX2(buf.slice(0,100)));
  }
});
check('original GLB mesh tiers share a 9-joint rig and reduce vertex count',()=>{
  let previous=Infinity;
  for(const s of ['','-medium','-low']){const b=fs.readFileSync(new URL('../client/assets/operator-shell'+s+'.glb',import.meta.url));assert.equal(b.toString('ascii',0,4),'glTF');const json=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));const n=json.accessors[json.meshes[0].primitives[0].attributes.POSITION].count;assert(n<previous);previous=n;assert.equal(json.skins[0].joints.length,9);}
});
check('worker replay matches authoritative physics across slopes and inputs',()=>{
  const map=matchMap(getMap('island')),[x,z]=map.spawns[0],base=createState(x,groundAt(map,x,z),z,0,0),inputs=Array.from({length:90},(_,seq)=>({seq,f:1,s:1,j:seq===20,yaw:seq*.012,pitch:0}));
  const expected={...base};inputs.forEach(i=>stepPlayer(expected,i,undefined,map));assert.deepEqual(replayInputs(base,inputs,map),expected);
});
check('late worker results cannot correct a spawned or newer snapshot',()=>{
  const map=getMap('yard'),p=new LocalPlayer(map);p.spawn({x:0,y:0,z:0,yaw:0});p.workerReady=true;p.worker={postMessage(){}};
  for(let i=0;i<12;i++)p.tick({f:1},0,0);
  const snapshot={sq:0,x:0,y:0,z:0,vx:0,vy:0,vz:0,g:1,c:0,sl:0,sd:0,sx:0,sz:0};p.reconcile(snapshot);assert(p.job);const id=p.job.id;
  p.spawn({x:4,y:0,z:4,yaw:0});p.finishReplay({id,state:{x:999,y:999,z:999}});assert.equal(p.state.x,4);assert.equal(p.job,null);
});
console.log('ALL '+passed+' NEXUS CHECKS PASSED');
