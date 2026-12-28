import assert from 'node:assert/strict';
import {createLocomotion,locomotionFrame,solveLeg,footCycle,gaitParameters,supportHeight} from '../client/js/entities/Locomotion.js';
import {SnapshotClock} from '../client/js/net/SnapshotClock.js';
import {LocalPlayer} from '../client/js/entities/LocalPlayer.js';
import {createState,stepPlayer,isPlayerClear} from '../client/shared/movement.js';
import {getMap} from '../client/shared/maps.js';
const flat={half:400,big:false,colliders:[],heightAt:()=>0};
const near=(a,b,e=.001)=>assert(Math.abs(a-b)<=e,`${a} != ${b}`);
let passed=0;function check(name,fn){fn();passed++;console.log(' ✓ '+name);}
check('stride cycle continuous and distance-driven',()=>{
  for(const speed of [2.6,5.2,8.2]){const p=gaitParameters(speed);near(footCycle(0,p).offset,footCycle(1-1e-7,p).offset);near(footCycle(p.contact-1e-7,p).offset,footCycle(p.contact,p).offset);near(footCycle(p.contact+1e-7,p).lift,0);}
});
check('sprint plants boots in world space at 30/60/120 fps; IK has fixed leg lengths',()=>{
  for(const fps of [30,60,120])for(const speed of [2.6,5.2,8.2]){
    const s=createLocomotion(),dt=1/fps;let last=[null,null],max=0,contacts=0;
    for(let i=0;i<fps*4;i++){
      const z=-i*speed*dt,frame=locomotionFrame(s,{x:0,y:0,z,vx:0,vz:-speed,dt,grounded:true,map:flat});
      for(let j=0;j<2;j++){const f=frame.feet[j],r=solveLeg({x:j===0?-.105:.105,y:frame.hip,z:0},f),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
        near(dist(r.knee,{x:j===0?-.105:.105,y:frame.hip,z:0}),.42);near(dist(r.knee,r.ankle),.36);
        if(i>fps&&f.contact){near(f.y,.125);if(last[j]){max=Math.max(max,Math.abs(last[j].z-(z+f.z)));contacts++;}near(r.ankle.y,.125,.025);}
        last[j]=f.contact?{z:z+f.z}:null;
      }
    }
    assert(contacts>fps,'not enough planted frames');assert(max<.055,`foot slides ${max} at ${fps} fps / ${speed} m/s`);
  }
});
check('strafe, backward, turning, idle, airborne and teleport transitions remain finite',()=>{
  const s=createLocomotion();let x=0,z=0;
  for(let i=0;i<600;i++){const stage=Math.floor(i/100),vx=[5,-5,0,0,0,0][stage],vz=[0,0,5,0,0,0][stage],yaw=i*.012;x+=vx/60;z+=vz/60;if(i===500)x+=100;
    const f=locomotionFrame(s,{x,y:0,z,vx,vz,yaw,grounded:stage!==4,dt:1/60,map:flat});
    assert([f.hip,f.phase,...f.feet.flatMap(p=>[p.x,p.y,p.z])].every(Number.isFinite));if(stage===3&&i>340)near(f.strength,0,.002);
  }
});
check('foot support is confined to reachable terrain and floor elevation',()=>{
  const map={...flat,colliders:[{minX:0,maxX:2,minY:0,maxY:.23,minZ:0,maxZ:2},{minX:0,maxX:2,minY:.23,maxY:4,minZ:0,maxZ:2}]};
  near(supportHeight(map,1,1,0),.23);near(supportHeight(map,3,3,0),0);
});
check('swept capsule cannot tunnel, and slides parallel to walls',()=>{
  const map={...flat,colliders:[{minX:-4,maxX:4,minY:0,maxY:5,minZ:-2.1,maxZ:-2}]};
  const s=createState(0,0,0);stepPlayer(s,{f:1,s:1,yaw:0,pitch:0},.5,map);assert(s.z>=-1.66&&s.z<-1.55);assert(isPlayerClear(s,map));
  const x=s.x;stepPlayer(s,{f:1,r:1,s:1,yaw:0,pitch:0},.3,map);assert(s.x>x+.5);assert(isPlayerClear(s,map));
});
check('authoritative reconciliation exact; stale acknowledgement ignored; easing decays',()=>{
  const p=new LocalPlayer(flat);p.spawn({x:0,y:0,z:0,yaw:0});const inp=p.tick({f:true},0,0);p.tick({f:true},0,0);
  const sv={sq:inp.seq,x:.12,y:0,z:-.12,vx:0,vy:0,vz:-5.2,g:1,c:0,sl:0,sd:0,sx:0,sz:0};
  const expected=createState(sv.x,0,sv.z);expected.vz=sv.vz;stepPlayer(expected,p.pending[1],undefined,flat);p.reconcile(sv);
  near(p.state.x,expected.x);near(p.state.z,expected.z);const old=p.state.x;p.reconcile({...sv,sq:0,x:90});near(p.state.x,old);
  assert(p.pending.length===1);p.tickVisual(.5);near(p.offset.x,0,.0002);
});
check('adaptive snapshot timeline rejects stale packets and never moves backward',()=>{
  const c=new SnapshotClock();let t=0,last=-Infinity;
  for(let i=1;i<=80;i++){t+=i%4===0?93:34;assert(c.receive(100000+i*50,t));assert(!c.receive(100000+i*50-1,t));const rendered=c.render(t);assert(rendered>=last&&rendered<=c.lastServer+30);last=rendered;}
  c.reset();assert(c.receive(20,1));
});
check('new courtyard props share collision data and keep all spawn points clear',()=>{
  const map=getMap('island'),props=map.colliders.filter(b=>b.type==='streetbench'||b.type==='planter');assert(props.length>=60);
  for(const b of props)for(const [x,z] of map.spawns)assert(!(x+.35>b.minX&&x-.35<b.maxX&&z+.35>b.minZ&&z-.35<b.maxZ));
  for(const b of props.slice(0,30))assert(!isPlayerClear({x:(b.minX+b.maxX)/2,y:b.minY,z:(b.minZ+b.maxZ)/2,stance:0},map));
  console.log('   '+props.length+' shared courtyard colliders, '+map.houses.length+' buildings');
});
console.log('ALL '+passed+' TITAN CHECKS PASSED');
