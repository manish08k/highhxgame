import * as THREE from 'three';
import { GUN_SKINS, OUTFITS, OPERATORS, COMPLEXIONS, HAIRS, FACES, ACCESSORIES, HEADWEAR, CHUTES, BACKPACKS,PETS,VEHICLE_PAINTS, normalizeCosmetics } from '../../shared/cosmetics.js';
import { WEAPON_ORDER, WEAPONS } from '../../shared/weapons.js';
import { buildModel, disposeAvatar } from '../entities/RemotePlayers.js';
import {poseOperator} from '../entities/OperatorBody.js';
import { ViewModel } from '../weapons/ViewModel.js';
import { PLAYER_COLORS } from '../config.js';

const $=id=>document.getElementById(id);
const hex=n=>'#'+n.toString(16).padStart(6,'0');
const tabs=[['body','Character'],['tone','Complexion'],['outfit','Outfits'],['guns','Weapon skins'],['h','Headwear'],['hair','Hair'],['face','Face'],['accessory','Accessories'],['backpack','Backpacks'],['chute','Parachutes'],['pet','Companions'],['vehiclePaint','Vehicle paint']];
export class Locker {
  constructor(skin, onChange){
    this.skin=normalizeCosmetics(skin);this.onChange=onChange;this.tab='outfit';this.weapon='ar';this.query='';this.angle=.6;this.opened=false;
    $('lockerClose').onclick=()=>this.close();
    $('lockerReset').onclick=()=>{this.skin=normalizeCosmetics();this.save();};
    $('lockerWeapon').onchange=e=>{this.weapon=e.target.value;this.refresh();};
    for(const [id,label] of tabs){
      const b=document.createElement('button');b.className='locker-tab';b.textContent=label;b.dataset.tab=id;
      b.onclick=()=>{this.tab=id;this.query='';this.search.value='';this.refresh();};$('lockerTabs').append(b);
    }
    this.search=document.createElement('input');this.search.type='search';this.search.className='locker-search';this.search.placeholder='Search cosmetics';this.search.setAttribute('aria-label','Search cosmetics');$('lockerItems').before(this.search);this.search.oninput=()=>{this.query=this.search.value.toLowerCase();this.refresh(false);};
    for(const id of WEAPON_ORDER){const o=document.createElement('option');o.value=id;o.textContent=WEAPONS[id].name;$('lockerWeapon').append(o);}
    PLAYER_COLORS.forEach((color,i)=>{const b=document.createElement('button');b.className='locker-color';b.style.background=hex(color);b.title='Badge color '+(i+1);b.onclick=()=>{this.skin.c=i;this.save();};$('lockerColors').append(b);});
    window.addEventListener('keydown',e=>{if(this.opened&&e.key==='Escape')this.close();});
    const canvas=$('lockerCanvas');
    canvas.addEventListener('pointerdown',e=>{this.drag=e.clientX;canvas.setPointerCapture(e.pointerId);});
    canvas.addEventListener('pointermove',e=>{if(this.drag!==undefined){this.angle+=(e.clientX-this.drag)*.012;this.drag=e.clientX;}});
    const stop=()=>{this.drag=undefined;};canvas.addEventListener('pointerup',stop);canvas.addEventListener('pointercancel',stop);
    this.summary();
  }
  initPreview(){
    if(this.renderer)return;
    this.renderer=new THREE.WebGLRenderer({canvas:$('lockerCanvas'),alpha:true,antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(1.5,window.devicePixelRatio||1));this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.scene=new THREE.Scene();this.camera=new THREE.PerspectiveCamera(35,1,.05,40);
    this.scene.add(new THREE.HemisphereLight(0xe6efff,0x8d8170,2.2));
    for(const [color,intensity,x,y,z] of [[0xfff0d4,3,3,4,5],[0x7fbfff,2,-4,3,2],[0xe3ae73,2,1,1,-4]]){
      const light=new THREE.DirectionalLight(color,intensity);light.position.set(x,y,z);this.scene.add(light);
    }
    const floor=new THREE.Mesh(new THREE.CylinderGeometry(.78,.82,.07,64),new THREE.MeshStandardMaterial({color:0x34434c,roughness:.75,metalness:.08}));floor.position.y=-.075;this.scene.add(floor);this.floor=floor;
    this.preview=new THREE.Group();this.scene.add(this.preview);this.vm=new ViewModel(this.skin);
  }
  open(tab='outfit'){
    this.tab=tab;this.query='';this.search.value='';
    if(this.opened){this.refresh();return;}this.opened=true;$('locker').classList.remove('hidden');
    try{this.initPreview();$('lockerPreviewError').classList.add('hidden');}
    catch(e){$('lockerPreviewError').classList.remove('hidden');console.warn('Locker preview:',e.message);}
    this.refresh();this.tick();
  }
  close(){this.opened=false;cancelAnimationFrame(this.raf);$('locker').classList.add('hidden');this.summary();}
  save(){this.skin=normalizeCosmetics(this.skin);this.onChange(this.skin);this.refresh();this.summary();}
  summary(){const outfit=OUTFITS.find(o=>o.id===this.skin.outfit),g=GUN_SKINS.find(o=>o.id===this.skin.guns.ar);$('lockerSummary').textContent=outfit.name+' · '+g.name+' AR';}
  refresh(preview=true){
    document.querySelectorAll('.locker-tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===this.tab));
    $('lockerWeaponWrap').classList.toggle('hidden',this.tab!=='guns');
    $('lockerWeapon').value=this.weapon;
    const data={body:OPERATORS,tone:COMPLEXIONS,hair:HAIRS,face:FACES,accessory:ACCESSORIES,outfit:OUTFITS,guns:GUN_SKINS,h:HEADWEAR.map((name,i)=>({id:i,name,color:[0x6f776d,0x8e9fba,0xa48377,0x827b93,0x83b5c1,0xb8a580][i]})),backpack:BACKPACKS,chute:CHUTES,pet:PETS,vehiclePaint:VEHICLE_PAINTS}[this.tab];
    const selected=this.tab==='guns'?this.skin.guns[this.weapon]:this.skin[this.tab];
    $('lockerItems').replaceChildren();
    if(['tone','hair','face','accessory','h'].includes(this.tab)&&this.skin.body!=='legacy'){
      const note=document.createElement('p');note.textContent='Tactical gear has a fixed face covering. Selecting a face or headwear option switches to the classic custom operator.';note.style.cssText='grid-column:1/-1;color:#b5c8ca;font-size:13px;line-height:1.4';$('lockerItems').append(note);
    }
    for(const item of data.filter(i=>i.name.toLowerCase().includes(this.query))){
      const b=document.createElement('button');b.className='locker-item'+(item.id===selected?' equipped':'');b.dataset.item=String(item.id);
      const sw=document.createElement('span');sw.className='locker-swatch';
      const a=item.primary??item.cloth??item.color??0x646e71,accent=item.accent??item.vest??a;
      sw.style.background='linear-gradient(140deg,'+hex(a)+' 0 62%,'+hex(accent)+' 62% 100%)';
      const label=document.createElement('strong');label.textContent=item.name;
      const sub=document.createElement('small');sub.textContent=item.seasonXP&&item.seasonXP>(this.seasonXP||0)?item.seasonXP+' SEASON XP':item.id===selected?'EQUIPPED':'SELECT';b.disabled=!!(item.seasonXP&&item.seasonXP>(this.seasonXP||0));
      b.append(sw,label,sub);b.setAttribute('aria-pressed',String(item.id===selected));
      b.onclick=()=>{if(this.tab==='guns')this.skin.guns[this.weapon]=item.id;else {this.skin[this.tab]=item.id;if(['tone','hair','face','accessory','h'].includes(this.tab))this.skin.body='legacy';if(this.tab==='hair')this.skin.h=6;}this.save();};
      $('lockerItems').append(b);
    }
    document.querySelectorAll('.locker-color').forEach((b,i)=>b.classList.toggle('active',i===this.skin.c));
    $('lockerSelected').textContent=data.find(i=>i.id===selected)?.name||'';
    if(!preview||!this.preview)return;
    if(this.avatar){this.preview.remove(this.avatar);disposeAvatar(this.avatar);this.avatar=null;}
    this.preview.clear();this.vm.setCosmetics(this.skin);
    this.floor.visible=this.tab!=='guns'&&this.tab!=='chute';
    if(this.tab==='guns'){
      // Reuse the actual equipped first-person gun geometry, minus the hands.
      const group=this.vm.models[this.weapon].group.clone(true);
      group.visible=true;group.traverse(o=>{if(o.userData.hand)o.visible=false;});
      this.preview.add(group);group.position.set(0,0,.20);
      this.camera.position.set(1.45,.32,.8);this.camera.lookAt(0,0,0);this.angle=.45;
    }else{
      this.avatar=buildModel(PLAYER_COLORS[this.skin.c],this.skin);
      this.preview.add(this.avatar);this.avatar.userData.gun.visible=this.tab!=='chute'&&this.tab!=='pet';this.avatar.userData.companion.visible=this.tab==='pet';poseOperator(this.avatar,{preview:true,aimPitch:-.035});this.avatar.userData.flash.visible=false;
      if(this.tab==='chute'){
        this.avatar.userData.chute.visible=true;this.camera.position.set(7,4.2,7);this.camera.lookAt(0,2.7,0);this.angle=.4;
      }else{
        this.camera.position.set(2.8,1.55,3.5);this.camera.lookAt(0,.95,0);this.angle=this.tab==='backpack'?.3:Math.PI+.3;if(['hair','face','accessory'].includes(this.tab)){this.camera.position.set(.7,1.74,1.3);this.camera.lookAt(0,1.68,0);}
      }
    }
  }
  tick=()=>{
    if(!this.opened)return;
    if(this.renderer&&this.preview){
      const c=$('lockerCanvas'),w=Math.max(1,c.clientWidth),h=Math.max(1,c.clientHeight);
      if(this.w!==w||this.h!==h){this.w=w;this.h=h;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
      this.preview.rotation.y=this.angle;if(this.avatar?.userData.companion)this.avatar.userData.companion.position.y=1.1+Math.sin(performance.now()*.004)*.08;
      this.renderer.render(this.scene,this.camera);
    }
    this.raf=requestAnimationFrame(this.tick);
  }
}
