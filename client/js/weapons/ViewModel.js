import * as THREE from 'three';
import { makeGlowTexture } from '../world/Effects.js';
import { ARSENAL_IDS } from '../../shared/expansion.js';
import { WEAPONS } from '../../shared/weapons.js';
import { gunSkin, normalizeCosmetics, outfit } from '../../shared/cosmetics.js';
import { beveledBox, paintGun, patternTexture } from '../world/MaterialKit.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// First-person weapons rendered in their own scene/camera so they never clip into walls.
export class ViewModel {
  constructor(cosmetics) {
    this.cosmetics=normalizeCosmetics(cosmetics);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
    this.scene.add(new THREE.HemisphereLight(0xc8d6ff, 0x2a2a30, 1.6));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
    sun.position.set(1.5, 2, 1);
    this.scene.add(sun);
    const fill=new THREE.DirectionalLight(0xbcd8ff,2.2);fill.position.set(-2,1,2);this.scene.add(fill);
    const rim=new THREE.DirectionalLight(0xffd4a2,1.2);rim.position.set(2,.2,-2);this.scene.add(rim);
    this.rig = new THREE.Group();
    this.scene.add(this.rig);
    this.gun = new THREE.Group();
    this.rig.add(this.gun);
    this.base = new THREE.Vector3(0.15, -0.16, -0.43);
    this.kick = 0; this.draw = 1; this.bobT = 0; this.swayX = 0; this.swayY = 0;
    this.sprintK = 0; this.reloadK = 0; this.flashT = 0; this.adsK = 0;
    this.adsBase = new THREE.Vector3(0, -0.12, -0.34);
    this.kickScale = 1;this.inspectT=0;
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(), color: 0xffc070, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    this.flash.visible = false;
    this.models = {};
    this._build();
    this.setCosmetics(this.cosmetics);
    this.setWeapon('ar');
  }

  _build() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x23262b, metalness: 0.8, roughness: 0.45 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.6, roughness: 0.5 });
    const tan = new THREE.MeshStandardMaterial({ color: 0x7d6b4a, roughness: 0.7, metalness: 0.1 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3d26, roughness: 0.6 });
    const glove = new THREE.MeshStandardMaterial({ color: 0x40464a, roughness: 0.9,emissive:0x252a2b,emissiveIntensity:.15 });
    const sleeve = new THREE.MeshStandardMaterial({color:0x63704b,roughness:.9});
    const silver=new THREE.MeshStandardMaterial({color:0x9aa8ac,roughness:.5,metalness:.2,emissive:0x424a50,emissiveIntensity:.12});
    const lens=new THREE.MeshStandardMaterial({color:0x2e9da3,roughness:.18,metalness:.1,emissive:0x1e7983,emissiveIntensity:.4});
    const box = (w, h, d) => beveledBox(w,h,d);
    const cyl = (r, l) => new THREE.CylinderGeometry(r, r, l, 16);
    const part = (g, geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const me = new THREE.Mesh(geo, m);
      me.position.set(x, y, z);
      me.rotation.set(rx, ry, rz);
      g.add(me);
      return me;
    };
    const hands = (g, leftZ) => {
      const hand=(geo,mat,...args)=>{const mesh=part(g,geo,mat,...args);mesh.userData.hand=true;return mesh;};
      hand(box(.062,.068,.105),glove,0,-.085,.1);
      hand(box(.079,.088,.5),sleeve,.07,-.2,.38,-.35,.1);
      hand(box(.07,.068,.12),glove,0,-.035,leftZ);
      hand(box(.083,.09,.55),sleeve,-.12,-.16,leftZ+.3,0,-.55);
      for(let j=0;j<4;j++) hand(box(.012,.035,.057),glove,-.026+j*.017,-.056,leftZ-.03);
      hand(box(.076,.014,.07),silver,0,-.051,.11);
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
      part(g, box(0.062, 0.062, 0.22), metal, 0, -0.005, -0.38);
      for(let j=0;j<6;j++){part(g,box(.066,.007,.012),dark,0,.029,-.48+j*.033);part(g,box(.067,.007,.012),dark,0,-.035,-.48+j*.033);}
      part(g, cyl(0.011, 0.3), dark, 0, 0.01, -0.62, Math.PI / 2);
      part(g, cyl(0.017, 0.05), dark, 0, 0.01, -0.78, Math.PI / 2);
      part(g, box(.035,.04,.22),dark,0,.009,.22);
      part(g,box(.048,.095,.025),dark,0,-.016,.345);
      part(g,box(.025,.025,.18),dark,0,-.045,.24,-.26);
      part(g,box(.05,.012,.07),tan,0,.034,.305);
      m.mag = part(g, box(0.04, 0.15, 0.06), dark, 0, -0.11, -0.06, 0.2);
      part(g, box(0.04, 0.1, 0.05), dark, 0, -0.09, 0.08, -0.3);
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
      m.mag = part(g, box(0.034, 0.2, 0.05), dark, 0, -0.14, -0.02, 0.05);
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
      part(g, box(0.05, 0.1, 0.3), dark, 0, -0.02, 0.26, 0.1);
      part(g, box(0.04, 0.1, 0.05), dark, 0, -0.085, 0.1, -0.3);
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
      part(g, box(0.05, 0.1, 0.36), dark, 0, -0.015, 0.3, 0.08);
      part(g, box(0.04, 0.1, 0.05), dark, 0, -0.09, 0.1, -0.3);
      m.mag = part(g, box(0.035, 0.08, 0.07), metal, 0, -0.07, -0.05);
      part(g, cyl(0.032, 0.34), dark, 0, 0.09, -0.12, Math.PI / 2);        // scope tube
      part(g, cyl(0.04, 0.05), dark, 0, 0.09, -0.3, Math.PI / 2);          // objective
      part(g, cyl(0.036, 0.03), glass, 0, 0.09, -0.32, Math.PI / 2);
      part(g, box(0.02, 0.03, 0.02), metal, 0, 0.055, -0.06);              // mounts
      part(g, box(0.02, 0.03, 0.02), metal, 0, 0.055, -0.22);
      m.bolt=part(g, cyl(0.008, 0.07), metal, 0.055, 0.0, 0.0, 0, 0, Math.PI / 2); // bolt handle
      hands(g, -0.42);
      this.models.sn = m;
    }
    for (const [id,m] of Object.entries(this.models)) {
      const g=m.group, length={ar:.38,smg:.29,sg:.30,sn:.42}[id];
      // Visual-only rails, inset panels, fasteners and contrasting trim on the fictional models.
      for(const side of [-1,1]){
        part(g,box(.007,.045,length*.64),metal,side*.031,.005,-.058);
        part(g,box(.008,.006,length*.63),tan,side*.035,.026,-.058);
        for(let j=0;j<5;j++)part(g,box(.006,.029,.013),dark,side*.035,.005,-length*.35+j*.042);
        for(const z of [-length*.34,length*.22])part(g,cyl(.007,.008),silver,side*.037,-.018,z,0,0,Math.PI/2);
      }
      for(let j=0;j<7;j++)part(g,box(.045,.009,.012),dark,0,.05,-.16+j*.023);
      // Compact angular trigger guard, magazine seams, contrast controls and textured grip.
      part(g,box(.038,.012,.086),dark,0,-.116,.028);
      part(g,box(.034,.055,.012),dark,0,-.088,-.014);
      part(g,box(.012,.043,.014),dark,0,-.076,.032,-.30);
      part(g,box(.018,.022,.036),tan,.032,-.018,.09);
      if(m.mag){for(let j=0;j<3;j++)part(m.mag,box(.042,.006,.04),dark,0,-.042+j*.024,0);}

      if(id==='smg'||id==='ar'){
        part(g,box(.052,.022,.067),dark,0,.064,-.05);
        part(g,box(.047,.045,.016),dark,0,.087,-.073);
        part(g,box(.028,.023,.008),lens,0,.09,-.063);
      }
      // Each weapon owns paint materials so individual selections cannot affect other guns.
      const paints={};
      g.traverse(o=>{if(!o.isMesh)return;const src=o.material;
        if(src===glove||src===silver||src===lens)return;
        const role=src===sleeve?'sleeve':src===metal?'primary':src===dark?'secondary':src===tan||src===wood?'accent':null;
        if(!role)return;
        if(!paints[role])paints[role]=src.clone();
        o.material=paints[role];o.userData.paintRole=role;
      });
      m.mods={
        optic:part(g,box(.048,.035,.10),silver,0,.115,-.09),
        handling:part(g,box(.038,.072,.05),dark,0,-.08,-.30),
        stability:part(g,box(.052,.030,.075),silver,0,.012,m.muzzle.position.z+.05),
        reload:part(g,box(.045,.022,.055),silver,0,-.161,-.04)
      };
      for(const [slot,mod] of Object.entries(m.mods)){mod.visible=false;mod.name='attachment-'+slot;}
      m.paints=paints;m.group.visible=false;this.gun.add(m.group);
    }
  }

  setCosmetics(raw) {
    this.cosmetics=normalizeCosmetics(raw);
    const suit=outfit(this.cosmetics.outfit);
    for(const [id,m] of Object.entries(this.models)){
      const skin=gunSkin(this.cosmetics.guns[id]);
      for(const role of ['primary','secondary','accent'])if(m.paints[role])paintGun(m.paints[role],skin,role);
      if(m.paints.sleeve){m.paints.sleeve.color.setHex(suit.cloth);m.paints.sleeve.map=patternTexture(suit.pattern);m.paints.sleeve.needsUpdate=true;}
    }
  }

  setWeapon(id,key) {
    for (const [k, m] of Object.entries(this.models)) m.group.visible = k === id;
    this.cur = this.models[id];
    // Distinct fictional variant silhouettes and trim using the existing optimized family rig.
    const i=ARSENAL_IDS.indexOf(key),m=this.cur;
    if(m.variantKey!==key){m.variantKey=key;if(m.variantDetail){m.group.remove(m.variantDetail);m.variantDetail.geometry.dispose();}
      if(i>=0){const shape=new THREE.Mesh(beveledBox(.055+(i%3)*.012,.038+(i%2)*.019,.12+(i%5)*.025),m.paints.accent||m.paints.primary);shape.position.set(0,.065,-.12-(i%4)*.022);m.group.add(shape);m.variantDetail=shape;}else m.variantDetail=null;
    }
    this.muzzle = this.cur.muzzle;
    this.muzzle.add(this.flash);
    this.flash.visible = false;
    this.kickScale = WEAPONS[id].vmKick;
    this.draw = 0;this.inspectT=0;
  }

  setAttachments(a={}){if(!this.cur)return;for(const [slot,m] of Object.entries(this.cur.mods))m.visible=!!a?.[slot];}
  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  drawIn() { this.draw = 0; this.kick = 0; }
  inspect(){this.inspectT=2.1;}
  shoot() {
    this.inspectT=0;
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
    if(p.ads||p.sprint||p.reloading)this.inspectT=0;
    if(this.inspectT>0){this.inspectT=Math.max(0,this.inspectT-dt);const a=Math.sin(Math.PI*this.inspectT/2.1);this.gun.rotation.y-=a*1.1;this.gun.rotation.z+=a*.32;this.gun.position.x-=a*.13;this.gun.position.y+=a*.055;}
    const t=p.reloading?clamp(p.reloadT,0,1):0,m=this.cur,id=Object.keys(this.models).find(id=>this.models[id]===m);
    const pulse=(start,end)=>t>start&&t<end?Math.sin(Math.PI*(t-start)/(end-start)):0;
    if(m.mag){const rest=m.mag.userData.rest||=(m.mag.position.clone());m.mag.position.copy(rest);
      if(id==='sg'){m.mag.position.z+=.11*(pulse(.05,.28)+pulse(.68,.98));this.gun.rotation.z+=.22*pulse(.22,.7);}
      else if(id==='sn'){m.mag.position.y-=.07*pulse(.18,.67);}
      else {m.mag.position.y-=(id==='ar'?.18:.23)*pulse(.12,.82);m.mag.position.x-=.045*pulse(.18,.65);}
    }
    if(m.bolt){const base=m.bolt.userData.rest||=m.bolt.position.clone();m.bolt.position.z=base.z+.11*pulse(.68,.98);}


    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.visible = false; }
  }
}
