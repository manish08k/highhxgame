import {getMap,matchMap} from '../../shared/maps.js';
import {replayInputs} from '../../shared/physicsReplay.js';
let map;
self.onmessage=({data})=>{
  if(data.type==='warm'){map=matchMap(getMap(data.map));self.postMessage({type:'ready'});return;}
  if(data.type!=='replay')return;
  try{
    if(map?.id!==data.map)map=matchMap(getMap(data.map));
    if(map.big)map.broken=new Set(data.broken);
    self.postMessage({id:data.id,state:replayInputs(data.state,data.inputs,map)});
  }catch(err){self.postMessage({id:data.id,error:String(err.message)});}
};
