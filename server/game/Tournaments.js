import {randomBytes} from 'node:crypto';
import {HttpError} from '../accounts/Accounts.js';
const WAIT=5*60*1000,TTL=4*60*60*1000;
export class Tournaments {
  constructor(manager){this.manager=manager;this.events=new Map();}
  create(user,size){size=Number(size);if(![4,8].includes(size))throw new HttpError(400,'Choose 4 or 8 entrants');
    this.sweep();if([...this.events.values()].some(t=>t.host===user.lower&&['registration','running'].includes(t.status)))throw new HttpError(409,'You already host an active tournament');if(this.events.size>=20)throw new HttpError(429,'Tournament capacity reached');
    const id=randomBytes(4).toString('hex').toUpperCase(),t={id,host:user.lower,size,status:'registration',created:Date.now(),entrants:[{id:user.lower,name:user.name}],rounds:[],winner:null};this.events.set(id,t);return this.view(t,user);}
  get(id){const t=this.events.get(String(id||'').toUpperCase());if(!t)throw new HttpError(404,'Tournament not found');return t;}
  view(t,user){const names=Object.fromEntries(t.entrants.map(e=>[e.id,e.name]));return {id:t.id,size:t.size,host:names[t.host],canStart:t.host===user.lower,status:t.status,entrants:t.entrants.map(e=>e.name),winner:names[t.winner]||null,rounds:t.rounds.map((round,i)=>round.map(m=>({id:m.id,round:i+1,a:names[m.a],b:names[m.b],winner:names[m.winner]||null,state:m.state,reason:m.reason||null,replayId:m.replayId||null,room:m.state==='waiting'||m.state==='playing'?[m.a,m.b].includes(user.lower)?m.room?.code:null:null}))),error:t.error||null};}
  join(t,user){if(t.entrants.some(e=>e.id===user.lower))return this.view(t,user);if(t.status!=='registration'||t.entrants.length>=t.size)throw new HttpError(409,'Registration closed');t.entrants.push({id:user.lower,name:user.name});return this.view(t,user);}
  start(t,user){if(user.lower!==t.host)throw new HttpError(403,'Only the host can start');if(t.status!=='registration'||t.entrants.length!==t.size)throw new HttpError(409,'Fill every entrant slot first');this.launch(t,t.entrants.map(e=>e.id));return this.view(t,user);}
  launch(t,ids){
    const round=[],created=[];
    for(let i=0;i<ids.length;i+=2){
      const room=this.manager.create({mode:'ffa',map:'yard',maxPlayers:2,bots:0,killLimit:5,timeMin:3});
      if(!room){for(const r of created){r.stop();this.manager.rooms.delete(r.code);}t.status='cancelled';t.error='Regional server full; bracket stopped safely.';return;}
      created.push(room);const m={id:t.id+'-'+(t.rounds.length+1)+'-'+(i/2+1),a:ids[i],b:ids[i+1],state:'waiting',deadline:Date.now()+WAIT,room,winner:null};
      room.bracketMatch={entrants:[m.a,m.b],id:m.id,onReady:()=>m.state='playing',onResult:(winner,replayId)=>this.result(t,m,winner,replayId),onLeave:(p)=>{if(m.state==='playing'&&[m.a,m.b].includes(p.userLower))this.result(t,m,p.userLower===m.a?m.b:m.a,null,'forfeit');}};
      room.state='waiting';room.matchEndsAt=Infinity;round.push(m);
    }
    t.rounds.push(round);t.status='running';
  }
  result(t,m,winner,replayId,reason='played'){
    if(t.status!=='running'||!['waiting','playing'].includes(m.state)||![m.a,m.b].includes(winner))return false;
    m.state='complete';m.winner=winner;m.replayId=replayId;m.reason=reason;m.room.bracketMatch.done=true;
    if(m.room.state!=='over'){m.room.state='over';m.room.restartAt=Infinity;const p=[...m.room.players.values()].find(p=>p.userLower===winner);m.room.io.to(m.room.channel).emit('match',{s:'over',mode:'ffa',tournament:true,board:m.room.sorted(),w:p?{id:p.id,n:p.name,k:p.kills}:null,replayId:null,map:m.room.map.id,maps:[],restartIn:0});m.room.io.to(m.room.channel).emit('objective',{text:'TOURNAMENT '+reason.toUpperCase()+' · Return to brackets'});}
    const round=t.rounds.at(-1);if(round.every(x=>x.state==='complete')){const winners=round.map(x=>x.winner);if(winners.length===1){t.winner=winners[0];t.status='complete';}else this.launch(t,winners);}return true;
  }
  sweep(now=Date.now()){
    for(const [id,t] of this.events){
      if(now-t.created>TTL){for(const m of t.rounds.flat())if(m.room.bracketMatch&&!m.room.bracketMatch.done){m.room.bracketMatch.done=true;m.room.state='over';m.room.restartAt=Infinity;}this.events.delete(id);continue;}
      if(t.status!=='running')continue;
      for(const m of t.rounds.at(-1))if(m.state==='waiting'&&now>=m.deadline){const present=[...m.room.players.values()].filter(p=>p.userLower&&!p.away);
        if(present.length===1)this.result(t,m,present[0].userLower,null,'no-show');
        else if(!present.length){t.status='cancelled';t.error='Both entrants missed a duel. No winner assigned.';for(const match of t.rounds.at(-1)){match.room.bracketMatch.done=true;match.room.state='over';match.room.restartAt=Infinity;}break;}
      }
    }
  }
}
