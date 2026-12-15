"""Evaluate isolated male study shoes against the neutral floor in Blender.

Checks the idle and selected grounded clips at half-frame intervals. This is not
an in-engine collision, foot sliding, or full animation review.
"""
import bpy, math, pathlib
root = pathlib.Path(__file__).resolve().parents[2]
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(root / 'character-preview/male_villain_working.glb'))
rig = bpy.data.objects['duo_male_rig']
shoes = bpy.data.objects['duo_shoes']
deps = bpy.context.evaluated_depsgraph_get()
for name in ('idle', 'guard', 'walk', 'punch', 'punch_l', 'kick'):
    action = bpy.data.actions[name]
    rig.animation_data.action = action
    start, end = action.frame_range
    values = []
    for i in range(math.ceil(start*2), math.floor(end*2)+1):
        frame = i / 2
        bpy.context.scene.frame_set(math.floor(frame), subframe=frame-math.floor(frame))
        obj = shoes.evaluated_get(deps)
        mesh = obj.to_mesh()
        values.append(min((obj.matrix_world @ v.co).z for v in mesh.vertices))
        obj.to_mesh_clear()
    assert values and min(values) > -0.025 and max(values) < 0.02, (name, min(values), max(values))
    print(f'{name}: sole height {min(values):.4f}..{max(values):.4f} m')
print('Grounded study clip sample checks passed.')
