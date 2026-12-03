import * as THREE from 'three';
import { DT, PLAYER } from '../../shared/constants.js';
import { WEAPONS, DEFAULT_WEAPON } from '../../shared/weapons.js';
import { rayWorld } from '../../shared/map.js';
import { INTERP_DELAY_MS } from '../config.js';
import { buildWorld } from '../world/MapBuilder.js';
import { Effects } from '../world/Effects.js';
import { LocalPlayer } from '../entities/LocalPlayer.js';
import { RemotePlayers } from '../entities/RemotePlayers.js';
import { ViewModel } from '../weapons/ViewModel.js';
import { Input } from '../input/Input.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Game {
  constructor({ net, ui, audio }) {
    this.net = net; this.ui = ui; this.audio = audio;
    this.weapon = WEAPONS[DEFAULT_WEAPON];
    this.yaw = 0; this.pitch = 0; this.camKick = 0;
    this.sens = Number(localStorage.getItem('hx_sens')) || 1;
    this.hp = 100; this.ammo = this.weapon.mag; this.alive = false;
    this.matchState = 'playing';
    this.reloading = false; this.reloadEnd = 0; this.nextShotAt = 0;
    this.outbox = []; this.acc = 0; this.last = performance.now();
    this.snapT = 0; this.snapLocal = 0; this.running = false;
    this.killerId = null; this.deathPos = new THREE.Vector3(); this.deathAt = 0;
    this.stepDist = 0; this.fpsFrames = 0; this.fpsT = 0; this.fps = 0;
    this.sprinting = false;
    this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.rp = { x: 0, y: 0, z: 0 };
  }

  start(res) {
    const ui = this.ui;
    this.me = { id: res.id, name: res.name };
    this.code = res.code;
    this.canvas = document.getElementById('game');
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.autoClear = false;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 500);
    this.camera.rotation.order = 'YXZ';
    this.world = buildWorld(this.scene);
    this.effects = new Effects(this.scene);
    this.remote = new RemotePlayers(this.scene);
    this.vm = new ViewModel();
    this.local = new LocalPlayer();
    this.input = new Input(this.canvas);
    this._resize();
    window.addEventListener('resize', () => this._resize());

    this.input.onMove = (mx, my) => {
      if (!this.alive) return;
      const k = 0.0022 * this.sens;
      this.yaw -= mx * k;
      this.pitch = clamp(this.pitch - my * k, -1.5, 1.5);
    };
    this.input.onKeyDown = (code) => { if (code === 'KeyR') this.requestReload(); };
    this.input.onLockChange = (locked) => {
      if (locked) { this.audio.resume(); ui.showPause(false); }
      else if (this.running) ui.showPause(true, 'PAUSED');
    };

    // pause menu wiring
    const sens = document.getElementById('sens'), vol = document.getElementById('vol');
    sens.value = this.sens; vol.value = this.audio.volume;
    sens.oninput = () => { this.sens = Number(sens.value); localStorage.setItem('hx_sens', String(this.sens)); };
    vol.oninput = () => this.audio.setVolume(Number(vol.value));
    document.getElementById('resumeBtn').onclick = () => this.input.lock();
    document.getElementById('leaveBtn').onclick = () => location.reload();
    document.getElementById('fsBtn').onclick = () => document.documentElement.requestFullscreen?.();

    this._registerNet();
    for (const p of res.players) this.remote.add(p);
    this.local.spawn(res.spawn);
    this.yaw = res.spawn.yaw; this.pitch = 0;
    this.hp = res.hp; this.ammo = res.ammo; this.alive = true;
    this.matchState = res.match.s;
    ui.setKillLimit(20);
    ui.setTimer(res.match.tl);
    ui.setScores(res.scores, this.me.id);
    ui.setHealth(this.hp);
    ui.hud(true);
    ui.setProtection(res.protectMs > 0);
    this.vm.drawIn();
    ui.showPause(true, 'DEPLOY');
    this.input.lock();
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  _resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.vm.resize(w / h);
  }

  // ---------- networking ----------
  _registerNet() {
    const n = this.net, ui = this.ui, id = this.me.id;
    n.on('snap', (s) => this.onSnap(s));
    n.on('shot', (s) => this.onRemoteShot(s));
    n.on('hit', (h) => {
      ui.hitMarker(h.k ? 'kill' : h.h ? 'head' : 'hit');
      this.audio.hit(!!h.h, !!h.k);
    });
    n.on('damaged', (d) => {
      this.hp = d.hp; ui.setHealth(d.hp); ui.damageFlash(); this.audio.hurt();
      this.camKick = Math.min(0.12, this.camKick + 0.03);
      const dx = d.f[0] - this.local.state.x, dz = d.f[1] - this.local.state.z;
      const rel = Math.atan2(-dx, -dz) - this.yaw;
      ui.damageDir((-rel * 180) / Math.PI);
    });
    n.on('died', (d) => this.onDied(d));
    n.on('respawn', (r) => this.onRespawn(r));
    n.on('ammo', (a) => {
      this.ammo = a.a;
      if (a.r > 0) {
        if (!this.reloading) this.audio.reload();
        this.reloading = true; this.reloadEnd = performance.now() + a.r;
      } else this.reloading = false;
    });
    n.on('kill', (k) => {
      ui.addKill(k, id);
      if (k.k === id && k.v !== id) { ui.notice(`YOU ELIMINATED ${k.vn}`, 'kill'); this.audio.kill(); }
    });
    n.on('scores', (list) => ui.setScores(list, id));
    n.on('playerJoined', (p) => { this.remote.add(p); ui.feedInfo(`${p.name} joined`); });
    n.on('playerLeft', (p) => { this.remote.remove(p.id); ui.feedInfo(`${p.name} left`); });
    n.on('match', (m) => {
      if (m.s === 'over') {
        this.matchState = 'over';
        this.input.mouseDown = false;
        ui.showGameOver(m, id);
        this.audio.matchEnd();
      } else {
        this.matchState = 'playing';
        ui.hideGameOver();
        ui.notice('MATCH START');
        this.audio.matchStart();
      }
    });
    n.on('connect', () => location.reload()); // reconnected after a drop: rejoin via ?room=CODE
    n.on('disconnect', () => { this.running = false; ui.showDisconnected(); document.exitPointerLock?.(); });
  }

  serverNow() { return this.snapT ? this.snapT + (performance.now() - this.snapLocal) : Date.now(); }

  onSnap(s) {
    this.snapT = s.t; this.snapLocal = performance.now();
    if (s.m.s !== this.matchState && s.m.s === 'playing') this.matchState = 'playing';
    this.ui.setTimer(s.m.tl);
    for (const e of s.p) {
      if (e.i === this.me.id) {
        if (this.alive && e.a) { this.hp = e.hp; this.ui.setHealth(e.hp); this.local.reconcile(e); }
        this.ui.setProtection(!!e.pr && !!e.a);
      } else this.remote.push(e.i, s.t, e);
    }
  }

  onRemoteShot(s) {
    const now = performance.now();
    this.remote.flash(s.id, now);
    const end = this.v2.set(s.e[0], s.e[1], s.e[2]);
    if (this.remote.muzzleWorld(s.id, this.v1)) {
      this.effects.tracer(this.v1, end);
      this.effects.muzzleLight(this.v1);
      const dx = this.v1.x - this.camera.position.x, dz = this.v1.z - this.camera.position.z;
      const dist = Math.hypot(dx, dz) || 1;
      const pan = (dx * Math.cos(this.yaw) + dz * -Math.sin(this.yaw)) / dist;
      this.audio.shot({ gain: 1 / (1 + dist * 0.12), pan });
    }
    if (s.h === 1) this.effects.impact(end, 'blood');
    else if (s.h === 2) this.effects.impact(end, 'spark');
  }

  onDied(d) {
    this.alive = false;
    this.killerId = d.by;
    this.deathPos.set(this.local.state.x, this.local.state.y, this.local.state.z);
    this.deathAt = performance.now();
    this.reloading = false;
    this.input.mouseDown = false;
    this.ui.showDeath(d.bn, d.ms);
    this.ui.setHealth(0);
    this.audio.death();
  }

  onRespawn(r) {
    this.local.spawn(r);
    this.yaw = r.yaw; this.pitch = 0;
    this.alive = true; this.hp = r.hp; this.ammo = r.ammo; this.reloading = false;
    this.outbox = []; this.acc = 0; this.camKick = 0;
    this.ui.hideDeath(); this.ui.setHealth(r.hp);
    this.vm.drawIn();
    this.audio.respawn();
  }

  // ---------- gameplay ----------
  requestReload() {
    if (!this.alive || this.matchState !== 'playing' || this.reloading || this.ammo >= this.weapon.mag) return;
    this.reloading = true;
    this.reloadEnd = performance.now() + this.weapon.reloadMs;
    this.audio.reload();
    this.net.reload();
  }

  simTick() {
    if (!this.alive || this.matchState !== 'playing') return;
    const k = this.input.keys, c = this.input.locked;
    const flags = {
      f: c && k.has('KeyW') ? 1 : 0, b: c && k.has('KeyS') ? 1 : 0,
      l: c && k.has('KeyA') ? 1 : 0, r: c && k.has('KeyD') ? 1 : 0,
      j: c && k.has('Space') ? 1 : 0,
      s: c && (k.has('ShiftLeft') || k.has('ShiftRight')) ? 1 : 0,
    };
    this.outbox.push(this.local.tick(flags, this.yaw, this.pitch));
  }

  handleFire(now) {
    if (!this.alive || this.matchState !== 'playing' || !this.input.locked) return;
    if (this.reloading && now > this.reloadEnd + 800) this.reloading = false;
    if (!this.input.mouseDown || this.reloading || now < this.nextShotAt) return;
    if (this.ammo <= 0) { this.nextShotAt = now + 300; this.audio.empty(); this.requestReload(); return; }
    this.fire(now);
  }

  fire(now) {
    this.ammo--;
    this.nextShotAt = now + 60000 / this.weapon.rpm + 4;
    const yaw = Math.round(this.yaw * 1e4) / 1e4, pitch = Math.round(this.pitch * 1e4) / 1e4;
    this.net.shoot({ t: Math.round(this.serverNow() - INTERP_DELAY_MS), yaw, pitch });
    this.vm.shoot();
    this.audio.shot({ gain: 0.9 });
    this.camKick = Math.min(0.08, this.camKick + 0.01 + Math.random() * 0.006);

    const st = this.local.state;
    const cp = Math.cos(pitch);
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    const oy = st.y + PLAYER.eye;
    const t = rayWorld(st.x, oy, st.z, dx, dy, dz, 120);
    const end = this.v2.set(st.x + dx * t, oy + dy * t, st.z + dz * t);
    this.vm.muzzleToWorld(this.camera, this.v1);
    this.effects.tracer(this.v1, end);
    this.effects.muzzleLight(this.v1);
    if (t < 119.9) this.effects.impact(end, 'spark');
  }

  _camera(dt, now, alpha) {
    const cam = this.camera;
    if (this.alive) {
      this.local.renderPos(alpha, this.rp);
      cam.position.set(this.rp.x, this.rp.y + PLAYER.eye, this.rp.z);
      cam.rotation.set(this.pitch + this.camKick, this.yaw, 0);
    } else {
      const t = (now - this.deathAt) / 1000;
      cam.position.set(this.deathPos.x, this.deathPos.y + 0.6 + Math.min(1.4, t * 0.6), this.deathPos.z);
      const kp = this.remote.getPos(this.killerId);
      if (kp) cam.lookAt(kp.x, kp.y + 1.4, kp.z);
    }
    this.camKick += (0 - this.camKick) * Math.min(1, dt * 10);
    const fov = 75 + (this.sprinting ? 6 : 0);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 8); cam.updateProjectionMatrix(); }
    this.world.sky.position.copy(cam.position);
    this.world.sun.position.set(cam.position.x - 30, 50, cam.position.z + 20);
    this.world.sun.target.position.set(cam.position.x, 0, cam.position.z);
    this.world.sun.target.updateMatrixWorld();
  }

  frame = (nowMs) => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (nowMs - this.last) / 1000);
    this.last = nowMs;

    this.acc += dt;
    let steps = 0;
    while (this.acc >= DT && steps < 5) { this.simTick(); this.acc -= DT; steps++; }
    if (steps >= 5) this.acc = 0;
    if (this.outbox.length) { this.net.sendInputs(this.outbox); this.outbox = []; }
    this.handleFire(nowMs);

    const st = this.local.state;
    const speed = Math.hypot(st.vx, st.vz);
    const k = this.input.keys;
    this.sprinting = this.alive && this.input.locked && (k.has('ShiftLeft') || k.has('ShiftRight')) && k.has('KeyW') && speed > 6;

    this.remote.update(this.serverNow() - INTERP_DELAY_MS, dt, nowMs);
    this.effects.update(dt);
    this._camera(dt, nowMs, this.acc / DT);

    const mdx = this.input.dx, mdy = this.input.dy;
    this.input.dx = this.input.dy = 0;
    const reloadT = this.reloading ? 1 - (this.reloadEnd - nowMs) / this.weapon.reloadMs : 0;
    this.vm.update(dt, { speed, sprint: this.sprinting, onGround: st.onGround, reloading: this.reloading, reloadT, mdx, mdy });

    if (this.alive && st.onGround && speed > 1 && this.matchState === 'playing') {
      this.stepDist += speed * dt;
      if (this.stepDist > (this.sprinting ? 2.1 : 2.6)) { this.stepDist = 0; this.audio.step(); }
    }

    // HUD
    const ui = this.ui;
    ui.setAmmo(this.ammo, this.weapon.mag, this.reloading);
    ui.setCrosshair(Math.round(6 + speed * 1.2 + (st.onGround ? 0 : 8) + this.camKick * 150));
    ui.showScoreboard(this.input.keys.has('Tab'));
    this.fpsFrames++; this.fpsT += dt;
    if (this.fpsT >= 0.5) { this.fps = Math.round(this.fpsFrames / this.fpsT); this.fpsFrames = 0; this.fpsT = 0; ui.setNet(`ROOM ${this.code} · ${this.fps} FPS · ${this.net.rtt} ms`); }

    // render
    const r = this.renderer;
    r.clear();
    r.render(this.scene, this.camera);
    if (this.alive) { r.clearDepth(); r.render(this.vm.scene, this.vm.camera); }
  };
}
