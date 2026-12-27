const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Keyboard + mouse (pointer lock) on desktop; the TouchControls drive the same state on phones.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();this.padKeys=new Set();this.padButtons=[];this.keyboardKeys=new Set();
    this.mouseDown = false;
    this.rightDown = false; // aim down sights
    this.ctrlClick = false;
    this.dx = 0;
    this.dy = 0;
    this.onMove = null;
    this.onLockChange = null;
    this.onKeyDown = null;
    this.onWheel = null;
    this.touch = typeof window !== 'undefined' && 'ontouchstart' in window && window.matchMedia('(pointer: coarse)').matches;
    this.touchActive = false;
    this._bind();
  }
  get locked() { return this.touch ? this.touchActive : document.pointerLockElement === this.canvas; }
  lock() {
    if (this.touch) {
      if (!this.touchActive) { this.touchActive = true; if (this.onLockChange) this.onLockChange(true); }
      return;
    }
    const standard=()=>{try{const p=this.canvas.requestPointerLock();p?.catch?.(()=>{});}catch(_){}};
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true });
      p?.catch?.(e=>{if(e?.name==='NotSupportedError'||e?.name==='TypeError')standard();});
    } catch (_) { standard(); }
  }
  unlock() {
    if (this.touch) {
      if (!this.touchActive) return;
      this.touchActive = false;
      this._release();
      if (this.onLockChange) this.onLockChange(false);
    } else if (document.pointerLockElement) document.exitPointerLock();
  }
  _release() { this.mouseDown = false; this.rightDown = false; this.keys.clear();this.keyboardKeys.clear();this.padKeys.clear();this.padButtons=[];this.padFire=false;this.padAim=false; }
  pollGamepad(dt){
    const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected&&p.mapping==='standard');
    if(!this.locked||!pad){for(const k of this.padKeys)if(!this.keyboardKeys.has(k))this.keys.delete(k);this.padKeys.clear();if(this.padActive){this.padFire=false;this.padAim=false;}this.padActive=false;this.padButtons=[];return;}
    const active=pad.buttons.some(b=>b.pressed)||pad.axes.some(v=>Math.abs(v)>.23);
    if(!this.padActive&&!active)return;
    this.padActive=true;
    const [x,y,rx,ry]=pad.axes,held=new Set(),down=i=>!!pad.buttons[i]?.pressed;
    if(x<-.22)held.add('KeyA');if(x>.22)held.add('KeyD');if(y<-.22)held.add('KeyW');if(y>.22)held.add('KeyS');
    if(down(10))held.add('ShiftLeft');if(down(0))held.add('Space');if(down(1))held.add('KeyC');
    for(const k of this.padKeys)if(!held.has(k)&&!this.keyboardKeys.has(k))this.keys.delete(k);
    for(const k of held)this.keys.add(k);this.padKeys=held;
    for(const [i,k] of [[2,'KeyR'],[3,'KeyF'],[4,'Digit1'],[5,'Digit2'],[11,'KeyV'],[13,'KeyK']])if(down(i)&&!this.padButtons[i])this.onKeyDown?.(k);
    if(down(8)&&!this.padButtons[8])this.onPadMap?.();
    this.padButtons=pad.buttons.map(b=>b.pressed);
    const axis=v=>Math.abs(v)>.16?Math.sign(v)*(Math.abs(v)-.16)/.84:0;
    const mx=axis(rx)*dt*950,my=axis(ry)*dt*750;this.dx+=mx;this.dy+=my;if(mx||my)this.onMove?.(mx,my);
    this.padFire=down(7);this.padAim=down(6);
  }
  _bind() {
    document.addEventListener('pointerlockchange', () => {
      if (!this.locked) this._release();
      if (this.onLockChange) this.onLockChange(this.locked);
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked || this.touch) return;
      const mx = clamp(e.movementX || 0, -250, 250);
      const my = clamp(e.movementY || 0, -250, 250);
      this.dx += mx; this.dy += my;
      if (this.onMove) this.onMove(mx, my);
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.locked || this.touch) return;
      if (e.button === 2 || (e.button === 0 && e.ctrlKey)) { this.rightDown = true; this.ctrlClick = e.button === 0; } // Ctrl+click = right click on Mac
      else if (e.button === 0) this.mouseDown = true;
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 2 || this.ctrlClick) { this.rightDown = false; this.ctrlClick = false; }
      if (e.button === 0) this.mouseDown = false;
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (!this.locked) return;
      if (['Space', 'Tab', 'ShiftLeft', 'ShiftRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat && this.onKeyDown) this.onKeyDown(e.code);
      this.keyboardKeys.add(e.code);this.keys.add(e.code);
    });
    window.addEventListener('wheel', (e) => { if (this.locked && this.onWheel && Math.abs(e.deltaY) > 2) this.onWheel(e.deltaY > 0 ? 1 : -1); }, { passive: true });
    window.addEventListener('keyup', (e) => { this.keyboardKeys.delete(e.code);if(!this.padKeys.has(e.code))this.keys.delete(e.code); });
    window.addEventListener('blur', () => this._release());
  }
}
