import * as THREE from 'three';
// The licensed/creator-supplied asset slot is separate from the procedural fallback.
let source, cloneRig;const lodGeometry=[];const shared=new Set();
export const isShellGeometry=g=>shared.has(g);
export async function preloadShell(){
  try{
    const [{GLTFLoader},{clone}]=await Promise.all([import('three/addons/loaders/GLTFLoader.js'),import('three/addons/utils/SkeletonUtils.js')]);
    const gltf=await new GLTFLoader().loadAsync(new URL('../../assets/operator-shell.glb',import.meta.url).href);
    source=gltf.scene;cloneRig=clone;source.traverse(o=>{if(o.geometry){shared.add(o.geometry);lodGeometry[0]=o.geometry;}});
    await Promise.allSettled(['medium','low'].map(async(name,index)=>{
      const asset=await new GLTFLoader().loadAsync(new URL('../../assets/operator-shell-'+name+'.glb',import.meta.url).href);
      asset.scene.traverse(o=>{if(o.isSkinnedMesh){shared.add(o.geometry);lodGeometry[index+1]=o.geometry;}});
    }));
    return true;
  }catch(err){console.warn('Using legacy operator shell:',err);return false;}
}
export function installShell(root,body,uniform,legacy){
  if(!source||!cloneRig)return;
  const shell=cloneRig(source),bones=new Map();
  shell.traverse(o=>{if(o.isBone)bones.set(o.name,o);if(o.isSkinnedMesh){o.material=uniform;o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;}});
  if(!['Torso','Thigh_L','Shin_L','UpperArm_L','Forearm_L','Thigh_R','Shin_R','UpperArm_R','Forearm_R'].every(n=>bones.has(n)))return;
  root.add(shell);for(const mesh of legacy)mesh.visible=false;
  body.shell={shell,bones};
}
const matrix=new THREE.Matrix4(),inverse=new THREE.Matrix4(),flip=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI);
function copyRelative(bone,node,rootInverse,armLength=0){
  matrix.multiplyMatrices(rootInverse,node.matrixWorld);matrix.decompose(bone.position,bone.quaternion,bone.scale);
  if(armLength){bone.quaternion.multiply(flip);bone.scale.y/=armLength;}
}
export function syncShell(model){
  const a=model.userData;if(!a.shell)return;
  model.updateWorldMatrix(true,true);inverse.copy(model.matrixWorld).invert();
  const b=a.shell.bones;copyRelative(b.get('Torso'),a.upper,inverse);
  for(let i=0;i<2;i++){const suffix=i===0?'L':'R';copyRelative(b.get('Thigh_'+suffix),a.legs[i],inverse);copyRelative(b.get('Shin_'+suffix),a.knees[i],inverse);copyRelative(b.get('UpperArm_'+suffix),a.arms[i].u,inverse,.26);copyRelative(b.get('Forearm_'+suffix),a.arms[i].f,inverse,.25);}
}

export function setShellLOD(model,level){const s=model.userData.shell;if(!s)return;const geometry=lodGeometry[level]||lodGeometry[0];if(geometry)s.shell.traverse(o=>{if(o.isSkinnedMesh)o.geometry=geometry;});}
