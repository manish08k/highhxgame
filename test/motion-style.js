import assert from 'node:assert/strict';
import {createMotionStyle,updateMotionStyle,weaponStyle,airFeet,GRIP_PROFILES} from '../client/js/entities/MotionStyle.js';
import {gaitParameters,footCycle,solveArm} from '../client/js/entities/Locomotion.js';
let passed=0;
function check(name,fn){fn();passed++;console.log(' ✓ '+name);}
check('walk, run and sprint have differentiated cadence and lift',()=>{
  const walk=gaitParameters(2.2),run=gaitParameters(5.2),sprint=gaitParameters(8.2);
  assert(walk.distance<run.distance&&run.distance<sprint.distance);
  assert(walk.lift<run.lift&&run.lift<sprint.lift);
  assert(walk.contact>run.contact&&run.contact>sprint.contact);
  for(const g of [walk,run,sprint])for(let i=0;i<1000;i++)assert(Number.isFinite(footCycle(i/1000,g).lift));
});
check('jump ascent, apex, descent and landing are distinct with a bounded landing impulse',()=>{
  const s=createMotionStyle();const up=updateMotionStyle(s,{grounded:false,vy:7.6});
  const apex=updateMotionStyle(s,{grounded:false,vy:0});
  const fall=updateMotionStyle(s,{grounded:false,vy:-7});
  assert(up.up>.9&&apex.apex>.9&&fall.fall>.9);
  assert(airFeet(apex,5,0).y>airFeet(fall,5,0).y);
  let peak=0;for(let i=0;i<30;i++)peak=Math.max(peak,updateMotionStyle(s,{grounded:true,vy:0}).land);
  assert(peak>.5&&peak<=1);assert.equal(updateMotionStyle(s,{grounded:true}).land,0);
});
check('weapon poses ease between low carry, ready, sprint and recoil',()=>{
  const s=createMotionStyle();let m;
  for(let i=0;i<60;i++)m=updateMotionStyle(s,{preview:true});
  const carry=weaponStyle(m,{preview:true});assert(carry.yaw>.5&&carry.pitch<-.2);
  for(let i=0;i<60;i++)m=updateMotionStyle(s,{preview:true,aiming:true});
  const aim=weaponStyle(m,{aiming:true});assert(Math.abs(aim.yaw)<.01&&aim.y>carry.y);
  for(let i=0;i<60;i++)m=updateMotionStyle(s,{sprint:true,speed:8.2});
  const sprint=weaponStyle(m);assert(sprint.pitch<aim.pitch&&sprint.y<aim.y);
  const fired=weaponStyle(updateMotionStyle(s,{recoil:1}));assert(fired.z>sprint.z);
});
check('visual state stays finite through all special modes and varying frame rates',()=>{
  for(const hz of [15,30,60,120]){const s=createMotionStyle();for(let i=0;i<hz*10;i++){
    const m=updateMotionStyle(s,{dt:1/hz,grounded:i%90<50,vy:Math.sin(i)*7,speed:i%9,sprint:i%3===0,drop:i%7===0,swim:i%11===0,climb:i%13===0,recoil:i%5===0?1:0,preview:i%2===0});
    assert(Object.values(weaponStyle(m)).every(Number.isFinite));assert(m.land>=0&&m.land<=1);
  }}
});
check('all visual weapon families have distinct front grip positions where required',()=>{
  assert.deepEqual(Object.keys(GRIP_PROFILES),['ar','smg','sg','sn']);
  assert(GRIP_PROFILES.smg.front[2]>GRIP_PROFILES.ar.front[2]);
  for(const p of Object.values(GRIP_PROFILES))for(const anchor of [p.rear,p.front])assert(anchor.every(Number.isFinite));
});
console.log('ALL '+passed+' MOTION STYLE CHECKS PASSED');
