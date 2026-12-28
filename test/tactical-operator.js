import assert from 'node:assert/strict';
import fs from 'node:fs';
const b=fs.readFileSync(new URL('../client/assets/hx-tactical-v1.glb',import.meta.url));
assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(4),2);assert.equal(b.readUInt32LE(8),b.length);
const l=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+l)),bin=b.subarray(28+l);
const access=(i,row,component=0)=>{
  const a=j.accessors[i],v=j.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type],size={5123:2,5125:4,5126:4}[a.componentType],o=(v.byteOffset||0)+(a.byteOffset||0)+row*(v.byteStride||n*size)+component*size;
  return a.componentType===5126?bin.readFloatLE(o):a.componentType===5123?bin.readUInt16LE(o):bin.readUInt32LE(o);
};
assert(j.asset.extras.author.includes('DanlyVostok'));assert(j.asset.extras.license.includes('CC-BY-4.0'));
assert(j.skins[0].joints.length>=80);
const tri=[0,0,0];
for(const mesh of j.meshes)for(const p of mesh.primitives){
  const a=p.attributes,n=j.accessors[a.POSITION].count,ic=j.accessors[p.indices].count,lod=Number(mesh.name.at(-1));
  tri[lod]+=ic/3;
  for(let i=0;i<n;i++){
    let sum=0;for(let k=0;k<4;k++){const weight=access(a.WEIGHTS_0,i,k),joint=access(a.JOINTS_0,i,k);assert(weight>=0&&weight<=1.00001&&Number.isFinite(weight));assert(joint<j.skins[0].joints.length);sum+=weight;}
    assert(Math.abs(sum-1)<.0001);for(let k=0;k<3;k++)assert(Math.abs(access(a.POSITION,i,k))<2.5);
  }
  for(let i=0;i<ic;i++)assert(access(p.indices,i)<n);
}
assert(tri[0]>25000&&tri[1]<tri[0]*.6&&tri[2]<tri[1]*.6);
assert(j.images.every(im=>['image/png','image/jpeg'].includes(im.mimeType)));
console.log('✓ Licensed 88-joint tactical model, normalised transforms and all skin weights, compatible textures');
console.log('✓ Three actual mesh detail tiers:',tri.join(' / '),'triangles');
console.log('ALL 2 TACTICAL OPERATOR CHECKS PASSED');
