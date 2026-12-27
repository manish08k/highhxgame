import { createState, stepPlayer, cloneState } from '../../shared/movement.js';

// Client-side prediction + server reconciliation for the local player.
export class LocalPlayer {
  constructor(map) {
    this.map = map;
    this.state = createState();
    this.prev = cloneState(this.state);
    this.pending = [];
    this.seq = 0;
  }
  spawn(sp) {
    this.state = createState(sp.x, sp.y, sp.z, sp.yaw, 0);
    this.state.drop=!!sp.drop;this.state.plane=!!sp.plane;this.state.vehicle=sp.vehicle||null;this.state.onGround=!sp.drop;
    this.prev = cloneState(this.state);
    this.pending = [];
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
    this.pending.push(inp);
    return inp;
  }
  reconcile(sv) {
    this.pending = this.pending.filter((i) => i.seq > sv.sq);
    const s = { x: sv.x, y: sv.y, z: sv.z, vx: sv.vx, vy: sv.vy, vz: sv.vz, onGround: !!sv.g, drop:!!sv.drop,plane:!!sv.plane,lift:!!sv.lift, vehicle:sv.vehicle||null, swim:!!sv.swim, climb:!!sv.climb, stance: sv.c, slide: sv.sl, slideCd: sv.sd, sx: sv.sx, sz: sv.sz, yaw: sv.vehicle?sv.yaw:this.state.yaw, pitch: this.state.pitch };
    for (const i of this.pending) stepPlayer(s, i, undefined, this.map);
    const cur = this.state;
    const err = Math.hypot(s.x - cur.x, s.y - cur.y, s.z - cur.z);
    if (err > 2 || cur.drop!==s.drop||cur.plane!==s.plane||cur.lift!==s.lift||cur.vehicle!==s.vehicle||cur.swim!==s.swim||cur.climb!==s.climb) {
      Object.assign(cur, s);
      this.prev = cloneState(cur);
    } else if (err > 0.005) {
      cur.x += (s.x - cur.x) * 0.3;
      cur.y += (s.y - cur.y) * 0.3;
      cur.z += (s.z - cur.z) * 0.3;
      cur.vx = s.vx; cur.vy = s.vy; cur.vz = s.vz; cur.onGround = s.onGround;cur.drop=s.drop;
      cur.stance = s.stance; cur.slide = s.slide; cur.slideCd = s.slideCd; cur.sx = s.sx; cur.sz = s.sz;
    }
  }
  renderPos(alpha, out) {
    const a = this.prev, b = this.state;
    out.x = a.x + (b.x - a.x) * alpha;
    out.y = a.y + (b.y - a.y) * alpha;
    out.z = a.z + (b.z - a.z) * alpha;
    return out;
  }
}
