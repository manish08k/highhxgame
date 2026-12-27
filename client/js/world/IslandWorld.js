import * as THREE from 'three';
import { TERRAIN_STEP, roadDistance, seeded } from '../../shared/island.js';
import { groundAt } from '../../shared/maps.js';
import { buildHealthPack } from './Props.js';
const mat=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.88,...extra});
const boxGeo=new THREE.BoxGeometry(1,1,1);
function instances(root,geo,material,items,shadow=false) {
  if(!items.length){geo.dispose();material.dispose();return;}
  const mesh=new THREE.InstancedMesh(geo,material,items.length), obj=new THREE.Object3D();
  items.forEach((p,i)=>{obj.position.set(p.x,p.y,p.z);obj.scale.set(p.w,p.h,p.d);obj.rotation.set(p.rx||0,p.rot||0,p.rz||0);obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);if(p.color!==undefined)mesh.setColorAt(i,new THREE.Color(p.color));});
  mesh.castShadow=shadow;mesh.receiveShadow=true;mesh.computeBoundingSphere();root.add(mesh);return mesh;
}
function texture(kind='terrain') {
  const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),r=seeded(73),im=g.createImageData(128,128);
  for(let i=0;i<im.data.length;i+=4){const a=kind==='roof'?155+((i/4)%128%12<2?45:0)+r()*25:kind==='wall'?211+r()*40:150+r()*105;im.data[i]=im.data[i+1]=im.data[i+2]=a;im.data[i+3]=255;}
  g.putImageData(im,0,0);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
}
export function buildIslandWorld(scene,map) {
  const root=new THREE.Group();scene.add(root);scene.fog=new THREE.Fog(0xb9d7dd,350,1550);
  const sky=new THREE.Mesh(new THREE.SphereGeometry(2800,40,24),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,fog:false,
    uniforms:{top:{value:new THREE.Color(0x3984c6)},horizon:{value:new THREE.Color(0xe2edeb)}},
    vertexShader:'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec3 p;uniform vec3 top;uniform vec3 horizon;void main(){vec3 v=normalize(p);float h=pow(max(v.y,0.),.55);float sun=pow(max(dot(v,normalize(vec3(-.5,.65,.3))),0.),180.);vec2 q=v.xz/max(.2,v.y+.32);float cloud=smoothstep(.42,.78,sin(q.x*5.2+sin(q.y*5.4))*cos(q.y*4.2)+.35*sin(q.x*11.1+q.y*2.3));cloud*=smoothstep(.06,.35,v.y)*.33;gl_FragColor=vec4(mix(mix(horizon,top,h),vec3(.92,.95,.95),cloud)+sun*.8,1.);\n#include <colorspace_fragment>\n}'
  }));root.add(sky);
  root.add(new THREE.HemisphereLight(0xe5f3ff,0x77804b,2.3));
  const sun=new THREE.DirectionalLight(0xfff1d4,2.5);sun.position.set(-30,100,20);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-58,right:58,top:58,bottom:-58,near:1,far:240});sun.shadow.bias=-.00025;root.add(sun,sun.target);
  // Real terrain triangles exactly match the shared collision heightfield.
  const n=map.half*2/TERRAIN_STEP+1, pos=[], colors=[], uv=[], ix=[], c=new THREE.Color();
  const grass=new THREE.Color(0x77954b), dark=new THREE.Color(0x4e733b), sand=new THREE.Color(0xd4c297), hill=new THREE.Color(0x8a8a72);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=i*TERRAIN_STEP-map.half,z=j*TERRAIN_STEP-map.half,y=groundAt(map,x,z);
    const v=.5+.24*Math.sin(x*.055)*Math.cos(z*.04)+.18*Math.sin((x+z)*.12);
    c.copy(grass).lerp(dark,Math.max(0,Math.min(1,v)));
    if(y<7)c.lerp(sand,Math.max(0,Math.min(1,(7-y)/6)));
    if(y>55)c.lerp(hill,Math.min(1,(y-55)/25));
    pos.push(x,y,z);colors.push(c.r,c.g,c.b);uv.push(x/7,z/7);
    if(i<n-1&&j<n-1){let k=j*n+i;ix.push(k,k+n,k+1,k+1,k+n,k+n+1);}
  }
  const terrainGeo=new THREE.BufferGeometry();
  terrainGeo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));terrainGeo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));terrainGeo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));terrainGeo.setIndex(ix);terrainGeo.computeVertexNormals();
  const terrain=new THREE.Mesh(terrainGeo,mat(0xffffff,{vertexColors:true,map:texture()}));terrain.receiveShadow=true;root.add(terrain);
  const water=new THREE.Mesh(new THREE.PlaneGeometry(5600,5600),new THREE.MeshStandardMaterial({color:0x3a9fa9,metalness:.22,roughness:.36,transparent:true,opacity:.92}));water.rotation.x=-Math.PI/2;water.position.y=.05;root.add(water);
  // Roads follow the surface, including slopes; no floating roads.
  const roadPos=[],roadIdx=[];
  function strip(ax,az,bx,bz,width,arr,idx) {
    const dx=bx-ax,dz=bz-az,d=Math.hypot(dx,dz),nx=-dz/d*width/2,nz=dx/d*width/2;
    const n=Math.ceil(d/2),start=arr.length/3;
    for(let i=0;i<=n;i++){
      const x=ax+dx*i/n,z=az+dz*i/n;
      for(const sign of [-1,1]){const X=x+nx*sign,Z=z+nz*sign;arr.push(X,groundAt(map,X,Z)+.13,Z);}
      if(i){const k=start+i*2;idx.push(k-2,k-1,k,k,k-1,k+1);}
    }
  }
  for(const [[ax,az],[bx,bz]] of map.roads)strip(ax,az,bx,bz,10,roadPos,roadIdx);
  const roadGeo=new THREE.BufferGeometry();roadGeo.setAttribute('position',new THREE.Float32BufferAttribute(roadPos,3));roadGeo.setIndex(roadIdx);roadGeo.computeVertexNormals();
  const roads=new THREE.Mesh(roadGeo,mat(0x565e60,{side:THREE.DoubleSide}));roads.receiveShadow=true;root.add(roads);
  const pavement=[],trim=[],roofs=[],build=[],roofBuild=[];
  for(const b of map.colliders){
    if(b.type==='trunk'||b.type==='rock')continue;
    (b.type==='houseroof'?roofBuild:build).push({x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2,z:(b.minZ+b.maxZ)/2,w:b.maxX-b.minX,h:b.maxY-b.minY,d:b.maxZ-b.minZ,color:b.color||0x9e998b});
  }
  for(const h of map.houses){
    pavement.push({x:h.x,y:h.y+.025,z:h.z,w:h.w+.6,h:.05,d:h.d+1.4,color:0xb9b6a9});
    // Window trim, roof fascia and roof-mounted vents add human-scale architectural detail.
    for(const side of [-1,1]){
      for(const z of [h.z-1.2,h.z+1.2])trim.push({x:h.x+side*h.w/2,y:h.y+1.7,z,w:.47,h:1.45,d:.12,color:0x513d31});
      trim.push({x:h.x+side*h.w/2,y:h.y+2.42,z:h.z,w:.48,h:.13,d:2.6,color:0x513d31});
      trim.push({x:h.x,y:h.y+h.h+.22,z:h.z+side*(h.d/2+.46),w:h.w+1,h:.25,d:.12,color:0x4f4540});
    }
    roofs.push({x:h.x+h.w*.3,y:h.y+h.h+.6,z:h.z+h.d*.25,w:1.1,h:.6,d:1.1,color:0x5b635e});
  }
  instances(root,boxGeo.clone(),mat(0xffffff,{map:texture('wall')}),build,true);
  instances(root,boxGeo.clone(),mat(0xffffff,{map:texture('roof')}),roofBuild,true);
  instances(root,boxGeo.clone(),mat(0xffffff),pavement);
  instances(root,boxGeo.clone(),mat(0xffffff),trim);
  instances(root,boxGeo.clone(),mat(0xffffff),roofs,true);
  // Airfield runway and markings.
  const air=map.locations.find(p=>p.kind==='airfield');
  const runway=[],runIx=[];strip(air.x-105,air.z,air.x+105,air.z,19,runway,runIx);
  const rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.Float32BufferAttribute(runway,3));rg.setIndex(runIx);rg.computeVertexNormals();root.add(new THREE.Mesh(rg,mat(0x41494c,{side:THREE.DoubleSide})));
  const marks=[];for(let x=air.x-96;x<air.x+96;x+=13)marks.push({x,y:groundAt(map,x,air.z)+.18,z:air.z,w:6,h:.035,d:.4,color:0xe1ded2});
  instances(root,boxGeo.clone(),mat(0xffffff),marks);
  // Farm plots and coastal piers are visually distinct, with the same terrain surface.
  const farm=map.locations.find(p=>p.kind==='farm'), farms=[];
  for(let j=0;j<11;j++){const x=farm.x-65+j*6,z=farm.z+64;farms.push({x,y:groundAt(map,x,z)+.045,z,w:3.2,h:.08,d:22,color:j%2?0xa58e48:0x94733e});}
  instances(root,boxGeo.clone(),mat(0xffffff),farms);
  // Directional road markings sampled along the road, so no floating strips.
  const lane=[];
  for(const [[ax,az],[bx,bz]] of map.roads){const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz),heading=Math.atan2(dx,dz);for(let t=16;t<len-16;t+=24){const x=ax+dx*t/len,z=az+dz*t/len;lane.push({x,y:groundAt(map,x,z)+.17,z,w:.2,h:.035,d:4,rot:heading,color:0xd3caa3});}}
  instances(root,boxGeo.clone(),mat(0xffffff),lane);

  const trunks=[],pines=[],oak=[],rocks=[],leaves=[];
  for(const p of map.nature){
    let {x,y,z,s,rot,kind}=p;
    if(kind==='rock'){rocks.push({x,y:y+.7*s,z,w:1.45*s,h:1.05*s,d:1.2*s,rot,color:0x818777});continue;}
    trunks.push({x,y:y+2.4*s,z,w:.36*s,h:4.8*s,d:.36*s,rot,color:0x746047});
    if(kind==='pine'){for(let i=0;i<3;i++)pines.push({x,y:y+(3.6+i*1.3)*s,z,w:(2.2-i*.48)*s,h:2.8*s,d:(2.2-i*.48)*s,rot,color:[0x3d6940,0x517b40,0x62864a][i]});}
    else if(kind==='palm'){for(let i=0;i<6;i++){let a=rot+i*Math.PI/3;leaves.push({x:x+Math.cos(a)*1.4*s,y:y+4.95*s,z:z+Math.sin(a)*1.4*s,w:2.5*s,h:.22*s,d:.48*s,rot:-a,color:0x628b42});}}
    else{for(let i=0;i<3;i++){const a=rot+i*2.094;oak.push({x:x+Math.cos(a)*.85*s,y:y+(4.6+i*.22)*s,z:z+Math.sin(a)*.85*s,w:1.8*s,h:1.6*s,d:1.8*s,rot,color:[0x436c38,0x648747,0x7b9851][i]});}}
  }
  instances(root,new THREE.CylinderGeometry(.72,1,1,7),mat(0xffffff),trunks,false);
  instances(root,new THREE.ConeGeometry(1,1,8),mat(0xffffff),pines,false);
  instances(root,new THREE.IcosahedronGeometry(1,1),mat(0xffffff),oak,false);
  instances(root,new THREE.DodecahedronGeometry(1,0),mat(0xffffff),rocks,false);
  instances(root,new THREE.SphereGeometry(1,6,4),mat(0xffffff),leaves);
  const scrub=[],rand=seeded(49);
  for(let i=0;i<4200;i++){const x=(rand()-.5)*1800,z=(rand()-.5)*1800,y=groundAt(map,x,z);if(y<5||roadDistance(x,z)<8||map.locations.some(p=>Math.hypot(x-p.x,z-p.z)<94))continue;scrub.push({x,y:y+.18,z,w:.4+rand()*.6,h:.28+rand()*.28,d:.4+rand()*.7,color:rand()<.5?0x849447:0x5d833c});}
  instances(root,new THREE.IcosahedronGeometry(1,0),mat(0xffffff),scrub);
  const packs=map.packs.map(([x,z])=>{const p=buildHealthPack(root,x,z);p.position.y=groundAt(map,x,z);return p;});
  const loot=map.loot.map(([x,z,id])=>{const group=new THREE.Group(),y=groundAt(map,x,z);group.position.set(x,y+.25,z);const crate=new THREE.Mesh(new THREE.BoxGeometry(1.25,.45,.7),mat(id==='sn'?0xb58f39:id==='ar'?0x426e9b:0x8a689d,{emissive:0x354066,emissiveIntensity:.35}));group.add(crate);const ring=new THREE.Mesh(new THREE.TorusGeometry(.86,.04,5,24),new THREE.MeshBasicMaterial({color:0x9fd8f2}));ring.rotation.x=-Math.PI/2;ring.position.y=-.12;group.add(ring);root.add(group);return group;});
  const zone=new THREE.Mesh(new THREE.CylinderGeometry(1,1,1,144,1,true),new THREE.MeshBasicMaterial({color:0x65c8ff,transparent:true,opacity:.19,side:THREE.DoubleSide,depthWrite:false}));zone.visible=false;root.add(zone);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(1,.003,5,144),new THREE.MeshBasicMaterial({color:0x73d9ff,transparent:true,opacity:.8}));ring.rotation.x=-Math.PI/2;ring.visible=false;root.add(ring);
  const updateZone=z=>{if(!z||!z[6]){zone.visible=ring.visible=false;return;}zone.visible=ring.visible=true;zone.position.set(z[0],55,z[1]);zone.scale.set(Math.max(.1,z[2]),150,Math.max(.1,z[2]));ring.position.set(z[0],.3,z[1]);ring.scale.setScalar(Math.max(.1,z[2]));};
  return {root,sky,sun,packs,loot,updateZone,dispose(){scene.remove(root);const gs=new Set(),ms=new Set();root.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.material)for(const m of [].concat(o.material))ms.add(m);});gs.forEach(g=>g.dispose());ms.forEach(m=>{m.map?.dispose();m.dispose();});}};
}
