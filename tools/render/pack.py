"""exr passes -> web textures.  stage 1 (blender python, OIIO): exr -> npz ;  stage 2 (venv, PIL): npz -> webp + meta.json
 blender -b -P pack.py -- dir      |      $GAME_TOOLS/venv/bin/python pack.py --stage2 dir level.json plates/<id>"""
import sys,os,json,numpy as np
if '--stage2' not in sys.argv:
    import OpenImageIO as oiio
    d=sys.argv[sys.argv.index('--')+1]; out={}
    for n in ('sky','sun','fire','env_sky','env_sun'):
        p=f'{d}/{n}.exr'
        if not os.path.exists(p): continue
        k=0
        while True:
            i=oiio.ImageInput.open(p)
            if not i.seek_subimage(k,0): break
            s=i.spec(); q=i.read_image(k,0,0,s.nchannels,'float'); nm=s.getattribute('oiio:subimagename') or s.channelnames[0]
            for ps in ('Combined','Depth','Normal','Diffuse Color','DiffCol'):
                ix=[c for c,cn in enumerate(s.channelnames) if f'.{ps}.' in cn]
                if ix and (ps=='Combined' or n=='sky'): out[f'{n}_{ps.replace(" ","")}']=q[...,ix].astype('f4')
            i.close(); k+=1
    print('PACK',{k:v.shape for k,v in out.items()}); np.savez(f'{d}/passes.npz',**out); sys.exit()
from PIL import Image
a=sys.argv[sys.argv.index('--stage2')+1:]; d,lv,o=a[:3]; os.makedirs(o,exist_ok=True); Z=np.load(f'{d}/passes.npz'); L=json.load(open(lv)); cam=json.load(open(f'{d}/camera.json')); m=dict(cam=cam,scale={})
def chan(k): # OIIO keeps file order (alphabetical A,B,G,R possible) -> we stored in listed order R,G,B
    return Z[k][...,:3]
rng=np.random.default_rng(0)
def enc(x,name,q=88):
    s=float(np.percentile(x.max(-1),99.93))*1.05+1e-6; s=min(s,14.) if name=='sky' else min(s,45*float(np.median(x.mean(-1)[x.mean(-1)>.05*x.mean()]))+1e-6) if name=='sun' else s; m['scale'][name]=s; y=np.clip(x/s,0,1)**(1/2.2)*255+rng.uniform(-.5,.5,x.shape); Image.fromarray(np.clip(np.round(y),0,255).astype('u1')).save(f'{o}/{name}.webp',quality=q,method=5,use_sharp_yuv=True)
nor=Z['sky_Normal'][...,:3]; dep=Z['sky_Depth'][...,0]; alb=chan('sky_DiffuseColor') if 'sky_DiffuseColor' in Z else chan('sky_DiffCol')
# the stochastic mixes (lake ice, slush) leave the albedo speckled: settle outliers on the local median, then smooth only where it was noisy
from scipy.ndimage import median_filter,gaussian_filter
raw=alb.copy(); m5=np.stack([median_filter(alb[...,k],5) for k in range(3)],-1); dv=np.abs(alb-m5).max(-1); nz=np.clip(gaussian_filter((dv>.07)*1.,5)*4,0,1)[...,None]; sm=np.stack([gaussian_filter(m5[...,k],1.6) for k in range(3)],-1); alb=alb*(1-nz)+sm*nz
# clear ice and water let the depth/normal rays fall through at random: put the sheet back where it is
rows=[r.split() for r in L['terrain']][::-1]; BH=len(rows); BW=len(rows[0]); hh_,ww_=dep.shape; ty=np.tan(cam['fovy']/2); u=((np.arange(ww_)+.5)/ww_*2-1)*ty*cam['aspect']; v=(1-(np.arange(hh_)+.5)/hh_*2)*ty; U,V=np.meshgrid(u,v)
ray=np.array(cam['fwd'])+U[...,None]*np.array(cam['right'])+V[...,None]*np.array(cam['up']); po=np.array(cam['pos']); dep=dep.copy(); nor=nor.copy()
for t,off,al_ in (('I',-.03,0),('W',.87,1)):
    for lv_ in {int(c[1:]) for r in rows for c in r if c[0]==t}:
        k=(lv_+off-po[2])/ray[...,2]; X=np.floor(po[0]+ray[...,0]*k).astype(int); Y=np.floor(po[1]+ray[...,1]*k).astype(int); M=np.array([[c==t+str(lv_) for c in r] for r in rows]); ok=(X>=0)&(Y>=0)&(X<BW)&(Y<BH)&(k>0); q=np.zeros_like(ok); q[ok]=M[Y[ok],X[ok]]; q&=dep>k-.10; dep[q]=k[q]
        g=np.array([0,0,1.]); w_=.12 if t=='I' else .25; nor[q]=g*(1-w_)+np.where(nor[q][:,2:3]>.8,nor[q],g)*w_
sky=chan('sky_Combined'); med=float(np.median(sky.mean(-1)[(raw.mean(-1)>.7)&(nor[...,2]>.95)])); med=1/json.load(open(o.rstrip('/')[:-4]+'/meta.json'))['skyNorm'] if o.rstrip('/').endswith('/top') else med; m['skyNorm']=1/med
for n in ('sky','sun','fire','env_sky','env_sun'):
    if n+'_Combined' in Z: enc(chan(n+'_Combined')/(med if 'sky' in n else 1),n,84 if 'env' in n else 96)
Image.fromarray(np.clip(np.sqrt(np.clip(alb,0,1))*255+.5,0,255).astype('u1')).save(f'{o}/alb.webp',quality=94,method=5,use_sharp_yuv=True)
nn=nor/np.maximum(np.linalg.norm(nor,axis=-1,keepdims=True),1e-6); Image.fromarray(np.clip((nn*.5+.5)*255+.5,0,255).astype('u1')).save(f'{o}/nor.webp',quality=94,method=5,use_sharp_yuv=True)
far=float(np.clip(np.percentile(dep[dep<1e4],99),10,90)); near=float(dep.min())*.98; m['near'],m['far']=near,far; z=np.clip((dep-near)/(far-near),0,1)*65535; z=z.astype('u2'); Image.fromarray(np.stack([z>>8,z&255,z*0],-1).astype('u1')).save(f'{o}/dep.webp',lossless=True,quality=60,method=3)
e=chan('env_sky_Combined')/med; h=e.shape[0]; w=np.sin((np.arange(h)+.5)/h*np.pi)[:,None,None]; m['amb']=[float(v) for v in (e[:h//2]*w[:h//2]).sum((0,1))/(w[:h//2].sum()*e.shape[1])]
m['low']=[float(v) for v in (e[h//2:]*w[h//2:]).sum((0,1))/(w[h//2:].sum()*e.shape[1])]
json.dump(m,open(f'{o}/meta.json','w')); print('packed',o,sum(os.path.getsize(f'{o}/{f}') for f in os.listdir(o))/1e6,'MB',m['scale'],'med',med,'amb',m['amb'])
