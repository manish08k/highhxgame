import * as THREE from 'three';
import { PLAYER_COLORS } from '../config.js';
import { makeGlowTexture } from '../world/Effects.js';
import { normalizeCosmetics, outfit, gunSkin, chuteSkin, backpack } from '../../shared/cosmetics.js';
import { WEAPON_ORDER } from '../../shared/weapons.js';
import { beveledBox, material, paintGun, gunMaterial } from '../world/MaterialKit.js';

let glow = null;
const WEAPON_LOOK = [ { z: 1, y: 1, x: 1 }, { z: 0.65, y: 0.95, x: 0.9 }, { z: 1.15, y: 1, x: 1.15 }, { z: 1.45, y: 0.95, x: 0.9 } ]; // ar, smg, sg, sniper

const avatarGeos=new Map();
function avatarBox(w,h,d,shape='box'){
  const key=[w,h,d,shape].join(':');
  if(!avatarGeos.has(key)){
    let g;
    if(shape==='oval'){g=new THREE.SphereGeometry(1,16,12);g.scale(w/2,h/2,d/2);}
    else if(shape==='limb'||shape==='arm'){
      g=new THREE.CapsuleGeometry(.5,1.7,5,10);
      if(shape==='arm')g.rotateX(Math.PI/2);
      g.computeBoundingBox();const size=g.boundingBox.getSize(new THREE.Vector3());g.scale(w/size.x,h/size.y,d/size.z);
    }else if(shape==='torso'){
      g=new THREE.LatheGeometry([new THREE.Vector2(.02,-.5),new THREE.Vector2(.39,-.49),new THREE.Vector2(.46,-.28),new THREE.Vector2(.53,.14),new THREE.Vector2(.48,.37),new THREE.Vector2(.30,.49),new THREE.Vector2(.02,.5)],16);g.scale(w,h,d);
    }else g=beveledBox(w,h,d,Math.min(w,h,d)*.24);
    avatarGeos.set(key,g);
  }return avatarGeos.get(key);
}

export function buildModel(color, look = { c: 0, h: 0 }) {
  look=normalizeCosmetics(look);
  const style=outfit(look.outfit),chuteStyle=chuteSkin(look.chute),packStyle=backpack(look.backpack);
  const m = new THREE.Group();
  m.rotation.order = 'YXZ';
  const mt = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
  const suit=material(style.cloth,style.pattern,{roughness:.94}),vest=material(style.vest,'carbon',{roughness:.9}),plate=mt(style.plate),skin=mt(0xc89a76,{roughness:.7});
  const boot = mt(0x363d3f), glove = mt(0x41464b), helmet = mt(style.plate, { roughness: 0.6 });
  const packMat=material(packStyle.color,'brushed');
  const accent = mt(style.accent, { roughness: 0.5, emissive: style.accent, emissiveIntensity: 0.12 });
  const teamAccent=mt(color,{roughness:.65,emissive:color,emissiveIntensity:.1});
  const metal = mt(0x5a666c, { metalness: 0.25, roughness: 0.45 });
  const add = (parent, w, h, d, material, x, y, z, shape='box') => {
    const me = new THREE.Mesh(avatarBox(w,h,d,shape), material);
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
    add(leg, 0.19, 0.46, 0.21, suit, 0, -0.23, 0, 'limb');       // thigh
    add(leg, 0.2, 0.12, 0.07, accent, 0, -0.46, -0.1);   // knee pad
    add(leg, 0.16, 0.42, 0.18, suit, 0, -0.67, 0, 'limb');       // shin
    add(leg, 0.19, 0.12, 0.3, boot, 0, -0.86, -0.05);    // boot
    m.add(leg);
    legs.push(leg);
  }

  // upper body (bobs while walking)
  const upper = new THREE.Group();
  m.add(upper);
  add(upper, 0.4, 0.18, 0.25, suit, 0, 0.97, 0, 'torso');          // pelvis
  add(upper, 0.36, 0.2, 0.23, suit, 0, 1.14, 0, 'torso');          // abdomen
  add(upper, 0.5, 0.34, 0.27, suit, 0, 1.4, 0, 'torso');           // chest
  add(upper, 0.54, 0.36, 0.34, vest, 0, 1.4, 0, 'torso');          // plate carrier
  add(upper, 0.4, 0.06, 0.02, accent, 0, 1.52, -0.18);
  add(upper,.075,.075,.025,teamAccent,.17,1.45,-.185);    // chest stripe
  for (const sx of [-0.16, 0, 0.16]) add(upper, 0.12, 0.12, 0.07, plate, sx, 1.26, -0.2); // pouches
  add(upper, 0.4, 0.12, 0.3, vest, 0, 1.2, 0);            // belt
  for (const sx of [-0.33, 0.33]) add(upper, 0.17, 0.1, 0.22, plate, sx, 1.57, 0, 'oval'); // shoulder pads
  add(upper, 0.1, 0.1, 0.1, skin, 0, 1.6, 0, 'oval');             // neck
  add(upper, 0.2, 0.22, 0.22, skin, 0, 1.66, 0, 'oval');          // head
  const hat = look.h | 0;
  if (hat === 1) {                                         // cap
    add(upper, 0.27, 0.08, 0.28, accent, 0, 1.77, 0, 'oval');
    add(upper, 0.26, 0.02, 0.16, accent, 0, 1.74, -0.2);
  } else if (hat === 2) {                                  // beanie
    add(upper, 0.25, 0.12, 0.26, accent, 0, 1.77, 0, 'oval');
    add(upper, 0.05, 0.05, 0.05, plate, 0, 1.85, 0);
  } else if (hat === 3) {                                  // hood
    add(upper, 0.29, 0.22, 0.29, vest, 0, 1.72, 0.02, 'oval');
    add(upper, 0.22, 0.1, 0.04, boot, 0, 1.64, -0.14);
  } else if(hat===4){
    add(upper,.28,.11,.27,helmet,0,1.77,0);add(upper,.27,.12,.07,mt(0x518995,{metalness:.15,roughness:.2}),0,1.68,-.13);
  } else if(hat===5){
    add(upper,.25,.16,.26,suit,0,1.77,0);add(upper,.24,.14,.23,vest,0,1.61,0);
  } else {                                                 // helmet
    add(upper, 0.3, 0.12, 0.32, helmet, 0, 1.78, 0.0, 'oval');
    add(upper, 0.32, 0.04, 0.36, helmet, 0, 1.73, -0.02);
    add(upper, 0.3, 0.05, 0.33, accent, 0, 1.75, 0);
  }
  add(upper, 0.22, 0.07, 0.05, accent, 0, 1.67, -0.12);   // glowing goggles
  add(upper, 0.2, 0.09, 0.06, boot, 0, 1.58, -0.11);      // face mask
  add(upper, 0.38, look.backpack==='expedition'?.52:.42, 0.21, packMat, 0, 1.38, 0.27);
  add(upper,.31,.17,.075,packMat,0,1.32,.39);
  for(const sx of [-.13,.13])add(upper,.04,.4,.022,vest,sx,1.39,.392);
  if(look.backpack==='tech')add(upper,.13,.09,.025,accent,0,1.48,.39);
  if(look.backpack==='rescue')add(upper,.14,.05,.025,mt(0xecece2),0,1.42,.39);      // backpack
  add(upper, 0.3, 0.1, 0.12, plate, 0, 1.2, 0.3);         // bedroll
  const ant = add(upper, 0.02, 0.4, 0.02, metal, 0.14, 1.72, 0.28); ant.rotation.z = -0.1;

  // arms + gun (aim group pivots at shoulder height with pitch)
  const aim = new THREE.Group();
  aim.position.set(0, 1.5, 0);
  upper.add(aim);
  add(aim, 0.11, 0.11, 0.5, suit, 0.22, -0.06, -0.22, 'arm');      // right arm
  add(aim, 0.11, 0.11, 0.1, glove, 0.13, -0.12, -0.5, 'oval');      // right hand
  add(aim, 0.11, 0.11, 0.55, suit, -0.12, -0.08, -0.3, 'arm');     // left arm
  add(aim, 0.11, 0.11, 0.1, glove, -0.02, -0.12, -0.78, 'oval');    // left hand
  const gun = new THREE.Group();
  gun.position.set(0.1, -0.12, -0.45);
  aim.add(gun);
  const firstSkin=gunSkin(look.guns.ar),gunPaint=gunMaterial(firstSkin),gunSecondary=gunMaterial(firstSkin,'secondary'),gunAccent=gunMaterial(firstSkin,'accent');
  add(gun, 0.06, 0.1, 0.55, gunPaint, 0, 0, 0);                // body
  add(gun, 0.03, 0.03, 0.35, gunSecondary, 0, 0.01, -0.45);        // barrel
  add(gun, 0.05, 0.14, 0.08, gunSecondary, 0, -0.11, 0.0);         // magazine
  add(gun, 0.05, 0.1, 0.2, gunAccent, 0, -0.01, 0.35);          // stock
  add(gun,.075,.035,.26,gunAccent,0,.03,-.1);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0.1, -0.1, -0.98);
  aim.add(muzzle);
  glow = glow || makeGlowTexture();
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffc070, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  flash.scale.setScalar(0.6);
  flash.visible = false;
  muzzle.add(flash);
  const chute=new THREE.Group();const canopy=new THREE.Mesh(new THREE.SphereGeometry(2.4,24,10,0,Math.PI*2,0,Math.PI/2),mt(chuteStyle.primary));canopy.scale.set(1,.55,.72);canopy.position.y=4.5;chute.add(canopy);
  const band=new THREE.Mesh(new THREE.TorusGeometry(2.39,.045,5,32),mt(chuteStyle.accent));band.rotation.x=-Math.PI/2;band.scale.y=.72;band.position.y=4.5;chute.add(band);
  const lines=[];for(const x of [-1.9,1.9])for(const z of [-1.1,1.1])lines.push(x,4.5,z,0,1.5,0);
  const cg=new THREE.BufferGeometry();cg.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));chute.add(new THREE.LineSegments(cg,new THREE.LineBasicMaterial({color:0xd7d8ca})));chute.visible=false;m.add(chute);
  m.userData = { legs, aim, upper, gun, muzzle, flash,chute,look,gunPaint,gunSecondary,gunAccent,skinWeapon:'ar' };
  return m;
}

export function setAvatarWeapon(m,weaponId) {
  if(m.userData.skinWeapon===weaponId)return;
  const skin=gunSkin(m.userData.look.guns[weaponId]);
  paintGun(m.userData.gunPaint,skin);paintGun(m.userData.gunSecondary,skin,'secondary');paintGun(m.userData.gunAccent,skin,'accent');
  m.userData.skinWeapon=weaponId;
}
export function disposeAvatar(m) {
  const shared=new Set(avatarGeos.values()),gs=new Set(),ms=new Set();
  m.traverse(o=>{if(o.geometry&&!shared.has(o.geometry))gs.add(o.geometry);if(o.material)ms.add(o.material);});
  gs.forEach(g=>g.dispose());ms.forEach(mat=>mat.dispose());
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
    e.model.remove(e.tag.spr);e.tag.spr.material.dispose();
    disposeAvatar(e.model);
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
  aimTargets(team) {
    const targets=[];
    for(const e of this.map.values()){
      const last=e.buf.at(-1);
      if(e.view&&last?.a&&!e.dead&&(team<0||e.info.t!==team))targets.push(e.view);
    }
    return targets;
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
      setAvatarWeapon(m,WEAPON_ORDER[a.w]||'ar');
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
