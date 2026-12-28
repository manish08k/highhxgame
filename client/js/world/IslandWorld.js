import {compatibleSky} from './CompatibleSky.js';
import * as THREE from 'three';
import {compressedTexture} from './CompressedTextures.js';
import { TERRAIN_STEP, roadDistance, roadClearance, seeded } from '../../shared/island.js';
import { ChunkStreamer,occludedByBox } from './ChunkStreamer.js';
import { groundAt,nearbyBoxes } from '../../shared/maps.js';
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
// Deferred tile factories share geometry/materials; loading/unloading does not
// alter collision, navigation, or item placement.
function natureChunks(root,geo,material,items,shadow=false,near=false){
  const bins=new Map(),stream=root.userData.stream;
  if(!items.length){geo.dispose();material.dispose();return;}
  for(const p of items){const key=Math.floor(p.x/160)+':'+Math.floor(p.z/160);if(!bins.has(key))bins.set(key,[]);bins.get(key).push(p);}
  root.userData.resources.push([geo,material]);
  for(const batch of bins.values()){
    stream.add(batch[0].x,batch[0].z,()=>{
      const mesh=instances(root,geo,material,batch,shadow);if(near){mesh.userData.occlusionCandidate=true;root.userData.decor.add(mesh);}
      return {remove(){root.userData.decor.delete(mesh);root.remove(mesh);mesh.dispose?.();}};
    },{near});
  }
}
function texture(kind='terrain') {
  const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),r=seeded(73),im=g.createImageData(128,128);
  for(let i=0;i<im.data.length;i+=4){const x=(i/4)%128,y=Math.floor(i/4/128),noise=r()*13;let a=kind==='roof'?175+(x%16<2?35:0)+noise:kind==='floor'?(y%16<2?133:196+17*Math.sin(x*.12+y*.8)+8*Math.sin(x*.49)+noise):kind==='wall'?214+6*Math.sin(x*.14)*Math.cos(y*.13)+noise:150+r()*90;if(kind==='floor'&&(x+(Math.floor(y/16)%2)*32)%64<1)a*=.77;im.data[i]=im.data[i+1]=im.data[i+2]=a;im.data[i+3]=255;}
  g.putImageData(im,0,0);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
}
// World-size surface mapping across differently sized box instances. This keeps
// plaster, timber planks and roofing at plausible scale instead of stretching.
function tiledMaterial(kind,size,backend){
  const m=mat(0xffffff,{map:texture(kind),emissive:0xb7b3a4,emissiveIntensity:kind==='roof'?.15:.045});
  if(backend==='webgpu'){m.map.repeat.set(3,3);return m;}
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vTileP; varying vec3 vTileN;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vTileP=position; vTileN=normal;
      #ifdef USE_INSTANCING
      vTileP=(instanceMatrix*vec4(position,1.0)).xyz;
      #endif
    `);
    shader.fragmentShader='varying vec3 vTileP; varying vec3 vTileN;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #ifdef USE_MAP
      vec3 axis=abs(vTileN);
      vec2 tileUV=(axis.y>.5?vTileP.xz:axis.x>.5?vTileP.zy:vTileP.xy)/${size.toFixed(2)};
      vec4 texel=texture2D(map,tileUV);
      diffuseColor *= texel;
      ${kind==='roof'?'if(vTileN.y < -.5) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.57,.55,.49),.82);':''}
      #endif
    `);
  };
  m.customProgramCacheKey=()=>kind+':'+size;
  return m;
}
export function buildIslandWorld(scene,map,quality='high',backend='webgl',textureKit={}) {
  const root=new THREE.Group();scene.add(root);const stream=root.userData.stream=new ChunkStreamer({detail:quality==='low'?175:quality==='ultra'?315:240,view:quality==='low'?680:1150,budget:quality==='low'?3:7});root.userData.resources=[];root.userData.decor=new Set();scene.fog=new THREE.Fog(0xc4d6de,430,1850);
  const sky=backend==='webgpu'?compatibleSky(2800,0x377dc0,0xd6e6eb):new THREE.Mesh(new THREE.SphereGeometry(2800,40,24),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,fog:false,
    uniforms:{top:{value:new THREE.Color(0x377dc0)},horizon:{value:new THREE.Color(0xd6e6eb)}},
    vertexShader:'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:cloudShader
  }));root.add(sky);
  const hemi=new THREE.HemisphereLight(0xe2ecff,0x83795b,1.55);root.add(hemi);
  const sun=new THREE.DirectionalLight(0xffedd0,2.35);sun.position.set(-30,100,20);sun.castShadow=true;const shadowSize=quality==='ultra'?3072:quality==='high'?2048:1024;sun.shadow.mapSize.set(shadowSize,shadowSize);sun.shadow.normalBias=.04;
  Object.assign(sun.shadow.camera,{left:-58,right:58,top:58,bottom:-58,near:1,far:240});sun.shadow.bias=-.00025;root.add(sun,sun.target);
  // Every distant tile has a coarse silhouette; close tiles are streamed in
  // with the exact collision grid. Skirts seal mismatched LOD edges.
  const c=new THREE.Color(),grass=new THREE.Color(0x8b9861),dark=new THREE.Color(0x4d6a41),sand=new THREE.Color(0xcdb78a),hill=new THREE.Color(0x8d8c7a),soil=new THREE.Color(0xa59463);
  function vertexColor(x,z,y){
    const v=.48+.29*Math.sin(x*.043)*Math.cos(z*.038)+.19*Math.sin((x+z)*.073);c.copy(grass).lerp(dark,Math.max(0,Math.min(1,v)));
    const slope=Math.hypot(groundAt(map,x+4,z)-groundAt(map,x-4,z),groundAt(map,x,z+4)-groundAt(map,x,z-4))/8;
    c.lerp(soil,Math.max(0,Math.sin(x*.023+Math.cos(z*.04))*Math.cos(z*.027))*.5);
    if(y<7)c.lerp(sand,Math.max(0,Math.min(1,(7-y)/6)));c.lerp(hill,Math.min(.78,Math.max(0,(slope-.22)*1.35)));if(y>55)c.lerp(hill,Math.min(1,(y-55)/25));return c;
  }
  function tileGeometry(x0,z0,x1,z1,step){
    const nx=Math.ceil((x1-x0)/step),nz=Math.ceil((z1-z0)/step),pos=[],colors=[],uv=[],ix=[];
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
      const x=Math.min(x1,x0+i*step),z=Math.min(z1,z0+j*step),y=groundAt(map,x,z),col=vertexColor(x,z,y);
      pos.push(x,y,z);colors.push(col.r,col.g,col.b);uv.push(x/4,z/4);
      if(i<nx&&j<nz){const k=j*(nx+1)+i;ix.push(k,k+nx+1,k+1,k+1,k+nx+1,k+nx+2);}
    }
    const ring=[];for(let i=0;i<=nx;i++)ring.push(i);for(let j=1;j<=nz;j++)ring.push(j*(nx+1)+nx);for(let i=nx-1;i>=0;i--)ring.push(nz*(nx+1)+i);for(let j=nz-1;j>0;j--)ring.push(j*(nx+1));
    for(const k of ring){const a=3*k;pos.push(pos[a],pos[a+1]-4,pos[a+2]);colors.push(colors[a]*.72,colors[a+1]*.72,colors[a+2]*.72);uv.push(uv[k*2],uv[k*2+1]);}
    const base=(nx+1)*(nz+1);for(let i=0;i<ring.length;i++){const j=(i+1)%ring.length;ix.push(ring[i],base+i,ring[j],ring[j],base+i,base+j);}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();return g;
  }
  const groundTex=compressedTexture(textureKit,'grass')||surfaceTexture(),groundMat=mat(0xffffff,{vertexColors:true,map:groundTex,...(quality==='high'||quality==='ultra'?{bumpMap:groundTex.isCompressedTexture?surfaceTexture():groundTex,bumpScale:.08}:{})});
  const farMat=mat(0xffffff,{vertexColors:true,map:groundTex});const tile=160;
  for(let z=-map.half;z<map.half;z+=tile)for(let x=-map.half;x<map.half;x+=tile){
    const x1=Math.min(map.half,x+tile),z1=Math.min(map.half,z+tile);
    const far=new THREE.Mesh(tileGeometry(x,z,x1,z1,TERRAIN_STEP*4),farMat);far.receiveShadow=true;root.add(far);
    stream.add((x+x1)/2,(z+z1)/2,()=>{const g=tileGeometry(x,z,x1,z1,TERRAIN_STEP),mesh=new THREE.Mesh(g,groundMat);mesh.receiveShadow=true;far.visible=false;root.add(mesh);return {remove(){root.remove(mesh);g.dispose();far.visible=true;}};},{near:true});
  }
  root.userData.resources.push([null,groundMat]);
  const waves=surfaceTexture('water');waves.repeat.set(190,190);
  const water=new THREE.Mesh(new THREE.PlaneGeometry(5600,5600),new THREE.MeshStandardMaterial({color:0x318b9d,metalness:.08,roughness:.32,bumpMap:waves,bumpScale:.24,transparent:true,opacity:.92}));water.rotation.x=-Math.PI/2;water.position.y=.05;root.add(water);
  // Roads follow the surface, including slopes; no floating roads.
  const roadPos=[],roadIdx=[];
  function strip(ax,az,bx,bz,width,arr,idx,lift=.045) {
    // Clip every road polygon against the exact heightfield triangles. The road
    // is then only centimetres above ground, with no terrain intersections or
    // visible step at the road edge even on steep grades.
    const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz),ux=dx/len,uz=dz/len,nx=-uz,nz=ux,r=width/2,end=width>.5?.8:0;
    const corners=[[ax-ux*end+nx*r,az-uz*end+nz*r],[ax-ux*end-nx*r,az-uz*end-nz*r],[bx+ux*end+nx*r,bz+uz*end+nz*r],[bx+ux*end-nx*r,bz+uz*end-nz*r]];
    const minX=Math.floor((Math.min(...corners.map(p=>p[0]))+map.half)/TERRAIN_STEP),maxX=Math.floor((Math.max(...corners.map(p=>p[0]))+map.half)/TERRAIN_STEP);
    const minZ=Math.floor((Math.min(...corners.map(p=>p[1]))+map.half)/TERRAIN_STEP),maxZ=Math.floor((Math.max(...corners.map(p=>p[1]))+map.half)/TERRAIN_STEP);
    const clip=(poly,fn)=>{const out=[];if(!poly.length)return out;let a=poly.at(-1),av=fn(a);
      for(const b of poly){const bv=fn(b);if((av>=0)!==(bv>=0)){const t=av/(av-bv);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);}if(bv>=0)out.push(b);a=b;av=bv;}return out;};
    const along=p=>(p[0]-ax)*ux+(p[1]-az)*uz,side=p=>(p[0]-ax)*nx+(p[1]-az)*nz;
    const planes=[p=>along(p)+end,p=>len+end-along(p),p=>side(p)+r,p=>r-side(p)];
    for(let i=minX;i<=maxX;i++)for(let j=minZ;j<=maxZ;j++){
      const x=i*TERRAIN_STEP-map.half,z=j*TERRAIN_STEP-map.half,d=TERRAIN_STEP;
      for(let poly of [[[x,z],[x,z+d],[x+d,z]],[[x+d,z],[x,z+d],[x+d,z+d]]]){
        for(const fn of planes)poly=clip(poly,fn);
        if(poly.length<3)continue;
        const k=arr.length/3;
        for(const [X,Z] of poly)arr.push(X,groundAt(map,X,Z)+lift,Z);
        for(let t=1;t<poly.length-1;t++)idx.push(k,k+t,k+t+1);
      }
    }
  }
  function roadMesh(arr,idx,material,layer=1){
    // Depth bias prevents distant coplanar roads/shoulders from shimmering.
    material.polygonOffset=true;material.polygonOffsetFactor=-layer;material.polygonOffsetUnits=-4*layer;
    const geo=new THREE.BufferGeometry(),uv=[];for(let i=0;i<arr.length;i+=3)uv.push(arr[i]/4,arr[i+2]/4);
    geo.setAttribute('position',new THREE.Float32BufferAttribute(arr,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,material);mesh.receiveShadow=true;root.add(mesh);
  }
  const shoulders=[], shoulderIx=[];
  for(const road of map.roads){const [[ax,az],[bx,bz]]=road,w=road.width||10;strip(ax,az,bx,bz,w+2.4,shoulders,shoulderIx,.022);strip(ax,az,bx,bz,w,roadPos,roadIdx,.045);}
  const asphalt=compressedTexture(textureKit,'asphalt')||surfaceTexture('asphalt');
  const walks=[],walkIx=[];
  for(const road of map.roads){if(road.width>=8)continue;const [[ax,az],[bx,bz]]=road,dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
    for(const side of [-1,1]){
      const x=-dz/len*side*4.3,z=dx/len*side*4.3;
      for(let t=2;t<len-2;t+=4){const stop=Math.min(len-2,t+4),mid=(t+stop)/2;
        if(roadClearance(ax+x+dx*mid/len,az+z+dz*mid/len)<1.0)continue;
        strip(ax+x+dx*t/len,az+z+dz*t/len,ax+x+dx*stop/len,az+z+dz*stop/len,1.2,walks,walkIx,.06);
      }
    }
  }
  roadMesh(walks,walkIx,mat(0xaaa79a,{side:THREE.DoubleSide}),3);
  roadMesh(shoulders,shoulderIx,mat(0x9a8b6b,{side:THREE.DoubleSide,map:asphalt}),1);
  roadMesh(roadPos,roadIdx,mat(0x575c60,{side:THREE.DoubleSide,map:asphalt}),2);
  const pavement=[],interior=[],trim=[],roofs=[],build=[],roofBuild=[],facades=[],furniture=[],furnitureDetail=[];
  const breakables=new Map(),breakGroups=new Map(),courtyards=[],planterLeaves=[];
  for(const b of map.colliders){
    if(b.breakId){
      const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2;
      const key=(b.type==='glass'?'glass':'solid')+':'+Math.floor(x/160)+':'+Math.floor(z/160);
      if(!breakGroups.has(key))breakGroups.set(key,[]);
      breakGroups.get(key).push({id:b.breakId,x,z,y:(b.minY+b.maxY)/2,w:b.maxX-b.minX,h:b.maxY-b.minY,d:b.maxZ-b.minZ,color:b.color});continue;
    }
    if(b.type==='trunk'||b.type==='rock')continue;
    if(b.type==='planter'||b.type==='streetbench'){
      const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2,y=(b.minY+b.maxY)/2,w=b.maxX-b.minX,d=b.maxZ-b.minZ,h=b.maxY-b.minY;
      courtyards.push({x,y,z,w,h,d,color:b.color});
      if(b.type==='planter'){
        courtyards.push({x,y:b.maxY-.005,z,w:w*.87,h:.018,d:d*.83,color:0x534d3e});
        if(quality!=='low')for(let j=0;j<5;j++)planterLeaves.push({x:x+(j-2)*.19,y:b.maxY+.10,z:z+Math.sin(j*2.7)*.12,w:.16,h:.12,d:.14,color:[0x678249,0x879b5b,0x536b37][j%3]});
      }else for(let j=0;j<4;j++)courtyards.push({x,y:b.maxY+.005,z:z+(j-1.5)*d/4,w:w*.96,h:.025,d:d/4-.025,color:0xb29b73});
      continue;
    }
    if(b.type==='streetlamp'){
      const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2,y=b.maxY;
      trim.push({x:x+.32,y:y-.08,z,w:.77,h:.10,d:.10,color:0x536564});
      furnitureDetail.push({x:x+.69,y:y-.13,z,w:.35,h:.12,d:.24,color:0xd7d6b2});
    }
    if(['bed','desk','shelf','warehousecrate','sofa','counter','fridge'].includes(b.type)){
      const x=(b.minX+b.maxX)/2,y=(b.minY+b.maxY)/2,z=(b.minZ+b.maxZ)/2,w=b.maxX-b.minX,h=b.maxY-b.minY,d=b.maxZ-b.minZ;
      furniture.push({x,y,z,w,h,d,color:b.color});
      if(b.type==='bed'){furnitureDetail.push({x,y:b.maxY+.06,z,w:w*.96,h:.12,d:d*.93,color:0xd3c8b6},{x,y:b.maxY+.13,z:z-d*.33,w:.94,h:.14,d:.48,color:0xe6ddd1});}
      if(b.type==='sofa'){furnitureDetail.push({x,y:b.maxY+.23,z:z+d*.36,w:w,h:.48,d:.20,color:0x52635d},{x:x-w*.43,y:b.maxY+.13,z,w:.24,h:.26,d,color:0x52635d},{x:x+w*.43,y:b.maxY+.13,z,w:.24,h:.26,d,color:0x52635d});}
      if(b.type==='fridge')furnitureDetail.push({x:x+w*.30,y:y+.26,z:z-d*.51,w:.04,h:.35,d:.05,color:0x66736f},{x,y:b.minY+h*.67,z:z-d*.51,w:w*.96,h:.025,d:.025,color:0x616b6a});
      if(b.type==='counter')for(const sign of [-1,1])furnitureDetail.push({x:x+sign*w*.23,y:b.minY+h*.55,z:z-d/2-.015,w:w*.44,h:h*.72,d:.035,color:0x9b927d},{x:x+sign*w*.23,y:b.minY+h*.70,z:z-d/2-.04,w:.16,h:.035,d:.035,color:0xc8c9bb});
      if(b.type==='desk'||b.type==='counter'){
        // Small surface items sit on existing furniture only; never block a doorway.
        for(let j=0;j<3;j++)furnitureDetail.push({x:x-w*.30+j*.085,y:b.maxY+.09,z:z+d*.22,w:.071,h:.045,d:.16,color:[0x667b84,0xad9e79,0x996d54][j]});
      }
      if(b.type==='shelf'){for(let j=0;j<5;j++)furnitureDetail.push({x:x-w*.38+j*w*.17,y:b.minY+h*.52,z:z+d*.51,w:w*.14,h:h*.22,d:.028,color:[0x918d65,0x5c7b85,0x997153,0x626f57,0xb4a68d][j]});}
      if(b.type==='desk'||b.type==='counter')furnitureDetail.push({x,y:b.maxY+.055,z,w:w+.08,h:.11,d:d+.09,color:0x8b7251});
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
      for(const dx of [-(h.door||2.5)/2-.10,(h.door||2.5)/2+.10])trim.push({x:h.x+dx,y:h.y+1.34,z:h.z+side*(h.d/2+.23),w:.15,h:2.67,d:.12,color:0x64594b});
      trim.push({x:h.x,y:h.y+2.72,z:h.z+side*(h.d/2+.23),w:(h.door||2.5)+.36,h:.18,d:.13,color:0x64594b});
      for(const dx of [-1,1])facades.push({x:h.x+dx*(h.w/2-.13),y:h.y+h.h/2,z:h.z+side*h.d/2,w:.3,h:h.h,d:.48,color:0xa49d8c});
      trim.push({x:h.x,y:h.y+h.h-.23,z:h.z+side*(h.d/2+.23),w:h.w+.26,h:.15,d:.13,color:0x938777});
    }
    if(h.w>=11){const door=h.door||2.5,span=(h.w-door)/2,win=Math.min(1.85,span*.52);
      for(const sign of [-1,1]){const x=h.x+sign*(h.w+door)/4,z=h.z+h.d/2+.20;
        for(const side of [-1,1])trim.push({x:x+side*win/2,y:h.y+1.68,z,w:.10,h:1.42,d:.10,color:0x554c40});
        trim.push({x,y:h.y+1,z,w:win+.22,h:.12,d:.25,color:0xb7b49f},{x,y:h.y+2.36,z,w:win+.14,h:.11,d:.10,color:0x554c40});
      }
    }
    if(h.style==='apartment')for(const side of [-1,1])for(const k of [-1,1]){
      facades.push({x:h.x+k*h.w*.27,y:h.y+h.h+1.8,z:h.z+side*(h.d/2+.20),w:k===0?.6:1.2,h:1.15,d:.06,color:0x304b54});
      trim.push({x:h.x+k*h.w*.27,y:h.y+h.h+1.18,z:h.z+side*(h.d/2+.23),w:1.35,h:.11,d:.16,color:0xb7b7a5});
    }
    // Door-side hardware, sun-faded lower foundation, fascia and decorative plates
    // all hug the authoritative wall, not the traversable opening.
    const plateX=h.x+(h.door||2.5)/2+.49;
    trim.push({x:plateX,y:h.y+2.22,z:h.z+h.d/2+.19,w:.25,h:.16,d:.055,color:0x364d54},
      {x:h.x-h.w*.36,y:h.y+.26,z:h.z+h.d/2+.18,w:h.w*.21,h:.37,d:.028,color:0x8f8776},
      {x:h.x+h.w*.36,y:h.y+.26,z:h.z+h.d/2+.18,w:h.w*.21,h:.37,d:.028,color:0x8f8776});
    if(h.style==='warehouse')for(let j=0;j<5;j++)trim.push({x:h.x-h.w*.43+j*h.w*.086,y:h.y+h.h-.64,z:h.z+h.d/2+.19,w:.06,h:.8,d:.035,color:0x647276});
    if(h.style==='market')trim.push({x:h.x+h.w*.26,y:h.y+2.55,z:h.z+h.d/2+.25,w:2.3,h:.45,d:.09,color:0xe7c897});
    roofs.push({x:h.x+h.w*.3,y:h.y+h.h+.6,z:h.z+h.d*.25,w:1.1,h:.6,d:1.1,color:0x5b635e});
  }
  const glassMat=mat(0x83c0cc,{transparent:true,opacity:.32,roughness:.2,depthWrite:false}),solidMat=mat(0xffffff);
  for(const [key,items] of breakGroups){const mesh=instances(root,boxGeo.clone(),key.startsWith('glass')?glassMat:solidMat,items,false);items.forEach((o,i)=>{const matrix=new THREE.Matrix4();mesh.getMatrixAt(i,matrix);breakables.set(o.id,{mesh,i,matrix,hidden:false});});}
  natureChunks(root,boxGeo.clone(),tiledMaterial('wall',3.5,backend),build,true);
  natureChunks(root,boxGeo.clone(),tiledMaterial('roof',3.2,backend),roofBuild,true);
  natureChunks(root,boxGeo.clone(),mat(0xffffff),pavement);
  natureChunks(root,boxGeo.clone(),tiledMaterial('floor',3.1,backend),interior);
  natureChunks(root,boxGeo.clone(),tiledMaterial('wall',3.5,backend),furniture,true);natureChunks(root,boxGeo.clone(),mat(0xffffff),furnitureDetail,false,true);
  natureChunks(root,boxGeo.clone(),mat(0xffffff),trim,false,true);
  natureChunks(root,boxGeo.clone(),tiledMaterial('wall',3.5,backend),facades,false,true);
  natureChunks(root,boxGeo.clone(),mat(0xffffff),roofs,true);
  natureChunks(root,boxGeo.clone(),mat(0xffffff),courtyards,true);
  natureChunks(root,irregularGeometry(new THREE.IcosahedronGeometry(1,1),.25,30),mat(0xffffff),planterLeaves,false,true);
  const ladderParts=[];for(const l of map.ladders||[]){for(const x of [-.38,.38])ladderParts.push({x:l.x+x,y:(l.bottom+l.top)/2,z:l.z,w:.065,h:l.top-l.bottom,d:.065,color:0xb3b7ad});for(let y=l.bottom+.3;y<l.top;y+=.36)ladderParts.push({x:l.x,y,z:l.z,w:.76,h:.055,d:.075,color:0xb3b7ad});}instances(root,boxGeo.clone(),mat(0xffffff,{metalness:.28}),ladderParts);
  // Airfield runway and markings.
  const air=map.locations.find(p=>p.kind==='airfield');
  const runway=[],runIx=[];strip(air.x-105,air.z,air.x+105,air.z,19,runway,runIx);
  const rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.Float32BufferAttribute(runway,3));rg.setIndex(runIx);rg.computeVertexNormals();root.add(new THREE.Mesh(rg,mat(0x41494c,{side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-12})));
  const marks=[];for(let x=air.x-96;x<air.x+96;x+=13)marks.push({x,y:groundAt(map,x,air.z)+.18,z:air.z,w:6,h:.035,d:.4,color:0xe1ded2});
  instances(root,boxGeo.clone(),mat(0xffffff),marks);
  // Farm plots and coastal piers are visually distinct, with the same terrain surface.
  const farm=map.locations.find(p=>p.kind==='farm'), farms=[];
  for(let j=0;j<11;j++){const x=farm.x-65+j*6,z=farm.z+64;farms.push({x,y:groundAt(map,x,z)+.045,z,w:3.2,h:.08,d:22,color:j%2?0xa58e48:0x94733e});}
  instances(root,boxGeo.clone(),mat(0xffffff),farms);
  // Directional road markings sampled along the road, so no floating strips.
  const lane=[],laneIx=[];
  for(const road of map.roads){if(road.width<8)continue;const [[ax,az],[bx,bz]]=road,dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
    for(let t=7;t<len-5;t+=14)strip(ax+dx*t/len,az+dz*t/len,ax+dx*(t+4)/len,az+dz*(t+4)/len,.18,lane,laneIx,.062);
  }
  roadMesh(lane,laneIx,mat(0xd3caa3,{side:THREE.DoubleSide}),4);

  // Painted stop lines and pedestrian crossings conform to the actual road mesh.
  const crossing=[],crossIx=[];
  for(const road of map.roads){if(road.width!==6)continue;
    const [[ax,az],[bx,bz]]=road,dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);if(len<16)continue;
    const ux=dx/len,uz=dz/len;
    for(const t of [6,len-6]){const X=ax+ux*t,Z=az+uz*t;for(let j=-2;j<=2;j++)strip(X-ux*.8-uz*j*.90,Z-uz*.8+ux*j*.90,X+ux*.8-uz*j*.90,Z+uz*.8+ux*j*.90,.37,crossing,crossIx,.067);}
  }
  roadMesh(crossing,crossIx,mat(0xcbd0c8,{side:THREE.DoubleSide}),5);
  const trunks=[],pines=[],oak=[],rocks=[],leaves=[];
  for(const p of map.nature){
    let {x,y,z,s,rot,kind}=p;
    if(kind==='rock'){rocks.push({x,y:y+.7*s,z,w:1.45*s,h:1.05*s,d:1.2*s,rot,color:0x818777});continue;}
    trunks.push({x,y:y+2.4*s,z,w:.36*s,h:4.8*s,d:.36*s,rot,color:0x746047});
    if(kind==='pine'){for(let i=0;i<3;i++)pines.push({x,y:y+(3.6+i*1.3)*s,z,w:(2.4-i*.48)*s,h:3.3*s,d:(2.4-i*.48)*s,rot,color:[0x3d6940,0x517b40,0x62864a][i]});}
    else if(kind==='palm'){for(let i=0;i<6;i++){let a=rot+i*Math.PI/3;leaves.push({x:x+Math.cos(a)*1.4*s,y:y+4.95*s,z:z+Math.sin(a)*1.4*s,w:2.5*s,h:.22*s,d:.48*s,rot:-a,color:0x628b42});}}
    else{for(let i=0;i<6;i++){const a=rot+i*1.256,r=i===5?0:1.02;oak.push({x:x+Math.cos(a)*r*s,y:y+(i===5?5.65:4.7+Math.sin(i*2)*.6)*s,z:z+Math.sin(a)*r*s,w:1.65*s,h:1.65*s,d:1.73*s,rot:a,color:[0x436c38,0x648747,0x7b9851,0x57763c,0x6b873e,0x759550][i]});}}
  }
  natureChunks(root,new THREE.CylinderGeometry(.66,1,1,10),mat(0xffffff,{roughness:1}),trunks,quality==='high'||quality==='ultra');
  natureChunks(root,irregularGeometry(new THREE.ConeGeometry(1,1,17,5),.34,38),mat(0xffffff,{roughness:1}),pines,quality==='high'||quality==='ultra');
  natureChunks(root,irregularGeometry(new THREE.IcosahedronGeometry(1,quality==='ultra'?2:1),.22,29),mat(0xffffff,{roughness:1}),oak,quality==='high'||quality==='ultra');
  natureChunks(root,irregularGeometry(new THREE.DodecahedronGeometry(1,1),.46,22),mat(0xffffff,{roughness:1}),rocks,quality==='high'||quality==='ultra');
  natureChunks(root,new THREE.SphereGeometry(1,6,4),mat(0xffffff),leaves);
  const scrub=[],rand=seeded(49);
  for(let i=0;i<4200;i++){const x=(rand()-.5)*1800,z=(rand()-.5)*1800,y=groundAt(map,x,z);if(y<5||roadDistance(x,z)<8||[...map.locations,...map.districts].some(p=>Math.hypot(x-p.x,z-p.z)<(p.kind==='hamlet'?55:116)))continue;scrub.push({x,y:y+.18,z,w:.4+rand()*.6,h:.28+rand()*.28,d:.4+rand()*.7,color:rand()<.5?0x849447:0x5d833c});}
  natureChunks(root,new THREE.IcosahedronGeometry(1,0),mat(0xffffff),scrub,false,true);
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
    if(phase!==weather){weather=phase;sun.intensity=[2.35,1.4,.85][phase];hemi.intensity=[1.55,1.45,1.25][phase];sun.color.setHex([0xffedd0,0xc9d9e6,0xeabe8c][phase]);const top=[0x377dc0,0x6a818e,0x536e92][phase],hor=[0xd6e6eb,0xb5c5ca,0xe7ba9a][phase];if(sky.userData.setColors)sky.userData.setColors(top,hor);else{sky.material.uniforms.top.value.setHex(top);sky.material.uniforms.horizon.value.setHex(hor);}scene.fog.color.setHex([0xc4d6de,0xa9bbc0,0xc4b0a4][phase]);scene.fog.near=[430,100,260][phase];scene.fog.far=[1850,680,1150][phase];rain.visible=phase===1&&rainCount>0;}
    if(rain.visible){rain.position.copy(cam);for(let i=0;i<drops.length;i++){const a=drops[i],y=(a[1]-now*.011)%18;const h=(y+18)%18-7,k=i*6;rainPos[k]=a[0];rainPos[k+1]=h;rainPos[k+2]=a[2];rainPos[k+3]=a[0]+.12;rainPos[k+4]=h-.54;rainPos[k+5]=a[2];}rainGeo.attributes.position.needsUpdate=true;}
  }
  let lastOcclusion=0;
  const cameraPoint={x:0,y:0,z:0},boxBounds=new THREE.Box3();
  function cullDecoration(cam,now){
    if(now-lastOcclusion<320)return;lastOcclusion=now;
    const blockers=[...nearbyBoxes(map,cam.x,cam.z,13)].filter(b=>!b.breakId&&b.maxY-b.minY>2.2&&Math.max(b.maxX-b.minX,b.maxZ-b.minZ)>3);
    cameraPoint.x=cam.x;cameraPoint.y=cam.y;cameraPoint.z=cam.z;
    for(const mesh of root.userData.decor){
      // Whole tile batches are usually visible; hide only when all AABB corners are behind the same solid.
      if(!blockers.length){mesh.visible=true;continue;}
      let p=mesh.userData.occlusionCorners;if(!p){boxBounds.setFromObject(mesh);p=[];for(const x of [boxBounds.min.x,boxBounds.max.x])for(const y of [boxBounds.min.y,boxBounds.max.y])for(const z of [boxBounds.min.z,boxBounds.max.z])p.push({x,y,z});mesh.userData.occlusionCorners=p;}
      mesh.visible=!blockers.some(b=>occludedByBox(cameraPoint,p,b));
    }
  }
  return {root,sky,sun,packs,loot,updateZone,updateBroken(ids){for(const [id,o] of breakables){const hidden=ids.has(id);if(hidden===o.hidden)continue;o.hidden=hidden;o.mesh.setMatrixAt(o.i,hidden?new THREE.Matrix4().makeScale(0,0,0):o.matrix);o.mesh.instanceMatrix.needsUpdate=true;}},streamStats:stream.stats,updateVisuals(cam,now,timeLeft){stream.update(cam.x,cam.z,cam.y-groundAt(map,cam.x,cam.z));cullDecoration(cam,now);updateGrass(cam);waves.offset.set(now*.000012,now*.000008);updateWeather(cam,now,timeLeft);},dispose(){scene.remove(root);stream.dispose();const gs=new Set(),ms=new Set();for(const [g,m] of root.userData.resources){if(g)gs.add(g);if(m)ms.add(m);}root.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.material)for(const m of [].concat(o.material))ms.add(m);});gs.forEach(g=>g.dispose());const textures=new Set();ms.forEach(m=>{if(m.map)textures.add(m.map);if(m.bumpMap)textures.add(m.bumpMap);m.dispose();});textures.forEach(t=>t.dispose());sun.shadow.dispose();}};
}
