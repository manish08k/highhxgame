import { groundAt } from '../../shared/maps.js';
const cache=new WeakMap();
export class IslandMap {
  constructor(canvas,map){
    this.c=canvas;this.g=canvas.getContext('2d');this.half=map.half;this.locations=[...map.locations,...(map.districts||[]),{name:'Service Bunker',x:8,z:-216},{name:'Mirror Lake',x:535,z:365,kind:'hamlet'}];
    const existing=cache.get(map.houses);if(existing){this.base=existing;return;}
    this.base=document.createElement('canvas');this.base.width=this.base.height=1024;
    const g=this.base.getContext('2d'),n=1024,im=g.createImageData(n,n);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const x=(i/n*2-1)*map.half,z=(j/n*2-1)*map.half,y=groundAt(map,x,z),k=(j*n+i)*4;
      let r=71,b=59,gg=112;
      if(y<0){const shallow=Math.max(0,1+y/5);r=30+shallow*23;gg=76+shallow*35;b=105+shallow*33;}
      else if(y<5){r=189;gg=176;b=128;}
      else{const slope=groundAt(map,x+5,z+5)-y,v=Math.min(55,y*.65)+slope*8;
        r=83+v;gg=119+v*.44;b=76+v*.42;
        if(Math.floor(y/12)!==Math.floor(groundAt(map,x+2,z+2)/12)){r-=10;gg-=12;b-=9;}
      }
      im.data[k]=r;im.data[k+1]=gg;im.data[k+2]=b;im.data[k+3]=255;
    }
    g.putImageData(im,0,0);const P=(x)=>(x+map.half)/(map.half*2)*n;
    g.lineCap='round';
    for(const road of map.roads){const [[ax,az],[bx,bz]]=road;g.strokeStyle=road.width>=8?'#e9d0a2':'#bdbea0';g.lineWidth=road.width>=8?4.4:2.1;g.beginPath();g.moveTo(P(ax),P(az));g.lineTo(P(bx),P(bz));g.stroke();}
    g.fillStyle='#345a38';for(const t of map.nature)if(t.kind!=='rock'){g.globalAlpha=.44;g.fillRect(P(t.x),P(t.z),1.5,1.5);}g.globalAlpha=1;
    for(const h of map.houses){g.fillStyle=h.style==='warehouse'?'#a4adb2':h.style==='apartment'?'#e1bf88':'#e8dbc0';g.fillRect(P(h.x-h.w/2),P(h.z-h.d/2),h.w/2000*n,h.d/2000*n);g.strokeStyle='#5e6657';g.lineWidth=.75;g.strokeRect(P(h.x-h.w/2),P(h.z-h.d/2),h.w/2000*n,h.d/2000*n);}
    cache.set(map.houses,this.base);
    g.strokeStyle='#e6e7d62a';g.lineWidth=1;for(let i=0;i<=n;i+=n/10){g.beginPath();g.moveTo(i,0);g.lineTo(i,n);g.moveTo(0,i);g.lineTo(n,i);g.stroke();}
  }
  draw(st,full=false) {
    const {g,c,half}=this,S=c.width,scale=full?S/(half*2):S/560,cx=full?0:st.x,cz=full?0:st.z;
    g.clearRect(0,0,S,S);g.fillStyle='#153e52';g.fillRect(0,0,S,S);g.save();g.translate(S/2,S/2);g.scale(scale,scale);g.translate(-cx,-cz);
    g.drawImage(this.base,-half,-half,half*2,half*2);
    if(st.zone&&st.zone[6]){
      const z=st.zone;
      g.beginPath();g.rect(-half,-half,half*2,half*2);g.arc(z[0],z[1],Math.max(.1,z[2]),0,Math.PI*2,true);g.fillStyle='#315fa04f';g.fill('evenodd');
      for(const [i,color,width] of [[0,'#75dbff',3],[3,'#ffffff',2]]){g.beginPath();g.arc(z[i],z[i+1],z[i+2],0,Math.PI*2);g.strokeStyle=color;g.lineWidth=width/scale;g.stroke();}
    }
    if(st.flight?.active){const f=st.flight;g.strokeStyle='#ffe29a';g.lineWidth=2/scale;g.setLineDash([8/scale,5/scale]);g.beginPath();g.moveTo(f.ax,f.az);g.lineTo(f.bx,f.bz);g.stroke();g.setLineDash([]);g.fillStyle='#fff';g.beginPath();g.arc(f.x,f.z,5/scale,0,Math.PI*2);g.fill();}
    const textSize=(full?13:10)/scale;g.font='700 '+textSize+'px system-ui';g.textAlign='center';g.lineWidth=3/scale;g.strokeStyle='#172e33';
    for(const p of this.locations){if(!full&&Math.hypot(p.x-st.x,p.z-st.z)>340)continue;g.font='700 '+(p.kind==='hamlet'?textSize*.79:textSize)+'px system-ui';g.strokeText(p.name,p.x,p.z-16);g.fillStyle='#f5f2da';g.fillText(p.name,p.x,p.z-16);}
    const pt=(x,z,color,r)=>{g.fillStyle=color;g.beginPath();g.arc(x,z,r/scale,0,Math.PI*2);g.fill();};
    for(const r of st.remotes||[])if(r.alive&&(r.spotted||st.team>=0&&r.team===st.team))pt(r.x,r.z,r.team===st.team?'#71eacb':'#ff9864',3);
    for(const p of st.teamMarkers||[])pt(p.x,p.z,'#71eacb',5);
    for(const p of st.drops||[])pt(p.x,p.z,'#f6a43c',5);
    if(st.marker){const x=st.marker.x,z=st.marker.z;pt(x,z,'#ffb748',5);g.strokeStyle='#ffe0a1';g.lineWidth=1.5/scale;g.beginPath();g.moveTo(st.x,st.z);g.lineTo(x,z);g.stroke();}
    g.save();g.translate(st.x,st.z);g.rotate(-st.yaw);g.scale(1/scale,1/scale);g.fillStyle='#ffe166';g.strokeStyle='#17232b';g.lineWidth=1.5;g.beginPath();g.moveTo(0,-10);g.lineTo(-7,8);g.lineTo(0,5);g.lineTo(7,8);g.closePath();g.fill();g.stroke();g.restore();g.restore();
    if(full){g.fillStyle='#eff5e8';g.font='bold 11px system-ui';g.textAlign='center';for(let i=0;i<10;i++){g.fillText(String.fromCharCode(65+i),(i+.5)*S/10,14);g.fillText(String(i+1),12,(i+.5)*S/10);}}
    g.fillStyle='#fff';g.font='bold 12px system-ui';g.textAlign='left';g.fillText('N ↑',full?S-34:9,full?29:17);
  }
}
