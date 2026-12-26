"""One camera of cams.py -> web textures, on the same light scale as the board's own plate.
 $GAME_TOOLS/venv/bin/python pack_cam.py dir level.json out plates/<id>"""
import sys,os,json,shutil
H_=os.path.dirname(os.path.abspath(__file__)); src=os.path.join(H_,'../render/pack.py'); d_,lv_,o_,base=sys.argv[1:5]
os.makedirs(o_+'/top',exist_ok=True); B=json.load(open(base+'/meta.json')); shutil.copy(base+'/meta.json',o_+'/meta.json')
sys.argv=[src,'--stage2',d_,lv_,o_+'/top']; text=open(src).read(); exec(compile(text[:text.index("e=chan('env_sky_Combined')")],src,'exec'),globals())
m['amb'],m['low']=B['amb'],B['low']; m['scale']['env_sky'],m['scale']['env_sun']=B['scale']['env_sky'],B['scale']['env_sun']
json.dump(m,open(o_+'/top/meta.json','w')); print('packed',o_,m['scale'],'near',round(m['near'],2),'far',round(m['far'],2))
for f in os.listdir(o_+'/top'): os.replace(f'{o_}/top/{f}',f'{o_}/{f}')
os.rmdir(o_+'/top')
