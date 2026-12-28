// Original animation controller. Uses visual state only; never changes physics,
// hitboxes, aim validation or the authoritative multiplayer state.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
export const ease=(current,target,dt,rate=15)=>current+(target-current)*(1-Math.exp(-Math.max(0,dt)*rate));
export const createMotionStyle=()=>({grounded:true,airTime:0,landingTime:1,impact:0,vy:0,run:0,ready:0,fire:0,armed:0,move:0});
export function updateMotionStyle(s,{dt=1/60,grounded=true,vy=0,sprint=false,speed=0,relaxed=false,preview=false,aiming=false,drop=false,climb=false,swim=false,slide=0,reload=0,recoil=0}={}){
  dt=clamp(dt,0,.1);vy=Number.isFinite(vy)?clamp(vy,-25,15):0;
  const normal=!drop&&!climb&&!swim&&!slide;
  if(!normal){s.airTime=0;s.landingTime=1;s.impact=0;s.grounded=true;}
  else if(!grounded){s.airTime=s.grounded?dt:s.airTime+dt;s.landingTime=1;s.impact=0;}
  else {if(!s.grounded){s.landingTime=0;s.impact=clamp(Math.abs(s.vy)/9,.45,1);}else s.landingTime+=dt;s.airTime=0;}
  s.grounded=normal?grounded:true;s.vy=vy;
  s.move=ease(s.move,clamp(speed/5.2),dt,12);
  s.run=ease(s.run,sprint&&normal?1:0,dt,11);
  s.ready=ease(s.ready,preview&&!aiming?0:1,dt,13);
  s.armed=ease(s.armed,relaxed?0:1,dt,18);
  s.fire=Math.max(clamp(recoil),s.fire*Math.exp(-dt*19));
  const land=s.landingTime<.30?s.impact*Math.sin(Math.PI*clamp(s.landingTime/.30))**1.1:0;
  const air=normal&&!grounded,up=air?smooth((vy+1)/6):0,fall=air?smooth((-vy-1)/6):0,apex=air?1-Math.max(up,fall):0;
  return {air,up,apex,fall,land,airTime:s.airTime,run:s.run,ready:s.ready,fire:s.fire,move:s.move,armed:s.armed};
}
// Coordinates are relative to the animated shoulder frame. -Z is forward.
export function airFeet(motion,speed,index){
  const side=index===0?-1:1,lead=index===0?1:-1,travel=clamp(speed/5.2);
  const tuck=.08*motion.up+.19*motion.apex+.035*motion.fall;
  return {x:side*(.132+.035*motion.fall),y:.125+tuck+(lead>0?.085:0)*travel*(1-motion.fall),
    z:.015+lead*(.045+.115*travel)*(1-.65*motion.fall)-.06*motion.apex};
}
// Weapon-specific visual attachment points matching ViewModel meshes.
// These are animation anchors only, not weapon simulation.
export const GRIP_PROFILES=Object.freeze({
  ar:{rear:[.025,-.073,.095],front:[-.022,-.048,-.36]},
  smg:{rear:[.025,-.075,.105],front:[-.025,-.062,-.22]},
  sg:{rear:[.025,-.070,.105],front:[-.030,-.058,-.40]},
  sn:{rear:[.025,-.075,.105],front:[-.022,-.053,-.40]},
});
export function weaponStyle(motion,{phase=0,reload=0,time=0,preview=false,aiming=false,crouch=0,prone=0}={}){
  const carry=1-motion.ready,run=motion.run,fire=motion.fire,move=motion.move;
  const bob=Math.sin(phase*2)*.009*move;
  return {
    x:.13-.036*carry-.016*run,
    y:.035-.215*carry-.17*run-.075*reload+.018*prone+bob+.004*Math.sin(time*2.1),
    z:-.205-.004*carry+.035*run+.035*fire,
    pitch:-.24*carry-.34*run-.22*reload+.055*fire+.014*move*Math.sin(phase),
    yaw:.63*carry+.33*run+.065*reload,
    roll:-.12*carry-.09*run+.28*reload+.012*Math.sin(phase)*move
  };
}
