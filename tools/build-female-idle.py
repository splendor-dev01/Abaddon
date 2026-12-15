"""Build the relaxed female idle for merging into the authored, fully animated game GLB."""
import bpy, bmesh, math, os
from mathutils import Vector, Quaternion
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT=os.path.join(ROOT,'.cache','female-idle'); os.makedirs(OUT,exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT,'assets-src/duo/duo_female_raw.glb'))
rig=bpy.data.objects['duo_female_rig']
if rig.animation_data: rig.animation_data_clear()
for pb in rig.pose.bones:
    pb.location = (0, 0, 0)
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.scale = (1, 1, 1)
for o in list(bpy.data.objects):
    if o.type=='MESH' and (o.name.startswith('ar_') or o.name=='Icosphere'): bpy.data.objects.remove(o,do_unlink=True)
body=bpy.data.objects['duo_female']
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
for name,ang in [('LeftArm',0.43),('RightArm',-0.43)]:
    bone=rig.pose.bones[name]; axis=bone.bone.matrix_local.to_3x3().inverted() @ Vector((0,1,0));
    bone.rotation_mode='QUATERNION'; bone.rotation_quaternion=Quaternion(axis,ang)
bpy.context.view_layer.update()
# Bake a neutral, two-second idle from the rigged rest pose.
for action in list(bpy.data.actions): bpy.data.actions.remove(action)
for frame in (1,31,61):
    # Subtle breathing in the upper torso, while the feet and hips stay planted.
    spine=rig.pose.bones.get('Spine1')
    spine.rotation_quaternion=Quaternion((1,0,0), 0.014 if frame == 31 else 0.0)
    for bone in rig.pose.bones:
        bone.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=bone.name)
        bone.keyframe_insert(data_path='location', frame=frame, group=bone.name)
rig.animation_data.action.name='idle'
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True); bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,'female_idle_scratch.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_step=1,export_extras=True)
