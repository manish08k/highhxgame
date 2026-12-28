import * as THREE from 'three';

// Artist-authored and textured tactical character. All data is local; no
// runtime third-party model service or account is required.
let source, cloneRig, pending, state='loading';
export const tacticalStatus=()=>state;
const shared=new Set();
export const isTacticalGeometry=g=>shared.has(g);
const assetURL=new URL('../../assets/hx-tactical-v1.glb',import.meta.url).href;
export async function preloadTactical(){
  if(source)return true;
  if(pending)return pending;
  const retry=state==='failed';state='loading';
  pending=(async()=>{
    try{
      const [{GLTFLoader},{clone}]=await Promise.all([import('three/addons/loaders/GLTFLoader.js'),import('three/addons/utils/SkeletonUtils.js')]);
      // A unique filename avoids stale deployment/cache collisions with the old shell.
      const response=await fetch(assetURL,{cache:retry?'reload':'force-cache'});
      if(!response.ok)throw Error('character download HTTP '+response.status);
      const bytes=await response.arrayBuffer();
      if(new DataView(bytes).getUint32(0,true)!==0x46546c67)throw Error('character response is not a GLB');
      const gltf=await new GLTFLoader().parseAsync(bytes,new URL('.',assetURL).href);
      const bones=new Set(),geometries=[];
      gltf.scene.traverse(o=>{if(o.isBone)bones.add(boneKey(o.name));if(o.isSkinnedMesh)geometries.push(o.geometry);});
      if(!['Hips','Head','LeftArm','RightArm','LeftHand','RightHand','LeftUpLeg','RightUpLeg','LeftFoot','RightFoot'].every(k=>bones.has(k))||geometries.length<5)throw Error('incomplete tactical rig');
      for(const g of geometries)shared.add(g);
      source=gltf.scene;cloneRig=clone;state='ready';return true;
    }catch(e){state='failed';console.error('HIGHHX tactical character failed:',e);return false;}
    finally{pending=null;}
  })();
  return pending;
}
const boneKey=name=>name.replace(/^mixamorig:?/,'').replace(/_\d+$/,'');
const axisUp=new THREE.Vector3(0,1,0),axisDown=new THREE.Vector3(0,-1,0);
const white=new THREE.Color(0xffffff);
function tint(mat,style,look,packStyle){
  const m=mat.clone(),name=m.name;
  // Keep the author's baked microdetail. Change the colourway, not the anatomy.
  if(name==='Mil_Suit_R5')m.color.setHex(style.cloth).lerp(white,.55);
  else if(name.includes('Plate'))m.color.setHex(style.vest).lerp(white,.62);
  else if(name.includes('Pads'))m.color.setHex(style.plate).lerp(white,.65);
  else if(name.includes('Puches'))m.color.setHex(packStyle.color).lerp(white,.65);
  else if(name==='GreenCap')m.color.setHex(style.cloth).lerp(white,.60);
  // This character wears an authored balaclava, cap and communications headset.
  // Leave eye/skin atlas untouched; colouring the whole map produces unnatural eyes.
  m.roughness=Math.max(.54,m.roughness);m.metalness=Math.min(.26,m.metalness);
  return m;
}
function group(parent,x=0,y=0,z=0){const g=new THREE.Group();g.position.set(x,y,z);parent.add(g);return g;}
export function buildTacticalBody(root,look,style,packStyle){
  if(!source||look.body==='legacy')return null;
  const rig=cloneRig(source),bones=new Map(),rest=new Map(),meshes=[],materials=new Map();let skeleton=null;
  // Capture bind transforms before parenting into a moving player.
  rig.updateMatrixWorld(true);
  rig.traverse(o=>{
    if(o.isBone){const key=boneKey(o.name);bones.set(key,o);rest.set(key,{position:o.getWorldPosition(new THREE.Vector3()),rotation:o.getWorldQuaternion(new THREE.Quaternion())});}
    if(o.isSkinnedMesh){
      const name=o.material.name;
      if(!materials.has(name))materials.set(name,tint(o.material,style,look,packStyle));
      o.material=materials.get(name);o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;
      o.userData.tacticalLOD=Number(o.name.match(/LOD(\d+)$/)?.[1]||0);o.visible=o.userData.tacticalLOD===0;
      if(!skeleton)skeleton=o.skeleton;else o.bind(skeleton,o.bindMatrix);
      meshes.push(o);
    }
  });
  // Existing gameplay/IK drivers (in metres). No placeholder geometry is created.
  const upper=group(root),aim=group(upper,0,1.455,0),headPivot=group(upper,0,1.57,0);
  const legs=[],knees=[],feet=[],arms=[];
  for(const side of [-1,1]){
    const leg=group(root,side*.105,.92,0),knee=group(leg,0,-.42,0),foot=group(knee,0,-.36,0);
    legs.push(leg);knees.push(knee);feet.push(foot);
    arms.push({side,u:group(aim),f:group(aim),hand:group(aim),elbow:group(aim)});
  }
  root.add(rig);
  const bindings=[];
  const bind=(key,driver,next,axis)=>{
    const r=rest.get(key), offset=r.rotation.clone();
    if(next){const direction=rest.get(next).position.clone().sub(r.position).normalize();offset.premultiply(new THREE.Quaternion().setFromUnitVectors(axis,direction).invert());}
    bindings.push({key,driver,offset});
  };
  for(let i=0;i<2;i++){
    // Game forward is -Z; anatomical left is negative X.
    const side=i===0?'Left':'Right',arm=arms[i];
    const shoulder=rest.get(side+'Arm').position,elbow=rest.get(side+'ForeArm').position,wrist=rest.get(side+'Hand').position;
    arm.shoulder=shoulder.clone();arm.lengths=[shoulder.distanceTo(elbow),elbow.distanceTo(wrist)];
    const finger=rest.get(side+'HandMiddle1').position.clone().sub(wrist).normalize();
    const width=rest.get(side+'HandIndex1').position.clone().sub(rest.get(side+'HandPinky1').position);width.addScaledVector(finger,-width.dot(finger)).normalize();
    const normal=finger.clone().cross(width).normalize();
    const basis=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(finger,width,normal));
    arm.handReference=basis.invert().multiply(rest.get(side+'Hand').rotation);
    arm.fingers=[];
    const inward=normal.clone().multiplyScalar(i===0?1:-1);
    for(const name of ['Index','Middle','Ring','Pinky'])for(let j=1;j<=3;j++){
      const key=side+'Hand'+name+j,next=side+'Hand'+name+(j+1),bone=bones.get(key),r=rest.get(key),end=rest.get(next);
      if(!bone||!r||!end)continue;
      const dir=end.position.clone().sub(r.position);
      if(dir.length()>.15||dir.length()<.001)continue; // terminal helper is not a finger segment
      const axis=dir.normalize().cross(inward).normalize().applyQuaternion(r.rotation.clone().invert());
      arm.fingers.push({bone,axis,rest:bone.quaternion.clone(),curl:(i===1&&name==='Index'?.19:[.42,.60,.46][j-1])});
    }
    const thigh=rest.get(side+'UpLeg').position,shin=rest.get(side+'Leg').position,ankle=rest.get(side+'Foot').position;
    legs[i].position.copy(thigh);knees[i].position.y=-thigh.distanceTo(shin);feet[i].position.y=-shin.distanceTo(ankle);
    bind(side+'UpLeg',legs[i],side+'Leg',axisDown);
    bind(side+'Leg',knees[i],side+'Foot',axisDown);
    bind(side+'Foot',feet[i]);
    bind(side+'Arm',arms[i].u,side+'ForeArm',axisUp);
    bind(side+'ForeArm',arms[i].f,side+'Hand',axisUp);
    // Preserve the hand's authored twist relative to the forearm axis.
    const r=rest.get(side+'Hand'),d=rest.get(side+'Hand').position.clone().sub(rest.get(side+'ForeArm').position).normalize();
    const offset=r.rotation.clone().premultiply(new THREE.Quaternion().setFromUnitVectors(axisUp,d).invert());
    arm.freeHandOffset=offset;bindings.push({key:side+'Hand',driver:arms[i].hand,offset:new THREE.Quaternion()});
  }
  if(look.body==='scout'){upper.scale.x=.90;for(const leg of legs)leg.position.x*=.91;}
  return {upper,aim,headPivot,eyes:[],legs,knees,feet,arms,tactical:{rig,bones,rest,bindings,meshes,skeleton}};
}
const fingerRotation=new THREE.Quaternion();
function curlFingers(arm){
  const curl=arm.gripAmount??0;
  for(const f of arm.fingers||[])f.bone.quaternion.copy(f.rest).multiply(fingerRotation.setFromAxisAngle(f.axis,.11+f.curl*curl));
}
const inverseRoot=new THREE.Matrix4(),relative=new THREE.Matrix4(),desired=new THREE.Matrix4(),parentInverse=new THREE.Matrix4();
const position=new THREE.Vector3(),rotation=new THREE.Quaternion(),sc=new THREE.Vector3(),one=new THREE.Vector3(1,1,1),offsetPos=new THREE.Vector3();
function relativeDriver(node){relative.multiplyMatrices(inverseRoot,node.matrixWorld);relative.decompose(position,rotation,sc);}
function setBone(m,bone,pos,q){
  desired.compose(pos,q,one).premultiply(m.matrixWorld);
  parentInverse.copy(bone.parent.matrixWorld).invert();desired.premultiply(parentInverse).decompose(bone.position,bone.quaternion,bone.scale);
  bone.updateWorldMatrix(false,true);
}
export function syncTactical(m){
  const a=m.userData,t=a.tactical;if(!t)return;
  m.updateWorldMatrix(true,true);inverseRoot.copy(m.matrixWorld).invert();
  relativeDriver(a.upper);
  offsetPos.copy(t.rest.get('Hips').position).applyMatrix4(relative);
  rotation.multiply(t.rest.get('Hips').rotation);setBone(m,t.bones.get('Hips'),offsetPos,rotation);
  relativeDriver(a.headPivot);
  offsetPos.copy(t.rest.get('Head').position);offsetPos.y-=1.57;offsetPos.applyMatrix4(relative);
  rotation.multiply(t.rest.get('Head').rotation);setBone(m,t.bones.get('Head'),offsetPos,rotation);
  for(const arm of a.arms)curlFingers(arm);
  for(const b of t.bindings){
    relativeDriver(b.driver);rotation.multiply(b.offset);setBone(m,t.bones.get(b.key),position,rotation);
  }
}

export function setTacticalLOD(model,level){
  const t=model.userData.tactical;if(!t)return;
  for(const mesh of t.meshes)mesh.visible=mesh.userData.tacticalLOD===level;
}
