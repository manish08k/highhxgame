const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouseDown = false;
    this.dx = 0;
    this.dy = 0;
    this.onMove = null;
    this.onLockChange = null;
    this.onKeyDown = null;
    this.onWheel = null;
    this._bind();
  }
  get locked() { return document.pointerLockElement === this.canvas; }
  lock() {
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch(() => { try { this.canvas.requestPointerLock(); } catch (_) { /* ignore */ } });
    } catch (_) {
      try { this.canvas.requestPointerLock(); } catch (__) { /* ignore */ }
    }
  }
  _bind() {
    document.addEventListener('pointerlockchange', () => {
      if (!this.locked) { this.mouseDown = false; this.keys.clear(); }
      if (this.onLockChange) this.onLockChange(this.locked);
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      const mx = clamp(e.movementX || 0, -250, 250);
      const my = clamp(e.movementY || 0, -250, 250);
      this.dx += mx; this.dy += my;
      if (this.onMove) this.onMove(mx, my);
    });
    document.addEventListener('mousedown', (e) => { if (this.locked && e.button === 0) this.mouseDown = true; });
    document.addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseDown = false; });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (!this.locked) return;
      if (['Space', 'Tab', 'ShiftLeft', 'ShiftRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat && this.onKeyDown) this.onKeyDown(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('wheel', (e) => { if (this.locked && this.onWheel && Math.abs(e.deltaY) > 2) this.onWheel(e.deltaY > 0 ? 1 : -1); }, { passive: true });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; });
  }
}
