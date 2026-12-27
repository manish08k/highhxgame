import * as THREE from 'three';
import { LocalAvatar } from '../entities/LocalAvatar.js';
import { poseOperator } from '../entities/OperatorBody.js';
import { ViewModel } from '../weapons/ViewModel.js';
import { normalizeCosmetics,outfit,gunSkin } from '../../shared/cosmetics.js';
import { WEAPONS,WEAPON_ORDER } from '../../shared/weapons.js';

const $=id=>document.getElementById(id);
export class LobbyStage {
  constructor(skin){
    this.skin=normalizeCosmetics(skin);this.weapon='ar';this.angle=Math.PI-.35;this.active=false;this.gesture='';this.gestureUntil=0;
    for(const id of WEAPON_ORDER){const o=document.createElement('option');o.value=id;o.textContent=WEAPONS[id].name;$('stageWeaponSelect').append(o);}
    $('stageWeaponSelect').onchange=e=>{this.weapon=e.target.value;this.avatar?.setWeapon(this.weapon);this.label();};
    for(const b of document.querySelectorAll('[data-gesture]'))b.onclick=()=>{this.gesture=b.dataset.gesture;this.gestureUntil=performance.now()+2200;};
    const canvas=$('stageCanvas');let drag;
    canvas.addEventListener('pointerdown',e=>{drag=e.clientX;canvas.setPointerCapture(e.pointerId);});
    canvas.addEventListener('pointermove',e=>{if(drag!==undefined){this.angle+=(e.clientX-drag)*.012;drag=e.clientX;}});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>{drag=undefined;});
    this.label();
  }
  label(){$('stageOutfit').textContent=outfit(this.skin.outfit).name;$('stageWeapon').textContent=WEAPONS[this.weapon].name+' · '+gunSkin(this.skin.guns[this.weapon]).name;}
  setSkin(skin){this.skin=normalizeCosmetics(skin);this.label();if(this.vm){this.vm.setCosmetics(this.skin);this.avatar.setCosmetics(this.skin);this.avatar.setWeapon(this.weapon);}}
  init(){
    if(this.renderer)return;
    const r=new THREE.WebGLRenderer({canvas:$('stageCanvas'),antialias:true,powerPreference:'high-performance'});this.renderer=r;
    r.setPixelRatio(Math.min(1.2,devicePixelRatio||1));r.toneMapping=THREE.ACESFilmicToneMapping;r.shadowMap.enabled=true;r.shadowMap.type=THREE.PCFSoftShadowMap;
    const scene=this.scene=new THREE.Scene();scene.background=new THREE.Color(0x17262e);scene.fog=new THREE.FogExp2(0x192a31,.052);
    this.camera=new THREE.PerspectiveCamera(34,1,.05,70);this.camera.position.set(.05,1.22,4.5);this.camera.lookAt(0,.82,0);
    const hemi=new THREE.HemisphereLight(0xd8edf5,0x544937,2.1);scene.add(hemi);
    const key=new THREE.DirectionalLight(0xffe3b5,3.4);key.position.set(-3,6,4);key.castShadow=true;key.shadow.mapSize.set(1024,1024);Object.assign(key.shadow.camera,{left:-3,right:3,top:3,bottom:-3,near:.5,far:15});scene.add(key,key.target);
    const rim=new THREE.DirectionalLight(0x6ec5e3,2.6);rim.position.set(2,2,-2);scene.add(rim);
    const fill=new THREE.DirectionalLight(0xaedcff,1.0);fill.position.set(4,2,3);scene.add(fill);
    const material=(color,roughness=.82,metalness=.1)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
    const box=(w,h,d,x,y,z,mat)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.receiveShadow=true;scene.add(m);return m;};
    const ground=box(30,.18,30,0,-.25,-5,material(0x2d3b40));ground.receiveShadow=true;
    const stage=new THREE.Mesh(new THREE.CylinderGeometry(.84,.88,.15,80),material(0x364a4e,.6,.44));stage.position.y=-.085;stage.receiveShadow=true;scene.add(stage);
    const halo=new THREE.Mesh(new THREE.TorusGeometry(.83,.012,6,96),new THREE.MeshBasicMaterial({color:0x76c9c2}));halo.rotation.x=-Math.PI/2;halo.position.y=-.004;scene.add(halo);
    // A simple original operations hangar; visual scenery, not copied game assets.
    const steel=material(0x24373e),panel=material(0x435158),black=material(0x1b282c);
    box(22,10,.5,0,4,-8,steel);
    for(let i=-3;i<=3;i++){
      box(.23,9,.3,i*2.8,4,-7.6,black);
      box(2.4,6,.18,i*2.8,3,-7.67,panel);
      box(2.1,.048,.07,i*2.8,4.3,-7.55,new THREE.MeshBasicMaterial({color:0x638c95}));
    }
    for(const side of [-1,1]){
      box(.18,6,10,side*4.6,3,-3,steel);
      box(3.7,.10,.12,side*3,4.6,-5,new THREE.MeshBasicMaterial({color:0xc6e4e6}));
      for(let j=0;j<3;j++){
        const x=side*(2.7+j*.34),z=-3.7-j*1.10;
        box(1.18,.80,.9,x,.25,z,material(0x263b3d));
        box(1.21,.075,.93,x,.69,z,black);
        for(const dx of [-.41,.41])box(.085,.70,.028,x+dx,.25,z+.465,panel);
      }
    }
    const grid=new THREE.GridHelper(28,28,0x485b60,0x3c4d51);grid.position.y=-.154;scene.add(grid);
    this.vm=new ViewModel(this.skin);this.avatar=new LocalAvatar(scene,this.vm,this.skin);this.avatar.setWeapon(this.weapon);this.avatar.model.visible=true;
  }
  show(host){
    $(host).appendChild($('stageView'));this.active=true;
    try{this.init();$('stageError').classList.add('hidden');}catch(e){$('stageError').classList.remove('hidden');console.warn('Lobby stage',e.message);}
    if(!this.raf)this.tick(performance.now());
  }
  stop(){this.active=false;cancelAnimationFrame(this.raf);this.raf=0;}
  tick=(now)=>{
    this.raf=0;if(!this.active)return;
    if(this.renderer&&this.avatar&&$('locker').classList.contains('hidden')&&now-(this.last||0)>32){
      this.last=now;const c=$('stageCanvas'),w=Math.max(1,c.clientWidth),h=Math.max(1,c.clientHeight);
      if(w!==this.w||h!==this.h){this.w=w;this.h=h;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
      const m=this.avatar.model;const gesture=now<this.gestureUntil?this.gesture:'';
      m.visible=true;m.rotation.y=this.angle;
      this.avatar.mount.visible=!gesture;
      poseOperator(m,{aimPitch:gesture?0:-.30,time:now/1000,emote:gesture});
      this.renderer.render(this.scene,this.camera);
    }
    this.raf=requestAnimationFrame(this.tick);
  }
}
