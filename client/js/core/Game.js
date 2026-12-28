import {SnapshotClock} from '../net/SnapshotClock.js';
import {createRenderer} from './RendererFactory.js';
import {rememberReplay,replayViewer} from '../ui/ReplayView.js';
import { matchMap } from '../../shared/maps.js';
import { BattleGear } from '../ui/BattleGear.js';
import { BattleObjects } from '../world/BattleObjects.js';
import { TeamVoice } from '../net/TeamVoice.js';
import { weaponFor,blankInventory } from '../../shared/expansion.js';
import * as THREE from 'three';
import { DT, STANCE } from '../../shared/constants.js';
import { WEAPONS, WEAPON_ORDER } from '../../shared/weapons.js';
import { VOICE_LINES } from '../../shared/chat.js';
import { getMap, rayWorld } from '../../shared/maps.js';
import { eyeOf } from '../../shared/movement.js';
import { normalizeCosmetics } from '../../shared/cosmetics.js';
import { INTERP_DELAY_MS } from '../config.js';
import {prepareCompressedTextures,compressedTexture,applyTextile,restoreTextile} from '../world/CompressedTextures.js';
import { buildWorld } from '../world/MapBuilder.js';
import { Effects } from '../world/Effects.js';
import { LocalPlayer } from '../entities/LocalPlayer.js';
import { RemotePlayers } from '../entities/RemotePlayers.js';
import { LocalAvatar } from '../entities/LocalAvatar.js';
import { cameraClearance, thirdPersonPose, thirdPersonAim } from './ThirdPerson.js';
import { ViewModel } from '../weapons/ViewModel.js';
import { Input } from '../input/Input.js';
import { TouchControls } from '../input/TouchControls.js';
import { IslandMap } from '../ui/IslandMap.js';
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
    this.snapT = 0; this.snapLocal = 0;this.snapshotClock=new SnapshotClock();this.replayFrames=[];this.highlightLog=[]; this.running = false;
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
    this.low = false;this.viewMode='fpp';this.shoulder=1;this.boom=Infinity;this.thirdActive=false;this.aim=null;
    this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.rp = { x: 0, y: 0, z: 0 };
  }

  async start(res) {
    const ui = this.ui;document.body.dataset.hud=localStorage.getItem('hx_hud')||'normal';
    this.me = { id: res.id, name: res.name };
    this.code = res.code;
    this.token = res.token;
    this.mode = res.mode;this.variant=res.variant||'standard'; this.team = res.team;this.squad=res.squad||1;this.inventory=res.inventory||blankInventory();this.teamMarkers=new Map();
    this.viewKey=this.mode==='br'?'hx_view_br':'hx_view_arena';
    const view=localStorage.getItem(this.viewKey);this.viewMode=view==='tpp'||view==='fpp'?view:this.mode==='br'?'tpp':'fpp';
    this.shoulder=localStorage.getItem('hx_shoulder')==='left'?-1:1;
    this.map = matchMap(getMap(res.map));
    this.nades = res.g;
    this.canvas = document.getElementById('game');
    const selected=localStorage.getItem('hx_quality');
    this.quality=['low','balanced','high','ultra'].includes(selected)?selected:'high';
    const low=(this.low=this.quality==='low');
    this.cosmetics=normalizeCosmetics(res.skin);
    const result=await createRenderer(this.canvas,low,localStorage.getItem('hx_renderer'));
    this.canvas=result.canvas;this.rendererBackend=result.backend;const r=this.renderer=result.renderer;
    if(result.reason)ui.notice('WebGL fallback: '+result.reason);
    r.setPixelRatio(low ? .85 : Math.min(window.devicePixelRatio || 1, this.quality==='ultra'?1.7:this.quality==='balanced'?1:1.25));
    r.shadowMap.enabled = !low;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.autoClear = false;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.baseFov, 1, 0.05, this.map.big?3400:500);
    this.camera.rotation.order = 'YXZ';
    this.textureKit=await prepareCompressedTextures(r,this.rendererBackend);
    this.textile=compressedTexture(this.textureKit,'textile');
    this.world = buildWorld(this.scene, this.map, this.quality,this.rendererBackend,this.textureKit);
    if (low) this.world.sun.castShadow = false;
    this.effects = new Effects(this.scene);
    this.remote = new RemotePlayers(this.scene);this.remote.textile=this.textile;this.remote.hideTags=this.mode==='br';
    this.vm = new ViewModel(this.cosmetics);
    this.avatar=new LocalAvatar(this.scene,this.vm,this.cosmetics,res.color);this.avatar.textile=this.textile;applyTextile(this.avatar.model,this.textile);
    this.local = new LocalPlayer(this.map);
    this.input = new Input(this.canvas);
    this.objects=new BattleObjects(this.scene);if(this.mode==='br'){this.gear=new BattleGear(this,this.inventory);this.voice=new TeamVoice(this,document.getElementById('gearVoice'));}
    this.minimap = this.map.big?new IslandMap(document.getElementById('minimap'),this.map):new Minimap(document.getElementById('minimap'),this.map);
    if(this.map.big)this.fullMap=new IslandMap(document.getElementById('islandFullCanvas'),this.map);
    if (this.input.touch) {
      this.touch = new TouchControls(this.input, { chat: () => this.openChat(false), menu: () => this.input.unlock() });
    }
    this._resize();
    window.addEventListener('resize', () => this._resize());

    this.input.onMove = (mx, my) => {
      if (!this.alive||this.local.state.vehicle) return;
      const k = 0.0022 * this.sens * (this.camera.fov / this.baseFov); // slower turning while zoomed
      this.yaw -= mx * k;this.yaw=Math.atan2(Math.sin(this.yaw),Math.cos(this.yaw));
      this.pitch = clamp(this.pitch - my * k, -1.5, 1.5);
    };
    this.input.onPadMap=()=>{if(this.mode==='br')this.toggleMap();};
    this.input.onKeyDown = (code) => this.onKey(code);
    this.input.onWheel = (dir) => {
      const i = WEAPON_ORDER.indexOf(this.weaponId);
      this.switchTo(WEAPON_ORDER[(i + dir + WEAPON_ORDER.length) % WEAPON_ORDER.length]);
    };
    this.input.onLockChange = (locked) => {
      if (this.touch) this.touch.show(locked);
      if (locked) { this.audio.resume(); ui.showPause(false); }
      else if (this.running && !this.chatOpen && !this.mapOpen&&!this.gearOpen) ui.showPause(true, 'PAUSED');
    };

    const sens = document.getElementById('sens'), vol = document.getElementById('vol');
    const fov = document.getElementById('fov'), quality = document.getElementById('quality');
    sens.value = this.sens; vol.value = this.audio.volume; fov.value = this.baseFov; quality.value = this.quality;
    sens.oninput = () => { this.sens = Number(sens.value); localStorage.setItem('hx_sens', String(this.sens)); };
    vol.oninput = () => this.audio.setVolume(Number(vol.value));
    fov.oninput = () => { this.baseFov = Number(fov.value); localStorage.setItem('hx_fov', String(this.baseFov)); };
    quality.onchange = () => localStorage.setItem('hx_quality', quality.value);
    const viewSelect=document.getElementById('cameraView');viewSelect.value=this.viewMode;
    viewSelect.onchange=()=>this.setView(viewSelect.value);
    this.cameraLabel=document.getElementById('cameraMode');this.coverLabel=document.getElementById('cameraCover');
    this.setView(this.viewMode);
    document.getElementById('resumeBtn').onclick = () => this.input.lock();
    document.getElementById('leaveBtn').onclick = () => { {const url=new URL(location.href);url.searchParams.delete('room');location.href=url.href;} };
    document.getElementById('fsBtn').onclick = () => document.documentElement.requestFullscreen?.();

    this._registerNet();
    for (const p of res.players) this.remote.add(p);
    this.local.spawn(res.spawn);
    this.yaw = res.spawn.yaw; this.pitch = 0;
    this.hp = res.hp; this.alive = res.alive;
    this.zone=res.zone;this.brAlive=res.aliveCount;this.armor=res.armor||0;this.unlocked=res.unlocked??15;
    if(!this.alive){this.deathPos.set(res.spawn.x,res.spawn.y,res.spawn.z);this.deathAt=performance.now();}
    ui.setBR(this.mode==='br');
    if(this.mode==='br'){document.getElementById('brMapBtn').onclick=()=>this.toggleMap();document.getElementById('brCloseMap').onclick=()=>this.toggleMap(false);const mc=document.getElementById('islandFullCanvas');mc.onclick=e=>{const b=mc.getBoundingClientRect();const side=Math.min(b.width,b.height);this.marker={x:((e.clientX-b.left-(b.width-side)/2)/side*2-1)*this.map.half,z:((e.clientY-b.top-(b.height-side)/2)/side*2-1)*this.map.half};if(Math.abs(this.marker.x)>this.map.half||Math.abs(this.marker.z)>this.map.half)this.marker=null;else if(this.team>=0)this.net.interact({action:'marker',...this.marker});};mc.oncontextmenu=e=>{e.preventDefault();this.marker=null;};window.addEventListener('keydown',e=>{if(e.repeat)return;if(e.code==='KeyM'&&(this.input.locked||this.mapOpen)){e.preventDefault();this.toggleMap();}else if(this.mapOpen&&e.code==='Escape'){e.preventDefault();this.toggleMap(false);}});}
    this.ammoBy = { ...res.mags };
    this.setWeaponLocal(res.weapon);this.ammo=res.ammo;
    this.matchState = res.match.s;
    if(this.mode!=='br')ui.setKillLimit(res.rules.killLimit);
    ui.setTeamScore(res.tk, this.mode === 'tdm');
    ui.setTimer(res.match.tl);
    ui.setScores(res.scores, this.me.id);
    ui.setHealth(this.hp);
    ui.hud(true);
    ui.setProtection(res.protectMs > 0);
    ui.showPause(true, this.matchState==='waiting'?'WAITING FOR TOURNAMENT OPPONENT':'DEPLOY');
    // The room acknowledgement may arrive after browser user activation expires.
    if(this.input.touch||navigator.userActivation?.isActive)this.input.lock();
    // Validate the actual match scene (not just the renderer's tiny probe).
    if(this.rendererBackend==='webgpu'){
      const device=r.backend.device;
      try{device.pushErrorScope('validation');this._camera(1/60,performance.now(),1);this.world.updateVisuals?.(this.camera.position,performance.now(),res.match.tl);
        let timer;const limit=p=>Promise.race([p,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Full-scene GPU timeout')),6500))]).finally(()=>clearTimeout(timer));
        r.autoClear=true;await limit(r.render(this.scene,this.camera));await limit(device.queue.onSubmittedWorkDone());const error=await limit(device.popErrorScope());if(error)throw Error(error.message);
      }catch(err){this.fallbackRenderer(err.message);}
    }
    this.running = true;
    if(this.rendererBackend==='webgpu'){const device=r.backend.device;device.lost.then(info=>this.fallbackRenderer(info.message||'GPU device lost'));device.addEventListener('uncapturederror',e=>this.fallbackRenderer(e.error?.message||'GPU validation error'));}
    this.last = performance.now();
    this.raf=requestAnimationFrame(this.frame);
  }

  fallbackRenderer(reason){
    if(this.rendererBackend!=='webgpu'||this.switchingRenderer)return;this.switchingRenderer=true;console.warn('WebGPU fallback:',reason);localStorage.setItem('hx_renderer','webgl');
    try{const old=this.renderer;this.input.unlock();this.input._release();const canvas=this.canvas.cloneNode(false);this.canvas.replaceWith(canvas);this.canvas=canvas;this.input.canvas=canvas;canvas.addEventListener('contextmenu',e=>e.preventDefault());
      const r=new THREE.WebGLRenderer({canvas,antialias:!this.low,powerPreference:'high-performance'});this.rendererBackend='webgl';this.renderer=r;
      r.setPixelRatio(this.low?.85:Math.min(window.devicePixelRatio||1,1.25));r.shadowMap.enabled=!this.low;r.shadowMap.type=THREE.PCFSoftShadowMap;r.autoClear=false;r.toneMapping=THREE.ACESFilmicToneMapping;
      for(const camera of [this.camera,this.vm.camera]){camera.coordinateSystem=THREE.WebGLCoordinateSystem;camera.updateProjectionMatrix();}
      // Native compression and WebGPU-only shader choices cannot be reused blindly.
      restoreTextile(this.scene);this.textile?.dispose();this.textile=null;this.remote.textile=null;this.avatar.textile=null;this.textureKit={};
      this.world.dispose();this.world=buildWorld(this.scene,this.map,this.quality,'webgl');if(this.low)this.world.sun.castShadow=false;
      this.world.updateBroken?.(this.map.broken||new Set());this.world.updateVisuals?.(this.camera.position,performance.now(),this.timeLeft);
      this._resize();try{old.dispose();}catch{}this.ui.showPause(true,'WEBGL FALLBACK — RESUME');this.ui.notice('WebGPU unavailable; match retained on WebGL');
    }catch(err){console.error(err);this.running=false;this.net.leaveRoom();const url=new URL(location.href);url.searchParams.delete('room');url.searchParams.set('gpuFallback','1');location.href=url.href;}finally{this.switchingRenderer=false;}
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
    this.boom=Infinity;
    this.map = matchMap(getMap(id));
    this.world = buildWorld(this.scene, this.map, this.quality,this.rendererBackend,this.textureKit);
    if (this.low) this.world.sun.castShadow = false;
    this.local.cancelReplay();this.local.map = this.map;
    this.minimap = this.map.big?new IslandMap(document.getElementById('minimap'),this.map):new Minimap(document.getElementById('minimap'),this.map);
    if(this.map.big)this.fullMap=new IslandMap(document.getElementById('islandFullCanvas'),this.map);
    this.packMask = (1 << this.map.packs.length) - 1;
    for (const m of this.nadeMeshes.values()) { this.scene.remove(m.mesh); }
    this.nadeMeshes.clear();
    this.ui.notice(`MAP: ${this.map.name.toUpperCase()}`);
  }

  toggleMap(force){if(this.mode!=='br')return;this.mapOpen=force??!this.mapOpen;document.getElementById('brFullMap').classList.toggle('hidden',!this.mapOpen);if(this.mapOpen){this.input.unlock();this.ui.showPause(false);}else {this.ui.showPause(true);this.input.lock();}}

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
    if (!this.alive || this.local.state.drop || this.matchState !== 'playing' || this.nades <= 0) return;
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

  soundBlocked(p){
    const a=this.camera.position,x=p.x-a.x,y=p.y-a.y,z=p.z-a.z,d=Math.hypot(x,y,z);
    return d>.6&&rayWorld(this.map,a.x,a.y,a.z,x/d,y/d,z/d,d)<d-.35;
  }

  onBoom(b) {
    const pos = this.v2.set(b.x, b.y, b.z);
    this.effects.explosion(pos);
    const dist = pos.distanceTo(this.camera.position);
    const dx = b.x - this.camera.position.x, dz = b.z - this.camera.position.z;
    const pan = (dx * Math.cos(this.yaw) + dz * -Math.sin(this.yaw)) / (Math.hypot(dx, dz) || 1);
    if(dist<180)this.audio.boom({gain:1,pan,position:pos,blocked:this.soundBlocked(pos)});
    if (dist < 16) this.camKick = Math.min(0.14, this.camKick + 0.1 * (1 - dist / 16));
  }

  cycleSpec(dir) {
    const list = this.remote.list().filter((r) => r.alive);
    if (!list.length) return;
    const i = list.findIndex((r) => r.id === this.specId);
    this.specId = list[(i + dir + list.length) % list.length].id;
  }

  setView(mode){
    this.viewMode=mode==='tpp'?'tpp':'fpp';
    localStorage.setItem(this.viewKey,this.viewMode);
    document.getElementById('cameraView').value=this.viewMode;
    this.boom=Infinity;
  }

  swapShoulder(){
    this.shoulder*=-1;localStorage.setItem('hx_shoulder',this.shoulder<0?'left':'right');
    this.boom=Infinity;
  }

  // ---------- keyboard actions ----------
  onKey(code) {
    if (this.quickOpen) {
      if (code === 'KeyB') return this.setQuick(false);
      if (code.startsWith('Digit')) {
        const i = Number(code.slice(5)) - 1;
        if (i >= 0 && i < VOICE_LINES.length) this.net.chat({ v: i, team: this.mode === 'tdm'||this.squad>1 });
        this.setQuick(false);
      }
      return;
    }
    if (!this.alive) { if (code === 'ArrowRight') this.cycleSpec(1); else if (code === 'ArrowLeft') this.cycleSpec(-1); }
    if(code==='KeyU'&&this.gear&&this.alive)this.net.interact({action:'ability'});
    else if(code==='KeyL'&&this.alive){this.net.interact({action:'melee'});this.ui.notice('MELEE');}
    else if(code==='KeyF'&&this.gear)this.gear.interact();
    else if(code==='KeyK'&&this.gear)this.gear.toggle();
    else if(code==='KeyH'&&this.gear)this.gear.action('use',{kind:'med'});
    else if(code==='KeyJ'&&this.gear)this.gear.action('use',{kind:'armor'});
    else if(code==='KeyN'&&this.voice)this.voice.toggle();
    else if(code==='KeyO'&&this.gear){this.zoomIndex=((this.zoomIndex||0)+1)%3;}
    else if (code === 'KeyG') this.throwGrenade();
    else if (code === 'KeyR') this.requestReload();
    else if (code === 'KeyV') this.setView(this.viewMode==='tpp'?'fpp':'tpp');
    else if (code === 'KeyX') this.swapShoulder();
    else if (code === 'KeyI' && this.alive && !this.local.state.drop) this.vm.inspect();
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
    const team=!!teamOnly&&(this.mode==='tdm'||this.squad>1);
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
    n.on('projectileImpact',s=>{this.v1.fromArray(s.from);this.v2.fromArray(s.to);this.effects.tracer(this.v1,this.v2);this.effects.impact(this.v2,s.kind===1?'blood':'spark');});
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
    n.on('healed', (h) => { this.hp = h.hp; ui.setHealth(h.hp); ui.notice(this.mode==='br'?'SUPPLIES COLLECTED':'+ HEALTH', 'kill'); this.audio.pickup(); });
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
    n.on('elim',d=>ui.notice('ELIMINATED · #'+d.place+' / '+d.of,'kill'));
    n.on('inventory',d=>{this.inventory=d.inventory||blankInventory();this.unlocked=d.unlocked;this.nades=d.g;this.armor=d.armor;this.ammoBy={...d.mags};if(this.weaponId!==d.weapon||this.weapon.key!==this.inventory.guns[d.weapon])this.setWeaponLocal(d.weapon);else{this.weapon=weaponFor(this.inventory,d.weapon);this.vm.setAttachments(this.inventory.attachments?.[d.weapon]);}this.ammo=d.ammo;this.gear?.sync(d);if(d.notice)ui.notice(d.notice.toUpperCase());});
    n.on('downed',()=>{this.downed=true;ui.notice('DOWNED · TEAMMATE CAN REVIVE YOU');});
    n.on('revived',d=>{this.downed=false;this.hp=d.hp;ui.notice('REVIVED');});
    n.on('teamMarker',d=>{this.teamMarkers.set(d.id,d);});
    n.on('loot',d=>{this.unlocked=d.unlocked;ui.notice('LOOTED '+WEAPONS[d.id].name.toUpperCase());});
    n.on('respawn', (r) => this.onRespawn(r));
    n.on('objective',d=>ui.notice(d.text));
    n.on('ammo', (a) => {
      if(['gun','sniper'].includes(this.variant)&&a.w!==this.weaponId)this.setWeaponLocal(a.w);
      if (a.g !== undefined) this.nades = a.g;
      this.ammoBy[a.w] = a.a;
      if (a.w !== this.weaponId) return;
      this.ammo = a.a;
      if (a.r > 0) { this.reloading = true; this.reloadEnd = performance.now() + a.r; }
      else this.reloading = false;
    });
    n.on('kill', (k) => {
      ui.addKill(k, id);if(k.k===id||k.v===id)this.highlightLog.push({t:Date.now(),...k});if(this.highlightLog.length>40)this.highlightLog.shift();
      if (k.k === id && k.v !== id) { ui.notice(`YOU ELIMINATED ${k.vn}`, 'kill'); this.audio.kill(); }
    });
    n.on('scores', (list) => ui.setScores(list, id));
    n.on('playerJoined', (p) => { this.remote.add(p); ui.feedInfo(`${p.name} joined`); });
    n.on('playerLeft', (p) => { this.remote.remove(p.id); ui.feedInfo(`${p.name} left`); });
    n.on('match', (m) => {
      if (m.s === 'over') {
        this.matchState = 'over';
        this.input.unlock();ui.showPause(false);
        if(this.mapOpen){this.mapOpen=false;document.getElementById('brFullMap').classList.add('hidden');}
        this.input.mouseDown = false;
        ui.showGameOver(m, id, (mapId) => this.net.vote(mapId));
        const replayBtn=document.getElementById('goReplay');replayBtn.classList.toggle('hidden',!m.replayId);if(m.replayId){rememberReplay(m.replayId,m.map);replayBtn.onclick=()=>{this.net.leaveRoom();this.running=false;this.input.unlock();const url=new URL(location.href);url.searchParams.delete('room');url.searchParams.set('replay',m.replayId);location.href=url.href;};}
        document.getElementById('goLobby').onclick=()=>{const url=new URL(location.href);url.searchParams.delete('room');location.href=url.href;};
        this.audio.matchEnd();
      } else {
        this.matchState = m.s;
        this.setMap(m.map);
        ui.hideGameOver();
        ui.notice(m.s === 'warmup' ? 'WARMUP' : 'MATCH START');
        this.audio.matchStart();
      }
    });
    // Connection drop: the server keeps our player for 60 s; resume the session automatically.
    n.on('disconnect', (reason) => {
      this.running = false;cancelAnimationFrame(this.raf);this.outbox.length=0;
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
    if(r.skin){this.cosmetics=normalizeCosmetics(r.skin);this.vm.setCosmetics(this.cosmetics);this.avatar.setCosmetics(this.cosmetics);}
    this.boom=Infinity;this.avatar.reset();
    this.nades = r.g;
    for (const pid of [...this.remote.map.keys()]) if (!r.players.find((p) => p.id === pid)) this.remote.remove(pid);
    for (const p of r.players) this.remote.add(p);
    this.alive = r.alive;
    this.zone=r.zone;this.brAlive=r.aliveCount;this.armor=r.armor||0;this.unlocked=r.unlocked??15;
    this.hp = r.hp;
    this.inventory=r.inventory||blankInventory();this.downed=false;this.gear?.sync(r);this.ammoBy = { ...r.mags };
    this.setWeaponLocal(r.weapon);
    this.ammo=r.ammo;
    this.matchState = r.match.s;
    this.proneToggle = false;
    if (r.alive) this.local.spawn({...r.spawn, yaw:this.yaw});
    this.ui.setScores(r.scores, this.me.id);
    this.ui.setTeamScore(r.tk, this.mode === 'tdm');
    this.ui.setHealth(this.hp);
    this.ui.hideDisconnected();
    this.outbox = []; this.acc = 0; this.snapT = 0;this.snapshotClock.reset();for(const e of this.remote.map.values()){e.buf.length=0;e.view=null;delete e.model.userData.locomotion;}
    this.running = true;
    this.last = performance.now();
    this.raf=requestAnimationFrame(this.frame);
  }

  serverNow() { return this.snapshotClock.now(performance.now()); }

  onSnap(s) {
    if(!this.snapshotClock.receive(s.t,performance.now()))return;
    if(this.alive){this.replayFrames.push({t:s.t,p:s.p.map(e=>({...e}))});while(this.replayFrames.length&&this.replayFrames[0].t<s.t-3000)this.replayFrames.shift();}
    this.snapT = s.t; this.snapLocal = performance.now();
    this.matchState = s.m.s;
    this.ui.setTimer(s.m.tl);this.timeLeft=s.m.tl;
    this.packMask = s.pk;
    this.flight=s.flight;this.objects?.sync(s.items,s.vehicles,s.flight,s.cargo,s.flags,s.lifts);
    if(this.mode==='br'){this.map.broken=new Set(s.broken||[]);this.world.updateBroken?.(this.map.broken);this.gear?.update(s);this.zone=s.z;this.brAlive=s.al;this.world.updateZone?.(s.z);this.world.loot?.forEach((o,i)=>o.visible=!!(s.lo&(1<<i)));this.remote.pruneInterest(new Set(s.p.map(p=>p.i)));}
    for(const b of s.projectiles||[]){this.effects.tracer(this.v1.set(b[1],b[2],b[3]),this.v2.set(b[4],b[5],b[6]));}
    this.updateGrenades(s.gr);
    this.world.packs.forEach((g, i) => { g.visible = !!((s.pk >> i) & 1); });
    if (this.mode === 'tdm') this.ui.setTeamScore(s.tk, true);
    for (const e of s.p) {
      if (e.i === this.me.id) {
        if(this.mode==='br'){this.armor=e.armor;this.unlocked=e.unlocked;this.downed=!!e.down;}
        if (this.alive && e.a) { this.hp = e.hp; this.ui.setHealth(e.hp); this.local.reconcile(e);if(e.vehicle)this.yaw=this.local.state.yaw; }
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
      if(dist<180)this.audio.shot({gain:.85,pan,kind:s.w,position:this.v1,blocked:this.soundBlocked(this.v1)});
    }
    s.es.forEach((e, i) => {
      const end = this.v2.set(e[0], e[1], e[2]);
      if (haveMuzzle && i < 4) this.effects.tracer(this.v1, end);
      if (s.ks[i] === 1) this.effects.impact(end, 'blood');
      else if (s.ks[i] === 2 && i < 4) this.effects.impact(end, 'spark');
    });
  }

  onDied(d) {
    this.alive = false;this.replay=this.replayFrames.length>2?{start:performance.now(),frames:this.replayFrames.slice()}:null;this.replayFrames=[];this.gear?.toggle(false);this.downed=false;
    this.killerId = d.by;
    this.specId = d.by;
    this.deathPos.set(this.local.state.x, this.local.state.y, this.local.state.z);
    this.deathAt = performance.now();
    this.reloading = false;
    this.ads = false;
    this.input.mouseDown = false; this.input.rightDown = false;
    if(this.mode==='br'){this.ui.hideDeath();this.ui.notice('ELIMINATED — SPECTATING','kill');}else this.ui.showDeath(d.bn,d.ms);
    this.ui.setHealth(0);
    this.audio.death();if(d.highlight&&this.mode==='br')this.ui.notice('ELIMINATED BY '+d.highlight.killer.toUpperCase()+' · '+d.highlight.weapon);
  }

  onRespawn(r) {
    this.setMap(r.map);
    if(r.skin){this.cosmetics=normalizeCosmetics(r.skin);this.vm.setCosmetics(this.cosmetics);this.avatar.setCosmetics(this.cosmetics);}
    this.boom=Infinity;this.avatar.reset();
    this.nades = r.g;
    this.unlocked=r.unlocked??15;this.armor=r.armor||0;
    if (this.specHiddenId) { this.remote.setHidden(this.specHiddenId, false); this.specHiddenId = null; }
    this.ui.setSpec('', false);
    this.replay=null;this.replayFrames=[];this.local.spawn(r);
    this.yaw = r.yaw; this.pitch = 0;
    this.alive = true; this.hp = r.hp; this.reloading = false; this.proneToggle = false;
    this.inventory=r.inventory||blankInventory();this.downed=false;this.gear?.sync(r);this.ammoBy = { ...r.mags };
    this.setWeaponLocal(r.weapon);
    this.ammo=r.ammo;
    this.outbox = []; this.acc = 0; this.camKick = 0;
    this.ui.hideDeath(); this.ui.setHealth(r.hp);
    this.audio.respawn();
  }

  // ---------- weapons ----------
  setWeaponLocal(id) {
    this.weaponId = id;
    this.weapon = this.mode==='br'?weaponFor(this.inventory,id):WEAPONS[id];
    this.vm.setWeapon(id,this.weapon.key);this.vm.setAttachments(this.inventory.attachments?.[id]);this.avatar.setWeapon(id,this.weapon.key);
    this.reloading = false;
    this.ammo = this.ammoBy[id] ?? this.weapon.mag;
  }

  switchTo(id) {
    if (['gun','sniper'].includes(this.variant)||!this.alive || this.matchState !== 'playing' || (this.mode==='br'&&!(this.unlocked&(1<<WEAPON_ORDER.indexOf(id)))) || id === this.weaponId || !WEAPONS[id]) return;
    this.ammoBy[this.weaponId] = this.ammo;
    this.setWeaponLocal(id);
    this.nextShotAt = performance.now() + this.weapon.switchMs;
    this.net.switchWeapon(id);
    this.audio.switch();
    if (id === 'sn' && !this.scopeHint) { this.scopeHint = true; this.ui.notice('SCOPE: HOLD RIGHT-CLICK OR PRESS Q'); }
  }

  requestReload() {
    if (!this.alive || this.downed || this.local.state.vehicle || (this.mode==='br'&&(!this.inventory.guns[this.weaponId]||!this.inventory.ammo[this.weaponId])) || this.matchState !== 'playing' || this.reloading || this.ammo >= this.weapon.mag) return;
    this.reloading = true;
    this.reloadEnd = performance.now() + this.weapon.reloadMs;
    this.audio.reload();
    this.net.reload();
  }

  // ---------- gameplay ----------
  simTick() {
    if (!this.alive || !['playing','warmup'].includes(this.matchState)) return;
    const k = this.input.keys, c = this.input.locked;
    const flags = {
      f: c && k.has('KeyW') ? 1 : 0, b: c && k.has('KeyS') ? 1 : 0,
      l: c && k.has('KeyA') ? 1 : 0, r: c && k.has('KeyD') ? 1 : 0,
      j: c && k.has('Space') ? 1 : 0,
      s: c && (k.has('ShiftLeft') || k.has('ShiftRight')) ? 1 : 0,
      c: c && k.has('KeyC') ? 1 : 0,
      z: this.proneToggle||this.downed ? 1 : 0,
    };
    this.outbox.push(this.local.tick(flags, this.yaw, this.pitch));if(this.local.state.vehicle)this.yaw=this.local.state.yaw;
  }

  handleFire(now) {
    if (!this.alive && this.input.mouseDown && now > this.specCycleAt) { this.specCycleAt = now + 400; this.cycleSpec(1); }
    if (!this.alive || this.downed || this.local.state.vehicle || this.local.state.lift || this.local.state.swim || this.local.state.climb || (this.mode==='br'&&!this.inventory.guns[this.weaponId]) || this.local.state.drop || this.matchState !== 'playing' || !this.input.locked) return;
    if (this.reloading && now > this.reloadEnd + 800) this.reloading = false;
    if (!(this.input.mouseDown||this.input.padFire) || this.reloading || now < this.nextShotAt) return;
    if (this.ammo <= 0) { this.nextShotAt = now + 300; this.audio.empty(); this.requestReload(); return; }
    this.fire(now);
  }

  fire(now) {
    const w = this.weapon;
    this.ammo--;
    this.nextShotAt = now + 60000 / w.rpm + 4;
    const aim=this.thirdActive&&this.aim?this.aim:{yaw:this.yaw,pitch:this.pitch};
    const yaw = Math.round(aim.yaw * 1e4) / 1e4, pitch = Math.round(aim.pitch * 1e4) / 1e4;
    this.net.shoot({ t: Math.round(Number.isFinite(this.snapshotClock.rendered)?this.snapshotClock.rendered:this.serverNow() - INTERP_DELAY_MS), yaw, pitch, ads: this.ads });
    this.vm.shoot();
    this.audio.shot({ gain: 0.9, kind: w.id });
    this.camKick = Math.min(0.12, this.camKick + w.camKick * (this.ads ? 0.6 : 1) + Math.random() * 0.004);

    const st = this.local.state;
    if(this.thirdActive){this.avatar.flash(now);this.avatar.muzzleWorld(this.v1);}
    else this.vm.muzzleToWorld(this.camera, this.v1);
    this.effects.muzzleLight(this.v1);
    if(this.mode==='br')return; // BR tracers and impacts follow server projectiles.
    const n = Math.min(w.pellets, 4);
    const maxT = Math.min(120, w.range);
    for (let i = 0; i < n; i++) {
      const sp = w.pellets > 1 ? 0.05 : 0;
      const yy = yaw + (Math.random() - 0.5) * sp, pp = clamp(pitch + (Math.random() - 0.5) * sp, -1.55, 1.55);
      const cp = Math.cos(pp);
      const dx = -Math.sin(yy) * cp, dy = Math.sin(pp), dz = -Math.cos(yy) * cp;
      const eye=eyeOf(st,this.eyeT),ox=eye.x,oy=eye.y,oz=eye.z;
      const t = rayWorld(this.map, ox, oy, oz, dx, dy, dz, maxT);
      const end = this.v2.set(ox + dx * t, oy + dy * t, oz + dz * t);
      this.effects.tracer(this.v1, end);
      if (t < maxT - 0.1) this.effects.impact(end, 'spark');
    }
  }

  _camera(dt, now, alpha) {
    const cam = this.camera;
    this.thirdActive=false;this.aim=null;
    let label=this.viewMode.toUpperCase()+' [V]';
    if (this.alive) {
      this.local.tickVisual(dt);this.local.renderPos(Math.max(0,Math.min(1,alpha)), this.rp);
      const st=this.local.state,s=this.tmpS;
      s.x=this.rp.x;s.y=this.rp.y;s.z=this.rp.z;s.yaw=this.yaw;s.stance=st.stance;
      const e=eyeOf(s,this.eyeT);
      this.eyeOff.y+=(e.y-s.y-this.eyeOff.y)*Math.min(1,dt*14);
      this.eyeOff.x=e.x-s.x;this.eyeOff.z=e.z-s.z;
      const eye={x:s.x+this.eyeOff.x,y:s.y+this.eyeOff.y,z:s.z+this.eyeOff.z};
      cam.position.set(eye.x,eye.y,eye.z);
      cam.rotation.set(this.pitch+this.camKick,this.yaw,0);
      if(st.plane&&this.flight){const f=this.flight;cam.position.set(s.x+Math.sin(f.yaw)*35,s.y+15,s.z+Math.cos(f.yaw)*35);cam.lookAt(s.x,s.y,s.z);label='AIRCRAFT · SPACE TO JUMP';}
      else if(st.drop||st.vehicle){
        const pivot={x:s.x,y:s.y+2.1,z:s.z};
        const offset={x:Math.sin(this.yaw)*10,y:4,z:Math.cos(this.yaw)*10};
        const arm=cameraClearance(this.map,pivot,offset),max=Math.hypot(offset.x,offset.y,offset.z),ratio=arm/max;
        cam.position.set(pivot.x+offset.x*ratio,pivot.y+offset.y*ratio,pivot.z+offset.z*ratio);
        cam.lookAt(pivot.x,pivot.y,pivot.z);label=st.vehicle?'DRIVING · WASD / F EXIT':'DEPLOYMENT';
      }else if(this.viewMode==='tpp'&&!this.ads&&this.vm.inspectT<=0){
        const pose=thirdPersonPose(this.map,eye,this.yaw,this.pitch+this.camKick,this.shoulder,this.boom,dt);
        this.boom=pose.boom;
        if(pose.third){
          this.thirdActive=true;
          cam.position.set(pose.position.x,pose.position.y,pose.position.z);
          cam.lookAt(pose.position.x+pose.forward.x,pose.position.y+pose.forward.y,pose.position.z+pose.forward.z);
          this.aim=thirdPersonAim(this.map,eyeOf(st),pose,this.yaw,this.pitch,this.weapon.range,this.remote.aimTargets(this.team));
          label='TPP [V] · SHOULDER [X]';
        }else label='FPP · TIGHT SPACE [V]';
      }else{
        this.boom=Infinity;
        if(this.viewMode==='tpp')label=this.ads?'FPP · AIMING':'FPP · INSPECTING';
      }
      this.avatar.update(st,s,this.yaw,this.aim?.pitch??this.pitch,dt,now,{visible:(this.thirdActive||!!st.drop)&&!st.vehicle&&!st.plane,drop:!!st.drop,armed:!st.climb&&!st.swim&&(this.mode!=='br'||!!this.inventory.guns[this.weaponId]),sprint:this.sprinting,reloading:this.reloading,reloadT:this.reloading?1-(this.reloadEnd-now)/this.weapon.reloadMs:0,weapon:this.weaponId,aimYaw:this.aim?.yaw??this.yaw,map:this.map,aiming:this.ads});
    } else {
      if(this.replay&&now-this.replay.start<2500){
        const frames=this.replay.frames,t=frames[0].t+(frames.at(-1).t-frames[0].t)*(now-this.replay.start)/2500;const f=frames.find(f=>f.t>=t)||frames.at(-1),me=f.p.find(p=>p.i===this.me.id);
        if(me){cam.position.set(me.x,me.y+STANCE[me.c].eye,me.z);cam.rotation.set(me.pitch,me.yaw,0);for(const [id,r] of this.remote.map){const q=f.p.find(p=>p.i===id);r.model.visible=!!q?.a;if(q){r.model.position.set(q.x,q.y,q.z);r.model.rotation.y=q.yaw;}}this.avatar.model.visible=false;this.cameraLabel.textContent='LAST MOMENTS · REPLAY';return;}
      }
      this.replay=null;this.avatar.model.visible=false;this.boom=Infinity;label='SPECTATING';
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
    if(this.cameraLabel.textContent!==label)this.cameraLabel.textContent=label;
    this.coverLabel.classList.toggle('hidden',!this.aim?.blocked);
    document.getElementById('crosshair').classList.toggle('cover',!!this.aim?.blocked);
    this.camKick += (0 - this.camKick) * Math.min(1, dt * 10);
    const fov = this.ads ? (this.inventory?.optics[this.weaponId]?[this.weapon.adsFov,Math.max(18,this.weapon.adsFov*.75),Math.max(12,this.weapon.adsFov*.5)][this.zoomIndex||0]:this.weapon.adsFov) : (this.thirdActive?Math.min(this.baseFov,70):this.baseFov) + (this.sprinting ? 6 : 0);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * (this.ads ? 16 : 8)); cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
    this.world.sky.position.copy(cam.position);
    this.world.sun.position.set(cam.position.x - 30, (this.map.big?cam.position.y+75:50), cam.position.z + 20);
    this.world.sun.target.position.set(cam.position.x, this.map.big?cam.position.y-4:0, cam.position.z);
    this.world.sun.target.updateMatrixWorld();
    this.world.updateVisuals?.(cam.position,now,this.matchState==='playing'?this.timeLeft:960000);
  }

  frame = (nowMs) => {
    if (!this.running) return;
    this.raf=requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (nowMs - this.last) / 1000);
    this.last = nowMs;

    this.input.pollGamepad(dt);
    this.acc += dt;
    let steps = 0;
    while (this.acc >= DT && steps < 5) { this.simTick(); this.acc -= DT; steps++; }
    if (steps >= 5) this.acc = 0;
    if (this.outbox.length) { this.net.sendInputs(this.outbox); this.outbox = []; }
    const st = this.local.state;
    const speed = Math.hypot(st.vx, st.vz);
    const k = this.input.keys;
    this.sprinting = this.alive && this.input.locked && st.stance === 0 && (k.has('ShiftLeft') || k.has('ShiftRight')) && k.has('KeyW') && speed > 6;
    this.ads = this.alive && !st.vehicle&&!st.swim&&!st.climb&&!this.downed&&(this.mode!=='br'||!!this.inventory.guns[this.weaponId])&&!st.drop && this.input.locked && this.matchState === 'playing' && (this.input.rightDown||this.input.padAim) && !this.reloading && !this.sprinting;

    this.remote.update(this.snapshotClock.render(nowMs), dt, nowMs,this.camera.position,this.map);
    this.effects.update(dt);
    // Footsteps follow actual interpolated travel, never stationary animation.
    for(const e of this.remote.map.values()){
      const t=e.buf.at(-1),p=e.model.position,prev=e.stepPos;e.stepPos={x:p.x,y:p.y,z:p.z};
      if(!prev||!t?.a||!t.g||t.drop||t.vehicle||t.swim||t.climb||t.c===2){e.stepMeter=0;continue;}
      const walked=Math.hypot(p.x-prev.x,p.z-prev.z),dx=p.x-st.x,dz=p.z-st.z,dist=Math.hypot(dx,dz,p.y-st.y);
      if(walked>3||dist>42||dist<.2){e.stepMeter=0;continue;}
      e.stepMeter=(e.stepMeter||0)+walked;
      if(e.stepMeter> (t.c===1?.60:Math.hypot(t.vx,t.vz)>6.2?1.20:.86)){e.stepMeter=0;const pan=(dx*Math.cos(this.yaw)-dz*Math.sin(this.yaw))/dist;
        const position={x:p.x,y:p.y+.13,z:p.z};
        this.audio.step('grass',{gain:t.c===1?.32:1,pan,position,blocked:this.soundBlocked(position)});}
    }
    this._camera(dt, nowMs, this.acc / DT);this.audio.listener(this.camera.position,this.camera.rotation.y,this.camera.rotation.x);
    this.handleFire(nowMs);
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
      if (this.stepDist > (this.sprinting ? 1.26 : .90)) { this.stepDist = 0; this.audio.step(this.map.big&&this.map.roads&&this.map.roads.some(([[ax,az],[bx,bz]])=>{const dx=bx-ax,dz=bz-az,t=Math.max(0,Math.min(1,((st.x-ax)*dx+(st.z-az)*dz)/(dx*dx+dz*dz)));return Math.hypot(st.x-ax-t*dx,st.z-az-t*dz)<5;})?'road':'grass'); }
    }

    // HUD
    const ui = this.ui;
    document.getElementById('crosshair').classList.toggle('drop',!!st.drop||!!st.vehicle||!!st.swim||!!st.climb||this.downed||(this.mode==='br'&&!this.inventory.guns[this.weaponId]));
    const scoped = this.ads && this.weaponId === 'sn' && this.camera.fov < 30;
    ui.setScope(scoped);
    ui.setAmmo(this.ammo, this.mode==='br'&&!this.inventory.guns[this.weaponId]?0:this.weapon.mag, this.reloading);this.gear?.hud();
    ui.setWeapons(WEAPON_ORDER.map((wid) => ({
      id: wid, tag: WEAPONS[wid].tag, locked:(['gun','sniper'].includes(this.variant)&&wid!==this.weaponId)||this.mode==='br'&&!(this.unlocked&(1<<WEAPON_ORDER.indexOf(wid))),
      ammo: wid === this.weaponId ? this.ammo : (this.ammoBy[wid] ?? WEAPONS[wid].mag),
    })), this.weaponId, (wid) => this.switchTo(wid));
    const gap = 6 + speed * 1.2 + (st.onGround ? 0 : 8) + this.camKick * 150 + (this.weapon.pellets > 1 ? 14 : 0);
    ui.setCrosshair(Math.round(gap * (this.ads ? 0.5 : 1) * (st.stance ? 0.7 : 1)));
    ui.showScoreboard(this.input.keys.has('Tab'));
    this.fpsFrames++; this.fpsT += dt;
    // Dynamic resolution responds to sustained performance; never exceed the selected quality cap.
    this.adaptiveTime=(this.adaptiveTime||0)+dt;
    if(this.adaptiveTime>=3&&this.fps>0){this.adaptiveTime=0;const r=this.renderer,old=r.getPixelRatio(),cap=this.quality==='low'?.85:Math.min(window.devicePixelRatio||1,this.quality==='ultra'?1.7:this.quality==='balanced'?1:1.25);
      const next=this.fps<42?Math.max(.65,old-.1):this.fps>58?Math.min(cap,old+.05):old;if(Math.abs(next-old)>.01){r.setPixelRatio(next);this._resize();}}

    if (this.fpsT >= 0.5) { this.fps = Math.round(this.fpsFrames / this.fpsT); this.fpsFrames = 0; this.fpsT = 0; ui.setNet(`ROOM ${this.code} · ${this.rendererBackend.toUpperCase()} · ${this.fps} FPS · ${this.net.rtt} ms`); }

    if (this.frameN++ % 3 === 0) {
      const remotes = this.remote.list().map((r) => ({ ...r, spotted: (this.spotted.get(r.id) || 0) > nowMs }));
      const ms={ x: this.alive?st.x:this.camera.position.x, z: this.alive?st.z:this.camera.position.z, yaw: this.alive ? this.yaw : this.camera.rotation.y, remotes, packs: this.packMask, mode: this.mode, team: this.team, uav: this.uavUntil > nowMs,zone:this.zone,flight:this.flight,marker:this.marker,teamMarkers:[...this.teamMarkers.values()],drops:this.gear?.rows.filter(o=>o.kind==='drop') };
      this.minimap.draw(ms);
      if(this.mode==='br'){
        if(this.mapOpen)this.fullMap.draw(ms,true);
        const loc=[...this.map.locations,...(this.map.districts||[])].reduce((a,b)=>Math.hypot(b.x-ms.x,b.z-ms.z)<Math.hypot(a.x-ms.x,a.z-ms.z)?b:a);
        document.getElementById('brWaypoint').textContent=this.marker?'WAYPOINT '+Math.round(Math.hypot(this.marker.x-ms.x,this.marker.z-ms.z))+' m':'';
        const z=this.zone;ui.updateBR({alive:this.brAlive,zone:z,phase:this.matchState,armor:this.armor,drop:st.drop,plane:st.plane,location:Math.hypot(loc.x-ms.x,loc.z-ms.z)<120?loc.name:'Island wilderness',heading:((Math.round(-ms.yaw*180/Math.PI)%360)+360)%360,outside:this.alive&&this.matchState==='playing'&&z&&z[6]&&Math.hypot(st.x-z[0],st.z-z[1])>z[2]});
      }
    }

    const r = this.renderer;
    const showWeapon=(this.alive && !scoped && !st.drop && !st.vehicle&&!st.swim&&!st.climb&&!this.downed&&(this.mode!=='br'||!!this.inventory.guns[this.weaponId])&& !this.thirdActive);
    if(this.rendererBackend==='webgpu'){
      if(!this.gpuRendering){this.gpuRendering=true;(async()=>{r.autoClear=true;r.autoClearColor=true;r.autoClearDepth=true;await r.render(this.scene,this.camera);if(showWeapon){r.autoClearColor=false;await r.render(this.vm.scene,this.vm.camera);}})().catch(err=>this.fallbackRenderer(err.message)).finally(()=>this.gpuRendering=false);}
    }else{r.clear();r.render(this.scene,this.camera);if(showWeapon){r.clearDepth();r.render(this.vm.scene,this.vm.camera);}}
  };
}
