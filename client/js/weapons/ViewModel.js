import * as THREE from 'three';
import { makeGlowTexture } from '../world/Effects.js';
import { WEAPONS } from '../../shared/weapons.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// First-person weapons rendered in their own scene/camera so they never clip into walls.
export class ViewModel {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
    this.scene.add(new THREE.HemisphereLight(0xc8d6ff, 0x2a2a30, 1.6));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
    sun.position.set(1.5, 2, 1);
    this.scene.add(sun);
    this.rig = new THREE.Group();
    this.scene.add(this.rig);
    this.gun = new THREE.Group();
    this.rig.add(this.gun);
    this.base = new THREE.Vector3(0.16, -0.17, -0.38);
    this.kick = 0; this.draw = 1; this.bobT = 0; this.swayX = 0; this.swayY = 0;
    this.sprintK = 0; this.reloadK = 0; this.flashT = 0; this.adsK = 0;
    this.adsBase = new THREE.Vector3(0, -0.12, -0.34);
    this.kickScale = 1;
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(), color: 0xffc070, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    this.flash.visible = false;
    this.models = {};
    this._build();
    this.setWeapon('ar');
  }

  _build() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x23262b, metalness: 0.8, roughness: 0.45 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.6, roughness: 0.5 });
    const tan = new THREE.MeshStandardMaterial({ color: 0x7d6b4a, roughness: 0.7, metalness: 0.1 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3d26, roughness: 0.6 });
    const glove = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (r, l) => new THREE.CylinderGeometry(r, r, l, 10);
    const part = (g, geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const me = new THREE.Mesh(geo, m);
      me.position.set(x, y, z);
      me.rotation.set(rx, ry, rz);
      g.add(me);
      return me;
    };
    const hands = (g, leftZ) => {
      part(g, box(0.055, 0.06, 0.1), glove, 0, -0.085, 0.1);
      part(g, box(0.07, 0.07, 0.5), glove, 0.07, -0.2, 0.38, -0.35, 0.1);
      part(g, box(0.065, 0.06, 0.11), glove, 0, -0.035, leftZ);
      part(g, box(0.07, 0.07, 0.55), glove, -0.12, -0.16, leftZ + 0.3, 0, -0.55);
    };
    const make = (muzzleZ) => {
      const group = new THREE.Group();
      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0.01, muzzleZ);
      group.add(muzzle);
      return { group, muzzle, mag: null };
    };

    // --- Assault rifle ---
    {
      const m = make(-0.84), g = m.group;
      part(g, box(0.055, 0.085, 0.4), metal, 0, 0, -0.08);
      part(g, box(0.062, 0.062, 0.22), tan, 0, -0.005, -0.38);
      part(g, cyl(0.011, 0.3), metal, 0, 0.01, -0.62, Math.PI / 2);
      part(g, cyl(0.017, 0.05), metal, 0, 0.01, -0.78, Math.PI / 2);
      part(g, box(0.045, 0.09, 0.22), tan, 0, -0.01, 0.22);
      m.mag = part(g, box(0.04, 0.15, 0.06), metal, 0, -0.11, -0.06, 0.2);
      part(g, box(0.04, 0.1, 0.05), metal, 0, -0.09, 0.08, -0.3);
      part(g, box(0.04, 0.05, 0.1), metal, 0, 0.075, -0.1);
      part(g, box(0.012, 0.04, 0.012), metal, 0, 0.05, -0.5);
      hands(g, -0.4);
      this.models.ar = m;
    }
    // --- SMG ---
    {
      const m = make(-0.62), g = m.group;
      part(g, box(0.05, 0.08, 0.32), metal, 0, 0, -0.02);
      part(g, box(0.052, 0.05, 0.14), dark, 0, -0.005, -0.24);
      part(g, cyl(0.02, 0.22), dark, 0, 0.005, -0.46, Math.PI / 2);
      m.mag = part(g, box(0.034, 0.2, 0.05), metal, 0, -0.14, -0.02, 0.05);
      part(g, box(0.04, 0.09, 0.05), metal, 0, -0.085, 0.1, -0.25);
      part(g, box(0.03, 0.09, 0.03), metal, 0, -0.08, -0.2);
      part(g, box(0.03, 0.05, 0.12), dark, 0, 0, 0.24);
      part(g, box(0.035, 0.04, 0.08), dark, 0, 0.06, -0.06);
      hands(g, -0.22);
      this.models.smg = m;
    }
    // --- Shotgun ---
    {
      const m = make(-0.9), g = m.group;
      part(g, box(0.06, 0.09, 0.3), metal, 0, 0, 0);
      part(g, cyl(0.014, 0.75), metal, -0.016, 0.02, -0.52, Math.PI / 2);
      part(g, cyl(0.014, 0.75), metal, 0.016, 0.02, -0.52, Math.PI / 2);
      part(g, cyl(0.012, 0.6), dark, 0, -0.02, -0.46, Math.PI / 2);
      m.mag = part(g, box(0.075, 0.06, 0.2), wood, 0, -0.04, -0.4);
      part(g, box(0.05, 0.1, 0.3), wood, 0, -0.02, 0.26, 0.1);
      part(g, box(0.04, 0.1, 0.05), wood, 0, -0.085, 0.1, -0.3);
      part(g, box(0.012, 0.03, 0.012), metal, 0, 0.045, -0.88);
      hands(g, -0.4);
      this.models.sg = m;
    }
    // --- Sniper ---
    {
      const m = make(-1.12), g = m.group;
      const glass = new THREE.MeshStandardMaterial({ color: 0x0a1a2a, metalness: 0.9, roughness: 0.1 });
      part(g, box(0.055, 0.085, 0.45), dark, 0, 0, -0.05);
      part(g, cyl(0.014, 1.0), metal, 0, 0.012, -0.72, Math.PI / 2);
      part(g, cyl(0.022, 0.12), metal, 0, 0.012, -1.1, Math.PI / 2);
      part(g, box(0.05, 0.1, 0.36), wood, 0, -0.015, 0.3, 0.08);
      part(g, box(0.04, 0.1, 0.05), wood, 0, -0.09, 0.1, -0.3);
      m.mag = part(g, box(0.035, 0.08, 0.07), metal, 0, -0.07, -0.05);
      part(g, cyl(0.032, 0.34), dark, 0, 0.09, -0.12, Math.PI / 2);        // scope tube
      part(g, cyl(0.04, 0.05), dark, 0, 0.09, -0.3, Math.PI / 2);          // objective
      part(g, cyl(0.036, 0.03), glass, 0, 0.09, -0.32, Math.PI / 2);
      part(g, box(0.02, 0.03, 0.02), metal, 0, 0.055, -0.06);              // mounts
      part(g, box(0.02, 0.03, 0.02), metal, 0, 0.055, -0.22);
      part(g, cyl(0.008, 0.07), metal, 0.055, 0.0, 0.0, 0, 0, Math.PI / 2); // bolt handle
      hands(g, -0.42);
      this.models.sn = m;
    }
    for (const m of Object.values(this.models)) { m.group.visible = false; this.gun.add(m.group); }
  }

  setWeapon(id) {
    for (const [k, m] of Object.entries(this.models)) m.group.visible = k === id;
    this.cur = this.models[id];
    this.muzzle = this.cur.muzzle;
    this.muzzle.add(this.flash);
    this.flash.visible = false;
    this.kickScale = WEAPONS[id].vmKick;
    this.draw = 0;
  }

  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  drawIn() { this.draw = 0; this.kick = 0; }
  shoot() {
    this.kick = Math.min(this.kick + this.kickScale, 2.4 * this.kickScale);
    this.flashT = 0.05;
    this.flash.material.rotation = Math.random() * Math.PI;
    this.flash.scale.setScalar((0.2 + Math.random() * 0.14) * (this.kickScale > 1.5 ? 1.8 : 1));
    this.flash.visible = true;
  }
  muzzleToWorld(cam, out) {
    this.rig.updateMatrixWorld(true);
    this.muzzle.getWorldPosition(out);
    return out.applyMatrix4(cam.matrixWorld);
  }

  update(dt, p) {
    const k = (r) => Math.min(1, dt * r);
    this.kick += (0 - this.kick) * k(14);
    this.draw += (1 - this.draw) * k(7);
    const moving = p.speed > 0.5 && p.onGround;
    const amt = moving ? Math.min(1, p.speed / 5) : 0;
    this.bobT += dt * (p.sprint ? 13 : 9) * amt;
    const bobX = Math.sin(this.bobT) * 0.008 * amt * (p.sprint ? 1.6 : 1);
    const bobY = Math.cos(this.bobT * 2) * 0.006 * amt;
    this.swayX += (clamp(-p.mdx * 0.0004, -0.04, 0.04) - this.swayX) * k(8);
    this.swayY += (clamp(p.mdy * 0.0004, -0.04, 0.04) - this.swayY) * k(8);
    this.sprintK += ((p.sprint && moving ? 1 : 0) - this.sprintK) * k(8);
    const rl = p.reloading ? Math.sin(clamp(p.reloadT, 0, 1) * Math.PI) : 0;
    this.reloadK += (rl - this.reloadK) * k(14);

    this.adsK += ((p.ads ? 1 : 0) - this.adsK) * k(14);
    const a = this.adsK, na = 1 - a * 0.85; // less bob/sway while aiming
    this.gun.position.set(
      (this.base.x + (this.adsBase.x - this.base.x) * a) + (bobX + this.swayX) * na + this.sprintK * 0.05,
      (this.base.y + (this.adsBase.y - this.base.y) * a) + (bobY + this.swayY) * na - (1 - this.draw) * 0.5 - this.reloadK * 0.12 - this.sprintK * 0.05,
      (this.base.z + (this.adsBase.z - this.base.z) * a) + this.kick * 0.05 * na
    );
    this.gun.rotation.set(
      this.kick * 0.05 - this.sprintK * 0.25 - this.reloadK * 0.5,
      this.sprintK * 0.5,
      this.reloadK * 0.4
    );
    if (this.cur.mag) this.cur.mag.position.y = (this.cur.mag.userData.y0 ??= this.cur.mag.position.y) - this.reloadK * 0.1;

    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.visible = false; }
  }
}
