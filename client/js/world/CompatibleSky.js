import * as THREE from 'three';
// Standard vertex colors work with both WebGL and WebGPU, without GLSL injection.
export function compatibleSky(radius,top,horizon){
  const geometry=new THREE.SphereGeometry(radius,40,24),p=geometry.attributes.position;
  const colors=new THREE.Float32BufferAttribute(new Float32Array(p.count*3),3);geometry.setAttribute('color',colors);
  const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide,depthWrite:false,fog:false,toneMapped:false}));
  mesh.userData.setColors=(t,h)=>{const a=new THREE.Color(t),b=new THREE.Color(h),c=new THREE.Color();for(let i=0;i<p.count;i++){c.copy(b).lerp(a,Math.pow(Math.max(0,p.getY(i)/radius),.55));colors.setXYZ(i,c.r,c.g,c.b);}colors.needsUpdate=true;};
  mesh.userData.setColors(top,horizon);return mesh;
}
