import { groundAt, nearbyBoxes, rayWorld } from '../../shared/maps.js';
import { rayAABB, raySphere } from '../../shared/ray.js';
import { HIT } from '../../shared/constants.js';

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const add=(a,b,t=1)=>({x:a.x+b.x*t,y:a.y+b.y*t,z:a.z+b.z*t});
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const length=v=>Math.hypot(v.x,v.y,v.z);
const unit=v=>{const n=length(v)||1;return {x:v.x/n,y:v.y/n,z:v.z/n};};
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const direction=(yaw,pitch)=>({x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)});

// Sweep a camera-sized volume from the eye to the desired camera position.
// Expanded collision boxes are conservative (including corners and ceilings).
// Short terrain samples prevent a camera from passing below a steep hillside.
export function cameraClearance(map,eye,offset,radius=.22){
  const max=length(offset);if(max<1e-6)return 0;
  const d=unit(offset);let best=max;
  for(const b of nearbyBoxes(map,eye.x,eye.z,max+radius+1)){
    const t=rayAABB(eye.x,eye.y,eye.z,d.x,d.y,d.z,{
      minX:b.minX-radius,maxX:b.maxX+radius,minY:b.minY-radius,maxY:b.maxY+radius,minZ:b.minZ-radius,maxZ:b.maxZ+radius});
    if(t<best)best=t;
  }
  const floor=t=>eye.y+d.y*t-Math.max(0,groundAt(map,eye.x+d.x*t,eye.z+d.z*t))-radius;
  if(floor(0)<0)return 0;
  let previous=0;
  for(let t=Math.min(.15,best);t<=best;t=Math.min(t+.15,best)){
    if(floor(t)<0){
      let lo=previous,hi=t;for(let i=0;i<8;i++){const mid=(lo+hi)/2;if(floor(mid)>=0)lo=mid;else hi=mid;}
      best=lo;break;
    }
    if(t===best)break;previous=t;
  }
  return Math.max(0,best-(best<max?.07:0));
}

export function thirdPersonPose(map,eye,yaw,pitch,shoulder=1,previous=Infinity,dt=1/60){
  const forward=direction(yaw,pitch),right={x:Math.cos(yaw),y:0,z:-Math.sin(yaw)};
  const offset=add(add({x:0,y:.42,z:0},forward,-3.85),right,shoulder*1.06);
  const max=length(offset),safe=cameraClearance(map,eye,offset);
  // Move inward immediately; ease back out when an obstruction clears.
  const boom=Math.min(safe,Number.isFinite(previous)?previous+Math.max(0,dt)*9:max);
  if(boom<1.15)return {position:{...eye},forward,boom,third:false};
  const position=add(eye,offset,boom/max);
  // A modest convergence distance keeps the aiming point clear of the avatar.
  const look=add(eye,forward,32);
  return {position,forward:unit(sub(look,position)),boom,third:true};
}

function targetDistance(o,d,p){
  const a=[o.x,o.y,o.z,d.x,d.y,d.z],c=p.c??0;
  if(c===2){
    const fx=-Math.sin(p.yaw||0),fz=-Math.cos(p.yaw||0);
    return Math.min(...[...HIT.proneBody,HIT.proneHead].map(([dist,r])=>raySphere(...a,p.x+fx*dist,p.y+HIT.proneY,p.z+fz*dist,r)));
  }
  const crouch=c===1;
  return Math.min(rayAABB(...a,{minX:p.x-HIT.bodyHalf,maxX:p.x+HIT.bodyHalf,minY:p.y,maxY:p.y+(crouch?HIT.crouchBodyHeight:HIT.bodyHeight),minZ:p.z-HIT.bodyHalf,maxZ:p.z+HIT.bodyHalf}),
    raySphere(...a,p.x,p.y+(crouch?HIT.crouchHeadY:HIT.headY),p.z,HIT.headR));
}

// Aim at the exact camera ray's intersection, not at the camera's position.
// No snap-to-target or expanded hitbox; server still casts from the player's eye
// and independently decides every hit, including obstructed shots.
export function thirdPersonAim(map,eye,pose,yaw,pitch,range,targets=[]){
  if(!pose.third)return {yaw,pitch,blocked:false};
  const o=pose.position,d=pose.forward,base=direction(yaw,pitch);
  const limit=range+pose.boom+1;
  let nearest=rayWorld(map,o.x,o.y,o.z,d.x,d.y,d.z,limit);
  for(const target of targets){
    const t=targetDistance(o,d,target);if(t<nearest)nearest=t;
  }
  const target=add(o,d,nearest),delta=sub(target,eye),dist=length(delta);
  // Camera can be behind a nearby obstruction which the player cannot aim toward.
  if(dist<.08||dot(delta,base)<.05)return {yaw,pitch,blocked:true};
  const v=unit(delta);
  const wall=rayWorld(map,eye.x,eye.y,eye.z,v.x,v.y,v.z,dist);
  return {yaw:Math.atan2(-v.x,-v.z),pitch:clamp(Math.asin(clamp(v.y,-1,1)),-1.5,1.5),blocked:wall<dist-.1};
}
