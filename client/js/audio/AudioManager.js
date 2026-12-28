// All sounds are synthesised with WebAudio - no asset files needed.
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.6;
    try {
      const saved = localStorage.getItem('hx_volume');
      if (saved !== null && Number.isFinite(Number(saved))) this.volume = Math.max(0, Math.min(1, Number(saved)));
    } catch (_) {}
    this.noise = null;this.spatialVoices=0;this.listenerPosition={x:0,y:0,z:0};
  }
  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.master) this.master.gain.value = this.volume;
    try { localStorage.setItem('hx_volume', String(this.volume)); } catch (_) {}
  }

  listener(position,yaw,pitch){
    if(!this.ctx)return;this.listenerPosition={x:position.x,y:position.y,z:position.z};const l=this.ctx.listener,f=[-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)],u=[Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),Math.cos(yaw)*Math.sin(pitch)];
    if(l.positionX){const t=this.ctx.currentTime;for(const [key,value] of Object.entries({positionX:position.x,positionY:position.y,positionZ:position.z,forwardX:f[0],forwardY:f[1],forwardZ:f[2],upX:u[0],upY:u[1],upZ:u[2]}))l[key].setValueAtTime(value,t);}
    else{l.setPosition(position.x,position.y,position.z);l.setOrientation(...f,...u);}
  }
  _out(gain=1,pan=0,position=null,blocked=false,reference=2){
    const g=this.ctx.createGain(),nodes=[g];g.gain.value=gain;let tail=g;
    if(blocked){const f=this.ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=850;g.gain.value*=.55;tail.connect(f);tail=f;nodes.push(f);}
    const useHRTF=position&&this.ctx.createPanner&&this.spatialVoices<32;
    if(useHRTF){this.spatialVoices++;
      const p=this.ctx.createPanner();p.panningModel='HRTF';p.distanceModel='inverse';p.refDistance=reference;p.rolloffFactor=.75;p.maxDistance=180;
      if(p.positionX){p.positionX.value=position.x;p.positionY.value=position.y;p.positionZ.value=position.z;}else p.setPosition(position.x,position.y,position.z);
      tail.connect(p);tail=p;nodes.push(p);
    }else if(this.ctx.createStereoPanner){if(position){const a=this.listenerPosition,d=Math.hypot(position.x-a.x,position.y-a.y,position.z-a.z);g.gain.value*=reference/(reference+.75*Math.max(0,d-reference));}const p=this.ctx.createStereoPanner();p.pan.value=Math.max(-1,Math.min(1,pan));tail.connect(p);tail=p;nodes.push(p);}
    tail.connect(this.master);setTimeout(()=>{if(useHRTF)this.spatialVoices--;nodes.forEach(n=>{try{n.disconnect();}catch{}});},2200);return g;
  }
  _noise(out, t, dur, type, f0, f1, vol, offset) {
    const n = this.ctx.createBufferSource();
    n.buffer = this.noise;
    n.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f); f.connect(g); g.connect(out);
    n.start(t, offset ?? Math.random() * 0.5);
    n.stop(t + dur + 0.02);n.onended=()=>{n.disconnect();f.disconnect();g.disconnect();};
  }
  _tone(out, t, f0, f1, dur, vol, type = 'sine') {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.02);o.onended=()=>{o.disconnect();g.disconnect();};
  }

  shot({ gain = 1, pan = 0, kind = 'ar',position=null,blocked=false } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this._out(gain,pan,position,blocked,6);
    if (kind === 'sn') {
      this._noise(out, t, 0.55, 'lowpass', 4500, 150, 1.4);
      this._noise(out, t, 0.08, 'highpass', 2000, 2000, 0.8);
      this._tone(out, t, 90, 22, 0.35, 1.3);
      this._noise(out, t + 0.55, 0.05, 'bandpass', 1800, 1500, 0.6, 0.1); // bolt
      this._noise(out, t + 0.7, 0.05, 'bandpass', 2400, 2000, 0.6, 0.1);
    } else if (kind === 'sg') {
      this._noise(out, t, 0.38, 'lowpass', 3600, 200, 1.3);
      this._noise(out, t, 0.06, 'highpass', 2500, 2500, 0.6);
      this._tone(out, t, 120, 28, 0.24, 1.2);
    } else if (kind === 'smg') {
      this._noise(out, t, 0.09, 'lowpass', 6500, 500, 0.9);
      this._noise(out, t, 0.03, 'highpass', 3500, 3500, 0.4);
      this._tone(out, t, 230, 60, 0.07, 0.7);
    } else {
      this._noise(out, t, 0.14, 'lowpass', 5200, 380, 1);
      this._noise(out, t, 0.04, 'highpass', 3000, 3000, 0.5);
      this._tone(out, t, 170, 45, 0.11, 0.9);
    }
  }
  boom({ gain = 1, pan = 0,position=null,blocked=false } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this._out(gain,pan,position,blocked,6);
    this._noise(out, t, 0.9, 'lowpass', 1800, 50, 1.6);
    this._tone(out, t, 80, 18, 0.7, 1.4);
  }
  pickup() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this._out(0.5);
    [523, 659, 784].forEach((f, i) => this._tone(out, t + i * 0.07, f, f, 0.16, 0.45, 'triangle'));
  }
  switch() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this._out(0.45);
    this._noise(out, t, 0.04, 'bandpass', 1800, 1500, 0.8, 0.1);
    this._noise(out, t + 0.12, 0.05, 'bandpass', 2600, 2000, 0.8, 0.1);
  }
  reload() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this._out(0.5);
    for (const dt of [0.15, 0.85, 1.55]) this._noise(out, t + dt, 0.05, 'bandpass', 2400, 1800, 0.8, 0.1);
    this._tone(out, t + 0.85, 300, 160, 0.06, 0.3, 'square');
  }
  empty() {
    if (!this.ctx) return;
    this._noise(this._out(0.4), this.ctx.currentTime, 0.04, 'bandpass', 3000, 2500, 0.7, 0.2);
  }
  hit(head, kill) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this._out(0.5);
    this._tone(out, t, kill ? 900 : head ? 1900 : 1300, kill ? 500 : head ? 1500 : 1000, 0.07, 0.6, 'triangle');
    if (head) this._tone(out, t + 0.04, 2400, 2000, 0.08, 0.4, 'triangle');
  }
  kill() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this._out(0.5);
    this._tone(out, t, 660, 660, 0.12, 0.5, 'square');
    this._tone(out, t + 0.1, 990, 990, 0.2, 0.5, 'square');
  }
  hurt() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this._out(0.8);
    this._tone(out, t, 120, 50, 0.18, 0.8);
    this._noise(out, t, 0.1, 'lowpass', 900, 200, 0.6);
  }
  death() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this._out(0.8);
    this._tone(out, t, 220, 35, 0.8, 0.8, 'sawtooth');
    this._noise(out, t, 0.5, 'lowpass', 1200, 80, 0.5);
  }
  respawn() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this._out(0.4);
    this._tone(out, t, 200, 900, 0.35, 0.5, 'triangle');
  }
  step(surface='grass',{gain=1,pan=0,position=null,blocked=false}={}) {
    if (!this.ctx) return;
    this._noise(this._out(0.12*gain,pan,position,blocked,1.4), this.ctx.currentTime, 0.07, 'lowpass', surface==='road'?1300:500, 150, 0.8);
  }
  matchStart() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this._out(0.5);
    [440, 554, 659].forEach((f, i) => this._tone(out, t + i * 0.12, f, f, 0.2, 0.5, 'square'));
  }
  matchEnd() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this._out(0.5);
    [659, 554, 440, 330].forEach((f, i) => this._tone(out, t + i * 0.15, f, f, 0.25, 0.5, 'square'));
  }
}
