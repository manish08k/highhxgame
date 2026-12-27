import {nearbyBoxes,rayWorld} from '../../shared/maps.js';
import { ARSENAL, ATTACHMENTS, AMMO_NAMES, LOOT_NAMES, VEHICLES, blankInventory, capacity, weight, lootName, weaponFor } from '../../shared/expansion.js';
const $=id=>document.getElementById(id);
const d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export class BattleGear {
  constructor(game,inventory){
    this.g=game;this.inventory=inventory||blankInventory();this.rows=[];this.vehicles=[];this.players=[];this.open=false;this.last=0;
    $('gearBanner').classList.remove('hidden');$('gearInventory').onclick=()=>this.toggle();$('gearPickup').onclick=()=>this.interact();$('gearClose').onclick=()=>this.toggle(false);
    window.addEventListener('keydown',e=>{if(this.open&&(e.code==='KeyK'||e.code==='Escape')){e.preventDefault();this.toggle(false);}});
  }
  update(s){if(Array.isArray(s.items))this.rows=s.items;this.vehicles=s.vehicles||[];this.players=s.p||[];if(this.open&&performance.now()-this.last>500){this.last=performance.now();this.draw();}}
  nearby(){
    const st=this.g.local.state;
    return this.rows.filter(o=>{const range=d(st,o);if(range>=3.3||Math.abs(st.y-o.y)>=1.8)return false;
      return range<.25||rayWorld(this.g.map,st.x,st.y+.65,st.z,(o.x-st.x)/range,0,(o.z-st.z)/range,range)>=range-.15;
    }).sort((a,b)=>d(st,a)-d(st,b));
  }
  action(action,data={}){this.g.net.interact({action,...data});}
  fixture(){
    const st=this.g.local.state,map=this.g.map;
    const lift=map.lifts?.find(l=>d(st,l)<2.4&&(Math.abs(st.y-l.bottom)<2||Math.abs(st.y-l.top)<2));if(lift)return {action:'lift',id:lift.id,label:'Ride elevator'};
    const door=[...nearbyBoxes(map,st.x,st.z,2.5)].find(v=>v.type==='door'&&!map.broken?.has(v.breakId)&&Math.hypot(st.x-(v.minX+v.maxX)/2,st.z-(v.minZ+v.maxZ)/2)<2&&Math.abs(st.y-v.minY)<1.5);return door?{action:'door',id:door.breakId,label:'Open door'}:null;
  }
  interact(){
    const st=this.g.local.state;
    if(st.vehicle){this.action('vehicle');return;}
    const mate=this.players.find(p=>p.i!==this.g.me.id&&p.tm===this.g.team&&this.g.team>=0&&p.down&&d(p,st)<2.5&&Math.abs(p.y-st.y)<1.5);if(mate){this.action('revive',{id:mate.i});return;}
    const item=this.nearby()[0];if(item){this.action('pickup',{id:item.id});return;}
    const fixture=this.fixture();if(fixture){this.action(fixture.action,{id:fixture.id});return;}
    const v=this.vehicles.find(v=>!v.driver&&d(v,st)<4&&Math.abs(v.y-st.y)<2);if(v)this.action('vehicle',{id:v.id});
  }
  toggle(value=!this.open){
    if(value&&!this.g.alive)return;if(!value&&!this.open)return;
    this.open=value;this.g.gearOpen=value;$('gearPanel').classList.toggle('hidden',!value);
    if(value){this.g.input.unlock();this.g.ui.showPause(false);this.draw();}else if(this.g.alive)this.g.input.lock();
  }
  draw(){
    const i=this.inventory;const n=$('gearNearby'),b=$('gearItems');
    $('gearCapacity').textContent='Weight '+Math.round(weight(i))+' / '+capacity(i);
    n.replaceChildren();b.replaceChildren();
    const row=(el,title,actions)=>{const r=document.createElement('div');r.className='gear-row';const t=document.createElement('span');t.textContent=title;r.append(t);for(const [label,fn] of actions){const btn=document.createElement('button');btn.textContent=label;btn.onclick=fn;r.append(btn);}el.append(r);};
    for(const o of this.nearby())row(n,lootName(o)+(o.count>1?' ×'+o.count:''),[['Pick up',()=>this.action('pickup',{id:o.id})]]);
    if(!n.children.length)n.textContent='No items within reach.';
    for(const [family,key] of Object.entries(i.guns))row(b,ARSENAL[key]?.name||family,[['Drop',()=>this.action('drop',{kind:'gun',key:family})]]);
    for(const [family,slots] of Object.entries(i.attachments||{}))for(const [slot,kind] of Object.entries(slots))row(b,family.toUpperCase()+' · '+LOOT_NAMES[kind],[['Remove',()=>this.action('detach',{key:family,slot})]]);
    for(const [key,count] of Object.entries(i.ammo))if(count)row(b,AMMO_NAMES[key]+' ×'+count,[['Drop 30',()=>this.action('drop',{kind:'ammo',key})]]);
    for(const kind of Object.keys(LOOT_NAMES))if(i[kind])row(b,LOOT_NAMES[kind]+' ×'+i[kind],[...((['med','armor'].includes(kind)||Object.hasOwn(ATTACHMENTS,kind))?[['Use',()=>this.action('use',{kind})]]:[]),...(kind!=='pack'?[['Drop',()=>this.action('drop',{kind})]]:[])]);
    if(!b.children.length)b.textContent='Empty — find equipment in buildings.';
  }
  hud(){
    const g=this.g,st=g.local.state,i=this.inventory,near=this.nearby()[0];if(!g.alive){$('gearPrompt').textContent='SPECTATING';return;}
    const v=this.vehicles.find(v=>!v.driver&&d(v,st)<4&&Math.abs(v.y-st.y)<2);
    const mate=this.players.find(p=>p.i!==g.me.id&&p.tm===g.team&&g.team>=0&&p.down&&d(p,st)<2.5);
    $('gearWeapon').textContent=i.guns[g.weaponId]?weaponFor(i,g.weaponId).name:'UNARMED';
    $('gearReserve').textContent=i.guns[g.weaponId]?' · '+(i.ammo[g.weaponId]||0)+' reserve':' · Find a weapon';
    $('gearPrompt').textContent=g.downed?'DOWNED · Wait for a teammate':st.plane?'SPACE — Jump from aircraft':st.drop?'Steer to a building':st.lift?'ELEVATOR IN TRANSIT':st.vehicle?'F — Exit '+VEHICLES[st.vehicle].name+' · WASD drive':mate?'F — Revive teammate':near?'F — Pick up '+lootName(near):this.fixture()?'F — '+this.fixture().label:v?'F — Drive '+VEHICLES[v.kind].name:st.swim?'SWIMMING':st.climb?'W/S — CLIMB LADDER':'K — Open backpack';
  }
  sync(data){this.inventory=data.inventory||blankInventory();if(this.open)this.draw();}
}
