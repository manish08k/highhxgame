"""Create original continuous, UV-mapped, skeletal uniform shell. No external assets."""
import math, struct, json, pathlib, sys
level=int(sys.argv[1]) if len(sys.argv)>1 else 0
segments_by_level=[44,22,12]
subdivisions=[3,2,1][level]
from array import array
pos=[]; normal=[]; uv=[]; joints=[]; weights=[]; indices=[]
names=[]; translations=[]
def bone(name,p):
    names.append(name); translations.append(p); return len(names)-1
torso=bone('Torso',(0,0,0))
def rings(profile,center,assign,segments=None):
    # Smooth profiles at intermediate rings; derive the normals from the actual
    # sculpt rather than using horizontal normals at shoulder/knee transitions.
    segments=segments or segments_by_level[level]
    base=len(pos)//3
    samples=[]
    for n,(left,right) in enumerate(zip(profile,profile[1:])):
        previous=profile[max(0,n-1)];following=profile[min(len(profile)-1,n+2)]
        for step in range(subdivisions):
            t=step/subdivisions; y=left[0]+(right[0]-left[0])*t
            values=[]
            for k in range(1,4):
                a,b=left[k],right[k];m0=(b-previous[k])/(right[0]-previous[0]);m1=(following[k]-a)/(following[0]-left[0]);d=right[0]-left[0]
                v=(2*t**3-3*t*t+1)*a+(t**3-2*t*t+t)*d*m0+(-2*t**3+3*t*t)*b+(t**3-t*t)*d*m1
                values.append(max(.002,v) if k<3 else v)
            samples.append((y,*values))
    samples.append(profile[-1])
    def point(j,i):
        y,rx,rz,zc=samples[j];a=2*math.pi*i/segments
        wrinkle=1+(.021*math.sin(4*a+37*y)+.007*math.sin(9*a-63*y))*math.sin(math.pi*j/(len(samples)-1))
        return (center[0]+rx*math.cos(a)*wrinkle,center[1]+y,center[2]+zc+rz*math.sin(a)*wrinkle)
    for j,(y,*_) in enumerate(samples):
        for i in range(segments+1):
            pos.extend(point(j,i))
            p,q=point(max(0,j-1),i),point(min(len(samples)-1,j+1),i)
            r,s=point(j,i-1),point(j,i+1)
            ux,uy,uz=(q[k]-p[k] for k in range(3));vx,vy,vz=(s[k]-r[k] for k in range(3))
            nx,ny,nz=uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx;length=math.sqrt(nx*nx+ny*ny+nz*nz) or 1
            normal.extend((nx/length,ny/length,nz/length));uv.extend((i/segments,j/(len(samples)-1)))
            a,b,t=assign(y);t=t*t*(3-2*t);joints.extend((a,b,0,0));weights.extend((1-t,t,0,0))
    for j in range(len(samples)-1):
        for i in range(segments):
            a=base+j*(segments+1)+i;b=a+segments+1
            indices.extend((a,b,a+1,a+1,b,b+1))
def rigid(b):return lambda y:(b,b,0)
rings([(.84,.06,.055,0),(.88,.165,.105,0),(.97,.181,.12,0),(1.08,.158,.11,0),(1.22,.173,.105,0),(1.39,.216,.12,0),(1.49,.234,.113,0),(1.55,.190,.09,0),(1.58,.065,.061,0),(1.59,.003,.003,0)],(0,0,0),rigid(torso))
for label,s in [('L',-1),('R',1)]:
    thigh=bone('Thigh_'+label,(s*.105,.92,0));shin=bone('Shin_'+label,(s*.105,.50,0))
    def legweight(y):
        return (thigh,shin,max(0,min(1,(-y-.36)/.12)))
    rings([(-.79,.043,.043,0),(-.74,.06,.062,0),(-.66,.072,.081,0),(-.55,.078,.085,0),(-.48,.074,.075,0),(-.42,.076,.079,0),(-.36,.081,.083,0),(-.32,.084,.088,0),(-.20,.092,.105,0),(-.08,.101,.106,0),(-.02,.092,.089,0),(.025,.034,.036,0)],(s*.105,.92,0),legweight)
    arm=bone('UpperArm_'+label,(s*.216,1.447,.018));fore=bone('Forearm_'+label,(s*.216,1.187,.018))
    def armweight(y):return (arm,fore,max(0,min(1,(-y-.21)/.10)))
    rings([(-.51,.034,.039,0),(-.43,.052,.056,0),(-.33,.062,.064,0),(-.26,.056,.059,0),(-.20,.063,.064,0),(-.10,.078,.078,0),(-.03,.072,.075,0),(0,.043,.048,0)],(s*.216,1.447,.018),armweight)
# Original bind pose with absolute, root-relative joints.
buf=bytearray(); views=[]; access=[]
def add(values,fmt,component,kind,count,target=None,minmax=None):
    while len(buf)%4:buf.append(0)
    start=len(buf);buf.extend(struct.pack('<'+fmt*len(values),*values));view={'buffer':0,'byteOffset':start,'byteLength':len(buf)-start}
    if target:view['target']=target
    views.append(view);a={'bufferView':len(views)-1,'componentType':component,'count':count,'type':kind}
    if minmax:a.update(min=minmax[0],max=minmax[1])
    access.append(a);return len(access)-1
p=add(pos,'f',5126,'VEC3',len(pos)//3,34962,([min(pos[i::3]) for i in range(3)],[max(pos[i::3]) for i in range(3)]))
n=add(normal,'f',5126,'VEC3',len(normal)//3,34962);u=add(uv,'f',5126,'VEC2',len(uv)//2,34962)
j=add(joints,'H',5123,'VEC4',len(joints)//4,34962);w=add(weights,'f',5126,'VEC4',len(weights)//4,34962)
ix=add(indices,'H',5123,'SCALAR',len(indices),34963)
ib=[]
for x,y,z in translations:ib.extend([1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1])
b=add(ib,'f',5126,'MAT4',len(names))
doc={'asset':{'version':'2.0','generator':'HIGHHX original uniform rig'},'scene':0,'scenes':[{'nodes':[0]}],
'nodes':[{'name':'OperatorShell','children':list(range(1,len(names)+2))},{'name':'UniformMesh','mesh':0,'skin':0}]+[{'name':name,'translation':p} for name,p in zip(names,translations)],
'meshes':[{'primitives':[{'attributes':{'POSITION':p,'NORMAL':n,'TEXCOORD_0':u,'JOINTS_0':j,'WEIGHTS_0':w},'indices':ix,'material':0}]}],
'materials':[{'name':'Woven cloth','pbrMetallicRoughness':{'baseColorFactor':[.32,.36,.29,1],'roughnessFactor':.9,'metallicFactor':0}}],
'skins':[{'inverseBindMatrices':b,'joints':list(range(2,len(names)+2)),'skeleton':0}],'buffers':[{'byteLength':len(buf)}],'bufferViews':views,'accessors':access}
js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*(-len(js)%4);buf+=b'\0'*(-len(buf)%4)
out=pathlib.Path(__file__).resolve().parents[1]/('client/assets/operator-shell'+['','-medium','-low'][level]+'.glb')
out.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(js)+8+len(buf))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(buf),b'BIN\0')+buf)
print(out, out.stat().st_size)
