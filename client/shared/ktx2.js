// Strict subset: 2D opaque native BC1/ETC2, complete mip chain, no supercompression.
export function parseNativeKTX2(buffer){
  const u=new Uint8Array(buffer),d=new DataView(buffer);
  const magic=[171,75,84,88,32,50,48,187,13,10,26,10];
  if(u.length<104||magic.some((b,i)=>u[i]!==b))throw Error('Bad KTX2 signature');
  const get=o=>d.getUint32(o,true),u64=o=>{const n=Number(d.getBigUint64(o,true));if(!Number.isSafeInteger(n))throw Error('Bad KTX2 range');return n;};
  const format=get(12),width=get(20),height=get(24),count=get(40);
  if(![134,148].includes(format)||get(16)!==1||!width||!height||width>4096||height>4096||get(28)||get(32)||get(36)!==1||get(44)||count!==1+Math.floor(Math.log2(Math.max(width,height)))||80+24*count>u.length)throw Error('Unsupported KTX2 layout');
  const mipmaps=[];for(let i=0;i<count;i++){
    const p=80+i*24,o=u64(p),n=u64(p+8),w=Math.max(1,width>>i),h=Math.max(1,height>>i),size=Math.ceil(w/4)*Math.ceil(h/4)*8;
    if(n!==size||u64(p+16)!==n||o<80+24*count||o+n>u.length)throw Error('Bad KTX2 mip span');
    mipmaps.push({data:new Uint8Array(buffer,o,n),width:w,height:h});
  }return {format,width,height,mipmaps};
}
