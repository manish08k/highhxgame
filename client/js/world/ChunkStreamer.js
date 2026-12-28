// Renderer-only residency. The shared collision/loot map remains complete at all times.
export class ChunkStreamer{
  constructor({size=160,detail=240,view=950,budget=5}={}){
    this.size=size;this.detail=detail;this.view=view;this.budget=budget;this.tiles=new Map();this.resident=new Set();this.last=null;this.stats={loaded:0,total:0,pending:0};
  }
  add(x,z,create,{near=false,always=false}={}){
    const i=Math.floor(x/this.size),j=Math.floor(z/this.size),key=i+':'+j;
    let tile=this.tiles.get(key);if(!tile){tile={x:(i+.5)*this.size,z:(j+.5)*this.size,entries:[]};this.tiles.set(key,tile);}
    const entry={create,near,always,object:null,tile};tile.entries.push(entry);this.stats.total++;return entry;
  }
  update(x,z,y=0){
    const first=!this.last||Math.hypot(x-this.last.x,z-this.last.z)>this.size*2;this.last={x,z};
    const distance=t=>Math.max(0,Math.hypot(t.x-x,t.z-z)-this.size*.72),wanted=[];
    const detailed=y>85?Math.min(this.detail,175):this.detail;
    for(const tile of this.tiles.values()){
      const d=distance(tile);
      for(const e of tile.entries){
        const r=e.always?Infinity:e.near?detailed:this.view;
        if(d<=r){if(!e.object)wanted.push({e,d:d+(e.near?18:0)});}
        else if(e.object&&d>r+this.size*.7){e.object.remove();e.object=null;this.resident.delete(e);}
      }
    }
    wanted.sort((a,b)=>a.d-b.d);
    let built=0;
    for(const {e,d} of wanted){
      // Teleports and landing need immediate nearby geometry. Far work is budgeted.
      if(built>=this.budget&&!(first&&d<this.size*.8))break;
      e.object=e.create();this.resident.add(e);built++;
    }
    this.stats.loaded=this.resident.size;this.stats.pending=Math.max(0,wanted.length-built);return this.stats;
  }
  dispose(){for(const e of this.resident)e.object?.remove();this.resident.clear();this.tiles.clear();}
}
// Conservative screen-space occlusion: all samples must be behind a single
// opaque collider. Never hide enemies or collidable world geometry.
export function occludedByBox(camera,points,box){
  if(!points.length)return false;
  const inside=camera.x>box.minX&&camera.x<box.maxX&&camera.y>box.minY&&camera.y<box.maxY&&camera.z>box.minZ&&camera.z<box.maxZ;if(inside)return false;
  return points.every(p=>{
    let lo=0,hi=1;
    for(const [k,a,b] of [['x','minX','maxX'],['y','minY','maxY'],['z','minZ','maxZ']]){
      const d=p[k]-camera[k];if(Math.abs(d)<1e-8){if(camera[k]<=box[a]||camera[k]>=box[b])return false;continue;}
      let t=(box[a]-camera[k])/d,u=(box[b]-camera[k])/d;if(t>u)[t,u]=[u,t];lo=Math.max(lo,t);hi=Math.min(hi,u);if(hi<=lo)return false;
    }return lo>=0&&hi<.995;
  });
}
