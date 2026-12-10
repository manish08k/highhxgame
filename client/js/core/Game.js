import * as THREE from 'three';
import { DT, STANCE } from '../../shared/constants.js';
import { WEAPONS, WEAPON_ORDER } from '../../shared/weapons.js';
import { VOICE_LINES } from '../../shared/chat.js';
import { getMap, rayWorld } from '../../shared/maps.js';
import { eyeOf } from '../../shared/movement.js';
import { INTERP_DELAY_MS } from '../config.js';
import { buildWorld } from '../world/MapBuilder.js';
import { Effects } from '../world/Effects.js';
import { LocalPlayer } from '../entities/LocalPlayer.js';
import { RemotePlayers } from '../entities/RemotePlayers.js';
import { ViewModel } from '../weapons/ViewModel.js';
import { Input } from '../input/Input.js';
import { TouchControls } from '../input/TouchControls.js';
import { Minimap } from '../ui/Minimap.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Game {
  constructor({ net, ui, audio }) {
    this.net = net; this.ui = ui; this.audio = audio;
    this.weaponId = 'ar'; this.weapon = WEAPONS.ar; this.ammoBy = {};
    this.yaw = 0; this.pitch = 0; this.camKick = 0;
    this.sens = Number(localStorage.getItem('hx_sens')) || 1;
    this.baseFov = Number(localStorage.getItem('hx_fov')) || 75;
    this.hp = 100; this.ammo = this.weapon.mag; this.alive = false;
    this.matchState = 'playing';
    this.reloading = false; this.reloadEnd = 0; this.nextShotAt = 0;
    this.outbox = []; this.acc = 0; this.last = performance.now();
    this.snapT = 0; this.snapLocal = 0; this.running = false;
    this.killerId = null; this.deathPos = new THREE.Vector3(); this.deathAt = 0;
    this.stepDist = 0; this.fpsFrames = 0; this.fpsT = 0; this.fps = 0; this.frameN = 0;
    this.sprinting = false; this.ads = false; this.proneToggle = false;
    this.chatOpen = false; this.quickOpen = false; this.quickTimer = null;
    this.packMask = 63; this.spotted = new Map();
    this.eyeOff = { x: 0, y: STANCE[0].eye, z: 0 };
    this.tmpS = { x: 0, y: 0, z: 0, yaw: 0, stance: 0 }; this.eyeT = { x: 0, y: 0, z: 0 };
    this.mode = 'ffa'; this.team = -1;
    this.nades = 2; this.nadeMeshes = new Map(); this.uavUntil = 0;
    this.specId = null; this.specHiddenId = null; this.specCycleAt = 0;
    this.muted = new Set(JSON.parse(localStorage.getItem('hx_muted') || '[]'));
    this.low = false;
    this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.rp = { x: 0, y: 0, z: 0 };
  }

  start(res) {
    const ui = this.ui;
    this.me = { id: res.id, name: res.name };
    this.code = res.code;
    this.token = res.token;
    this.mode = res.mode; this.team = res.team;
    this.map = getMap(res.map);
    this.nades = res.g;
    this.canvas = document.getElementById('game');
    const low = (this.low = localStorage.getItem('hx_quality') === 'low');
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !low, powerPreference: 'high-performance' }));
    r.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 1.25));
    r.shadowMap.enabled = !low;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.autoClear = false;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.baseFov, 1, 0.05, 500);
    this.camera.rotation.order = 'YXZ';
    this.world = buildWorld(this.scene, this.map);
    if (low) this.world.sun.castShadow = false;
    this.effects = new Effects(this.scene);
    this.remote = new RemotePlayers(this.scene);
    this.vm = new ViewModel();
    this.local = new LocalPlayer(this.map);
    this.input = new Input(this.canvas);
    this.minimap = new Minimap(document.getElementById('minimap'), this.map);
    if (this.input.touch) {
      this.touch = new TouchControls(this.input, { chat: () => this.openChat(false), menu: () => this.input.unlock() });
    }
    this._resize();
    window.addEventListener('resize', () => this._resize());

    this.input.onMove = (mx, my) => {
      if (!this.alive) return;
      const k = 0.0022 * this.sens * (this.camera.fov / this.baseFov); // slower turning while zoomed
      this.yaw -= mx * k;
      this.pitch = clamp(this.pitch - my * k, -1.5, 1.5);
    };
    this.input.onKeyDown = (code) => this.onKey(code);
    this.input.onWheel = (dir) => {
      const i = WEAPON_ORDER.indexOf(this.weaponId);
      this.switchTo(WEAPON_ORDER[(i + dir + WEAPON_ORDER.length) % WEAPON_ORDER.length]);
    };
    this.input.onLockChange = (locked) => {
      if (this.touch) this.touch.show(locked);
      if (locked) { this.audio.resume(); ui.showPause(false); }
      else if (this.running && !this.chatOpen) ui.showPause(true, 'PAUSED');
    };

    const sens = document.getElementById('sens'), vol = document.getElementById('vol');
    const fov = document.getElementById('fov'), quality = document.getElementById('quality');
    sens.value = this.sens; vol.value = this.audio.volume; fov.value = this.baseFov; quality.value = low ? 'low' : 'high';
    sens.oninput = () => { this.sens = Number(sens.value); localStorage.setItem('hx_sens', String(this.sens)); };
    vol.oninput = () => this.audio.setVolume(Number(vol.value));
    fov.oninput = () => { this.baseFov = Number(fov.value); localStorage.setItem('hx_fov', String(this.baseFov)); };
    quality.onchange = () => localStorage.setItem('hx_quality', quality.value);
    document.getElementById('resumeBtn').onclick = () => this.input.lock();
    document.getElementById('leaveBtn').onclick = () => { location.href = location.pathname; };
    document.getElementById('fsBtn').onclick = () => document.documentElement.requestFullscreen?.();

    this._registerNet();
    for (const p of res.players) this.remote.add(p);
    this.local.spawn(res.spawn);
    this.yaw = res.spawn.yaw; this.pitch = 0;
    this.hp = res.hp; this.alive = true;
    this.ammoBy = { ...res.mags };
    this.setWeaponLocal(res.weapon);
    this.matchState = res.match.s;
    ui.setKillLimit(res.rules.killLimit);
    ui.setTeamScore(res.tk, this.mode === 'tdm');
    ui.setTimer(res.match.tl);
    ui.setScores(res.scores, this.me.id);
    ui.setHealth(this.hp);
    ui.hud(true);
    ui.setProtection(res.protectMs > 0);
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

  setMap(id) {
    if (!id || id === this.map.id) return;
    this.world.dispose();
    this.map = getMap(id);
    this.world = buildWorld(this.scene, this.map);
    if (this.low) this.world.sun.castShadow = false;
    this.local.map = this.map;
    this.minimap = new Minimap(document.getElementById('minimap'), this.map);
    this.packMask = (1 << this.map.packs.length) - 1;
    for (const m of this.nadeMeshes.values()) { this.scene.remove(m.mesh); }
    this.nadeMeshes.clear();
    this.ui.notice(`MAP: ${this.map.name.toUpperCase()}`);
  }

  localSys(m) { this.ui.addChat({ n: 'SYSTEM', m, t: -1, tm: 0, v: 0, sys: 1 }); }

  command(text) {
    const [cmd, ...rest] = text.slice(1).trim().split(/\s+/);
    const name = rest.join(' ').trim();
    switch ((cmd || '').toLowerCase()) {
      case 'mute':
        if (!name) return this.localSys(this.muted.size ? `Muted: ${[...this.muted].join(', ')}` : 'Nobody is muted. Use /mute NAME');
        this.muted.add(name.toLowerCase());
        localStorage.setItem('hx_muted', JSON.stringify([...this.muted]));
        return this.localSys(`${name} is muted (chat + voice lines).`);
      case 'unmute':
        this.muted.delete(name.toLowerCase());
        localStorage.setItem('hx_muted', JSON.stringify([...this.muted]));
        return this.localSys(`${name} is unmuted.`);
      case 'report': return name ? this.net.cmd('report', name) : this.localSys('Usage: /report NAME');
      case 'kick': return name ? this.net.cmd('kick', name) : this.localSys('Usage: /kick NAME (room host only)');
      default: return this.localSys('Commands: /mute NAME · /unmute NAME · /report NAME · /kick NAME (host)');
    }
  }

  throwGrenade() {
    if (!this.alive || this.matchState !== 'playing' || this.nades <= 0) return;
    this.nades--;
    this.net.grenade({ yaw: Math.round(this.yaw * 1e4) / 1e4, pitch: Math.round(this.pitch * 1e4) / 1e4 });
    this.audio.switch();
  }

  updateGrenades(list) {
    const seen = new Set();
    for (const [id, x, y, z] of list || []) {
      seen.add(id);
      let g = this.nadeMeshes.get(id);
      if (!g) {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshStandardMaterial({ color: 0x3b4a2f, roughness: 0.6, metalness: 0.3 }));
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        this.scene.add(mesh);
        g = { mesh, target: new THREE.Vector3(x, y, z) };
        this.nadeMeshes.set(id, g);
      }
      g.target.set(x, y, z);
    }
    for (const [id, g] of this.nadeMeshes) {
      if (!seen.has(id)) { this.scene.remove(g.mesh); g.mesh.geometry.dispose(); g.mesh.material.dispose(); this.nadeMeshes.delete(id); }
    }
  }

  onBoom(b) {
    const pos = this.v2.set(b.x, b.y, b.z);
    this.effects.explosion(pos);
    const dist = pos.distanceTo(this.camera.position);
    const dx = b.x - this.camera.position.x, dz = b.z - this.camera.position.z;
    const pan = (dx * Math.cos(this.yaw) + dz * -Math.sin(this.yaw)) / (Math.hypot(dx, dz) || 1);
    this.audio.boom({ gain: 1 / (1 + dist * 0.06), pan });
    if (dist < 16) this.camKick = Math.min(0.14, this.camKick + 0.1 * (1 - dist / 16));
  }

  cycleSpec(dir) {
    const list = this.remote.list().filter((r) => r.alive);
    if (!list.length) return;
    const i = list.findIndex((r) => r.id === this.specId);
    this.specId = list[(i + dir + list.length) % list.length].id;
  }

  // ---------- keyboard actions ----------
  onKey(code) {
    if (this.quickOpen) {
      if (code === 'KeyB') return this.setQuick(false);
      if (code.startsWith('Digit')) {
        const i = Number(code.slice(5)) - 1;
        if (i >= 0 && i < VOICE_LINES.length) this.net.chat({ v: i, team: this.mode === 'tdm' });
        this.setQuick(false);
      }
      return;
    }
    if (!this.alive) { if (code === 'ArrowRight') this.cycleSpec(1); else if (code === 'ArrowLeft') this.cycleSpec(-1); }
    if (code === 'KeyG') this.throwGrenade();
    else if (code === 'KeyR') this.requestReload();
    else if (code.startsWith('Digit')) { const id = WEAPON_ORDER[Number(code.slice(5)) - 1]; if (id) this.switchTo(id); }
    else if (code === 'KeyZ') { if (this.alive) this.proneToggle = !this.proneToggle; }
    else if (code === 'KeyC' || code === 'Space') this.proneToggle = false; // crouch/jump gets you up from prone
    else if (code === 'KeyQ') this.input.rightDown = !this.input.rightDown; // toggle aim/scope (works without a right mouse button)
    else if (code === 'KeyB') this.setQuick(true);
    else if (code === 'Enter' || code === 'KeyT') this.openChat(false);
    else if (code === 'KeyY') this.openChat(true);
  }

  setQuick(on) {
    this.quickOpen = on;
    this.ui.showQuick(on);
    clearTimeout(this.quickTimer);
    if (on) this.quickTimer = setTimeout(() => this.setQuick(false), 5000);
  }

  openChat(teamOnly) {
    if (!this.running || this.chatOpen) return;
    const team = !!teamOnly && this.mode === 'tdm';
    this.chatOpen = true;
    this.input.mouseDown = false;
    this.input.unlock();
    const finish = (text) => {
      this.chatOpen = false;
      if (text && text.trim()) { if (text.trim().startsWith('/')) this.command(text.trim()); else this.net.chat({ m: text, team }); }
      this.input.lock();
    };
    this.ui.openChat(team, finish, () => finish(''));
  }

  speak(text) {
    try {
      if (!window.speechSynthesis) return;
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.1; u.volume = clamp(this.audio.volume + 0.2, 0, 1);
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (_) { /* optional feature */ }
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
    n.on('healed', (h) => { this.hp = h.hp; ui.setHealth(h.hp); ui.notice('+ HEALTH', 'kill'); this.audio.pickup(); });
    n.on('chat', (m) => {
      if (this.muted.has(String(m.n).toLowerCase())) return;
      ui.addChat(m);
      if (m.v && m.id !== id) this.speak(m.m);
    });
    n.on('sys', (s) => this.localSys(s.m));
    n.on('boom', (b) => this.onBoom(b));
    n.on('streak', (s) => {
      const label = { uav: 'UAV ONLINE — ENEMIES ON RADAR', resupply: 'RESUPPLY — FULL HEALTH & AMMO', boost: 'OVERDRIVE — +30% DAMAGE' }[s.kind];
      ui.notice(label, 'kill');
      this.audio.kill();
      if (s.kind === 'uav') this.uavUntil = performance.now() + s.ms;
    });
    n.on('streakInfo', (s) => ui.feedInfo(`${s.n} is on a ${s.k} kill streak!`));
    n.on('votes', (t) => ui.setVotes(t));
    n.on('kicked', (k) => { this.running = false; alert(`You were ${k.reason}.`); location.href = location.pathname; });
    n.on('died', (d) => this.onDied(d));
    n.on('respawn', (r) => this.onRespawn(r));
    n.on('ammo', (a) => {
      if (a.g !== undefined) this.nades = a.g;
      this.ammoBy[a.w] = a.a;
      if (a.w !== this.weaponId) return;
      this.ammo = a.a;
      if (a.r > 0) { this.reloading = true; this.reloadEnd = performance.now() + a.r; }
      else this.reloading = false;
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
        ui.showGameOver(m, id, (mapId) => this.net.vote(mapId));
        this.audio.matchEnd();
      } else {
        this.matchState = 'playing';
        this.setMap(m.map);
        ui.hideGameOver();
        ui.notice('MATCH START');
        this.audio.matchStart();
      }
    });
    // Connection drop: the server keeps our player for 60 s; resume the session automatically.
    n.on('disconnect', (reason) => {
      this.running = false;
      this.input.mouseDown = false;
      ui.showDisconnected(`Reconnecting… (${reason})`);
    });
    n.on('connect', async () => {
      try { this.onResumed(await n.resume(this.code, this.me.id, this.token)); }
      catch (_) { location.reload(); } // session expired -> rejoin the room via ?room=CODE
    });
  }

  onResumed(r) {
    this.setMap(r.map);
    this.nades = r.g;
    for (const pid of [...this.remote.map.keys()]) if (!r.players.find((p) => p.id === pid)) this.remote.remove(pid);
    for (const p of r.players) this.remote.add(p);
    this.alive = r.alive;
    this.hp = r.hp;
    this.ammoBy = { ...r.mags };
    this.setWeaponLocal(r.weapon);
    this.matchState = r.match.s;
    this.proneToggle = false;
    if (r.alive) this.local.spawn({ x: r.spawn.x, y: r.spawn.y, z: r.spawn.z, yaw: this.yaw });
    this.ui.setScores(r.scores, this.me.id);
    this.ui.setTeamScore(r.tk, this.mode === 'tdm');
    this.ui.setHealth(this.hp);
    this.ui.hideDisconnected();
    this.outbox = []; this.acc = 0; this.snapT = 0;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  serverNow() { return this.snapT ? this.snapT + (performance.now() - this.snapLocal) : Date.now(); }

  onSnap(s) {
    this.snapT = s.t; this.snapLocal = performance.now();
    if (s.m.s !== this.matchState && s.m.s === 'playing') this.matchState = 'playing';
    this.ui.setTimer(s.m.tl);
    this.packMask = s.pk;
    this.updateGrenades(s.gr);
    this.world.packs.forEach((g, i) => { g.userData.box.visible = !!((s.pk >> i) & 1); });
    if (this.mode === 'tdm') this.ui.setTeamScore(s.tk, true);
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
    this.spotted.set(s.id, now + 1500); // shows on the minimap briefly
    const haveMuzzle = this.remote.muzzleWorld(s.id, this.v1);
    if (haveMuzzle) {
      this.effects.muzzleLight(this.v1);
      const dx = this.v1.x - this.camera.position.x, dz = this.v1.z - this.camera.position.z;
      const dist = Math.hypot(dx, dz) || 1;
      const pan = (dx * Math.cos(this.yaw) + dz * -Math.sin(this.yaw)) / dist;
      this.audio.shot({ gain: 1 / (1 + dist * 0.12), pan, kind: s.w });
    }
    s.es.forEach((e, i) => {
      const end = this.v2.set(e[0], e[1], e[2]);
      if (haveMuzzle && i < 4) this.effects.tracer(this.v1, end);
      if (s.ks[i] === 1) this.effects.impact(end, 'blood');
      else if (s.ks[i] === 2 && i < 4) this.effects.impact(end, 'spark');
    });
  }

  onDied(d) {
    this.alive = false;
    this.killerId = d.by;
    this.specId = d.by;
    this.deathPos.set(this.local.state.x, this.local.state.y, this.local.state.z);
    this.deathAt = performance.now();
    this.reloading = false;
    this.ads = false;
    this.input.mouseDown = false; this.input.rightDown = false;
    this.ui.showDeath(d.bn, d.ms);
    this.ui.setHealth(0);
    this.audio.death();
  }

  onRespawn(r) {
    this.setMap(r.map);
    this.nades = r.g;
    if (this.specHiddenId) { this.remote.setHidden(this.specHiddenId, false); this.specHiddenId = null; }
    this.ui.setSpec('', false);
    this.local.spawn(r);
    this.yaw = r.yaw; this.pitch = 0;
    this.alive = true; this.hp = r.hp; this.reloading = false; this.proneToggle = false;
    this.ammoBy = { ...r.mags };
    this.setWeaponLocal(r.weapon);
    this.outbox = []; this.acc = 0; this.camKick = 0;
    this.ui.hideDeath(); this.ui.setHealth(r.hp);
    this.audio.respawn();
  }

  // ---------- weapons ----------
  setWeaponLocal(id) {
    this.weaponId = id;
    this.weapon = WEAPONS[id];
    this.vm.setWeapon(id);
    this.reloading = false;
    this.ammo = this.ammoBy[id] ?? this.weapon.mag;
  }

  switchTo(id) {
    if (!this.alive || this.matchState !== 'playing' || id === this.weaponId || !WEAPONS[id]) return;
    this.ammoBy[this.weaponId] = this.ammo;
    this.setWeaponLocal(id);
    this.nextShotAt = performance.now() + this.weapon.switchMs;
    this.net.switchWeapon(id);
    this.audio.switch();
    if (id === 'sn' && !this.scopeHint) { this.scopeHint = true; this.ui.notice('SCOPE: HOLD RIGHT-CLICK OR PRESS Q'); }
  }

  requestReload() {
    if (!this.alive || this.matchState !== 'playing' || this.reloading || this.ammo >= this.weapon.mag) return;
    this.reloading = true;
    this.reloadEnd = performance.now() + this.weapon.reloadMs;
    this.audio.reload();
    this.net.reload();
  }

  // ---------- gameplay ----------
  simTick() {
    if (!this.alive || this.matchState !== 'playing') return;
    const k = this.input.keys, c = this.input.locked;
    const flags = {
      f: c && k.has('KeyW') ? 1 : 0, b: c && k.has('KeyS') ? 1 : 0,
      l: c && k.has('KeyA') ? 1 : 0, r: c && k.has('KeyD') ? 1 : 0,
      j: c && k.has('Space') ? 1 : 0,
      s: c && (k.has('ShiftLeft') || k.has('ShiftRight')) ? 1 : 0,
      c: c && k.has('KeyC') ? 1 : 0,
      z: this.proneToggle ? 1 : 0,
    };
    this.outbox.push(this.local.tick(flags, this.yaw, this.pitch));
  }

  handleFire(now) {
    if (!this.alive && this.input.mouseDown && now > this.specCycleAt) { this.specCycleAt = now + 400; this.cycleSpec(1); }
    if (!this.alive || this.matchState !== 'playing' || !this.input.locked) return;
    if (this.reloading && now > this.reloadEnd + 800) this.reloading = false;
    if (!this.input.mouseDown || this.reloading || now < this.nextShotAt) return;
    if (this.ammo <= 0) { this.nextShotAt = now + 300; this.audio.empty(); this.requestReload(); return; }
    this.fire(now);
  }

  fire(now) {
    const w = this.weapon;
    this.ammo--;
    this.nextShotAt = now + 60000 / w.rpm + 4;
    const yaw = Math.round(this.yaw * 1e4) / 1e4, pitch = Math.round(this.pitch * 1e4) / 1e4;
    this.net.shoot({ t: Math.round(this.serverNow() - INTERP_DELAY_MS), yaw, pitch, ads: this.ads });
    this.vm.shoot();
    this.audio.shot({ gain: 0.9, kind: w.id });
    this.camKick = Math.min(0.12, this.camKick + w.camKick * (this.ads ? 0.6 : 1) + Math.random() * 0.004);

    const st = this.local.state;
    this.vm.muzzleToWorld(this.camera, this.v1);
    this.effects.muzzleLight(this.v1);
    const n = Math.min(w.pellets, 4);
    const maxT = Math.min(120, w.range);
    for (let i = 0; i < n; i++) {
      const sp = w.pellets > 1 ? 0.05 : 0;
      const yy = yaw + (Math.random() - 0.5) * sp, pp = clamp(pitch + (Math.random() - 0.5) * sp, -1.55, 1.55);
      const cp = Math.cos(pp);
      const dx = -Math.sin(yy) * cp, dy = Math.sin(pp), dz = -Math.cos(yy) * cp;
      const ox = st.x + this.eyeOff.x, oy = st.y + this.eyeOff.y, oz = st.z + this.eyeOff.z;
      const t = rayWorld(this.map, ox, oy, oz, dx, dy, dz, maxT);
      const end = this.v2.set(ox + dx * t, oy + dy * t, oz + dz * t);
      this.effects.tracer(this.v1, end);
      if (t < maxT - 0.1) this.effects.impact(end, 'spark');
    }
  }

  _camera(dt, now, alpha) {
    const cam = this.camera;
    if (this.alive) {
      this.local.renderPos(alpha, this.rp);
      const s = this.tmpS;
      s.x = this.rp.x; s.y = this.rp.y; s.z = this.rp.z; s.yaw = this.yaw; s.stance = this.local.state.stance;
      const e = eyeOf(s, this.eyeT);
      this.eyeOff.y += (e.y - s.y - this.eyeOff.y) * Math.min(1, dt * 14); // smooth stand/crouch/prone
      this.eyeOff.x = e.x - s.x; this.eyeOff.z = e.z - s.z;
      cam.position.set(s.x + this.eyeOff.x, s.y + this.eyeOff.y, s.z + this.eyeOff.z);
      cam.rotation.set(this.pitch + this.camKick, this.yaw, 0);
    } else {
      const alive = this.remote.list().filter((r) => r.alive);
      let tgt = alive.find((r) => r.id === this.specId);
      if (!tgt && alive.length) { tgt = alive.find((r) => r.id === this.killerId) || alive[0]; this.specId = tgt.id; }
      const v = tgt && this.remote.getView(tgt.id);
      if (v) {
        if (this.specHiddenId !== tgt.id) { if (this.specHiddenId) this.remote.setHidden(this.specHiddenId, false); this.remote.setHidden(tgt.id, true); this.specHiddenId = tgt.id; }
        cam.position.set(v.x, v.y + STANCE[v.c].eye, v.z);
        cam.rotation.set(v.pitch, v.yaw, 0);
        const who = this.remote.map.get(tgt.id);
        this.ui.setSpec(who ? who.info.name : '', true);
      } else {
        const t = (now - this.deathAt) / 1000;
        cam.position.set(this.deathPos.x, this.deathPos.y + 0.6 + Math.min(1.4, t * 0.6), this.deathPos.z);
        this.ui.setSpec('', false);
      }
    }
    this.camKick += (0 - this.camKick) * Math.min(1, dt * 10);
    const fov = this.ads ? this.weapon.adsFov : this.baseFov + (this.sprinting ? 6 : 0);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * (this.ads ? 16 : 8)); cam.updateProjectionMatrix(); }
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
    this.sprinting = this.alive && this.input.locked && st.stance === 0 && (k.has('ShiftLeft') || k.has('ShiftRight')) && k.has('KeyW') && speed > 6;
    this.ads = this.alive && this.input.locked && this.matchState === 'playing' && this.input.rightDown && !this.reloading && !this.sprinting;

    this.remote.update(this.serverNow() - INTERP_DELAY_MS, dt, nowMs);
    this.effects.update(dt);
    this._camera(dt, nowMs, this.acc / DT);
    this.world.packs.forEach((g, i) => {
      g.userData.box.rotation.y += dt * 1.6;
      g.userData.box.position.y = 0.9 + Math.sin(nowMs / 400 + i) * 0.08;
    });

    for (const g of this.nadeMeshes.values()) g.mesh.position.lerp(g.target, Math.min(1, dt * 18));
    this.ui.setNades(this.nades);
    const mdx = this.input.dx, mdy = this.input.dy;
    this.input.dx = this.input.dy = 0;
    const reloadT = this.reloading ? 1 - (this.reloadEnd - nowMs) / this.weapon.reloadMs : 0;
    this.vm.update(dt, { speed, sprint: this.sprinting, onGround: st.onGround, reloading: this.reloading, reloadT, mdx, mdy, ads: this.ads });

    if (this.alive && st.onGround && speed > 1 && st.stance === 0 && this.matchState === 'playing') {
      this.stepDist += speed * dt;
      if (this.stepDist > (this.sprinting ? 2.1 : 2.6)) { this.stepDist = 0; this.audio.step(); }
    }

    // HUD
    const ui = this.ui;
    const scoped = this.ads && this.weaponId === 'sn' && this.camera.fov < 30;
    ui.setScope(scoped);
    ui.setAmmo(this.ammo, this.weapon.mag, this.reloading);
    ui.setWeapons(WEAPON_ORDER.map((wid) => ({
      id: wid, tag: WEAPONS[wid].tag,
      ammo: wid === this.weaponId ? this.ammo : (this.ammoBy[wid] ?? WEAPONS[wid].mag),
    })), this.weaponId, (wid) => this.switchTo(wid));
    const gap = 6 + speed * 1.2 + (st.onGround ? 0 : 8) + this.camKick * 150 + (this.weapon.pellets > 1 ? 14 : 0);
    ui.setCrosshair(Math.round(gap * (this.ads ? 0.5 : 1) * (st.stance ? 0.7 : 1)));
    ui.showScoreboard(this.input.keys.has('Tab'));
    this.fpsFrames++; this.fpsT += dt;
    if (this.fpsT >= 0.5) { this.fps = Math.round(this.fpsFrames / this.fpsT); this.fpsFrames = 0; this.fpsT = 0; ui.setNet(`ROOM ${this.code} · ${this.fps} FPS · ${this.net.rtt} ms`); }

    if (this.frameN++ % 3 === 0) {
      const remotes = this.remote.list().map((r) => ({ ...r, spotted: (this.spotted.get(r.id) || 0) > nowMs }));
      this.minimap.draw({ x: this.camera.position.x, z: this.camera.position.z, yaw: this.alive ? this.yaw : this.camera.rotation.y, remotes, packs: this.packMask, mode: this.mode, team: this.team, uav: this.uavUntil > nowMs });
    }

    const r = this.renderer;
    r.clear();
    r.render(this.scene, this.camera);
    if (this.alive && !scoped) { r.clearDepth(); r.render(this.vm.scene, this.vm.camera); }
  };
}
