export function regionConfig(env=process.env){
  const region=/^[a-z0-9-]{1,24}$/.test(env.HX_REGION||'')?env.HX_REGION:'default';
  let raw=[];try{raw=JSON.parse(env.HX_REGIONS||'[]');}catch{}
  const regions=[],ids=new Set();
  for(const entry of Array.isArray(raw)?raw.slice(0,12):[]){
    if(!entry||!/^[a-z0-9-]{1,24}$/.test(entry.id)||ids.has(entry.id))continue;
    try{const u=new URL(entry.url);if(u.username||u.password||u.pathname!=='/'||u.search||u.hash||!(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))))continue;
      regions.push({id:entry.id,label:String(entry.label||entry.id).slice(0,48),url:u.origin});ids.add(entry.id);
    }catch{}
  }
  return {region,regions};
}
