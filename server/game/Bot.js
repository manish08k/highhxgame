import { DT } from '../../client/shared/constants.js';
import { hasLineOfSight, rayWorld } from '../../client/shared/maps.js';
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
      if (q === p || !q.alive || q.away || now < q.protectedUntil) continue;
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
    if(room.gear&&!p.unlocked){let bd=Infinity;for(const o of room.gear.items.values())if(o.kind==='gun'){const d=Math.hypot(o.x-p.state.x,o.z-p.state.z);if(d<bd){bd=d;cand=[o.x,o.z];}}
      if(cand&&(!z?.active||z.contains(p.state.x,p.state.z))){
        const h=map.houses.find(h=>Math.abs(cand[0]-h.x)<h.w/2&&Math.abs(cand[1]-h.z)<h.d/2);
        if(h&&!(Math.abs(p.state.x-h.x)<h.w/2-0.2&&Math.abs(p.state.z-h.z)<h.d/2+1.8)){
          const sign=p.state.z>h.z?1:-1;const door=[h.x,h.z+sign*(h.d/2+1.1)];
          if(Math.hypot(p.state.x-door[0],p.state.z-door[1])>1.5)cand=door;
        }
        this.wp=cand;this.wpUntil=now+4000;return;}}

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

  think(now) {
    const { room, p } = this;
    if (!p.alive || room.state !== 'playing' || p.away || p.queue.length > 2) return;
    const st = p.state;
    if (now >= this.nextScan) {
      this.nextScan = now + 250;
      const t = this.pickTarget(now);
      if (t !== this.target) this.headAim = Math.random() < 0.25;
      this.target = t;
    }
    let f = 0, b = 0, l = 0, r = 0, s = 0, j = 0;
    let wantYaw = this.yaw, wantPitch = 0;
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
      if (Math.abs(angDiff(wantYaw, this.yaw)) < 0.09 && dist <= range) {
        if (now >= this.burstEnd) { this.nextBurst = now + rnd(250, 700); this.burstEnd = this.nextBurst + rnd(400, 900); }
        if (now >= this.nextBurst && now < this.burstEnd) {
          room.handleShoot(p, { yaw: this.yaw + (Math.random() - 0.5) * this.err, pitch: this.pitch + (Math.random() - 0.5) * this.err, t: now - 120, ads: false });
        }
      }
    } else {
      const zz = room.zone;
      if (zz && zz.active && !zz.contains(st.x, st.z) && now > this.zoneCheck) { this.zoneCheck = now + 1500; this.pickWaypoint(now); }
      if(room.variant==='ctf'&&room.flags?.length){const own=room.flags[p.team],enemy=room.flags[1-p.team],goal=enemy.carrier===p.id?own:own.dropped?own:enemy;this.wp=[goal.x,goal.z];this.wpUntil=now+1000;}
      if (!this.wp || now > this.wpUntil || Math.hypot(this.wp[0] - st.x, this.wp[1] - st.z) < 3) this.pickWaypoint(now);
      const dx = this.wp[0] - st.x, dz = this.wp[1] - st.z;
      wantYaw = Math.atan2(-dx, -dz);
      f = 1;
      s = Math.hypot(dx, dz) > 8 ? 1 : 0;
    }

    // obstacle avoidance + unstuck
    if (f) {
      const ahead = rayWorld(room.map, st.x, st.y+0.9, st.z, -Math.sin(this.yaw), 0, -Math.cos(this.yaw), 1.4);
      if (ahead < 1.2 && now > this.avoidUntil) { this.avoidUntil = now + 600; this.avoidDir = Math.random() < 0.5 ? -1 : 1; if (!t) this.pickWaypoint(now); }
    }
    if (now < this.avoidUntil && !t) wantYaw += this.avoidDir * 1.3;
    if (now - this.lastPos.t > 1000) {
      const moved = Math.hypot(st.x - this.lastPos.x, st.z - this.lastPos.z);
      if (f && moved < 0.5) { this.jumpUntil = now + 450; this.avoidUntil = now + 800; this.avoidDir = Math.random() < 0.5 ? -1 : 1; this.pickWaypoint(now); }
      this.lastPos = { x: st.x, z: st.z, t: now };
    }
    if (now < this.jumpUntil) j = 1;

    this.yaw += clamp(angDiff(wantYaw, this.yaw), -6 * DT, 6 * DT);
    this.pitch += clamp(wantPitch - this.pitch, -4 * DT, 4 * DT);
    p.queue.push({ seq: ++this.seq, f, b, l, r, j, s, c: 0, z: 0, yaw: this.yaw, pitch: clamp(this.pitch, -1.5, 1.5) });
  }
}
