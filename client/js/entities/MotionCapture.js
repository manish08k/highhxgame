// Optional licensed BVH gait samples, normalized to a single stride cycle by the import script.
// No fabricated capture data is shipped. Missing/invalid files retain the procedural IK gait.
let captured=null;
export function validateGait(data){
  if(data?.version!==1||!Array.isArray(data.frames)||data.frames.length<12||data.frames.length>600||data.frames.some(f=>!Array.isArray(f)||f.length!==6||f.some(a=>!Number.isFinite(a)||Math.abs(a)>Math.PI)))return null;
  return data.frames;
}
export async function preloadGait(){
  try{const url=new URL('../../assets/locomotion.json',import.meta.url);const response=await fetch(url);if(!response.ok)return false;captured=validateGait(await response.json());return !!captured;}catch{return false;}
}
export function sampleGait(phase,frames=captured){
  if(!frames)return null;const t=((phase/(2*Math.PI)%1)+1)%1*frames.length,a=Math.floor(t),b=(a+1)%frames.length,k=t-a;
  return frames[a].map((v,i)=>v+(frames[b][i]-v)*k);
}
