"""close look at the spruces under the game's camera pitch and scale"""
import bpy,os,math,sys
R=os.path.abspath(os.path.join(os.path.dirname(__file__),'../..')); lib=sys.argv[-1] if sys.argv[-1].endswith('.blend') else (os.environ.get('GAME_TOOLS') or R+'/../game-tools')+'/models/spruce.blend'
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(lib,link=True) as (s,d): d.collections=[c for c in s.collections if c.startswith('T_')]
sc=bpy.context.scene; C={c.name[-1]:c for c in d.collections}
for k,x,y in (('d',-1.75,0),('e',.1,.5),('b',2.0,1.2)):
    e=bpy.data.objects.new('i',None); e.instance_type='COLLECTION'; e.instance_collection=C[k]; e.location=(x,y,-.10); sc.collection.objects.link(e)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; n=w.node_tree.nodes.new('ShaderNodeTexEnvironment'); n.image=bpy.data.images.load((os.environ.get('GAME_TOOLS') or R+'/../game-tools')+'/polyhaven/hdri/snowy_hillside.exr'); w.node_tree.links.new(n.outputs[0],w.node_tree.nodes['Background'].inputs[0])
bpy.ops.mesh.primitive_plane_add(size=200); m=bpy.data.materials.new('p'); m.use_nodes=True; m.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(.88,.9,.94,1); bpy.context.object.data.materials.append(m)
su=bpy.data.lights.new('s','SUN'); su.energy=3; su.angle=.01; su.color=(1,.85,.7); so=bpy.data.objects.new('s',su); so.rotation_euler=(math.radians(62),0,math.radians(-70)); sc.collection.objects.link(so)
cd=bpy.data.cameras.new('c'); c=bpy.data.objects.new('c',cd); sc.collection.objects.link(c); sc.camera=c; pt=math.radians(33); D=20; tz=.8; c.location=(0,-D*math.cos(pt),tz+D*math.sin(pt)); c.rotation_euler=(math.pi/2-pt,0,0); cd.lens=36*D/4.6; cd.sensor_width=36
sc.render.engine='CYCLES'; p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices(); [setattr(x,'use',x.type!='CPU') for x in p.devices]
sc.cycles.device='GPU'; sc.cycles.samples=48; sc.cycles.use_denoising=True; sc.render.resolution_x=1840; sc.render.resolution_y=1150; sc.view_settings.view_transform='AgX'; sc.view_settings.exposure=-.6
sc.render.filepath=R+'/out/treetest.png'; bpy.ops.render.render(write_still=True)
