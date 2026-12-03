import * as THREE from 'three';
import { PLAYER_COLORS } from '../config.js';
import { makeGlowTexture } from '../world/Effects.js';

const geo = (w, h, d, ty = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, ty, 0); return g; };
const G = {
  leg: geo(0.2, 0.8, 0.22, -0.4),
  arm: geo(0.14, 0.5, 0.14, -0.25),
  torso: geo(0.56, 0.64, 0.3),
  stripe: geo(0.58, 0.09, 0.32),
  head: geo(0.3, 0.3, 0.32),
  visor: geo(0.26, 0.08, 0.05),
  pack: geo(0.4, 0.45, 0.18),
  gun: geo(0.07, 0.1, 0.7),
};
let glow = null;

function buildModel(color) {
  const m = new THREE.Group();
  m.rotation.order = 'YXZ';
  const suit = new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.85 });
  const vest = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.8 });
  const helmet = new THREE.MeshStandardMaterial({ color: 0x23282d, roughness: 0.7 });
  const accent = new THREE.MeshStandardMaterial({ color, roughness: 0.6, emissive: color, emissiveIntensity: 0.3 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x1b1d21, metalness: 0.7, roughness: 0.5 });
  const add = (parent, g, mt, x, y, z) => {
    const me = new THREE.Mesh(g, mt);
    me.position.set(x, y, z);
    me.castShadow = true;
    parent.add(me);
    return me;
  };
  const legs = [];
  for (const sx of [-0.13, 0.13]) {
    const p = new THREE.Group();
    p.position.set(sx, 0.8, 0);
    add(p, G.leg, suit, 0, 0, 0);
    m.add(p);
    legs.push(p);
  }
  add(m, G.torso, vest, 0, 1.12, 0);
  add(m, G.stripe, accent, 0, 1.3, 0);
  add(m, G.pack, suit, 0, 1.15, 0.22);
  add(m, G.head, helmet, 0, 1.62, 0);
  add(m, G.visor, accent, 0, 1.62, -0.17);

  const aim = new THREE.Group();
  aim.position.set(0, 1.35, 0);
  m.add(aim);
  const ra = add(aim, G.arm, suit, 0.3, 0, 0); ra.rotation.x = Math.PI / 2;
  const la = add(aim, G.arm, suit, 0.02, -0.08, -0.05); la.rotation.x = Math.PI / 2;
  add(aim, G.gun, metal, 0.2, -0.08, -0.5);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0.2, -0.08, -0.88);
  aim.add(muzzle);
  glow = glow || makeGlowTexture();
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffc070, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  flash.scale.setScalar(0.6);
  flash.visible = false;
  muzzle.add(flash);
  m.userData = { legs, aim, muzzle, flash };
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
function drawTag(tag, name, hp) {
  const { g, c } = tag;
  g.clearRect(0, 0, c.width, c.height);
  g.font = '700 30px Rajdhani, Segoe UI, sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.85)';
  g.strokeText(name, 128, 28);
  g.fillStyle = '#fff'; g.fillText(name, 128, 28);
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
    const model = buildModel(PLAYER_COLORS[info.color % PLAYER_COLORS.length]);
    const tag = makeTag();
    model.add(tag.spr);
    model.visible = false;
    this.scene.add(model);
    this.map.set(info.id, { info, model, tag, buf: [], dead: false, deadAt: 0, phase: 0, flashUntil: 0 });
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
    e.buf.push({ t, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, vx: s.vx, vz: s.vz, a: s.a, hp: s.hp, pr: s.pr });
    if (e.buf.length > 40) e.buf.shift();
  }
  flash(id, now) {
    const e = this.map.get(id);
    if (e) { e.model.userData.flash.visible = true; e.flashUntil = now + 60; }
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

      const m = e.model;
      m.position.set(x, y, z);
      m.rotation.y = yaw;
      m.userData.aim.rotation.x = pitch;
      const speed = Math.hypot(a.vx, a.vz);
      e.phase += speed * dt * 2.4;
      const sw = Math.sin(e.phase) * 0.8 * Math.min(1, speed / 5);
      m.userData.legs[0].rotation.x = sw;
      m.userData.legs[1].rotation.x = -sw;

      if (!a.a) {
        if (!e.dead) { e.dead = true; e.deadAt = now; }
        const t = (now - e.deadAt) / 1000;
        m.rotation.x = Math.min(1, t * 2.5) * (Math.PI / 2);
        m.visible = t < 2.5;
        e.tag.spr.visible = false;
      } else {
        e.dead = false;
        m.rotation.x = 0;
        e.tag.spr.visible = true;
        m.visible = !a.pr || Math.floor(now / 90) % 2 === 0;
        if (e.tag.hp !== a.hp) drawTag(e.tag, e.info.name, a.hp);
      }
      if (e.flashUntil && now > e.flashUntil) { m.userData.flash.visible = false; e.flashUntil = 0; }
    }
  }
}
