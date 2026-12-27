import assert from 'node:assert/strict';
import {GameRoom,normalizeRules} from '../server/game/GameRoom.js';
import {createState,eyeOf} from '../client/shared/movement.js';
import {weight,blankInventory,weaponFor} from '../client/shared/expansion.js';
import {GUN_SKINS,OUTFITS,normalizeCosmetics} from '../client/shared/cosmetics.js';
import {Accounts} from '../server/accounts/Accounts.js';
const events=[],io={to(){const o={emit:(n,d)=>events.push({n,d}),except:()=>o};o.volatile=o;return o;}};
let checks=0;const pass=s=>{checks++;console.log('  ✓ '+s);};
assert.equal(GUN_SKINS.length,107);assert.equal(OUTFITS.length,57);
assert.equal(normalizeCosmetics({hair:'bad',face:'round',accessory:'glasses'}).hair,'crop');
assert.equal(normalizeCosmetics({face:'round'}).face,'round');assert.equal(normalizeCosmetics({accessory:'glasses'}).accessory,'glasses');pass('107 distinct finishes, 57 outfits and validated customization');
const room=()=>new GameRoom(io,'APEX',normalizeRules({mode:'br',maxPlayers:4,bots:0}));
{
 const r=room(),p=r.addPlayer('a','Alpha');r.beginBR(Date.now());p.state=createState(0,20,0);const now=Date.now();
 r.gear.add(p,{kind:'gun',key:'vx7',count:1});const base=p.weapon;
 for(const [j,kind] of ['grip','stabilizer','quickmag','scope'].entries()){
   r.gear.add(p,{kind,key:kind,count:1});assert.ok(r.gear.use(p,kind,now+j*400));
 }
 assert.ok(p.weapon.reloadMs<base.reloadMs);assert.ok(p.weapon.camKick<base.camKick);assert.ok(p.weapon.spreadMove<base.spreadMove);assert.ok(p.inventory.optics.ar);
 const oldWeight=weight(p.inventory);assert.ok(r.gear.detach(p,'ar','reload',now+2000));assert.equal(p.weapon.reloadMs,base.reloadMs);assert.equal(weight(p.inventory),oldWeight);
 assert.ok(r.gear.drop(p,'gun','ar',now+2500));assert.equal(p.unlocked,0);assert.equal(Object.keys(p.inventory.attachments).length,0);assert.ok([...r.gear.items.values()].some(o=>o.kind==='grip'));r.stop();pass('loot, equip, stat effects, detach, weight conservation and drop');
}
function projectileCase(glass=false,wall=false){
 const r=room(),p=r.addPlayer('a','Alpha'),q=r.addPlayer('b','Beta');r.beginBR(Date.now());const now=Date.now();
 r.map={big:true,half:100,heightAt:()=>0,colliders:[],broken:new Set()};
 if(glass||wall){const b={minX:-2,maxX:2,minY:0,maxY:4,minZ:-11,maxZ:-10,type:glass?'glass':'wall'};if(glass){b.breakId='glass1';b.hp=1;r.map.grid=new Map([['0:-1',[b]],['-1:-1',[b]]]);}r.map.colliders.push(b);}
 for(const [x,a] of [[0,p],[-25,q]]){a.state=createState(0,0,x);a.protectedUntil=0;a.history=[];}
 r.gear.add(p,{kind:'gun',key:'vx7',count:1});p.ammo=10;p.nextFireAt=0;p.weapon={...p.weapon,spreadBase:0,spreadMove:0,spreadAir:0};r.handleShoot(p,{yaw:0,pitch:-.006,t:now,ads:true});
 assert.equal(q.hp,100);assert.equal(r.projectiles.length,1);for(let i=0;i<20;i++)r.stepProjectiles(now+i*17);
 if(wall)assert.equal(q.hp,100);else assert.ok(q.hp<100,'expected projectile collision');
 if(glass)assert.ok(r.map.broken.has('glass1'));
 r.stop();
}
projectileCase();pass('server projectile flight has time of travel and authoritative hit');
projectileCase(false,true);pass('solid geometry blocks shots');
projectileCase(true);pass('destroyed game glass permits reduced-damage continuation');
const users=new Map(),store={get:async k=>structuredClone(users.get(k)||null),put:async u=>users.set(u.lower,structuredClone(u)),top:async()=>[]};
const ac=new Accounts(store,'test-apex');
try{
 await ac.register('Alpha','abcdef');await ac.register('Beta','abcdef');const a=await store.get('alpha'),b=await store.get('beta');
 await assert.rejects(()=>ac.socialAction(a,'message','Beta','hello'),/Friends only/);
 await ac.socialAction(a,'friendRequest','Beta');await ac.socialAction(b,'friendAccept','Alpha');
 await ac.socialAction(a,'message','Beta','Ready?');await ac.socialAction(a,'invite','Beta','ABCDE');
 const profile=ac.profile(await store.get('beta'));assert.equal(profile.social.mail.length,2);assert.equal(profile.social.mail[1].text,'ABCDE');pass('friend-only persisted chat and room invitations');
 ac.bump('alpha','matches',3);ac.bump('alpha','kills',5);await ac.flush();const p=ac.profile(await store.get('alpha'));assert.equal(p.xp,200);assert.equal(p.daily.filter(m=>m.earned).length,2);
 ac.bump('alpha','kills',5);await ac.flush();assert.equal(ac.profile(await store.get('alpha')).xp,200);pass('daily XP granted once from server stats');
}finally{await ac.close();}
console.log('ALL '+checks+' APEX CHECKS PASSED');
