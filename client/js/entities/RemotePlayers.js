import * as THREE from 'three';
import { PLAYER_COLORS } from '../config.js';
import { makeGlowTexture } from '../world/Effects.js';

let glow = null;
const WEAPON_LOOK = [ { z: 1, y: 1, x: 1 }, { z: 0.65, y: 0.95, x: 0.9 }, { z: 1.15, y: 1, x: 1.15 }, { z: 1.45, y: 0.95, x: 0.9 } ]; // ar, smg, sg, sniper

const SUITS = [0x2f3629, 0x3a3226, 0x28323d, 0x353535, 0x3d2c2c, 0x27382f, 0x2f2d3d, 0x3b3b2a];

export function buildModel(color, look = { c: 0, h: 0 }) {
  const m = new THREE.Group();
  m.rotation.order = 'YXZ';
  const mt = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
  const suit = mt(SUITS[(look.c | 0) % 8]), vest = mt(0x1f242a), plate = mt(0x3b424a), skin = mt(0xc89a76, { roughness: 0.7 });
  const boot = mt(0x16181b), glove = mt(0x15171a), helmet = mt(0x2a3038, { roughness: 0.6 });
  const accent = mt(color, { roughness: 0.5, emissive: color, emissiveIntensity: 0.35 });
  const metal = mt(0x1b1d21, { metalness: 0.7, roughness: 0.45 });
  const add = (parent, w, h, d, material, x, y, z) => {
    const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    me.position.set(x, y, z);
    me.castShadow = true;
    parent.add(me);
    return me;
  };

  // legs (pivot at hip)
  const legs = [];
  for (const sx of [-0.12, 0.12]) {
    const leg = new THREE.Group();
    leg.position.set(sx, 0.92, 0);
    add(leg, 0.19, 0.46, 0.21, suit, 0, -0.23, 0);       // thigh
    add(leg, 0.2, 0.12, 0.07, accent, 0, -0.46, -0.1);   // knee pad
    add(leg, 0.16, 0.42, 0.18, suit, 0, -0.67, 0);       // shin
    add(leg, 0.19, 0.12, 0.3, boot, 0, -0.86, -0.05);    // boot
    m.add(leg);
    legs.push(leg);
  }

  // upper body (bobs while walking)
  const upper = new THREE.Group();
  m.add(upper);
  add(upper, 0.4, 0.18, 0.25, suit, 0, 0.97, 0);          // pelvis
  add(upper, 0.36, 0.2, 0.23, suit, 0, 1.14, 0);          // abdomen
  add(upper, 0.5, 0.34, 0.27, suit, 0, 1.4, 0);           // chest
  add(upper, 0.54, 0.36, 0.34, vest, 0, 1.4, 0);          // plate carrier
  add(upper, 0.4, 0.06, 0.02, accent, 0, 1.52, -0.18);    // chest stripe
  for (const sx of [-0.16, 0, 0.16]) add(upper, 0.12, 0.12, 0.07, plate, sx, 1.26, -0.2); // pouches
  add(upper, 0.4, 0.12, 0.3, vest, 0, 1.2, 0);            // belt
  for (const sx of [-0.33, 0.33]) add(upper, 0.17, 0.1, 0.22, plate, sx, 1.57, 0); // shoulder pads
  add(upper, 0.1, 0.1, 0.1, skin, 0, 1.6, 0);             // neck
  add(upper, 0.2, 0.22, 0.22, skin, 0, 1.66, 0);          // head
  const hat = look.h | 0;
  if (hat === 1) {                                         // cap
    add(upper, 0.27, 0.08, 0.28, accent, 0, 1.77, 0);
    add(upper, 0.26, 0.02, 0.16, accent, 0, 1.74, -0.2);
  } else if (hat === 2) {                                  // beanie
    add(upper, 0.25, 0.12, 0.26, accent, 0, 1.77, 0);
    add(upper, 0.05, 0.05, 0.05, plate, 0, 1.85, 0);
  } else if (hat === 3) {                                  // hood
    add(upper, 0.29, 0.22, 0.29, vest, 0, 1.72, 0.02);
    add(upper, 0.22, 0.1, 0.04, boot, 0, 1.64, -0.14);
  } else {                                                 // helmet
    add(upper, 0.3, 0.12, 0.32, helmet, 0, 1.78, 0.0);
    add(upper, 0.32, 0.04, 0.36, helmet, 0, 1.73, -0.02);
    add(upper, 0.3, 0.05, 0.33, accent, 0, 1.75, 0);
  }
  add(upper, 0.22, 0.07, 0.05, accent, 0, 1.67, -0.12);   // glowing goggles
  add(upper, 0.2, 0.09, 0.06, boot, 0, 1.58, -0.11);      // face mask
  add(upper, 0.38, 0.42, 0.16, suit, 0, 1.38, 0.26);      // backpack
  add(upper, 0.3, 0.1, 0.12, plate, 0, 1.2, 0.3);         // bedroll
  const ant = add(upper, 0.02, 0.4, 0.02, metal, 0.14, 1.72, 0.28); ant.rotation.z = -0.1;

  // arms + gun (aim group pivots at shoulder height with pitch)
  const aim = new THREE.Group();
  aim.position.set(0, 1.5, 0);
  upper.add(aim);
  add(aim, 0.11, 0.11, 0.5, suit, 0.22, -0.06, -0.22);      // right arm
  add(aim, 0.11, 0.11, 0.1, glove, 0.13, -0.12, -0.5);      // right hand
  add(aim, 0.11, 0.11, 0.55, suit, -0.12, -0.08, -0.3);     // left arm
  add(aim, 0.11, 0.11, 0.1, glove, -0.02, -0.12, -0.78);    // left hand
  const gun = new THREE.Group();
  gun.position.set(0.1, -0.12, -0.45);
  aim.add(gun);
  add(gun, 0.06, 0.1, 0.55, metal, 0, 0, 0);                // body
  add(gun, 0.03, 0.03, 0.35, metal, 0, 0.01, -0.45);        // barrel
  add(gun, 0.05, 0.14, 0.08, metal, 0, -0.11, 0.0);         // magazine
  add(gun, 0.05, 0.1, 0.2, plate, 0, -0.01, 0.35);          // stock
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0.1, -0.1, -0.98);
  aim.add(muzzle);
  glow = glow || makeGlowTexture();
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffc070, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  flash.scale.setScalar(0.6);
  flash.visible = false;
  muzzle.add(flash);
  const chute=new THREE.Group();const canopy=new THREE.Mesh(new THREE.SphereGeometry(2.4,12,6,0,Math.PI*2,0,Math.PI/2),mt(0xdca74c));canopy.scale.set(1,.55,.72);canopy.position.y=4.5;chute.add(canopy);
  const lines=[];for(const x of [-1.9,1.9])for(const z of [-1.1,1.1])lines.push(x,4.5,z,0,1.5,0);
  const cg=new THREE.BufferGeometry();cg.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));chute.add(new THREE.LineSegments(cg,new THREE.LineBasicMaterial({color:0xd7d8ca})));chute.visible=false;m.add(chute);
  m.userData = { legs, aim, upper, gun, muzzle, flash,chute };
  return m;
}

function makeTag() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  spr.scale.set(1.6, 0.4, 1);
  spr.position.y = 2.15;
  return { spr, c, g: c.getContext('2d'), tex, hp: -1 };
}
function drawTag(tag, name, hp, team) {
  const { g, c } = tag;
  g.clearRect(0, 0, c.width, c.height);
  g.font = '700 30px Rajdhani, Segoe UI, sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.85)';
  g.strokeText(name, 128, 28);
  g.fillStyle = team === 0 ? '#ff9a9e' : team === 1 ? '#9ccbff' : '#fff'; g.fillText(name, 128, 28);
  g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(36, 40, 184, 10);
  g.fillStyle = hp > 50 ? '#46c37b' : hp > 25 ? '#e8b923' : '#e5484d';
  g.fillRect(38, 42, 180 * (hp / 100), 6);
  tag.tex.needsUpdate = true;
  tag.hp = hp;
}
const angleDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

export class RemotePlayers {
  constructor(scene) {
    this.scene = scene;
    this.map = new Map();
  }
  add(info) {
    if (this.map.has(info.id)) return;
    const model = buildModel(PLAYER_COLORS[info.color % PLAYER_COLORS.length], info.skin);
    const tag = makeTag();
    model.add(tag.spr);
    model.visible = false;
    this.scene.add(model);
    this.map.set(info.id, { info, model, tag, buf: [], dead: false, deadAt: 0, phase: 0, flashUntil: 0, crouchK: 0, proneK: 0, slideK: 0, view: null, specHidden: false });
  }
  remove(id) {
    const e = this.map.get(id);
    if (!e) return;
    this.scene.remove(e.model);
    e.tag.tex.dispose();
    e.tag.spr.material.dispose();
    this.map.delete(id);
  }
  push(id, t, s) {
    const e = this.map.get(id);
    if (!e) return;
    e.buf.push({ t, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, vx: s.vx, vz: s.vz, a: s.a, hp: s.hp, pr: s.pr, w: s.w, c: s.c, sl: s.sl, drop:s.drop });
    if (e.buf.length > 40) e.buf.shift();
  }
  pruneInterest(ids){for(const [id,e] of this.map)if(!ids.has(id)){e.buf.length=0;e.view=null;e.model.visible=false;}}
  flash(id, now) {
    const e = this.map.get(id);
    if (e) { e.model.userData.flash.visible = true; e.flashUntil = now + 60; }
  }
  getView(id) { const e = this.map.get(id); return e ? e.view : null; }
  setHidden(id, v) { const e = this.map.get(id); if (e) e.specHidden = v; }
  list() {
    const out = [];
    for (const [id, e] of this.map) {
      const last = e.buf[e.buf.length - 1];
      if (!last) continue;
      out.push({ id, x: e.model.position.x, z: e.model.position.z, alive: !!last.a, team: e.info.t });
    }
    return out;
  }
  getPos(id) { const e = this.map.get(id); return e ? e.model.position : null; }
  muzzleWorld(id, out) {
    const e = this.map.get(id);
    if (!e) return false;
    e.model.updateMatrixWorld(true);
    e.model.userData.muzzle.getWorldPosition(out);
    return true;
  }
  update(rt, dt, now) {
    for (const e of this.map.values()) {
      const b = e.buf;
      if (!b.length) continue;
      let a = b[b.length - 1], c = a;
      if (rt < b[0].t) { a = c = b[0]; }
      else if (rt < b[b.length - 1].t) {
        for (let i = b.length - 1; i > 0; i--) if (b[i - 1].t <= rt) { a = b[i - 1]; c = b[i]; break; }
      }
      const k = c.t === a.t ? 0 : (rt - a.t) / (c.t - a.t);
      const x = a.x + (c.x - a.x) * k, y = a.y + (c.y - a.y) * k, z = a.z + (c.z - a.z) * k;
      const yaw = a.yaw + angleDiff(c.yaw, a.yaw) * k;
      const pitch = a.pitch + (c.pitch - a.pitch) * k;
      while (b.length > 2 && b[1].t < rt - 500) b.shift();

      e.view = { x, y, z, yaw, pitch, c: a.c | 0 };
      const m = e.model;
      m.position.set(x, y, z);
      m.rotation.y = yaw;
      m.userData.chute.visible=!!a.drop&&!!a.a;
      m.userData.aim.rotation.x = pitch + (Math.PI / 2) * e.proneK;
      const speed = Math.hypot(a.vx, a.vz);
      e.phase += speed * dt * 2.4;
      const sw = Math.sin(e.phase) * 0.8 * Math.min(1, speed / 5);
      m.userData.legs[0].rotation.x = sw;
      m.userData.legs[1].rotation.x = -sw;
      const kk = Math.min(1, dt * 14);
      e.crouchK += ((a.c === 1 ? 1 : 0) - e.crouchK) * kk;
      e.proneK += ((a.c === 2 ? 1 : 0) - e.proneK) * kk;
      e.slideK += ((a.sl > 0 ? 1 : 0) - e.slideK) * kk;
      const ck = e.crouchK, pk = e.proneK;
      m.userData.legs.forEach((lg) => { lg.scale.y = 1 - 0.5 * ck; lg.position.y = 0.92 - 0.45 * ck; });
      m.userData.upper.position.y = Math.abs(Math.sin(e.phase)) * 0.025 * Math.min(1, speed / 5) * (1 - pk) - 0.45 * ck;
      m.userData.upper.rotation.x = 0.45 * e.slideK;            // lean back while sliding
      e.tag.spr.position.set(0, 2.15 - 0.45 * ck + (1.4 - 2.15) * pk, 1.5 * pk);
      const look = WEAPON_LOOK[a.w] || WEAPON_LOOK[0];
      m.userData.gun.scale.set(look.x, look.y, look.z);

      if (!a.a) {
        if (!e.dead) { e.dead = true; e.deadAt = now; }
        const t = (now - e.deadAt) / 1000;
        m.rotation.x = Math.min(1, t * 2.5) * (Math.PI / 2);
        m.visible = t < 2.5;
        e.tag.spr.visible = false;
      } else {
        e.dead = false;
        m.rotation.x = -(Math.PI / 2) * e.proneK;
        m.position.y += 0.24 * e.proneK;
        e.tag.spr.visible = !this.hideTags;
        m.visible = !a.pr || Math.floor(now / 90) % 2 === 0;
        if (e.tag.hp !== a.hp) drawTag(e.tag, e.info.name, a.hp, e.info.t);
      }
      if (e.specHidden) m.visible = false;
      if (e.flashUntil && now > e.flashUntil) { m.userData.flash.visible = false; e.flashUntil = 0; }
    }
  }
}
