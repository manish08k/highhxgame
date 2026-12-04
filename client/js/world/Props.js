import * as THREE from 'three';

// Visual models for map props (furniture, vehicles, barrels...). Colliders live in shared/map.js.
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
const mat = {
  fabric: M(0x35525c), cushion: M(0x3f6370), wood: M(0x5a3d26), woodDark: M(0x3d2a1b),
  metal: M(0x4a4f57, { metalness: 0.6, roughness: 0.5 }), black: M(0x101215, { roughness: 0.3, metalness: 0.4 }),
  barrelR: M(0x8a2f2a, { roughness: 0.55, metalness: 0.35 }), barrelG: M(0x3e5b3a, { roughness: 0.55, metalness: 0.35 }),
  ring: M(0x2a2d32, { metalness: 0.6 }), sand: M(0x8b7b5a), sand2: M(0x7a6b4c),
  carA: M(0x56613f, { roughness: 0.5, metalness: 0.3 }), carB: M(0x7a4a2e, { roughness: 0.5, metalness: 0.3 }),
  glass: M(0x0b1420, { roughness: 0.1, metalness: 0.8 }), tire: M(0x0d0e10, { roughness: 1 }),
  head: M(0xffe2a8, { emissive: 0xffd18a, emissiveIntensity: 1.6 }), tail: M(0xaa1111, { emissive: 0xaa0000, emissiveIntensity: 0.8 }),
};
const books = [0x8a2f2a, 0x2d4f7a, 0x3e5b3a, 0xa8672b, 0x6b4a8a, 0xc9c2a8].map((c) => M(c));

function box(parent, w, h, d, m, x, y, z) {
  const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  me.position.set(x, y, z);
  me.castShadow = true;
  me.receiveShadow = true;
  parent.add(me);
  return me;
}
function cyl(parent, r, h, m, x, y, z, rx = 0, rz = 0, seg = 16) {
  const me = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m);
  me.position.set(x, y, z);
  me.rotation.set(rx, 0, rz);
  me.castShadow = true;
  me.receiveShadow = true;
  parent.add(me);
  return me;
}

const builders = {
  couch(g) {
    box(g, 2.2, 0.32, 0.95, mat.fabric, 0, 0.26, 0);
    box(g, 1.0, 0.18, 0.7, mat.cushion, -0.5, 0.51, 0.1);
    box(g, 1.0, 0.18, 0.7, mat.cushion, 0.5, 0.51, 0.1);
    box(g, 2.2, 0.5, 0.25, mat.fabric, 0, 0.68, -0.35);
    box(g, 0.2, 0.32, 0.95, mat.fabric, -1.0, 0.56, 0);
    box(g, 0.2, 0.32, 0.95, mat.fabric, 1.0, 0.56, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.08, 0.1, 0.08, mat.woodDark, sx * 1.0, 0.05, sz * 0.4);
  },
  table(g) {
    box(g, 1.1, 0.06, 0.7, mat.wood, 0, 0.57, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.06, 0.54, 0.06, mat.woodDark, sx * 0.5, 0.27, sz * 0.3);
    box(g, 0.25, 0.04, 0.25, mat.metal, 0.2, 0.62, 0);
  },
  shelf(g, p) {
    for (const sx of [-1, 1]) box(g, 0.05, 2.0, 0.45, mat.woodDark, sx * 0.975, 1.0, 0);
    box(g, 2.0, 2.0, 0.03, mat.woodDark, 0, 1.0, -0.21);
    let seed = Math.abs(Math.floor(p.x * 7 + p.z * 13)) + 1;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    [0.04, 0.45, 0.85, 1.25, 1.65, 1.97].forEach((y, i) => {
      box(g, 1.9, 0.04, 0.42, mat.wood, 0, y, 0);
      if (i === 5) return;
      let x = -0.9;
      while (x < 0.8) {
        const w = 0.06 + rnd() * 0.08, h = 0.22 + rnd() * 0.14;
        box(g, w, h, 0.26, books[Math.floor(rnd() * books.length)], x + w / 2, y + 0.02 + h / 2, 0);
        x += w + 0.01;
      }
    });
  },
  barrel(g, p) {
    const m = (Math.floor(p.x + p.z) & 1) ? mat.barrelR : mat.barrelG;
    cyl(g, 0.4, 1.0, m, 0, 0.5, 0);
    for (const y of [0.25, 0.75]) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.02, 6, 20), mat.ring);
      t.rotation.x = Math.PI / 2; t.position.y = y; g.add(t);
    }
    cyl(g, 0.34, 0.03, mat.ring, 0, 1.0, 0);
  },
  sandbag(g) {
    for (let layer = 0; layer < 3; layer++) {
      const n = 4 - (layer === 2 ? 1 : 0);
      const off = layer === 1 ? 0.36 : 0;
      for (let i = 0; i < n; i++) {
        const x = -1.4 + i * 0.75 + off + (layer === 2 ? 0.4 : 0);
        if (Math.abs(x) > 1.45) continue;
        box(g, 0.72, 0.28, 0.7, (i + layer) & 1 ? mat.sand : mat.sand2, x, 0.14 + layer * 0.3, 0);
      }
    }
  },
  car(g, p) {
    const body = p.color ? mat.carB : mat.carA;
    box(g, 4.4, 0.65, 1.9, body, 0, 0.6, 0);
    box(g, 2.3, 0.55, 1.75, body, -0.2, 1.2, 0);
    box(g, 2.0, 0.32, 1.78, mat.glass, -0.2, 1.22, 0);
    box(g, 1.2, 0.05, 1.7, body, 1.5, 0.95, 0);
    for (const sx of [-1.4, 1.4]) for (const sz of [-0.95, 0.95]) cyl(g, 0.38, 0.25, mat.tire, sx, 0.38, sz, Math.PI / 2, 0, 14);
    for (const sz of [-0.65, 0.65]) { box(g, 0.05, 0.14, 0.3, mat.head, 2.2, 0.62, sz); box(g, 0.05, 0.14, 0.3, mat.tail, -2.2, 0.62, sz); }
    box(g, 4.45, 0.1, 1.95, mat.black, 0, 0.3, 0);
  },
  lamp(g) {
    cyl(g, 0.07, 4.5, mat.metal, 0, 2.25, 0, 0, 0, 8);
    box(g, 0.8, 0.06, 0.06, mat.metal, 0.35, 4.45, 0);
    box(g, 0.4, 0.1, 0.22, mat.head, 0.7, 4.38, 0);
  },
};

export function buildProp(scene, p) {
  const g = new THREE.Group();
  builders[p.type](g, p);
  g.position.set(p.x, 0, p.z);
  g.rotation.y = (p.rot * Math.PI) / 180;
  scene.add(g);
  return g;
}

// Health pack: floating medkit + ground ring. userData.box is toggled by server state.
export function buildHealthPack(scene, x, z) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.75, 0.03, 28),
    new THREE.MeshBasicMaterial({ color: 0x46c37b, transparent: true, opacity: 0.35 })
  );
  ring.position.y = 0.02;
  g.add(ring);
  const kit = new THREE.Group();
  const white = M(0xf2f2f2, { roughness: 0.4, emissive: 0x333333 });
  const red = M(0x2fcf6a, { emissive: 0x16a24a, emissiveIntensity: 1.2 });
  box(kit, 0.55, 0.38, 0.38, white, 0, 0, 0);
  box(kit, 0.34, 0.1, 0.4, red, 0, 0, 0);
  box(kit, 0.1, 0.3, 0.4, red, 0, 0, 0);
  kit.position.y = 0.9;
  g.add(kit);
  g.userData.box = kit;
  g.position.set(x, 0, z);
  scene.add(g);
  return g;
}
