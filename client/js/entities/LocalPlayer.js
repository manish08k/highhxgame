import {replayInputs} from '../../shared/physicsReplay.js';
import { createState, stepPlayer, cloneState, isPlayerClear } from '../../shared/movement.js';

// Client-side prediction + server reconciliation for the local player.
export class LocalPlayer {
  constructor(map) {
    this.map = map;
    this.state = createState();
    this.prev = cloneState(this.state);
    this.pending = [];
    this.seq = 0;this.ack=0;this.offset={x:0,y:0,z:0};
    this.jobId=0;this.workerReady=false;
    if(map.id&&typeof Worker!=='undefined')try{
      this.worker=new Worker(new URL('./PhysicsWorker.js',import.meta.url),{type:'module'});
      this.worker.onmessage=({data})=>{if(data.type==='ready'){this.workerReady=true;return;}this.finishReplay(data);};
      this.worker.onerror=()=>{this.workerReady=false;this.worker?.terminate();this.worker=null;if(this.job)this.finishReplay({id:this.job.id,error:'Worker unavailable'});};
      this.worker.postMessage({type:'warm',map:map.id});
    }catch{}
  }
  spawn(sp) {
    this.cancelReplay();
    this.state = createState(sp.x, sp.y, sp.z, sp.yaw, 0);
    this.state.drop=!!sp.drop;this.state.plane=!!sp.plane;this.state.vehicle=sp.vehicle||null;this.state.onGround=!sp.drop;
    this.prev = cloneState(this.state);
    this.pending = [];this.offset={x:0,y:0,z:0};this.ack=this.seq;
  }
  tick(flags, yaw, pitch) {
    const inp = {
      seq: ++this.seq,
      f: flags.f, b: flags.b, l: flags.l, r: flags.r, j: flags.j, s: flags.s, c: flags.c, z: flags.z,
      yaw: Math.round(yaw * 1e4) / 1e4,
      pitch: Math.round(pitch * 1e4) / 1e4,
    };
    this.prev = cloneState(this.state);
    stepPlayer(this.state, inp, undefined, this.map);
    this.pending.push(inp);if(this.pending.length>150)this.pending.shift();
    return inp;
  }
  reconcile(sv) {
    if(!Number.isFinite(sv.sq)||sv.sq<this.ack)return;
    this.cancelReplay();this.ack=sv.sq;this.pending=this.pending.filter(i=>i.seq>sv.sq);
    const s={x:sv.x,y:sv.y,z:sv.z,vx:sv.vx,vy:sv.vy,vz:sv.vz,onGround:!!sv.g,drop:!!sv.drop,plane:!!sv.plane,lift:!!sv.lift,vehicle:sv.vehicle||null,swim:!!sv.swim,climb:!!sv.climb,stance:sv.c,slide:sv.sl,slideCd:sv.sd,sx:sv.sx,sz:sv.sz,yaw:sv.vehicle?sv.yaw:this.state.yaw,pitch:this.state.pitch};
    // Backlogged reconciliations run off the render thread. Normal one/two input
    // snapshots stay synchronous; timeout and stale jobs never alter newer state.
    if(this.workerReady&&this.pending.length>=10&&this.map.id&&!s.vehicle&&!s.plane&&!s.lift){
      const broken=[...(this.map.broken||[])].sort(),inputs=this.pending.slice(),id=++this.jobId;
      this.job={id,base:s,inputs,last:inputs.at(-1).seq,map:this.map,broken:broken.join(','),timer:setTimeout(()=>this.finishReplay({id,error:'deadline'}),45)};
      try{this.worker.postMessage({type:'replay',id,map:this.map.id,broken,state:s,inputs});return;}catch{this.finishReplay({id,error:'post failed'});return;}
    }
    this.applyCorrection(replayInputs(s,this.pending,this.map));
  }
  cancelReplay(){if(this.job){clearTimeout(this.job.timer);this.job=null;}}
  finishReplay(data){
    const job=this.job;if(!job||data.id!==job.id)return;this.cancelReplay();if(job.map!==this.map)return;
    const unchanged=job.broken===[...(this.map.broken||[])].sort().join(',');
    const state=!data.error&&data.state&&unchanged?replayInputs(data.state,this.pending.filter(i=>i.seq>job.last),this.map):replayInputs(job.base,this.pending,this.map);
    this.applyCorrection(state);
  }
  applyCorrection(s){
    const cur=this.state,dx=cur.x-s.x,dy=cur.y-s.y,dz=cur.z-s.z,err=Math.hypot(dx,dy,dz);
    const discontinuity=err>1.1||cur.drop!==s.drop||cur.plane!==s.plane||cur.lift!==s.lift||cur.vehicle!==s.vehicle||cur.swim!==s.swim||cur.climb!==s.climb;
    // Predict from the exact authoritative state, not a partially corrected
    // collision state. Only the render transform gets a bounded easing offset.
    if(discontinuity){this.offset={x:0,y:0,z:0};this.prev=cloneState(s);}
    else{this.offset.x=Math.max(-.65,Math.min(.65,this.offset.x+dx));this.offset.y=Math.max(-.40,Math.min(.40,this.offset.y+dy));this.offset.z=Math.max(-.65,Math.min(.65,this.offset.z+dz));this.prev.x-=dx;this.prev.y-=dy;this.prev.z-=dz;}
    Object.assign(cur,s);
  }
  tickVisual(dt){const k=Math.exp(-Math.max(0,dt)*18);this.offset.x*=k;this.offset.y*=k;this.offset.z*=k;}

  renderPos(alpha, out) {
    const a = this.prev, b = this.state;
    out.x = a.x + (b.x - a.x) * alpha+this.offset.x;
    out.y = a.y + (b.y - a.y) * alpha+this.offset.y;
    out.z = a.z + (b.z - a.z) * alpha+this.offset.z;
    if(!b.drop&&!b.plane&&!b.vehicle&&!b.climb&&(Math.abs(this.offset.x)+Math.abs(this.offset.y)+Math.abs(this.offset.z)>.002)&&!isPlayerClear({...out,stance:b.stance},this.map)){
      out.x=b.x;out.y=b.y;out.z=b.z;this.offset={x:0,y:0,z:0};
    }
    return out;
  }
}
