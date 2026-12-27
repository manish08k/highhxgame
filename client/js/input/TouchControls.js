// On-screen controls for phones/tablets: left joystick, right-side look area and action buttons.
// They drive the same Input state as keyboard + mouse (keys / mouseDown / rightDown / onMove).
export class TouchControls {
  constructor(input, actions) {
    this.input = input;
    this.root = document.getElementById('touch');
    this.joyId = null;
    this.lookId = null;
    this.lastLook = null;
    this._build(actions);
  }
  show(v) { document.body.classList.toggle('touch-on', v); }

  _build(actions) {
    const inp = this.input;
    const root = this.root;
    root.textContent = '';

    const look = document.createElement('div');
    look.className = 'lookzone';
    root.appendChild(look);
    look.addEventListener('pointerdown', (e) => {
      if (this.lookId !== null) return;
      this.lookId = e.pointerId; this.lastLook = [e.clientX, e.clientY];
      look.setPointerCapture(e.pointerId);
    });
    look.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookId) return;
      const dx = (e.clientX - this.lastLook[0]) * 1.5, dy = (e.clientY - this.lastLook[1]) * 1.5;
      this.lastLook = [e.clientX, e.clientY];
      inp.dx += dx; inp.dy += dy;
      if (inp.onMove) inp.onMove(dx, dy);
    });
    const endLook = (e) => { if (e.pointerId === this.lookId) this.lookId = null; };
    look.addEventListener('pointerup', endLook);
    look.addEventListener('pointercancel', endLook);

    // joystick
    const joy = document.createElement('div');
    joy.className = 'joy';
    const knob = document.createElement('div');
    knob.className = 'knob';
    joy.appendChild(knob);
    root.appendChild(joy);
    const R = 55;
    const setKeys = (x, y, mag) => {
      const t = 0.35;
      const set = (code, on) => (on ? inp.keys.add(code) : inp.keys.delete(code));
      set('KeyW', y < -t); set('KeyS', y > t); set('KeyA', x < -t); set('KeyD', x > t);
      set('ShiftLeft', mag > 0.95 && y < -t);
    };
    const moveJoy = (e) => {
      const r = joy.getBoundingClientRect();
      let x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
      const m = Math.hypot(x, y);
      if (m > R) { x = (x / m) * R; y = (y / m) * R; }
      knob.style.transform = `translate(${x}px, ${y}px)`;
      setKeys(x / R, y / R, Math.min(1, m / R));
    };
    joy.addEventListener('pointerdown', (e) => { this.joyId = e.pointerId; joy.setPointerCapture(e.pointerId); moveJoy(e); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === this.joyId) moveJoy(e); });
    const endJoy = (e) => {
      if (e.pointerId !== this.joyId) return;
      this.joyId = null; knob.style.transform = '';
      for (const c of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) inp.keys.delete(c);
    };
    joy.addEventListener('pointerup', endJoy);
    joy.addEventListener('pointercancel', endJoy);

    // buttons
    const btn = (cls, label, down, up) => {
      const b = document.createElement('div');
      b.className = `tbtn ${cls}`;
      b.textContent = label;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('on'); b.setPointerCapture(e.pointerId); down(); });
      const end = () => { b.classList.remove('on'); if (up) up(); };
      b.addEventListener('pointerup', end);
      b.addEventListener('pointercancel', end);
      root.appendChild(b);
    };
    const hold = (code) => [() => inp.keys.add(code), () => inp.keys.delete(code)];
    const tap = (code) => [() => inp.onKeyDown && inp.onKeyDown(code), null];
    btn('fire', 'FIRE', () => { inp.mouseDown = true; }, () => { inp.mouseDown = false; });
    btn('jump', 'JUMP', ...hold('Space'));
    btn('crouch', 'CROUCH', ...hold('KeyC'));
    btn('prone', 'PRONE', ...tap('KeyZ'));
    btn('reload', 'RELOAD', ...tap('KeyR'));
    btn('swap', 'SWAP', () => inp.onWheel && inp.onWheel(1), null);
    btn('scope', 'SCOPE', () => { inp.rightDown = !inp.rightDown; }, null);
    btn('nade', 'NADE', ...tap('KeyG'));
    btn('chat', 'CHAT', () => actions.chat(), null);
    btn('view', 'VIEW', ...tap('KeyV'));
    btn('shoulder', 'SIDE', ...tap('KeyX'));
    btn('loot','LOOT',...tap('KeyF'));btn('bag','BAG',...tap('KeyK'));btn('melee','HIT',...tap('KeyL'));
    btn('menu', 'II', () => actions.menu(), null);
  }
}
