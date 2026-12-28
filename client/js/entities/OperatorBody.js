import {buildTacticalBody,syncTactical,isTacticalGeometry,setTacticalLOD} from './TacticalOperator.js';
import {headSculpt,isHeadGeometry} from './HeadSculpt.js';
import {createLocomotion,locomotionFrame,solveLeg,solveArm} from './Locomotion.js';
import {createMotionStyle,updateMotionStyle,airFeet,weaponStyle,GRIP_PROFILES,ease} from './MotionStyle.js';
import {sampleGait} from './MotionCapture.js';
import {installShell,syncShell,isShellGeometry,setShellLOD} from './SkeletalShell.js';
import * as THREE from 'three';
import { COMPLEXIONS, HAIRS } from '../../shared/cosmetics.js';
import { beveledBox, material, patternTexture } from '../world/MaterialKit.js';

const geometries=new Map(), UP=new THREE.Vector3(0,1,0), temp=new THREE.Vector3();
export const isOperatorGeometry=g=>isTacticalGeometry(g)||isHeadGeometry(g)||isShellGeometry(g)||[...geometries.values()].includes(g);
const shared=(key,make)=>{if(!geometries.has(key))geometries.set(key,make());return geometries.get(key);};

// Original fitted mesh profiles in metres, with continuous rounded surfaces.
// Rings are (height, half-width, half-depth, fore/aft centre).
function loft(name,rings,n=28) {
  return shared('loft:'+name,()=>{
    const original=rings;const smooth=[];
    for(let j=0;j<original.length-1;j++){
      const a=original[j],b=original[j+1],p=original[Math.max(0,j-1)],q=original[Math.min(original.length-1,j+2)],dy=b[0]-a[0];
      for(let i=0;i<3;i++){const t=i/3,vals=[a[0]+dy*t];for(let k=1;k<4;k++){
        const av=a[k]||0,bv=b[k]||0,pv=p[k]||0,qv=q[k]||0,m0=(bv-pv)/Math.max(.0001,b[0]-p[0])*dy,m1=(qv-av)/Math.max(.0001,q[0]-a[0])*dy;
        const v=(2*t*t*t-3*t*t+1)*av+(t*t*t-2*t*t+t)*m0+(-2*t*t*t+3*t*t)*bv+(t*t*t-t*t)*m1;vals.push(k<3?Math.max(.001,v):v);
      }smooth.push(vals);}
    }smooth.push(original.at(-1));rings=smooth;
    const p=[],uv=[],ix=[];
    for(let j=0;j<rings.length;j++){
      const [y,rx,rz,z=0]=rings[j];
      for(let i=0;i<=n;i++){
        const a=i/n*Math.PI*2;p.push(rx*Math.cos(a),y,z+rz*Math.sin(a));uv.push(i/n,j/(rings.length-1));
      }
    }
    for(let j=0;j<rings.length-1;j++)for(let i=0;i<n;i++){
      const a=j*(n+1)+i,b=a+n+1;ix.push(a,b,a+1,a+1,b,b+1);
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();
    // Smooth the duplicated texture seam.
    const normal=g.attributes.normal;for(let j=0;j<rings.length;j++){const a=j*(n+1),b=a+n;temp.set(normal.getX(a)+normal.getX(b),normal.getY(a)+normal.getY(b),normal.getZ(a)+normal.getZ(b)).normalize();normal.setXYZ(a,temp.x,temp.y,temp.z);normal.setXYZ(b,temp.x,temp.y,temp.z);}
    return g;
  });
}
const oval=(w,h,d)=>shared('oval:'+w+':'+h+':'+d,()=>{const g=new THREE.SphereGeometry(1,20,14);g.scale(w/2,h/2,d/2);return g;});
const rounded=(w,h,d)=>shared('rounded:'+w+':'+h+':'+d,()=>beveledBox(w,h,d,Math.min(w,h,d)*.28));
function mesh(parent,g,mat,x=0,y=0,z=0){const m=new THREE.Mesh(g,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
const egg=(p,m,x,y,z,w,h,d)=>{const o=mesh(p,oval(w,h,d),m,x,y,z);if(Math.max(w,h,d)<.10)o.userData.lodDetail=true;return o;};
const panel=(p,m,x,y,z,w,h,d)=>{const o=mesh(p,rounded(w,h,d),m,x,y,z);if(Math.min(w,h,d)<.05)o.userData.lodDetail=true;return o;};
const mt=(color,other={})=>new THREE.MeshStandardMaterial({color,roughness:.83,...other});

export function buildOperatorBody(root,look,style,packStyle,color){
  const tactical=buildTacticalBody(root,look,style,packStyle);if(tactical)return tactical;
  const legacy=[];
  const uniform=material(style.cloth,style.pattern==='fracture'?'textile':style.pattern==='camo'?'softcamo':style.pattern,{roughness:.96});
  const fabric=material(style.vest,'brushed',{roughness:.94});
  const plate=mt(style.plate),trim=mt(style.accent,{roughness:.65}),dark=mt(0x30383b),boot=material(0x303539,'brushed',{roughness:.9}),skin=mt(COMPLEXIONS.find(t=>t.id===look.tone)?.color||0xc29170,{roughness:.85}),hair=mt(HAIRS.find(h=>h.id===look.hair)?.color||0x3c332b);
  const pack=material(packStyle.color,'brushed',{roughness:.81}),metal=mt(0x77818a,{metalness:.25,roughness:.5}),badge=mt(color);
  const upper=new THREE.Group();root.add(upper);
  // Single integrated jacket, hips, armour and belt follow the natural body silhouette.
  legacy.push(mesh(upper,loft('jacket',[[.84,.06,.055],[.88,.165,.105],[.97,.181,.12],[1.08,.158,.11],[1.22,.173,.105],[1.39,.216,.12],[1.49,.234,.113],[1.55,.190,.09],[1.58,.065,.061],[1.59,.003,.003]]),uniform));
  mesh(upper,loft('vest',[[1.04,.01,.02],[1.07,.175,.13],[1.15,.18,.138],[1.35,.23,.143],[1.47,.222,.13],[1.53,.16,.097],[1.55,.025,.025]]),fabric);
  mesh(upper,loft('belt',[[.96,.17,.119],[.967,.183,.13],[1.025,.179,.127],[1.032,.163,.112]]),dark);
  panel(upper,metal,0,.998,-.135,.065,.042,.018);
  // Pocket flaps, zips, harness, chest insert and shoulder seams.
  for(const side of [-1,1]){
    panel(upper,fabric,side*.12,1.28,-.135,.11,.22,.065);
    panel(upper,plate,side*.12,1.365,-.175,.105,.041,.018);
    panel(upper,dark,side*.15,1.47,-.096,.043,.15,.038).rotation.z=side*.20;
    panel(upper,dark,side*.145,1.47,.10,.046,.18,.04).rotation.z=-side*.15;
    panel(upper,uniform,side*.175,1.12,.01,.055,.13,.12);
  }
  panel(upper,metal,0,1.26,-.151,.013,.32,.012);
  panel(upper,badge,.13,1.41,-.147,.050,.037,.017);
  panel(upper,trim,-.115,1.41,-.148,.092,.02,.012);
  // Legs are separate articulated thigh, knee and calf assemblies. Cloth overlaps at the joints.
  const legs=[],knees=[],feet=[];
  for(const side of [-1,1]){
    const leg=new THREE.Group();leg.position.set(side*.105,.92,0);root.add(leg);legs.push(leg);
    legacy.push(mesh(leg,loft('thigh',[[ -.445,.043,.044],[-.41,.077,.075],[-.32,.084,.088],[-.20,.092,.105],[-.08,.101,.106],[-.02,.092,.089],[.025,.034,.036]]),uniform));
    panel(leg,uniform,side*.079,-.19,.017,.056,.161,.134);
    panel(leg,fabric,side*.104,-.125,.017,.018,.043,.135);
    const knee=new THREE.Group();knee.position.y=-.42;leg.add(knee);knees.push(knee);
    legacy.push(egg(knee,uniform,0,0,0,.152,.153,.155));
    panel(knee,plate,0,-.015,-.077,.127,.125,.045);
    legacy.push(mesh(knee,loft('calf',[[-.395,.045,.043],[-.37,.059,.062],[-.24,.072,.081],[-.135,.078,.085],[-.05,.069,.073],[.04,.03,.035]]),uniform));
    const foot=new THREE.Group();foot.position.y=-.36;knee.add(foot);feet.push(foot);
    mesh(foot,loft('boot',[[-.118,.074,.133,-.041],[-.105,.082,.139,-.041],[-.045,.079,.13,-.038],[.015,.064,.084,-.013],[.072,.065,.064],[.086,.046,.047]]),boot);
    panel(foot,dark,0,-.111,-.042,.168,.027,.28);
    for(let i=0;i<3;i++)panel(foot,metal,0,-.006+i*.018,-.076+i*.013,.063,.009,.009);
  }
  // Neck and human-scale head with attached features, not disconnected primitives.
  egg(upper,skin,0,1.57,0,.108,.155,.104);
  const headPivot=new THREE.Group(),head=new THREE.Group(),eyes=[];headPivot.position.y=1.57;head.position.y=-1.57;headPivot.add(head);upper.add(headPivot);
  const facialSkin=skin.clone();facialSkin.vertexColors=true;
  const faceMesh=mesh(head,headSculpt(look.face),facialSkin);
  const iris=mt(0x574a38,{roughness:.45}),white=mt(0xbab4aa,{roughness:.53}),lip=mt(COMPLEXIONS.find(t=>t.id===look.tone)?.color||0xc29170,{roughness:.86});
  lip.color.multiplyScalar(.82);
  for(const side of [-1,1]){
    egg(head,skin,side*.088,1.663,.003,.026,.049,.031);
    eyes.push(egg(head,white,side*.035,1.689,-.070,.024,.0075,.006));
    eyes.push(egg(head,iris,side*.035,1.689,-.073,.010,.008,.004));
    eyes.push(egg(head,dark,side*.035,1.689,-.075,.0045,.005,.0018));
    panel(head,hair,side*.036,1.704,-.076,.034,.004,.004).rotation.z=side*.09;
    const lid=egg(head,skin,side*.035,1.694,-.073,.027,.005,.006);lid.rotation.z=side*.07;

  }
  egg(head,lip,0,1.618,-.076,.029,.003,.003);
  // Sculpted cheek transitions and subtle nose/ear detail at close range.
  // Facial contours are part of the continuous head mesh; avoid detached cheek spheres.
  for(const side of [-1,1])for(let j=0;j<3;j++){const fold=panel(upper,uniform,side*(.105+j*.022),1.12+j*.048,-.112,.063,.013,.015);fold.rotation.z=side*.24;}

  const hat=look.h|0;
  if(hat===1){ // patrol cap
    mesh(head,loft('cap',[[1.733,.102,.10],[1.75,.107,.106],[1.78,.10,.105],[1.81,.078,.08],[1.82,.005,.004]]),fabric);
    panel(head,trim,0,1.749,-.113,.187,.018,.117);
  }else if(hat===2){
    mesh(head,loft('beanie',[[1.713,.098,.092],[1.75,.108,.104],[1.80,.087,.083],[1.834,.04,.045],[1.84,.003,.004]]),fabric);
    panel(head,trim,-.055,1.74,-.096,.045,.028,.009);
  }else if(hat===3){
    mesh(head,loft('hood',[[1.60,.087,.091,.025],[1.65,.112,.11,.022],[1.72,.119,.115,.012],[1.79,.10,.09],[1.83,.02,.02]]),uniform);
    panel(head,dark,0,1.658,-.100,.17,.105,.028);
  }else if(hat===4){
    mesh(head,loft('lighthelmet',[[1.72,.101,.109],[1.74,.112,.11],[1.8,.092,.091],[1.827,.034,.039],[1.83,.002,.003]]),plate);
    egg(head,mt(0x346779,{metalness:.2,roughness:.28}),0,1.69,-.084,.204,.09,.071);
  }else if(hat===5){
    egg(head,hair,0,1.765,.015,.176,.09,.17);
    egg(head,fabric,0,1.624,-.021,.193,.115,.166);
  }else if(hat===6){
    mesh(head,loft('hair-cap',[[1.695,.083,.080,.032],[1.729,.091,.089,.016],[1.761,.087,.081,.006],[1.79,.063,.061,.006],[1.806,.011,.012,.006]]),hair);
    if(look.hair==='sweep'){const fringe=egg(head,hair,-.03,1.77,-.049,.14,.071,.093);fringe.rotation.z=-.35;}
    if(look.hair==='curl')for(let j=0;j<10;j++){const a=j*Math.PI*2/10;egg(head,hair,Math.cos(a)*.065,1.788,Math.sin(a)*.059,.067,.066,.067);}
    if(look.hair==='tied'){egg(head,hair,0,1.724,.106,.099,.11,.10);egg(head,hair,0,1.66,.12,.068,.15,.068);}
  }else{
    mesh(head,loft('helmet',[[1.715,.107,.111,.012],[1.728,.115,.117,.012],[1.755,.118,.117,.011],[1.784,.109,.103,.01],[1.813,.080,.076,.01],[1.835,.041,.045,.01],[1.842,.003,.003]]),plate);
    mesh(head,loft('helmetRim',[[1.715,.107,.111,.012],[1.718,.112,.116,.012],[1.726,.116,.119,.012],[1.73,.113,.117,.012]]),dark);
    for(const side of [-1,1]){egg(head,dark,side*.105,1.695,.012,.042,.074,.079);egg(head,plate,side*.120,1.699,.013,.023,.059,.058);panel(head,metal,side*.133,1.716,.012,.006,.021,.030);}
    panel(head,trim,0,1.739,-.111,.068,.019,.009);
    // Helmet has an open face rather than a blocky mask.
    for(const side of [-1,1]){
      const a=new THREE.Vector3(side*.103,1.681,.010),b=new THREE.Vector3(side*.061,1.591,-.030),dir=b.clone().sub(a);
      const strap=panel(head,dark,(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,.012,dir.length(),.013);strap.quaternion.setFromUnitVectors(UP,dir.normalize());
    }
    panel(head,dark,0,1.591,-.042,.125,.012,.016);
  }
  if(look.accessory==='glasses'){for(const side of [-1,1]){egg(head,mt(0x956a32,{roughness:.3,metalness:.3}),side*.043,1.69,-.091,.074,.041,.025);panel(head,dark,side*.077,1.695,-.055,.018,.013,.08);}panel(head,dark,0,1.698,-.102,.025,.009,.009);}
  if(look.accessory==='scarf')mesh(upper,loft('scarf',[[1.52,.078,.08],[1.55,.093,.092],[1.60,.086,.082],[1.625,.064,.065]]),trim);
  if(look.accessory==='earpiece'){egg(head,dark,.101,1.665,0,.028,.054,.033);panel(head,metal,.095,1.635,-.034,.009,.013,.078);}
  // Fitted, rounded backpack with padded sides, seams, zip and shoulder harness.
  mesh(upper,loft('pack-'+look.backpack,[[1.08,.02,.022,.247],[1.11,.145,.087,.237],[1.20,.173,.106,.257],[1.42,.18,.117,.27],[1.53,.15,.093,.248],[1.57,.023,.025,.23]]),pack);
  panel(upper,pack,0,1.255,.378,.266,.215,.071);
  panel(upper,dark,0,1.337,.416,.29,.014,.012);
  panel(upper,metal,.11,1.337,.425,.026,.022,.012);
  for(const side of [-1,1]){panel(upper,dark,side*.134,1.34,.4,.028,.36,.021);panel(upper,metal,side*.134,1.23,.414,.034,.032,.014);egg(upper,pack,side*.177,1.22,.25,.08,.19,.13);}
  panel(upper,trim,0,1.466,.386,.081,.037,.012);
  const aim=new THREE.Group();aim.position.set(0,1.455,0);upper.add(aim);
  const arms=[];
  const upperGeo=loft('upperarm',[[0,.043,.048],[.08,.075,.077],[.3,.083,.081],[.68,.065,.066],[1,.047,.05]]);
  const foreGeo=loft('forearm',[[0,.042,.047],[.2,.062,.064],[.57,.055,.058],[1,.034,.039]]);
  for(const side of [-1,1]){
    const u=mesh(aim,upperGeo,uniform),f=mesh(aim,foreGeo,uniform),hand=new THREE.Group();aim.add(hand);
    egg(hand,dark,0,.026,0,.067,.083,.05);panel(hand,plate,0,.030,.024,.056,.041,.012);
    for(let i=0;i<4;i++)egg(hand,dark,(i-1.5)*.015,.061,-.010,.018,.038,.028);
    egg(hand,dark,side*.033,.020,-.017,.025,.051,.032).rotation.z=side*.35;
    const elbow=egg(aim,uniform,0,0,0,.112,.109,.117);
    legacy.push(u,f,elbow);arms.push({side,u,f,hand,elbow});
  }
  // Distinct silhouettes with matching gameplay hitboxes. Scale only body widths.
  if(look.body==='scout'){upper.scale.x=.88;for(const leg of legs){leg.position.x*=.91;}}
  for(const eye of eyes)eye.castShadow=false;
  const body={upper,legs,knees,feet,aim,arms,headPivot,faceMesh,eyes,faceShape:look.face};installShell(root,body,uniform,legacy);return body;
}

function segment(mesh,a,b){temp.subVectors(b,a);const len=temp.length();mesh.position.copy(a);mesh.scale.y=len;mesh.quaternion.setFromUnitVectors(UP,temp.normalize());}
const A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3();
const inverseAim=new THREE.Quaternion(),weaponQ=new THREE.Quaternion(),gripQ=new THREE.Quaternion(),fingerDir=new THREE.Vector3(),widthDir=new THREE.Vector3(),normalDir=new THREE.Vector3(),basisMatrix=new THREE.Matrix4();
const gripTarget=new THREE.Vector3(),freeHand=new THREE.Quaternion(),previousGrip=new THREE.Vector3(),weaponEuler=new THREE.Euler(0,0,0,'YXZ');
function gripOrientation(arm,mount){
  // Palm bases measured from the artist's index/middle/pinky bones.
  const right=arm.side===1;
  fingerDir.set(right?0:1,0,right?-1:0);
  widthDir.set(0,right?1:0,right?0:-1);
  normalDir.crossVectors(fingerDir,widthDir);
  return gripQ.setFromRotationMatrix(basisMatrix.makeBasis(fingerDir,widthDir,normalDir)).premultiply(mount.quaternion).multiply(arm.handReference);
}
function weaponAnchor(model,arm,mount,profile){
  const right=arm.side===1,point=right?profile.rear:profile.front;
  // Wrist is behind the palm along the hand's local longitudinal axis.
  const scale=model.userData.weaponMount?(.8):1;
  gripTarget.fromArray(point).multiplyScalar(scale);
  gripTarget.addScaledVector(fingerDir.set(right?0:1,0,right?-1:0),-.064);
  return gripTarget.applyQuaternion(mount.quaternion).add(mount.position);
}
function shoulderAt(a,arm,out){
  if(!arm.shoulder)return out.set(arm.side*.216,-.008,.018);
  return out.copy(arm.shoulder).sub(a.aim.position).applyQuaternion(inverseAim);
}
function styleWeapon(model,motion,options){
  const a=model.userData,mount=a.weaponMount||a.gun;
  if(!mount)return;
  const p=weaponStyle(motion,options);
  mount.position.set(p.x,p.y,p.z);mount.rotation.copy(weaponEuler.set(p.pitch,p.yaw,p.roll,'YXZ'));
  if(!a.tactical)return;
  const profile=GRIP_PROFILES[a.weaponFamily]||GRIP_PROFILES.ar;
  inverseAim.copy(a.aim.quaternion).invert();
  // A single rigid weapon is translated minimally until both wrists are reachable.
  // This prevents disconnects without stretching the artist-authored limbs.
  for(let j=0;j<24;j++){
    let adjusted=false;
    for(const arm of a.arms){
      shoulderAt(a,arm,A);weaponAnchor(model,arm,mount,profile);
      previousGrip.copy(gripTarget).sub(A);const distance=previousGrip.length(),max=arm.lengths[0]+arm.lengths[1]-.018,min=Math.abs(arm.lengths[0]-arm.lengths[1])+.026;
      if(distance>max+.0005){mount.position.addScaledVector(previousGrip,(max-distance)/distance);adjusted=true;}
      else if(distance<min-.0005){if(distance<1e-5)previousGrip.set(0,-1,0);else previousGrip.multiplyScalar(1/distance);mount.position.addScaledVector(previousGrip,min-distance);adjusted=true;}
    }
    if(!adjusted)break;
  }
  if(a.muzzle){const point=a.weaponMount?a.weaponMuzzle:a.remoteMuzzle;if(point)a.muzzle.position.copy(point).applyQuaternion(mount.quaternion).add(mount.position);}
}
export function poseArms(model,{drop=false,reload=0,emote='',time=0,relaxed=false,phase=0,stride=0,sprint=false,swim=false,climb=false,dt=1/60,motion=null}={}){
  const a=model.userData,{arms}=a;if(!arms)return;
  const mount=a.weaponMount||a.gun,profile=GRIP_PROFILES[a.weaponFamily]||GRIP_PROFILES.ar;inverseAim.copy(a.aim.quaternion).invert();
  for(const arm of arms){
    const s=arm.side;shoulderAt(a,arm,A);
    if(drop){B.set(s*.31,.25,.02);C.set(s*.40,.48,.04);}
    else if(climb){const q=Math.sin(phase+s*Math.PI/2);B.set(s*.25,.12+q*.15,-.10);C.set(s*.23,.33+q*.18,-.20);}
    else if(swim){const q=phase+(s===1?Math.PI:0);B.set(s*.35,Math.sin(q)*.13,Math.cos(q)*.25);C.set(s*.27,Math.sin(q)*.21,Math.cos(q)*.50);}
    else if(emote==='dance'){const q=Math.sin(time*7+s*Math.PI/2);B.set(s*.36,.05+q*.16,-.03);C.set(s*.43,.18+q*.20,-.09);}
    else if(emote==='cheer'){B.set(s*.32,.09,0);C.set(s*.28,.27+Math.sin(time*10)*.10,-.1);}
    else if(emote==='wave'&&s===1){B.set(.34,.09,-.035);C.set(.39+Math.sin(time*8)*.09,.43,-.08);}
    else if(emote==='salute'&&s===1){B.set(.36,.14,-.10);C.set(.075,.28,-.12);}
    else if(emote==='victory'){B.set(s*.31,.23,0);C.set(s*.32,.48,-.02);}
    else if(relaxed&&!emote){const pump=Math.sin(phase+(s===1?Math.PI:0))*stride;
      B.set(s*.235,-.24,.025+pump*.13);C.set(s*.205,-.46+stride*(sprint?.21:.10)+Math.abs(pump)*.045,-.025+pump*(sprint?.32:.23)-stride*.06);
      if(motion?.air){B.set(s*.28,-.17,.04);C.set(s*.25,-.30+.12*motion.apex,-.13-.08*motion.up);}}
    else if(emote){B.set(s*.25,-.27,.015);C.set(s*.22,-.50,-.035);}
    else if(a.tactical&&mount){
      B.set(s*.30,-.24,.025);
      C.copy(weaponAnchor(model,arm,mount,profile));
      if(s===-1&&reload>.02){const release=Math.min(1,reload*1.15);previousGrip.set(-.035,-.17,-.045).applyQuaternion(mount.quaternion).add(mount.position);C.lerp(previousGrip,release);B.z-=.06*release;}
    }
    else if(s===1){B.set(.30,-.20,.04);C.set(.085,-.18,-.17);}
    else{B.set(-.25,-.20,-.14);C.set(.055,-.13-.12*reload,-.36+.18*reload);}
    const mode=drop?'drop':climb?'climb':swim?'swim':emote|| (relaxed?'unarmed':'armed');
    if(arm.mode!==mode){arm.mode=mode;arm.fromB=arm.elbow.position.clone();arm.fromC=arm.hand.position.clone();arm.blend=arm.posed?0:1;}
    arm.posed=true;arm.blend=Math.min(1,(arm.blend??1)+dt/.14);
    if(arm.blend<1){const k=arm.blend*arm.blend*(3-2*arm.blend);B.lerp(arm.fromB,1-k);C.lerp(arm.fromC,1-k);}
    const solved=solveArm(A,C,B,...(arm.lengths||[.26,.25]));B.set(solved.elbow.x,solved.elbow.y,solved.elbow.z);C.set(solved.wrist.x,solved.wrist.y,solved.wrist.z);
    segment(arm.u,A,B);segment(arm.f,B,C);arm.elbow.position.copy(B);arm.hand.position.copy(C);arm.hand.quaternion.copy(arm.f.quaternion);
    if(arm.handReference){
      freeHand.copy(arm.f.quaternion).multiply(arm.freeHandOffset);
      const holding=!drop&&!climb&&!swim&&!emote&&!relaxed&&mount;
      const mix=holding?Math.min(1,arm.blend??1)*(s===-1?1-.85*reload:1):0;
      arm.hand.quaternion.copy(freeHand);
      if(mix>0)arm.hand.quaternion.slerp(gripOrientation(arm,mount),mix);
      arm.gripAmount=ease(arm.gripAmount||0,mix,dt,18);
    }
  }
  if(model.userData.tactical)syncTactical(model);else syncShell(model);
}

const DOWN=new THREE.Vector3(0,-1,0),Q1=new THREE.Quaternion(),Q2=new THREE.Quaternion(),Q3=new THREE.Quaternion(),V=new THREE.Vector3();
function ikLeg(leg,knee,foot,target,roll=0){
  const h={x:leg.position.x,y:leg.position.y,z:leg.position.z},r=solveLeg(h,target,Math.abs(knee.position.y),Math.abs(foot.position.y));
  Q1.setFromUnitVectors(DOWN,V.set(r.knee.x-h.x,r.knee.y-h.y,r.knee.z-h.z).normalize());
  Q2.setFromUnitVectors(DOWN,V.set(r.ankle.x-r.knee.x,r.ankle.y-r.knee.y,r.ankle.z-r.knee.z).normalize());
  leg.quaternion.copy(Q1);knee.quaternion.copy(Q1).invert().multiply(Q2);foot.quaternion.copy(Q2).invert().multiply(Q3.setFromAxisAngle(V.set(1,0,0),roll));
}
// Articulated gait: opposite foot phases, knees bend on recovery, boots counter-rotate.
// The visual rig follows the existing authoritative capsule and stance.
export function poseOperator(model,{phase=0,speed=0,crouch=0,prone=0,slide=0,drop=false,onGround=true,sprint=false,lean=0,reload=0,aimPitch=0,aimYaw=0,emote='',time=0,relaxed=false,moveX=0,moveZ=0,swim=false,climb=false,vx=0,vz=0,dt=1/60,map,preview=false,vy=0,aiming=false,recoil=0}={}){
  const a=model.userData;
  const motion=updateMotionStyle(a.motionStyle||=createMotionStyle(),{dt,grounded:onGround,vy,sprint,speed,relaxed,preview,aiming,drop,climb,swim,slide,reload,recoil});
  const groundGait=onGround&&!drop&&!slide&&!swim&&!climb&&prone<.15&&!emote;
  const gait=locomotionFrame(a.locomotion||=createLocomotion(),{x:model.position.x,y:model.position.y,z:model.position.z,yaw:model.rotation.y,vx,vz,dt,crouch,grounded:groundGait,sprint,map,preview});
  if(groundGait)phase=gait.phase;
  const stride=groundGait?gait.strength*Math.min(1,speed/(sprint?7:4.8)):Math.min(1,speed/(sprint?7:4.8)),walk=Math.sin(phase);
  const crouchHeight=.31*crouch;
  const running=onGround&&!drop&&!slide&&prone<.15;
  const hipY=groundGait?gait.hip-.105*motion.land:.92-crouchHeight-(emote==='dance'?.055*(1+Math.sin(time*7)):0)-(running?.075*stride:0)+(running?.025*Math.cos(phase*2)*stride:0);
  const captured=groundGait&&!emote&&crouch<.1&&!swim&&!climb&&stride>.25&&Math.abs(moveX)<.35&&moveZ<.2?sampleGait(phase):null;
  const mode=groundGait?'ground':drop?'drop':climb?'climb':swim?'swim':slide?'slide':!onGround?'air':prone>.15?'prone':emote||'idle';
  if(a.poseMode!==mode){a.transition=a.poseMode?{time:0,legs:a.legs.map((o,i)=>({hip:o.position.y,leg:o.quaternion.clone(),knee:a.knees[i].quaternion.clone(),foot:a.feet[i].quaternion.clone()}))}:null;a.poseMode=mode;}
  for(let i=0;i<2;i++){
    const s=i===0?-1:1,cycle=phase+i*Math.PI,leg=a.legs[i],knee=a.knees[i],foot=a.feet[i];
    leg.scale.y=1;leg.position.y=hipY;
    let hip=0,bend=0;
    if(groundGait){const f={...gait.feet[i]};if(a.tactical){f.x+=s*.022*(1-gait.strength);f.z+=.025*(1-gait.strength);if(!gait.strength)leg.position.y=Math.min(.925,leg.position.y+.015);}const roll=!f.contact&&f.y>.205?Math.max(-.20,Math.min(.20,captured?captured[i*3+2]:-.16*Math.sin(cycle))):0;ikLeg(leg,knee,foot,f,roll);continue;}
    if(motion.air&&!drop&&!climb&&!swim&&!slide&&prone<.15){ikLeg(leg,knee,foot,airFeet(motion,speed,i),.12*motion.up-.16*motion.fall);continue;}
    if(running){hip=walk*s*.4*stride+.35*crouch;bend=-.6*crouch;}
    else {hip=walk*s*.4*stride*(1-.8*prone)+.7*crouch;bend=-.8*crouch;}
    if(!onGround&&!drop){hip=.32+s*.17;bend=-.82;}
    if(drop){hip=.24+s*.10;bend=-.34;}
    if(slide>0){hip=1.0+s*.10;bend=-.66;}
    if(climb){hip=.25+Math.sin(cycle)*.45;bend=-.65;}if(swim){hip=Math.sin(cycle)*.42;bend=-.2;}if(emote==='dance'){hip=.13*Math.sin(time*7+i*Math.PI);bend=-.18;}
    leg.rotation.set(hip,0,drop?s*.08:running?moveX*.25*Math.sin(cycle):0);knee.rotation.set(bend,0,0);foot.rotation.set(Math.max(-.9,Math.min(.9,-hip-bend)),0,0);
  }
  if(a.transition){const tr=a.transition;tr.time+=dt;const t=Math.min(1,tr.time/(mode==='ground'?.09:.16)),k=t*t*(3-2*t);
    for(let i=0;i<2;i++){const f=tr.legs[i];a.legs[i].quaternion.slerp(f.leg,1-k);a.knees[i].quaternion.slerp(f.knee,1-k);a.feet[i].quaternion.slerp(f.foot,1-k);a.legs[i].position.y+=(f.hip-a.legs[i].position.y)*(1-k);}
    if(t>=1)a.transition=null;
  }
  a.upper.rotation.set(lean+(swim?.35:0)+(!emote&&groundGait?-.065*gait.run*gait.strength:0)-.095*motion.land-.04*motion.up+.045*motion.fall,groundGait&&!relaxed?walk*.025*stride:groundGait?walk*.065*stride:0,emote==='dance'?Math.sin(time*7)*.12:running?(walk*.019+moveX*.065)*stride:0);
  // Keep the torso connected to the hip pivot when leaning.
  a.upper.position.set(running?walk*.009*stride:0,a.legs[0].position.y-.92+.92*(1-Math.cos(a.upper.rotation.x))+.006*Math.sin(time*2.2)*(1-stride),-.92*Math.sin(a.upper.rotation.x));
  a.aim.rotation.set(drop?0:Math.max(-1.15,Math.min(1.15,aimPitch))+Math.PI/2*prone-a.upper.rotation.x,drop?0:aimYaw,0);
  if(a.tactical)styleWeapon(model,motion,{phase,reload,time,preview,aiming,crouch,prone});
  else{a.aim.rotation.x-=.32*reload+(sprint?.30:0);a.aim.rotation.z=reload*.17;}
  if(a.headPivot){a.headPivot.rotation.set((drop?-.04:Math.max(-.35,Math.min(.35,aimPitch*.35)))-a.upper.rotation.x*.5,Math.max(-.4,Math.min(.4,aimYaw*.6)),groundGait?walk*.014*stride:0);
    const blinkPhase=(time+(model.id%13)*.37)%4.7,blink=blinkPhase<.13?Math.max(.08,1-Math.sin(blinkPhase/.13*Math.PI)):1;
    for(const eye of a.eyes)eye.scale.y=blink;}
  poseArms(model,{drop,reload,emote,time,relaxed,phase,stride,sprint,swim,climb,dt,motion});
}

export function setOperatorLOD(model,level){
  const a=model.userData;if(a.lod===level)return;a.lod=level;
  if(a.tactical){setTacticalLOD(model,level);return;}
  if(a.faceMesh)a.faceMesh.geometry=headSculpt(a.faceShape,level);
  setShellLOD(model,level);
}
