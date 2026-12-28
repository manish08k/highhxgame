import {compatibleSky} from './CompatibleSky.js';
import * as THREE from 'three';
import { buildIslandWorld } from './IslandWorld.js';
import { buildProp, buildHealthPack } from './Props.js';

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function noise(g, w, base, amt) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, w);
  const img = g.getImageData(0, 0, w, w);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * amt;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

function makeTextures() {
  const concrete = (base) => canvasTex(256, (g, w) => {
    noise(g, w, base, 34);
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 2;
    g.strokeRect(1, 1, w - 2, w - 2);
    g.beginPath(); g.moveTo(0, w / 2); g.lineTo(w, w / 2); g.stroke();
  });
  const ground = canvasTex(256, (g, w) => {
    noise(g, w, '#4a4d4f', 30);
    g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 2;
    g.strokeRect(1, 1, w - 2, w - 2);
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.beginPath();
    g.moveTo(30, 40); g.lineTo(90, 80); g.lineTo(120, 150); g.moveTo(200, 20); g.lineTo(170, 110); g.stroke();
  });
  const crate = canvasTex(256, (g, w) => {
    noise(g, w, '#6b5a3a', 36);
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, w - 8);
    g.lineWidth = 3;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, (i * w) / 4); g.lineTo(w, (i * w) / 4); g.stroke(); }
    g.lineWidth = 6; g.beginPath(); g.moveTo(8, 8); g.lineTo(w - 8, w - 8); g.moveTo(w - 8, 8); g.lineTo(8, w - 8); g.stroke();
  });
  const container = (base, dark) => canvasTex(256, (g, w) => {
    g.fillStyle = base; g.fillRect(0, 0, w, w);
    for (let x = 0; x < w; x += 16) { g.fillStyle = dark; g.fillRect(x, 0, 6, w); }
    noise2(g, w);
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, w - 6);
  });
  const boundary = canvasTex(256, (g, w) => {
    noise(g, w, '#272d34', 24);
    g.fillStyle = '#d9a91c';
    for (let x = -w; x < w * 2; x += 48) {
      g.save(); g.translate(x, w - 40); g.rotate(-0.6);
      g.fillRect(0, 0, 22, 120); g.restore();
    }
    g.fillStyle = 'rgba(20,24,28,.85)'; g.fillRect(0, 0, w, w - 44);
    noise2(g, w);
  });
  return {
    wall: concrete('#8a8f96'),
    pillar: concrete('#6e737a'),
    roof: concrete('#2f343b'),
    ground, crate, boundary,
    containers: [
      container('#8a2f2a', '#6e231f'), container('#2d4f7a', '#233e60'),
      container('#3e5b3a', '#2f462d'), container('#a8672b', '#85501f'),
    ],
  };
}
function noise2(g, w) {
  const img = g.getImageData(0, 0, w, w);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

// BoxGeometry face order: +x, -x, +y, -y, +z, -z (4 verts each)
function scaleUV(geo, w, h, d, tile) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
    }
  }
  uv.needsUpdate = true;
}

export function buildWorld(scene, map, quality,backend='webgl',textureKit={}) {
  if(map.big)return buildIslandWorld(scene,map,quality,backend,textureKit);
  const root = new THREE.Group();
  scene.add(root);
  const tex = makeTextures();
  const mat = (map, rough = 0.9) => new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: 0.05 });
  const mats = {
    wall: mat(tex.wall), pillar: mat(tex.pillar), roof: mat(tex.roof), crate: mat(tex.crate),
    boundary: mat(tex.boundary), containers: tex.containers.map((t) => mat(t, 0.6)),
  };

  scene.fog = new THREE.Fog(0x6f8094, 40, 170);

  // Sky dome
  const sky = backend==='webgpu'?compatibleSky(350,0x1b2736,0x7d8fa3):new THREE.Mesh(
    new THREE.SphereGeometry(350, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x1b2736) }, hor: { value: new THREE.Color(0x7d8fa3) } },
      vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vP; uniform vec3 top; uniform vec3 hor; void main(){ float h=normalize(vP).y; float t=pow(clamp(h,0.0,1.0),0.55); gl_FragColor=vec4(mix(hor,top,t),1.0);\n#include <colorspace_fragment>\n}',
    })
  );
  root.add(sky);

  // Lights
  root.add(new THREE.HemisphereLight(0xaabbd6, 0x2a2a30, 1.1));
  const sun = new THREE.DirectionalLight(0xdfe8ff, 2.4);
  sun.position.set(-30, 50, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -58; sc.right = 58; sc.top = 58; sc.bottom = -58; sc.near = 1; sc.far = 140;
  sun.shadow.bias = -0.0006;
  root.add(sun);

  // Ground
  tex.ground.repeat.set((map.half * 2) / 4, (map.half * 2) / 4);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(map.half * 2 + 2, map.half * 2 + 2), new THREE.MeshStandardMaterial({ map: tex.ground, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: 0x20262c, roughness: 1 }));
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.02;
  root.add(outer);

  // Colliders -> meshes
  map.colliders.forEach((b, i) => {
    if (b.type === 'prop') return; // drawn by Props.js
    const w = b.maxX - b.minX, h = b.maxY - b.minY, d = b.maxZ - b.minZ;
    const geo = new THREE.BoxGeometry(w, h, d);
    scaleUV(geo, w, h, d, 3);
    const material = b.type === 'container' ? mats.containers[i % mats.containers.length] : mats[b.type] || mats.wall;
    const m = new THREE.Mesh(geo, material);
    m.position.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
    m.castShadow = b.type !== 'boundary';
    m.receiveShadow = true;
    root.add(m);
  });

  map.props.forEach((pr) => buildProp(root, pr));
  const packs = map.packs.map(([x, z]) => buildHealthPack(root, x, z));

  const dispose = () => {
    scene.remove(root);
    root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { for (const m of [].concat(o.material)) { if (m.map) m.map.dispose(); m.dispose(); } }
    });
  };
  return { root, sky, sun, packs, dispose };
}
