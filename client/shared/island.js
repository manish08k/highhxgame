// Operation Island: original deterministic terrain and settlements, shared by client and server.
export const ISLAND_HALF = 1000;
export const TERRAIN_STEP = 8;
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const smooth = t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export const LOCATIONS = [
  {name:'North Harbor',x:-250,z:-650,kind:'port',h:8},
  {name:'Cedar Ridge',x:270,z:-540,kind:'village',h:33},
  {name:'Ironworks',x:595,z:-160,kind:'industrial',h:12},
  {name:'Cairn Town',x:-440,z:-180,kind:'town',h:21},
  {name:'Crossroads',x:10,z:-65,kind:'town',h:22},
  {name:'Sunset Farms',x:-565,z:265,kind:'farm',h:10},
  {name:'Lakeside',x:350,z:240,kind:'village',h:15},
  {name:'South Airfield',x:-155,z:565,kind:'airfield',h:9},
  {name:'Coral Bay',x:455,z:580,kind:'port',h:7},
  {name:'Signal Peak',x:5,z:310,kind:'village',h:29}
];
// Smaller satellite settlements fill the strategic gaps between the ten major landmarks.
export const DISTRICTS=[
 {name:'Beacon Point',x:-580,z:-560,kind:'hamlet',h:10},
 {name:'Birch Crossing',x:12,z:-615,kind:'hamlet',h:19},
 {name:'North Quarry',x:510,z:-475,kind:'hamlet',h:25},
 {name:'West Orchard',x:-720,z:-65,kind:'hamlet',h:12},
 {name:'Mill Village',x:-240,z:80,kind:'hamlet',h:22},
 {name:'East Depot',x:310,z:-90,kind:'hamlet',h:23},
 {name:'Windmill Hill',x:-340,z:390,kind:'hamlet',h:18},
 {name:'South Keys',x:160,z:665,kind:'hamlet',h:9},
 {name:'East Cove',x:670,z:265,kind:'hamlet',h:8},
 {name:'Pine Hamlet',x:-115,z:-355,kind:'hamlet',h:32}
];
const SITES=[...LOCATIONS,...DISTRICTS];
const radius=p=>p.kind==='hamlet'?48:p.kind==='town'?108:p.kind==='airfield'?111:92;
export const ROADS=[];
function segment(ax,az,bx,bz,ha,hb,width=10){
  // End local streets before the coastal beach rather than paving steep sand.
  if(width===6){
    const len=Math.hypot(bx-ax,bz-az),dx=(bx-ax)/len,dz=(bz-az)/len;
    for(let t=0;t<len/2&&coastDistance(ax,az)>-24;t+=4){ax+=dx*4;az+=dz*4;}
    for(let t=0;t<len/2&&coastDistance(bx,bz)>-24;t+=4){bx-=dx*4;bz-=dz*4;}
    if(Math.hypot(bx-ax,bz-az)<8)return;
  }
  const road=[[ax,az],[bx,bz]]; road.width=width;road.ha=ha;road.hb=hb;ROADS.push(road);
}
function highway(a,b,index){
  const dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz),steps=Math.ceil(d/36),bend=Math.min(34,d*.10)*(index%2?1:-1);
  let last=[a.x,a.z,a.h];
  for(let i=1;i<=steps;i++){
    const t=i/steps,offset=Math.sin(Math.PI*t)**2*bend;
    const current=[a.x+dx*t-dz/d*offset,a.z+dz*t+dx/d*offset,a.h+(b.h-a.h)*smooth(t)];
    segment(last[0],last[1],current[0],current[1],last[2],current[2]);last=current;
  }
}
[[0,1],[0,3],[1,2],[1,4],[2,6],[3,4],[3,5],[4,6],[4,9],[5,7],[6,8],[6,9],[7,8],[7,9]].forEach(([a,b],i)=>highway(LOCATIONS[a],LOCATIONS[b],i));
for(const [i,p] of DISTRICTS.entries()){
  const target=LOCATIONS.reduce((a,b)=>Math.hypot(b.x-p.x,b.z-p.z)<Math.hypot(a.x-p.x,a.z-p.z)?b:a);
  highway(p,target,i);
}
for(const p of SITES){
  const r=radius(p)-8,lanes=p.kind==='hamlet'?[0]:[-45,0,45];
  for(const a of lanes){
    segment(p.x-r,p.z+a,p.x+r,p.z+a,p.h,p.h,6);
    segment(p.x+a,p.z-r,p.x+a,p.z+r,p.h,p.h,6);
  }
}
const ROAD_CELL=64,roadGrid=new Map();
for(const road of ROADS){
  const [[a,b],[c,d]]=road;
  for(let i=Math.floor((Math.min(a,c)-65)/ROAD_CELL);i<=Math.floor((Math.max(a,c)+65)/ROAD_CELL);i++)
    for(let j=Math.floor((Math.min(b,d)-65)/ROAD_CELL);j<=Math.floor((Math.max(b,d)+65)/ROAD_CELL);j++){
      const key=i+':'+j;if(!roadGrid.has(key))roadGrid.set(key,[]);roadGrid.get(key).push(road);
    }
}
function roadInfo(x,z){
  let best=Infinity,clearance=Infinity,selected=null,t0=0,sum=0,weights=0;
  for(const road of roadGrid.get(Math.floor(x/ROAD_CELL)+':'+Math.floor(z/ROAD_CELL))||[]){
    const [[ax,az],[bx,bz]]=road,dx=bx-ax,dz=bz-az,t=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz),0,1),d=Math.hypot(x-ax-t*dx,z-az-t*dz);
    if(d<best){best=d;selected=road;t0=t;}
    clearance=Math.min(clearance,d-road.width/2);
    if(d<44){const w=(1-smooth(d/44))**3;sum+=(road.ha+(road.hb-road.ha)*t)*w;weights+=w;}
  }
  return {d:best,clearance,road:selected,t:t0,level:weights?sum/weights:0};
}
export function seeded(seed) {return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
export function coastDistance(x,z) {
  const a=Math.atan2(z,x);
  return Math.hypot(x,z)-(865+55*Math.sin(a*3+.7)+35*Math.cos(a*5-1.6)+18*Math.sin(a*9));
}
function rawHeight(x,z) {
  const shore=coastDistance(x,z);
  const inland=smooth(-shore/135);
  let y=-4+inland*(18+7*Math.sin(x/154)*Math.cos(z/173)+4*Math.sin((x+z)/112)+3*Math.cos((x-2*z)/86));
  y+=inland*(55*Math.exp(-((x+210)**2+(z+335)**2)/79000)+58*Math.exp(-((x-25)**2+(z-330)**2)/71000)+37*Math.exp(-((x-420)**2+(z+310)**2)/88000));
  let weighted=0,weights=0,weight=0;
  for(const p of SITES){
    const d=Math.max(Math.abs(x-p.x),Math.abs(z-p.z)),w=1-smooth((d-radius(p))/75);
    if(w>0){const q=w**5;weighted+=p.h*q;weights+=q;weight=Math.max(weight,w);}
  }
  if(weights)y+=(weighted/weights-y)*weight;
  const {road,d,level}=roadInfo(x,z);
  if(road&&d<44){const strength=(1-smooth((d-road.width/2)/27));y+=(level-y)*strength*(1-weight*(road.width>=8?.55:1));}
  // An actual swimmable inland lake, with a gradual beach and no road cutting through it.
  const lake=Math.hypot((x-535)/66,(z-365)/47);
  const lakeWeight=(1-smooth((lake-.72)/.64))*smooth((d-16)/25)*(1-weight);
  y+=(-3.2-y)*lakeWeight;
  // Cut-and-cover service tunnel: flat dry lower corridor and sloped approaches.
  const trench=(1-smooth((Math.abs(x-8)-16)/16))*(1-smooth((Math.abs(z+216)-24)/40));
  y=y+(13-y)*trench;
  if(shore>-16)y=-4+(y+4)*smooth(-shore/16);return Math.max(-5,y);
}
const N=ISLAND_HALF*2/TERRAIN_STEP+1;
const heights=new Float32Array(N*N);
for(let j=0;j<N;j++) for(let i=0;i<N;i++) heights[j*N+i]=rawHeight(i*TERRAIN_STEP-ISLAND_HALF,j*TERRAIN_STEP-ISLAND_HALF);
// Same diagonal as the mesh indices; exact piecewise planar surface, not bilinear.
export function islandHeight(x,z) {
  const a=clamp((x+ISLAND_HALF)/TERRAIN_STEP,0,N-1.00001), b=clamp((z+ISLAND_HALF)/TERRAIN_STEP,0,N-1.00001);
  const i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j,k=j*N+i;
  const A=heights[k],B=heights[k+1],C=heights[k+N],D=heights[k+N+1];
  return u+v<=1?A+(B-A)*u+(C-A)*v:D+(C-D)*(1-u)+(B-D)*(1-v);
}
export function roadDistance(x,z){return roadInfo(x,z).d;}
export function roadClearance(x,z){return roadInfo(x,z).clearance;}
export function buildIsland(map) {
  map.big=true;map.heightAt=islandHeight;map.locations=LOCATIONS;map.districts=DISTRICTS;map.roads=ROADS;map.houses=[];map.nature=[];map.loot=[];map.ladders=[];map.lifts=[];
  const rand=seeded(87321);
  const box=(x,z,w,d,h,y,type,color)=>{const b={minX:x-w/2,maxX:x+w/2,minY:y,maxY:y+h,minZ:z-d/2,maxZ:z+d/2,type,color};if(['door','glass','fence'].includes(type)){b.breakId='b'+map.colliders.length;b.hp=type==='glass'?20:type==='door'?70:100;}map.colliders.push(b);return b;};
  const house=(x,z,w,d,h,color,kind)=>{
    const y=islandHeight(x,z),t=.34,door=kind==='industrial'?3.6:2.5;
    // Four walls with actual doors and windows: render and collision use these very same segments.
    for(const side of [-1,1]) {
      const Z=z+side*d/2;
      for(const s of [-1,1]){
        const span=(w-door)/2,cx=x+s*(w+door)/4;
        if(w>=11&&side===1){
          const win=Math.min(1.85,span*.52);
          for(const k of [-1,1])box(cx+k*(span+win)/4,Z,(span-win)/2,t,h,y,'housewall',color);
          box(cx,Z,win,t,1,y,'housewall',color);box(cx,Z,win,t,h-2.35,y+2.35,'housewall',color);
          box(cx,Z,win-.08,.07,1.28,y+1.04,'glass',0x81bbce);
        }else box(cx,Z,span,t,h,y,'housewall',color);
      }
      box(x,Z,door,t,h-2.65,y+2.65,'housewall',color);
      const X=x+side*w/2;
      for(const s of [-1,1]) box(X,z+s*(d+2.4)/4,t,(d-2.4)/2,h,y,'housewall',color);
      box(X,z,t,2.4,1,y,'housewall',color);
      box(X,z,t,2.4,h-2.4,y+2.4,'housewall',color);
    }
    const roofColor=kind==='industrial'?0x52626b:[0x813d31,0x544b42,0x65767a,0x5b6151][map.houses.length%4];
    box(x,z,w+.9,d+.9,.38,y+h,'houseroof',roofColor);
    // A closed rear door leaves the main entrance clear; breakable glass and fencing.
    if(map.houses.length%3===0)box(x,z-d/2,door-.1,.15,2.63,y,'door',0x795841);
    for(const side of [-1,1])box(x+side*w/2,z,.08,2.3,1.38,y+1,'glass',0x81bbce);

    // Loft level built above select tall buildings, with exterior ladder and open entrance.
    if(h>=5.7){const fy=y+h,top=fy+3.25;
      for(const side of [-1,1]){
        box(x+side*w/2,z,.38,d,3.25,fy,'housewall',color);
        const Z=z+side*d/2;
        for(const s of [-1,1])box(x+s*(w+door)/4,Z,(w-door)/2,.38,3.25,fy,'housewall',color);
        box(x,Z,door,.38,.65,fy+2.6,'housewall',color);
      }
      box(x,z,w+.8,d+.8,.3,top,'houseroof',0x52666c);
      box(x,z+d/2+.9,2.8,2.5,.35,fy-.02,'houseroof',0x6c7777);
      map.ladders.push({x,z:z+d/2+2,bottom:islandHeight(x,z+d/2+2),top:fy+.38});
      map.ladders.push({x:x+w*.29,z:z+d/2+.75,bottom:fy+.38,top:top+.3});
    }
    const style=kind==='industrial'?'warehouse':kind==='shop'?'market':h>=5.7?'apartment':map.houses.length%3===0?'cottage':'villa';
    if(style==='cottage'){
      // Stepped tile roof has real matching physical surfaces, not invisible roof collision.
      for(let i=0;i<4;i++)box(x,z,w+.85,d+.85-i*d*.22,.27,y+h+.38+i*.27,'houseroof',roofColor);
    }else if(style==='market'){
      box(x,z+d/2+1.1,w+.4,2.5,.20,y+2.85,'houseroof',0xa4653c);
    }else if(style==='apartment'){
      for(const side of [-1,1])box(x+side*(w/2-.12),z,.22,d,.55,y+h+3.55,'houseroof',0x9da39c);
    }
    const lootSpots=[{x,z:z+d*.22,y},{x:x-w*.25,z,y},{x:x+w*.25,z,y},{x,z:z-d*.22,y},{x:x-w*.22,z:z+d*.24,y},{x:x+w*.22,z:z-d*.18,y}];
    map.houses.push({x,z,w,d,h,y,color,kind,style,door,lootSpots});
    if(kind!=='industrial'){
      // Room divider with two wide openings; furniture leaves traversable aisles.
      if(w>=11){box(x-w*.12,z-d*.35,.20,d*.30,2.8,y,'housewall',0xb9b3a5);box(x-w*.12,z+d*.35,.20,d*.30,2.8,y,'housewall',0xb9b3a5);}
      box(x-w*.35,z-d*.32,1.5,2.05,.56,y,'bed',0x9b9a80);
      box(x+w*.35,z-d*.35,1.55,.65,.9,y,'counter',0x7d7770);
      box(x+w*.35,z+d*.34,1.15,.52,1.65,y,'shelf',0x766c5d);
      box(x-w*.35,z+d*.32,1.95,.9,.7,y,'sofa',0x667a73);
      box(x+w*.32,z-d*.14,.63,.66,1.68,y,'fridge',0xd5d9d2);
      if(w>12)box(x+w*.35,z+d*.04,1.25,.75,.77,y,'desk',0x745b46);
      if(kind==='shop')box(x-w*.32,z-d*.04,1.4,.8,.93,y,'counter',0xa38964);
    }else{
      for(const side of [-1,1])for(let j=0;j<3;j++)box(x+side*w*.33,z+(j-1)*d*.25,1.8,1.3,1.15,y,'warehousecrate',j%2?0x8e927e:0x746746);
      box(x+w*.35,z+d*.37,1.8,.75,1.9,y,'shelf',0x54616a);
    }
    if(h>=5.7){
      const floor=y+h+.38;
      box(x-w*.32,z-d*.30,1.8,.84,.7,floor,'sofa',0x65736c);
      box(x+w*.32,z-d*.32,1.55,1.9,.55,floor,'bed',0x9b9a80);
      box(x+w*.34,z+d*.28,1.1,.6,.8,floor,'desk',0x8a765a);
      lootSpots.push({x,z:z-d*.18,y:floor},{x:x-w*.22,z:z+d*.12,y:floor});
    }
    if(map.packs.length<30) map.packs.push([x,z]);
    else if(map.loot.length<30) map.loot.push([x,z,['ar','sg','sn'][map.loot.length%3]]);
  };
  const palette=[0xc4aa84,0xd8d1bc,0x9bafa3,0xb77963,0xe5c58e,0x829f9f];
  for(const p of SITES) {
    const industrial=p.kind==='industrial'||p.kind==='port',farm=p.kind==='farm',air=p.kind==='airfield',hamlet=p.kind==='hamlet';
    const xs=hamlet?[-29,-14,14,29]:[-80,-63,-29,-14,14,29,63,80];
    const zs=hamlet?[-28,28]:p.kind==='town'?[-80,-63,-29,-14,14,29,63,80]:(industrial?[-75,-58,-24,24,58,75]:[-75,-24,24,75]);
    for(const dz of zs)for(const dx of xs){
      const x=p.x+dx,z=p.z+dz;
      if(Math.max(Math.abs(dx),Math.abs(dz))>radius(p)-8||air&&Math.abs(dz)<22)continue;
      if(Math.abs(x-8)<36&&Math.abs(z+216)<76)continue;
      if(p.name==='Signal Peak'&&Math.hypot(dx+73,dz-48)<20)continue;
      if(industrial&&Math.abs(dx)>45&&Math.abs(dz)<38)continue;
      if(p.kind==='port'&&dx>42&&Math.abs(dz+16)<15)continue;
      if(farm&&dx<-40&&dz>45)continue;
      const large=(industrial||air)&&Math.abs(dx)!==14&&Math.abs(dx)!==29;
      const w=large?16:9.3+rand()*3.5,d=large?17:10.2+rand()*4;
      // Parcel footprint, a clear path to the entrance, no overlapping streets / lots.
      if(coastDistance(x,z)>-22||[-1,0,1].some(a=>[-1,0,1].some(b=>roadDistance(x+a*(w/2+1),z+b*(d/2+1))<5.7)))continue;
      if(map.houses.some(h=>Math.abs(h.x-x)<(h.w+w)/2+3&&Math.abs(h.z-z)<(h.d+d)/2+3))continue;
      const y=islandHeight(x,z);
      if(y<1.2||[-1,1].some(a=>[-1,1].some(b=>Math.abs(islandHeight(x+a*w/2,z+b*d/2)-y)>.40)))continue;
      const kind=large?'industrial':p.kind==='town'&&rand()<.24?'shop':'home';
      const h=large?5.2:!hamlet&&rand()<.27?5.7:3.15+rand()*.65;
      house(x,z,w,d,h,palette[Math.floor(rand()*palette.length)],kind);
      map.spawns.push([x,z+d/2+3.4],[x,z-d/2-3.4]);
    }
    if(industrial) for(let i=0;i<5;i++) {const x=p.x-55+i*9,z=p.z+12;if(!map.houses.some(h=>Math.abs(h.x-x)<h.w/2+5&&Math.abs(h.z-z)<h.d/2+3)&&roadDistance(x,z)>6)box(x,z,7,3,3,islandHeight(x,z),'container', [0xa44d39,0x477c85,0xb18c4b][i%3]);}
    if(p.name==='Signal Peak') {
      box(p.x-73,p.z+48,7,7,21,islandHeight(p.x-73,p.z+48),'tower',0x516877);
      box(p.x-73,p.z+48,11,11,2,islandHeight(p.x-73,p.z+48)+21,'tower',0xabbcc2);
      const lx=p.x-73+6.5,lz=p.z+48,ly=islandHeight(lx,lz);map.lifts.push({id:'signal-lift',x:lx,z:lz,bottom:ly,top:islandHeight(p.x-73,p.z+48)+23});
      // Exterior ladder clears the larger top platform; step across onto the roof.
      map.ladders.push({x:p.x-73,z:p.z+54.15,bottom:islandHeight(p.x-73,p.z+54.15),top:islandHeight(p.x-73,p.z+48)+23.1});
    }
    if(p.kind==='port') {
      for(let i=0;i<3;i++){const x=p.x+52+i*7,z=p.z-16;if(!map.houses.some(h=>Math.abs(h.x-x)<h.w/2+3&&Math.abs(h.z-z)<h.d/2+3)&&roadDistance(x,z)>6)box(x,z,3,3,11,islandHeight(x,z),'tower',0x9e7442);}
    }
    if(p.kind==='industrial') {
      for(let i=0;i<3;i++){const x=p.x+55,z=p.z-25+i*15;if(!map.houses.some(h=>Math.abs(h.x-x)<h.w/2+5&&Math.abs(h.z-z)<h.d/2+5)&&roadDistance(x,z)>9)box(x,z,8,8,14,islandHeight(x,z),'silo',0x899da0);}
    }
    if(farm) for(let i=0;i<7;i++){const x=p.x+70,z=p.z-42+i*13;if(!map.houses.some(h=>Math.abs(h.x-x)<h.w/2+3&&Math.abs(h.z-z)<h.d/2+3)&&roadDistance(x,z)>6)box(x,z,3,3,2,islandHeight(x,z),'hay',0xc19b51);}
  }
  // Roadside furniture is placed in the verge, with real pole collision.
  for(const r of ROADS){if(r.width!==6)continue;
    const [[ax,az],[bx,bz]]=r,dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
    for(let t=13;t<len-12;t+=34){
      const x=ax+dx*t/len-dz/len*5.4,z=az+dz*t/len+dx/len*5.4,y=islandHeight(x,z);
      if(y<1||roadDistance(x,z)<5.2||map.houses.some(h=>Math.abs(h.x-x)<h.w/2+1.8&&Math.abs(h.z-z)<h.d/2+1.8)||map.spawns.some(([a,b])=>Math.hypot(a-x,b-z)<2))continue;
      box(x,z,.20,.20,4.5,y,'streetlamp',0x5a6867);
    }
  }
  // Seeded forests, loose rocks and palms. Avoid roads, town pads, and deep water.
  for(let i=0;i<15000;i++) {
    const x=(rand()-.5)*1800,z=(rand()-.5)*1800,y=islandHeight(x,z);
    if((Math.abs(x-8)<35&&Math.abs(z+216)<72)||y<1.1||coastDistance(x,z)>-30||roadDistance(x,z)<10||SITES.some(p=>Math.max(Math.abs(x-p.x),Math.abs(z-p.z))<radius(p)+10))continue;
    const kind=rand()<.16?'rock':y<8?'palm':rand()<.48?'pine':'oak';
    if(map.nature.length>=3400)break;
    const density=.53+.32*Math.sin(x/76)*Math.sin(z/115);if(rand()>density)continue;
    const s=.65+rand()*.9;
    map.nature.push({x,y,z,s,kind,rot:rand()*Math.PI*2});
    if(kind==='rock')box(x,z,2.4*s,2*s,1.7*s,y,'rock',0x7c8277);
    else box(x,z,.65*s,.65*s,4.8*s,y,'trunk',0x67503a);
  }
  // Original below-grade, open-ended bunker. Terrain and collider geometry are shared.
  box(8,-216,14,48,.45,16.2,'houseroof',0x68716c);
  for(const side of [-1,1])box(8+side*6.8,-216,.5,48,3.3,13,'housewall',0x7a8077);
  for(const z of [-230,-202])box(3,z,1.8,1.2,1.1,13,'warehousecrate',0x7c8369);
  map.houses.push({x:8,z:-216,w:12,d:48,h:3.2,y:13,color:0x68716c,kind:'bunker'});
  // Collision-backed courtyard/street furnishings. Clear building openings,
  // entrances, road shoulders, spawn paths and existing geometry.
  for(let i=0;i<map.houses.length;i++){
    const h=map.houses[i];if(h.kind==='bunker'||i%4)continue;
    for(const side of [-1,1]){
      const x=h.x+side*(h.w/2+.83),z=h.z-h.d*.31,y=islandHeight(x,z);
      const planter=h.kind!=='industrial'&&i%8===0,w=.65,d=planter?1.25:1.5,height=planter?.68:.5;
      if(roadClearance(x,z)<1.5||Math.abs(y-h.y)>.35||
        map.spawns.some(([a,b])=>Math.hypot(a-x,b-z)<2.1)||
        map.colliders.some(b=>x+w/2+.22>b.minX&&x-w/2-.22<b.maxX&&z+d/2+.22>b.minZ&&z-d/2-.22<b.maxZ&&y+height>b.minY&&y<b.maxY))continue;
      box(x,z,w,d,height,y,planter?'planter':'streetbench',planter?0x8c8c79:0x625845);
    }
  }
  // Guarantee every starting region has loot. No dynamic map asset downloads.
  map.packs=[];map.loot=[];
  for(const p of LOCATIONS) {
    const homes=map.houses.filter(h=>Math.hypot(h.x-p.x,h.z-p.z)<90);
    homes.slice(0,3).forEach(h=>map.packs.push([h.x,h.z]));
    homes.slice(3,6).forEach((h,i)=>map.loot.push([h.x,h.z,['ar','sg','sn'][i]]));
  }
  map.spawns=map.spawns.filter(([x,z])=>islandHeight(x,z)>1&&!map.colliders.some(b=>x+.55>b.minX&&x-.55<b.maxX&&z+.55>b.minZ&&z-.55<b.maxZ));
  // Only floor positions with room to stand can receive interactive items.
  for(const h of map.houses){
    h.lootSpots=(h.lootSpots||[{x:h.x,z:h.z,y:h.y}]).filter(o=>!map.colliders.some(b=>o.x+.42>b.minX&&o.x-.42<b.maxX&&o.z+.42>b.minZ&&o.z-.42<b.maxZ&&o.y+.9>b.minY&&o.y+.05<b.maxY));
    if(!h.lootSpots.length)h.lootSpots.push({x:h.x,z:h.z,y:h.y});
  }
  return map;
}
