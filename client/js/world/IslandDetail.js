import * as THREE from 'three';
import { seeded, roadDistance } from '../../shared/island.js';
import { groundAt } from '../../shared/maps.js';

// Seamless, original procedural detail maps; no third-party assets or network requests.
export function surfaceTexture(kind='grass') {
  const n=512,c=document.createElement('canvas');c.width=c.height=n;
  const g=c.getContext('2d'),rng=seeded(3121),im=g.createImageData(n,n);
  const lattice=Array.from({length:32*32},()=>rng());
  const smooth=t=>t*t*(3-2*t);
  function noise(x,y){const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j);
    const a=lattice[(j&31)*32+(i&31)],b=lattice[(j&31)*32+((i+1)&31)],d=lattice[((j+1)&31)*32+(i&31)],e=lattice[((j+1)&31)*32+((i+1)&31)];return (a+(b-a)*u)*(1-v)+(d+(e-d)*u)*v;}
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const a=noise(x/16,y/16),b=noise(x/64,y/64),micro=rng(),i=(y*n+x)*4;
    let v=192+31*a+17*b+25*(micro-.5);
    if(kind==='asphalt')v=168+38*a+55*(micro-.5);
    if(kind==='water')v=128+55*Math.sin(x*Math.PI/32+2*Math.sin(y*Math.PI/64))+38*Math.cos(y*Math.PI/32+Math.sin(x*Math.PI/64));
    im.data[i]=im.data[i+1]=im.data[i+2]=v;im.data[i+3]=255;
  }
  g.putImageData(im,0,0);
  if(kind==='grass'){
    for(let i=0;i<13000;i++){const x=rng()*n,y=rng()*n,l=1+rng()*4;g.strokeStyle=rng()<.5?'rgba(67,74,46,.22)':'rgba(255,253,215,.24)';g.lineWidth=.5+rng();g.beginPath();g.moveTo(x,y);g.lineTo(x+(rng()-.5)*3,y-l);g.stroke();}
  }
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;
  t.colorSpace=kind==='water'?THREE.NoColorSpace:THREE.SRGBColorSpace;return t;
}
export function irregularGeometry(geo,amount,seed){
  const r=seeded(seed),p=geo.getAttribute('position'),seen=new Map();
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),key=[x,y,z].map(a=>Math.round(a*10000)).join('/');
    let scale=seen.get(key);if(scale===undefined){scale=1+(r()-.5)*amount;seen.set(key,scale);}
    p.setXYZ(i,x*scale,y,z*scale);
  }
  p.needsUpdate=true;geo.computeVertexNormals();return geo;
}
function grassGeometry(){
  const p=[],c=[],i=[],r=seeded(801);
  for(let j=0;j<9;j++){
    const a=r()*Math.PI*2,w=.008+r()*.011,h=.12+r()*.23,x=(r()-.5)*.29,z=(r()-.5)*.29,dx=Math.cos(a),dz=Math.sin(a),k=p.length/3;
    p.push(x-dx*w,0,z-dz*w,x+dx*w,0,z+dz*w,x-dx*w*.5+dz*.055,h*.58,z-dz*w*.5-dx*.055,x+dx*w*.5+dz*.055,h*.58,z+dz*w*.5-dx*.055,x+dz*.10,h,z-dx*.10);
    c.push(.58,.61,.49,.58,.61,.49,.82,.85,.70,.82,.85,.70,1,1,.85);
    i.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));g.setIndex(i);g.computeVertexNormals();return g;
}
export function makeGrass(root,map,quality) {
  if(quality==='low')return ()=>{};
  const count=quality==='ultra'?220:quality==='high'?145:65,radius=quality==='ultra'?4:3,tile=12;
  const mesh=new THREE.InstancedMesh(grassGeometry(),new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide,roughness:1}),count*(radius*2+1)**2);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.count=0;mesh.frustumCulled=false;mesh.receiveShadow=true;root.add(mesh);
  const obj=new THREE.Object3D(),col=new THREE.Color(),palette=[0x70834b,0x768c50,0x859756,0x8a8a54,0x687e43].map(h=>new THREE.Color(h));
  let lastX=Infinity,lastZ=Infinity;
  return cam=>{
    const altitude=cam.y-groundAt(map,cam.x,cam.z);mesh.visible=altitude<40;if(!mesh.visible)return;
    const cx=Math.floor(cam.x/tile),cz=Math.floor(cam.z/tile);if(cx===lastX&&cz===lastZ)return;
    lastX=cx;lastZ=cz;let index=0;
    const nearby=map.houses.filter(h=>Math.abs(h.x-cam.x)<(radius+2)*tile&&Math.abs(h.z-cam.z)<(radius+2)*tile);
    const air=map.locations.find(p=>p.kind==='airfield');
    for(let z=cz-radius;z<=cz+radius;z++)for(let x=cx-radius;x<=cx+radius;x++){
      const r=seeded(Math.imul(x,73856093)^Math.imul(z,19349663)^378);
      for(let i=0;i<count;i++){
        const X=(x+r())*tile,Z=(z+r())*tile,Y=groundAt(map,X,Z);
        const scale=.48+r()*.64,rotation=r()*Math.PI*2,paletteId=Math.floor(r()*palette.length);
        if(Y<3||Math.abs(X)>map.half||Math.abs(Z)>map.half||roadDistance(X,Z)<6.7||nearby.some(h=>Math.abs(X-h.x)<h.w/2+.6&&Math.abs(Z-h.z)<h.d/2+.6)||Math.abs(X-air.x)<106&&Math.abs(Z-air.z)<10)continue;
        obj.position.set(X,Y-.025,Z);obj.rotation.set(0,rotation,0);obj.scale.setScalar(scale);obj.updateMatrix();mesh.setMatrixAt(index,obj.matrix);
        col.copy(palette[paletteId]);mesh.setColorAt(index++,col);
      }
    }
    mesh.count=index;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  };
}
export const cloudShader=`
varying vec3 p; uniform vec3 top; uniform vec3 horizon;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
 vec3 v=normalize(p);float h=pow(max(v.y,0.),.55);
 vec3 light=normalize(vec3(-.42,.83,.28));float d=max(dot(v,light),0.);
 vec2 q=v.xz/max(.13,v.y+.16)*2.6;
 float f=noise(q)*.51+noise(q*2.03)*.27+noise(q*4.13)*.14+noise(q*8.27)*.08;
 float clouds=smoothstep(.48,.69,f)*smoothstep(.015,.22,v.y);
 vec3 color=mix(horizon,top,h);
 color=mix(color,mix(vec3(.63,.70,.77),vec3(.99,.97,.92),smoothstep(.52,.77,f)),clouds*.95);
 color+=pow(d,16.)*.09+smoothstep(.9991,.99975,d)*1.6;
 gl_FragColor=vec4(color,1.);
 #include <colorspace_fragment>
}`;
