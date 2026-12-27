// Battle-royale safe zone: waits, then shrinks to a new smaller circle (centre moves inside the old one).
export const ZONE_PHASES = [
  { wait: 60, shrink: 50, r: 85, dps: 1.5 },
  { wait: 45, shrink: 40, r: 55, dps: 3 },
  { wait: 40, shrink: 35, r: 32, dps: 5 },
  { wait: 30, shrink: 30, r: 16, dps: 8 },
  { wait: 20, shrink: 25, r: 4, dps: 14 },
];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r1 = (n) => Math.round(n * 10) / 10;

export class Zone {
  constructor(half) { this.half = half; this.reset(); }
  reset() {
    this.cx = 0; this.cz = 0; this.r = this.half * 1.45;
    this.nx = 0; this.nz = 0; this.nr = this.r;
    this.phase = -1; this.stage = 'idle'; this.until = 0; this.t0 = 0; this.from = null;
  }
  get active() { return this.stage !== 'idle'; }
  start(now) {
    this.phase = 0;
    this.stage = 'wait';
    this.until = now + ZONE_PHASES[0].wait * 1000;
    this.pickTarget();
  }
  pickTarget() {
    const ph = ZONE_PHASES[this.phase];
    const maxOff = Math.max(0, this.r - ph.r) * 0.8;
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * maxOff;
    const lim = Math.max(0, this.half - ph.r - 2);
    this.nx = clamp(this.cx + Math.cos(a) * d, -lim, lim);
    this.nz = clamp(this.cz + Math.sin(a) * d, -lim, lim);
    this.nr = ph.r;
  }
  update(now) {
    if (this.stage === 'wait' && now >= this.until) {
      this.stage = 'shrink';
      this.t0 = now;
      this.until = now + ZONE_PHASES[this.phase].shrink * 1000;
      this.from = { cx: this.cx, cz: this.cz, r: this.r };
    }
    if (this.stage === 'shrink') {
      const k = Math.min(1, (now - this.t0) / (this.until - this.t0));
      this.cx = this.from.cx + (this.nx - this.from.cx) * k;
      this.cz = this.from.cz + (this.nz - this.from.cz) * k;
      this.r = this.from.r + (this.nr - this.from.r) * k;
      if (k >= 1) {
        this.phase++;
        if (this.phase >= ZONE_PHASES.length) { this.stage = 'final'; this.phase = ZONE_PHASES.length - 1; }
        else { this.stage = 'wait'; this.until = now + ZONE_PHASES[this.phase].wait * 1000; this.pickTarget(); }
      }
    }
  }
  contains(x, z) { return Math.hypot(x - this.cx, z - this.cz) <= this.r; }
  dps() { return ZONE_PHASES[clamp(this.phase, 0, ZONE_PHASES.length - 1)].dps; }
  // compact state for clients: centre, radius, next centre/radius, stage(0 idle,1 wait,2 shrink,3 final), ms left, phase, dps
  pack(now) {
    const code = { idle: 0, wait: 1, shrink: 2, final: 3 }[this.stage];
    return [r1(this.cx), r1(this.cz), r1(this.r), r1(this.nx), r1(this.nz), r1(this.nr), code, Math.max(0, this.until - now), this.phase + 1, this.dps()];
  }
}
