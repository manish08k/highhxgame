import { DT } from '../../client/shared/constants.js';
import { hasLineOfSight, rayWorld, groundAt } from '../../client/shared/maps.js';
import { eyeOf } from '../../client/shared/movement.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

// Simple arena bot: patrols, grabs health when hurt, spots enemies with line of sight,
// turns at a limited speed, strafes and fires in bursts with human-like inaccuracy.
export class Bot {
  constructor(room, p) {
    this.room = room; this.p = p;
    this.yaw = p.state.yaw; this.pitch = 0; this.seq = 0;
    this.target = null; this.nextScan = 0; this.headAim = false;
    this.wp = null; this.wpUntil = 0;
    this.strafe = 1; this.strafeUntil = 0;
    this.nextBurst = 0; this.burstEnd = 0;
    this.avoidUntil = 0; this.avoidDir = 1; this.jumpUntil = 0;
    this.lastPos = { x: p.state.x, z: p.state.z, t: 0 };
    const br = room.mode === 'br';
    this.err = br ? 0.12 : 0.05; // aim error (radians): battle-royale bots are sloppier so matches last
    this.sight = br ? 75 : 50;   // how far they notice enemies
    this.aggr = true; // most battle-royale bots only fight back when hurt
    this.zoneCheck = 0;
  }

  pickTarget(now) {
    const { room, p } = this;
    const st = p.state;
    if (!this.aggr && now - p.lastDamageAt > 5000) return null;
    let best = null, bd = this.sight;
    for (const q of room.players.values()) {
      if (q === p || !q.alive || q.away || q.state.drop || q.state.plane || now < q.protectedUntil) continue;
      if (p.team >= 0 && q.team === p.team) continue;
      const d = Math.hypot(q.state.x - st.x, q.state.z - st.z);
      if (d < bd && hasLineOfSight(room.map, st.x, st.y, st.z, q.state.x, q.state.y, q.state.z)) { best = q; bd = d; }
    }
    return best;
  }

  pickWaypoint(now) {
    const { room, p } = this;
    const map = room.map;
    let cand = null;
    const z = room.zone;
    if(room.gear&&(!z?.active||z.contains(p.state.x,p.state.z))){
      const st=p.state,empty=!p.unlocked||(!p.ammo&&!p.inventory.ammo[p.weapon.id]);
      if(empty){
        const items=room.gear.nearby(p,190).filter(o=>o.kind==='gun'&&(o.key!==p.inventory.guns[p.weapon.id]||!p.unlocked));
        items.sort((a,b)=>Math.hypot(a.x-st.x,a.z-st.z)+Math.abs(a.y-st.y)*12-Math.hypot(b.x-st.x,b.z-st.z)-Math.abs(b.y-st.y)*12);
        this.lootGoal=items.find(o=>o.id!==this.failedLoot)||items[0]||null;
        if(this.lootGoal){this.wp=[this.lootGoal.x,this.lootGoal.z];this.wpUntil=now+18000;return;}
      }
    }
    this.lootGoal=null;
    if (z && z.active && Math.hypot(p.state.x-z.nx,p.state.z-z.nz)>z.nr*.8) cand = [z.nx, z.nz]; // run for the circle
    else if (z && z.active) {
      const inside = [...map.spawns, ...map.packs].filter(([x, zz]) => Math.hypot(x - z.cx, zz - z.cz) < z.r * 0.85);
      cand = inside.length ? inside[Math.floor(Math.random() * inside.length)] : [z.cx, z.cz];
    }
    if (!cand && p.hp < 60) {
      let bd = Infinity;
      map.packs.forEach(([x, z], i) => {
        if (!room.packs[i] || !room.packs[i].active) return;
        const d = Math.hypot(x - p.state.x, z - p.state.z);
        if (d < bd) { bd = d; cand = [x, z]; }
      });
    }
    if (!cand) { const all = [...map.spawns, ...map.packs]; cand = all[Math.floor(Math.random() * all.length)]; }
    this.wp = cand;
    this.wpUntil = now + (map.big?25000:9000);
  }

  navWaypoint(goal){
    const st=this.p.state,map=this.room.map;
    if(!map.big||!goal)return goal;
    const inside=(h,x,z,pad=0)=>Math.abs(x-h.x)<h.w/2+pad&&Math.abs(z-h.z)<h.d/2+pad;
    const here=map.houses.find(h=>inside(h,st.x,st.z,.45));
    const dest=map.houses.find(h=>inside(h,goal[0],goal[1],-.15));
    // Resolve actual roof landings by moving beyond the nearest edge, never chasing loot below.
    if(here&&st.y>here.y+2.8&&st.y>=here.y+here.h-.15){
      const edges=[[here.x-here.w/2-1.4,st.z],[here.x+here.w/2+1.4,st.z],[st.x,here.z-here.d/2-1.4],[st.x,here.z+here.d/2+1.4]];
      edges.sort((a,b)=>Math.hypot(a[0]-st.x,a[1]-st.z)-Math.hypot(b[0]-st.x,b[1]-st.z));return edges[0];
    }
    if(here&&here!==dest){
      if(Math.abs(st.x-here.x)>.55)return [here.x,st.z];
      return [here.x,here.z+here.d/2+2];
    }
    if(dest&&here!==dest){
      const front=dest.z+dest.d/2+1.7,back=dest.z-dest.d/2-1.7,side=st.x<dest.x?-1:1,edge=dest.x+side*(dest.w/2+1.8);
      if(st.z<dest.z-dest.d/2-.5&&Math.abs(st.x-dest.x)<dest.w/2+1.4)return [edge,Math.min(st.z,back)];
      if(st.z<front-.65&&Math.abs(st.x-dest.x)>dest.w/2+.4)return [edge,front];
      if(Math.abs(st.x-dest.x)>.65&&st.z>=dest.z+dest.d/2-.3)return [dest.x,front];
      return [dest.x,dest.z+dest.d*.33];
    }
    return goal;
  }

  think(now) {
    const { room, p } = this;
    if (!p.alive || room.state !== 'playing' || p.away || p.queue.length > 2) return;
    const st = p.state;
    if(st.plane)return;
    if(st.drop){
      const goal=this.dropGoal||[st.x,st.z],dx=goal[0]-st.x,dz=goal[1]-st.z,d=Math.hypot(dx,dz);
      if(d>.25)this.yaw=Math.atan2(-dx,-dz);
      p.queue.push({seq:++this.seq,f:d>.28?1:0,b:0,l:0,r:0,j:0,s:0,c:0,z:0,yaw:this.yaw,pitch:0});
      return;
    }
    if (now >= this.nextScan) {
      this.nextScan = now + 250;
      const t = this.pickTarget(now);
      if (t !== this.target) this.headAim = Math.random() < 0.25;
      this.target = t;
    }
    let f = 0, b = 0, l = 0, r = 0, s = 0, j = 0;
    let wantYaw = this.yaw, wantPitch = 0, crouch=0;
    const t = room.gear&&!p.unlocked?null:this.target;

    if(room.variant==='zombie'&&t){
      const dx=t.state.x-st.x,dz=t.state.z-st.z,dist=Math.hypot(dx,dz);
      wantYaw=Math.atan2(-dx,-dz);f=dist>1.5?1:0;s=1;
      if(dist<2.1&&Math.abs(angDiff(wantYaw,st.yaw))<.25)room.melee(p,now);
    }else if (t && !st.drop && !(room.zone?.active&&!room.zone.contains(st.x,st.z))) {
      const dx = t.state.x - st.x, dz = t.state.z - st.z, dist = Math.hypot(dx, dz);
      wantYaw = Math.atan2(-dx, -dz);
      const eye = eyeOf(st);
      wantPitch = Math.atan2(t.state.y + (this.headAim ? 1.55 : 1.1) - eye.y, Math.max(dist, 0.1));
      if (now > this.strafeUntil) { this.strafe = Math.random() < 0.5 ? -1 : 1; this.strafeUntil = now + rnd(700, 1600); }
      if (this.strafe > 0) r = 1; else l = 1;
      const range = Math.min(this.sight, p.weapon.pellets > 1 ? 22 : 45);
      if (dist > range * 0.55) f = 1; else if (dist < 6) b = 1;
      // While reloading or injured, seek a nearby reachable point hidden by level geometry.
      if(room.gear&&(now<p.reloadingUntil||p.hp<35)&&dist>5&&st.onGround){
        if(now>=(this.coverCheck||0)){
          this.coverCheck=now+800;this.cover=null;let best=Infinity;
          for(const distance of [3,6,9])for(let k=0;k<8;k++){
            const a=wantYaw+k*Math.PI/4,x=st.x-Math.sin(a)*distance,z=st.z-Math.cos(a)*distance,y=groundAt(room.map,x,z);
            if(y<1||Math.abs(y-st.y)>2||room.zone?.active&&!room.zone.contains(x,z))continue;
            if(rayWorld(room.map,st.x,st.y+.8,st.z,(x-st.x)/distance,0,(z-st.z)/distance,distance)<distance-.1)continue;
            if(!hasLineOfSight(room.map,x,y,z,t.state.x,t.state.y,t.state.z)&&distance<best){best=distance;this.cover={x,z};}
          }
        }
        if(this.cover){const dx=this.cover.x-st.x,dz=this.cover.z-st.z;wantYaw=Math.atan2(-dx,-dz);f=Math.hypot(dx,dz)>1?1:0;b=l=r=0;s=f;crouch=f?0:1;}
      }else this.cover=null;
      if (!this.cover && Math.abs(angDiff(wantYaw, this.yaw)) < 0.09 && dist <= range) {
        if (now >= this.burstEnd) { this.nextBurst = now + rnd(250, 700); this.burstEnd = this.nextBurst + rnd(400, 900); }
        if (now >= this.nextBurst && now < this.burstEnd) {
          room.handleShoot(p, { yaw: this.yaw + (Math.random() - 0.5) * this.err, pitch: this.pitch + (Math.random() - 0.5) * this.err, t: now - 120, ads: false });
        }
      }
    } else {
      const zz = room.zone;
      if (zz && zz.active && !zz.contains(st.x, st.z) && now > this.zoneCheck) { this.zoneCheck = now + 1500; this.pickWaypoint(now); }
      if(room.variant==='ctf'&&room.flags?.length){const own=room.flags[p.team],enemy=room.flags[1-p.team],goal=enemy.carrier===p.id?own:own.dropped?own:enemy;this.wp=[goal.x,goal.z];this.wpUntil=now+1000;}
      if (!this.wp || now > this.wpUntil || this.lootGoal&&!room.gear.items.has(this.lootGoal.id) || !this.lootGoal&&Math.hypot(this.wp[0]-st.x,this.wp[1]-st.z)<2) this.pickWaypoint(now);
      let goal=this.navWaypoint(this.wp);
      // Replan at a bounded cadence. Use the mesh only for close, obstructed routes;
      // existing long-distance waypoints and roof exits remain available.
      if(room.navMesh&&st.onGround&&!st.swim&&Math.hypot(goal[0]-st.x,goal[1]-st.z)<36){
        if(now>=(this.navAt||0)){this.navAt=now+1800+Math.random()*400;const path=room.navMesh.path(st,{x:goal[0],z:goal[1]});this.navPath=path?.length>1?path:null;}
        while(this.navPath?.length&&Math.hypot(this.navPath[0].x-st.x,this.navPath[0].z-st.z)<.65)this.navPath.shift();
        if(this.navPath?.length)goal=[this.navPath[0].x,this.navPath[0].z];
      }else this.navPath=null;
      if(this.detour&&now<this.detour.until&&Math.hypot(this.detour.x-st.x,this.detour.z-st.z)>1)goal=[this.detour.x,this.detour.z];else this.detour=null;
      const dx = goal[0] - st.x, dz = goal[1] - st.z;
      wantYaw = Math.atan2(-dx, -dz);
      f = Math.hypot(dx,dz)>.38&&Math.abs(angDiff(wantYaw,this.yaw))<.65?1:0;
      s = Math.hypot(dx, dz) > 8 ? 1 : 0;
    }

    // Sample clear steering directions when an obstacle is immediately ahead.
    if(f&&!t&&st.onGround&&now>=this.avoidUntil){
      const ahead=rayWorld(room.map,st.x,st.y+.75,st.z,-Math.sin(wantYaw),0,-Math.cos(wantYaw),1.3);
      if(ahead<1.1){
        let best=null,score=-Infinity;
        for(const angle of [-1.5,1.5,-.95,.95,-2.2,2.2]){
          const yaw=wantYaw+angle,d=rayWorld(room.map,st.x,st.y+.8,st.z,-Math.sin(yaw),0,-Math.cos(yaw),4);
          const k=d-Math.abs(angle)*.35;if(k>score){score=k;best={x:st.x-Math.sin(yaw)*Math.max(.5,d-.3),z:st.z-Math.cos(yaw)*Math.max(.5,d-.3),until:now+1800};}
        }
        if(best&&score>1)this.detour=best;
        this.avoidUntil=now+600;f=0;
      }
    }
    if(now-this.lastPos.t>1800){
      const moved=Math.hypot(st.x-this.lastPos.x,st.z-this.lastPos.z);
      if(f&&moved<.65&&!t){
        if(this.lootGoal)this.failedLoot=this.lootGoal.id;
        this.lootGoal=null;this.wp=null;this.detour=null;
      }
      this.lastPos={x:st.x,z:st.z,t:now};
    }

    this.yaw += clamp(angDiff(wantYaw, this.yaw), -6 * DT, 6 * DT);this.yaw=Math.atan2(Math.sin(this.yaw),Math.cos(this.yaw));
    this.pitch += clamp(wantPitch - this.pitch, -4 * DT, 4 * DT);
    p.queue.push({ seq: ++this.seq, f, b, l, r, j, s, c: crouch, z: 0, yaw: this.yaw, pitch: clamp(this.pitch, -1.5, 1.5) });
  }
}
