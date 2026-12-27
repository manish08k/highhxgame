import { vehiclePaint } from '../../client/shared/cosmetics.js';
import { VEHICLES } from '../../client/shared/expansion.js';
import { groundAt, nearbyBoxes } from '../../client/shared/maps.js';
const close=(a,b,d=4)=>Math.hypot(a.x-b.x,a.z-b.z)<d;
export class BattleVehicles {
  constructor(room){this.room=room;this.reset();}
  reset(){this.items=new Map();let id=0;const map=this.room.map;
    const add=(kind,x,z)=>{const y=Math.max(0,groundAt(map,x,z));this.items.set(++id,{id,kind,x,y,z,yaw:0,driver:null});};
    for(const p of map.locations){const candidates=map.spawns.filter(([x,z])=>Math.hypot(x-p.x,z-p.z)<100);for(let i=0;i<Math.min(2,candidates.length);i++){const [x,z]=candidates[i];add(i?'bike':'car',x+(i?2:-2),z);}}
    for(const p of map.locations.filter(p=>p.kind==='port')){const len=Math.hypot(p.x,p.z);for(let r=len;r<970;r+=4){let x=p.x*r/len,z=p.z*r/len;if(groundAt(map,x,z)<-1){add('boat',x,z);break;}}}
  }
  enter(p,id){if(this.room.state!=='playing'||!p.alive||p.away||p.state.drop||p.downed)return false;
    if(p.vehicle)return this.exit(p);
    const v=this.items.get(Number(id));if(!v||v.driver||!close(p.state,v)||Math.abs(p.state.y-v.y)>2)return false;
    p.vehicle=v.id;v.driver=p.id;v.paint=vehiclePaint(p.skin?.vehiclePaint).color;Object.assign(p.state,{x:v.x,y:v.y,z:v.z,yaw:v.yaw,vehicle:v.kind,stance:0,slide:0,vx:0,vy:0,vz:0,onGround:true});p.queue.length=0;return true;}
  exit(p,force=false){const v=this.items.get(p.vehicle);if(!v)return false;const map=this.room.map,st=p.state;
    let pos;for(const [dx,dz] of [[2.5,0],[-2.5,0],[0,2.5],[0,-2.5]]){const x=v.x+dx,z=v.z+dz,y=Math.max(0,groundAt(map,x,z));if(Math.abs(x)>map.half-1||Math.abs(z)>map.half-1)continue;if(![...nearbyBoxes(map,x,z,.5)].some(b=>x+.36>b.minX&&x-.36<b.maxX&&z+.36>b.minZ&&z-.36<b.maxZ&&y+1.8>b.minY&&y<b.maxY)){pos={x,y,z};break;}}
    if(!pos&&!force)return false;v.driver=null;p.vehicle=null;Object.assign(st,pos||{x:v.x,y:v.y,z:v.z},{vehicle:null,vx:0,vy:0,vz:0});p.queue.length=0;return true;
  }
  update(p){const v=this.items.get(p.vehicle);if(v){Object.assign(v,{x:p.state.x,y:p.state.y,z:p.state.z,yaw:p.state.yaw});}}
  nearby(p){return [...this.items.values()].filter(v=>close(v,p.state,320));}
}
