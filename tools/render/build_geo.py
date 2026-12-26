"""level json -> geometry npz (snow by SDF + marching cubes, stone blocks, slabs). run in $GAME_TOOLS/venv"""
import sys,os,json,numpy as np
from scipy import ndimage as nd
from envh import env_height,rocks,board_sd,lake,bay
from skimage.measure import marching_cubes
def load(p):
    L=json.load(open(p)); rows=[r.split() for r in L['terrain']]; H=len(rows); W=len(rows[0])
    T=np.empty((W,H),'<U1'); h=np.zeros((W,H),int)
    for j,r in enumerate(rows):
        for i,c in enumerate(r): T[i,H-1-j]=c[0]; h[i,H-1-j]=int(c[1:]) if len(c)>1 else -99
    return L,T,h
def vnoise(shape,cells,rng,order=3):
    """smooth value noise, `cells` = lattice cells per axis; result ~[-1,1]"""
    g=rng.uniform(-1,1,[int(np.ceil(c))+4 for c in cells]).astype('f4')
    co=[np.linspace(1,1+c,n,dtype='f4') for c,n in zip(cells,shape)]
    # separable spline upsample
    out=nd.spline_filter(g,order=order).astype('f4')
    for ax,c in enumerate(co):
        i=np.floor(c).astype(int); f=c-i
        w=[(1-f)**3/6,(3*f**3-6*f**2+4)/6,(-3*f**3+3*f**2+3*f+1)/6,f**3/6]
        sh=[1]*out.ndim; sh[ax]=-1
        out=sum(np.take(out,np.clip(i-1+k,0,out.shape[ax]-1),axis=ax)*w[k].reshape(sh).astype('f4') for k in range(4))
    return out
def fbm(shape,size,freq,oct,rng,gain=.5):
    s=0;a=1
    for o in range(oct): s=s+a*vnoise(shape,[max(1,z*freq*2**o) for z in size],rng); a*=gain
    return s
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def smin(a,b,k): h=np.maximum(k-np.abs(a-b),0)/k; return np.minimum(a,b)-h*h*k*.25
def main(lp,out,res=.035):
    L,T,h=load(lp); W,H=T.shape; rng=np.random.default_rng(L.get('seed',7))
    M=3.2; x0,y0=-M,-M; nx=int((W+2*M)/res); ny=int((H+2*M)/res); X=x0+np.arange(nx)*res; Y=y0+np.arange(ny)*res
    snow=np.isin(T,list('SGRH')); hb=np.where(T=='W',h+1,h); hb=np.where(T=='V',0,hb)
    zmin=float(min(hb.min(),0))-.9; zmax=float(h.max())+1.6; nz=int((zmax-zmin)/res); Z=(zmin+np.arange(nz)*res).astype('f4')
    size2=((W+2*M),(H+2*M))
    XX,YY=np.meshgrid(X,Y,indexing='ij')
    # boundary wobble
    wb=.055; wx=XX+wb*vnoise((nx,ny),[s*2.2 for s in size2],rng)+.015*vnoise((nx,ny),[s*7 for s in size2],rng); wy=YY+wb*vnoise((nx,ny),[s*2.2 for s in size2],rng)+.015*vnoise((nx,ny),[s*7 for s in size2],rng)
    ci=np.clip(np.floor(wx).astype(int),0,W-1); cj=np.clip(np.floor(wy).astype(int),0,H-1)
    cis=np.clip(np.floor(XX).astype(int),0,W-1); cjs=np.clip(np.floor(YY).astype(int),0,H-1)
    inside=(wx>=0)&(wx<W)&(wy>=0)&(wy<H)
    dout=np.hypot(np.maximum(np.maximum(-XX,XX-W),0),np.maximum(np.maximum(-YY,YY-H),0))
    front=ss(-.2,-1.2,YY)
    env=env_height(XX,YY,W,H,hb,L,rng)
    for (x,y,r_,_) in rocks(W,H,L):      # the ground under a boulder lies as one even slope, or its waterline bends like a bridge
        rho=np.hypot(XX-x,YY-y)/r_; w=np.exp(-(rho/.95)**2)*(rho<1.5); q=np.stack([np.ones_like(XX),XX-x,YY-y],-1); k=w>.02
        if k.sum()<9: continue
        c=np.linalg.lstsq(q[k]*w[k][:,None],env[k]*w[k],rcond=None)[0]; env=env+(q@c-env)*ss(2.1,.85,rho)*ss(.02,.35,dout)
    lay=[]
    n1=fbm((nx,ny),size2,.9,3,rng); n2=fbm((nx,ny),size2,5,3,rng)
    sdf=np.full((nx,ny,nz),9,'f4')
    # environment bank
    n0=fbm((nx,ny),size2,.55,2,rng); n3=fbm((nx,ny),size2,1.7,3,rng)
    # boulders: real ones, scanned. Snow settles on them by slope, thick on the flats, gone from the steep faces, and drifts against their feet
    rtop=np.full((nx,ny),-9.,'f4'); RK=[]; scans=np.load(os.path.join(os.environ.get('GAME_TOOLS') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../game-tools'),'models/scans.npz')); wa=np.random.default_rng(L.get('seed',7)*3+4).uniform(0,6.28); wd=np.array([np.cos(wa),np.sin(wa)])
    Hs=np.full((nx,ny),-9.,'f4'); g2=lambda a_,s_: nd.gaussian_filter(a_,s_/res)
    for (x,y,r_,sd_) in rocks(W,H,L):
        q=np.random.default_rng(sd_); n_=['boulder_01','namaqualand_boulder_02','rock_07','rock_09','stone_01'][int(q.choice(5,p=[.36,0,.25,.14,.25]))]; v=scans[n_+'_v'].astype('f8'); an=q.uniform(0,6.28); tl=q.normal(0,.13)+(q.choice([-1,1])*q.uniform(.35,.7) if n_=='rock_09' else 0); tj=q.normal(0,.12)
        Rz=np.array([[np.cos(an),-np.sin(an),0],[np.sin(an),np.cos(an),0],[0,0,1]]); Rx=np.array([[1,0,0],[0,np.cos(tl),-np.sin(tl)],[0,np.sin(tl),np.cos(tl)]]); Ry=np.array([[np.cos(tj),0,np.sin(tj)],[0,1,0],[-np.sin(tj),0,np.cos(tj)]])
        zs=q.uniform(.95,1.25)*{'rock_09':1.6,'namaqualand_boulder_02':1.15}.get(n_,1.); M_=Rz@Rx@Ry@np.diag([r_,r_,r_*zs]); w=v@M_.T; g0=float(env[min(max(int((x-x0)/res),0),nx-1),min(max(int((y-y0)/res),0),ny-1)])
        ht=np.ptp(w[:,2]); t_=np.array([x,y,g0-w[:,2].min()-ht*q.uniform(.24,.42)]); w=w+t_; RK.append((n_,M_,t_)); f_=scans[n_+'_f']; P=np.concatenate([w]+[np.einsum('fvc,v->fc',w[f_],np.array(b_)) for b_ in ((.5,.5,0),(0,.5,.5),(.5,0,.5),(1/3,1/3,1/3))])
        i_=np.round((P[:,0]-x0)/res).astype(int); j_=np.round((P[:,1]-y0)/res).astype(int); k=(i_>=0)&(i_<nx)&(j_>=0)&(j_<ny); one=np.full((nx,ny),-9.,'f4'); np.maximum.at(one,(i_[k],j_[k]),P[k,2].astype('f4')); one=nd.grey_closing(one,3); rtop=np.maximum(rtop,one)
        # the shape the snow feels: the rock standing out of the ground, softened
        up=np.maximum(one,env.astype('f4')); on=one>env+.02; sm=g2(up,.045); gx_,gy_=np.gradient(sm,res); slope=np.hypot(gx_,gy_); ok=on&(slope+.35*n3+.25*n2<.95+.25*(gx_*wd[0]+gy_*wd[1])/np.maximum(slope,.1)); ok=nd.binary_opening(nd.binary_closing(ok,iterations=3),iterations=max(1,int(.05/res)))
        if ok.any():
            lb_,n__=nd.label(ok); sz=np.bincount(lb_.ravel()); ok=(sz>.030/res**2)[lb_]&ok
        raw=nd.distance_transform_edt(ok)*res; lb_,n__=nd.label(ok); wl=nd.maximum(raw,lb_,np.arange(n__+1))[lb_]      # a narrow crest holds little snow
        di=g2(raw,.03); T0=q.uniform(.10,.20)*(.75+.5*r_)*np.clip((wl-.03)/.22,.22,1.); th=T0*np.sqrt(np.clip(di/.15,0,1)*(2-np.clip(di/.15,0,1)))*(1+.30*n1)
        cs=np.where(ok,np.maximum(g2(np.where(on,one,sm),.07),one-.02)*.75+.25*one+th,-9.); Hs=np.maximum(Hs,cs)
        # drift at the foot: heaped on the lee, scoured to a shallow moat on the side the wind strikes
        do=nd.distance_transform_edt(~on)*res; ds=(XX-x)*wd[0]+(YY-y)*wd[1]; lee=ss(-.6*r_,.8*r_,ds); aw=ss(.02,.45,dout)*ss(1.5,.9,do); env=env+aw*r_*((.06+.26*lee)*(1+.5*n1)*np.exp(-(do/(.14+.34*lee)/r_)**1.4)-.08*(1-lee)*np.exp(-((do-.12)/.12)**2))
    gx_,gy_=np.gradient(np.where(Hs>-5,Hs,env),res); st=np.sqrt(1+np.minimum(gx_**2+gy_**2,9.)); capsd=np.maximum((Z[None,None]-Hs[...,None])/st[...,None],-(Z[None,None]-(np.minimum(rtop,Hs)-.12)[...,None])); capsd=np.where((Hs>-5)[...,None],capsd,9).astype('f4')
    wetb=nd.gaussian_filter(np.isin(T,list('WI'))[cis,cjs].astype('f4'),.10/res); din=-board_sd(XX,YY,W,H,None,lake(L))+bay(XX,YY,lake(L))*ss(.5,.95,wetb)-.035-(.055+.05*lake(L))*n0-.030*n3-.012*n2; s1=np.clip(4.+4.5*n0,1.4,8.); q_=np.maximum(din,0)
    e=env-s1*np.minimum(q_,.09)-9.*np.maximum(q_-.09,0)      # a cut bank in one place, a slumped one in the next
    sdf=(Z[None,None]-e[...,None]).astype('f4')
    cap=L.get('look',{}).get('cap'); cap=float(cap) if cap else float(np.random.default_rng(L.get('seed',7)*3+1).uniform(.55,1.7))      # one winter lays down a crust, another a cushion
    nw=fbm((nx,ny),size2,.42,2,np.random.default_rng(L.get('seed',7)*3+2))
    for hh in sorted(set(h[snow].tolist())):
        m=(snow&(h==hh))[ci,cj]&(inside|(dout<.24*ss(hh-.52,hh-.16,env)))      # runs on under the bank, so the two never part
        if not m.any(): continue
        near=nd.distance_transform_edt(~m)*res<.22; lo_=((h<hh)|(T=='W'))[cis,cjs]&(dout<=0); near=near&((nd.distance_transform_edt(~lo_)*res>.17) if lo_.any() else True); m=m|((snow&(h>hh))[ci,cj]&inside&near)   # tuck under the higher terrace only where they meet
        d=(nd.distance_transform_edt(m)-nd.distance_transform_edt(~m)).astype('f4')*res
        d=nd.gaussian_filter(d,(.13 if hh>=1 else .075)/res)      # no sharp corners on a cap
        hi=((h>hh)&(T!='W'))[cis,cjs]&(dout<=0); dw=nd.distance_transform_edt(~hi)*res if hi.any() else np.full((nx,ny),9.)
        low=(((h<hh)|(T=='W'))[cis,cjs]&(dout<=0)); dl=nd.gaussian_filter(nd.distance_transform_edt(~low)*res,.05/res) if low.any() else np.full((nx,ny),9.)   # a cap thins toward a drop
        ck=1. if hh<1 else np.clip(cap*(1+.45*nw),.35,2.1); top=hh+.032*ck+.026*n1*np.clip(ck,.6,1.4)+.004*n2-(.046*np.exp(-dl/.12) if hh<1 else (.066+.026*n1)*np.exp(-dl/.15)-.012)+(.13+.05*n1)*np.exp(-(dw/.13))
        top=top+np.maximum(0,.034-(top-hh))*ss(*((.10,.30) if hh<1 else (.16,.42)),dl)      # away from the lip the stone never shows through
        # soft dips on the paving joints below the snow
        gx=np.abs(XX-np.round(XX)); gy=np.abs(YY-np.round(YY)); dip=np.maximum(np.exp(-(gx/.09)**2),np.exp(-(gy/.09)**2)); top=top-.010*dip*np.clip(1.6*n3+.3,0,1)
        wl=((T=='W')&(h+1==hh))[cis,cjs]&(dout<=0); dwl=nd.distance_transform_edt(~wl)*res if wl.any() else np.full((nx,ny),9.); bot=hh-np.clip((.17+.12*n0+.06*n3)*ck,.045,.42)-.12*ss(.40,.12,dwl); zc=((top+bot)/2)[...,None]; hz=((top-bot)/2)[...,None]; r=np.clip(.10+.04*n3,.05,.15) if hh<1 else np.clip(.15+.05*n3,.09,.22); d=d-(.07 if hh<1 else .07+.13*np.clip(1.25-ck,0,1))*ss(.35,.75,n3+.5*n2); hole=nd.binary_fill_holes(d>-.03)&m&(d<=.03); d=np.where(nd.binary_dilation(hole,iterations=2)&m,np.maximum(d,.07),d)
        if hh>=1:      # however ragged, the lip never falls back behind the face of its own stone: the block would show through as a square bite
            ow=(snow&(h==hh))[cis,cjs]&(dout<=0); ow=nd.gaussian_filter((nd.distance_transform_edt(ow)-nd.distance_transform_edt(~ow))*res,.075/res); d=np.maximum(d,ow-.002+.030*n3+.012*n2)
        r=np.minimum(r,(top-bot)*(.42 if hh<1 else .47))[...,None]; tp=np.clip((Z[None,None]-bot[...,None])/np.maximum((top-bot)[...,None],.05),0,1).astype('f4'); a=-(d+.045+.03*n1)[...,None]+.105*(1-tp)**1.7*ss(.30,.05,np.abs(d))[...,None]+r; b=np.abs(Z[None,None]-zc)-hz+r
        s=np.minimum(np.maximum(a,b),0)+np.sqrt(np.maximum(a,0)**2+np.maximum(b,0)**2)-r
        sdf=smin(sdf,s.astype('f4'),.11)
    # keep the bank/snow out of goal bowl
    for (i,j) in zip(*np.where(T=='G')):
        rr=np.hypot(XX-i-.5,YY-j-.5); hh=h[i,j]
        s=np.maximum((rr-.44-.02*n1)[...,None],-(Z[None,None]-(hh-.2)))   # inside cylinder
        sdf=np.maximum(sdf,-s)
    # two terraces that only touch at a corner: the snow does not bridge them, for nothing can cross there
    for ci_ in range(1,W):
        for cj_ in range(1,H):
            q=[(T[a,b],h[a,b]) for a,b in ((ci_-1,cj_-1),(ci_,cj_),(ci_,cj_-1),(ci_-1,cj_))]
            for p1,p2,o1,o2 in ((q[0],q[1],q[2],q[3]),(q[2],q[3],q[0],q[1])):
                f=lambda t: t[0] in 'SGRH'
                if f(p1) and f(p2) and p1[1]==p2[1] and p1[1]>=1 and all(not f(o) or o[1]<p1[1] for o in (o1,o2)):
                    hh=p1[1]; rr=np.hypot(XX-ci_,YY-cj_); sdf=np.maximum(sdf,-np.maximum((rr-.17-.05*n1-.02*n2)[...,None],-(Z[None,None]-(hh-.55))).astype('f4'))
    # hot spring: the snow has melted back to the stone rim
    hc=[c for c in zip(*np.where(T=='H'))]
    if hc:
        inH=np.zeros((nx,ny),bool)
        for (i,j) in hc: inH|=(cis==i)&(cjs==j)&(dout<=0)
        inH=nd.gaussian_filter(inH.astype('f4'),.17/res)>.44
        dh=(nd.distance_transform_edt(inH)-nd.distance_transform_edt(~inH))*res+.09*n1+.05*n3+.045; hh=max(h[c] for c in hc)
        ab=((h>hh)&(T!='W'))[cis,cjs].astype('f4'); ab=np.where(dout<=0,ab,nd.gaussian_filter(ab,.11/res)*ss(.75,.28,dout))[...,None]      # a terrace, and the skirt of its cap that runs on under the bank
        s=np.maximum((-dh)[...,None]-(1-ab)*.62*np.clip(Z[None,None]-(hh-.10),0,.7),-(Z[None,None]-(hh-.42))); s=np.where(ab>0,np.maximum(s,Z[None,None]-(hh+.52+2.5*(1-ab))),s); k=np.where(s<9,s,9).astype('f4'); sdf=np.maximum(sdf,-k)      # the bank leans back from the water
        raw=np.zeros((nx,ny),bool)
        for (i,j) in hc: raw|=(cis==i)&(cjs==j)&(dout<=0)
        up=(h>hh)[cis,cjs]&(dout<=0)&(T[cis,cjs]!='W')      # under a terrace the warm water has eaten the snow back to the stone
        if up.any():
            un=raw|(up&(nd.distance_transform_edt(~raw)*res<.30)); d2=(nd.distance_transform_edt(un)-nd.distance_transform_edt(~un))*res; near=nd.distance_transform_edt(~up)*res<.42
            s=np.maximum(np.maximum((.02-d2)[...,None],-(Z[None,None]-(hh-.42))),Z[None,None]-(hh+.50)); sdf=np.maximum(sdf,np.where(near[...,None],-s,-9).astype('f4'))
    sdf=smin(sdf,capsd,.03)
    # 3D grain
    fade=(ss(M-.15,M-.9,np.maximum(np.maximum(-XX,XX-W),np.maximum(-YY,YY-H))))[...,None].astype('f4')
    drift=ss(.0,.5,dout)[...,None]   # calmer, wind-packed drifts outside the board
    sdf+=fade*((.0045-.001*drift)*vnoise(sdf.shape,[ (W+2*M)*9,(H+2*M)*9,(zmax-zmin)*9],rng)+(.012-.004*drift)*vnoise(sdf.shape,[ (W+2*M)*3.3,(H+2*M)*3.3,(zmax-zmin)*3.3],rng))
    # a prick through a cap closes by itself
    for hh in sorted(set(h[snow].tolist())):
        if hh<1: continue
        kz=(Z>hh-.40)&(Z<hh+.30); own=(snow&(h==hh))[cis,cjs]&(dout<=0); occ=(sdf[:,:,kz]<0).any(2); gap=nd.binary_fill_holes(occ)&~occ&own; lh,nh_=nd.label(gap); sz=np.bincount(lh.ravel()); pin=(sz<.06/res**2)[lh]&gap
        if pin.any(): pin=nd.binary_dilation(pin,iterations=3); q=(np.abs(Z-(hh-.045))-.05).astype('f4'); sdf[pin]=smin(sdf[pin],np.broadcast_to(q,sdf[pin].shape),.05); print('pins',hh,int(pin.sum()))
    lb,nb_=nd.label(sdf<0); cn=np.bincount(lb.ravel()); cn[0]=0; co=np.bincount(lb.ravel(),weights=np.broadcast_to((dout>.12)[...,None],lb.shape).ravel()); keep=(cn>=.035/res**3)|((co>.9*cn)&(cn>=.0015/res**3)); keep[0]=True; bad=~keep[lb]; print('crumbs',int((~keep).sum())); sdf[nd.binary_dilation(bad,iterations=2)&~((sdf<0)&~bad)]=.05; del lb,bad
    v,f,_,_=marching_cubes(sdf,0,spacing=(res,)*3,gradient_direction='ascent'); v+=np.array([x0,y0,zmin])
    print('snow',len(v),len(f),'rocks',[r[0] for r in RK])
    # how far each point of open water is from what actually bounds it
    shore={}
    for zz in sorted(set(h[T=='W'].tolist())):
        k=int(round((zz+1-.13-zmin)/res)); wet=((T=='W')&(h==zz)); land=(sdf[:,:,k]<0)|(rtop>zz+1-.13)|((dout<=0)&~wet[cis,cjs]); shore[f'shore{zz+1}']=nd.gaussian_filter(nd.distance_transform_edt(~land)*res,1.).astype('f4')
    for zz in sorted(set(h[T=='I'].tolist())):
        k=int(round((zz-.03-zmin)/res)); land=(sdf[:,:,k]<0)|(rtop>zz-.03)|((dout<=0)&~np.isin(T,list('IW'))[cis,cjs]); shore[f'lake{zz}']=nd.gaussian_filter(nd.distance_transform_edt(~land)*res,1.).astype('f4')
    if hc: shore['pool']=np.maximum(dh-.045,0).astype('f4')
    # hot springs: a natural pocket among unmatched stones, rounded by the water
    HV=[];HF=[];hn=0
    if hc:
        q=np.random.default_rng(L.get('seed',7)*5+1)
        def stone(x,y,z,r):      # one stone, broken once or twice and then worn: its own mesh, so stones touch but never fuse
            nonlocal hn
            n=int(np.clip(r*2.5/.0075,22,64)); c=np.linspace(-1.28,1.28,n,dtype='f4'); A,B,C=np.meshgrid(c,c,c,indexing='ij'); wr=q.uniform(.03,.10)
            s=np.sqrt(A*A+B*B+C*C)-1
            for k in range(int(q.integers(5,11))):
                nn=q.normal(0,1,3); nn/=np.linalg.norm(nn); s=-smin(-s,-(A*nn[0]+B*nn[1]+C*nn[2]-q.uniform(.48,.86)).astype('f4'),wr*2.2)
            s=s+.055*vnoise(s.shape,[3.1]*3,q)+.028*vnoise(s.shape,[7]*3,q)+.012*vnoise(s.shape,[15]*3,q)
            a,b,_,_=marching_cubes(s,0,spacing=(c[1]-c[0],)*3,gradient_direction='ascent'); a=(a-1.28)*r*np.array([1,q.uniform(.6,1.),q.uniform(.5,.85)]); an,ti,tj=q.uniform(0,6.28),q.normal(0,.28),q.normal(0,.28)
            for (u_,w_,t_) in ((1,2,ti),(0,2,tj),(0,1,an)):
                cu,su=np.cos(t_),np.sin(t_); a_u=a[:,u_]*cu-a[:,w_]*su; a[:,w_]=a[:,u_]*su+a[:,w_]*cu; a[:,u_]=a_u
            HV.append(a+np.array([x,y,z])); HF.append(b+hn); hn+=len(a)
        for (i,j) in hc:
            hh=h[i,j]
            for dx,dy in ((1,0),(0,1),(-1,0),(0,-1)):
                if (i+dx,j+dy) in hc: continue
                u=q.uniform(-.08,.06)
                while u<1.03:
                    w_=q.random(); r=q.uniform(.17,.25) if w_<.20 else q.uniform(.10,.165) if w_<.62 else q.uniform(.045,.095); u+=r*.80
                    nt=T[i+dx,j+dy] if 0<=i+dx<W and 0<=j+dy<H else 'S'; r=min(r,.15) if nt=='W' else r; off=min(.515+q.uniform(-.05,.05)-.10*abs(2*u-1)**3,(.53 if nt=='W' else .56 if nt=='I' else .60)-.72*r); x=i+.5+(dx*off if dx else u-.5); y=j+.5+(dy*off if dy else u-.5); top_=hh+q.uniform(-.06,.05)+(.015 if nt!='S' else 0); stone(x,y,top_-r*.52,r)
                    if nt=='S' and q.random()<.45: r2=q.uniform(.04,.09); stone(x+dx*(r*.6+.05)+q.normal(0,.03),y+dy*(r*.6+.05)+q.normal(0,.03),hh+q.uniform(-.03,.03)-r2*.3,r2)      # a second row, half in the bank
                    if q.random()<.75: r2=q.uniform(.06,.17); stone(x-dx*(r*.7+r2*.5)+q.normal(0,.04),y-dy*(r*.7+r2*.5)+q.normal(0,.04),hh-q.uniform(.10,.24)-r2*.4,r2)      # and some have slid in
                    u+=r*.72*q.uniform(.85,1.25)
            for k in range(14): stone(i+q.random(),j+q.random(),hh-q.uniform(.38,.50),q.uniform(.06,.16))
    HV=np.concatenate(HV) if HV else np.zeros((0,3)); HF=np.concatenate(HF) if HF else np.zeros((0,3),int)
    # outer terrain, tensor grid
    def ax(n,A_):
        c=np.linspace(A_[0],A_[-1],int((A_[-1]-A_[0])/.12)+1); g=[]; s=.12; p=0
        while p<90: s*=1.045; p+=s; g.append(p)
        g=np.array(g); return np.concatenate([(c[0]-g)[::-1],c,c[-1]+g])
    ox,oy=ax(W,X),ax(H,Y); OX,OY=np.meshgrid(ox,oy,indexing='ij'); OZ=env_height(OX,OY,W,H,hb,L,np.random.default_rng(L.get('seed',7)+1),far=True)
    e2=res*1.5; keep=lambda x0,x1,y0,y1:True
    # inner sheet ends exactly on the ring where the outer one starts
    idx=np.arange(OX.size).reshape(OX.shape); q=np.stack([idx[:-1,:-1],idx[1:,:-1],idx[1:,1:],idx[:-1,1:]],-1).reshape(-1,4)
    cx=OX.ravel()[q].mean(1); cy=OY.ravel()[q].mean(1); q=q[~((cx>X[0])&(cx<X[-1])&(cy>Y[0])&(cy<Y[-1]))]
    np.savez(out,hv=HV.astype('f4'),hf=np.asarray(HF)[:, ::-1].astype('i4'),rn=np.array([r[0] for r in RK]),rm=np.array([r[1] for r in RK]).reshape(-1,3,3),rt=np.array([r[2] for r in RK]).reshape(-1,3),shx=np.array([x0,y0,res]),**shore,sv=v.astype('f4'),sf=f[:, ::-1].astype('i4'),ov=np.stack([OX,OY,OZ],-1).reshape(-1,3).astype('f4'),of=q.astype('i4'))
if __name__=='__main__': main(sys.argv[1],sys.argv[2],float(sys.argv[3]) if len(sys.argv)>3 else .035)
