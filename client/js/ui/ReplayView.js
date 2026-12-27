import {getMap,groundAt} from '../../shared/maps.js';
import {SERVER_URL} from '../config.js';
const $=id=>document.getElementById(id);
const KEY='hx_replays';
const read=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'[]').filter(v=>v&&typeof v.id==='string').slice(0,12);}catch{return [];}};
export function rememberReplay(id,map,server=SERVER_URL){if(!id)return;try{localStorage.setItem(KEY,JSON.stringify([{id,map,server,date:Date.now()},...read().filter(v=>v.id!==id)].slice(0,12)));}catch{}}
let instance;
export function replayViewer(){return instance||=new ReplayView();}
class ReplayView{
  constructor(){
    this.el=$('replayDialog');this.canvas=$('replayCanvas');this.ctx=this.canvas.getContext('2d');this.playing=false;this.rate=1;this.t=0;this.index=0;this.request=0;
    $('replayClose').onclick=()=>this.close();$('replayPlay').onclick=()=>{if(!this.data)return;this.playing=!this.playing;if(this.playing&&this.t>=this.data.duration)this.t=0;this.last=performance.now();this.tick();};
    $('replaySeek').oninput=e=>{this.t=Number(e.target.value);this.playing=false;this.draw();};$('replaySpeed').onchange=e=>this.rate=Number(e.target.value);
    $('replayLoad').onclick=()=>this.load($('replayId').value.trim());$('replayExport').onclick=()=>this.download();
    $('replayFile').onchange=async e=>{const f=e.target.files?.[0];if(!f)return;try{if(f.size>10*1024*1024)throw Error('Replay is too large');this.set(JSON.parse(await f.text()));}catch(err){$('replayStatus').textContent=err.message;}};
    $('replayFocus').onchange=()=>this.draw();window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!this.el.classList.contains('hidden'))this.close();});
  }
  open(id){
    this.el.classList.remove('hidden');$('replayRecent').replaceChildren();
    for(const r of read()){const b=document.createElement('button');b.className='btn ghost';b.textContent=(r.map||'Match')+' · '+new Date(r.date).toLocaleString();b.onclick=()=>this.load(r.id,r.server);$('replayRecent').append(b);}
    if(id){$('replayId').value=id;this.load(id);}
    else if(this.data)this.draw();
  }
  close(){this.playing=false;cancelAnimationFrame(this.raf);this.el.classList.add('hidden');const url=new URL(location.href);if(url.searchParams.has('replay')){url.searchParams.delete('replay');history.replaceState(null,'',url);}}
  async load(id,server=SERVER_URL){
    if(!/^[0-9a-f-]{36}$/i.test(id)){$('replayStatus').textContent='Enter a completed match replay ID';return;}
    const request=++this.request;this.playing=false;$('replayStatus').textContent='Loading match…';
    try{const r=await fetch(server+'/api/replay/'+encodeURIComponent(id));if(!r.ok)throw Error('Replay expired or not finished');const data=await r.json();if(this.request===request){this.set(data);rememberReplay(id,data.map,server);$('replayId').value=id;}}catch(e){if(this.request===request)$('replayStatus').textContent=e.message;}
  }
  set(data){
    if(data?.version!==1||!['island','yard','warehouse'].includes(data.map)||!Array.isArray(data.frames)||!data.frames.length||data.frames.length>10000||!Array.isArray(data.players)||data.players.length>500||!Number.isFinite(data.duration)||data.duration>4*3600000)throw Error('Invalid replay format');
    for(const f of data.frames)if(!Array.isArray(f)||!Number.isFinite(f[0])||!Array.isArray(f[1])||f[1].length>100||f[1].some(r=>!Array.isArray(r)||r.length<10||r.some(v=>!Number.isFinite(v))))throw Error('Invalid replay frame');
    if(data.players.some(p=>!p||typeof p.name!=='string')||data.duration<0||!Array.isArray(data.events)||data.events.some(e=>!Array.isArray(e)||!e[2]||typeof e[2]!=='object'))throw Error('Invalid replay metadata');
    this.data=data;this.map=getMap(data.map);this.t=0;this.playing=false;this.index=0;$('replaySeek').max=data.duration;$('replaySeek').value=0;$('replayStatus').textContent='Recorded match · '+data.players.length+' players · '+Math.round(data.duration/1000)+' seconds';
    $('replayFocus').replaceChildren(new Option('All players','all'));data.players.forEach((p,i)=>$('replayFocus').append(new Option(String(p.name||'Player'),String(i))));
    this.base=document.createElement('canvas');this.base.width=this.canvas.width;this.base.height=this.canvas.height;this.background();this.draw();
  }
  background(){
    const g=this.base.getContext('2d'),w=this.base.width,h=this.base.height,m=this.map,P=(x,z)=>[(x/m.half+1)*w/2,(z/m.half+1)*h/2],scale=w/(m.half*2);
    g.fillStyle=m.big?'#174b62':'#26363e';g.fillRect(0,0,w,h);
    if(m.big){const step=8;for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){const v=groundAt(m,(x/w*2-1)*m.half,(y/h*2-1)*m.half);if(v>0){const q=Math.min(1,v/65);g.fillStyle=`rgb(${Math.round(100+44*q)},${Math.round(141-27*q)},${Math.round(84+12*q)})`;g.fillRect(x,y,step,step);}}
      g.strokeStyle='#c8bba0';g.lineWidth=1.5;for(const [a,b] of m.roads){g.beginPath();g.moveTo(...P(...a));g.lineTo(...P(...b));g.stroke();}
      g.fillStyle='#dfd2b6';for(const b of m.houses){const [x,z]=P(b.x,b.z);g.fillRect(x-b.w*scale/2,z-b.d*scale/2,Math.max(1,b.w*scale),Math.max(1,b.d*scale));}
    }else{g.fillStyle='#71818a';for(const b of m.colliders){const [x,z]=P(b.minX,b.minZ);g.fillRect(x,z,(b.maxX-b.minX)*scale,(b.maxZ-b.minZ)*scale);}}
    g.strokeStyle='#d9e8ea20';for(let i=0;i<=8;i++){g.beginPath();g.moveTo(w*i/8,0);g.lineTo(w*i/8,h);g.moveTo(0,h*i/8);g.lineTo(w,h*i/8);g.stroke();}
  }
  tick=()=>{cancelAnimationFrame(this.raf);if(!this.playing)return;const now=performance.now();this.t=Math.min(this.data.duration,this.t+(now-this.last)*this.rate);this.last=now;this.draw();if(this.t>=this.data.duration){this.playing=false;this.draw();return;}this.raf=requestAnimationFrame(this.tick);};
  draw(){
    if(!this.data)return;const g=this.ctx,w=this.canvas.width,h=this.canvas.height,m=this.map,P=(x,z)=>[(x/m.half+1)*w/2,(z/m.half+1)*h/2];g.drawImage(this.base,0,0);const frames=this.data.frames;
    let lo=0,hi=frames.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(frames[mid][0]<=this.t)lo=mid;else hi=mid-1;}const a=frames[lo],b=frames[Math.min(lo+1,frames.length-1)],k=b[0]===a[0]?0:Math.max(0,Math.min(1,(this.t-a[0])/(b[0]-a[0]))),next=new Map(b[1].map(r=>[r[0],r])),focus=$('replayFocus').value;
    if(Array.isArray(a[2])&&a[2].slice(0,3).every(Number.isFinite)&&a[2][2]>=0){const z=a[2],p=P(z[0],z[1]);g.strokeStyle='#b7e8ff';g.lineWidth=2;g.beginPath();g.arc(...p,z[2]/m.half*w/2,0,Math.PI*2);g.stroke();}
    for(const r of a[1]){const s=next.get(r[0])||r;if(!r[5]&&focus!==String(r[0]))continue;const q=Math.hypot(s[1]-r[1],s[3]-r[3])>3000?0:k,[x,z]=P((r[1]+(s[1]-r[1])*q)/10,(r[3]+(s[3]-r[3])*q)/10);const selected=focus===String(r[0]);g.fillStyle=selected?'#ffdf8a':r[5]?'#e5f5ff':'#b44d46';g.strokeStyle='#20313a';g.lineWidth=1;g.beginPath();g.arc(x,z,selected?6:3.6,0,Math.PI*2);g.fill();g.stroke();if(selected||(!m.big&&r[5])){g.font='12px sans-serif';g.fillText(this.data.players[r[0]]?.name||'Player',x+7,z-4);}}
    const fmt=t=>Math.floor(t/60000)+':'+String(Math.floor(t/1000)%60).padStart(2,'0');$('replayClock').textContent=fmt(this.t)+' / '+fmt(this.data.duration);$('replaySeek').value=this.t;$('replayPlay').textContent=this.playing?'Pause':'Play';
    const event=(this.data.events||[]).filter(e=>e[0]<=this.t&&e[1]==='elimination').slice(-5);$('replayEvents').replaceChildren(...event.map(e=>{const p=document.createElement('p'),a=this.data.players.find(x=>x.id===e[2].att),b=this.data.players.find(x=>x.id===e[2].victim);p.textContent=fmt(e[0])+' · '+(a?.name||'Player')+' eliminated '+(b?.name||'Player');return p;}));
  }
  download(){if(!this.data)return;const url=URL.createObjectURL(new Blob([JSON.stringify(this.data)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='highhx-match-replay.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
