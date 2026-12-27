import { groundAt } from '../../shared/maps.js';
export class IslandMap {
  constructor(canvas,map){
    this.c=canvas;this.g=canvas.getContext('2d');this.half=map.half;this.locations=[...map.locations,{name:'Service Bunker',x:8,z:-216}];
    this.base=document.createElement('canvas');this.base.width=this.base.height=640;
    const g=this.base.getContext('2d'),n=640,im=g.createImageData(n,n);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const x=(i/n*2-1)*map.half,z=(j/n*2-1)*map.half,y=groundAt(map,x,z),k=(j*n+i)*4;
      let r=71,b=59,gg=112;
      if(y<0){r=39;gg=105;b=133;}else if(y<7){r=184;gg=172;b=122;}else{const slope=groundAt(map,x+5,z+5)-y;const v=Math.min(45,y*.45)+slope*5;r=85+v;gg=126+v*.45;b=65+v*.5;}
      im.data[k]=r;im.data[k+1]=gg;im.data[k+2]=b;im.data[k+3]=255;
    }
    g.putImageData(im,0,0);const P=(x)=>(x+map.half)/(map.half*2)*n;
    g.strokeStyle='#c5bf9f';g.lineWidth=2.4;g.lineCap='round';
    for(const [[ax,az],[bx,bz]] of map.roads){g.beginPath();g.moveTo(P(ax),P(az));g.lineTo(P(bx),P(bz));g.stroke();}
    g.fillStyle='#345a38';for(const t of map.nature)if(t.kind!=='rock'){g.globalAlpha=.44;g.fillRect(P(t.x),P(t.z),1.5,1.5);}g.globalAlpha=1;
    g.fillStyle='#dfd1ae';for(const h of map.houses)g.fillRect(P(h.x-h.w/2),P(h.z-h.d/2),Math.max(2,h.w/2000*n),Math.max(2,h.d/2000*n));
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
    for(const p of this.locations){if(!full&&Math.hypot(p.x-st.x,p.z-st.z)>340)continue;g.strokeText(p.name,p.x,p.z-16);g.fillStyle='#f5f2da';g.fillText(p.name,p.x,p.z-16);}
    const pt=(x,z,color,r)=>{g.fillStyle=color;g.beginPath();g.arc(x,z,r/scale,0,Math.PI*2);g.fill();};
    for(const r of st.remotes||[])if(r.alive&&(r.spotted||st.team>=0&&r.team===st.team))pt(r.x,r.z,r.team===st.team?'#71eacb':'#ff9864',3);
    for(const p of st.teamMarkers||[])pt(p.x,p.z,'#71eacb',5);
    for(const p of st.drops||[])pt(p.x,p.z,'#f6a43c',5);
    if(st.marker){const x=st.marker.x,z=st.marker.z;pt(x,z,'#ffb748',5);g.strokeStyle='#ffe0a1';g.lineWidth=1.5/scale;g.beginPath();g.moveTo(st.x,st.z);g.lineTo(x,z);g.stroke();}
    g.save();g.translate(st.x,st.z);g.rotate(-st.yaw);g.scale(1/scale,1/scale);g.fillStyle='#ffe166';g.strokeStyle='#17232b';g.lineWidth=1.5;g.beginPath();g.moveTo(0,-10);g.lineTo(-7,8);g.lineTo(0,5);g.lineTo(7,8);g.closePath();g.fill();g.stroke();g.restore();g.restore();
    g.fillStyle='#fff';g.font='bold 12px system-ui';g.textAlign='left';g.fillText('N ↑',9,17);
  }
}
