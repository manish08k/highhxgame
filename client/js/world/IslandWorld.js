import * as THREE from 'three';
import { TERRAIN_STEP, roadDistance, seeded } from '../../shared/island.js';
import { groundAt } from '../../shared/maps.js';
import { surfaceTexture, irregularGeometry, makeGrass, cloudShader } from './IslandDetail.js';
import { buildHealthPack } from './Props.js';
const mat=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.88,...extra});
const boxGeo=new THREE.BoxGeometry(1,1,1);
function instances(root,geo,material,items,shadow=false) {
  if(!items.length){geo.dispose();material.dispose();return;}
  const mesh=new THREE.InstancedMesh(geo,material,items.length), obj=new THREE.Object3D();
  items.forEach((p,i)=>{obj.position.set(p.x,p.y,p.z);obj.scale.set(p.w,p.h,p.d);obj.rotation.set(p.rx||0,p.rot||0,p.rz||0);obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);if(p.color!==undefined)mesh.setColorAt(i,new THREE.Color(p.color));});
  mesh.castShadow=shadow;mesh.receiveShadow=true;mesh.computeBoundingSphere();root.add(mesh);return mesh;
}
// Spatial batches retain instancing while allowing camera and shadow-frustum culling.
function natureChunks(root,geo,material,items,shadow=false){
  const bins=new Map();
  for(const p of items){const key=Math.floor(p.x/160)+':'+Math.floor(p.z/160);if(!bins.has(key))bins.set(key,[]);bins.get(key).push(p);}
  if(!bins.size){geo.dispose();material.dispose();return;}
  for(const batch of bins.values())instances(root,geo,material,batch,shadow);
}
function texture(kind='terrain') {
  const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),r=seeded(73),im=g.createImageData(128,128);
  for(let i=0;i<im.data.length;i+=4){const x=(i/4)%128,y=Math.floor(i/4/128),noise=r()*13;let a=kind==='roof'?175+(x%16<2?35:0)+noise:kind==='floor'?(y%16<2?133:196+17*Math.sin(x*.12+y*.8)+8*Math.sin(x*.49)+noise):kind==='wall'?214+6*Math.sin(x*.14)*Math.cos(y*.13)+noise:150+r()*90;if(kind==='floor'&&(x+(Math.floor(y/16)%2)*32)%64<1)a*=.77;im.data[i]=im.data[i+1]=im.data[i+2]=a;im.data[i+3]=255;}
  g.putImageData(im,0,0);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
}
export function buildIslandWorld(scene,map,quality='high') {
  const root=new THREE.Group();scene.add(root);scene.fog=new THREE.Fog(0xc4d6de,430,1850);
  const sky=new THREE.Mesh(new THREE.SphereGeometry(2800,40,24),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,fog:false,
    uniforms:{top:{value:new THREE.Color(0x377dc0)},horizon:{value:new THREE.Color(0xd6e6eb)}},
    vertexShader:'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:cloudShader
  }));root.add(sky);
  const hemi=new THREE.HemisphereLight(0xe2ecff,0x83795b,1.55);root.add(hemi);
  const sun=new THREE.DirectionalLight(0xffedd0,2.35);sun.position.set(-30,100,20);sun.castShadow=true;const shadowSize=quality==='ultra'?3072:quality==='high'?2048:1024;sun.shadow.mapSize.set(shadowSize,shadowSize);sun.shadow.normalBias=.04;
  Object.assign(sun.shadow.camera,{left:-58,right:58,top:58,bottom:-58,near:1,far:240});sun.shadow.bias=-.00025;root.add(sun,sun.target);
  // Real terrain triangles exactly match the shared collision heightfield.
  const n=map.half*2/TERRAIN_STEP+1, pos=[], colors=[], uv=[], ix=[], c=new THREE.Color();
  const grass=new THREE.Color(0x8b9861), dark=new THREE.Color(0x4d6a41), sand=new THREE.Color(0xcdb78a), hill=new THREE.Color(0x8d8c7a), soil=new THREE.Color(0xa59463);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=i*TERRAIN_STEP-map.half,z=j*TERRAIN_STEP-map.half,y=groundAt(map,x,z);
    const v=.48+.29*Math.sin(x*.043)*Math.cos(z*.038)+.19*Math.sin((x+z)*.073);
    c.copy(grass).lerp(dark,Math.max(0,Math.min(1,v)));
    const slope=Math.hypot(groundAt(map,x+4,z)-groundAt(map,x-4,z),groundAt(map,x,z+4)-groundAt(map,x,z-4))/8;
    c.lerp(soil,Math.max(0,Math.sin(x*.023+Math.cos(z*.04))*Math.cos(z*.027))*.5);
    if(y<7)c.lerp(sand,Math.max(0,Math.min(1,(7-y)/6)));
    c.lerp(hill,Math.min(.78,Math.max(0,(slope-.22)*1.35)));
    if(y>55)c.lerp(hill,Math.min(1,(y-55)/25));
    pos.push(x,y,z);colors.push(c.r,c.g,c.b);uv.push(x/4,z/4);
    if(i<n-1&&j<n-1){let k=j*n+i;ix.push(k,k+n,k+1,k+1,k+n,k+n+1);}
  }
  const terrainGeo=new THREE.BufferGeometry();
  terrainGeo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));terrainGeo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));terrainGeo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));terrainGeo.setIndex(ix);terrainGeo.computeVertexNormals();
  const groundTex=surfaceTexture();
  const terrain=new THREE.Mesh(terrainGeo,mat(0xffffff,{vertexColors:true,map:groundTex,...(quality==='high'||quality==='ultra'?{bumpMap:groundTex,bumpScale:.08}:{})}));terrain.receiveShadow=true;root.add(terrain);
  const waves=surfaceTexture('water');waves.repeat.set(190,190);
  const water=new THREE.Mesh(new THREE.PlaneGeometry(5600,5600),new THREE.MeshStandardMaterial({color:0x318b9d,metalness:.08,roughness:.32,bumpMap:waves,bumpScale:.24,transparent:true,opacity:.92}));water.rotation.x=-Math.PI/2;water.position.y=.05;root.add(water);
  // Roads follow the surface, including slopes; no floating roads.
  const roadPos=[],roadIdx=[];
  function strip(ax,az,bx,bz,width,arr,idx,lift=.13) {
    const dx=bx-ax,dz=bz-az,d=Math.hypot(dx,dz),nx=-dz/d*width/2,nz=dx/d*width/2;
    const n=Math.ceil(d/2),start=arr.length/3;
    for(let i=0;i<=n;i++){
      const x=ax+dx*i/n,z=az+dz*i/n;
      for(const sign of [-1,1]){const X=x+nx*sign,Z=z+nz*sign;arr.push(X,groundAt(map,X,Z)+lift,Z);}
      if(i){const k=start+i*2;idx.push(k-2,k-1,k,k,k-1,k+1);}
    }
  }
  function roadMesh(arr,idx,material){
    const geo=new THREE.BufferGeometry(),uv=[];for(let i=0;i<arr.length;i+=3)uv.push(arr[i]/4,arr[i+2]/4);
    geo.setAttribute('position',new THREE.Float32BufferAttribute(arr,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,material);mesh.receiveShadow=true;root.add(mesh);
  }
  const shoulders=[], shoulderIx=[];
  for(const [[ax,az],[bx,bz]] of map.roads){strip(ax,az,bx,bz,13,shoulders,shoulderIx,.07);strip(ax,az,bx,bz,10,roadPos,roadIdx);}
  const asphalt=surfaceTexture('asphalt');
  roadMesh(shoulders,shoulderIx,mat(0x9a8b6b,{side:THREE.DoubleSide,map:asphalt}));
  roadMesh(roadPos,roadIdx,mat(0x575c60,{side:THREE.DoubleSide,map:asphalt}));
  const pavement=[],interior=[],trim=[],roofs=[],build=[],roofBuild=[],facades=[],furniture=[],furnitureDetail=[];
  const breakables=new Map();
  for(const b of map.colliders){
    if(b.breakId){const m=new THREE.Mesh(new THREE.BoxGeometry(b.maxX-b.minX,b.maxY-b.minY,b.maxZ-b.minZ),mat(b.color,b.type==='glass'?{transparent:true,opacity:.45,roughness:.2}:{roughness:.83}));m.position.set((b.minX+b.maxX)/2,(b.minY+b.maxY)/2,(b.minZ+b.maxZ)/2);m.receiveShadow=true;root.add(m);breakables.set(b.breakId,m);continue;}
    if(b.type==='trunk'||b.type==='rock')continue;
    if(['bed','desk','shelf','warehousecrate'].includes(b.type)){
      const x=(b.minX+b.maxX)/2,y=(b.minY+b.maxY)/2,z=(b.minZ+b.maxZ)/2,w=b.maxX-b.minX,h=b.maxY-b.minY,d=b.maxZ-b.minZ;
      furniture.push({x,y,z,w,h,d,color:b.color});
      if(b.type==='bed'){furnitureDetail.push({x,y:b.maxY+.06,z,w:w*.96,h:.12,d:d*.93,color:0xd3c8b6},{x,y:b.maxY+.13,z:z-d*.33,w:.94,h:.14,d:.48,color:0xe6ddd1});}
      if(b.type==='desk')furnitureDetail.push({x,y:b.maxY+.055,z,w:w+.08,h:.11,d:d+.09,color:0x8b7251});
      if(b.type==='shelf'||b.type==='warehousecrate')for(let i=0;i<3;i++)furnitureDetail.push({x,y:b.minY+h*(i+.5)/3,z:z+d/2+.025,w:w*.87,h:.05,d:.06,color:0xb1a18a});
      continue;
    }
    (b.type==='houseroof'?roofBuild:build).push({x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2,z:(b.minZ+b.maxZ)/2,w:b.maxX-b.minX,h:b.maxY-b.minY,d:b.maxZ-b.minZ,color:b.color||0x9e998b});
  }
  for(const h of map.houses){
    if(h.kind==='bunker')continue;
    pavement.push({x:h.x,y:h.y+.025,z:h.z,w:h.w+.6,h:.05,d:h.d+1.4,color:0xb9b6a9});
    interior.push({x:h.x,y:h.y+.065,z:h.z,w:h.w-.4,h:.035,d:h.d-.4,color:h.kind==='home'?0xb29978:0xb2b6b4});
    // Interior skirting and ceiling fixtures are separate lightweight instanced details.
    for(const side of [-1,1]){trim.push({x:h.x+side*(h.w/2-.23),y:h.y+.15,z:h.z,w:.055,h:.3,d:h.d-.42,color:0x8c8272});}
    furnitureDetail.push({x:h.x,y:h.y+h.h-.08,z:h.z,w:1.5,h:.12,d:.28,color:0xe7dfc2});
    // Window trim, roof fascia and roof-mounted vents add human-scale architectural detail.
    for(const side of [-1,1]){
      for(const z of [h.z-1.2,h.z+1.2])trim.push({x:h.x+side*h.w/2,y:h.y+1.7,z,w:.47,h:1.45,d:.12,color:0x513d31});
      trim.push({x:h.x+side*h.w/2,y:h.y+2.42,z:h.z,w:.48,h:.13,d:2.6,color:0x513d31});
      trim.push({x:h.x,y:h.y+h.h+.22,z:h.z+side*(h.d/2+.46),w:h.w+1,h:.25,d:.12,color:0x4f4540});
    }
    // Door frames, window sills and corner pillars use the existing openings.
    for(const side of [-1,1]){
      for(const dx of [-1.36,1.36])trim.push({x:h.x+dx,y:h.y+1.34,z:h.z+side*(h.d/2+.23),w:.15,h:2.67,d:.12,color:0x64594b});
      trim.push({x:h.x,y:h.y+2.72,z:h.z+side*(h.d/2+.23),w:2.86,h:.18,d:.13,color:0x64594b});
      for(const dx of [-1,1])facades.push({x:h.x+dx*(h.w/2-.13),y:h.y+h.h/2,z:h.z+side*h.d/2,w:.3,h:h.h,d:.48,color:0xa49d8c});
      trim.push({x:h.x,y:h.y+h.h-.23,z:h.z+side*(h.d/2+.23),w:h.w+.26,h:.15,d:.13,color:0x938777});
    }
    roofs.push({x:h.x+h.w*.3,y:h.y+h.h+.6,z:h.z+h.d*.25,w:1.1,h:.6,d:1.1,color:0x5b635e});
  }
  instances(root,boxGeo.clone(),mat(0xffffff,{map:texture('wall')}),build,true);
  instances(root,boxGeo.clone(),mat(0xffffff,{map:texture('roof')}),roofBuild,true);
  instances(root,boxGeo.clone(),mat(0xffffff),pavement);
  natureChunks(root,boxGeo.clone(),mat(0xffffff,{map:texture('floor')}),interior);
  natureChunks(root,boxGeo.clone(),mat(0xffffff,{map:texture('wall')}),furniture,true);natureChunks(root,boxGeo.clone(),mat(0xffffff),furnitureDetail);
  instances(root,boxGeo.clone(),mat(0xffffff),trim);
  instances(root,boxGeo.clone(),mat(0xffffff,{map:texture('wall')}),facades);
  instances(root,boxGeo.clone(),mat(0xffffff),roofs,true);
  const ladderParts=[];for(const l of map.ladders||[]){for(const x of [-.38,.38])ladderParts.push({x:l.x+x,y:(l.bottom+l.top)/2,z:l.z,w:.065,h:l.top-l.bottom,d:.065,color:0xb3b7ad});for(let y=l.bottom+.3;y<l.top;y+=.36)ladderParts.push({x:l.x,y,z:l.z,w:.76,h:.055,d:.075,color:0xb3b7ad});}instances(root,boxGeo.clone(),mat(0xffffff,{metalness:.28}),ladderParts);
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
    if(kind==='pine'){for(let i=0;i<3;i++)pines.push({x,y:y+(3.6+i*1.3)*s,z,w:(2.4-i*.48)*s,h:3.3*s,d:(2.4-i*.48)*s,rot,color:[0x3d6940,0x517b40,0x62864a][i]});}
    else if(kind==='palm'){for(let i=0;i<6;i++){let a=rot+i*Math.PI/3;leaves.push({x:x+Math.cos(a)*1.4*s,y:y+4.95*s,z:z+Math.sin(a)*1.4*s,w:2.5*s,h:.22*s,d:.48*s,rot:-a,color:0x628b42});}}
    else{for(let i=0;i<5;i++){const a=rot+i*1.256;oak.push({x:x+Math.cos(a)*1.05*s,y:y+(4.7+Math.sin(i*2)*.6)*s,z:z+Math.sin(a)*1.05*s,w:1.7*s,h:1.5*s,d:1.8*s,rot:a,color:[0x436c38,0x648747,0x7b9851,0x57763c,0x6b873e][i]});}}
  }
  natureChunks(root,new THREE.CylinderGeometry(.66,1,1,10),mat(0xffffff,{roughness:1}),trunks,quality==='high'||quality==='ultra');
  natureChunks(root,irregularGeometry(new THREE.ConeGeometry(1,1,13,4),.48,38),mat(0xffffff,{roughness:1}),pines,quality==='high'||quality==='ultra');
  natureChunks(root,irregularGeometry(new THREE.IcosahedronGeometry(1,1),.48,29),mat(0xffffff,{roughness:1}),oak,quality==='high'||quality==='ultra');
  natureChunks(root,irregularGeometry(new THREE.DodecahedronGeometry(1,1),.46,22),mat(0xffffff,{roughness:1}),rocks,quality==='high'||quality==='ultra');
  natureChunks(root,new THREE.SphereGeometry(1,6,4),mat(0xffffff),leaves);
  const scrub=[],rand=seeded(49);
  for(let i=0;i<4200;i++){const x=(rand()-.5)*1800,z=(rand()-.5)*1800,y=groundAt(map,x,z);if(y<5||roadDistance(x,z)<8||map.locations.some(p=>Math.hypot(x-p.x,z-p.z)<94))continue;scrub.push({x,y:y+.18,z,w:.4+rand()*.6,h:.28+rand()*.28,d:.4+rand()*.7,color:rand()<.5?0x849447:0x5d833c});}
  natureChunks(root,new THREE.IcosahedronGeometry(1,0),mat(0xffffff),scrub);
  const updateGrass=makeGrass(root,map,quality);
  const packs=map.packs.map(([x,z])=>{const p=buildHealthPack(root,x,z);p.position.y=groundAt(map,x,z);p.visible=false;return p;});
  const loot=map.loot.map(([x,z,id])=>{const group=new THREE.Group(),y=groundAt(map,x,z);group.position.set(x,y+.25,z);const crate=new THREE.Mesh(new THREE.BoxGeometry(1.25,.45,.7),mat(id==='sn'?0xb58f39:id==='ar'?0x426e9b:0x8a689d,{emissive:0x354066,emissiveIntensity:.35}));group.add(crate);const ring=new THREE.Mesh(new THREE.TorusGeometry(.86,.04,5,24),new THREE.MeshBasicMaterial({color:0x9fd8f2}));ring.rotation.x=-Math.PI/2;ring.position.y=-.12;group.add(ring);root.add(group);group.visible=false;return group;});
  const zone=new THREE.Mesh(new THREE.CylinderGeometry(1,1,1,144,1,true),new THREE.MeshBasicMaterial({color:0x65c8ff,transparent:true,opacity:.19,side:THREE.DoubleSide,depthWrite:false}));zone.visible=false;root.add(zone);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(1,.003,5,144),new THREE.MeshBasicMaterial({color:0x73d9ff,transparent:true,opacity:.8}));ring.rotation.x=-Math.PI/2;ring.visible=false;root.add(ring);
  const updateZone=z=>{if(!z||!z[6]){zone.visible=ring.visible=false;return;}zone.visible=ring.visible=true;zone.position.set(z[0],55,z[1]);zone.scale.set(Math.max(.1,z[2]),150,Math.max(.1,z[2]));ring.position.set(z[0],.3,z[1]);ring.scale.setScalar(Math.max(.1,z[2]));};
  // Weather phases change the lighting and visibility; no expensive full-screen postprocessing.
  let weather=-1;const rainCount=quality==='low'?0:quality==='balanced'?300:700, rainPos=new Float32Array(rainCount*6), rainGeo=new THREE.BufferGeometry();
  rainGeo.setAttribute('position',new THREE.BufferAttribute(rainPos,3));const rain=new THREE.LineSegments(rainGeo,new THREE.LineBasicMaterial({color:0xc5d8df,transparent:true,opacity:.32}));rain.frustumCulled=false;rain.visible=false;root.add(rain);
  const rr=seeded(3512),drops=Array.from({length:rainCount},()=>[rr()*50-25,rr()*18,rr()*50-25]);
  function updateWeather(cam,now,timeLeft=960000){
    const phase=Math.floor(Math.max(0,960000-timeLeft)/180000)%3;
    if(phase!==weather){weather=phase;sun.intensity=[2.35,1.4,.85][phase];hemi.intensity=[1.55,1.45,1.25][phase];sun.color.setHex([0xffedd0,0xc9d9e6,0xeabe8c][phase]);sky.material.uniforms.top.value.setHex([0x377dc0,0x6a818e,0x536e92][phase]);sky.material.uniforms.horizon.value.setHex([0xd6e6eb,0xb5c5ca,0xe7ba9a][phase]);scene.fog.color.setHex([0xc4d6de,0xa9bbc0,0xc4b0a4][phase]);scene.fog.near=[430,100,260][phase];scene.fog.far=[1850,680,1150][phase];rain.visible=phase===1&&rainCount>0;}
    if(rain.visible){rain.position.copy(cam);for(let i=0;i<drops.length;i++){const a=drops[i],y=(a[1]-now*.011)%18;const h=(y+18)%18-7,k=i*6;rainPos[k]=a[0];rainPos[k+1]=h;rainPos[k+2]=a[2];rainPos[k+3]=a[0]+.12;rainPos[k+4]=h-.54;rainPos[k+5]=a[2];}rainGeo.attributes.position.needsUpdate=true;}
  }
  return {root,sky,sun,packs,loot,updateZone,updateBroken(ids){for(const [id,m] of breakables)m.visible=!ids.has(id);},updateVisuals(cam,now,timeLeft){updateGrass(cam);waves.offset.set(now*.000012,now*.000008);updateWeather(cam,now,timeLeft);},dispose(){scene.remove(root);const gs=new Set(),ms=new Set();root.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.material)for(const m of [].concat(o.material))ms.add(m);});gs.forEach(g=>g.dispose());const textures=new Set();ms.forEach(m=>{if(m.map)textures.add(m.map);if(m.bumpMap)textures.add(m.bumpMap);m.dispose();});textures.forEach(t=>t.dispose());sun.shadow.dispose();}};
}
