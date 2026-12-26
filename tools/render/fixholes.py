"""fixholes.py plates/<id> … : a camera ray can slip between the water sheet and a block's rounded corner and see the deep bed.
Those pixels (found by depth, inside the board, well under the water line) take the nearest sound pixel's values."""
import sys,json,numpy as np
from PIL import Image
from scipy import ndimage as nd
for d in sys.argv[1:]:
    m=json.load(open(f'{d}/meta.json')); c=m['cam']; q=np.asarray(Image.open(f'{d}/dep.webp').convert('RGB')).astype('i4'); z=((q[...,0]<<8)|q[...,1])/65535*(m['far']-m['near'])+m['near']; H,W=z.shape
    ty=np.tan(c['fovy']/2); u=((np.arange(W)+.5)/W*2-1)*ty*c['aspect']; v=(1-(np.arange(H)+.5)/H*2)*ty; U,V=np.meshgrid(u,v); ray=np.array(c['fwd'])+U[...,None]*np.array(c['right'])+V[...,None]*np.array(c['up']); p=np.array(c['pos'])
    k=(-.13-p[2])/ray[...,2]; X=p[0]+ray[...,0]*k; Y=p[1]+ray[...,1]*k; pz=p[2]+ray[...,2]*z
    bad=(k>0)&(X>-.1)&(Y>-.1)&(X<c['W']+.1)&(Y<c['H']+.1)&(pz<-.55); l,n=nd.label(bad); cn=np.bincount(l.ravel()); cn[0]=0
    if not n or cn.max()<4: print(d,'clean'); continue
    bad=nd.binary_dilation(bad,iterations=3); ix=nd.distance_transform_edt(bad,return_distances=False,return_indices=True)
    bz=nd.binary_dilation(bad,iterations=2); 
    for f in ('sky','alb','sun','fire','nor','dep'):
        a=np.asarray(Image.open(f'{d}/{f}.webp').convert('RGB')); h,w=a.shape[:2]
        if (h,w)!=(H,W): s=H//h; b=bad[::s,::s][:h,:w]; jx=nd.distance_transform_edt(b,return_distances=False,return_indices=True)
        else: b,jx=bad,ix
        o=a[jx[0],jx[1]]
        if f!='dep': g=np.stack([nd.gaussian_filter(o[...,i].astype('f4'),1.6) for i in range(3)],-1); o=np.where(b[...,None],np.clip(g+.5,0,255).astype('u1'),a)
        Image.fromarray(o).save(f'{d}/{f}.webp',**(dict(lossless=True,quality=60,method=3) if f=='dep' else dict(quality=96,method=5)))
    print(d,n,'holes',int((cn>3).sum()),'px',int(cn.sum()),[(int(cn[i]),[int(x) for x in nd.center_of_mass(l==i)]) for i in np.argsort(-cn)[:4] if cn[i]>3])
