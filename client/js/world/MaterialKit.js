import * as THREE from 'three';
import { seeded } from '../../shared/island.js';
const cache=new Map();
// Original procedural patterns, shared between the locker and all visible players.
export function patternTexture(pattern) {
  if(cache.has(pattern))return cache.get(pattern);
  const c=document.createElement('canvas');c.width=c.height=128;
  const g=c.getContext('2d'),r=seeded(3021);
  g.fillStyle='#b5b5b5';g.fillRect(0,0,128,128);
  if(pattern==='camo'||pattern==='softcamo'){
    for(let i=0;i<58;i++){
      g.fillStyle=(pattern==='softcamo'?['#999999','#c5c5c5','#ababab','#d2d2d2']:['#737373','#d7d7d7','#929292','#eeeeee'])[i%4];
      const x=r()*128,y=r()*128,rx=7+r()*25,ry=5+r()*16;
      for(const dx of [-128,0,128])for(const dy of [-128,0,128]){g.beginPath();g.ellipse(x+dx,y+dy,rx,ry,r()*3,0,Math.PI*2);g.fill();}
    }
  }else if(pattern==='textile'){g.fillStyle='#c0c0c0';g.fillRect(0,0,128,128);for(let y=0;y<128;y+=4){g.fillStyle=y%8?'#b6b6b6':'#cacaca';g.fillRect(0,y,128,1);}for(let x=0;x<128;x+=4){g.fillStyle='#bdbdbd';g.fillRect(x,0,1,128);}}else if(pattern==='fracture'){
    for(let j=-3;j<10;j++)for(let i=-3;i<10;i++){
      g.fillStyle=['#777777','#c5c5c5','#ededed','#9c9c9c'][Math.floor(r()*4)];const x=i*20,y=j*20;g.beginPath();g.moveTo(x,y);g.lineTo(x+20,y+8);g.lineTo(x+7,y+26);g.closePath();g.fill();
    }
  }else if(pattern==='circuit'){
    g.fillStyle='#bbbbbb';g.fillRect(0,0,128,128);g.lineWidth=2;
    for(let k=0;k<8;k++){const y=k*16+8;g.strokeStyle=k%2?'#eeeeee':'#707070';g.beginPath();g.moveTo(0,y);g.lineTo(36,y);g.lineTo(51,y-7);g.lineTo(91,y-7);g.lineTo(106,y);g.lineTo(128,y);g.stroke();}
  }else if(pattern==='carbon'){
    for(let y=0;y<128;y+=8)for(let x=0;x<128;x+=8){g.fillStyle=(x/8+y/8)%2?'#bdbdbd':'#929292';g.fillRect(x,y,8,8);g.fillStyle='#dedede';g.fillRect(x,y,8,1);}
  }
  const im=g.getImageData(0,0,128,128);
  for(let i=0;i<im.data.length;i+=4){const v=(r()-.5)*(pattern==='brushed'?28:8);for(let j=0;j<3;j++)im.data[i+j]+=v;}
  g.putImageData(im,0,0);
  const t=new THREE.CanvasTexture(c);t.name="hx:"+pattern;t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;cache.set(pattern,t);
  return t;
}
export function material(color,pattern=null,opts={}) {
  return new THREE.MeshStandardMaterial({color,map:pattern?patternTexture(pattern):null,roughness:.65,metalness:.08,...opts});
}
export function paintGun(mat,skin,role='primary') {
  const color=skin[role]??skin.primary;
  mat.color.setHex(color);mat.map=role==='primary'?patternTexture(skin.pattern):null;
  // Diffuse paint and a subtle bounced-light floor prevent metallic guns becoming silhouettes.
  mat.metalness=role==='accent'?.35:.18;mat.roughness=role==='accent'?.39:.55;
  mat.emissive.setHex(color);mat.emissiveIntensity=.10;
  mat.needsUpdate=true;
}
export function gunMaterial(skin,role='primary') {
  const m=material(skin[role]??skin.primary);paintGun(m,skin,role);return m;
}
// Rounded bevels keep the existing artistic proportions while catching light on edges.
export function beveledBox(w,h,d,r=Math.min(w,h,d)*.16) {
  const geo=new THREE.BoxGeometry(w,h,d,4,4,4),p=geo.attributes.position;
  const v=new THREE.Vector3(),base=new THREE.Vector3(),half=new THREE.Vector3(w/2-r,h/2-r,d/2-r);
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);base.set(THREE.MathUtils.clamp(v.x,-half.x,half.x),THREE.MathUtils.clamp(v.y,-half.y,half.y),THREE.MathUtils.clamp(v.z,-half.z,half.z));
    v.sub(base).normalize().multiplyScalar(r).add(base);p.setXYZ(i,v.x,v.y,v.z);
  }
  geo.computeVertexNormals();return geo;
}
