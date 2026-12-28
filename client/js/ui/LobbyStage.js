import * as THREE from 'three';
import {prepareCompressedTextures,compressedTexture,applyTextile} from '../world/CompressedTextures.js';
import { surfaceTexture } from '../world/IslandDetail.js';
import { LocalAvatar } from '../entities/LocalAvatar.js';
import { poseOperator } from '../entities/OperatorBody.js';
import { ViewModel } from '../weapons/ViewModel.js';
import { normalizeCosmetics,outfit,gunSkin,PETS } from '../../shared/cosmetics.js';
import { WEAPONS,WEAPON_ORDER } from '../../shared/weapons.js';

const $=id=>document.getElementById(id);
export class LobbyStage {
  constructor(skin){
    this.skin=normalizeCosmetics(skin);this.weapon='ar';this.angle=Math.PI+.42;this.active=false;this.gesture='';this.gestureUntil=0;this.motion='idle';this.motionStart=0;this.displayAngle=this.angle;
    for(const id of WEAPON_ORDER){const o=document.createElement('option');o.value=id;o.textContent=WEAPONS[id].name;$('stageWeaponSelect').append(o);}
    $('stageWeaponSelect').onchange=e=>{this.weapon=e.target.value;this.avatar?.setWeapon(this.weapon);this.label();};
    for(const b of document.querySelectorAll('[data-gesture]'))b.onclick=()=>{this.gesture=b.dataset.gesture;this.gestureUntil=performance.now()+2200;};
    $('stageMotion').onchange=e=>{this.motion=e.target.value;this.motionStart=performance.now();this.gestureUntil=0;};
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
    r.setPixelRatio(Math.min(1.2,devicePixelRatio||1));r.toneMapping=THREE.ACESFilmicToneMapping;r.toneMappingExposure=1.29;r.shadowMap.enabled=true;r.shadowMap.type=THREE.PCFSoftShadowMap;
    const scene=this.scene=new THREE.Scene();scene.background=new THREE.Color(0xc8a889);scene.fog=new THREE.FogExp2(0x30444d,.026);
    this.camera=new THREE.PerspectiveCamera(34,1,.05,70);this.camera.position.set(.05,1.18,4.8);this.camera.lookAt(0,.82,0);
    const hemi=new THREE.HemisphereLight(0xc5dce9,0x504638,2.1);scene.add(hemi);
    const key=new THREE.DirectionalLight(0xffdfae,3.7);key.position.set(-3,6,4);key.castShadow=true;key.shadow.mapSize.set(1024,1024);Object.assign(key.shadow.camera,{left:-3,right:3,top:3,bottom:-3,near:.5,far:15});scene.add(key,key.target);
    const rim=new THREE.DirectionalLight(0x7ccfea,3.1);rim.position.set(2,2,-2);scene.add(rim);
    const fill=new THREE.DirectionalLight(0xaedcff,2.1);fill.position.set(4,2,3);scene.add(fill);
    const material=(color,roughness=.82,metalness=.1)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
    const box=(w,h,d,x,y,z,mat)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.receiveShadow=true;scene.add(m);return m;};
    const floor=material(0x485157,.81,.17);const tex=surfaceTexture('asphalt');tex.repeat.set(12,12);floor.map=tex;floor.bumpMap=tex;floor.bumpScale=.026;
    const ground=box(30,.18,30,0,-.25,-5,floor);ground.receiveShadow=true;
    const stage=new THREE.Mesh(new THREE.CylinderGeometry(1.02,1.08,.15,80),material(0x364a4e,.6,.44));stage.position.y=-.085;stage.receiveShadow=true;scene.add(stage);
    const halo=new THREE.Mesh(new THREE.TorusGeometry(1.01,.012,6,96),new THREE.MeshBasicMaterial({color:0x76c9c2}));halo.rotation.x=-Math.PI/2;halo.position.y=-.004;scene.add(halo);
    // Original cinematic deployment hangar: open bay, distant sunrise, structural ribs,
    // industrial fixtures, layered panels, and runway markings.
    const steel=material(0x283c46),panel=material(0x526169),black=material(0x1c292f),warm=material(0x92653d),light=new THREE.MeshBasicMaterial({color:0xe3f4ef});
    const skyCanvas=document.createElement('canvas');skyCanvas.width=1024;skyCanvas.height=512;
    const ctx=skyCanvas.getContext('2d'),gradient=ctx.createLinearGradient(0,0,0,512);
    gradient.addColorStop(0,'#273f57');gradient.addColorStop(.47,'#a68e78');gradient.addColorStop(.78,'#e3ab72');gradient.addColorStop(1,'#e8c4a0');ctx.fillStyle=gradient;ctx.fillRect(0,0,1024,512);
    const glow=ctx.createRadialGradient(294,293,9,294,293,135);glow.addColorStop(0,'#fff5c8');glow.addColorStop(.14,'#ffdc99');glow.addColorStop(.45,'rgba(255,181,104,.28)');glow.addColorStop(1,'rgba(255,181,104,0)');ctx.fillStyle=glow;ctx.fillRect(0,0,1024,512);
    ctx.fillStyle='#fff4bf';ctx.beginPath();ctx.arc(294,293,18,0,Math.PI*2);ctx.fill();
    for(let layer=0;layer<4;layer++){ctx.beginPath();ctx.moveTo(0,512);for(let x=0;x<=1024;x+=8){const y=350+layer*28+23*Math.sin(x*.009+layer*1.7)+9*Math.sin(x*.027+layer*3)+4*Math.cos(x*.057);ctx.lineTo(x,y);}ctx.lineTo(1024,512);ctx.closePath();ctx.fillStyle=['#8b9195','#6d7e86','#536771','#3c535e'][layer];ctx.fill();}
    const skyTex=new THREE.CanvasTexture(skyCanvas);skyTex.colorSpace=THREE.SRGBColorSpace;
    const skyline=new THREE.Mesh(new THREE.PlaneGeometry(39,19.5),new THREE.MeshBasicMaterial({map:skyTex,fog:false,toneMapped:false}));skyline.position.set(0,5.8,-24);scene.add(skyline);
    box(8,9,.6,-7,4,-8,steel);box(8,9,.6,7,4,-8,steel);box(7,2,.8,0,5.2,-8,steel);
    for(const side of [-1,1]){
      box(.40,7,15,side*4.9,3.4,-5,steel);
      for(let j=0;j<4;j++){
        const z=-1.6-j*2.4;
        box(.36,6,.35,side*4.55,2.85,z,black);
        box(.08,4.2,1.92,side*4.65,2.3,z-.9,panel);
        box(.12,.06,1.65,side*4.57,3.65,z-.9,light);
        box(9.7,.25,.28,0,4.55,z,black);
        if(j<3){box(1.15,.10,.28,side*2.7,4.31,z,light);box(.18,.13,.5,side*2.7,4.36,z+.12,panel);}
      }
      // Layered cargo cases and floor safety stripes.
      for(let j=0;j<3;j++){
        const x=side*(2.75+j*.34),z=-3.7-j*1.12;
        box(1.18,.80,.9,x,.25,z,material(j===1?0x6f765d:0x30454a));
        box(1.24,.08,.94,x,.69,z,black);
        for(const dx of [-.42,.42]){box(.08,.70,.03,x+dx,.25,z+.465,panel);box(.19,.08,.045,x+dx,.54,z+.48,warm);}
        for(const y of [.12,.60])box(1.12,.035,.04,x,y,z+.46,black);
        box(.33,.18,.03,x,.35,z+.48,material(0xb9b49d));box(.14,.035,.04,x,.35,z+.50,black);
      }
      box(.055,.009,12,side*1.8,-.151,-5,material(0xbba36a));
      for(let j=0;j<7;j++){const stripe=box(.24,.012,.82,side*2.02,-.148,-.8-j*.9,warm);stripe.rotation.y=side*.5;}
    }
    const rimBay=new THREE.DirectionalLight(0xffb66e,1.3);rimBay.position.set(-2.5,2.5,-10);scene.add(rimBay);
    const led=new THREE.PointLight(0x54c7d8,6,4,2);led.position.set(1.5,.9,-2);scene.add(led);
    const dustPos=[];for(let i=0;i<95;i++)dustPos.push(Math.sin(i*89.3)*4.2,.2+(Math.sin(i*40.7)*.5+.5)*3.9,-1-(Math.sin(i*24.9)*.5+.5)*6);
    const dustGeo=new THREE.BufferGeometry();dustGeo.setAttribute('position',new THREE.Float32BufferAttribute(dustPos,3));this.dust=new THREE.Points(dustGeo,new THREE.PointsMaterial({size:.018,color:0xffdba4,transparent:true,opacity:.28,depthWrite:false}));scene.add(this.dust);
    const drone=new THREE.Group();const body=new THREE.Mesh(new THREE.SphereGeometry(.12,18,12),material(0x3d5360));body.scale.set(1.7,.7,1);drone.add(body);
    this.petLight=new THREE.Mesh(new THREE.SphereGeometry(.045,12,8),new THREE.MeshBasicMaterial({color:0x68d3c9}));this.petLight.position.z=.12;drone.add(this.petLight);
    for(const x of [-.17,.17]){const wing=new THREE.Mesh(new THREE.CylinderGeometry(.075,.075,.025,12),material(0x66797c));wing.position.x=x;drone.add(wing);}
    drone.position.set(.64,1.15,.1);scene.add(drone);this.pet=drone;
    this.vm=new ViewModel(this.skin);this.avatar=new LocalAvatar(scene,this.vm,this.skin);this.avatar.setWeapon(this.weapon);this.avatar.model.visible=true;
    prepareCompressedTextures(r,"webgl").then(kit=>{this.avatar.textile=compressedTexture(kit,"textile");applyTextile(this.avatar.model,this.avatar.textile);});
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
      const dt=Math.min(.1,Math.max(.001,(now-(this.last||now-33))/1000));this.last=now;const c=$('stageCanvas'),w=Math.max(1,c.clientWidth),h=Math.max(1,c.clientHeight);
      if(w!==this.w||h!==this.h){this.w=w;this.h=h;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
      const m=this.avatar.model;const gesture=now<this.gestureUntil?this.gesture:'';
      this.displayAngle+=Math.atan2(Math.sin(this.angle-this.displayAngle),Math.cos(this.angle-this.displayAngle))*(1-Math.exp(-dt*14));
      m.visible=true;m.rotation.y=this.displayAngle;
      const motion=gesture?'idle':this.motion,unarmed=$('stageUnarmed').checked,sprint=motion==='sprint';
      const speed={walk:2.2,jog:5.2,sprint:8.2,strafe:3.4,back:2.8,crouch:2.6,runjump:5.2}[motion]||0,side=motion==='strafe'?1:0,forward=motion==='back'?-1:side?0:1;
      const yaw=m.rotation.y,vx=speed*(-Math.sin(yaw)*forward+Math.cos(yaw)*side),vz=speed*(-Math.cos(yaw)*forward-Math.sin(yaw)*side);
      this.previewCrouch=(this.previewCrouch||0)+((motion==='crouch'?1:0)-(this.previewCrouch||0))*(1-Math.exp(-dt*13));
      const jumping=motion==='jump'||motion==='runjump',jump=jumping?((now-this.motionStart)/1000)%1.85:1.5,air=jumping&&jump<7.6/12;
      m.position.y=air?Math.max(0,7.6*jump-12*jump*jump):0;
      const reload=motion==='reload'?Math.sin(Math.PI*((now-this.motionStart)/1000%2.8)/2.8):0;
      const recoil=motion==='fire'&&((now-this.motionStart)/1000)%0.18<.035?1:0;
      const portrait=$('stageFraming').value==='portrait',framing=1-Math.exp(-dt*8),lift=air?m.position.y*.55:0;
      this.camera.position.y+=((portrait?1.65:1.18)+lift-this.camera.position.y)*framing;
      this.camera.position.z+=((portrait?1.13:4.8)-this.camera.position.z)*framing;
      this.focusY=(this.focusY??.85)+((portrait?1.59:.85)+lift-(this.focusY??.85))*framing;this.camera.lookAt(0,this.focusY,0);
      if(this.dust)this.dust.position.y=Math.sin(now*.00019)*.24;
      this.avatar.mount.visible=!gesture&&!unarmed;if(this.pet){this.pet.visible=this.skin.pet!=='none';this.pet.position.y=1.15+Math.sin(now*.004)*.07;this.pet.rotation.y=now*.0005;this.petLight.material.color.setHex(PETS.find(p=>p.id===this.skin.pet)?.color||0x68d3c9);}
      poseOperator(m,{aimPitch:gesture?0:-.035,aiming:motion==='aim'||motion==='fire',vy:air?7.6-24*jump:0,reload,recoil,time:now/1000,emote:gesture,preview:true,speed,vx,vz,dt,sprint,crouch:this.previewCrouch,onGround:!air,relaxed:unarmed,moveX:side,moveZ:-forward,lean:sprint?-.12:0});
      this.renderer.render(this.scene,this.camera);
    }
    this.raf=requestAnimationFrame(this.tick);
  }
}
