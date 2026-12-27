import {randomUUID} from 'node:crypto';
import {gzipSync} from 'node:zlib';
const MAX_RECORD_BYTES=6*1024*1024,MAX_ARCHIVE_BYTES=18*1024*1024;
const quant=(n,scale=10)=>Math.round((Number.isFinite(n)?n:0)*scale);
export class ReplayRecorder {
  constructor(room,now){this.room=room;this.start=now;this.next=now;this.interval=room.mode==='br'?500:250;this.frames=[];this.bytes=0;this.members=[];this.indices=new Map();this.events=[];}
  player(p){if(!this.indices.has(p.id)){this.indices.set(p.id,this.members.length);this.members.push({id:p.id,name:p.name,team:p.team,bot:!!p.bot,skin:p.skin});}return this.indices.get(p.id);}
  sample(now,force=false){
    if(!force&&now<this.next)return;this.next=now+this.interval;
    const rows=[];for(const p of this.room.players.values()){const s=p.state;
      rows.push([this.player(p),quant(s.x),quant(s.y),quant(s.z),quant(s.yaw,100),p.alive?Math.ceil(p.hp):0,s.stance||0,['ar','smg','sg','sn'].indexOf(p.weapon.id),s.drop?1:s.plane?2:s.vehicle?3:0,p.kills]);}
    const zone=this.room.zone?.pack(now)||null;
    const frame=JSON.stringify([Math.max(0,now-this.start),rows,zone]);
    if(this.bytes+frame.length>MAX_RECORD_BYTES){
      // Preserve the start and end of the complete timeline by progressively reducing sample rate.
      this.frames=this.frames.filter((_,i)=>i%2===0);this.bytes=this.frames.reduce((n,f)=>n+f.length,0);this.interval*=2;this.next=now+this.interval;
    }
    this.frames.push(frame);this.bytes+=frame.length;
  }
  event(kind,data,now=Date.now()){if(this.events.length<4096)this.events.push([Math.max(0,now-this.start),kind,data]);}
  finish(now,winner){this.sample(now,true);const meta={version:1,map:this.room.map.id,mode:this.room.mode,startedAt:this.start,duration:Math.max(0,now-this.start),interval:this.interval,players:this.members,events:this.events,winner};
    return JSON.stringify(meta).slice(0,-1)+',"frames":['+this.frames.join(',')+']}';}
}
export class ReplayVault {
  constructor({max=10,ttl=3600000,bytes=MAX_ARCHIVE_BYTES}={}){this.max=max;this.ttl=ttl;this.limit=bytes;this.entries=new Map();this.bytes=0;}
  prune(now=Date.now()){for(const [id,e] of this.entries)if(now-e.created>this.ttl){this.entries.delete(id);this.bytes-=e.data.length;}while(this.entries.size>this.max||this.bytes>this.limit){const [id,e]=this.entries.entries().next().value;this.entries.delete(id);this.bytes-=e.data.length;}}
  add(json,now=Date.now()){const data=gzipSync(json,{level:3});if(data.length>this.limit)return null;const id=randomUUID();this.entries.set(id,{created:now,data});this.bytes+=data.length;this.prune(now);return this.entries.has(id)?id:null;}
  get(id,now=Date.now()){this.prune(now);return this.entries.get(id)||null;}
}
