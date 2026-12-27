import { WEAPONS, WEAPON_ORDER } from './weapons.js';

// Original fictional catalog. Variants share the optimized rig of their weapon family;
// stats, magazine capacity, reload, recoil and ammunition are individually defined.
const variants={
 ar:[['vx7','VX-7',20,600,30],['atlas','Atlas 42',23,510,28],['raven','Raven A2',18,720,32],['vortex','Vortex 9',17,780,35],['ridge','Ridgeline',28,390,20],['mako','Mako Carbine',19,660,30],['sable','Sable DMR',35,240,15]],
 smg:[['k9','K9',13,900,32],['swift','Swift 11',11,1050,40],['pulse','Pulse 45',16,700,25],['echo','Echo Compact',12,960,35],['wisp','Wisp',15,780,28],['hornet','Hornet',14,840,30],['rush','Rush PDW',12,990,36]],
 sg:[['breacher','Breacher',10,75,6],['hammer','Hammer 12',13,52,4],['scatter','Scatter 8',8,155,8],['ember','Ember Pump',11,65,5],['bulwark','Bulwark',9,115,7],['cinder','Cinder Double',15,45,2]],
 sn:[['longshot','Longshot',75,48,5],['frost','Frost SR',84,38,4],['spire','Spire',62,66,6],['horizon','Horizon',70,52,5],['watchman','Watchman',49,135,10],['titan','Titan',91,28,3]]
};
export const ARSENAL=Object.freeze(Object.fromEntries(Object.entries(variants).flatMap(([family,rows])=>rows.map(([key,name,damage,rpm,mag],i)=>[key,Object.freeze({...WEAPONS[family],key,family,name,damage,rpm,mag,reloadMs:WEAPONS[family].reloadMs+((i%3)-1)*100,camKick:WEAPONS[family].camKick*(1+i*.045),range:WEAPONS[family].range*(1+i*.035)})]))));
export const ARSENAL_IDS=Object.keys(ARSENAL);
export const FAMILY_DEFAULT=Object.fromEntries(WEAPON_ORDER.map(f=>[f,variants[f][0][0]]));
export const AMMO_NAMES={ar:'Rifle rounds',smg:'Compact rounds',sg:'Shells',sn:'Precision rounds'};
export const LOOT_NAMES={med:'Medkit',armor:'Armor plate',frag:'Grenade',scope:'Optic',pack:'Expanded backpack'};
export const CAPACITY=110;
export const MAX_STACK={med:6,armor:5,frag:5,scope:4,pack:1};
export const AMMO_LIMIT=240;
export const WEIGHT={med:10,armor:8,frag:7,scope:4,pack:0};
export function capacity(i){return CAPACITY+(i.pack?90:0);}
export function weight(i){return Object.values(i.ammo).reduce((a,b)=>a+b,0)*.2+Object.keys(WEIGHT).reduce((a,k)=>a+(i[k]||0)*WEIGHT[k],0)+Object.keys(i.guns).length*12;}
export function blankInventory(){return {guns:{},ammo:{ar:0,smg:0,sg:0,sn:0},med:0,armor:0,frag:0,scope:0,pack:0,optics:{}};}
export function weaponFor(i,family){const w=ARSENAL[i?.guns?.[family]];return w&&w.family===family?w:WEAPONS[family]||WEAPONS.smg;}
export function lootName(o){return o.kind==='gun'?ARSENAL[o.key]?.name||'Weapon':o.kind==='ammo'?AMMO_NAMES[o.key]||'Ammo':o.kind==='crate'?'Death crate':o.kind==='drop'?'Supply drop':LOOT_NAMES[o.kind]||'Supplies';}
export const VEHICLES={car:{name:'Scout buggy',speed:25,reverse:8,turn:2.1,radius:1.2},bike:{name:'Trail bike',speed:31,reverse:5,turn:2.65,radius:.65},boat:{name:'Coastal launch',speed:20,reverse:7,turn:1.7,radius:1.1}};
