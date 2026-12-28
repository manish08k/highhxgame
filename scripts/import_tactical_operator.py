"""Normalize DanlyVostok's licensed tactical model for HIGHHX.
Usage: python scripts/import_tactical_operator.py SOURCE.glb client/assets/hx-tactical-v1.glb
Needs numpy, Pillow, scipy. Original asset credit is embedded and copied to credits.
"""
import io,json,struct,sys,copy,math,tempfile,subprocess
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.spatial.transform import Rotation
src=Path(sys.argv[1]).read_bytes()
n=struct.unpack_from('<I',src,12)[0]; original=json.loads(src[20:20+n]); raw=src[28+n:]
def read(i):
 a=original['accessors'][i];v=original['bufferViews'][a['bufferView']]
 ty={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[a['componentType']];dim={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
 return np.ndarray((a['count'],dim),dtype=ty,buffer=raw,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',dim*np.dtype(ty).itemsize),np.dtype(ty).itemsize)).copy()
skin=original['skins'][0];joints=skin['joints'];jmap={v:i for i,v in enumerate(joints)}
ib=read(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype('f8')
scale=.89/1e6
orient=np.diag([-1.,1.,-1.])
# The mesh is in an abnormal million-unit bind space. Rebuild each bone from
# its inverse bind transform rather than the exported idle pose.
world=[]
for m in ib:
 b=np.linalg.inv(m);p=b[:3,3]*scale;rot=b[:3,:3]/np.linalg.norm(b[:3,:3],axis=0)
 w=np.eye(4);w[:3,:3]=orient@rot;w[:3,3]=orient@p
 world.append(w)
# The first joint is the root, not part of the body bind orientation.
world[0]=np.eye(4)
doc={'asset':{'version':'2.0','generator':'HIGHHX tactical normalizer','copyright':'Military tactical suit (LowPolyGameReady), DanlyVostok, CC BY 4.0; normalized and retargeted by HIGHHX','extras':original['asset'].get('extras',{})},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'name':'TacticalOperator','children':[1]}],'materials':copy.deepcopy(original['materials']),'meshes':[],'skins':[],'textures':copy.deepcopy(original['textures']),'images':[],'samplers':copy.deepcopy(original.get('samplers',[])),'bufferViews':[],'accessors':[],'buffers':[],'extensionsUsed':['KHR_materials_specular']}
data=bytearray()
def view(blob,target=None):
 while len(data)%4:data.append(0)
 v={'buffer':0,'byteOffset':len(data),'byteLength':len(blob)}
 if target:v['target']=target
 i=len(doc['bufferViews']);doc['bufferViews'].append(v);data.extend(blob);return i
def accessor(arr,typ,component=5126,target=None,bounds=False):
 ar=np.ascontiguousarray(arr,dtype={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[component])
 a={'bufferView':view(ar.tobytes(),target),'componentType':component,'count':len(ar),'type':typ}
 if bounds:a.update(min=ar.min(axis=0).tolist(),max=ar.max(axis=0).tolist())
 i=len(doc['accessors']);doc['accessors'].append(a);return i
for i,idx in enumerate(joints):
 old=original['nodes'][idx];parent=next((jmap[k] for k,p in enumerate(original['nodes']) if idx in p.get('children',[]) and k in jmap),None)
 mat=world[i] if parent is None else np.linalg.inv(world[parent])@world[i]
 node={'name':old['name'],'translation':mat[:3,3].tolist(),'rotation':Rotation.from_matrix(mat[:3,:3]).as_quat().tolist(),'children':[jmap[c]+1 for c in old.get('children',[]) if c in jmap]}
 if not node['children']:node.pop('children')
 doc['nodes'].append(node)
doc['skins']=[{'name':'TacticalRig','joints':list(range(1,len(joints)+1)),'skeleton':1,'inverseBindMatrices':accessor(np.linalg.inv(world).transpose(0,2,1).reshape(-1,16),'MAT4')}]
# Convert WebP extension textures to core glTF PNG/JPEG for Safari and WebGL.
for img in original['images']:
 v=original['bufferViews'][img['bufferView']];im=Image.open(io.BytesIO(raw[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]))
 out=io.BytesIO()
 if im.mode=='RGBA' and im.getextrema()[3][0]<255:
  im.save(out,'PNG',optimize=True);mime='image/png'
 else:
  im.convert('RGB').save(out,'JPEG',quality=94,subsampling=0,optimize=True);mime='image/jpeg'
 doc['images'].append({'bufferView':view(out.getvalue()),'mimeType':mime})
for t in doc['textures']:
 if 'EXT_texture_webp' in t.get('extensions',{}):t['source']=t['extensions'].pop('EXT_texture_webp')['source']
 if not t.get('extensions'):t.pop('extensions',None)
# Store full authored mesh, material and weights. Merge same material into one draw.
parts={}
for node in original['nodes']:
 if 'mesh' not in node or 'skin' not in node:continue
 for p in original['meshes'][node['mesh']]['primitives']:
  a=p['attributes'];pos=read(a['POSITION']).astype('f8')@orient.T*scale;nrm=read(a['NORMAL']).astype('f8')@orient.T
  uv=read(a['TEXCOORD_0']);ids=read(a['JOINTS_0']);w=read(a['WEIGHTS_0']).astype('f8')
  w/=np.maximum(1e-9,w.sum(1,keepdims=True))
  indices=read(p['indices']).reshape(-1)
  mat=p['material'];
  if original['materials'][mat]['name']=='HeadphonesT':pos[:,1]-=.205
  parts.setdefault(mat,[]).append((pos,nrm,uv,ids,w,indices))
combined={}
for mat,items in parts.items():
 offset=0;inds=[]
 for x in items:inds.append(x[5]+offset);offset+=len(x[0])
 combined[mat]=[*[np.concatenate([x[i] for x in items]) for i in range(5)],np.concatenate(inds)]
with tempfile.TemporaryDirectory() as dirname:
 folder=Path(dirname)
 (folder/'input.json').write_text(json.dumps({k:[v[i].tolist() for i in [0,2,3,4,5]] for k,v in combined.items()}))
 subprocess.run(['blender','-b','-t','2','--python',str(Path(__file__).with_name('tactical_lod.py')),'--',dirname],check=True)
 lod=json.loads((folder/'output.json').read_text())
for mat,full in combined.items():
 for tier,arrays in enumerate([full]+lod[str(mat)]):
  pos,nrm,uv,ids,w,inds=[np.asarray(v) for v in arrays]
  attrs={'POSITION':accessor(pos,'VEC3',target=34962,bounds=True),'NORMAL':accessor(nrm,'VEC3',target=34962),'TEXCOORD_0':accessor(uv,'VEC2',target=34962),'JOINTS_0':accessor(ids,'VEC4',5123,34962),'WEIGHTS_0':accessor(w,'VEC4',target=34962)}
  prim={'attributes':attrs,'indices':accessor(inds,'SCALAR',5125,34963),'material':mat}
  name=doc['materials'][mat]['name']+'_LOD'+str(tier)
  doc['meshes'].append({'name':name,'primitives':[prim]})
  idx=len(doc['nodes']);doc['nodes'].append({'name':'Tactical_'+name,'mesh':len(doc['meshes'])-1,'skin':0});doc['nodes'][0]['children'].append(idx)
doc['buffers']=[{'byteLength':len(data)}]
jsondata=json.dumps(doc,separators=(',',':')).encode();jsondata+=b' '*((-len(jsondata))%4);data+=b'\0'*((-len(data))%4)
Path(sys.argv[2]).write_bytes(struct.pack('<IIII4s',0x46546c67,2,12+8+len(jsondata)+8+len(data),len(jsondata),b'JSON')+jsondata+struct.pack('<I4s',len(data),b'BIN\0')+data)
print('normalized',len(joints),'bones,',sum(len(x[5])//3 for items in parts.values() for x in items),'triangles,',len(data),'bytes')
