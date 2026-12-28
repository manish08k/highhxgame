import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {ViewModel} from '../weapons/ViewModel.js';
import {paintGun} from '../world/MaterialKit.js';
import {gunSkin} from '../../shared/cosmetics.js';

// Bake existing fictional weapon mesh families into a handful of shared
// material batches. Remote players use the same shape as the lobby, without
// allocating a separate first-person scene or hundreds of draw calls each.
let templates;
const shared=new Set();
export const isWorldWeaponGeometry=g=>shared.has(g);
function loadTemplates(){
  if(templates)return templates;
  templates={};
  const vm=new ViewModel();
  for(const [id,m] of Object.entries(vm.models)){
    const byMaterial=new Map(),root=m.group;
    root.updateWorldMatrix(true,true);
    const inverse=root.matrixWorld.clone().invert(),matrix=new THREE.Matrix4();
    root.traverse(o=>{
      if(!o.isMesh||o.userData.hand||!o.visible||o.name.startsWith('attachment-'))return;
      const geometry=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
      geometry.applyMatrix4(matrix.multiplyMatrices(inverse,o.matrixWorld));
      const mat=o.material,entry=byMaterial.get(mat)||{geometries:[],role:o.userData.paintRole};
      entry.geometries.push(geometry);byMaterial.set(mat,entry);
    });
    const parts=[];
    for(const [material,{geometries,role}] of byMaterial){
      const geometry=mergeGeometries(geometries);geometries.forEach(g=>g.dispose());
      if(geometry){shared.add(geometry);parts.push({geometry,material,role});}
    }
    templates[id]={parts,muzzle:m.muzzle.position.clone().multiplyScalar(.8)};
  }
  return templates;
}
export function replaceWorldWeapon(model,id){
  const a=model.userData,entry=loadTemplates()[id]||loadTemplates().ar;
  for(const child of a.gun.children)child.traverse(o=>o.material?.dispose());
  a.gun.clear();
  const skin=gunSkin(a.look.guns[id]);
  for(const p of entry.parts){
    const mat=p.material.clone();
    if(['primary','secondary','accent'].includes(p.role))paintGun(mat,skin,p.role);
    const mesh=new THREE.Mesh(p.geometry,mat);mesh.scale.setScalar(.8);mesh.castShadow=a.lod!==2;mesh.receiveShadow=true;a.gun.add(mesh);
  }
  a.weaponFamily=id;a.weaponMuzzle=entry.muzzle.clone();
  a.muzzle.position.copy(entry.muzzle).add(a.gun.position);
}
