// Original cosmetic catalog. IDs travel over the wire; none change weapon/player stats.
import { WEAPON_ORDER } from './weapons.js';
const COLORWAYS=[
 ['Copper',0xa76a42,0x382e36,0xf0c083],['Lagoon',0x1c8c92,0x183949,0x9fe3c7],
 ['Indigo',0x4a50a0,0x252b52,0xaab7ff],['Saffron',0xc19131,0x4a3831,0xffe4a1],
 ['Moss',0x607c42,0x263c34,0xb9d48b],['Rose',0xad586d,0x473243,0xffb7bc],
 ['Slate',0x657888,0x263746,0xc7d4e0],['Pearl',0xd1c8b9,0x454956,0x88bcc9],
 ['Cobalt',0x235da9,0x24324f,0x75c4f1],['Orchid',0x854a97,0x342a48,0xe3addf],
 ['Sienna',0x9c543d,0x462d2e,0xf6a963],['Pine',0x25745b,0x243c40,0x87c9a4]
];
const FINISHES=[['Alloy','brushed'],['Carbon','carbon'],['Circuit','circuit'],['Quartz','fracture'],['Wildland','camo'],['Shadow','carbon'],['Daybreak','brushed'],['Mosaic','fracture']];
const generatedGuns=COLORWAYS.flatMap(([name,p,s,a],i)=>FINISHES.map(([finish,pattern],j)=>({id:'finish-'+i+'-'+j,name:name+' '+finish,primary:j===5?s:j===6?a:p,secondary:j===5?p:s,accent:j===7?s:a,pattern})));
const generatedOutfits=COLORWAYS.flatMap(([name,p,s,a],i)=>['Recon','Expedition','Patrol','Ridge'].map((cut,j)=>({id:'suit-'+i+'-'+j,name:name+' '+cut,cloth:j===1?s:j===3?a:p,vest:j===2?p:s,plate:j===3?p:a,accent:j===1?p:a,pattern:['camo','brushed','carbon','fracture'][j]})));
export const GUN_SKINS = Object.freeze([
  {id:'field',name:'Field Issue',primary:0x66747b,secondary:0x39434a,accent:0xb0b5ad,pattern:'brushed'},
  {id:'ember',name:'Ember Circuit',primary:0xa52b25,secondary:0x302326,accent:0xffbc4e,pattern:'circuit'},
  {id:'glacier',name:'Glacier',primary:0x215e88,secondary:0x15354c,accent:0xaeeaff,pattern:'fracture'},
  {id:'gold',name:'Gilded Carbon',primary:0xb08a36,secondary:0x2a3035,accent:0xffdb83,pattern:'carbon'},
  {id:'jungle',name:'Jungle Sweep',primary:0x506b34,secondary:0x333e29,accent:0x9caa6d,pattern:'camo'},
  {id:'void',name:'Violet Nebula',primary:0x573c93,secondary:0x25243b,accent:0xce9fff,pattern:'circuit'},
  {id:'arctic',name:'Arctic Quartz',primary:0xdfdfd9,secondary:0x656e7b,accent:0x2494b8,pattern:'fracture'},
  {id:'dune',name:'Dune Breaker',primary:0xb18d60,secondary:0x423931,accent:0xe2c79b,pattern:'camo'},
  {id:'reef',name:'Coral Reef',primary:0x167a75,secondary:0x243e48,accent:0xff8c70,pattern:'fracture'},
  {id:'carbon',name:'Carbon Night',primary:0x3b4650,secondary:0x1e252e,accent:0x93a7b7,pattern:'carbon'},
  {id:'vanguard',name:'Vanguard Circuit',primary:0x177d7b,secondary:0x28353b,accent:0xfbd779,pattern:'circuit',seasonXP:600},
  ...generatedGuns
]);
export const OUTFITS = Object.freeze([
  {id:'ranger',name:'Ranger',cloth:0x647450,vest:0x333e31,plate:0x858c64,accent:0xe6b771,pattern:'camo'},
  {id:'urban',name:'Urban Taskforce',cloth:0x65727a,vest:0x303c49,plate:0x818e95,accent:0x82bbd6,pattern:'camo'},
  {id:'desert',name:'Desert Scout',cloth:0xb39871,vest:0x68513d,plate:0xc2a984,accent:0xffd995,pattern:'camo'},
  {id:'arctic',name:'Polar Recon',cloth:0xc5d1d5,vest:0x556471,plate:0x9baeb9,accent:0x70c4ec,pattern:'fracture'},
  {id:'crimson',name:'Crimson Vanguard',cloth:0x86473f,vest:0x3d2d32,plate:0xa8584a,accent:0xf5bc64,pattern:'brushed'},
  {id:'spectre',name:'Night Spectre',cloth:0x3f4556,vest:0x222a36,plate:0x626c82,accent:0x9a84e4,pattern:'carbon'},
  {id:'pilot',name:'Skyline Pilot',cloth:0x416d88,vest:0x273d4d,plate:0x7599aa,accent:0xf1aa4c,pattern:'brushed'},
  {id:'expedition',name:'Expedition',cloth:0x967c51,vest:0x434f42,plate:0x9b956c,accent:0xafd3a0,pattern:'camo'},
  {id:'sentinel',name:'Season Vanguard',cloth:0x225e61,vest:0x203b42,plate:0x6c9597,accent:0xf4cb79,pattern:'carbon',seasonXP:1500},
  ...generatedOutfits
]);
export const OPERATORS=Object.freeze([{id:'field',name:'Tactical operator',color:0x87958b},{id:'scout',name:'Tactical scout',color:0xa09a84},{id:'legacy',name:'Custom face operator (classic)',color:0x87958b}]);
export const COMPLEXIONS=Object.freeze([{id:'warm',name:'Warm',color:0xc29170},{id:'deep',name:'Deep',color:0x80513e},{id:'light',name:'Light',color:0xe0b49b},{id:'olive',name:'Olive',color:0xab805c}]);
export const HEADWEAR = ['Helmet','Cap','Beanie','Hood','Visor','Recon wrap','No headwear'];
export const HAIRS=Object.freeze([{id:'crop',name:'Cropped',color:0x352a24},{id:'sweep',name:'Swept','color':0x62402b},{id:'curl',name:'Curly',color:0x251e19},{id:'tied',name:'Tied back',color:0x493329},{id:'silver',name:'Silver crop',color:0xb5b8b9}]);
export const FACES=Object.freeze([{id:'standard',name:'Balanced',color:0xc29170},{id:'angular',name:'Angular',color:0xc29170},{id:'round',name:'Round',color:0xc29170}]);
export const ACCESSORIES=Object.freeze([{id:'none',name:'None',color:0x69777c},{id:'glasses',name:'Amber glasses',color:0xb88d47},{id:'scarf',name:'Neck scarf',color:0x617a82},{id:'earpiece',name:'Comms earpiece',color:0x30383b}]);
export const CHUTES = Object.freeze([
  {id:'sand',name:'Sandstorm',primary:0xe5b450,accent:0x493d33},
  {id:'ocean',name:'Ocean Wing',primary:0x2788a9,accent:0xe1f8f3},
  {id:'flame',name:'Firecrest',primary:0xd1543d,accent:0xffca73},
  {id:'night',name:'Nightfall',primary:0x4c526f,accent:0xb0a4ed},
  {id:'forest',name:'Canopy',primary:0x78964c,accent:0xd4e39e},
  ...COLORWAYS.map(([name,primary,,accent],i)=>({id:'wing-'+i,name:name+' Wing',primary,accent}))
]);
export const BACKPACKS = Object.freeze([
  {id:'standard',name:'Field Pack',color:0x59654e},
  {id:'expedition',name:'Expedition Pack',color:0x997452},
  {id:'rescue',name:'Rescue Pack',color:0xa54a38},
  {id:'tech',name:'Tech Pack',color:0x475568},
  {id:'polar',name:'Polar Pack',color:0xa6b5bb},
  ...COLORWAYS.map(([name,color],i)=>({id:'pack-'+i,name:name+' Pack',color}))
]);
export const PETS=Object.freeze([{id:'none',name:'No companion',color:0x69777c},{id:'drone',name:'Scout drone',color:0x68d3c9},{id:'emberbot',name:'Ember drone',color:0xe58b50},...COLORWAYS.map(([name,color],i)=>({id:'drone-'+i,name:name+' drone',color}))]);
export const VEHICLE_PAINTS=Object.freeze([{id:'field',name:'Field',color:0x6a7b68},{id:'ocean',name:'Ocean',color:0x3598b4},{id:'ember',name:'Ember',color:0xbe6445},{id:'night',name:'Night',color:0x394657}, ...COLORWAYS.map(([name,color],i)=>({id:'paint-'+i,name,color}))]);
const pick=(list,id)=>list.find(item=>item.id===id)||list[0];
const index=(v,max)=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.min(max,Math.floor(v))):0;
export const gunSkin=id=>pick(GUN_SKINS,id);
export const outfit=id=>pick(OUTFITS,id);
export const chuteSkin=id=>pick(CHUTES,id);
export const backpack=id=>pick(BACKPACKS,id);
export const vehiclePaint=id=>pick(VEHICLE_PAINTS,id);
export function normalizeCosmetics(raw) {
  const r=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
  return {c:index(r.c,7),h:index(r.h,HEADWEAR.length-1),body:pick(OPERATORS,r.body).id,tone:pick(COMPLEXIONS,r.tone).id,outfit:outfit(r.outfit).id,
    guns:Object.fromEntries(WEAPON_ORDER.map(w=>[w,gunSkin(r.guns?.[w]).id])),
    hair:pick(HAIRS,r.hair).id,face:pick(FACES,r.face).id,accessory:pick(ACCESSORIES,r.accessory).id,chute:chuteSkin(r.chute).id,backpack:backpack(r.backpack).id,pet:pick(PETS,r.pet).id,vehiclePaint:pick(VEHICLE_PAINTS,r.vehiclePaint).id};
}
