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
  {name:'Signal Peak',x:5,z:310,kind:'village',h:49}
];
export const ROADS = [[0,1],[0,3],[1,2],[1,4],[2,6],[3,4],[3,5],[4,6],[4,9],[5,7],[6,8],[6,9],[7,8],[7,9]].map(([a,b])=>[[LOCATIONS[a].x,LOCATIONS[a].z],[LOCATIONS[b].x,LOCATIONS[b].z]]);
export function seeded(seed) {return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
export function coastDistance(x,z) {
  const a=Math.atan2(z,x);
  return Math.hypot(x,z)-(865+55*Math.sin(a*3+.7)+35*Math.cos(a*5-1.6)+18*Math.sin(a*9));
}
function rawHeight(x,z) {
  const shore=coastDistance(x,z);
  const inland=smooth(-shore/135);
  let y=-4+inland*(19+11*Math.sin(x/104)*Math.cos(z/133)+7*Math.sin((x+z)/64)+4*Math.cos((x-2*z)/52));
  y+=inland*(78*Math.exp(-((x+210)**2+(z+335)**2)/56000)+90*Math.exp(-((x-25)**2+(z-330)**2)/49000)+51*Math.exp(-((x-420)**2+(z+310)**2)/68000));
  for(const p of LOCATIONS) {
    const d=Math.hypot(x-p.x,z-p.z);
    const r=p.kind==='airfield'?115:87;
    if(d<r+65) y=y+(p.h-y)*(1-smooth((d-r)/65));
  }
  // Cut-and-cover service tunnel: flat dry lower corridor and sloped approaches.
  const trench=(1-smooth((Math.abs(x-8)-16)/16))*(1-smooth((Math.abs(z+216)-24)/40));
  y=y+(13-y)*trench;return Math.max(-5,y);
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
export function roadDistance(x,z) {
  let best=Infinity;
  for(const [[ax,az],[bx,bz]] of ROADS) {
    const dx=bx-ax,dz=bz-az,t=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz),0,1);
    best=Math.min(best,Math.hypot(x-ax-t*dx,z-az-t*dz));
  } return best;
}
export function buildIsland(map) {
  map.big=true;map.heightAt=islandHeight;map.locations=LOCATIONS;map.roads=ROADS;map.houses=[];map.nature=[];map.loot=[];map.ladders=[];map.lifts=[];
  const rand=seeded(87321);
  const box=(x,z,w,d,h,y,type,color)=>{const b={minX:x-w/2,maxX:x+w/2,minY:y,maxY:y+h,minZ:z-d/2,maxZ:z+d/2,type,color};if(['door','glass','fence'].includes(type)){b.breakId='b'+map.colliders.length;b.hp=type==='glass'?20:type==='door'?70:100;}map.colliders.push(b);return b;};
  const house=(x,z,w,d,h,color,kind)=>{
    const y=islandHeight(x,z),t=.42,door=2.5;
    // Four walls with actual doors and windows: render and collision use these very same segments.
    for(const side of [-1,1]) {
      const Z=z+side*d/2;
      for(const s of [-1,1]) box(x+s*(w+door)/4,Z,(w-door)/2,t,h,y,'housewall',color);
      box(x,Z,door,t,h-2.65,y+2.65,'housewall',color);
      const X=x+side*w/2;
      for(const s of [-1,1]) box(X,z+s*(d+2.4)/4,t,(d-2.4)/2,h,y,'housewall',color);
      box(X,z,t,2.4,1,y,'housewall',color);
      box(X,z,t,2.4,h-2.4,y+2.4,'housewall',color);
    }
    box(x,z,w+.9,d+.9,.38,y+h,'houseroof',kind==='industrial'?0x586a70:0x714b3b);
    // A closed rear door leaves the main entrance clear; breakable glass and fencing.
    box(x,z-d/2,door-.1,.15,2.63,y,'door',0x795841);
    for(const side of [-1,1])box(x+side*w/2,z,.08,2.3,1.38,y+1,'glass',0x81bbce);
    if(map.houses.length%4===0)box(x+w/2+3,z+d/2+3,5,.15,1.25,islandHeight(x+w/2+3,z+d/2+3),'fence',0x94866d);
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
    map.houses.push({x,z,w,d,h,y,color,kind});
    // Original indoor layout. Keep centre aisles, windows and entrances clear.
    if(kind==='home'){
      box(x-w*.30,z-d*.30,1.5,2.1,.55,y,'bed',0x9b9a80);
      box(x+w*.32,z-d*.30,1.35,.75,.88,y,'desk',0x745b46);
      box(x+w*.34,z+d*.31,1.15,.52,1.7,y,'shelf',0x766c5d);
    }else{
      for(const side of [-1,1])for(let j=0;j<3;j++)box(x+side*w*.32,z+(j-1)*d*.22,1.55,1.2,1.05,y,'warehousecrate',j%2?0x8e927e:0x746746);
    }
    if(map.packs.length<30) map.packs.push([x,z]);
    else if(map.loot.length<30) map.loot.push([x,z,['ar','sg','sn'][map.loot.length%3]]);
  };
  const palette=[0xc4aa84,0xd8d1bc,0x9bafa3,0xb77963,0xe5c58e,0x829f9f];
  for(const p of LOCATIONS) {
    const industrial=p.kind==='industrial'||p.kind==='port', farm=p.kind==='farm', air=p.kind==='airfield';
    const offsets=air?[[-42,-48],[0,-48],[42,-48],[-42,48],[42,48]]:industrial?[[-35,-36],[35,-36],[-35,36],[35,36],[0,58]]:[[-34,-34],[0,-34],[34,-34],[-34,34],[0,34],[34,34],[-58,0],[58,0]];
    for(const [dx,dz] of offsets) {
      const x=p.x+dx,z=p.z+dz;
      const w=industrial||air?19+rand()*8:farm?12:9+rand()*5,d=industrial||air?14+rand()*5:9+rand()*4;
      house(x,z,w,d,industrial||air?6:3.8+rand()*1.1,palette[Math.floor(rand()*palette.length)],industrial||air?'industrial':'home');
      // spawn outside open entrances, never inside collider.
      map.spawns.push([x,z+d/2+5],[x,z-d/2-5]);
    }
    if(industrial) for(let i=0;i<5;i++) {const x=p.x-55+i*9,z=p.z+12;box(x,z,7,3,3,islandHeight(x,z),'container', [0xa44d39,0x477c85,0xb18c4b][i%3]);}
    if(p.name==='Signal Peak') {
      box(p.x-73,p.z+48,7,7,21,islandHeight(p.x-73,p.z+48),'tower',0x516877);
      box(p.x-73,p.z+48,11,11,2,islandHeight(p.x-73,p.z+48)+21,'tower',0xabbcc2);
      const lx=p.x-73+6.5,lz=p.z+48,ly=islandHeight(lx,lz);map.lifts.push({id:'signal-lift',x:lx,z:lz,bottom:ly,top:islandHeight(p.x-73,p.z+48)+23});
      // Exterior ladder clears the larger top platform; step across onto the roof.
      map.ladders.push({x:p.x-73,z:p.z+54.15,bottom:islandHeight(p.x-73,p.z+54.15),top:islandHeight(p.x-73,p.z+48)+23.1});
    }
    if(p.kind==='town'){
      // Extra original street-side buildings and covered market blocks create denser urban routes.
      for(const side of [-1,1])for(let j=0;j<3;j++){const x=p.x+side*78,z=p.z+(j-1)*23;house(x,z,13,12,5.7,palette[(j+3)%palette.length],'home');map.spawns.push([x,z+11]);}
    }
    if(p.kind==='port') {
      for(let i=0;i<3;i++){const x=p.x+52+i*7,z=p.z-16;box(x,z,3,3,11,islandHeight(x,z),'tower',0x9e7442);}
    }
    if(p.kind==='industrial') {
      for(let i=0;i<3;i++){const x=p.x+55,z=p.z-25+i*15;box(x,z,8,8,14,islandHeight(x,z),'silo',0x899da0);}
    }
    if(farm) for(let i=0;i<7;i++){const x=p.x+70,z=p.z-42+i*13;box(x,z,3,3,2,islandHeight(x,z),'hay',0xc19b51);}
  }
  // Seeded forests, loose rocks and palms. Avoid roads, town pads, and deep water.
  for(let i=0;i<8500;i++) {
    const x=(rand()-.5)*1800,z=(rand()-.5)*1800,y=islandHeight(x,z);
    if((Math.abs(x-8)<35&&Math.abs(z+216)<72)||y<1.1||coastDistance(x,z)>-30||roadDistance(x,z)<10||LOCATIONS.some(p=>Math.hypot(x-p.x,z-p.z)<(p.kind==='airfield'?135:102)))continue;
    const kind=rand()<.16?'rock':y<8?'palm':rand()<.48?'pine':'oak';
    if(map.nature.length>=2300)break;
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
  // Guarantee every starting region has loot. No dynamic map asset downloads.
  map.packs=[];map.loot=[];
  for(const p of LOCATIONS) {
    const homes=map.houses.filter(h=>Math.hypot(h.x-p.x,h.z-p.z)<90);
    homes.slice(0,3).forEach(h=>map.packs.push([h.x,h.z]));
    homes.slice(3,6).forEach((h,i)=>map.loot.push([h.x,h.z,['ar','sg','sn'][i]]));
  }
  return map;
}
