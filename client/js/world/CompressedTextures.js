import * as THREE from 'three';
import {parseNativeKTX2} from '../../shared/ktx2.js';
const cache=new Map();
export async function prepareCompressedTextures(renderer,backend){
  let format;
  if(backend==='webgpu'){const f=renderer.backend.device.features;format=f.has('texture-compression-bc')?'bc1':f.has('texture-compression-etc2')?'etc2':null;}
  else{const e=renderer.extensions;format=e.has('WEBGL_compressed_texture_etc')?'etc2':e.has('WEBGL_compressed_texture_s3tc_srgb')&&e.has('WEBGL_compressed_texture_s3tc')?'bc1':null;}
  if(!format)return {};
  const kit={};
  await Promise.allSettled(['grass','asphalt','textile'].map(async kind=>{
    const key=kind+'-'+format;let data=cache.get(key);
    if(!data){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),2500);
      try{const r=await fetch(new URL('../../assets/'+key+'.ktx2',import.meta.url),{signal:controller.signal});if(!r.ok)throw Error('texture unavailable');data=parseNativeKTX2(await r.arrayBuffer());cache.set(key,data);}finally{clearTimeout(timer);}
    }kit[kind]=data;
  }));return kit;
}
export function compressedTexture(kit,kind){
  const d=kit?.[kind];if(!d)return null;
  const t=new THREE.CompressedTexture(d.mipmaps,d.width,d.height,d.format===134?THREE.RGBA_S3TC_DXT1_Format:THREE.RGB_ETC2_Format,THREE.UnsignedByteType);
  t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.anisotropy=4;t.generateMipmaps=false;t.name='hx-ktx2-'+kind;t.needsUpdate=true;return t;
}
// Reuse a single textile object per renderer's character roster; only the
// neutral woven fabric is substituted, preserving patterned cosmetics.
export function applyTextile(root,texture){
  if(!texture)return;
  root.traverse(o=>{if(o.isMesh)for(const m of [].concat(o.material)){if(m?.map?.name==='hx:textile'){m.userData.hxCanvasMap=m.map;m.map=texture;m.needsUpdate=true;}}});
}
export function restoreTextile(root){
  root.traverse(o=>{if(o.isMesh)for(const m of [].concat(o.material)){if(m?.userData.hxCanvasMap){m.map=m.userData.hxCanvasMap;delete m.userData.hxCanvasMap;m.needsUpdate=true;}}});
}
