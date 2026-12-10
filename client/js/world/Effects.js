import * as THREE from 'three';

export function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,200,120,0.9)');
  grad.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Bullet tracers, impact sparks / blood puffs and a short muzzle light.
export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.tracers = [];
    this.parts = [];
    this.tGeo = new THREE.BoxGeometry(0.012, 0.012, 1);
    this.tMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
    this.pGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    this.pMats = {
      spark: new THREE.MeshBasicMaterial({ color: 0xffc070 }),
      blood: new THREE.MeshBasicMaterial({ color: 0xaa1111 }),
    };
    this.glow = makeGlowTexture();
    this.blasts = [];
    this.light = new THREE.PointLight(0xffb060, 0, 9, 2);
    this.lightT = 0;
    scene.add(this.light);
  }

  tracer(from, to) {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    if (len < 0.5) return;
    const m = new THREE.Mesh(this.tGeo, this.tMat.clone());
    m.position.copy(from).add(to).multiplyScalar(0.5);
    m.scale.z = len;
    m.lookAt(to);
    this.scene.add(m);
    this.tracers.push({ m, life: 0.07 });
  }

  impact(pos, kind = 'spark') {
    const mat = this.pMats[kind] || this.pMats.spark;
    const n = kind === 'blood' ? 7 : 5;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.pGeo, mat);
      m.position.copy(pos);
      const v = new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3);
      this.scene.add(m);
      this.parts.push({ m, v, life: 0.45 });
    }
  }

  explosion(pos) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: 0xff9a3c, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    sp.position.copy(pos);
    sp.scale.setScalar(1.5);
    this.scene.add(sp);
    this.blasts.push({ sp, life: 0.4 });
    for (let i = 0; i < 4; i++) this.impact(pos, 'spark');
    this.light.position.copy(pos);
    this.light.intensity = 60;
    this.lightT = 0.18;
  }

  muzzleLight(pos) {
    this.light.position.copy(pos);
    this.light.intensity = 10;
    this.lightT = 0.05;
  }

  update(dt) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      t.m.material.opacity = Math.max(0, t.life / 0.07) * 0.9;
      if (t.life <= 0) {
        this.scene.remove(t.m);
        t.m.material.dispose();
        this.tracers.splice(i, 1);
      }
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      p.v.y -= 9 * dt;
      p.m.position.addScaledVector(p.v, dt);
      p.m.scale.setScalar(Math.max(0.01, p.life / 0.45));
      if (p.life <= 0) { this.scene.remove(p.m); this.parts.splice(i, 1); }
    }
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      b.life -= dt;
      b.sp.scale.setScalar(1.5 + (0.4 - b.life) * 14);
      b.sp.material.opacity = Math.max(0, b.life / 0.4);
      if (b.life <= 0) { this.scene.remove(b.sp); b.sp.material.dispose(); this.blasts.splice(i, 1); }
    }
    if (this.lightT > 0) {
      this.lightT -= dt;
      if (this.lightT <= 0) this.light.intensity = 0;
    }
  }
}
