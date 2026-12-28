"""Generate original grayscale surface textures and native GPU-compressed KTX2 mip chains.
No downloaded assets. BC1 (RGB) and ETC2 RGB8 encoders use legal opaque blocks.
Python 3 + Pillow/numpy only needed to regenerate, not to play."""
import math, pathlib, struct, random
import numpy as np
from PIL import Image, ImageFilter
OUT=pathlib.Path(__file__).resolve().parents[1]/'client/assets'
OUT.mkdir(exist_ok=True)
def tex(kind,n=256):
    r=np.random.default_rng(481+(kind=='asphalt')+2*(kind=='textile'));y,x=np.mgrid[:n,:n];grain=r.normal(0,3,(n,n))
    if kind=='textile':v=184+12*np.sin(x*math.pi)+9*np.cos(y*math.pi)+8*np.sin(x*math.pi/2)*np.sin(y*math.pi/2)+grain
    elif kind=='asphalt':v=170+10*np.sin(x*.13)*np.cos(y*.17)+grain*3+5*np.sin((x+y)*.47)
    else:v=190+18*np.sin(x*.075)*np.cos(y*.09)+10*np.sin(x*.51+y*.83)+grain*2
    return Image.fromarray(np.uint8(np.clip(v,0,255)),'L')
def block_pixels(im):
    p=np.asarray(im);h,w=p.shape;pad=np.pad(p,((0,(-h)%4),(0,(-w)%4)),mode='edge')
    return pad.reshape(pad.shape[0]//4,4,pad.shape[1]//4,4).transpose(0,2,1,3).reshape(-1,4,4)
def rgb565(x):return (int(x)*31//255)<<11 | (int(x)*63//255)<<5 | int(x)*31//255
def decode565(v):return (((v>>11)*255/31)+(((v>>5)&63)*255/63)+((v&31)*255/31))/3
def bc1(im):
    out=bytearray()
    for p in block_pixels(im):
        a,b=rgb565(p.max()),rgb565(p.min())
        if a<=b:
            if b<65535:a=b+1
            else:b=a-1
        va,vb=decode565(a),decode565(b);palette=[va,vb,(2*va+vb)/3,(va+2*vb)/3]
        sel=0
        for i,q in enumerate(p.flat):sel|=min(range(4),key=lambda k:abs(palette[k]-q))<<(2*i)
        out+=struct.pack('<HHI',a,b,sel)
    return out
MODS=[(2,8,-2,-8),(5,17,-5,-17),(9,29,-9,-29),(13,42,-13,-42),(18,60,-18,-60),(24,80,-24,-80),(33,106,-33,-106),(47,183,-47,-183)]
def etc2(im):
    out=bytearray()
    for pixels in block_pixels(im):
        # ETC1 individual mode is a valid opaque ETC2 RGB8 block.
        parts=[pixels[:,:2],pixels[:,2:]]
        best=[]
        for part in parts:
            a=int(round(float(part.mean())/17));a=max(0,min(15,a))
            q=part.astype(int)
            chosen=None
            for t,mods in enumerate(MODS):
                palette=np.clip(a*17+np.array(mods),0,255);err=(q[:,:,None]-palette)**2;sel=err.argmin(axis=2);score=err.min(axis=2).sum()
                if chosen is None or score<chosen[0]:chosen=(score,a,t,sel)
            best.append(chosen)
        _,a,t,s=best[0];_,b,u,r=best[1]
        hi=(a<<28)|(b<<24)|(a<<20)|(b<<16)|(a<<12)|(b<<8)|(t<<5)|(u<<2)
        low=0
        for x in range(4):
            for y in range(4):
                v=int((s if x<2 else r)[y,x%2]);k=x*4+y;low|=(v&1)<<k|(v>>1)<< (k+16)
        out+=struct.pack('>II',hi,low)
    return out
def ktx(path,im,fmt,encoder,model):
    dims=[];data=[]
    while True:
        w,h=im.size;dims.append((w,h));data.append(encoder(im))
        if w==1 and h==1:break
        im=im.resize((max(1,w//2),max(1,h//2)),Image.Resampling.BOX)
    n=len(data);dfd_off=80+24*n
    # Khronos basic DFD: one 64-bit compressed RGB sample, 4x4 texel block.
    dfd=struct.pack('<IHHHHBBBB4B8B',44,0,0,2,40,model,1,2,0,3,3,0,0,8,0,0,0,0,0,0,0)+struct.pack('<HBB4BII',0,63,0,0,0,0,0,0,0xffffffff)
    cursor=(dfd_off+len(dfd)+7)//8*8;index=[];payload=bytearray()
    # KTX2 levels are indexed largest first; write smallest first for efficient access.
    offsets={}
    for i in reversed(range(n)):
        offsets[i]=cursor+len(payload);payload+=data[i];payload+=b'\0'*(-len(payload)%8)
    for i in range(n):index.append(struct.pack('<QQQ',offsets[i],len(data[i]),len(data[i])))
    header=b'\xabKTX 20\xbb\r\n\x1a\n'+struct.pack('<13I2Q',fmt,1,*dims[0],0,0,1,n,0,dfd_off,len(dfd),0,0,0,0)
    path.write_bytes(header+b''.join(index)+dfd+b'\0'*(cursor-dfd_off-len(dfd))+payload)
for kind in ['grass','asphalt','textile']:
    im=tex(kind)
    ktx(OUT/f'{kind}-bc1.ktx2',im,134,bc1,128)
    ktx(OUT/f'{kind}-etc2.ktx2',im,148,etc2,161)
    print(kind,'KTX2 BC1 + ETC2 written')
