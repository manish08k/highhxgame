import assert from 'node:assert/strict';
import { cameraClearance, thirdPersonPose, thirdPersonAim } from '../client/js/core/ThirdPerson.js';
import { rayWorld, groundAt, MAPS } from '../client/shared/maps.js';
let passed=0;
const check=(name,fn)=>{fn();console.log('  ✓ '+name);passed++;};
const map={colliders:[]};
const eye={x:0,y:1.65,z:0},wall=(x,z,w,d,h=4)=>({minX:x-w/2,maxX:x+w/2,minY:0,maxY:h,minZ:z-d/2,maxZ:z+d/2});
const d=(yaw,pitch)=>({x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)});
check('third person puts the camera behind and to either side of the character',()=>{
 const r=thirdPersonPose(map,eye,0,0,1),l=thirdPersonPose(map,eye,0,0,-1);
 assert.ok(r.third&&l.third);assert.ok(r.position.z>2.9&&l.position.z>2.9);assert.ok(r.position.x>.85&&l.position.x<-.85);
 assert.ok(Math.abs(r.position.x+l.position.x)<1e-8);
 assert.ok(thirdPersonPose(map,eye,Math.PI/2,0,1).position.x>2.9);
});
check('camera sweep stops before walls and recovers gradually',()=>{
 const blocked={colliders:[wall(0,2,8,.4)]};const a=thirdPersonPose(blocked,eye,0,0,1);
 assert.ok(a.third&&a.position.z<1.55);const b=thirdPersonPose(map,eye,0,0,1,a.boom,1/60);
 assert.ok(b.boom>a.boom&&b.boom<a.boom+.16);
 const near={colliders:[wall(0,.6,8,.15)]};
 assert.equal(thirdPersonPose(near,eye,0,0).third,false);
});
check('camera cannot pass below the terrain or above a low ceiling',()=>{
 const terrain={colliders:[],heightAt:(x,z)=>z*.8};
 const off={x:0,y:-.4,z:4};const t=cameraClearance(terrain,eye,off);assert.ok(t>0&&t<2);
 const ceiling={colliders:[{minX:-5,maxX:5,minY:1.9,maxY:2.3,minZ:-5,maxZ:5}]};
 assert.ok(cameraClearance(ceiling,eye,{x:0,y:1,z:3})<.2);
});
check('third person aim converges on the exact central-ray player hit',()=>{
 const r=thirdPersonPose(map,eye,0,0);
 const p={x:r.position.x+r.forward.x*14,y:r.position.y+r.forward.y*14-1.2,z:r.position.z+r.forward.z*14,c:0,yaw:0};
 const a=thirdPersonAim(map,eye,r,0,0,150,[p]),v=d(a.yaw,a.pitch);
 assert.ok(!a.blocked);const t=(p.z-eye.z)/v.z;
 assert.ok(Math.abs(eye.x+v.x*t-p.x)<.45);
 assert.ok(eye.y+v.y*t>p.y&&eye.y+v.y*t<p.y+2);
});
check('third person aim detects cover between the player and the camera target',()=>{
 const r=thirdPersonPose(map,eye,0,0,1),m={colliders:[wall(0,-.7,.4,.15)]};
 const a=thirdPersonAim(m,eye,r,0,0,150,[]);assert.ok(a.blocked);
 const v=d(a.yaw,a.pitch);assert.ok(rayWorld(m,eye.x,eye.y,eye.z,v.x,v.y,v.z,150)<2);
});
check('fallback preserves the first person firing angles',()=>{
 const r=thirdPersonPose({colliders:[wall(0,.5,10,.15)]},eye,.1,.12,1);
 assert.equal(r.third,false);
 assert.deepEqual(thirdPersonAim(map,eye,r,.1,.12,150),{yaw:.1,pitch:.12,blocked:false});
});
check('island camera stays above ground across slopes, pitch extremes and settlements',()=>{
 for(const loc of MAPS.island.locations)for(const yaw of [0,1,2,3,4,5])for(const pitch of [-1.4,-.3,.3,1.4]){
   const e={x:loc.x+12,y:groundAt(MAPS.island,loc.x+12,loc.z)+1.65,z:loc.z};
   const p=thirdPersonPose(MAPS.island,e,yaw,pitch,1);
   assert.ok(Number.isFinite(p.boom));assert.ok(p.position.y>=groundAt(MAPS.island,p.position.x,p.position.z)-.01);
 }
});
console.log('ALL '+passed+' CAMERA CHECKS PASSED');
