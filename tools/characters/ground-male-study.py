"""Ground the isolated male study's guard, walk, punch and kick clips using the evaluated shoe mesh.

Run with Blender's Python after merge-male-study-idle.py. This patches only Hips
translation in these non-airborne clips; jump, running and the live game
are deliberately untouched. Each output is appended as a new GLB accessor because
mirrored animations can share the original data.
"""
import bpy, json, math, os, pathlib, struct

root = pathlib.Path(__file__).resolve().parents[2]
source = root / '.cache/male-improved/duo_male_idle.glb'
out = root / '.cache/male-improved/duo_male_grounded.glb'
b = source.read_bytes()
n = struct.unpack_from('<I', b, 12)[0]
j = json.loads(b[20:20+n])
data = bytearray(b[28+n:])

def unpack_accessor(idx, count):
    acc = j['accessors'][idx]
    view = j['bufferViews'][acc['bufferView']]
    assert acc['componentType'] == 5126 and 'byteStride' not in view
    pos = view.get('byteOffset', 0) + acc.get('byteOffset', 0)
    return [struct.unpack_from('<' + 'f' * count, data, pos + i * 4 * count)
            for i in range(acc['count'])]

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(source))
rig = bpy.data.objects['duo_male_rig']
shoes = bpy.data.objects['duo_shoes']
deps = bpy.context.evaluated_depsgraph_get()
scene = bpy.context.scene
# The neutral idle's outsole sits at -4mm. Use that same plane so blends don't pop.
floor = -0.004
for name in ('guard', 'walk', 'punch', 'punch_l', 'kick'):
    anim = next(a for a in j['animations'] if a['name'] == name)
    channel = next(c for c in anim['channels'] if c['target']['path'] == 'translation'
                   and j['nodes'][c['target']['node']]['name'] == 'Hips')
    sampler = anim['samplers'][channel['sampler']]
    times = unpack_accessor(sampler['input'], 1)
    values = unpack_accessor(sampler['output'], 3)
    assert len(times) == len(values) and sampler.get('interpolation', 'LINEAR') == 'LINEAR'
    rig.animation_data.action = bpy.data.actions[name]
    result = []
    shifts = []
    for (t,), value in zip(times, values):
        frame = t * scene.render.fps / scene.render.fps_base
        scene.frame_set(math.floor(frame), subframe=frame-math.floor(frame))
        ob = shoes.evaluated_get(deps)
        mesh = ob.to_mesh()
        bottom = min((ob.matrix_world @ v.co).z for v in mesh.vertices)
        ob.to_mesh_clear()
        correction = floor - bottom
        # These grounded clips should never require a large displacement.
        if abs(correction) > 0.20:
            raise ValueError(f'{name} frame {frame}: unexpected correction {correction}')
        result.append((value[0], value[1] + correction, value[2]))
        shifts.append(correction)
    while len(data) % 4:
        data.append(0)
    offset = len(data)
    for xyz in result:
        data.extend(struct.pack('<3f', *xyz))
    view_idx = len(j['bufferViews'])
    j['bufferViews'].append({'buffer': 0, 'byteOffset': offset, 'byteLength': len(result)*12})
    accessor_idx = len(j['accessors'])
    j['accessors'].append({'bufferView': view_idx, 'componentType': 5126, 'count': len(result), 'type': 'VEC3'})
    sampler['output'] = accessor_idx
    print(f'{name}: {len(result)} samples, adjustment {min(shifts):.3f}..{max(shifts):.3f}m')

j['buffers'][0]['byteLength'] = len(data)
payload = json.dumps(j, separators=(',', ':')).encode()
payload += b' ' * (-len(payload) % 4)
data += b'\0' * (-len(data) % 4)
out.write_bytes(struct.pack('<4sII', b'glTF', 2, 12+8+len(payload)+8+len(data)) +
                struct.pack('<I4s', len(payload), b'JSON') + payload +
                struct.pack('<I4s', len(data), b'BIN\0') + data)
print('Saved', out)
