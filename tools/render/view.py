"""quick look: combine exr passes -> png.  blender -b -P view.py -- dir out.png skyGain sunGain fireGain"""
import sys,os,numpy as np,OpenImageIO as oiio
a=sys.argv[sys.argv.index('--')+1:]; d=a[0]; g=list(map(float,a[2:])); t=0
for n,k in zip(('sky','sun','fire'),g):
    p=f'{d}/{n}.exr'
    if k and os.path.exists(p):
        i=oiio.ImageInput.open(p); s=i.spec(); ch=list(s.channelnames); q=i.read_image('float')
        c=[k_ for k_ in ch if 'Combined' in k_ and k_[-1] in 'RGB']; t=t+k*np.stack([q[...,ch.index([x for x in c if x.endswith(e)][0])] for e in 'RGB'],-1)*(1 if n!='sun' else np.array([1,1,1]))
x=np.maximum(t,0); x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14); x=np.clip(x,0,1)**(1/2.2)
o=oiio.ImageOutput.create(a[1]); sp=oiio.ImageSpec(x.shape[1],x.shape[0],3,'uint8'); o.open(a[1],sp); o.write_image(x.astype('f4')); o.close()
