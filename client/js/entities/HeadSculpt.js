import * as THREE from 'three';
const cache=new Map(),g=(x,y,a,b,sx,sy)=>Math.exp(-(((x-a)/sx)**2+((y-b)/sy)**2));
// An original continuous anatomical surface with forehead, orbital recesses,
// cheekbones, nasal bridge, chin and closed lip relief. Not a scan or photo.
export function headSculpt(shape='standard',level=0){
  const key=shape+":"+level;if(cache.has(key))return cache.get(key);
  const profiles=[[1.574,.010,.012,-.014],[1.590,.047,.041,-.017],[1.606,.064,.055,-.012],[1.628,.075,.071,-.006],[1.657,.085,.079,-.002],[1.690,.088,.086,.001],[1.721,.091,.085,.001],[1.752,.082,.077,.006],[1.778,.062,.053,.008],[1.796,.013,.012,.005],[1.800,.002,.002,.004]];
  const p=[],uv=[],ix=[],col=[],N=[72,32,16][level]||72,H=[48,24,14][level]||48;
  for(let i=0;i<=H;i++){
    const y=profiles[0][0]+(profiles.at(-1)[0]-profiles[0][0])*i/H;let j=0;while(j<profiles.length-2&&y>profiles[j+1][0])j++;
    const a=profiles[j],b=profiles[j+1],t=(y-a[0])/(b[0]-a[0]);let rx=a[1]+(b[1]-a[1])*t,rz=a[2]+(b[2]-a[2])*t,z0=a[3]+(b[3]-a[3])*t;
    rx*=1+(shape==='round'?.065:shape==='angular'?.035:-.02)*Math.exp(-(((y-1.62)/.045)**2));
    for(let k=0;k<=N;k++){
      const phi=k/N*Math.PI*2,x=rx*Math.cos(phi),front=Math.max(0,-Math.sin(phi)),ax=Math.abs(x);
      let z=z0+rz*Math.sin(phi);
      // Blend all features into the same surface, with smooth sockets.
      const relief=.019*g(x,y,0,1.657,.018,.017)+.013*g(x,y,0,1.679,.018,.033)+.006*g(ax,y,.018,1.645,.014,.011)
        -.007*g(ax,y,.037,1.689,.022,.013)+.008*g(ax,y,.039,1.709,.035,.011)+.011*g(ax,y,.055,1.663,.021,.015)
        +.006*g(x,y,0,1.623,.032,.011)+.004*g(x,y,0,1.599,.043,.012)-.002*g(x,y,0,1.614,.030,.005);
      z-=relief*front**5;
      p.push(x,y,z);uv.push(k/N,i/H);const blush=g(ax,y,.050,1.656,.030,.020)*front,stubble=g(x,y,0,1.615,.10,.025)*front;
      const noise=(Math.sin(i*31.17+k*19.91)*.5+.5)*.012;
      col.push(1-noise-.035*stubble,1-noise-.075*blush-.08*stubble,1-noise-.095*blush-.09*stubble);
      if(i<H&&k<N){const v=i*(N+1)+k,w=v+N+1;ix.push(v,w,v+1,v+1,w,w+1);}
    }
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));geo.setIndex(ix);geo.computeVertexNormals();cache.set(key,geo);return geo;
}
export const isHeadGeometry=geo=>[...cache.values()].includes(geo);
