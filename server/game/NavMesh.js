import { groundAt, nearbyBoxes } from '../../client/shared/maps.js';
import { PLAYER, STANCE } from '../../client/shared/constants.js';

// Lazily generated triangular walkable surface. A bounded local mesh connects adjacent
// triangles by shared edges. Coarse outdoor triangles and fine settlement triangles are
// generated only around a route; authoritative movement is never overridden by navigation.
export class NavMesh {
  constructor(map,{size=2,maxNodes=350}={}){this.map=map;this.size=size;this.maxNodes=maxNodes;this.cache=new Map();this.revision=-1;}
  prepare(){const rev=this.map.broken?.size||0;if(rev!==this.revision){this.cache.clear();this.revision=rev;}}
  point(x,z){const y=groundAt(this.map,x,z);return {x,y,z};}
  clear(a){
    const {x,y,z}=a,r=PLAYER.radius+.045;
    if(Math.abs(x)>this.map.half-r||Math.abs(z)>this.map.half-r||y<.1&&this.map.big)return false;
    return ![...nearbyBoxes(this.map,x,z,r+.05)].some(b=>x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&y+STANCE[0].h>b.minY+.02&&y+.035<b.maxY);
  }
  segment(a,b){
    const d=Math.hypot(b.x-a.x,b.z-a.z),n=Math.max(1,Math.ceil(d/.65));let last=a;
    for(let i=0;i<=n;i++){const v=this.point(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n);if(!this.clear(v)||i&&Math.abs(v.y-last.y)>Math.max(.31,d/n*.65))return false;last=v;}return true;
  }
  tri(i,j,k){
    const key=i+':'+j+':'+k;if(this.cache.has(key))return this.cache.get(key);
    const d=this.size,x=i*d,z=j*d,verts=k===0?[[x,z],[x+d,z],[x,z+d]]:[[x+d,z+d],[x,z+d],[x+d,z]];
    const c=this.point(verts.reduce((s,v)=>s+v[0],0)/3,verts.reduce((s,v)=>s+v[1],0)/3);
    // Centroids and shared edge portals are checked with actual capsule clearance.
    const t=this.clear(c)?{i,j,k,key,c,verts}:null;
    if(this.cache.size>30000)this.cache.clear();this.cache.set(key,t);return t;
  }
  neighbors(n){
    const {i,j,k}=n,coords=k===0?[[i,j,1],[i-1,j,1],[i,j-1,1]]:[[i,j,0],[i+1,j,0],[i,j+1,0]],out=[];
    for(const a of coords){const t=this.tri(...a);if(t&&this.segment(n.c,t.c))out.push(t);}return out;
  }
  near(p,radius=2){
    const i=Math.floor(p.x/this.size),j=Math.floor(p.z/this.size),out=[];
    for(let a=i-radius;a<=i+radius;a++)for(let b=j-radius;b<=j+radius;b++)for(const k of [0,1]){const n=this.tri(a,b,k);if(n&&this.segment(p,n.c))out.push(n);}
    return out.sort((a,b)=>Math.hypot(a.c.x-p.x,a.c.z-p.z)-Math.hypot(b.c.x-p.x,b.c.z-p.z))[0];
  }
  path(start,goal){
    this.prepare();const a=this.point(start.x,start.z),b=this.point(goal.x,goal.z);
    if(Math.abs(start.y-a.y)>1.1||!this.clear(a)||!this.clear(b))return null;
    if(this.segment(a,b))return [b];
    const begin=this.near(a,1),end=this.near(b,1);if(!begin||!end)return null;
    const h=n=>Math.hypot(n.c.x-end.c.x,n.c.z-end.c.z),open=[{n:begin,g:0,f:h(begin)}],cost=new Map([[begin.key,0]]),parents=new Map(),closed=new Set();
    let count=0;
    while(open.length&&count++<this.maxNodes){
      open.sort((a,b)=>b.f-a.f);const {n,g}=open.pop();if(closed.has(n.key))continue;closed.add(n.key);
      if(n.key===end.key){
        const points=[b];let c=n;while(c){points.push(c.c);c=parents.get(c.key);}points.push(a);points.reverse();
        // String-pull through validated corridors; no cutting across collider corners.
        const smooth=[];let i=0;while(i<points.length-1){let j=points.length-1;while(j>i+1&&!this.segment(points[i],points[j]))j--;smooth.push(points[j]);i=j;}return smooth;
      }
      for(const t of this.neighbors(n)){if(closed.has(t.key))continue;const costHere=g+Math.hypot(t.c.x-n.c.x,t.c.z-n.c.z)+Math.abs(t.c.y-n.c.y)*.35;
        if(costHere<(cost.get(t.key)??Infinity)){cost.set(t.key,costHere);parents.set(t.key,n);open.push({n:t,g:costHere,f:costHere+h(t)});}
      }
    }
    return null;
  }
}
