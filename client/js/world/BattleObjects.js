import * as THREE from 'three';
import { ARSENAL } from '../../shared/expansion.js';
const palette={gun:0x4b8ac4,ammo:0xab8d53,med:0x5a9e80,armor:0x92adb7,frag:0x6c8358,scope:0xc1a0e1,grip:0x8c98a7,stabilizer:0x7bb8c2,quickmag:0xe6bf6a,pack:0x8e7861,crate:0x665740,drop:0xe59c40};
const materials=new Map(), geos=new Map();
function material(color){if(!materials.has(color))materials.set(color,new THREE.MeshStandardMaterial({color,roughness:.72,metalness:.12}));return materials.get(color);}
function geo(w,h,d){const k=[w,h,d].join(':');if(!geos.has(k))geos.set(k,new THREE.BoxGeometry(w,h,d));return geos.get(k);}
function box(g,w,h,d,x,y,z,c){const m=new THREE.Mesh(geo(w,h,d),material(c));m.position.set(x,y,z);m.castShadow=false;m.receiveShadow=true;g.add(m);return m;}
function tube(g,r,w,x,y,z,color,rot=0){const k='c:'+r+':'+w;if(!geos.has(k))geos.set(k,new THREE.CylinderGeometry(r,r,w,12));const m=new THREE.Mesh(geos.get(k),material(color));m.position.set(x,y,z);m.rotation.z=rot;g.add(m);return m;}
function item(o){const g=new THREE.Group(),c=palette[o.kind]||0xcccccc;
  if(o.kind==='gun'){const w=ARSENAL[o.key],family=w?.family||'ar',len=family==='sn'?1.15:family==='smg'?.65:.93;
    box(g,.15,.13,len*.52,0,.16,.02,0x4e5860);box(g,.065,.065,len*.42,0,.18,-len*.45,0x2a3035);box(g,.16,.13,len*.28,0,.15,len*.38,0x48535a);box(g,.10,.18,.15,0,.09,.05,0x273138);box(g,.06,.07,.17,0,.25,-.08,c);if(family==='sn')tube(g,.045,.23,0,.26,.02,0x252a2c,0).rotation.x=Math.PI/2;
  }else if(o.kind==='crate'||o.kind==='drop'){
    box(g,1.35,.65,.85,0,.32,0,c);box(g,1.4,.12,.9,0,.67,0,0x333d38);for(const x of [-.48,.48])box(g,.12,.70,.89,x,.35,0,0x9d8e6d);
    if(o.kind==='drop'){box(g,.75,.05,.75,0,.74,0,0xffc264);}
  }else if(o.kind==='med'){
    box(g,.45,.16,.30,0,.09,0,0xe8e7da);box(g,.06,.02,.2,0,.18,0,0x9b3030);box(g,.20,.02,.06,0,.185,0,0x9b3030);
  }else if(o.kind==='frag'){tube(g,.085,.17,0,.1,0,c);box(g,.04,.05,.08,0,.21,0,0x303b35);}
  else if(['scope','grip','stabilizer','quickmag'].includes(o.kind)){tube(g,.06,.27,0,.1,0,c).rotation.x=Math.PI/2;box(g,.13,.06,.13,0,.04,0,0x38464b);}
  else{box(g,o.kind==='pack'?.42:.30,.17,o.kind==='armor'?.38:.28,0,.10,0,c);}
  return g;
}
function vehicle(v){const g=new THREE.Group(),dark=0x30383a,c=v.paint??(v.kind==='bike'?0xb18f54:v.kind==='boat'?0x497d8c:0x6a7b68);
  if(v.kind==='boat'){box(g,1.7,.45,3.8,0,.26,0,c);box(g,1.42,.10,3.30,0,.50,0,0xd0c3a6);box(g,1.0,.45,.45,0,.75,.3,dark);box(g,.7,.4,.4,0,.72,-.75,0x55747a);box(g,.45,.6,.55,0,.52,1.85,dark);}
  else if(v.kind==='bike'){box(g,.42,.56,1.7,0,.77,0,c);box(g,.45,.16,.56,0,1.1,.30,dark);box(g,.86,.065,.10,0,1.18,-.62,dark);for(const z of [-.87,.87])tube(g,.36,.19,0,.37,z,dark,Math.PI/2);}
  else{box(g,1.75,.46,3.3,0,.58,0,c);box(g,1.5,.55,1.05,0,1.02,.15,0x4d656a);box(g,1.67,.14,1.6,0,1.37,.12,c);box(g,1.76,.08,.24,0,.53,-1.72,dark);for(const x of [-.95,.95])for(const z of [-1.12,1.12]){tube(g,.39,.27,x,.40,z,dark,Math.PI/2);tube(g,.2,.29,x,.4,z,0x798384,Math.PI/2);}}
  return g;
}
function aircraft(){
  const g=new THREE.Group(),c=0x73838a,d=0x36444c;
  const body=tube(g,1.55,15,0,0,0,c);body.rotation.x=Math.PI/2;
  const nose=new THREE.Mesh(new THREE.SphereGeometry(1.54,16,10),material(c));nose.scale.z=1.65;nose.position.z=-7;g.add(nose);
  const glass=new THREE.Mesh(new THREE.SphereGeometry(1.15,12,8),material(0x2d5364));glass.scale.set(1,.48,.7);glass.position.set(0,.95,-7.75);g.add(glass);
  box(g,27,.4,4.5,0,.35,-.5,c);box(g,10,.3,2.5,0,.7,6.2,c);box(g,.5,4,3,0,2,6.1,d);
  for(const x of [-9,-4.5,4.5,9]){const engine=tube(g,.7,3,x,-.25,-1.7,d);engine.rotation.x=Math.PI/2;box(g,.14,3.2,.12,x,-.25,-3.35,d);box(g,3.2,.14,.12,x,-.25,-3.35,d);}
  for(const x of [-13.4,13.4])box(g,.24,.26,.4,x,.45,-1,x<0?0xff4242:0x5af397);
  return g;
}
function fallingCrate(o){const g=item({kind:'drop'}),canopy=new THREE.Mesh(new THREE.SphereGeometry(2.5,20,10,0,Math.PI*2,0,Math.PI/2),material(0xdeab55));canopy.scale.y=.55;canopy.position.y=4;g.add(canopy);
  for(const x of [-2,2])for(const z of [-1.2,1.2]){const a=new THREE.Vector3(x,4,z),b=new THREE.Vector3(x*.25,.68,z*.25),geo=new THREE.BufferGeometry().setFromPoints([a,b]);g.add(new THREE.Line(geo,new THREE.LineBasicMaterial({color:0xf2d6a2})));}return g;
}
function flag(o){const g=new THREE.Group();box(g,.08,2.5,.08,0,1.25,0,0x9da6a4);box(g,.9,.65,.04,.45,2.05,0,o.team===0?0xe06959:0x459ce0);tube(g,.55,.1,0,.05,0,0x556065);return g;}
export class BattleObjects{
  constructor(scene){this.scene=scene;this.loot=new Map();this.vehicles=new Map();this.air=new Map();this.flags=new Map();this.lifts=new Map();}
  sync(rows,vehicles,flight,cargo,flags,lifts){
    const update=(map,list,make)=>{const ids=new Set();for(const o of list||[]){ids.add(o.id);let m=map.get(o.id);if(m&&m.userData.paint!==o.paint){this.scene.remove(m);map.delete(o.id);m=null;}if(!m){m=make(o);m.userData.paint=o.paint;map.set(o.id,m);this.scene.add(m);}m.position.set(o.x,o.y+.04,o.z);if(o.yaw!==undefined)m.rotation.y=o.yaw;}
      for(const [id,m] of map)if(!ids.has(id)){this.scene.remove(m);map.delete(id);}};
    if(Array.isArray(rows))update(this.loot,rows,item);update(this.vehicles,vehicles,vehicle);
    const air=[];if(flight?.active)air.push({...flight,id:'transport'});if(cargo?.plane)air.push({...cargo.plane,id:'supply'});if(cargo?.drop)air.push({...cargo.drop,id:'crate'});
    update(this.air,air,o=>o.id==='crate'?fallingCrate(o):aircraft());update(this.flags,flags,flag);update(this.lifts,lifts,()=>{const g=new THREE.Group();box(g,2.4,.15,2.4,0,-.13,0,0x75858a);for(const x of [-1.1,1.1])box(g,.08,.95,2.3,x,.45,0,0xa0b1b5);return g;});
  }
}
