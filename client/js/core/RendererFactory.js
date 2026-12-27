import * as THREE from 'three';
const deadline=(promise,ms=8000)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('WebGPU initialization timed out')),ms))]).finally(()=>clearTimeout(timer));};
export async function createRenderer(canvas, low, preferred) {
  let reason='';
  if(preferred==='webgpu'){
    let renderer;
    try{
      if(!navigator.gpu)throw Error('WebGPU unavailable on this browser');
      const {default:WebGPURenderer}=await deadline(import('three/addons/renderers/webgpu/WebGPURenderer.js'));
      renderer=new WebGPURenderer({canvas,antialias:!low});
      await deadline(renderer.init());
      if(!renderer.backend?.isWebGPUBackend)throw Error('No WebGPU adapter');
      // WGSL compilation smoke check before loading the world.
      const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(50,1,.1,10);
      const g=new THREE.BoxGeometry(),m=new THREE.MeshStandardMaterial(),mesh=new THREE.Mesh(g,m);mesh.position.z=-3;scene.add(mesh,new THREE.HemisphereLight(0xffffff,0x222222,2));
      const device=renderer.backend.device;device.pushErrorScope('validation');
      try{await deadline(renderer.render(scene,camera));await deadline(device.queue.onSubmittedWorkDone());}finally{g.dispose();m.dispose();}
      const validation=await deadline(device.popErrorScope());if(validation)throw Error(validation.message);
      return {renderer,canvas,backend:'webgpu',reason};
    }catch(err){reason=err.message||'WebGPU initialization failed';console.warn(reason);try{renderer?.dispose();}catch{}
      // A canvas bound to one graphics API cannot acquire a different context.
      if(renderer){const replacement=canvas.cloneNode(false);canvas.replaceWith(replacement);canvas=replacement;}
    }
  }
  return {renderer:new THREE.WebGLRenderer({canvas,antialias:!low,powerPreference:'high-performance'}),canvas,backend:'webgl',reason};
}
