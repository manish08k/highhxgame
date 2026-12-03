import * as THREE from 'three';
import { makeGlowTexture } from '../world/Effects.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// First-person rifle rendered in its own scene/camera so it never clips into walls.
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
    this.sprintK = 0; this.reloadK = 0; this.flashT = 0;
    this._build();
  }

  _build() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x23262b, metalness: 0.8, roughness: 0.45 });
    const tan = new THREE.MeshStandardMaterial({ color: 0x7d6b4a, roughness: 0.7, metalness: 0.1 });
    const glove = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
    const part = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = this.gun) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      parent.add(m);
      return m;
    };
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    part(box(0.055, 0.085, 0.4), metal, 0, 0, -0.08);                 // receiver
    part(box(0.062, 0.062, 0.22), tan, 0, -0.005, -0.38);              // handguard
    part(new THREE.CylinderGeometry(0.011, 0.011, 0.3, 10), metal, 0, 0.01, -0.62, Math.PI / 2);
    part(new THREE.CylinderGeometry(0.017, 0.017, 0.05, 10), metal, 0, 0.01, -0.78, Math.PI / 2);
    part(box(0.045, 0.09, 0.22), tan, 0, -0.01, 0.22);                 // stock
    this.mag = part(box(0.04, 0.15, 0.06), metal, 0, -0.11, -0.06, 0.2);
    part(box(0.04, 0.1, 0.05), metal, 0, -0.09, 0.08, -0.3);           // grip
    part(box(0.04, 0.05, 0.1), metal, 0, 0.075, -0.1);                 // optic
    part(box(0.012, 0.04, 0.012), metal, 0, 0.05, -0.5);               // front sight
    part(box(0.055, 0.06, 0.1), glove, 0, -0.085, 0.1);                // right hand
    part(box(0.07, 0.07, 0.5), glove, 0.07, -0.2, 0.38, -0.35, 0.1);   // right forearm
    part(box(0.065, 0.06, 0.11), glove, 0, -0.035, -0.4);              // left hand
    part(box(0.07, 0.07, 0.55), glove, -0.12, -0.16, -0.1, 0, -0.55);  // left forearm
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.01, -0.84);
    this.gun.add(this.muzzle);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(), color: 0xffc070, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    this.flash.scale.setScalar(0.28);
    this.flash.visible = false;
    this.muzzle.add(this.flash);
  }

  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  drawIn() { this.draw = 0; this.kick = 0; }
  shoot() {
    this.kick = Math.min(this.kick + 1, 2.2);
    this.flashT = 0.05;
    this.flash.material.rotation = Math.random() * Math.PI;
    this.flash.scale.setScalar(0.2 + Math.random() * 0.14);
  }
  muzzleToWorld(cam, out) {
    this.rig.updateMatrixWorld(true);
    this.muzzle.getWorldPosition(out);
    return out.applyMatrix4(cam.matrixWorld);
  }

  update(dt, p) {
    const k = (r) => Math.min(1, dt * r);
    this.kick += (0 - this.kick) * k(14);
    this.draw += (1 - this.draw) * k(5);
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

    this.gun.position.set(
      this.base.x + bobX + this.swayX + this.sprintK * 0.05,
      this.base.y + bobY + this.swayY - (1 - this.draw) * 0.5 - this.reloadK * 0.12 - this.sprintK * 0.05,
      this.base.z + this.kick * 0.05
    );
    this.gun.rotation.set(
      this.kick * 0.06 - this.sprintK * 0.25 - this.reloadK * 0.5,
      this.sprintK * 0.5,
      this.reloadK * 0.4
    );
    this.mag.position.y = -0.11 - this.reloadK * 0.1;

    if (this.flashT > 0) { this.flashT -= dt; this.flash.visible = this.flashT > 0; }
  }
}
