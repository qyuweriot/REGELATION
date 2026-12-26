"""venv: procedural Norway-spruce sprays (needles, twigs, settled snow) → out/tree/spray_*.npz"""
import os, numpy as np
from scipy.ndimage import gaussian_filter, distance_transform_edt, zoom, maximum_filter, label
from skimage.measure import marching_cubes
R=os.path.abspath(os.path.join(os.path.dirname(__file__),'../..'))+'/out/tree/'; os.makedirs(R,exist_ok=True)
def opened(m,r,h):
    e=distance_transform_edt(m)*h>r; return m&(distance_transform_edt(~e)*h<r*1.25)
def axis(L,rise,droop,n=40):
    t=np.linspace(0,1,n); x=L*t; z=rise*L*t-droop*L*t**1.8+droop*.55*L*np.clip(t-.72,0,1)**1.5*2; return np.stack([x*(1-.05*t),0*t,z],1)
def spray(seed,L):
    g=np.random.default_rng(seed); segs=[]     # polylines (pts, r0, r1, needle?)
    A=axis(L,g.uniform(.02,.12),g.uniform(.22,.36)); A[:,1]+=L*.03*np.sin(np.linspace(0,g.uniform(2,5),40)); segs.append((A,.011*L,.002,3))
    n=int(L/.026); 
    for i in range(n):
        t=.06+.93*(i+g.uniform(-.3,.3))/n; k=t*39; j=int(min(k,38)); o=A[j]+(A[j+1]-A[j])*(k-j); d=A[j+1]-A[j]; d/=np.linalg.norm(d)
        ll=L*(.44*(1-t)**.75*min(1,.35+t*3.2)+.035)*g.uniform(.72,1.15); s=1 if i%2 else -1; an=np.radians(g.uniform(48,66)); m=max(5,int(ll/.03)); u=np.linspace(0,1,m)
        dr=np.array([np.cos(an)*d[0],s*np.sin(an),d[2]*.6]); curl=.18*ll*u[:,None]**2*np.array([1,0,0]); sag=-ll*g.uniform(.18,.5)*u**1.7
        P=o+u[:,None]*ll*dr+curl; P[:,2]+=sag; segs.append((P,.003,.001,2))
        nt=int(ll/.024)
        for q in range(1,nt):
            v=(q+g.uniform(-.3,.3))/nt; kk=np.clip(v,0,.999)*(m-1); a=int(kk); oo=P[a]+(P[a+1]-P[a])*(kk-a); dd=P[a+1]-P[a]; dd/=np.linalg.norm(dd)
            tl=ll*.42*(1-v)**.8*g.uniform(.6,1.1)+.018; ss=1 if q%2 else -1; pa=np.array([-dd[1],dd[0],0]); w=np.linspace(0,1,4); Q=oo+w[:,None]*tl*(dd*.68+pa*ss*.72); Q[:,2]-=tl*g.uniform(.15,.55)*w**1.5; segs.append((Q,.0016,.0008,1))
    # needles
    C=[];D=[]
    for P,*_ in segs:
        s=np.linalg.norm(np.diff(P,axis=0),axis=1); T=s.sum(); m=int(T*2100)+4; q=np.sort(g.uniform(0,T,m)); cs=np.r_[0,np.cumsum(s)]; b=np.stack([np.interp(q,cs,P[:,i]) for i in range(3)],1); k=np.clip(np.searchsorted(cs,q)-1,0,len(s)-1); C.append(b); D.append(np.diff(P,axis=0)[k]/s[k][:,None])
    C=np.concatenate(C); D=np.concatenate(D); m=len(C); r=g.normal(size=(m,3)); r[:,2]=np.abs(r[:,2])*.8-.15; r-=(r*D).sum(1)[:,None]*D; r/=np.linalg.norm(r,axis=1)[:,None]
    dn=D*g.uniform(.45,.95,(m,1))+r; dn/=np.linalg.norm(dn,axis=1)[:,None]; ln=g.uniform(.012,.023,m)[:,None]; sd=np.cross(dn,g.normal(size=(m,3))); sd/=np.linalg.norm(sd,axis=1)[:,None]; wd=.00075
    V=np.stack([C-sd*wd,C+sd*wd,C+dn*ln*.7+sd*wd*.8,C+dn*ln,C+dn*ln*.7-sd*wd*.8],1).reshape(-1,3); F=(np.arange(m)[:,None]*5+np.arange(5))
    # twigs as 4-gon tubes
    TV=[];TF=[];n0=0
    for P,r0,r1,_ in segs:
        k=len(P); rr=np.linspace(r0,r1,k)[:,None]; d=np.gradient(P,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]; a=np.cross(d,[0,0,1.]); a/=np.linalg.norm(a,axis=1)[:,None]+1e-9; b=np.cross(d,a)
        TV.append(np.stack([P+a*rr,P+b*rr,P-a*rr,P-b*rr],1).reshape(-1,3)); i=(np.arange(k-1)[:,None]*4+np.arange(4)).ravel(); j=(np.arange(k-1)[:,None]*4+(np.arange(4)+1)%4).ravel(); TF.append(np.stack([i,j,j+4,i+4],1)+n0); n0+=k*4
    out=dict(nv=V,nf=F,tv=np.concatenate(TV),tf=np.concatenate(TF),L=L)
    # snow: height field on top of the foliage. pads with fingers.
    h=.0075; lo=C.min(0)[:2]-.05; sh=np.ceil((C.max(0)[:2]+.05-lo)/h).astype(int); ij=((C[:,:2]-lo)/h).astype(int); id_=ij[:,0]*sh[1]+ij[:,1]
    den=np.bincount(id_,minlength=sh.prod()).reshape(sh).astype(float); cov=gaussian_filter(den,1.5); top=np.full(sh.prod(),-9.); np.maximum.at(top,id_,C[:,2]+.004); top=top.reshape(sh); w=(top>-8)*1.; tz=gaussian_filter(np.where(w>0,top,0),2.6)/np.maximum(gaussian_filter(w,2.6),1e-4)
    # snow gathers along the leader and the side twigs, and lets go between them
    ax=np.zeros(sh)
    for P,_,_,lv in segs:
        if lv<2: continue
        s_=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; q=np.arange(0,s_[-1],h*.5); ii_=((np.stack([np.interp(q,s_,P[:,k]) for k in (0,1)],1)-lo)/h).astype(int); np.add.at(ax,(ii_[:,0],ii_[:,1]),(1.6 if lv==3 else 1.)*np.interp(q/s_[-1],[0,.55,1],[1,1,.35]))
    ax=gaussian_filter(ax,2.1); ax=np.minimum(ax/np.percentile(ax[ax>1e-3],70),1.5)
    def no(c): z=g.normal(size=[int(s*h/c)+4 for s in sh]); return zoom(z,[ (s+2*c/h)/m for s,m in zip(sh,z.shape)],order=3)[:sh[0],:sh[1]]
    axf=np.zeros(sh)
    for P,_,_,lv in segs:
        s_=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; q=np.arange(0,s_[-1],h*.5); ii_=((np.stack([np.interp(q,s_,P[:,k]) for k in (0,1)],1)-lo)/h).astype(int); np.add.at(axf,(ii_[:,0],ii_[:,1]),(1.4 if lv==3 else 1. if lv==2 else .45))
    axf=gaussian_filter(axf,1.25); axf=np.minimum(axf/np.percentile(axf[axf>1e-3],72),1.4)
    X=(np.arange(sh[0])*h+lo[0])/L; tipz=C+dn*ln; mid=C+dn*ln*.6; poke=np.zeros(m,bool); smooth=lambda a,q: gaussian_filter(a,q)
    for lab,amt in (('h',1.),('m',.55),('l',.22)):
        base=.35*np.minimum(cov/np.percentile(cov[cov>0],60),1.6)+.75*ax; f=(base+.34*(axf-.62))*(1+.36*no(.11)+.34*no(.036))-(1.36-.70*amt)-.55*np.clip(X-.86,0,1)[:,None]*7; mk=gaussian_filter((f>0)*1.,1.1)>.5; hl,nh=label(~mk); ar=np.bincount(hl.ravel()); sm=ar<(.21/h)**2; sm[0]=False; mk=mk|sm[hl]; mk=opened(mk,.030 if L<.8 else .013,h);   # no thin tails or loops: snow lets go of a strip that narrow
        il,ni=label(mk); ar=np.bincount(il.ravel()); si=ar<(.05/h)**2; si[0]=False; mk=mk&~si[il]; mk=gaussian_filter(mk*1.,1.2)>.5; dt=distance_transform_edt(mk)*h
        if mk.sum()<30: continue
        th=(.043*amt+.014)*(1-np.exp(-(dt/.032)**.9))*np.clip(.58+.46*axf+.22*no(.08)+.16*no(.028),.30,1.7); th=gaussian_filter(th,.8)*mk
        zt=tz+th; zb=tz-.012*np.clip(dt/.02,0,1); 
        # (needles that would pierce the snow are pressed down under it)
        for Q in (tipz,mid): iq=np.clip(((Q[:,:2]-lo)/h-.5).round().astype(int),0,sh-1); poke|=mk[iq[:,0],iq[:,1]]&(Q[:,2]>zb[iq[:,0],iq[:,1]]+.004)&(dt[iq[:,0],iq[:,1]]>.006)
        # a rounded body between the two sheets, cut along a smooth outline (a stepped mask edge reads as a row of teeth)
        ds=(gaussian_filter(mk*1.,1.3)-.5)*h*3.4+.0052*no(.032)+.0036*no(.017); z0=zb[mk].min()-.03; zs=np.arange(z0,zt[mk].max()+.03,h); zc=((zt+zb)/2)[...,None]; hz=(np.maximum(zt-zb,.002)/2)[...,None]; r=np.minimum(.011,hz*.95); A_=np.abs(zs-zc)-hz+r; B_=-ds[...,None]+r
        fld=np.minimum(np.maximum(A_,B_),0)+np.hypot(np.maximum(A_,0),np.maximum(B_,0))-r; n3=lambda c: zoom(g.normal(size=[int(k*h/c)+4 for k in fld.shape]),[(k+2*c/h)/(int(k*h/c)+4) for k in fld.shape],order=1)[:fld.shape[0],:fld.shape[1],:fld.shape[2]]
        fld=gaussian_filter(fld,.5)+.0034*n3(.030)+.0020*n3(.0165); l3,_n=label(fld<0); c3=np.bincount(l3.ravel()); ti=(c3<160); ti[0]=False; fld=np.where(ti[l3],.003,fld); a,b,_,_=marching_cubes(fld,0,spacing=(h,)*3,gradient_direction='ascent'); out['sv_'+lab]=a+np.array([lo[0]+h/2,lo[1]+h/2,z0]); out['sf_'+lab]=b[:,::-1]
    kp=~(poke&(g.random(m)<.93)); V=V.reshape(m,5,3)[kp].reshape(-1,3); out['nv']=V; out['nf']=np.arange(kp.sum())[:,None]*5+np.arange(5); print('pressed',round(float((~kp).mean()),3))
    np.savez(R+f'spray_{seed}.npz',**out); print(seed,L,'needles',m,'snow',{k:len(v) for k,v in out.items() if k.startswith('sf')},flush=True)
for i,L in enumerate((.55,.6,1.05,1.15,1.7,1.85)): spray(i,L)
