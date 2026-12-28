import * as THREE from 'three';
import {applyTextile} from '../world/CompressedTextures.js';
import { PLAYER_COLORS } from '../config.js';
import { makeGlowTexture } from '../world/Effects.js';
import { normalizeCosmetics, outfit, gunSkin, chuteSkin, backpack, PETS } from '../../shared/cosmetics.js';
import { WEAPON_ORDER } from '../../shared/weapons.js';
import { buildOperatorBody, poseOperator, poseArms, isOperatorGeometry, setOperatorLOD } from './OperatorBody.js';
import {avatarLOD} from './Locomotion.js';
import { beveledBox, paintGun, gunMaterial } from '../world/MaterialKit.js';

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
  const body=buildOperatorBody(m,look,style,packStyle,color);
  const {aim}=body;
  const add=(parent,w,h,d,material,x,y,z)=>{
    const me=new THREE.Mesh(avatarBox(w,h,d),material);me.position.set(x,y,z);me.castShadow=true;me.receiveShadow=true;parent.add(me);return me;
  };
  const gun = new THREE.Group();
  gun.position.set(0.075, -0.12, -0.22);
  aim.add(gun);
  const firstSkin=gunSkin(look.guns.ar),gunPaint=gunMaterial(firstSkin),gunSecondary=gunMaterial(firstSkin,'secondary'),gunAccent=gunMaterial(firstSkin,'accent');
  add(gun, 0.06, 0.1, 0.55, gunPaint, 0, 0, 0);                // body
  add(gun, 0.03, 0.03, 0.35, gunSecondary, 0, 0.01, -0.45);        // barrel
  add(gun, 0.05, 0.14, 0.08, gunSecondary, 0, -0.11, 0.0);         // magazine
  add(gun, 0.05, 0.1, 0.2, gunAccent, 0, -0.01, 0.35);          // stock
  add(gun,.075,.035,.26,gunAccent,0,.03,-.1);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0.075, -0.1, -0.78);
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
  // Lightweight tinted ribbon follows the canopy, purely cosmetic.
  const ribbon=new THREE.Mesh(new THREE.PlaneGeometry(.18,2.2),new THREE.MeshBasicMaterial({color:chuteStyle.accent,transparent:true,opacity:.55,side:THREE.DoubleSide,depthWrite:false}));ribbon.position.set(0,4.1,2.1);ribbon.rotation.x=Math.PI/3;chute.add(ribbon);
  const companion=new THREE.Group();
  if(look.pet!=='none'){
    const shell=mt(0x374a54,{metalness:.25,roughness:.45}),glow=mt(PETS.find(p=>p.id===look.pet)?.color||0x68d3c9,{emissive:PETS.find(p=>p.id===look.pet)?.color||0x68d3c9,emissiveIntensity:.45});
    const hull=new THREE.Mesh(avatarBox(.34,.15,.23,'oval'),shell);companion.add(hull);
    add(companion,.17,.035,.08,glow,0,0,-.11);for(const side of [-1,1]){const wing=new THREE.Mesh(new THREE.CylinderGeometry(.092,.092,.035,12),shell);wing.position.x=side*.17;companion.add(wing);}
    companion.position.set(.72,1.10,.25);m.add(companion);
  }
  companion.visible=false;
  m.userData = { ...body, gun, muzzle, flash,chute,companion,look,gunPaint,gunSecondary,gunAccent,skinWeapon:'ar' };
  poseArms(m);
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
  m.traverse(o=>{if(o.geometry&&!shared.has(o.geometry)&&!isOperatorGeometry(o.geometry))gs.add(o.geometry);if(o.material)ms.add(o.material);});
  gs.forEach(g=>g.dispose());ms.forEach(mat=>mat.dispose());m.userData.tactical?.skeleton?.dispose();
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
    applyTextile(model,this.textile);const tag = makeTag();
    model.add(tag.spr);
    model.visible = false;
    this.scene.add(model);
    const detail=[],meshes=[];model.traverse(o=>{if(o.isMesh){meshes.push(o);if(o.userData.lodDetail)detail.push(o);}});
    this.map.set(info.id, { info, model, tag, detail, meshes, far:false, buf: [], dead: false, deadAt: 0, phase: 0, flashUntil: 0, crouchK: 0, proneK: 0, slideK: 0, view: null, specHidden: false });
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
    if (!e||e.buf.length&&t<=e.buf.at(-1).t) return;
    if(e.buf.length&&Math.hypot(s.x-e.buf.at(-1).x,s.z-e.buf.at(-1).z)>8){e.buf.length=0;delete e.model.userData.locomotion;e.bodyYaw=undefined;}
    e.buf.push({ t, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, vx: s.vx, vz: s.vz, g:s.g, a: s.a, hp: s.hp, pr: s.pr, w: s.w, weaponKey:s.weaponKey,c: s.c, sl: s.sl, drop:s.drop, plane:s.plane, armed:s.armed, vehicle:s.vehicle, down:s.down, swim:s.swim,climb:s.climb,reload:s.reload });
    if (e.buf.length > 40) e.buf.shift();
  }
  pruneInterest(ids){for(const [id,e] of this.map)if(!ids.has(id)){e.buf.length=0;e.view=null;e.model.visible=false;e.stepPos=null;e.stepMeter=0;delete e.model.userData.locomotion;}}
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
  update(rt, dt, now, camera, map) {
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
      const level=camera?avatarLOD(Math.hypot(x-camera.x,z-camera.z),e.level||0):0,far=level===2;if(level!==e.level){e.level=level;e.poseTime=1;setOperatorLOD(m,level);for(const o of e.detail)o.visible=level===0;for(const o of e.meshes)o.castShadow=!far;}
      m.position.set(x, y, z);
      m.rotation.y = yaw;
      m.userData.chute.visible=!!a.drop&&!a.plane&&!!a.a;const pet=m.userData.companion;pet.visible=!far&&!!a.a&&!a.drop&&!a.plane&&!a.vehicle&&a.c!==2;pet.position.y=1.1+Math.sin(now*.004)*.08;
      const vx=a.vx+(c.vx-a.vx)*k,vz=a.vz+(c.vz-a.vz)*k,speed=Math.hypot(vx,vz),kk=1-Math.exp(-dt*14);
      const sprint=speed>6.2&&a.c===0;
      e.phase=(e.phase+speed*dt*(sprint?2.15:2.55))%(Math.PI*2);
      const bodyYaw=a.armed===false&&!a.drop&&speed>.25?Math.atan2(-a.vx,-a.vz):yaw;
      e.bodyYaw=e.bodyYaw===undefined?bodyYaw:e.bodyYaw+angleDiff(bodyYaw,e.bodyYaw)*kk;
      m.rotation.y=e.bodyYaw;
      e.crouchK+=((a.c===1?1:0)-e.crouchK)*kk;
      e.proneK+=((a.c===2?1:0)-e.proneK)*kk;
      e.slideK+=((a.sl>0?1:0)-e.slideK)*kk;
      const ck=e.crouchK,pk=e.proneK;
      e.poseTime=(e.poseTime||0)+dt;if(e.poseTime>=([0,1/30,1/15][level])){const poseDt=Math.min(.1,e.poseTime);e.poseTime=0;
      poseOperator(m,{phase:e.phase,speed,vx,vz,dt:poseDt,map,moveX:speed>.2?(a.vx*Math.cos(e.bodyYaw)-a.vz*Math.sin(e.bodyYaw))/speed:0,moveZ:speed>.2?(a.vx*Math.sin(e.bodyYaw)+a.vz*Math.cos(e.bodyYaw))/speed:0,swim:!!a.swim,climb:!!a.climb,crouch:ck,prone:pk,slide:e.slideK>.3?1:0,drop:!!a.drop,onGround:a.g!==0,sprint,aimYaw:a.armed===false?0:Math.max(-.8,Math.min(.8,angleDiff(yaw,e.bodyYaw))),reload:e.reloadK=(e.reloadK||0)+((a.reload?1:0)-(e.reloadK||0))*kk,lean:.35*e.slideK-(sprint?.13:0),aimPitch:pitch,time:now/1000,relaxed:a.armed===false});}
      m.userData.gun.visible=!a.drop&&a.armed!==false;const variant=a.weaponKey?[...a.weaponKey].reduce((n,c)=>n+c.charCodeAt(0),0):0;
      e.tag.spr.position.set(0, 2.15 - 0.45 * ck + (1.4 - 2.15) * pk, 1.5 * pk);
      setAvatarWeapon(m,WEAPON_ORDER[a.w]||'ar');
      const look = WEAPON_LOOK[a.w] || WEAPON_LOOK[0];
      m.userData.gun.scale.set(look.x*(1+(variant%3)*.06), look.y*(1+(variant%2)*.07), look.z*(.9+(variant%5)*.065));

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
        m.visible = !a.vehicle&&!a.plane&&(!a.pr || Math.floor(now / 90) % 2 === 0);
        if (e.tag.hp !== a.hp) drawTag(e.tag, e.info.name, a.hp, e.info.t);
      }
      if (e.specHidden) m.visible = false;
      if (e.flashUntil && now > e.flashUntil) { m.userData.flash.visible = false; e.flashUntil = 0; }
    }
  }
}
