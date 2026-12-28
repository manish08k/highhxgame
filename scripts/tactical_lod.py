"""Run only by Blender; simplify each material surface while carrying its skin weights and UVs."""
import bpy,json,sys
from pathlib import Path
root=Path(sys.argv[sys.argv.index('--')+1]);source=json.loads((root/'input.json').read_text());output={}
for mat,mesh in source.items():
 output[mat]=[]
 for ratio in (.48,.18):
  pos,uv,joints,weights,indices=mesh
  geo=bpy.data.meshes.new(mat);geo.from_pydata(pos,[],[indices[i:i+3] for i in range(0,len(indices),3)]);geo.update()
  layer=geo.uv_layers.new(name='UVMap')
  for poly in geo.polygons:
   poly.use_smooth=True
   for li,vi in zip(poly.loop_indices,poly.vertices):layer.data[li].uv=uv[vi]
  obj=bpy.data.objects.new(mat,geo);bpy.context.collection.objects.link(obj);bpy.context.view_layer.objects.active=obj;obj.select_set(True)
  groups=[obj.vertex_groups.new(name=str(i)) for i in range(88)]
  for i,(js,ws) in enumerate(zip(joints,weights)):
   for j,w in zip(js,ws):
    if w>1e-6:groups[j].add([i],w,'REPLACE')
  mod=obj.modifiers.new('LOD','DECIMATE');mod.ratio=ratio;mod.use_collapse_triangulate=True
  bpy.ops.object.modifier_apply(modifier=mod.name);geo=obj.data;geo.calc_loop_triangles()
  ps=[];ns=[];us=[];js=[];ws=[];idx=[];seen={}
  for triangle in geo.loop_triangles:
   for li,vi in zip(triangle.loops,triangle.vertices):
    v=geo.vertices[vi];u=geo.uv_layers[0].data[li].uv;key=(vi,round(u.x,6),round(u.y,6))
    if key not in seen:
     seen[key]=len(ps);ps.append(list(v.co));ns.append(list(v.normal));us.append(list(u))
     w=sorted([(g.group,g.weight) for g in v.groups if g.weight>1e-6],key=lambda pair:-pair[1])[:4] or [(0,1.)]
     total=sum(x[1] for x in w);js.append([x[0] for x in w]+[0]*(4-len(w)));ws.append([x[1]/total for x in w]+[0.]*(4-len(w)))
    idx.append(seen[key])
  output[mat].append([ps,ns,us,js,ws,idx]);bpy.data.objects.remove(obj,do_unlink=True)
(root/'output.json').write_text(json.dumps(output,separators=(',',':')))
