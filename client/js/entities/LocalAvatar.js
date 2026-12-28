import * as THREE from 'three';
import {applyTextile} from '../world/CompressedTextures.js';
import { poseOperator } from './OperatorBody.js';
import { buildModel, disposeAvatar } from './RemotePlayers.js';
import { normalizeCosmetics } from '../../shared/cosmetics.js';
import { PLAYER_COLORS } from '../config.js';

// Uses exactly the equipped operator and the detailed weapon meshes/materials
// from the locker and first-person renderer. Only visual transforms are changed.
export class LocalAvatar {
  constructor(scene, vm, cosmetics, color){
    this.scene=scene;this.vm=vm;this.color=color;
    this.phase=0;this.crouch=0;this.prone=0;this.lean=0;this.reload=0;this.flashUntil=0;
    this.setCosmetics(cosmetics);
  }
  setCosmetics(raw,force=false){
    const skin=normalizeCosmetics(raw),key=JSON.stringify(skin);
    if(!force&&key===this.key)return;
    if(this.model){this.model.userData.aim.remove(this.mount);this.scene.remove(this.model);disposeAvatar(this.model);}
    this.key=key;this.model=buildModel(PLAYER_COLORS[this.color??skin.c]??PLAYER_COLORS[skin.c],skin);
    this.mount=new THREE.Group();this.mount.position.set(.075,-.12,-.22);
    applyTextile(this.model,this.textile);this.model.userData.aim.add(this.mount);this.model.userData.weaponMount=this.mount;this.model.userData.gun.visible=false;
    this.model.visible=false;this.scene.add(this.model);this.weapon=null;
  }
  setWeapon(id,key=this.vm.models[id]?.variantKey){
    if(id===this.weapon&&key===this.weaponKey)return;
    this.weapon=id;this.weaponKey=key;this.mount.clear();
    const source=this.vm.models[id];if(!source)return;
    const gun=source.group.clone(true);gun.visible=true;gun.scale.setScalar(.8);
    gun.traverse(o=>{if(o.userData.hand||o.isSprite)o.visible=false;else if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
    this.mount.add(gun);
    this.model.userData.weaponFamily=id;this.model.userData.weaponMuzzle=source.muzzle.position.clone().multiplyScalar(.8);
    this.model.userData.muzzle.position.copy(this.model.userData.weaponMuzzle).add(this.mount.position);
  }
  reset(){this.bodyYaw=undefined;this.phase=this.crouch=this.prone=this.lean=this.reload=this.flashUntil=0;this.model.userData.flash.visible=false;delete this.model.userData.locomotion;delete this.model.userData.motionStyle;}
  flash(now){this.flashUntil=now+75;this.model.userData.flash.visible=true;}
  muzzleWorld(out){this.model.updateMatrixWorld(true);return this.model.userData.muzzle.getWorldPosition(out);}
  update(state,pos,yaw,pitch,dt,now,{visible,drop=false,sprint=false,reloading=false,reloadT=0,weapon,aimYaw=yaw,armed=true,map,aiming=false}){
    this.setWeapon(weapon);const m=this.model,a=m.userData;this.mount.traverse(o=>{if(o.name.startsWith('attachment-'))o.visible=!!this.vm.models[weapon]?.mods[o.name.slice(11)]?.visible;});
    m.visible=visible;
    if(!visible){a.flash.visible=false;delete a.locomotion;delete a.motionStyle;return;}
    const k=Math.min(1,dt*15),speed=Math.hypot(state.vx,state.vz);
    this.crouch+=((!drop&&state.stance===1?1:0)-this.crouch)*k;
    this.prone+=((!drop&&state.stance===2?1:0)-this.prone)*k;
    this.lean+=((state.slide>0?.3:sprint?-.14:0)-this.lean)*k;
    this.reload+=((reloading?Math.sin(Math.PI*Math.min(1,Math.max(0,reloadT))):0)-this.reload)*k;
    this.phase=(this.phase+dt*speed*(sprint?2.15:2.55))%(Math.PI*2);
    let bodyYaw=yaw;
    if(!armed&&!drop&&speed>.25&&this.prone<.15)bodyYaw=Math.atan2(-state.vx,-state.vz);
    this.bodyYaw=this.bodyYaw===undefined?bodyYaw:this.bodyYaw+Math.atan2(Math.sin(bodyYaw-this.bodyYaw),Math.cos(bodyYaw-this.bodyYaw))*k;
    m.position.set(pos.x,pos.y+.24*this.prone,pos.z);m.rotation.set(-Math.PI/2*this.prone,this.bodyYaw,0);
    const relative=Math.atan2(Math.sin(aimYaw-this.bodyYaw),Math.cos(aimYaw-this.bodyYaw));
    poseOperator(m,{phase:this.phase,speed,dt,map,vx:state.vx,vy:state.vy,vz:state.vz,aiming,recoil:now<this.flashUntil?1:0,moveX:speed>.2?(state.vx*Math.cos(this.bodyYaw)-state.vz*Math.sin(this.bodyYaw))/speed:0,moveZ:speed>.2?(state.vx*Math.sin(this.bodyYaw)+state.vz*Math.cos(this.bodyYaw))/speed:0,swim:state.swim,climb:state.climb,crouch:this.crouch,prone:this.prone,slide:state.slide,drop,onGround:state.onGround,sprint,lean:this.lean,reload:this.reload,aimPitch:pitch,aimYaw:armed?Math.max(-.8,Math.min(.8,relative)):0,time:now/1000,relaxed:!armed});
    a.chute.visible=drop;a.companion.visible=!drop&&!state.swim&&!state.climb&&state.stance!==2;a.companion.position.y=1.1+Math.sin(now*.004)*.08;this.mount.visible=!drop&&armed;a.flash.visible=!drop&&now<this.flashUntil;
  }
}
