"""Blender: level json + geometry npz -> path-traced plate passes.
 blender -b --factory-startup -P scene.py -- level.json geo.npz outdir [--res 1280x800] [--spp 48] [--passes sky,sun,fire,env] [--preview]"""
import bpy,sys,os,json,math,numpy as np,argparse
from mathutils import Vector,Matrix
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
R=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')); TOOLS=os.environ.get('GAME_TOOLS') or R+'/../game-tools'; A=TOOLS+'/polyhaven'
ap=argparse.ArgumentParser(); ap.add_argument('level'); ap.add_argument('geo'); ap.add_argument('out'); ap.add_argument('--res',default='1280x800'); ap.add_argument('--spp',type=int,default=48); ap.add_argument('--passes',default='sky,sun'); ap.add_argument('--ice',action='store_true'); ap.add_argument('--nodof',action='store_true'); ap.add_argument('--notrees',action='store_true'); ap.add_argument('--top',default='')
a=ap.parse_args(sys.argv[sys.argv.index('--')+1:]); os.makedirs(a.out,exist_ok=True)
L=json.load(open(a.level)); rows=[r.split() for r in L['terrain']]; H=len(rows); W=len(rows[0]); T={};h={}
for j,r in enumerate(rows):
    for i,c in enumerate(r): T[i,H-1-j]=c[0]; h[i,H-1-j]=int(c[1:]) if len(c)>1 else -99
rng=np.random.default_rng(L.get('seed',7)+100); LOOK=L.get('look',{})
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; C=sc.collection
def link(o): C.objects.link(o); return o
def mesh(name,v,f,mat,smooth=True):
    me=bpy.data.meshes.new(name); v=np.asarray(v,'f4'); f=np.asarray(f,'i4'); n=f.shape[1]
    me.vertices.add(len(v)); me.vertices.foreach_set('co',v.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index',f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start',np.arange(0,f.size,n,dtype='i4')); me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth',np.full(len(f),smooth)); 
    if mat: me.materials.append(mat)
    return link(bpy.data.objects.new(name,me))
# ---------- materials
class G:
    def __init__(s,name):
        s.m=bpy.data.materials.new(name); s.m.use_nodes=True; s.t=s.m.node_tree; s.b=s.t.nodes['Principled BSDF']; s.o=s.t.nodes['Material Output']
    def n(s,k,**kw):
        x=s.t.nodes.new(k)
        for a_,v in kw.items():
            if hasattr(x,a_): setattr(x,a_,v)
            else: x.inputs[a_.replace('_',' ')].default_value=v
        return x
    def l(s,a_,b_): s.t.links.new(a_,b_)
    def pos(s): 
        if not hasattr(s,'_p'): s._p=s.n('ShaderNodeNewGeometry')
        return s._p.outputs['Position']
    def noise(s,scale,detail=3,rough=.5,vec=None):
        x=s.n('ShaderNodeTexNoise'); x.inputs['Scale'].default_value=scale; x.inputs['Detail'].default_value=detail; x.inputs['Roughness'].default_value=rough; s.l(vec or s.pos(),x.inputs['Vector']); return x.outputs[0]
    def rng(s,x,a_,b_,c=0,d=1):
        r=s.n('ShaderNodeMapRange'); r.inputs[1].default_value=a_; r.inputs[2].default_value=b_; r.inputs[3].default_value=c; r.inputs[4].default_value=d; s.l(x,r.inputs[0]); return r.outputs[0]
    def math(s,op,x,y):
        m=s.n('ShaderNodeMath'); m.operation=op
        for k,v in enumerate((x,y)):
            if isinstance(v,(int,float)): m.inputs[k].default_value=v
            else: s.l(v,m.inputs[k])
        return m.outputs[0]
    def mix(s,f,x,y):
        m=s.n('ShaderNodeMix'); m.data_type='RGBA'
        for k,v in ((0,f),(6,x),(7,y)):
            if isinstance(v,(int,float,tuple)): m.inputs[k].default_value=v
            else: s.l(v,m.inputs[k])
        return m.outputs[2]
    def bump(s,hh,st,dist,prev=None):
        b=s.n('ShaderNodeBump'); b.inputs['Strength'].default_value=st; b.inputs['Distance'].default_value=dist; s.l(hh,b.inputs['Height'])
        if prev: s.l(prev,b.inputs['Normal'])
        return b.outputs[0]
    def img(s,path,scale,color=True,blend=.25,vec=None):
        x=s.n('ShaderNodeTexImage'); x.image=bpy.data.images.load(path,check_existing=True); x.projection='BOX'; x.projection_blend=blend
        if not color: x.image.colorspace_settings.name='Non-Color'
        m=s.n('ShaderNodeMapping'); m.inputs['Scale'].default_value=(scale,)*3; s.l(vec or s.pos(),m.inputs[0]); s.l(m.outputs[0],x.inputs[0]); return x.outputs[0]
import glob
def tex(n,k): 
    f=[p for p in glob.glob(f'{A}/{n}/textures/*') if f'_{k}_' in p]; return f[0]
def track_map():
    """prints of a passing hare / fox pressed into the drifts: height image over a 26-unit square round the board (0.5 = untouched)"""
    n=2600; S=26.; px=S/n; x0,y0=W/2-S/2,H/2-S/2; m=np.zeros((n,n),'f4'); r=np.random.default_rng(L.get('seed',7)*31+3)
    def stamp(x,y,a,lw,ww,dp=1.):
        R_=int(max(lw,ww)*1.7/px)+2; cx,cy=(x-x0)/px,(y-y0)/px; i0,j0=int(cx)-R_,int(cy)-R_
        if i0<0 or j0<0 or i0+2*R_>=n or j0+2*R_>=n: return
        Y_,X_=np.mgrid[j0:j0+2*R_,i0:i0+2*R_].astype('f4'); dx=(X_-cx)*px; dy=(Y_-cy)*px; u=(dx*math.cos(a)+dy*math.sin(a))/lw; v=(-dx*math.sin(a)+dy*math.cos(a))/ww
        v=v*(1+.35*u); q=np.sqrt(u*u+v*v)+.09*np.sin(np.arctan2(v,u)*3+x*7)+.05*np.sin(np.arctan2(v,u)*7+y*9)
        pit=-dp*(1-np.clip((q-.62)/.42,0,1)**2*(3-2*np.clip((q-.62)/.42,0,1))); rim=.20*dp*np.exp(-((q-1.18)/.17)**2)*(.6+.4*np.sin(np.arctan2(v,u)*2+y*5))
        w=m[j0:j0+2*R_,i0:i0+2*R_]; w[:]=np.minimum(w,pit)+np.where(pit>-.05,rim,0)
    for t in LOOK.get('tracks',[]):
        P=np.array([ground(*q) for q in t['uv']],float); 
        Q=[Vector((*p,0)) for p in P]; Q=[Q[0]*2-Q[1]]+Q+[Q[-1]*2-Q[-2]]; pts=[]
        for i in range(1,len(Q)-2):
            for q in range(60):
                s_=q/60; a_,b_,c_,d_=Q[i-1],Q[i],Q[i+1],Q[i+2]; pts.append(.5*((2*b_)+(c_-a_)*s_+(2*a_-5*b_+4*c_-d_)*s_*s_+(3*b_-a_-3*c_+d_)*s_**3))
        pts=np.array([p[:2] for p in pts]); dl=np.r_[0,np.cumsum(np.hypot(*np.diff(pts,axis=0).T))]; at=lambda q:(np.interp(q,dl,pts[:,0]),np.interp(q,dl,pts[:,1])); q=.2; side=1
        while q<dl[-1]-.2:
            x,y=at(q); x2,y2=at(q+.1); a=math.atan2(y2-y,x2-x); c,s_=math.cos(a),math.sin(a); pt=lambda f,l:(x+c*f-s_*l,y+s_*f+c*l)
            if t['kind']=='hare':
                j=lambda k:r.normal(0,k)
                for l in (-.105,.105): stamp(*pt(.16+j(.03),l+j(.012)),a+j(.12)+l*.8,.135,.058,1.)
                stamp(*pt(-.20+j(.02),.035+j(.01)),a+j(.1),.062,.046,.85); stamp(*pt(-.36+j(.03),-.03+j(.01)),a+j(.1),.062,.046,.85); q+=1.05+abs(r.normal(0,.22))
            else:
                ph=t.setdefault('_p',float(r.uniform(0,6.28))); fill=.5+.5*math.sin(q*.83+ph)+.35*math.sin(q*2.1+ph*2)      # wind has filled one stretch and spared the next; the pace is never even
                dp=min(max(1.02-.62*max(fill-.35,0),.0),1.)*r.uniform(.72,1.05)
                if dp>.22: stamp(*pt(0,side*.040+r.normal(0,.016)),a+r.normal(0,.16),.068*r.uniform(.88,1.16),.052*r.uniform(.88,1.12),dp)
                if dp>.5 and r.random()<.35: stamp(*pt(-.085,side*.040),a,.060,.016,.32*dp)      # a dragged toe
                side=-side; q+=.315+.045*math.sin(q*1.3+ph)+r.normal(0,.035)
    if not m.any(): return None
    im=bpy.data.images.new('tracks',n,n,float_buffer=True,is_data=True); b_=np.ones((n,n,4),'f4'); b_[...,:3]=(m*.5+.5)[...,None]; im.pixels.foreach_set(b_.ravel()); im.update(); im.pack(); return im,x0,y0,S
def snow_material():
    g=G('snow'); b=g.b; b.inputs['Base Color'].default_value=(.90,.925,.95,1); b.inputs['Roughness'].default_value=.6
    b.inputs['Subsurface Weight'].default_value=1; b.inputs['Subsurface Radius'].default_value=(.88,.95,1.); b.inputs['Subsurface Scale'].default_value=.035; b.inputs['Specular IOR Level'].default_value=.25
    if 'I' in T.values(): # the bank goes on below the lake ice as dark, silted ground, not as a white wall
        ge=g.n('ShaderNodeNewGeometry'); xz=g.n('ShaderNodeSeparateXYZ'); g.l(ge.outputs['Position'],xz.inputs[0]); dz=g.math('ADD',xz.outputs[2],g.math('MULTIPLY',g.math('SUBTRACT',g.noise(3.,4,.6),.5),.16)); ox=g.math('SUBTRACT',g.math('ABSOLUTE',g.math('SUBTRACT',xz.outputs[0],W/2),0),W/2); oy=g.math('SUBTRACT',g.math('ABSOLUTE',g.math('SUBTRACT',xz.outputs[1],H/2),0),H/2)
        near=g.rng(g.math('MAXIMUM',ox,oy),.42,.22); up_=g.n('ShaderNodeSeparateXYZ'); g.l(ge.outputs['Normal'],up_.inputs[0]); near=g.math('MULTIPLY',near,g.rng(up_.outputs[2],.75,.45)) # only the bank's own steep wall, never the open snowfield
        g.l(g.mix(g.math('MULTIPLY',near,g.rng(dz,-.14,-.30)),(.90,.925,.95,1),g.mix(g.rng(g.noise(2.2,5,.65),.35,.68),(.035,.050,.058,1),(.13,.15,.15,1))),b.inputs['Base Color'])
    d=g.img(tex('snow_02','disp'),.42,False)
    wr=g.n('ShaderNodeMapping'); wr.vector_type='TEXTURE'; _wr=np.random.default_rng(L.get('seed',7)*3+4).uniform(0,6.28); wr.inputs['Rotation'].default_value=(0,0,_wr); wr.inputs['Scale'].default_value=(.16,.75,1); g.l(g.pos(),wr.inputs[0]); n0=g.bump(g.math('MULTIPLY',g.noise(1.,4,.55,wr.outputs[0]),g.rng(g.noise(.38,2,.5),.42,.64)),.35,.055); ge0=g.n('ShaderNodeNewGeometry'); x0=g.n('ShaderNodeSeparateXYZ'); g.l(ge0.outputs['Position'],x0.inputs[0]); off=g.rng(g.math('MAXIMUM',g.math('SUBTRACT',g.math('ABSOLUTE',g.math('SUBTRACT',x0.outputs[0],W/2),0),W/2),g.math('SUBTRACT',g.math('ABSOLUTE',g.math('SUBTRACT',x0.outputs[1],H/2),0),H/2)),.10,.55); wr2=g.n('ShaderNodeMapping'); wr2.vector_type='TEXTURE'; wr2.inputs['Rotation'].default_value=(0,0,_wr+.12); wr2.inputs['Scale'].default_value=(.52,1.5,1); g.l(g.pos(),wr2.inputs[0]); st_=g.noise(1.,6,.56,wr2.outputs[0]); stp=g.math('MULTIPLY',g.math('ADD',g.rng(st_,.485,.525),g.math('MULTIPLY',g.rng(st_,.575,.60),.6)),g.math('MULTIPLY',off,g.rng(g.noise(.31,2,.5),.44,.60)))      # a thin wind crust, broken off in low steps
    n0=g.bump(stp,.75,.030,n0); n1=g.bump(d,.17,.05,n0); mk=g.rng(g.noise(.7,3,.6),.38,.62,.35,1); n2=g.bump(g.math('MULTIPLY',g.noise(30,5,.70),mk),.12,.010,n1); n3=g.bump(g.math('MULTIPLY',g.noise(230,3,.75),mk),.30,.0032,n2)
    global SNOWG; SNOWG=(g,b,n3)
    g.l(n3,b.inputs['Normal'])
    return g.m
def stone_material():
    g=G('stone'); b=g.b; oi=g.n('ShaderNodeObjectInfo'); va=g.n('ShaderNodeVectorMath'); va.operation='ADD'; sm=g.n('ShaderNodeVectorMath'); sm.operation='SCALE'; sm.inputs['Scale'].default_value=17; g.l(oi.outputs['Random'],sm.inputs[0]); g.l(g.pos(),va.inputs[0]); g.l(sm.outputs[0],va.inputs[1]); P=va.outputs[0]
    c=g.img(tex('seaside_rock','diff'),.75,True,.3,P); c2=g.img(tex('rock_face_03','diff'),.75,True,.3,P)
    hs=g.n('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value=.42; hs.inputs['Value'].default_value=1.0; m=g.mix(g.rng(g.noise(1.7,4,vec=P),.42,.6),c,c2); g.l(m,hs.inputs['Color'])
    # frost + snow caught on ledges
    geo=g.n('ShaderNodeNewGeometry'); xy=g.n('ShaderNodeSeparateXYZ'); g.l(geo.outputs['Normal'],xy.inputs[0])
    hgt=g.img(tex('rock_face_03','disp'),.75,False,.3,P)
    fr=g.math('ADD',g.math('ADD',g.math('MULTIPLY',xy.outputs[2],.34),g.math('MULTIPLY',g.noise(4.3,5,.68),1.)),g.math('MULTIPLY',hgt,-.22)); f=g.math('MULTIPLY',g.rng(fr,.66,.80),g.rng(xy.outputs[2],.45,.8))      # it lodges in some places and blows clear of others
    g.l(g.mix(f,hs.outputs[0],(.82,.86,.90,1)),b.inputs['Base Color']); b.inputs['Roughness'].default_value=.8
    
    b1=g.n('ShaderNodeBump'); b1.inputs['Distance'].default_value=.09; g.l(hgt,b1.inputs['Height']); g.l(g.rng(f,0,.8,1.,.12),b1.inputs['Strength'])   # snow lying on the rock hides its relief
    g.l(g.bump(g.noise(60,3),.25,.006,b1.outputs[0]),b.inputs['Normal']); return g.m
def water_material():
    # black open water: quick loss of light with depth, clean Fresnel mirror, and a rim of skim ice and slush
    g=G('water'); tr=g.n('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value=(.07,.19,.21,1); gl=g.n('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value=.02; fr=g.n('ShaderNodeFresnel'); fr.inputs['IOR'].default_value=1.40
    nb_=g.bump(g.noise(7.,3,.5),.10,.012,g.bump(g.noise(1.6,2,.4),.16,.05)); gl.inputs['Roughness'].default_value=.05; g.l(nb_,gl.inputs['Normal']); g.l(nb_,fr.inputs['Normal']); m=g.n('ShaderNodeMixShader'); g.l(fr.outputs[0],m.inputs[0]); g.l(tr.outputs[0],m.inputs[1]); g.l(gl.outputs[0],m.inputs[2])
    at=g.n('ShaderNodeAttribute'); at.attribute_name='edge'; e=at.outputs['Fac']; n1=g.noise(3.2,5,.58); n2=g.noise(17,4,.7)
    vo=g.n('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value=4.2; vo.inputs['Randomness'].default_value=1; wv=g.n('ShaderNodeVectorMath'); wv.operation='ADD'; wn_=g.n('ShaderNodeTexNoise'); wn_.inputs['Scale'].default_value=3.; wn_.inputs['Detail'].default_value=3; ws=g.n('ShaderNodeVectorMath'); ws.operation='SCALE'; ws.inputs['Scale'].default_value=.38; g.l(g.pos(),wn_.inputs['Vector']); g.l(wn_.outputs['Color'],ws.inputs[0]); g.l(g.pos(),wv.inputs[0]); g.l(ws.outputs[0],wv.inputs[1]); g.l(wv.outputs[0],vo.inputs['Vector'])
    ve=g.n('ShaderNodeTexVoronoi'); ve.feature='DISTANCE_TO_EDGE'; ve.inputs['Scale'].default_value=5.5; g.l(wv.outputs[0],ve.inputs['Vector'])
    R_=g.rng(g.noise(.95,2,.5),.42,.62,.10,1.45); e=g.math('DIVIDE',e,R_); cell=g.math('MULTIPLY',g.math('SUBTRACT',vo.outputs['Color'],.5),.085)
    w=g.math('ADD',g.math('ADD',e,cell),g.math('MULTIPLY',g.math('SUBTRACT',n1,.5),-.30)); seam=g.rng(ve.outputs[0],.012,.045)
    skim=g.math('MULTIPLY',g.rng(w,.215,.135,0,.80),g.rng(ve.outputs[0],.0,.02,.88,1)); slush=g.math('MULTIPLY',g.rng(g.math('ADD',w,g.math('MULTIPLY',g.math('SUBTRACT',n2,.5),.09)),.125,.030,0,.95),g.math('ADD',g.math('MULTIPLY',seam,.14),.86))
    sk=g.n('ShaderNodeBsdfDiffuse'); sk.inputs[0].default_value=(.44,.56,.60,1); m2=g.n('ShaderNodeMixShader'); g.l(g.math('MULTIPLY',skim,g.rng(n2,.30,.70,.70,1)),m2.inputs[0]); g.l(m.outputs[0],m2.inputs[1]); g.l(sk.outputs[0],m2.inputs[2])
    sn=g.n('ShaderNodeBsdfDiffuse'); sn.inputs[0].default_value=(.80,.86,.90,1); g.l(g.bump(n1,.5,.05,g.bump(n2,.22,.012)),sn.inputs['Normal']); m3=g.n('ShaderNodeMixShader'); fl=g.rng(g.math('ADD',g.noise(1.3,7,.75),g.math('MULTIPLY',n2,.2)),.82,.86); g.l(g.math('MAXIMUM',slush,g.math('MULTIPLY',fl,.7)),m3.inputs[0]); g.l(m2.outputs[0],m3.inputs[1]); g.l(sn.outputs[0],m3.inputs[2]); g.l(m3.outputs[0],g.o.inputs[0]); return g.m
def water_mesh(cs,z,mat):
    q=20; V=[];E=[];ix={};F=[]; M_=Z[f'shore{int(round(z+.13))}']; x0,y0,rs=Z['shx']; cs_=set(cs); pad={(i+dx,j+dy) for (i,j) in cs for dx in (-1,0,1) for dy in (-1,0,1)}; pad={c for c in pad if c not in T}
    def d(x,y):
        u,v=(x-x0)/rs,(y-y0)/rs; i,j=int(u),int(v); u-=i; v-=j; return (M_[i,j]*(1-u)+M_[i+1,j]*u)*(1-v)+(M_[i,j+1]*(1-u)+M_[i+1,j+1]*u)*v
    # a small hole keeps a thinner rim of ice, so that it still reads as open water
    kf={}
    for c in cs_:
        if c in kf: continue
        comp=[c]; seen={c}
        for (i,j) in comp:
            for e in ((i+1,j),(i-1,j),(i,j+1),(i,j-1)):
                if e in cs_ and e not in seen: seen.add(e); comp.append(e)
        md=max(d(i+u/8,j+v/8) for (i,j) in comp for u in range(1,8) for v in range(1,8)); kk=min(4,1.05/max(md,.05)) if md<.62 else 1
        for e in comp: kf[e]=kk
    lip={(i+dx,j+dy) for (i,j) in cs for dx in (-1,0,1) for dy in (-1,0,1)}; lip={c for c in lip if T.get(c) in ('S','G','R') and h[c]>=round(z+.13)}      # the water runs in under stone and snow, or a black slit opens where they stand back from their cell
    pad=pad|lip
    for c in pad: kf[c]=max([kf[e] for e in kf if e in cs_ and abs(e[0]-c[0])<2 and abs(e[1]-c[1])<2] or [1])
    for (i,j) in cs_|pad:
        for a_ in range(q):
            for b_ in range(q):
                x,y=i+(a_+.5)/q,j+(b_+.5)/q
                if (i,j) in lip:
                    if min(max(e[0]-x,x-e[0]-1,e[1]-y,y-e[1]-1) for e in cs_)>.20: continue
                elif (i,j) not in cs_ and max(-x,x-W,-y,y-H)>.42: continue
                f=[]
                for u,v in ((0,0),(1,0),(1,1),(0,1)):
                    k=(i*q+a_+u,j*q+b_+v)
                    if k not in ix: ix[k]=len(V); V.append((k[0]/q,k[1]/q,z)); E.append(d(k[0]/q,k[1]/q)*kf[i,j])
                    f.append(ix[k])
                F.append(f)
    o=mesh('water',V,F,mat); at=o.data.attributes.new('edge','FLOAT','POINT'); at.data.foreach_set('value',np.array(E,'f4'))
def lakeice_material():
    # clear sheet: straight-through transmission (so the sky lights the cracks below) under a Fresnel gloss, with scoured snow on top
    g=G('lakeice'); tr=g.n('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value=(.80,.93,.94,1); gl=g.n('ShaderNodeBsdfAnisotropic') if False else g.n('ShaderNodeBsdfGlossy'); fr=g.n('ShaderNodeFresnel'); fr.inputs['IOR'].default_value=1.31
    q_=np.random.default_rng(L.get('seed',7)*41+6); own=g.n('ShaderNodeMapping'); own.inputs['Location'].default_value=(q_.uniform(-60,60),q_.uniform(-60,60),0); own.inputs['Rotation'].default_value=(0,0,q_.uniform(0,6.28)); own.inputs['Scale'].default_value=(q_.uniform(.8,1.25),)*3; g.l(g.pos(),own.inputs[0]); g._p=type('P',(),{'outputs':{'Position':own.outputs[0]}})()
    w=g.noise(1.1,5,.62); fine=g.noise(19,5,.6); g.l(g.rng(w,.35,.7,.13,.30),gl.inputs['Roughness']); nb_=g.bump(fine,.16,.005,g.bump(g.noise(3.1,3),.25,.03)); g.l(nb_,gl.inputs['Normal']); g.l(nb_,fr.inputs['Normal'])
    m1=g.n('ShaderNodeMixShader'); g.l(fr.outputs[0],m1.inputs[0]); g.l(tr.outputs[0],m1.inputs[1]); g.l(gl.outputs[0],m1.inputs[2])
    # milky scuffs + thin drifted snow
    wm=g.n('ShaderNodeMapping'); wm.vector_type='TEXTURE'; wm.inputs['Rotation'].default_value=(0,0,q_.uniform(0,3.14)); wm.inputs['Scale'].default_value=(q_.uniform(1.5,2.6),1,1); g.l(g.pos(),wm.inputs[0]); wv=wm.outputs[0]
    n=g.math('ADD',g.noise(2.7,6,.60,wv),g.math('MULTIPLY',g.noise(11,4,.7,wv),.20)); win=g.rng(g.noise(.55,4,.6),.36,.60,.18,1.); frost=g.math('MULTIPLY',g.rng(g.noise(2.7,7,.72),.25,.75,.18,.46),win); d=g.math('MAXIMUM',g.math('MULTIPLY',g.rng(n,.585,.720),.66),frost)
    ds=g.n('ShaderNodeVectorMath'); ds.operation='ADD'; nz_=g.n('ShaderNodeTexNoise'); nz_.inputs['Scale'].default_value=1.7; nz_.inputs['Detail'].default_value=5; g.l(g.pos(),nz_.inputs['Vector']); sc_=g.n('ShaderNodeVectorMath'); sc_.operation='SCALE'; sc_.inputs['Scale'].default_value=.55; g.l(nz_.outputs[1],sc_.inputs[0]); g.l(g.pos(),ds.inputs[0]); g.l(sc_.outputs[0],ds.inputs[1])
    vo=g.n('ShaderNodeTexVoronoi'); vo.feature='DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value=q_.uniform(.42,.60); g.l(ds.outputs[0],vo.inputs['Vector']); ln=g.math('MULTIPLY',g.rng(vo.outputs[0],.0085,.0025),g.rng(g.noise(1.3,4,.6),.40,.56,.10,.95)); d=g.math('MAXIMUM',d,ln)
    sn=g.n('ShaderNodeBsdfDiffuse'); SNC=g.mix(g.rng(n,.52,.66),(.62,.80,.86,1),(.88,.92,.95,1)); g.l(SNC,sn.inputs[0]); at=g.n('ShaderNodeAttribute'); at.attribute_name='edge'; e_=g.math('ADD',at.outputs['Fac'],g.math('ADD',g.math('MULTIPLY',g.math('SUBTRACT',g.noise(3.4,5,.66),.5),-.42),g.math('MULTIPLY',g.math('SUBTRACT',g.noise(23,4,.7),.5),-.14))); shr=g.rng(e_,.135,.015); d=g.math('MAXIMUM',d,shr); g.l(g.mix(shr,SNC,(.90,.925,.95,1)),sn.inputs[0])
    mx=g.n('ShaderNodeMixShader'); g.l(d,mx.inputs[0]); g.l(m1.outputs[0],mx.inputs[1]); g.l(sn.outputs[0],mx.inputs[2]); g.l(mx.outputs[0],g.o.inputs[0]); return g.m
def crack_material():
    g=G('crack'); t=g.n('ShaderNodeBsdfTranslucent'); d=g.n('ShaderNodeBsdfDiffuse'); 
    for x in (t,d): x.inputs[0].default_value=(.86,.95,.96,1)
    m=g.n('ShaderNodeMixShader'); m.inputs[0].default_value=.5; g.l(t.outputs[0],m.inputs[1]); g.l(d.outputs[0],m.inputs[2]); tr=g.n('ShaderNodeBsdfTransparent'); m2=g.n('ShaderNodeMixShader')
    uv=g.n('ShaderNodeAttribute'); uv.attribute_name='dep'; f=g.math('MULTIPLY',g.rng(g.noise(5,6,.7),.30,.55),uv.outputs['Fac']); g.l(f,m2.inputs[0]); g.l(tr.outputs[0],m2.inputs[1]); g.l(m.outputs[0],m2.inputs[2]); g.l(m2.outputs[0],g.o.inputs[0]); return g.m
def deep_material(c1,c2,s=.8):
    g=G('deep'); g.l(g.mix(g.rng(g.noise(s,5,.6),.4,.7),c1,c2),g.b.inputs['Base Color']); g.b.inputs['Roughness'].default_value=1; g.b.inputs['Specular IOR Level'].default_value=0; return g.m
def slab_material():
    g=G('slab'); b=g.b; b.inputs['Base Color'].default_value=(.50,.80,.83,1); b.inputs['Roughness'].default_value=.28; b.inputs['Subsurface Weight'].default_value=1; b.inputs['Subsurface Radius'].default_value=(.7,.95,1.); b.inputs['Subsurface Scale'].default_value=.12; b.inputs['IOR'].default_value=1.31
    sx=g.n('ShaderNodeMapping'); sx.inputs['Scale'].default_value=(1,1,5); g.l(g.pos(),sx.inputs[0]); n=g.noise(4,6,.65,sx.outputs[0]); geo=g.n('ShaderNodeNewGeometry'); xy=g.n('ShaderNodeSeparateXYZ'); g.l(geo.outputs['Position'],xy.inputs[0]); dk=g.rng(g.math('ADD',xy.outputs[2],g.math('MULTIPLY',g.math('SUBTRACT',g.noise(2.3,5,.65),.5),.34)),-.62,-.16)   # daylight dies quickly under water
    g.l(g.mix(dk,(.004,.016,.020,1),g.mix(g.rng(n,.4,.68),(.30,.62,.66,1),(.86,.95,.96,1))),b.inputs['Base Color'])
    # above the waterline the shelf wears the same snow as everything round it
    lk=b.inputs['Base Color'].links[0].from_socket; wl=g.rng(g.math('ADD',xy.outputs[2],g.math('MULTIPLY',g.math('SUBTRACT',g.noise(7.,4,.6),.5),.07)),-.125,-.085); g.l(g.mix(wl,lk,(.90,.925,.95,1)),b.inputs['Base Color']); g.l(g.math('ADD',g.math('MULTIPLY',wl,.32),.28),b.inputs['Roughness']); g.l(g.bump(n,.5,.03),b.inputs['Normal']); return g.m
SNOW=snow_material(); STONE=stone_material(); SLAB=slab_material()
# ---------- geometry
Z=np.load(a.geo); 
qf=Z['of']; tri=np.concatenate([qf[:,[0,1,2]],qf[:,[0,2,3]]])+len(Z['sv']); mesh('snow',np.concatenate([Z['sv'],Z['ov']]),np.concatenate([Z['sf'],tri]),SNOW)
def scan_material(n):
    # the scan's own skin, pulled toward the grey of the board's stone, with rime where it faces the sky
    g=G('scan_'+n); b=g.b; x=lambda k,c: (lambda t:(setattr(t,'image',bpy.data.images.load(tex(n,k),check_existing=True)),None if c else setattr(t.image.colorspace_settings,'name','Non-Color'),t)[2])(g.n('ShaderNodeTexImage'))
    col=x('diff',1); hs=g.n('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value=.34; hs.inputs['Value'].default_value={'rock_07':1.25,'rock_09':1.2,'stone_01':.85}.get(n,1.); g.l(col.outputs[0],hs.inputs['Color'])
    geo=g.n('ShaderNodeNewGeometry'); xy=g.n('ShaderNodeSeparateXYZ'); g.l(geo.outputs['Normal'],xy.inputs[0]); f=g.math('MULTIPLY',g.rng(g.math('ADD',g.math('MULTIPLY',xy.outputs[2],.5),g.noise(6.,6,.72)),.80,.93),g.rng(xy.outputs[2],.30,.62))
    g.l(g.mix(f,g.mix(.35,hs.outputs[0],(.16,.17,.18,1)),(.82,.86,.90,1)),b.inputs['Base Color']); b.inputs['Roughness'].default_value=.82
    nm=g.n('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value=1.; g.l(x('nor_gl',0).outputs[0],nm.inputs['Color']); g.l(nm.outputs[0],b.inputs['Normal']); return g.m
SC=np.load(TOOLS+'/models/scans.npz')
for k_,(n_,M_,t_) in enumerate(zip(Z['rn'],Z['rm'],Z['rt'])):
    n_=str(n_); o_=mesh('scan%d'%k_,SC[n_+'_v']@M_.T+t_,SC[n_+'_f'],scan_material(n_)); u_=o_.data.uv_layers.new(name='UVMap'); u_.data.foreach_set('uv',SC[n_+'_uv'].ravel())
def block(cx,cy,cz,sx,sy,sz,mat,n=26,r=.05,amp=.03,seed=0,chip=0):
    rr=np.random.default_rng(seed); u=np.linspace(-1,1,n); V=[];F=[]; k=0
    ph=rr.uniform(0,9,(6,4)); fr=rr.normal(0,1,(6,3))*np.array([2.2,3.1,4.7,6.3,9.1,13.])[:,None]
    for ax in range(3):
        for s in (-1,1):
            a1,b1=np.meshgrid(u,u,indexing='ij'); p=np.zeros((n,n,3)); p[...,ax]=s; p[...,(ax+1)%3]=a1; p[...,(ax+2)%3]=b1
            V.append(p.reshape(-1,3)); i=np.arange(n*n).reshape(n,n); q=np.stack([i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]],-1).reshape(-1,4)
            F.append((q if s>0 else q[:,::-1])+k); k+=n*n
    V=np.concatenate(V)*np.array([sx,sy,sz])/2; half=np.array([sx,sy,sz])/2; inn=np.clip(V,-(half-r),half-r); d=V-inn; l=np.linalg.norm(d,axis=1,keepdims=True); nn=d/np.maximum(l,1e-6); V=inn+nn*np.minimum(l,r)
    t=sum(np.sin(V@fr[m]+ph[m,0]+1.7*np.sin(V@fr[(m+1)%6][::-1]*.7+ph[m,1]))/(1+m*.8) for m in range(6)); V=V+nn*(t[:,None]*amp*.45)
    if chip: # knocked-off arrises: pull points near edges inward where a coarse noise is high
        e=np.sort(half-np.abs(V),axis=1)[:,1]; c=sum(np.sin(V@(fr[m]*.95)+ph[m,2]+1.3*np.sin(V@fr[(m+2)%6]*.6)) for m in range(5))/2.6; V=V-V/np.linalg.norm(V,axis=1,keepdims=True)*(np.clip(c-.05,0,.8)**1.3*np.exp(-np.maximum(e,0)/.075)*chip)[:,None]
    V=V+np.array([cx,cy,cz])
    return mesh('block',V,np.concatenate(F),mat)
def eff(i,j): 
    if (i,j) not in T: return None
    return h[i,j]+1 if T[i,j]=='W' else h[i,j]
_di=bpy.data.images.load(tex('rock_face_03','disp')); _w,_h=_di.size; _q=np.empty(_w*_h*4,'f4'); _di.pixels.foreach_get(_q); RELIEF=_q.reshape(_h,_w,4)[::4,::4,0]; RELIEF=(RELIEF-RELIEF.mean())/max(RELIEF.std(),1e-6); del _q
def stoneblock(x0_,y0_,z0_,x1_,y1_,z1_,seed,topmost):
    """one quarried stone: worn arrises, a few broken corners, and the relief of a real rock face pushed into its sides"""
    rr=np.random.default_rng(seed); S_=np.array([x1_-x0_,y1_-y0_,z1_-z0_]); hf=S_/2; V=[];F=[];A_=[]; k=0
    for ax in range(3):
        for s_ in (-1,1):
            na,nb_=[int(np.clip(S_[(ax+q)%3]*64,20,150)) for q in (1,2)]; a1,b1=np.meshgrid(np.linspace(-1,1,na),np.linspace(-1,1,nb_),indexing='ij'); p=np.zeros((na,nb_,3)); p[...,ax]=s_; p[...,(ax+1)%3]=a1; p[...,(ax+2)%3]=b1
            V.append(p.reshape(-1,3)*hf); A_.append(np.full(na*nb_,ax)); i_=np.arange(na*nb_).reshape(na,nb_); q=np.stack([i_[:-1,:-1],i_[1:,:-1],i_[1:,1:],i_[:-1,1:]],-1).reshape(-1,4); F.append((q if s_>0 else q[:,::-1])+k); k+=na*nb_
    V=np.concatenate(V); r=.05; inn=np.clip(V,-(hf-r),hf-r); d=V-inn; l=np.linalg.norm(d,axis=1,keepdims=True); nn=d/np.maximum(l,1e-6); V=inn+nn*np.minimum(l,r)
    # fractures: planes that take off a corner or an arris
    for c_ in range(int(rr.integers(3,7))):
        n_=np.array([rr.choice([-1,1])*rr.uniform(.35,1),rr.choice([-1,1])*rr.uniform(.35,1),rr.uniform(-1.1,.25 if topmost else .9)]); n_/=np.linalg.norm(n_); lim=np.abs(n_)@hf-rr.uniform(.05,.19); ex=V@n_-lim-.012*np.sin(V@rr.normal(0,14,3)); V=V-n_*np.maximum(ex,0)[:,None]
    # relief, sampled triplanar by the way each point faces, so the arrises stay shut
    of=rr.uniform(0,9,3); H_,W_=RELIEF.shape; w3=np.abs(nn)**4; w3/=w3.sum(1,keepdims=True); rel=0
    for ax in range(3):
        u_=((V[:,(ax+1)%3]+of[0])*.62*W_)%W_; v_=((V[:,(ax+2)%3]+of[1])*.62*H_)%H_; i0=u_.astype(int); j0=v_.astype(int); fu,fv=u_-i0,v_-j0; g_=lambda a_,b_: RELIEF[b_%H_,a_%W_]; rel=rel+w3[:,ax]*((g_(i0,j0)*(1-fu)+g_(i0+1,j0)*fu)*(1-fv)+(g_(i0,j0+1)*(1-fu)+g_(i0+1,j0+1)*fu)*fv)
    fr=rr.normal(0,1,(4,3))*np.array([2.,3.1,4.6,7.])[:,None]; lump=sum(np.sin(V@fr[m]+rr.uniform(0,6.28)+1.4*np.sin(V@fr[(m+1)%4][::-1]*.6))/(1+m) for m in range(4)); V=V+nn*(np.clip(rel,-2.2,1.6)*.021+lump*.016)[:,None]
    if topmost:      # corners weather down first, so they stay below the snow's thin edge
        s_=lambda e0,e1,x:(lambda t:t*t*(3-2*t))(np.clip((x-e0)/(e1-e0),0,1)); ed=hf[:2]-np.abs(V[:,:2]); V[:,2]-=(.075*s_(.32,.02,np.hypot(np.maximum(ed[:,0],0),np.maximum(ed[:,1],0)))+.025*s_(.12,0,ed.min(1)))*s_(hf[2]-.30,hf[2]-.02,V[:,2])
    ti=rr.normal(0,.012,2); V=V+np.stack([V[:,2]*ti[0],V[:,2]*ti[1],0*V[:,0]],-1)+np.array([(x0_+x1_)/2,(y0_+y1_)/2,(z0_+z1_)/2]); return mesh('stone',V,np.concatenate(F),STONE)
sd=0; need={}; qz=np.random.default_rng(L.get('seed',7)*7+3); joint={z:qz.uniform(-.17,.17) for z in range(-3,9)}
for (i,j),t in T.items():
    if t in 'VW': continue
    top=h[i,j]; nb=[eff(i+dx,j+dy) for dx in (-1,0,1) for dy in (-1,0,1) if dx or dy]; low=min([top]+[x for x in nb if x is not None]); wn=any((i+dx,j+dy) in T and T[i+dx,j+dy]=='W' for dx in (-1,0,1) for dy in (-1,0,1))
    if j==0: low=min(low,0)
    for z in range(low,top): need.setdefault((z,z==low,z+1==top),set()).add((i,j))
    if wn and t not in 'IH':
        sd+=1; o=block(i+.5,j+.5,low-(.52 if t=='G' else .56),.995 if t=='G' else .88,.995 if t=='G' else .88,.96 if t=='G' else .88,SLAB,seed=sd+500,amp=.035,r=.09,**(dict(n=48) if t=='G' else {}))
        if t=='G':   # hollow the ice shelf out where the bowl sits, or it fills the bowl like water
            for v in o.data.vertices:
                if math.hypot(v.co.x-i-.5,v.co.y-j-.5)<.375 and v.co.z>low-.30: v.co.z=low-.30
for (z,bot,tp_),cs in sorted(need.items()):
    left=set(cs); od=sorted(cs); qz.shuffle(od)
    for c in od:
        c=tuple(int(q) for q in c)
        if c not in left: continue
        left.discard(c); e=(c[0]+1,c[1]+1); op=[d for d in ((1,0),(0,1)) if (c[0]+d[0],c[1]+d[1]) in left]
        if op and qz.random()<.62:
            d=op[int(qz.integers(len(op)))]; left.discard((c[0]+d[0],c[1]+d[1])); e=(e[0]+d[0],e[1]+d[1])
        sd+=1; g=lambda: .006+qz.uniform(0,.020); stoneblock(c[0]+g(),c[1]+g(),z-(.27 if bot else -joint[z]),e[0]-g(),e[1]-g(),z+1-(.085 if tp_ else .022-joint[z+1]),sd+L.get('seed',7)*13,tp_)
def panel(c,dx,dy,z0,z1): # cut face of the lake ice toward open water
    n,m=24,20; V=[]; i,j=c; rr=np.random.default_rng(i*31+j*7+dx*3+dy); ph=rr.uniform(0,9,4)
    for a_ in range(n+1):
        for b_ in range(m+1):
            u=a_/n; z=z0+(z1-z0)*b_/m; e=.02*math.sin(u*9+ph[0]+z*4)+.012*math.sin(u*23+ph[1]-z*9)+.03*(1-b_/m)**2-(.035*max(0,(b_/m-.9)/.1)**2); x,y=((i+(1 if dx>0 else 0)+dx*e,j+u) if dx else (i+u,j+(1 if dy>0 else 0)+dy*e)); V.append((x,y,z))
    F=[[a_*(m+1)+b_,(a_+1)*(m+1)+b_,(a_+1)*(m+1)+b_+1,a_*(m+1)+b_+1] for a_ in range(n) for b_ in range(m)]; mesh('panel',V,F,SLAB)
for (i,j),t in T.items():
    if t=='I':
        for dx,dy in ((1,0),(0,1),(-1,0),(0,-1)):
            if T.get((i+dx,j+dy))=='W': panel((i,j),dx,dy,h[i,j]-1.1,h[i,j]-.03)
def cellmask_mesh(cells,z,pad,mat,res=.25,name='s'):
    cells=set(cells); v=[];f=[];ix={}
    def vid(x,y):
        if (x,y) not in ix: ix[x,y]=len(v); v.append((x,y,z))
        return ix[x,y]
    big=set(cells)
    if pad:
        for (i,j) in cells: big|={(i+dx,j+dy) for dx in (-1,0,1) for dy in (-1,0,1)}
    for (i,j) in big: f.append([vid(i,j),vid(i+1,j),vid(i+1,j+1),vid(i,j+1)])
    return mesh(name,v,f,mat,False) if f else None
def edge_mesh(cells,z,M_,mat,name,q=20,grow=None):
    x0,y0,rs=Z['shx']; V=[];E=[];F=[]; ix={}
    for (i,j) in cells:
        for a_ in range(q):
            for b_ in range(q):
                f=[]
                for u,v in ((0,0),(1,0),(1,1),(0,1)):
                    k=(i*q+a_+u,j*q+b_+v)
                    if k not in ix: ix[k]=len(V); x,y=k[0]/q,k[1]/q; V.append((x,y,z)); E.append(float(M_[min(max(int(round((x-x0)/rs)),0),M_.shape[0]-1),min(max(int(round((y-y0)/rs)),0),M_.shape[1]-1)]))
                    f.append(ix[k])
                F.append(f)
    o=mesh(name,V,F,mat,False); at=o.data.attributes.new('edge','FLOAT','POINT'); at.data.foreach_set('value',np.array(E,'f4')); return o
lv={}
for c,t in T.items():
    if t=='I': lv.setdefault(('I',h[c]),[]).append(c)
    if t=='W': lv.setdefault(('W',h[c]+1),[]).append(c)
waters=[c for c in T if T[c]=='W']
for (t,z),cs in lv.items():
    if t=='W':
        water_mesh(cs,z-.13,water_material()); 
        cellmask_mesh(cs,z-2.6,True,deep_material((.007,.022,.026,1),(.016,.046,.050,1)),name='wdeep')
    else:
        # solid sheet spanning only non-water neighbours
        cs2=set(cs)
        for (i,j) in cs:
            for dx in (-1,0,1):
                for dy in (-1,0,1):
                    c=(i+dx,j+dy)
                    if c not in waters and T.get(c) not in ('H','G') and T.get((min(max(c[0],0),W-1),min(max(c[1],0),H-1)))!='W': cs2.add(c)      # no loose tongue of ice along the bank of open water
        # beveled lip where the sheet meets open water comes from the slab blocks
        edge_mesh(cs2,z-.03,Z[f'lake{z}'],lakeice_material(),'lakeice')
        cellmask_mesh(cs2,z-.62,True,deep_material((.12,.30,.34,1),(.36,.58,.60,1),.9),name='ideep')
        xs=[c[0] for c in cs]; ys=[c[1] for c in cs]; CM=crack_material(); 
        for k in range(int(4+len(cs)*.9)):
            c=cs[rng.integers(len(cs))]; p=np.array([c[0]+rng.random(),c[1]+rng.random()]); ang=rng.uniform(0,6.28); n=int(rng.integers(14,46)); P=[p]; long_=k<max(2,len(cs)//7)
            if long_: ang=rng.uniform(0,6.28); n=int((W+H)/.09); p=np.array([c[0]+rng.random(),c[1]+rng.random()])-.045*n*np.array([math.cos(ang),math.sin(ang)]); P=[p]
            for s in range(n): ang+=(rng.normal(0,.07) if long_ else rng.normal(0,.13)+(rng.random()<.06)*rng.normal(0,.7)); p=p+.09*np.array([math.cos(ang),math.sin(ang)]); P.append(p)
            P=np.array(P); dep=rng.uniform(.35,.55) if long_ else rng.uniform(.08,.5); tilt=rng.normal(0,.35,2)*dep; m=6; V=[];D=[]
            for s,q in enumerate(P):
                e=min(1,4*min(s,n-s)/n+.05)
                for y in range(m+1): 
                    u=y/m; V.append((q[0]+tilt[0]*u+.02*math.sin(s*.9+u*4),q[1]+tilt[1]*u+.02*math.cos(s*.7+u*3),z-.034-u*dep*e)); D.append((1-u)**1.6*rng.uniform(.75,1))
            F=[[s*(m+1)+y,(s+1)*(m+1)+y,(s+1)*(m+1)+y+1,s*(m+1)+y+1] for s in range(n) for y in range(m)]
            V=np.array(V); ok=np.array([(int(math.floor(x)),int(math.floor(y))) in cs2 for x,y,_ in V]); F=[f for f in F if ok[f].all()]
            if F:
                o=mesh('crack',V,F,CM); at=o.data.attributes.new('dep','FLOAT','POINT'); at.data.foreach_set('value',np.array(D,'f4'))
        BM=deep_material((.80,.90,.92,1),(.65,.82,.85,1),3); BM.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.75
        for k in range(int(len(cs)*1.0)):  # stacks of frozen gas bubbles
            c=cs[rng.integers(len(cs))]; x,y=c[0]+rng.random(),c[1]+rng.random(); r0=rng.uniform(.012,.055)
            for q in range(int(rng.integers(2,8))):
                bpy.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=8,radius=1,location=(x+rng.normal(0,.02),y+rng.normal(0,.02),z-.06-q*rng.uniform(.04,.09))); o=bpy.context.object; o.scale=(r0*rng.uniform(.5,1.2),r0*rng.uniform(.5,1.2),.006); o.data.materials.append(BM)
def iron_material():
    g=G('iron'); b=g.b; b.inputs['Metallic'].default_value=.85; n=g.noise(9,6,.65); g.l(g.mix(g.rng(n,.4,.7),(.030,.027,.026,1),(.095,.052,.030,1)),b.inputs['Base Color']); g.l(g.rng(n,.3,.7,.42,.75),b.inputs['Roughness'])
    geo=g.n('ShaderNodeNewGeometry'); xy=g.n('ShaderNodeSeparateXYZ'); g.l(geo.outputs['Normal'],xy.inputs[0]); f=g.rng(g.math('ADD',g.math('MULTIPLY',xy.outputs[2],.5),g.math('MULTIPLY',g.noise(5,5,.7),.8)),.93,1.02)
    sn=g.n('ShaderNodeBsdfDiffuse'); sn.inputs[0].default_value=(.84,.88,.92,1); mx=g.n('ShaderNodeMixShader'); g.l(g.math('MULTIPLY',f,.8),mx.inputs[0]); g.l(b.outputs[0],mx.inputs[1]); g.l(sn.outputs[0],mx.inputs[2]); g.l(mx.outputs[0],g.o.inputs[0]); g.l(g.bump(g.noise(30,5,.7),.35,.01),b.inputs['Normal']); return g.m
# goal: cast-iron fire bowl set in the snow
for c,t in T.items():
    if t=='G':
        prof=[(.0,-.13),(.16,-.125),(.28,-.09),(.355,-.02),(.385,.055),(.395,.085),(.41,.092),(.43,.088),(.437,.07),(.42,.02),(.36,-.10),(.30,-.25)]; n=96; V=[];F=[]
        for (r,z) in prof:
            for k in range(n): th=k/n*2*math.pi; w=1+.008*math.sin(th*3+1)+.005*math.sin(th*11); V.append((c[0]+.5+r*w*math.cos(th),c[1]+.5+r*w*math.sin(th),h[c]+z+.004*math.sin(th*7+r*30)))
        for p in range(len(prof)-1):
            for k in range(n): F.append([p*n+k,p*n+(k+1)%n,(p+1)*n+(k+1)%n,(p+1)*n+k])
        o=mesh('bowl',V,np.array(F)[:,::-1],iron_material()); s=o.modifiers.new('s','SUBSURF'); s.levels=s.render_levels=2
        # charcoal bed and a small stack of split kindling, waiting for the flame
        ch=G('char'); ch.l(ch.mix(ch.rng(ch.noise(14,5,.7),.45,.75),(.012,.011,.010,1),(.10,.095,.09,1)),ch.b.inputs['Base Color']); ch.b.inputs['Roughness'].default_value=.9; ch.l(ch.bump(ch.noise(22,5,.7),.9,.03),ch.b.inputs['Normal'])
        wd=G('wood'); mp=wd.n('ShaderNodeTexCoord'); m_=wd.n('ShaderNodeMapping'); m_.inputs['Scale'].default_value=(1,9,9); wd.l(mp.outputs['Object'],m_.inputs[0]); q_=wd.noise(5,6,.65,m_.outputs[0]); wd.l(wd.mix(wd.rng(q_,.35,.7),(.10,.060,.034,1),(.34,.23,.14,1)),wd.b.inputs['Base Color']); wd.b.inputs['Roughness'].default_value=.75; wd.l(wd.bump(q_,.7,.02),wd.b.inputs['Normal'])
        for k in range(46):
            th=rng.uniform(0,6.28); r=.30*math.sqrt(rng.random()); block(c[0]+.5+r*math.cos(th),c[1]+.5+r*math.sin(th),h[c]-.085+.05*(r/.3)**2+rng.uniform(0,.03),rng.uniform(.05,.10),rng.uniform(.04,.07),rng.uniform(.03,.05),ch.m,n=8,r=.012,amp=.02,seed=k)
        for k in range(8):
            th=k/8*6.283+rng.normal(0,.12); l=rng.uniform(.30,.40); o=block(0,0,0,l,rng.uniform(.035,.055),rng.uniform(.03,.05),wd.m,n=14,r=.008,amp=.014,seed=k+90); lean=rng.uniform(.55,.75); o.rotation_euler=(rng.uniform(0,3),lean,th); d=.165; o.location=(c[0]+.5+d*math.cos(th),c[1]+.5+d*math.sin(th),h[c]+.045)
# hot spring: a cobbled basin of milky water
hs=[c for c,t in T.items() if t=='H']
if hs:
    g=G('milk'); b=g.b; g.l(g.mix(g.rng(g.noise(1.4,4,.6),.35,.68),(.17,.36,.37,1),(.50,.70,.68,1)),b.inputs['Base Color']); b.inputs['Roughness'].default_value=.06; b.inputs['IOR'].default_value=1.33; b.inputs['Subsurface Weight'].default_value=1; b.inputs['Subsurface Radius'].default_value=(.6,1,.95); b.inputs['Subsurface Scale'].default_value=.10; g.l(g.bump(g.noise(3.2,2,.45),.35,.035),b.inputs['Normal'])
    w=G('wet'); b=w.b; geo=w.n('ShaderNodeNewGeometry'); isl=geo.outputs['Random Per Island']; xy=w.n('ShaderNodeSeparateXYZ'); w.l(geo.outputs['Position'],xy.inputs[0]); xn=w.n('ShaderNodeSeparateXYZ'); w.l(geo.outputs['Normal'],xn.inputs[0])
    va=w.n('ShaderNodeVectorMath'); va.operation='ADD'; sm=w.n('ShaderNodeVectorMath'); sm.operation='SCALE'; sm.inputs['Scale'].default_value=13; w.l(isl,sm.inputs[0]); w.l(w.pos(),va.inputs[0]); w.l(sm.outputs[0],va.inputs[1]); P=va.outputs[0]
    c=w.mix(w.rng(isl,.35,.65),w.img(tex('seaside_rock','diff'),1.1,True,.3,P),w.img(tex('rock_face_03','diff'),1.1,True,.3,P)); hsv=w.n('ShaderNodeHueSaturation'); hsv.inputs['Saturation'].default_value=.45; w.l(w.rng(w.math('FRACT',w.math('MULTIPLY',isl,7.31),0),0,1,.62,1.45),hsv.inputs['Value']); w.l(c,hsv.inputs['Color']); base=hsv.outputs[0]
    wl=h[hs[0]]-.075; zz_=w.math('ADD',xy.outputs[2],w.math('MULTIPLY',w.math('SUBTRACT',w.noise(6,4,.6),.5),.07)); wet=w.rng(zz_,wl+.055,wl+.025); dk=w.n('ShaderNodeHueSaturation'); dk.inputs['Value'].default_value=.36; dk.inputs['Saturation'].default_value=1.25; w.l(base,dk.inputs['Color'])      # a dark wet band above the water, a pale crust just at it
    crust=w.math('MULTIPLY',w.rng(zz_,wl+.030,wl+.005),.42); under=w.mix(crust,w.mix(wet,base,dk.outputs[0]),(.42,.36,.27,1))
    dry=w.math('MULTIPLY',w.math('MULTIPLY',w.rng(w.math('ADD',w.math('MULTIPLY',xn.outputs[2],.34),w.noise(5,5,.68,P)),.80,.92),w.rng(xn.outputs[2],.5,.85)),w.rng(xy.outputs[2],wl+.07,wl+.13)); w.l(w.mix(dry,under,(.82,.86,.90,1)),b.inputs['Base Color'])
    w.l(w.rng(wet,0,1,.78,.22),b.inputs['Roughness']); b.inputs['Specular IOR Level'].default_value=.5; hg=w.img(tex('rock_face_03','disp'),1.1,False,.3,P); w.l(w.bump(w.noise(70,4,.65),.35,.006,w.bump(hg,.8,.045)),b.inputs['Normal'])
    V=[];F=[]
    for (i,j) in hs:
        e=[0 if T.get((i+dx,j+dy)) in ('W','H') else .02 if T.get((i+dx,j+dy))=='I' else .30 for dx,dy in ((-1,0),(1,0),(0,-1),(0,1))]; k=len(V); z=h[i,j]-.075; V+=[(i-e[0],j-e[2],z),(i+1+e[1],j-e[2],z),(i+1+e[1],j+1+e[3],z),(i-e[0],j+1+e[3],z)]; F.append([k,k+1,k+2,k+3])
    at=g.n('ShaderNodeAttribute'); at.attribute_name='edge'; cl=g.rng(g.math('ADD',at.outputs['Fac'],g.math('MULTIPLY',g.math('SUBTRACT',g.noise(3.,4,.6),.5),.30)),.02,.30,.49,0); tr_=g.n('ShaderNodeBsdfTransparent'); tr_.inputs[0].default_value=(.62,.86,.84,1); mx_=g.n('ShaderNodeMixShader'); g.l(cl,mx_.inputs[0]); g.l(g.b.outputs[0],mx_.inputs[1]); g.l(tr_.outputs[0],mx_.inputs[2]); g.l(mx_.outputs[0],g.o.inputs[0])
    # one sheet under all the cells, reaching in beneath the banks so that no edge of it is ever seen
    rc_=[(V[4*k][0],V[4*k][1],V[4*k+2][0],V[4*k+2][1]) for k in range(len(hs))]; q_=.05; x0_=math.floor(min(r_[0] for r_ in rc_)); y0_=math.floor(min(r_[1] for r_ in rc_)); nx_=int(round((math.ceil(max(r_[2] for r_ in rc_))-x0_)/q_)); ny_=int(round((math.ceil(max(r_[3] for r_ in rc_))-y0_)/q_)); M_=Z['pool']; a0,b0,rs=Z['shx']; id_={}; vv=[]; ff=[]
    def pv(a_,b_):
        if (a_,b_) not in id_: id_[a_,b_]=len(vv); vv.append((x0_+a_*q_,y0_+b_*q_,V[0][2]))
        return id_[a_,b_]
    for a_ in range(nx_):
        for b_ in range(ny_):
            cx_,cy_=x0_+(a_+.5)*q_,y0_+(b_+.5)*q_
            if any(r_[0]<cx_<r_[2] and r_[1]<cy_<r_[3] for r_ in rc_): ff.append([pv(a_,b_),pv(a_+1,b_),pv(a_+1,b_+1),pv(a_,b_+1)])
    o=mesh('milk',vv,ff,g.m,False); at=o.data.attributes.new('edge','FLOAT','POINT'); at.data.foreach_set('value',np.array([M_[min(max(int((x-a0)/rs),0),M_.shape[0]-1),min(max(int((y-b0)/rs),0),M_.shape[1]-1)] for x,y,_ in vv],'f4'))
    mesh('bed',[(x,y,h[hs[0]]-.405) for x,y,_ in vv],ff,w.m,False)
    mesh('spring',Z['hv'],Z['hf'],w.m)
    # on lake ice the steam freezes back into a lumpy rime collar: it hides the square of the cell and gives the pool a melted outline
    for (i,j) in hs:
        nb4=[T.get((i+1,j)),T.get((i,j+1)),T.get((i-1,j)),T.get((i,j-1))]
        if 'I' not in nb4: continue
        n_=220; th=np.arange(n_)/n_*2*np.pi; q=np.random.default_rng(i*31+j*7+5); per=lambda lo,hi: sum(q.normal()*np.cos(k*th+q.uniform(0,6.28))/k**.6 for k in range(lo,hi))/1.6
        def smo(x,w):
            k=np.exp(-(np.arange(-24,25)/w)**2/2); k/=k.sum(); return np.convolve(np.concatenate([x[-24:],x,x[:24]]),k,'valid')
        sd=np.where(np.abs(np.cos(th))>np.abs(np.sin(th)),np.where(np.cos(th)>0,0,2),np.where(np.sin(th)>0,1,3)); ty=np.array([{'I':1.,'W':.12}.get(nb4[k],.0) for k in range(4)])
        on=smo(ty[sd],5); big,fin=per(2,9),per(9,34); sq=.5/np.maximum(np.abs(np.cos(th)),np.abs(np.sin(th))); so=.5*(np.abs(np.cos(th))**5+np.abs(np.sin(th))**5)**(-1/5)
        ro=so+on*(.085+.045*big+.016*fin)-(1-on)*.012; ri=so-.105-.035*np.clip(big*.6+per(2,7)*.6,-1.4,1.8)-.010*fin; ri=np.minimum(ri,ro-.05); zi=h[i,j]-.03; wl_=h[i,j]-.075; pk=(.022+.016*np.clip(per(3,14),-1,2))*(.45+.55*on); V=[];F=[]; prof=[(0,-.012,0),(.06,.004,.25),(.20,.004,.72),(.42,.003,1),(.62,.0,.92),(.80,-.012,.55),(.93,-.032,.12),(1.0,-.085,0)]; m_=len(prof)
        for k in range(n_):
            for (t_,dz_,g_) in prof:
                rr=ro[k]+(ri[k]-ro[k])*t_; z_=zi+dz_-(.26*(1-on[k])*(nb4[int(sd[k])]=='W') if t_==0 else 0)+g_*pk[k]*(1+.35*math.sin(9*th[k]+7*t_+j)*g_); V.append((i+.5+rr*math.cos(th[k]),j+.5+rr*math.sin(th[k]),z_))
        for k in range(n_):
            for l_ in range(m_-1):
                a0=k*m_+l_; b0=((k+1)%n_)*m_+l_; F.append([a0,a0+1,b0+1,b0])
        rm=mesh('rime',V,F,bpy.data.materials.get('snow') or snow_material()); mo=rm.modifiers.new('s','SUBSURF'); mo.levels=mo.render_levels=2
# litter: needles and twigs shed on the crust, a few dry grass stems through the drift
def litter():
    g=G('twig'); g.b.inputs['Base Color'].default_value=(.045,.028,.018,1); g.b.inputs['Roughness'].default_value=.8; s_=G('straw'); s_.b.inputs['Base Color'].default_value=(.36,.25,.12,1); s_.b.inputs['Roughness'].default_value=.6
    V=[];F=[]; 
    for k in range(int(LOOK.get('litter',1)*55)):
        a_=rng.uniform(0,6.28); r_=rng.uniform(.6,1)*1.0; x=rng.uniform(-3,W+3); y=rng.uniform(-2.5,H+5)
        if -.15<x<W+.15 and -.15<y<H+.15: continue
        z=envz(x,y)+.02; l=rng.uniform(.025,.06) if rng.random()<.95 else rng.uniform(.07,.11); d=np.array([math.cos(a_),math.sin(a_),rng.normal(0,.15)])*l/2; n=np.array([-d[1],d[0],0]); n=n/np.linalg.norm(n)*.004; c=np.array([x,y,z]); i=len(V); up=np.array([0,0,.005]); V+= [c-d-n,c-d+n,c+d+n*.5,c+d-n*.5,c-d+up,c+d+up]; F+=[[i,i+1,i+4,i+4],[i+1,i+2,i+5,i+4],[i+2,i+3,i+5,i+5],[i+3,i,i+4,i+5]]
    if V: mesh('litter',V,F,g.m,False)
    V=[];F=[]
    for k in range(int(LOOK.get('grass',5))):
        side=rng.random(); x=rng.choice([-1,1])*rng.uniform(W/2+.9,W/2+3)+W/2; y=rng.uniform(-1.4,H+3.5)
        for q in range(int(rng.integers(5,13))):
            a_=rng.uniform(0,6.28); L_=rng.uniform(.25,.75); lean=rng.uniform(.1,.6); p=np.array([x+rng.normal(0,.05),y+rng.normal(0,.05),0]); p[2]=envz(p[0],p[1])-.06; i=len(V); sg=9; w=np.array([-math.sin(a_),math.cos(a_),0])*rng.uniform(.004,.007)
            for t_ in range(sg+1): u=t_/sg; c=p+np.array([math.cos(a_)*lean*L_*u**2.2,math.sin(a_)*lean*L_*u**2.2,L_*u*(1-.35*lean*u)]); V+=[c-w*(1-.8*u),c+w*(1-.8*u)]
            for t_ in range(sg): F.append([i+2*t_,i+2*t_+1,i+2*t_+3,i+2*t_+2])
    if V: mesh('grass',V,F,s_.m)
# trees & boulders
def envz(x,y):
    from envh import env_height
    hb=np.zeros((W,H)); 
    for (i,j) in T: hb[i,j]=0 if T[i,j]=='V' else eff(i,j)
    return float(env_height(np.array([[float(x)]]),np.array([[float(y)]]),W,H,hb,L,None)[0,0])
litter()
try: import scipy
except Exception: pass
cam_yaw=math.radians(LOOK.get('yaw',20)); pitch=math.radians(LOOK.get('pitch',29)); fov=math.radians(LOOK.get('fov',27 if LOOK.get('pitch',29)<36 else 22))
if not a.notrees:
    with bpy.data.libraries.load(TOOLS+'/models/spruce.blend',link=True) as (s,d): d.collections=[c for c in s.collections if c.startswith('T_')]
    for m_ in bpy.data.materials:      # a trunk glimpsed from above is just a dark place among the boughs
        if m_.name.startswith('bark') and m_.node_tree:
            for n_ in m_.node_tree.nodes:
                if n_.type=='VALTORGB': n_.color_ramp.elements[0].color=(.006,.005,.004,1); n_.color_ramp.elements[1].color=(.030,.024,.020,1)
                if n_.type=='BUMP': n_.inputs['Distance'].default_value=.008
    for m_ in bpy.data.materials:      # snow lying on the boughs is clods and small slips, not a smooth pad
        if m_.name.startswith('snow_tree') and m_.node_tree:
            t_=m_.node_tree; b_=t_.nodes['Principled BSDF']; pv=b_.inputs['Normal'].links[0].from_socket if b_.inputs['Normal'].links else None; tc=t_.nodes.new('ShaderNodeTexCoord')
            for sc_,ds_,st_ in ((9.,.055,.75),(34.,.016,.8)):
                nz=t_.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=sc_; nz.inputs['Detail'].default_value=4; nz.inputs['Roughness'].default_value=.62; bp=t_.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=st_; bp.inputs['Distance'].default_value=ds_
                t_.links.new(tc.outputs['Object'],nz.inputs['Vector']); t_.links.new(nz.outputs['Fac'],bp.inputs['Height'])
                if pv: t_.links.new(pv,bp.inputs['Normal'])
                pv=bp.outputs['Normal']
            t_.links.new(pv,b_.inputs['Normal'])
    tr={c.name[2:]:c for c in d.collections}; sap=[tr['spruce_'+k] for k in 'deb']; big=[tr['spruce_'+k] for k in 'acf']
    fwd=np.array([-math.sin(cam_yaw)*-1,math.cos(cam_yaw)]); fwd=np.array([math.sin(cam_yaw),math.cos(cam_yaw)]); rgt=np.array([fwd[1],-fwd[0]]); ctr=np.array([W/2,H/2]); placed=[]
    def put(col,x,y,s,rot): 
        e=bpy.data.objects.new('t',None); e.instance_type='COLLECTION'; e.instance_collection=col; e.location=(x,y,envz(x,y)-.21*s*2); e.scale=(s*2*(-1 if rot%.02<.01 else 1),s*2*(1+.10*math.sin(rot*3)),s*2*(1+.12*math.sin(rot*5))); e.rotation_euler=(rng.normal(0,.03),rng.normal(0,.03),rot); link(e)
    RAD=dict(a=3.9,b=3.5,c=4.2,d=2.7,e=1.9,f=3.1)
    hr=np.random.default_rng(L.get('seed',7)*13+5); ty0=math.tan(fov/2)
    for q in range(60):
        if len(placed)>=LOOK.get('heroes',5): break
        k=hr.choice(list('debdfe')); s=hr.uniform(.72,1.1); rad=RAD[k]*s; side=hr.choice([-1,1]); u=side*hr.uniform(W*.5+1.6,W*.5+7.5); v=hr.uniform(-1.5,H*.5+7.); p=ctr+rgt*u+fwd*v
        s2=np.array([math.sin(math.radians(LOOK.get('sunAz',-60))),math.cos(math.radians(LOOK.get('sunAz',-60)))]); q0=p-ctr
        if q0@s2>0 and abs(q0@np.array([s2[1],-s2[0]]))<LOOK.get('laneW',2.6)+rad*.3: continue
        dx=max(-p[0],p[0]-W,0); dy=max(-p[1],p[1]-H,0); g_=math.hypot(dx,dy)
        if g_<rad*.92+.35 or (v<H*.5 and g_<rad+1.2): continue
        if any(math.hypot(p[0]-o_[0],p[1]-o_[1])<(rad+o_[2])*.72 for o_ in placed): continue
        placed.append((p[0],p[1],rad*.8)); put(tr['spruce_'+k],p[0],p[1],s,hr.uniform(0,6.28))
    dens=LOOK.get('forest',1.0); tries=0; want=int(120*dens)
    while len(placed)<want and tries<9000:
        tries+=1; u=rng.uniform(-46,46); v=rng.uniform(max(W,H)*.5+3.2,62); p=ctr+rgt*u+fwd*v
        if -2.2<p[0]<W+2.2 and p[1]<H+2.4: continue
        ismall=rng.random()<(.75 if v<22 else .45); s=rng.uniform(.62,1.15) if ismall else rng.uniform(.75,1.15); mind=(2.3 if ismall else 3.0)*s
        # clearings, and a lane open toward the sun
        sd2=np.array([math.sin(math.radians(LOOK.get('sunAz',-60))),math.cos(math.radians(LOOK.get('sunAz',-60)))]); q0=p-ctr; al=q0@sd2; pe=abs(q0@np.array([sd2[1],-sd2[0]])-LOOK.get('lane',0.))
        if 0<al<LOOK.get('laneEnd',1e9) and pe<LOOK.get('laneW',2.6)+(0 if al<30 else -1.2): continue
        if math.sin(p[0]*.21+1.3)+math.sin(p[1]*.17+p[0]*.11)<-.75: continue
        if any((p[0]-q[0])**2+(p[1]-q[1])**2<(mind+q[2])**2*.62 for q in placed): continue
        placed.append((p[0],p[1],mind)); put((sap if ismall else big)[rng.integers(3)],p[0],p[1],s,rng.uniform(0,6.28))
    print('trees',len(placed),'tries',tries)
# ---------- preview ice (only for look tests)
if a.ice:
    g=G('ice'); g.b.inputs['Transmission Weight'].default_value=1; g.b.inputs['Roughness'].default_value=.05; g.b.inputs['IOR'].default_value=1.31; g.b.inputs['Base Color'].default_value=(.75,.93,.95,1)
    for (x,y,z) in L['ice']: block(x+.5,y+.5,z+.5,.98,.98,.98,g.m,amp=.012,r=.05,seed=x*7+y)
# ---------- camera (auto-fit)
cd=bpy.data.cameras.new('cam'); cam=link(bpy.data.objects.new('cam',cd)); sc.camera=cam
rw,rh=map(int,a.res.split('x')); sc.render.resolution_x,sc.render.resolution_y=rw,rh; asp=rw/rh
def fit(yaw_,pitch_,fill,offy,asp):
    """frame the board: returns position and axes"""
    f=Vector((math.sin(yaw_)*math.cos(pitch_),math.cos(yaw_)*math.cos(pitch_),-math.sin(pitch_))); r=Vector((math.cos(yaw_),-math.sin(yaw_),0)); u=r.cross(f)
    pts=[Vector((x,y,max(z,0))) for (i,j) in T for z in (eff(i,j) if T[i,j]!='V' else 0,) for x in (i,i+1) for y in (j,j+1)]; ty=math.tan(fov/2); tx=ty*asp; fw,fh=fill; D=20.; tgt=sum(pts,Vector())/len(pts)
    for it in range(60):
        P=[((p-tgt).dot(r),(p-tgt).dot(u),(p-tgt).dot(f)) for p in pts]; X=[x/((D+z)*tx) for x,y,z in P]; Y=[y/((D+z)*ty) for x,y,z in P]
        tgt+=r*((max(X)+min(X))/2*D*tx*.8)+u*(((max(Y)+min(Y))/2-offy)*D*ty*.8); k=max((max(X)-min(X))/2/fw,(max(Y)-min(Y))/2/fh); D*=1+(k-1)*.8
    return tgt-f*D,tgt,f,r,u
def aim(loc,tgt,f,r,u,fstop):
    cam.matrix_world=Matrix(((r.x,u.x,-f.x,loc.x),(r.y,u.y,-f.y,loc.y),(r.z,u.z,-f.z,loc.z),(0,0,0,1))); cd.sensor_fit='VERTICAL'; cd.angle_y=fov; cd.dof.use_dof=not a.nodof; cd.dof.focus_distance=float(((Vector(LOOK['focus']) if 'focus' in LOOK else tgt)-loc).dot(f)); cd.dof.aperture_fstop=fstop; cd.clip_end=500
ty=math.tan(fov/2); tx=ty*asp; loc,tgt,f,r,u=fit(cam_yaw,pitch,LOOK.get('fill',[.74,.70]),LOOK.get('offy',-.04),1.6)
if 'cam' in LOOK: loc=Vector(LOOK['cam'])
aim(loc,tgt,f,r,u,LOOK.get('fstop',2.2))
def ground(u_,v_):
    """picture point (0..1, v down) -> the snow it shows"""
    d=f+r*((u_*2-1)*ty*1.6)+u*((1-2*v_)*ty); z=.2
    for _ in range(8): t=(z-loc.z)/d.z; z=.5*z+.5*envz(loc.x+d.x*t,loc.y+d.y*t)
    return loc.x+d.x*t,loc.y+d.y*t
def add_tracks():
    tk=track_map()
    if not tk: return
    im,x0,y0,S=tk; g,b,n3=SNOWG; x=g.n('ShaderNodeTexImage'); x.image=im; x.interpolation='Cubic'; x.extension='EXTEND'; mp=g.n('ShaderNodeMapping'); mp.inputs['Location'].default_value=(-x0/S,-y0/S,0); mp.inputs['Scale'].default_value=(1/S,1/S,0); g.l(g.pos(),mp.inputs[0]); g.l(mp.outputs[0],x.inputs[0])
    n4=g.bump(x.outputs[0],1.,LOOK.get('trackDepth',.30),n3); g.l(n4,b.inputs['Normal']); bc_=b.inputs['Base Color']; base_=bc_.links[0].from_socket if bc_.links else (.90,.925,.95,1); g.l(g.mix(g.rng(x.outputs[0],.02,.5),(.62,.69,.79,1),base_),bc_)
add_tracks()
def add_tufts():
    """dry grass standing through the crust at chosen picture points: [u,v,blades,height]"""
    st=G('straw2'); st.b.inputs['Base Color'].default_value=(.33,.23,.115,1); st.b.inputs['Roughness'].default_value=.6; V=[];F=[]
    for (tu,tv,nb_,hh_) in LOOK.get('tufts',[]):
        gx,gy=ground(tu,tv); gz=envz(gx,gy)
        for q in range(int(nb_)):
            a_=rng.uniform(0,6.28); L_=hh_*rng.uniform(.45,1.1); lean=rng.uniform(.1,.7); x_,y_=gx+rng.normal(0,.07),gy+rng.normal(0,.07); p=np.array([x_,y_,envz(x_,y_)-.04]); i=len(V); sg=12; w=np.array([-math.sin(a_),math.cos(a_),0])*rng.uniform(.0022,.0042)
            for t_ in range(sg+1): u_=t_/sg; c=p+np.array([math.cos(a_)*lean*L_*u_**2.2,math.sin(a_)*lean*L_*u_**2.2,L_*u_*(1-.35*lean*u_)]); V+=[c-w*(1-.8*u_),c+w*(1-.8*u_)]
            for t_ in range(sg): F.append([i+2*t_,i+2*t_+1,i+2*t_+3,i+2*t_+2])
    if V: mesh('tufts',V,F,st.m)
add_tufts()
json.dump(dict(pos=list(loc),right=list(r),up=list(u),fwd=list(f),fovy=fov,aspect=asp,W=W,H=H),open(a.out+'/camera.json','w'))
# ---------- render
sc.render.engine='CYCLES'; p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices(); [setattr(x,'use',x.type!='CPU') for x in p.devices]; cy=sc.cycles
cy.device='GPU'; cy.samples=a.spp; cy.use_adaptive_sampling=True; cy.adaptive_threshold=.012; cy.use_denoising=True; cy.denoising_prefilter='ACCURATE'; cy.denoising_input_passes='RGB_ALBEDO_NORMAL'; cy.max_bounces=10; cy.diffuse_bounces=5; cy.transmission_bounces=8; cy.transparent_max_bounces=24; cy.caustics_refractive=False; cy.caustics_reflective=False; cy.sample_clamp_indirect=6; cy.blur_glossy=.6
sc.render.use_persistent_data=True; vlt=LOOK.get('mist'); sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; nt=w.node_tree; bg=nt.nodes['Background']; sky=LOOK.get('sky','snow_field_2_puresky'); wst=LOOK.get('skyStrength',1.0)
if sky=='clear':
    n=nt.nodes.new('ShaderNodeTexSky'); print('skytypes',[x.identifier for x in n.bl_rna.properties['sky_type'].enum_items]); n.sky_type=[x.identifier for x in n.bl_rna.properties['sky_type'].enum_items if 'MULTI' in x.identifier or 'NISHITA' in x.identifier][0]; n.sun_disc=False; n.sun_elevation=math.radians(LOOK.get('sunEl',14)); n.sun_rotation=math.radians(LOOK.get('sunAz',-60)); nt.links.new(n.outputs[0],bg.inputs[0])
else:
    n=nt.nodes.new('ShaderNodeTexEnvironment'); n.image=bpy.data.images.load(f'{A}/hdri/{sky}.exr'); mp=nt.nodes.new('ShaderNodeMapping'); tc=nt.nodes.new('ShaderNodeTexCoord'); mp.inputs['Rotation'].default_value[2]=math.radians(LOOK.get('skyRot',0)); nt.links.new(tc.outputs['Generated'],mp.inputs[0]); nt.links.new(mp.outputs[0],n.inputs[0]); nt.links.new(n.outputs[0],bg.inputs[0])
sl=bpy.data.lights.new('sun','SUN'); so=link(bpy.data.objects.new('sun',sl)); el,az=math.radians(LOOK.get('sunEl',14)),math.radians(LOOK.get('sunAz',-60)); sdv=Vector((math.sin(az)*math.cos(el),math.cos(az)*math.cos(el),math.sin(el))); so.rotation_euler=sdv.to_track_quat('Z','Y').to_euler(); sl.angle=math.radians(LOOK.get('sunSize',.7)); sl.color=LOOK.get('sunColor',[1,.72,.45]); 
fl=bpy.data.lights.new('fire','POINT'); fo=link(bpy.data.objects.new('fire',fl)); fl.color=(1,.42,.12); fl.shadow_soft_size=.16; fo.visible_glossy=False; fo.visible_transmission=False
for c,t in T.items():
    if t=='G': fo.location=(c[0]+.5,c[1]+.5,h[c]+.55)
vl=sc.view_layers[0]; vl.use_pass_z=True; vl.use_pass_normal=True; vl.use_pass_diffuse_color=True
OUT=a.out
def go(name,ws,ss_,fs,spp):
    bg.inputs[1].default_value=ws; sl.energy=ss_; fl.energy=fs; cy.samples=spp; so.hide_render=ss_==0; fo.hide_render=fs==0
    sc.render.image_settings.media_type='MULTI_LAYER_IMAGE' if hasattr(sc.render.image_settings,'media_type') else None; sc.render.image_settings.file_format='OPEN_EXR_MULTILAYER'; sc.render.image_settings.color_depth='16'; sc.render.filepath=f'{OUT}/{name}.exr'; bpy.ops.render.render(write_still=True); print('RENDERED',name,flush=True)
ps=a.passes.split(',')
if 'sky' in ps: go('sky',wst,0,0,a.spp)
if 'sun' in ps: go('sun',0,1.0,0,max(24,a.spp//2))
if 'fire' in ps: go('fire',0,0,100,max(24,a.spp//2))
if a.top:      # the same place, facing the same way but from almost overhead, for reading what stands behind what
    OUT=a.out+'/top'; os.makedirs(OUT,exist_ok=True); rw2,rh2=map(int,a.top.split('x')); sc.render.resolution_x,sc.render.resolution_y=rw2,rh2; L2=fit(cam_yaw,math.radians(LOOK.get('pitch2',72)),[.70,.74],-.02,1.6); aim(*L2,4.)
    json.dump(dict(pos=list(L2[0]),right=list(L2[3]),up=list(L2[4]),fwd=list(L2[2]),fovy=fov,aspect=rw2/rh2,W=W,H=H),open(OUT+'/camera.json','w'))
    go('sky',wst,0,0,max(28,a.spp*2//3)); go('sun',0,1.0,0,max(20,a.spp//3)); sc.render.resolution_x,sc.render.resolution_y=rw2//2,rh2//2; go('fire',0,0,100,max(24,a.spp//2)); OUT=a.out
if 'env' in ps:
    cd.type='PANO'; 
    try: cd.panorama_type='EQUIRECTANGULAR'
    except Exception: cd.cycles.panorama_type='EQUIRECTANGULAR'
    pz=max([1.7]+[h[c]+1.0 for c in T if abs(c[0]+.5-W/2)<1.6 and abs(c[1]+.5-H/2)<1.6 and T[c]!='V'])   # the probe must hang in open air, never inside a column
    cam.matrix_world=Matrix.Translation((W/2,H/2,pz))@Matrix.Rotation(math.radians(90),4,'X'); sc.render.resolution_x,sc.render.resolution_y=1024,512
    go('env_sky',wst,0,0,64); go('env_sun',0,1.0,0,32)
