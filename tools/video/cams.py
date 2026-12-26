"""The scene of a board, seen by other cameras: scene.py up to its render section, then sky/sun/fire once per camera.
 blender -b --factory-startup -P cams.py -- level.json geo.npz outdir --cams cams.json --res 2560x1440 --spp 40   (drawn 9 % wider than asked: room for the lens to move)
 cams.json: {"name":{"pos":[x,y,z],"tgt":[x,y,z],"fov":30,"roll":0},…}  ->  outdir/<name>/{sky,sun,fire}.exr, camera.json"""
import sys,os,json,math
H_=os.path.dirname(os.path.abspath(__file__)); src=os.path.join(H_,'../render/scene.py'); k=sys.argv.index('--cams'); cams=json.load(open(sys.argv[k+1])); del sys.argv[k:k+2]; sys.argv+=['--nodof']
text=open(src).read(); cut=text.index("ps=a.passes.split(',')"); __file__=os.path.abspath(src); exec(compile(text[:cut],src,'exec'),globals())
from mathutils import Vector
base=a.out
for name,c_ in cams.items():
    pos=Vector(c_['pos']); f=(Vector(c_['tgt'])-pos).normalized(); r=f.cross(Vector((0,0,1))).normalized(); u=r.cross(f); q=math.radians(c_.get('roll',0)); r,u=r*math.cos(q)+u*math.sin(q),u*math.cos(q)-r*math.sin(q)
    fov=2*math.atan(math.tan(math.radians(c_.get('fov',30))/2)*1.09); aim(pos,Vector(c_['tgt']),f,r,u,8.); cd.clip_start=.02; OUT=f'{base}/{name}'; os.makedirs(OUT,exist_ok=True)
    print('GROUND',name,round(pos.z-envz(pos.x,pos.y),3))
    json.dump(dict(pos=list(pos),right=list(r),up=list(u),fwd=list(f),fovy=fov,aspect=asp,W=W,H=H),open(OUT+'/camera.json','w'))
    go('sky',wst,0,0,a.spp); go('sun',0,1.0,0,max(16,a.spp//2)); go('fire',0,0,100,max(16,a.spp//2))
