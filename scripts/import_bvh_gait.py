"""Blender batch importer for a user-supplied, licensed BVH with one loopable stride.
Usage: blender -b --python scripts/import_bvh_gait.py -- source.bvh output.json 1 60
Optional --forward +Y/-Y/+X/-X and --bones six joint names.
The sampled joint directions are converted to the game's sagittal-plane angles.
"""
import argparse, sys, math, json
import bpy
from mathutils import Vector
p=argparse.ArgumentParser()
p.add_argument('source');p.add_argument('output');p.add_argument('start',type=int);p.add_argument('end',type=int)
p.add_argument('--forward',choices=['+Y','-Y','+X','-X'],default='-Y')
p.add_argument('--bones',nargs=6,default=['LeftUpLeg','LeftLeg','LeftFoot','RightUpLeg','RightLeg','RightFoot'])
a=p.parse_args(sys.argv[sys.argv.index('--')+1:])
if not 12<=a.end-a.start+1<=600:raise ValueError('Choose one clean cycle of 12–600 frames')
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_anim.bvh(filepath=a.source,axis_forward='-Z',axis_up='Y')
arm=next(o for o in bpy.context.selected_objects if o.type=='ARMATURE')
bones=[arm.pose.bones[n] for n in a.bones];axis=Vector((float(a.forward=='+X')-float(a.forward=='-X'),float(a.forward=='+Y')-float(a.forward=='-Y'),0))
def direction(v):return math.atan2(v.dot(axis),-v.z)
def wrap(n):return (n+math.pi)%(2*math.pi)-math.pi
frames=[]
for frame in range(a.start,a.end+1):
    bpy.context.scene.frame_set(frame);bpy.context.view_layer.update()
    out=[]
    for i in (0,3):
        hip,knee,ankle=[arm.matrix_world@b.head for b in bones[i:i+3]]
        foot=arm.matrix_world@bones[i+2].tail
        h=direction(knee-hip);s=direction(ankle-knee)
        # Foot direction is measured relative to the forward-facing horizontal.
        f=math.atan2((foot-ankle).z,(foot-ankle).dot(axis))
        out.extend([round(wrap(h),5),round(wrap(s-h),5),round(wrap(-s+f),5)])
    frames.append(out)
with open(a.output,'w') as f:json.dump({'version':1,'frames':frames},f,separators=(',',':'))
print('Imported',len(frames),'frames from supplied BVH; verify the cycle and forward direction in game.')
