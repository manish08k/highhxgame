import * as THREE from 'three';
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
  setCosmetics(raw){
    const skin=normalizeCosmetics(raw),key=JSON.stringify(skin);
    if(key===this.key)return;
    if(this.model){this.model.userData.aim.remove(this.mount);this.scene.remove(this.model);disposeAvatar(this.model);}
    this.key=key;this.model=buildModel(PLAYER_COLORS[this.color??skin.c]??PLAYER_COLORS[skin.c],skin);
    this.mount=new THREE.Group();this.mount.position.set(.1,-.12,-.45);
    this.model.userData.aim.add(this.mount);this.model.userData.gun.visible=false;
    this.model.visible=false;this.scene.add(this.model);this.weapon=null;
  }
  setWeapon(id){
    if(id===this.weapon)return;
    this.weapon=id;this.mount.clear();
    const source=this.vm.models[id];if(!source)return;
    const gun=source.group.clone(true);gun.visible=true;gun.scale.setScalar(.8);
    gun.traverse(o=>{if(o.userData.hand||o.isSprite)o.visible=false;else if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
    this.mount.add(gun);
    this.model.userData.muzzle.position.copy(source.muzzle.position).multiplyScalar(.8).add(this.mount.position);
  }
  reset(){this.phase=this.crouch=this.prone=this.lean=this.reload=this.flashUntil=0;this.model.userData.flash.visible=false;}
  flash(now){this.flashUntil=now+75;this.model.userData.flash.visible=true;}
  muzzleWorld(out){this.model.updateMatrixWorld(true);return this.model.userData.muzzle.getWorldPosition(out);}
  update(state,pos,yaw,pitch,dt,now,{visible,drop=false,sprint=false,reloading=false,reloadT=0,weapon,aimYaw=yaw}){
    this.setWeapon(weapon);const m=this.model,a=m.userData;
    m.visible=visible;
    if(!visible){a.flash.visible=false;return;}
    const k=Math.min(1,dt*15),speed=Math.hypot(state.vx,state.vz);
    this.crouch+=((!drop&&state.stance===1?1:0)-this.crouch)*k;
    this.prone+=((!drop&&state.stance===2?1:0)-this.prone)*k;
    this.lean+=((state.slide>0?.3:sprint?-.14:0)-this.lean)*k;
    this.reload+=((reloading?Math.sin(Math.PI*Math.min(1,Math.max(0,reloadT))):0)-this.reload)*k;
    this.phase+=dt*speed*(sprint?2.9:2.3);
    const gait=Math.sin(this.phase),stride=Math.min(1,speed/5);
    m.position.set(pos.x,pos.y+.24*this.prone,pos.z);m.rotation.set(-Math.PI/2*this.prone,yaw,0);
    for(let i=0;i<2;i++){
      const leg=a.legs[i],sgn=i===0?1:-1;
      leg.scale.y=1-.5*this.crouch;
      leg.position.y=.92-.45*this.crouch;
      leg.rotation.x=drop?.24+sgn*.09:state.onGround?sgn*gait*.70*stride*(1-.75*this.prone):-.18+sgn*.24;
      leg.rotation.z=drop?sgn*.13:0;
    }
    a.upper.position.y=-.45*this.crouch+Math.abs(gait)*.035*stride*(1-this.prone);
    a.upper.rotation.x=this.lean;
    const relative=Math.atan2(Math.sin(aimYaw-yaw),Math.cos(aimYaw-yaw));
    a.aim.rotation.set(drop?-.2:pitch+Math.PI/2*this.prone-.45*this.reload-(sprint?.18:0),drop?0:relative,this.reload*.18);
    a.chute.visible=drop;this.mount.visible=!drop;a.flash.visible=!drop&&now<this.flashUntil;
  }
}
