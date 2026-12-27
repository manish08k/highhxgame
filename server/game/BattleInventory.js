import { ARSENAL, ARSENAL_IDS, FAMILY_DEFAULT, MAX_STACK, WEIGHT, ATTACHMENTS, AMMO_LIMIT, blankInventory, capacity, weight, weaponFor, lootName } from '../../client/shared/expansion.js';
import { WEAPON_ORDER,WEAPONS } from '../../client/shared/weapons.js';
import { groundAt, rayWorld } from '../../client/shared/maps.js';
import { seeded } from '../../client/shared/island.js';

const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const canAct=(r,p)=>r.mode==='br'&&r.state==='playing'&&p.alive&&!p.away&&!p.state.drop&&!p.downed&&!p.vehicle;
export class BattleInventory {
  constructor(room){this.room=room;this.items=new Map();this.cells=new Map();this.next=0;this.reset();}
  cell(x,z){return Math.floor(x/32)+':'+Math.floor(z/32);}
  spawn(kind,key,count,x,z,y=groundAt(this.room.map,x,z),extra={}){const o={kind,key,count,x,z,y,...extra,id:++this.next};this.items.set(o.id,o);const k=this.cell(x,z);if(!this.cells.has(k))this.cells.set(k,new Set());this.cells.get(k).add(o);return o;}
  remove(o){this.items.delete(o.id);this.cells.get(this.cell(o.x,o.z))?.delete(o);}
  reset(){this.items.clear();this.cells.clear();this.next=0;this.cargo=null;const rnd=seeded((Date.now()^Math.floor(Math.random()*0xffffffff))>>>0);
    // Visible floor loot is distributed over verified clear positions in each interior.
    for(const h of this.room.map.houses){
      const spots=h.lootSpots||[{x:h.x,z:h.z,y:h.y}];
      const key=ARSENAL_IDS[Math.floor(rnd()*ARSENAL_IDS.length)],w=ARSENAL[key];
      const supplies=['med','armor','frag','scope','pack','grip','stabilizer','quickmag'];
      for(let i=0;i<spots.length;i++){const o=spots[i];
        if(i===0)this.spawn('gun',key,1,o.x,o.z,o.y);
        else if(i===1)this.spawn('ammo',w.family,w.mag*2,o.x,o.z,o.y);
        else if(i===3&&spots.length>=5){const k=ARSENAL_IDS[Math.floor(rnd()*ARSENAL_IDS.length)];this.spawn('gun',k,1,o.x,o.z,o.y);}
        else {const kind=supplies[Math.floor(rnd()*supplies.length)];this.spawn(kind,kind,1,o.x,o.z,o.y);}
      }
      if(spots.length===1){const o=spots[0];this.spawn('ammo',w.family,w.mag*2,o.x+.65,o.z,o.y);this.spawn('med','med',1,o.x-.65,o.z,o.y);}
    }
    this.nextDrop=Date.now()+90000;
  }
  start(p){p.inventory=blankInventory();p.unlocked=0;p.weapon=WEAPONS.smg;p.mags=Object.fromEntries(WEAPON_ORDER.map(f=>[f,0]));p.ammo=0;p.grenades=0;p.nextUseAt=0;p.nextLootScan=0;}
  sync(p,notice=''){this.room.toPlayer(p,'inventory',{inventory:p.inventory,weapon:p.weapon.id,ammo:p.ammo,mags:p.mags,unlocked:p.unlocked,g:p.grenades,armor:p.armor,notice});}
  near(p,o,range=3.3){if(!o||dist(p.state,o)>range||Math.abs(p.state.y-o.y)>1.8)return false;
    const dx=o.x-p.state.x,dz=o.z-p.state.z,d=Math.hypot(dx,dz);return d<.25||rayWorld(this.room.map,p.state.x,p.state.y+.65,p.state.z,dx/d,0,dz/d,d)>=d-.15;}
  nearby(p,r=75){const s=p.state,out=[];
    for(let x=Math.floor((s.x-r)/32);x<=Math.floor((s.x+r)/32);x++)for(let z=Math.floor((s.z-r)/32);z<=Math.floor((s.z+r)/32);z++)
      for(const o of this.cells.get(x+':'+z)||[])if(dist(s,o)<r)out.push(o);
    return out;
  }
  refresh(p){p.unlocked=WEAPON_ORDER.reduce((mask,f,i)=>mask|(p.inventory.guns[f]?1<<i:0),0);p.grenades=p.inventory.frag;}
  addGun(p,key){const inv=p.inventory,w=ARSENAL[key];if(!w)return false;const f=w.family,old=inv.guns[f];if(old===key)return false;
    if(!old&&weight(inv)+12>capacity(inv))return false;
    if(old){const loaded=p.weapon.id===f?p.ammo:p.mags[f];this.spawn('gun',old,1,p.state.x+.35,p.state.z,p.state.y,{loaded});}
    inv.guns[f]=key;p.mags[f]=0;
    if(p.weapon.id===f||!p.unlocked){p.weapon=weaponFor(inv,f);p.ammo=0;p.reloadingUntil=0;p.nextFireAt=Date.now()+w.switchMs;}
    this.refresh(p);return true;
  }
  add(p,o){const inv=p.inventory;let n=0;
    if(o.kind==='gun'){if(!this.addGun(p,o.key))return 0;const f=ARSENAL[o.key].family;const loaded=Math.min(ARSENAL[o.key].mag,Math.max(0,o.loaded??Math.ceil(ARSENAL[o.key].mag*.5)));p.mags[f]=loaded;if(p.weapon.id===f)p.ammo=loaded;return 1;}
    if(o.kind==='ammo'){if(!(o.key in inv.ammo))return 0;n=Math.min(o.count,AMMO_LIMIT-inv.ammo[o.key],Math.floor((capacity(inv)-weight(inv))*5+1e-6));if(n>0)inv.ammo[o.key]+=n;return Math.max(0,n);}
    if(Object.hasOwn(MAX_STACK,o.kind)){const unit=WEIGHT[o.kind];n=Math.max(0,Math.min(o.count,MAX_STACK[o.kind]-inv[o.kind],unit?Math.floor((capacity(inv)-weight(inv))/unit):1));inv[o.kind]+=n;this.refresh(p);return n;}
    return 0;
  }
  pickup(p,id,now=Date.now()){
    if(!canAct(this.room,p)||now<p.nextUseAt)return false;
    let o=this.items.get(Number(id));if(!o||!this.near(p,o))return false;p.nextUseAt=now+200;
    if(o.kind==='crate'||o.kind==='drop'){let got=0;for(const item of o.contents){const n=this.add(p,item);item.count-=n;got+=n;}o.contents=o.contents.filter(v=>v.count>0);if(!o.contents.length)this.remove(o);this.sync(p,got?'Crate looted':'Backpack full');return got>0;}
    const n=this.add(p,o);if(!n){this.sync(p,'No space or already equipped');return false;}o.count-=n;if(o.count<=0)this.remove(o);this.sync(p,'Picked up '+lootName(o));return true;
  }
  use(p,kind,now=Date.now()){if(!canAct(this.room,p)||now<p.nextUseAt)return false;const i=p.inventory;
    if(kind==='med'&&i.med&&p.hp<100){i.med--;p.hp=Math.min(100,p.hp+55);p.nextUseAt=now+1200;this.room.toPlayer(p,'healed',{hp:Math.ceil(p.hp)});}
    else if(kind==='armor'&&i.armor&&p.armor<100){i.armor--;p.armor=Math.min(100,p.armor+35);p.nextUseAt=now+500;}
    else if(Object.hasOwn(ATTACHMENTS,kind)&&i[kind]&&i.guns[p.weapon.id]&&!p.reloadingUntil){
      const f=p.weapon.id,slot=ATTACHMENTS[kind].slot,a=i.attachments[f]||={};
      if(a[slot])return false;a[slot]=kind;i[kind]--;if(kind==='scope')i.optics[f]=true;
      p.weapon=weaponFor(i,f);p.nextUseAt=now+300;}
    else return false;this.sync(p,'Equipped / used '+kind);return true;
  }
  detach(p,f,slot,now=Date.now()){
    if(!canAct(this.room,p)||now<p.nextUseAt||p.reloadingUntil||!WEAPON_ORDER.includes(f))return false;
    const i=p.inventory,a=i.attachments[f],kind=a?.[slot];if(!kind)return false;
    delete a[slot];if(kind==='scope')delete i.optics[f];
    if(i[kind]<MAX_STACK[kind])i[kind]++;else this.spawn(kind,kind,1,p.state.x+.45,p.state.z,p.state.y);
    if(p.weapon.id===f)p.weapon=weaponFor(i,f);p.nextUseAt=now+300;this.sync(p,'Attachment removed');return true;
  }
  drop(p,kind,key,now=Date.now()){if(!canAct(this.room,p)||now<p.nextUseAt)return false;const i=p.inventory;let o;
    if(kind==='gun'&&WEAPON_ORDER.includes(key)&&i.guns[key]){o={kind:'gun',key:i.guns[key],count:1,loaded:p.weapon.id===key?p.ammo:p.mags[key]};for(const kind of Object.values(i.attachments[key]||{}))this.spawn(kind,kind,1,p.state.x+.55,p.state.z,p.state.y);delete i.attachments[key];delete i.guns[key];delete i.optics[key];p.mags[key]=0;if(p.weapon.id===key){const next=WEAPON_ORDER.find(f=>i.guns[f]);p.weapon=next?weaponFor(i,next):WEAPONS.smg;p.ammo=next?p.mags[next]:0;p.reloadingUntil=0;}}
    else if(kind==='ammo'&&WEAPON_ORDER.includes(key)&&i.ammo[key]>0){o={kind,key,count:Math.min(30,i.ammo[key])};i.ammo[key]-=o.count;}
    else if(kind!=='pack'&&Object.hasOwn(MAX_STACK,kind)&&i[kind]>0){o={kind,key:kind,count:1};i[kind]--;}
    else return false;p.nextUseAt=now+200;this.spawn(o.kind,o.key,o.count,p.state.x+.45,p.state.z,p.state.y,o);this.refresh(p);this.sync(p,'Item dropped');return true;
  }
  death(p){const i=p.inventory;if(!i)return;const contents=[];for(const [f,key] of Object.entries(i.guns))contents.push({kind:'gun',key,count:1,loaded:p.weapon.id===f?p.ammo:p.mags[f]});for(const [key,count] of Object.entries(i.ammo))if(count)contents.push({kind:'ammo',key,count});for(const a of Object.values(i.attachments||{}))for(const kind of Object.values(a))contents.push({kind,key:kind,count:1});for(const kind of Object.keys(MAX_STACK))if(i[kind])contents.push({kind,key:kind,count:i[kind]});if(contents.length)this.spawn('crate','death',1,p.state.x,p.state.z,p.state.y,{contents});this.start(p);}
  botLoot(p,now){if(!canAct(this.room,p)||now<p.nextUseAt||now<(p.nextLootScan||0))return;p.nextLootScan=now+350;if(p.unlocked&&p.ammo<=0&&p.inventory.ammo[p.weapon.id]===0){const gun=Object.keys(p.inventory.guns).find(f=>p.mags[f]||p.inventory.ammo[f]);if(gun){this.room.handleSwitch(p,gun);return;}}
    for(const o of this.nearby(p,3.4)){if(!this.near(p,o))continue;if(o.kind==='gun'&&p.unlocked&&(p.ammo>0||p.inventory.ammo[p.weapon.id]>0)||o.kind==='ammo'&&!p.inventory.guns[o.key])continue;if(this.pickup(p,o.id,now))break;}
    if(p.hp<50&&p.inventory.med)this.use(p,'med',now);else if(p.unlocked&&!p.reloadingUntil){const a=p.inventory.attachments[p.weapon.id]||{};const mod=Object.keys(ATTACHMENTS).find(k=>p.inventory[k]&&!a[ATTACHMENTS[k].slot]);if(mod)this.use(p,mod,now);}}
  tick(now){
    if(this.cargo){const c=this.cargo,t=(now-c.start)/1000;
      if(t<8){c.plane={x:c.tx-560+t*70,y:c.ty+100,z:c.tz,yaw:-Math.PI/2};return;}
      if(t<20){c.plane=t<13?{x:c.tx+(t-8)*70,y:c.ty+100,z:c.tz,yaw:-Math.PI/2}:null;c.drop={x:c.tx,y:c.ty+100*(1-(t-8)/12),z:c.tz};return;}
      const key=c.key;this.spawn('drop','supply',1,c.tx,c.tz,c.ty,{contents:[{kind:'gun',key,count:1},{kind:'ammo',key:ARSENAL[key].family,count:80},{kind:'med',key:'med',count:2},{kind:'armor',key:'armor',count:2},{kind:'pack',key:'pack',count:1}]});this.cargo=null;return;
    }
    if(now<this.nextDrop)return;this.nextDrop=now+120000;const z=this.room.zone;const x=z.cx+(Math.random()-.5)*z.r*.7,zz=z.cz+(Math.random()-.5)*z.r*.7;const y=groundAt(this.room.map,x,zz);if(y<1)return;const guns=['frost','atlas','swift','titan'];const key=guns[Math.floor(Math.random()*guns.length)];this.cargo={start:now,tx:x,tz:zz,ty:y,key,plane:{x:x-560,y:y+100,z:zz,yaw:-Math.PI/2},drop:null};}
}
