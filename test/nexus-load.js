import assert from 'node:assert/strict';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {createServer} from '../server/index.js';
import {io as client} from 'socket.io-client';
const count=Math.max(2,Math.min(50,Number(process.env.PLAYERS)||50)),duration=6000;
const {server,io,manager,accounts}=createServer(),sockets=[],lag=monitorEventLoopDelay({resolution:20});
const ack=(s,event,data)=>new Promise((res,rej)=>s.timeout(10000).emit(event,data,(err,r)=>err?rej(err):r?.ok?res(r):rej(Error(JSON.stringify(r)))));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let timer;
try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
  const open=async()=>{const s=client(url,{transports:['websocket'],reconnection:false,timeout:10000});sockets.push(s);await new Promise((r,j)=>{s.once('connect',r);s.once('connect_error',j);});return s;};
  const first=await open(),c=await ack(first,'createRoom',{mode:'br',maxPlayers:count,bots:0});
  const a=await ack(first,'join',{name:'Load0'}),participants=[{s:first,id:a.id,snaps:0,seq:0}];
  for(let i=1;i<count;i+=8){await Promise.all(Array.from({length:Math.min(8,count-i)},async(_,j)=>{const s=await open();await ack(s,'joinRoom',{code:c.code});const r=await ack(s,'join',{name:'Load'+(i+j)});participants.push({s,id:r.id,snaps:0,seq:0});}));}
  const room=manager.get(c.code);assert.equal(room.players.size,count);room.beginBR(Date.now());
  const other=await open(),otherRoom=await ack(other,'createRoom',{mode:'ffa',maxPlayers:2,bots:0}),otherJoin=await ack(other,'join',{name:'Isolation'});let leaks=0;other.on('snap',s=>{if(s.p.some(p=>p.i!==otherJoin.id))leaks++;});
  for(const p of participants)p.s.on('snap',s=>{const own=s.p.find(row=>row.i===p.id);if(own){p.snaps++;p.seq=Math.max(p.seq,own.sq);}});
  let seq=0;lag.enable();timer=setInterval(()=>{for(const p of participants)p.s.emit('inputs',[{seq:p.sent=(p.sent||0)+1,f:true,s:true,yaw:seq*.002,pitch:0}]);seq++;},1000/30);
  await sleep(duration);clearInterval(timer);timer=null;lag.disable();
  const min=Math.min(...participants.map(p=>p.snaps)),minAck=Math.min(...participants.map(p=>p.seq));assert(min>=20,'snapshot starvation');assert(minAck>=40,'input starvation');assert.equal(leaks,0);assert(participants.every(p=>p.s.connected));
  console.log(JSON.stringify({realSocketClients:count,durationMs:duration,minimumSnapshots:min,minimumAcknowledgedInput:minAck,meanSnapshots:participants.reduce((a,p)=>a+p.snaps,0)/count,eventLoopP95Ms:Math.round(lag.percentile(95)/1e6),crossRoomLeaks:leaks},null,2));
}finally{if(timer)clearInterval(timer);lag.disable();sockets.forEach(s=>s.disconnect());manager.close();await accounts.close();io.close();server.close();}
