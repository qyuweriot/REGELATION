"""scanned boulders (Poly Haven, CC0) -> $GAME_TOOLS/models/scans.npz : unit half-width, standing on z=0. blender -b --factory-startup -P rock_export.py"""
import bpy,os,numpy as np
R=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')); TOOLS=os.environ.get('GAME_TOOLS') or R+'/../game-tools'; A=TOOLS+'/polyhaven'; out={}
for n in ('boulder_01','namaqualand_boulder_02','rock_07','rock_09','stone_01'):
    with bpy.data.libraries.load(f'{A}/{n}/{n}.blend',link=False) as (s,d): d.objects=[o for o in s.objects if 'LOD' not in o or o.endswith('LOD0')]
    o=max((o for o in d.objects if o and o.type=='MESH'),key=lambda o:len(o.data.vertices)); me=o.data; me.calc_loop_triangles()
    v=np.empty(len(me.vertices)*3,'f4'); me.vertices.foreach_get('co',v); v=v.reshape(-1,3); lo,hi=v.min(0),v.max(0); v=(v-[*(lo+hi)[:2]/2,lo[2]])/max(np.ptp(v[:,:2],axis=0))*2
    f=np.empty(len(me.loop_triangles)*3,'i4'); me.loop_triangles.foreach_get('vertices',f); l=np.empty(len(f),'i4'); me.loop_triangles.foreach_get('loops',l); uv=np.empty(len(me.loops)*2,'f4'); me.uv_layers.active.data.foreach_get('uv',uv)
    out[n+'_v'],out[n+'_f'],out[n+'_uv']=v.astype('f4'),f.reshape(-1,3),uv.reshape(-1,2)[l]; print('SCAN',n,len(v),len(f)//3,np.ptp(v,axis=0).round(2))
np.savez(TOOLS+'/models/scans.npz',**out)
