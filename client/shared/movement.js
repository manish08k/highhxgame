import { VEHICLES } from './expansion.js';
import { PLAYER, DT, STANCE, SLIDE, PRONE_EYE_FWD } from './constants.js';
import { DEFAULT_MAP, groundAt, nearbyBoxes } from './maps.js';

// Deterministic movement step shared by the client (prediction) and the server (authority).
// Stances: 0 stand, 1 crouch, 2 prone. Sprint + crouch starts a slide.
const R = PLAYER.radius;
const EPS = 1e-4;

export function createState(x = 0, y = 0, z = 0, yaw = 0, pitch = 0) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, onGround: true, stance: 0, slide: 0, slideCd: 0, sx: 0, sz: 0, yaw, pitch };
}
export const cloneState = (s) => ({ ...s });

function overlaps(s, b, h) {
  return s.x + R > b.minX + EPS && s.x - R < b.maxX - EPS &&
         s.y + h > b.minY + EPS && s.y < b.maxY - EPS &&
         s.z + R > b.minZ + EPS && s.z - R < b.maxZ - EPS;
}
function blocked(s, h, map) {
  for (const b of nearbyBoxes(map,s.x,s.z,R+0.15)) if (overlaps(s, b, h)) return true;
  return false;
}

// Render corrections must never show the player inside a solid wall.
export function isPlayerClear(s,map=DEFAULT_MAP){
  return !blocked(s,STANCE[s.stance|0].h,map)&&s.y>=Math.max(0,groundAt(map,s.x,s.z))-.035;
}

// Eye position (prone eyes sit slightly ahead of the feet)
export function eyeOf(s, out = { x: 0, y: 0, z: 0 }) {
  const st = STANCE[s.stance | 0];
  out.y = s.y + st.eye;
  if (s.stance === 2) { out.x = s.x - Math.sin(s.yaw) * PRONE_EYE_FWD; out.z = s.z - Math.cos(s.yaw) * PRONE_EYE_FWD; }
  else { out.x = s.x; out.z = s.z; }
  return out;
}

export function stepPlayer(s, inp, dt = DT, map = DEFAULT_MAP) {
  if(map.big&&s.vehicle&&VEHICLES[s.vehicle]){
    const v=VEHICLES[s.vehicle],move=(inp.f?1:0)-(inp.b?1:0),turn=(inp.l?1:0)-(inp.r?1:0);
    s.yaw+=turn*v.turn*dt*(move<0?-1:1);s.pitch=0;
    const speed=move>0?v.speed:move<0?-v.reverse:0;const limit=map.half-v.radius;
    const nx=Math.max(-limit,Math.min(limit,s.x-Math.sin(s.yaw)*speed*dt)),nz=Math.max(-limit,Math.min(limit,s.z-Math.cos(s.yaw)*speed*dt)),gy=groundAt(map,nx,nz),ny=Math.max(0,gy);
    const valid=s.vehicle==='boat'?gy<.4:gy>-.3;
    const blocked=[...nearbyBoxes(map,nx,nz,v.radius+.2)].some(b=>nx+v.radius>b.minX&&nx-v.radius<b.maxX&&nz+v.radius>b.minZ&&nz-v.radius<b.maxZ&&ny+1.65>b.minY&&ny<b.maxY);
    if(valid&&!blocked&&Math.abs(ny-s.y)<1.3){s.vx=(nx-s.x)/dt;s.vz=(nz-s.z)/dt;s.x=nx;s.z=nz;s.y=ny;}else{s.vx=s.vz=0;}
    s.vy=0;s.onGround=true;s.stance=0;s.slide=0;return s;
  }
  s.yaw = inp.yaw;
  s.pitch = inp.pitch;
  const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
  const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
  const mf = (inp.f ? 1 : 0) - (inp.b ? 1 : 0);
  const mr = (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
  let wx = fx * mf + rx * mr;
  let wz = fz * mf + rz * mr;
  const len = Math.hypot(wx, wz);
  if (len > 0) { wx /= len; wz /= len; }

  // Aircraft position is exclusively controlled by the room clock.
  if(s.plane||s.lift){s.onGround=false;s.vx=s.vy=s.vz=0;return s;}
  // A server-issued deployment state; same steering and descent in prediction and authority.
  if (s.drop) {
    const prevY=s.y;
    s.vx=wx*17;s.vz=wz*17;s.vy=-9;
    const lim=map.half-R;
    const ox=s.x,oz=s.z;
    s.x=Math.max(-lim,Math.min(lim,s.x+s.vx*dt));s.z=Math.max(-lim,Math.min(lim,s.z+s.vz*dt));
    if(blocked(s,STANCE[0].h,map)){s.x=ox;s.z=oz;s.vx=s.vz=0;}
    s.y+=s.vy*dt;
    let floor=Math.max(0,groundAt(map,s.x,s.z));
    for(const b of nearbyBoxes(map,s.x,s.z,R))if(s.x+R>b.minX&&s.x-R<b.maxX&&s.z+R>b.minZ&&s.z-R<b.maxZ&&prevY>=b.maxY)floor=Math.max(floor,b.maxY);
    if(s.y<=floor){s.y=floor;s.drop=false;s.onGround=true;s.vy=0;}else s.onGround=false;
    return s;
  }
  if(map.big&&map.ladders?.length){
    const ladder=map.ladders.find(l=>Math.hypot(l.x-s.x,l.z-s.z)<1.05&&s.y>=l.bottom-.5&&s.y<=l.top+.5);
    if(ladder&&(s.climb||inp.j)&&(inp.f||inp.b||s.climb)){
      s.climb=true;s.stance=0;s.slide=0;s.x=ladder.x;s.z=ladder.z;s.vx=s.vz=s.vy=0;s.onGround=false;
      s.y=Math.max(ladder.bottom,Math.min(ladder.top,s.y+((inp.f?1:0)-(inp.b?1:0))*3.3*dt));
      if(s.y>=ladder.top-.001&&inp.f){s.z=ladder.z-1.3;s.climb=false;s.onGround=true;}
      else if(s.y<=ladder.bottom+.001&&inp.b){s.z=ladder.z+1.3;s.climb=false;s.onGround=true;}
      else if(inp.l||inp.r){s.z+=.8;s.climb=false;}
      return s;
    }else s.climb=false;
  }
  // Swimming uses the surface rather than the underwater terrain floor.
  s.swim=!!(map.big&&groundAt(map,s.x,s.z)<-.45&&s.y<.8);
  if(s.swim){
    s.stance=0;s.slide=0;s.vx=wx*3.6;s.vz=wz*3.6;s.vy=0;s.y=0;s.onGround=true;
    const lim=map.half-R,nx=Math.max(-lim,Math.min(lim,s.x+s.vx*dt)),nz=Math.max(-lim,Math.min(lim,s.z+s.vz*dt));
    s.x=nx;s.z=nz;s.y=Math.max(0,groundAt(map,nx,nz));return s;
  }
  // --- stance / slide ---
  const want = inp.z ? 2 : inp.c ? 1 : 0;
  const hv = Math.hypot(s.vx, s.vz);
  if (s.slideCd > 0) s.slideCd = Math.max(0, s.slideCd - dt);
  if (want === 1 && s.stance === 0 && s.onGround && inp.s && mf > 0 && hv > SLIDE.minSpeed && s.slideCd === 0) {
    s.slide = SLIDE.time; s.sx = s.vx / hv; s.sz = s.vz / hv; s.slideCd = SLIDE.cooldown;
  }
  if (want >= s.stance) s.stance = want;
  else { let t = want; while (t < s.stance && blocked(s, STANCE[t].h, map)) t++; s.stance = t; } // stand up only with headroom
  if (s.slide > 0 && (s.stance !== 1 || !s.onGround)) s.slide = 0;
  const h = STANCE[s.stance].h;

  // --- horizontal velocity ---
  let tx, tz;
  if (s.slide > 0) {
    s.slide = Math.max(0, s.slide - dt);
    const k = s.slide / SLIDE.time;
    const sp = STANCE[1].speed + (SLIDE.speed - STANCE[1].speed) * k;
    tx = s.sx * sp; tz = s.sz * sp;
    s.vx = tx; s.vz = tz;
  } else {
    const speed = s.stance > 0 ? STANCE[s.stance].speed : inp.s && mf > 0 ? PLAYER.sprint : PLAYER.walk;
    tx = wx * speed; tz = wz * speed;
    if (s.onGround) { s.vx = tx; s.vz = tz; }
    else { const k = Math.min(1, 3 * dt); s.vx += (tx - s.vx) * k; s.vz += (tz - s.vz) * k; }
  }

  if (inp.j && s.onGround && s.stance === 0) {
    // Explicit low-cover vault, only onto the top of a reachable low collider.
    // Never snap to a wall or roof merely because the capsule overlaps it.
    if(map.big&&mf>0){
      const nx=s.x+fx*.76,nz=s.z+fz*.76;
      const b=[...nearbyBoxes(map,nx,nz,R+.2)].find(b=>b.maxY-s.y>.35&&b.maxY-s.y<1.35&&nx+R>b.minX&&nx-R<b.maxX&&nz+R>b.minZ&&nz-R<b.maxZ);
      if(b){
        const test={...s,x:nx,z:nz,y:b.maxY+.025};
        if(!blocked(test,h,map)&&Math.max(0,groundAt(map,nx,nz))<=test.y){s.x=nx;s.z=nz;s.y=test.y;s.vy=0;s.onGround=true;return s;}
      }
    }
    s.vy = PLAYER.jump; s.onGround = false;
  }
  s.vy -= PLAYER.gravity * dt;

  if(map.big&&groundAt(map,s.x,s.z)<0){s.vx*=.48;s.vz*=.48;}
  const wasGround=s.onGround;
  // Conservatively subdivide horizontal sweeps. Use actual displacement and
  // preserve the free axis at contact instead of bouncing or teleporting.
  const n=Math.max(1,Math.ceil(Math.hypot(s.vx,s.vz)*dt/(R*.42))),sub=dt/n;
  for(let part=0;part<n;part++){
    for(const [axis,vel] of [['x','vx'],['z','vz']]){
      const old=s[axis],previousY=s.y,oldFloor=Math.max(0,groundAt(map,s.x,s.z)),delta=s[vel]*sub;
      if(Math.abs(delta)<EPS)continue;
      s[axis]+=delta;
      const gy=Math.max(0,groundAt(map,s.x,s.z));
      if(wasGround&&Math.abs(previousY-oldFloor)<.25){
        const rise=gy-oldFloor,maxRise=.065+Math.abs(delta)*.90;
        if(rise>maxRise){s[axis]=old;s[vel]=0;continue;}
        if(rise>=-maxRise)s.y=gy;
      }
      if(blocked(s,h,map)){
        const hits=[...nearbyBoxes(map,s.x,s.z,R+.15)].filter(b=>overlaps(s,b,h));
        const top=Math.max(...hits.map(b=>b.maxY));
        if(wasGround&&top>=s.y&&top-s.y<=.31){s.y=top;if(!blocked(s,h,map))continue;}
        // Find the exact safe contact rather than losing an entire movement tick.
        s.y=previousY;let lo=0,hi=1;
        if(!blocked({...s,[axis]:old},h,map)){
          for(let i=0;i<7;i++){const mid=(lo+hi)/2;s[axis]=old+delta*mid;if(blocked(s,h,map))hi=mid;else lo=mid;}
        }
        s[axis]=old+delta*lo;s[vel]=0;
      }
    }
  }
  const prevY=s.y,ground=Math.max(0,groundAt(map,s.x,s.z));
  const nextY=prevY+s.vy*dt;
  const colliders=[...nearbyBoxes(map,s.x,s.z,R+.15)].filter(b=>s.x+R>b.minX+EPS&&s.x-R<b.maxX-EPS&&s.z+R>b.minZ+EPS&&s.z-R<b.maxZ-EPS);
  s.onGround=false;
  if(s.vy<=0){
    let support=ground;
    for(const b of colliders)if(prevY>=b.maxY-EPS&&nextY<=b.maxY+EPS)support=Math.max(support,b.maxY);
    if(nextY<=support+EPS){s.y=support;s.vy=0;s.onGround=true;}else s.y=nextY;
  }else{
    let ceiling=Infinity;
    for(const b of colliders)if(prevY+h<=b.minY+EPS&&nextY+h>=b.minY-EPS)ceiling=Math.min(ceiling,b.minY-h);
    if(nextY>=ceiling){s.y=ceiling;s.vy=0;}else s.y=nextY;
  }
  const lim = map.half - R;
  if (s.x < -lim) s.x = -lim; else if (s.x > lim) s.x = lim;
  if (s.z < -lim) s.z = -lim; else if (s.z > lim) s.z = lim;
  return s;
}
