"""Male villain work-in-progress studio render; no live game assets are changed. Run with Blender's bpy module."""
import bpy, bmesh, math, os
from mathutils import Vector, Quaternion
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT=os.path.join(ROOT,'character-preview'); os.makedirs(OUT,exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=os.environ.get('MALE_STUDY_PATH', os.path.join(ROOT,'character-preview/male_villain_working.glb')))
rig=bpy.data.objects['duo_male_rig']
if rig.animation_data: rig.animation_data_clear()
for pb in rig.pose.bones:
    pb.location = (0, 0, 0)
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.scale = (1, 1, 1)
for o in list(bpy.data.objects):
    if o.type=='MESH' and (o.name.startswith('ar_') or o.name=='Icosphere'): bpy.data.objects.remove(o,do_unlink=True)
body=bpy.data.objects['duo_male']
# In game the shader hides covered skin. Apply the same cover test for an offline model preview.
cover=body.data.attributes.get('_COVER')
if cover:
    mask=31
    bm=bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table()
    indices=[v.index for v in bm.verts if int(round(cover.data[v.index].value)) & mask]
    # Only fully covered faces; don't make holes at garment boundaries.
    hidden=set(indices)
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if all(v.index in hidden for v in f.verts)],context='FACES')
    bm.to_mesh(body.data); bm.free(); body.data.update()
# Replace the static A-pose with an approximate relaxed, arms-down reference pose.
if os.environ.get('MALE_CLIP'):
    # Render an actual exported animation frame, rather than the manually posed studio view.
    clip = bpy.data.actions[os.environ['MALE_CLIP']]
    rig.animation_data_create(); rig.animation_data.action = clip
    bpy.context.scene.frame_set(int(os.environ.get('MALE_FRAME', '31')))
else:
    for name,ang in [('LeftArm',0.43),('RightArm',-0.43)]:
        bone=rig.pose.bones[name]; axis=bone.bone.matrix_local.to_3x3().inverted() @ Vector((0,1,0));
        bone.rotation_mode='QUATERNION'; bone.rotation_quaternion=Quaternion(axis,ang)
bpy.context.view_layer.update()
# Save a separate actual rigged model. The original game files are untouched.
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type in {'MESH','ARMATURE'}: o.select_set(True)
bpy.context.view_layer.objects.active=rig
if os.environ.get('MALE_EXPORT_STATIC') == '1':
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,'male_villain_studio_static.glb'),export_format='GLB',use_selection=True,export_animations=False)
# Inspect optional elements of the working rig in the studio.
for name in os.environ.get('MALE_HIDE', '').split(','):
    obj = bpy.data.objects.get(name.strip())
    if obj: obj.hide_render = True
# Studio view of the real mesh, no AI-generated paintover.
world=bpy.context.scene.world or bpy.data.worlds.new('Studio'); bpy.context.scene.world=world
world.use_nodes=True; world.node_tree.nodes['Background'].inputs['Color'].default_value=(0.12,0.13,0.16,1); world.node_tree.nodes['Background'].inputs['Strength'].default_value=.45
bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,0)); floor=bpy.context.object; floor.name='Studio floor'
mat=bpy.data.materials.new('Studio matte'); mat.diffuse_color=(0.16,0.17,0.20,1); floor.data.materials.append(mat)
def area(name, pos, power, size):
 data=bpy.data.lights.new(name,'AREA'); data.energy=power; data.shape='DISK'; data.size=size; ob=bpy.data.objects.new(name,data); bpy.context.collection.objects.link(ob); ob.location=pos; ob.rotation_euler=(Vector((0,0,0.95))-ob.location).to_track_quat('-Z','Y').to_euler()
area('Key',(-2,-3,3.5),450,3); area('Fill',(2,-2,2),160,2.5); area('Rim',(1,2,2.8),300,2)
data=bpy.data.cameras.new('Camera'); camera=bpy.data.objects.new('Camera',data); bpy.context.collection.objects.link(camera); camera.location=(0,-5.4,1.45); camera.rotation_euler=(Vector((0,0,0.92))-camera.location).to_track_quat('-Z','Y').to_euler(); data.type='ORTHO'; data.ortho_scale=2.15; bpy.context.scene.camera=camera
scene=bpy.context.scene; scene.render.engine='CYCLES'; scene.cycles.samples=24; scene.cycles.use_denoising=True
scene.render.resolution_x=700;scene.render.resolution_y=1000;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.filepath=os.environ.get('MALE_RENDER_PATH', os.path.join(OUT,'male_villain_study.png'));
if os.environ.get('MALE_CLOSE') == '1':
    camera.location=(0,-5.4,1.62); camera.rotation_euler=(Vector((0,0,1.62))-camera.location).to_track_quat('-Z','Y').to_euler()
    data.ortho_scale=.46
    scene.render.resolution_x=600; scene.render.resolution_y=600
    scene.render.filepath=os.environ.get('MALE_RENDER_PATH', os.path.join(OUT,'male_villain_face.png'))

scene.view_settings.view_transform='AgX'; bpy.ops.render.render(write_still=True)
