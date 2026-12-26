"""Blender: assemble spruces out of the sprays → $GAME_TOOLS/models/spruce.blend (collections T_spruce_*). Units: metres."""
import bpy, os, math, numpy as np
from mathutils import Matrix, Euler, Vector
R=os.path.abspath(os.path.join(os.path.dirname(__file__),'../..')); bpy.ops.wm.read_factory_settings(use_empty=True); rng=np.random.default_rng(11)
def mat(n):
    m=bpy.data.materials.new(n); m.use_nodes=True; return m,m.node_tree,m.node_tree.nodes['Principled BSDF']
SM,_,b=mat('snow_tree'); b.inputs['Base Color'].default_value=(.87,.895,.93,1); b.inputs['Roughness'].default_value=.8; b.inputs['Subsurface Weight'].default_value=1; b.inputs['Subsurface Radius'].default_value=(.8,.9,1); b.inputs['Subsurface Scale'].default_value=.02
nt=SM.node_tree; tc=nt.nodes.new('ShaderNodeTexCoord'); no=nt.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=70; no.inputs['Detail'].default_value=6; no.inputs['Roughness'].default_value=.72; bu=nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.8; bu.inputs['Distance'].default_value=.011; nt.links.new(tc.outputs['Object'],no.inputs['Vector']); nt.links.new(no.outputs[0],bu.inputs['Height']); nt.links.new(bu.outputs[0],b.inputs['Normal'])
NM,nt,b=mat('needles'); N=nt.nodes; L=nt.links; oi=N.new('ShaderNodeObjectInfo'); g=N.new('ShaderNodeNewGeometry'); tc=N.new('ShaderNodeTexCoord'); no=N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=9; L.new(tc.outputs['Object'],no.inputs['Vector'])
r=N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color=(.014,.033,.017,1); r.color_ramp.elements[1].color=(.062,.112,.050,1); ad=N.new('ShaderNodeMath'); ad.inputs[1].default_value=.6; ad.operation='MULTIPLY_ADD'; L.new(oi.outputs['Random'],ad.inputs[0]); L.new(g.outputs['Random Per Island'],ad.inputs[2]); m2=N.new('ShaderNodeMath'); m2.operation='MULTIPLY'; m2.inputs[1].default_value=.62; L.new(ad.outputs[0],m2.inputs[0]); L.new(m2.outputs[0],r.inputs[0])
# hoar on a share of the needles
gt=N.new('ShaderNodeMapRange'); gt.inputs[1].default_value=.50; gt.inputs[2].default_value=.72; L.new(no.outputs[0],gt.inputs[0]); hv=N.new('ShaderNodeMath'); hv.operation='MULTIPLY'; L.new(gt.outputs[0],hv.inputs[0]); L.new(g.outputs['Random Per Island'],hv.inputs[1]); mx=N.new('ShaderNodeMix'); mx.data_type='RGBA'; L.new(hv.outputs[0],mx.inputs[0]); L.new(r.outputs[0],mx.inputs[6]); mx.inputs[7].default_value=(.55,.62,.68,1); L.new(mx.outputs[2],b.inputs['Base Color']); b.inputs['Roughness'].default_value=.45; b.inputs['Specular IOR Level'].default_value=.35
BM,nt,b=mat('bark'); N=nt.nodes; L=nt.links; tc=N.new('ShaderNodeTexCoord'); mp=N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1,1,.28); no=N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=26; no.inputs['Detail'].default_value=8; no.inputs['Roughness'].default_value=.7; r=N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.35; r.color_ramp.elements[0].color=(.012,.009,.007,1); r.color_ramp.elements[1].position=.68; r.color_ramp.elements[1].color=(.11,.083,.066,1); bu=N.new('ShaderNodeBump'); bu.inputs['Distance'].default_value=.03; L.new(tc.outputs['Object'],mp.inputs[0]); L.new(mp.outputs[0],no.inputs['Vector']); L.new(no.outputs[0],r.inputs[0]); L.new(r.outputs[0],b.inputs['Base Color']); L.new(no.outputs[0],bu.inputs['Height']); L.new(bu.outputs[0],b.inputs['Normal']); b.inputs['Roughness'].default_value=.9
def mesh(n,V,F,m,smooth=False):
    k=F.shape[1]; me=bpy.data.meshes.new(n); me.vertices.add(len(V)); me.vertices.foreach_set('co',V.astype('f').ravel()); me.loops.add(F.size); me.loops.foreach_set('vertex_index',F.astype('i').ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start',(np.arange(len(F))*k).astype('i')); me.materials.append(m); me.polygons.foreach_set('use_smooth',np.full(len(F),smooth)); me.update(); me.validate(); return me
S=[]
for i in range(6):
    d=np.load(f'{R}/out/tree/spray_{i}.npz'); s=dict(L=float(d['L']),n=mesh(f'n{i}',d['nv'],d['nf'],NM),t=mesh(f't{i}',d['tv'],d['tf'],BM,True)); [s.__setitem__(k,mesh(f's{k}{i}',d['sv_'+k],d['sf_'+k],SM,True)) for k in 'hml' if 'sf_'+k in d]; S.append(s)
def tree(name,H,Rm,seed,snow,skirt=.25):
    g=np.random.default_rng(seed); col=bpy.data.collections.new('T_'+name); col.use_fake_user=True; cnt=0
    n=24; k=14; z=np.linspace(-.3,H*.985,n); rr=.021*H*(1-np.clip(z/H,0,1))**.9*.75+.006; wob=np.cumsum(g.normal(0,.006,(n,2)),0); a=np.linspace(0,2*np.pi,k,endpoint=False); V=np.stack([(wob[:,0:1]+rr[:,None]*np.cos(a)),(wob[:,1:2]+rr[:,None]*np.sin(a)),np.repeat(z[:,None],k,1)],2).reshape(-1,3); F=np.array([[p*k+q,p*k+(q+1)%k,(p+1)*k+(q+1)%k,(p+1)*k+q] for p in range(n-1) for q in range(k)]); col.objects.link(bpy.data.objects.new(name+'_trunk',mesh(name+'_tr',V,F,BM,True)))
    def add(z,az,L,pit,amt):
        nonlocal cnt; c=[s for s in S if .72<L/s['L']<1.35] or [min(S,key=lambda s:abs(math.log(L/s['L'])))]; s=c[g.integers(len(c))]; k=L/s['L']; i=np.clip(np.searchsorted(-(1-np.linspace(0,1,n)),0),0,1); w=np.array([np.interp(z,np.linspace(-.3,H*.985,n),wob[:,q]) for q in (0,1)])
        M=Matrix.Translation((w[0],w[1],z))@Euler((g.normal(0,.13),-pit,az),'XYZ').to_matrix().to_4x4()@Matrix.Diagonal((k,k*g.choice([-1,1])*g.uniform(.9,1.1),k,1))
        for key in ['n','t']+([amt] if amt and amt in s else []): o=bpy.data.objects.new(f'{name}_{key}',s[key]); o.matrix_world=M; col.objects.link(o)
        cnt+=1
    zz=skirt; az=g.uniform(0,6.28)
    while zz<H*.975:
        u=zz/H; Lb=Rm*(1-u)**.82*min(1,.8+u*2)+.10; m=int(round(6.4-1.6*u)); az+=g.uniform(.4,.8); pit=np.interp(u,[0,.25,.6,.9,1],np.radians([-16,-6,8,34,55]))
        for q in range(m):
            q_=snow+g.normal(0,.35)-.25*(u<.12); amt='h' if q_>.62 else 'm' if q_>.25 else 'l' if q_>-.1 else None
            add(zz+g.uniform(-.05,.05),az+q*6.283/m+g.normal(0,.12),Lb*g.uniform(.78,1.12),pit+g.normal(0,.07),amt)
        # smaller in-between shoots fill the crown
        for q in range(int(3+2*(1-u))): add(zz+g.uniform(.06,.2),g.uniform(0,6.28),Lb*g.uniform(.4,.68),pit+g.uniform(0,.22),'m' if g.random()<snow else 'l')
        zz+=np.interp(u,[0,1],[.33,.17])*g.uniform(.85,1.15)*(H/8)**.3
    for q in range(5): add(H*.955,g.uniform(0,6.28),.24,1.0,None)
    add(H*.965,0,.42,1.52,None); print(name,'sprays',cnt,flush=True)
for a in (('spruce_a',8.2,1.95,1,.60),('spruce_b',6.6,1.75,2,.72),('spruce_c',9.6,2.1,3,.5),('spruce_d',4.4,1.35,4,.7),('spruce_e',2.6,.95,5,.8),('spruce_f',7.4,1.55,6,.45)): tree(*a)
bpy.ops.wm.save_as_mainfile(filepath=(os.environ.get('GAME_TOOLS') or R+'/../game-tools')+'/models/spruce.blend')
