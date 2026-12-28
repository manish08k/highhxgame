// Distance-driven, directional locomotion for both local and remote avatars.
// Authoritative motion is never changed by this visual controller.
import {groundAt,nearbyBoxes} from '../../shared/maps.js';
const TAU=Math.PI*2,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),wrap=t=>((t%1)+1)%1;
export function gaitParameters(speed,crouch=0,sprint=false){
  const run=clamp((speed-3.4)/4.8,0,1),c=clamp(crouch,0,1);
  // Full stride span and duty factor. During stance the foot travels exactly
  // the distance the root travels; no animation-speed multiplier.
  const distance=(1.55+1.49*run)*(1-.34*c);
  const contact=(.60-.30*run)+.07*c;
  return {distance,contact,lift:(.115+.175*run)*(1-.38*c),run,hip:.92-.31*c-(.065+.085*run)*clamp(speed/2.5,0,1)};
}
export function footCycle(phase,p){
  const t=wrap(phase),reach=p.distance*p.contact*.5;
  if(t<p.contact)return {offset:-reach+p.distance*t,lift:0,contact:true};
  const s=(t-p.contact)/(1-p.contact),u=s*s*(3-2*s);
  return {offset:reach*(1-2*u),lift:p.lift*Math.sin(Math.PI*s)**1.18,contact:false};
}
export function supportHeight(map,x,z,rootY){
  if(!map)return rootY;
  let gy=Math.max(0,groundAt(map,x,z)),best=Math.abs(gy-rootY)<=.34?gy:null;
  for(const b of nearbyBoxes(map,x,z,.08)){
    if(x<b.minX||x>b.maxX||z<b.minZ||z>b.maxZ||Math.abs(b.maxY-rootY)>.27)continue;
    if(best===null||b.maxY>best)best=b.maxY;
  }
  return best===null?rootY:best;
}
export function createLocomotion(){return {phase:0,last:null,dirX:0,dirZ:-1,strength:0,anchors:[null,null],contacts:[false,false],steps:0};}
export function locomotionFrame(s,{x=0,y=0,z=0,yaw=0,vx=0,vz=0,dt=1/60,crouch=0,grounded=true,sprint=false,map,preview=false}){
  const velocity=Math.hypot(vx,vz),dx=s.last?x-s.last.x:0,dz=s.last?z-s.last.z:0;
  let travel=preview?velocity*dt:Math.hypot(dx,dz);s.last={x,y,z};
  const teleport=travel>Math.max(.9,dt*14);if(teleport){travel=0;s.anchors=[null,null];s.contacts=[false,false];s.strength=0;}
  const speed=preview?velocity:dt>0?Math.min(velocity+1,travel/dt):0;
  const moving=grounded&&(speed>.12||velocity>.3&&travel>.002);
  const blend=1-Math.exp(-dt*(moving?14:18));s.strength+=(moving?1-s.strength:-s.strength)*blend;
  if(!grounded){s.anchors=[null,null];s.contacts=[false,false];s.strength=0;}
  if(travel>.001&&!preview){const wx=dx/travel,wz=dz/travel,k=1-Math.exp(-dt*19);s.dirX+=(wx-s.dirX)*k;s.dirZ+=(wz-s.dirZ)*k;}else if(preview&&velocity){s.dirX=vx/velocity;s.dirZ=vz/velocity;}
  const mag=Math.hypot(s.dirX,s.dirZ)||1,wx=s.dirX/mag,wz=s.dirZ/mag,cy=Math.cos(yaw),sy=Math.sin(yaw);
  const mx=wx*cy-wz*sy,mz=wx*sy+wz*cy;
  const param=gaitParameters(velocity,crouch,sprint);if(grounded)s.phase=wrap(s.phase+travel/param.distance);
  const hips=param.hip + .023*Math.cos(s.phase*TAU*2)*s.strength*param.run;
  const result={phase:s.phase*TAU,strength:s.strength,hip:.92-.31*crouch+(hips-(.92-.31*crouch))*s.strength,moveX:mx,moveZ:mz,run:param.run,feet:[]};
  for(let i=0;i<2;i++){
    const side=i===0?-1:1,f=footCycle(s.phase+i*.5,param),offset=f.offset*s.strength;
    let lx=side*.105-mx*offset,lz=-mz*offset; // back during stance, forward during recovery
    let tx=x+lx*cy+lz*sy,tz=z-lx*sy+lz*cy;
    const was=s.contacts[i];const contact=f.contact&&moving&&s.strength>.35;
    if(!contact||preview)s.anchors[i]=null;
    if(contact&&!preview){
      if(!s.anchors[i])s.anchors[i]={x:tx,z:tz};
      const anchor=s.anchors[i],ax=anchor.x-x,az=anchor.z-z;
      if(Math.hypot(ax,az)<.57){tx=anchor.x;tz=anchor.z;lx=ax*cy-az*sy;lz=ax*sy+az*cy;}
      else s.anchors[i]={x:tx,z:tz}; // turn/step reach safety
    }
    if(contact&&!was)s.steps++;
    s.contacts[i]=contact;
    const base=grounded?supportHeight(map,tx,tz,y):y;
    result.feet.push({x:lx,y:Math.max(-.24,Math.min(.24,base-y))+.125+f.lift*s.strength,z:lz,contact});
  }
  // Lower the pelvis just enough that both planted feet are physically reachable.
  for(let i=0;i<2;i++){const f=result.feet[i],horizontal=Math.hypot(f.x-(i===0?-.105:.105),f.z);if(f.contact||!moving)result.hip=Math.min(result.hip,f.y+Math.sqrt(Math.max(.10,.776**2-horizontal**2)));}
  if(!moving&&s.strength<.03){s.strength=0;s.phase=0;s.anchors=[null,null];}
  return result;
}
// 3-D analytic two-bone IK. Knee pole points forward, not through the other leg.
export function solveLeg(hip,ankle,l1=.42,l2=.36){
  let dx=ankle.x-hip.x,dy=ankle.y-hip.y,dz=ankle.z-hip.z;const length=Math.hypot(dx,dy,dz)||.0001;
  const d=clamp(length,Math.abs(l1-l2)+.001,l1+l2-.001);dx/=length;dy/=length;dz/=length;
  // forward (-Z) projected onto plane perpendicular to the hip-ankle axis
  let px=dz*dx,py=dz*dy,pz=-1+dz*dz,n=Math.hypot(px,py,pz);
  if(n<.01){px=1-dx*dx;py=-dx*dy;pz=-dx*dz;n=Math.hypot(px,py,pz)||1;}px/=n;py/=n;pz/=n;
  const along=(l1*l1-l2*l2+d*d)/(2*d),height=Math.sqrt(Math.max(0,l1*l1-along*along));
  return {knee:{x:hip.x+dx*along+px*height,y:hip.y+dy*along+py*height,z:hip.z+dz*along+pz*height},ankle:{x:hip.x+dx*d,y:hip.y+dy*d,z:hip.z+dz*d}};
}

// Fixed-length shoulder/elbow/wrist IK with a pose-specific elbow pole.
export function solveArm(shoulder,wrist,pole,l1=.26,l2=.25){
  let dx=wrist.x-shoulder.x,dy=wrist.y-shoulder.y,dz=wrist.z-shoulder.z;
  const raw=Math.hypot(dx,dy,dz);if(raw<1e-6){dx=0;dy=-1;dz=0;}else{dx/=raw;dy/=raw;dz/=raw;}const d=clamp(raw,Math.abs(l1-l2)+.003,l1+l2-.002);
  let px=pole.x-shoulder.x,py=pole.y-shoulder.y,pz=pole.z-shoulder.z;
  const proj=px*dx+py*dy+pz*dz;px-=proj*dx;py-=proj*dy;pz-=proj*dz;
  let n=Math.hypot(px,py,pz);if(n<1e-5){const axis=Math.abs(dx)<.9?[1,0,0]:[0,0,1],dot=axis[0]*dx+axis[2]*dz;px=axis[0]-dot*dx;py=-dot*dy;pz=axis[2]-dot*dz;n=Math.hypot(px,py,pz);}
  const along=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-along*along))/n;
  return {elbow:{x:shoulder.x+dx*along+px*h,y:shoulder.y+dy*along+py*h,z:shoulder.z+dz*along+pz*h},wrist:{x:shoulder.x+dx*d,y:shoulder.y+dy*d,z:shoulder.z+dz*d}};
}
// Hysteresis avoids rapidly changing mesh and animation detail at a threshold.
export function avatarLOD(distance,previous=0){
  if(previous===0)return distance>85?2:distance>32?1:0;
  if(previous===1)return distance<26?0:distance>85?2:1;
  return distance<26?0:distance<72?1:2;
}
