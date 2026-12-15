"""Build ABADDON's human characters from CC0 data, headless in Blender (pip package `bpy`).

Inputs (all vendored in assets-src/, see DATA_SOURCES.md):
  makehuman/base.obj            CC0 MakeHuman base mesh (decimetres, y up)
  makehuman/targets/*.target    CC0 macro shape targets (gender, age, muscle, weight, ethnicity)
  makehuman/rig/*.json          CC0 MPFB2 'cmu_mb' skeleton definition and skinning weights
  mocap/cmu/*.bvh               CMU Graphics Lab motion capture (BVH conversion, T-pose first frame)

  makehuman/system/            CC0 MakeHuman 1.1 skins, hair, eyebrows, eyelashes and clothes (.mhclo proxies)

Outputs: public/assets/characters/<name>.glb : skinned body + skeleton + retargeted animation clips.

This script reads those files as data. It does not import or run any third-party Python code.
Run:  python -I tools/characters/build_humans.py [--only name,...]
"""
import bpy, json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # our own outfits.py (python -I drops it)
import outfits, mhproxy, faction, armor, duo
from mathutils import Vector, Quaternion, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'assets-src')
MH = os.path.join(SRC, 'makehuman')
OUT = os.environ.get('ABADDON_CHARACTER_OUT', os.path.join(ROOT, 'public', 'assets', 'characters'))
SCALE = 0.1  # MakeHuman decimetres -> metres

# ---------------------------------------------------------------- characters to build
# gender 0 female .. 1 male; age 0.5 = 25 years, 1 = 90 years; muscle/weight 0..1 (0.5 average)
# ethnic: (african, asian, caucasian) proportions summing to 1
CHARACTERS = {
    # playable bases (athletic)
    'player_male':   dict(gender=1.0, age=0.5,  muscle=0.80, weight=0.55, ethnic=(0.34, 0.33, 0.33)),
    'player_female': dict(gender=0.0, age=0.5,  muscle=0.70, weight=0.45, ethnic=(0.34, 0.33, 0.33)),
    # streetwear playable pair of the W 125th St slice (street.html), after the ABADDON character turnaround
    'street_male':   dict(gender=1.0, age=0.45, muscle=0.62, weight=0.42, ethnic=(0.9, 0.03, 0.07)),
    'street_female': dict(gender=0.0, age=0.44, muscle=0.52, weight=0.36, ethnic=(0.9, 0.03, 0.07)),
    # civilians: ordinary bodies of different ages and builds
    # faction characters (Hero, Team Save the World; Destroyer, Team Destroy the World), after the "Choose your side" art
    'hero':          dict(gender=1.0, age=0.46, muscle=0.82, weight=0.5, ethnic=(0.92, 0.02, 0.06)),
    'destroyer':     dict(gender=0.0, age=0.44, muscle=0.72, weight=0.36, ethnic=(0.55, 0.05, 0.40)),
    # the same two characters in the other gender (picked with Body on the setup screen)
    'hero_f':        dict(gender=0.0, age=0.45, muscle=0.7, weight=0.42, ethnic=(0.9, 0.03, 0.07)),
    'destroyer_m':   dict(gender=1.0, age=0.43, muscle=0.8, weight=0.4, ethnic=(0.6, 0.05, 0.35)),
    # the two players of the owner's character sheet (reference/concepts/target-character-duo.png), textured (duo.py)
    'duo_male':      dict(gender=1.0, age=0.44, muscle=0.6, weight=0.36, ethnic=(0.9, 0.03, 0.07)),
    'duo_female':    dict(gender=0.0, age=0.42, muscle=0.55, weight=0.38, ethnic=(0.88, 0.04, 0.08)),
    'civ_male_a':    dict(gender=1.0, age=0.55, muscle=0.50, weight=0.55, ethnic=(0.8, 0.1, 0.1)),
    'civ_male_b':    dict(gender=1.0, age=0.80, muscle=0.40, weight=0.75, ethnic=(0.1, 0.1, 0.8)),
    'civ_male_c':    dict(gender=0.9, age=0.42, muscle=0.45, weight=0.35, ethnic=(0.1, 0.8, 0.1)),
    'civ_female_a':  dict(gender=0.0, age=0.50, muscle=0.40, weight=0.50, ethnic=(0.1, 0.1, 0.8)),
    'civ_female_b':  dict(gender=0.0, age=0.75, muscle=0.35, weight=0.70, ethnic=(0.8, 0.1, 0.1)),
    'civ_female_c':  dict(gender=0.1, age=0.40, muscle=0.45, weight=0.40, ethnic=(0.1, 0.8, 0.1)),
}

# ---------------------------------------------------------------- mocap clips (CMU subject_trial)
# name: (file, start frame, end frame or None, in_place, loop). Frames at the BVH's 120 fps; sampled to 30 fps.
CLIPS = {
    'idle':   ('40_10.bvh', 120, 600, True,  True),    # "wait for bus"
    'walk':   ('08_01.bvh', None, None, True, True),   # cycle found automatically
    'run':    ('09_01.bvh', None, None, True, True),
    'punch':  ('13_17.bvh', None, None, True, False),  # boxing; best single punch found automatically
    'kick':   ('10_01.bvh', None, None, True, False),  # soccer kick
    'jump':   ('16_01.bvh', None, None, True, False),
    'guard':  ('14_01.bvh', None, None, True, True),   # boxing stance, cycle found automatically
}
# Extra clips for the faction characters only (hero, destroyer): (file, start, end, in_place, loop). CMU has no true
# sprint and no hit reactions; the closest takes are used (fastest run; a flinch from a flying object).
FACTION_CLIPS = {
    'sprint': ('09_06.bvh', None, None, True, True),   # fastest of the CMU run trials, cycle found automatically
    'land':   ('16_05.bvh', 181, 277, True, False),    # forward jump: from the top of the flight to standing again
    'turn_a': ('69_16.bvh', 2, 146, True, False),      # turn in place (hips yaw removed: the game turns the body)
    'turn_b': ('69_18.bvh', 133, 253, True, False),    # turn in place, the other way
    'hit':    ('77_09.bvh', 67, 175, True, False),     # flinch away from a flying object
    'down':   ('90_16.bvh', 253, 541, True, False),    # fall on the face, ending lying down
    'getup':  ('111_06.bvh', 649, 1009, True, False),  # get up from the floor
    'draw':   ('139_05.bvh', 61, 421, True, False),    # pull a gun (weapon handling; no weapon exists in the game yet)
}
FACTION = ('hero', 'destroyer', 'hero_f', 'destroyer_m')
FULL_CLIPS = FACTION + ('duo_male', 'duo_female')  # characters that get the extra clips (weapon draw, sprint...)
# MakeHuman system assets per character (assets-src/makehuman/system, vendored by vendor_mh_system.py).
# skin: skin material; hair/suits/shoes: alternatives a civilian may wear; brows/lashes are always worn.
MALE_FACE = dict(brows='eyebrow001', lashes='eyelashes01')
FEMALE_FACE = dict(brows='eyebrow006', lashes='eyelashes02')
ASSETS = {
    'player_male':   dict(skin='young_caucasian_male', hair=['short02'], **MALE_FACE),
    'player_female': dict(skin='young_caucasian_female', hair=['ponytail01'], **FEMALE_FACE),
    # clothes: outfits.build_street_outfits; hair: the sculpted street_hair, or real (textured strand-card) MakeHuman hair
    'street_male':   dict(skin='young_african_male', hair=['short02', 'afro01', 'short04'], **MALE_FACE),
    'street_female': dict(skin='young_african_female', hair=['braid01', 'ponytail01', 'long01'], **FEMALE_FACE),
    'hero':          dict(skin='young_african_male', hair=[], brows=None, lashes='eyelashes01'),
    'duo_male':      dict(skin='young_african_male', hair=[], brows=None, lashes='eyelashes01'),
    'duo_female':    dict(skin='young_african_female', hair=[], brows=None, lashes='eyelashes02'),
    'destroyer':     dict(skin='young_african_female', hair=[], brows=None, lashes='eyelashes02'),
    'hero_f':        dict(skin='young_african_female', hair=[], brows=None, lashes='eyelashes02'),
    'destroyer_m':   dict(skin='young_african_male', hair=[], brows=None, lashes='eyelashes01'),
    'civ_male_a':    dict(skin='young_african_male', hair=['afro01', 'short04'], suits=['male_casualsuit01', 'male_casualsuit03', 'male_worksuit01'],
                          shoes=['shoes01', 'shoes02'], **MALE_FACE),
    'civ_male_b':    dict(skin='old_caucasian_male', hair=['short04', 'short02'], suits=['male_elegantsuit01', 'male_casualsuit02', 'male_casualsuit04'],
                          shoes=['shoes02', 'shoes03'], **MALE_FACE),
    'civ_male_c':    dict(skin='young_asian_male', hair=['short02', 'short01'], suits=['male_casualsuit05', 'male_casualsuit06', 'male_casualsuit03'],
                          shoes=['shoes01', 'shoes02'], **MALE_FACE),
    'civ_female_a':  dict(skin='young_caucasian_female', hair=['bob01', 'long01', 'ponytail01'], suits=['female_casualsuit01', 'female_elegantsuit01', 'female_sportsuit01'],
                          shoes=['shoes03', 'shoes01'], **FEMALE_FACE),
    'civ_female_b':  dict(skin='middleage_african_female', hair=['bob02', 'short03'], suits=['female_casualsuit02', 'female_elegantsuit01'],
                          shoes=['shoes03', 'shoes01'], **FEMALE_FACE),
    'civ_female_c':  dict(skin='young_asian_female', hair=['ponytail01', 'braid01'], suits=['female_casualsuit01', 'female_casualsuit02', 'female_sportsuit01'],
                          shoes=['shoes03', 'shoes02'], **FEMALE_FACE),
}
SYS = os.path.join(MH, 'system')
BVH_FPS, OUT_FPS = 120, 30
SWING_KEYS = ('UpLeg', 'Leg', 'Foot', 'ToeBase', 'Arm', 'Hand', 'Finger', 'Thumb')
NAME_MAP = {'LeftHandIndex1': 'LeftHandFinger1', 'RightHandIndex1': 'RightHandFinger1'}


def log(*a):
    print('[build_humans]', *a, flush=True)


# ---------------------------------------------------------------- base mesh
def load_obj(path):
    V, VT, F = [], [], []
    group = None
    with open(path) as f:
        for line in f:
            if line.startswith('v '):
                V.append(tuple(map(float, line.split()[1:4])))
            elif line.startswith('vt '):
                VT.append(tuple(map(float, line.split()[1:3])))
            elif line.startswith('g '):
                group = line.split()[1]
            elif line.startswith('f '):
                vs, ts = [], []
                for tok in line.split()[1:]:
                    p = tok.split('/')
                    vs.append(int(p[0]) - 1)
                    ts.append(int(p[1]) - 1 if len(p) > 1 and p[1] else -1)
                F.append((vs, ts, group))
    return V, VT, F


def read_target(path):
    out = []
    with open(path) as f:
        for line in f:
            if not line or line[0] == '#':
                continue
            p = line.split()
            if len(p) == 4:
                out.append((int(p[0]), float(p[1]), float(p[2]), float(p[3])))
    return out


def tri_weights(x, points):
    """Piecewise-linear weights of x between named anchor points [(name, value)], as MakeHuman's macro modifiers do."""
    w = {n: 0.0 for n, _ in points}
    if x <= points[0][1]:
        w[points[0][0]] = 1.0
        return w
    for (n0, v0), (n1, v1) in zip(points, points[1:]):
        if x <= v1:
            t = (x - v0) / (v1 - v0)
            w[n0], w[n1] = 1 - t, t
            return w
    w[points[-1][0]] = 1.0
    return w


def macro_targets(c):
    gw = {'female': 1 - c['gender'], 'male': c['gender']}
    aw = tri_weights(c['age'], [('young', 0.5), ('old', 1.0)])  # adults only
    mw = tri_weights(c['muscle'], [('minmuscle', 0.0), ('averagemuscle', 0.5), ('maxmuscle', 1.0)])
    ww = tri_weights(c['weight'], [('minweight', 0.0), ('averageweight', 0.5), ('maxweight', 1.0)])
    out = {}
    for g, a, m, w in ((g, a, m, w) for g in gw for a in aw for m in mw for w in ww):
        k = gw[g] * aw[a] * mw[m] * ww[w]
        if k > 1e-4:
            out[f'universal-{g}-{a}-{m}-{w}.target'] = k
    for e, ev in zip(('african', 'asian', 'caucasian'), c['ethnic']):
        for g in gw:
            for a in aw:
                k = ev * gw[g] * aw[a]
                if k > 1e-4:
                    out[f'{e}-{g}-{a}.target'] = k
    return out


_TARGET_CACHE = {}


def morphed_vertices(V, c):
    P = [list(v) for v in V]
    for name, k in macro_targets(c).items():
        if name not in _TARGET_CACHE:
            _TARGET_CACHE[name] = read_target(os.path.join(MH, 'targets', name))
        for i, dx, dy, dz in _TARGET_CACHE[name]:
            P[i][0] += dx * k; P[i][1] += dy * k; P[i][2] += dz * k
    return P


def to_blender(p):  # obj y-up decimetres -> Blender z-up metres
    return Vector((p[0] * SCALE, -p[2] * SCALE, p[1] * SCALE))


# ---------------------------------------------------------------- human build
KEEP_GROUPS = {'body', 'helper-l-eye', 'helper-r-eye'}


def build_human(name, c, V, VT, F, rig, weights, skin_tex=None):
    P = morphed_vertices(V, c)
    world = [to_blender(p) for p in P]
    # joint marker cubes -> joint centres
    cube_verts = {}
    for vs, _, g in F:
        if g and g.startswith('joint-'):
            cube_verts.setdefault(g, set()).update(vs)
    joint = {g: sum((world[i] for i in s), Vector()) / len(s) for g, s in cube_verts.items()}
    # mesh subset
    faces = [(vs, ts, g) for vs, ts, g in F if g in KEEP_GROUPS]
    used = sorted({i for vs, _, _ in faces for i in vs})
    remap = {old: new for new, old in enumerate(used)}
    floor = min(world[i].z for i in used)
    shift = Vector((0, 0, -floor))
    me = bpy.data.meshes.new(name)
    me.from_pydata([world[i] + shift for i in used], [], [[remap[i] for i in vs] for vs, _, _ in faces])
    uv = me.uv_layers.new(name='UVMap')
    li = 0
    for vs, ts, _ in faces:
        for t in ts:
            uv.data[li].uv = VT[t] if t >= 0 else (0, 0)
            li += 1
    # Eyes: MakeHuman's eye helpers carry UVs in the body atlas, not in the eye texture's layout, which made them
    # sample plain white (no iris). Project each eyeball onto the texture instead: an azimuthal projection about the
    # eye's forward axis, centred on the texture's first eyeball (iris facing forward, 90 degrees = eyeball radius).
    EYE_C, EYE_R = (0.703, 0.712), 0.25
    for side in ('helper-l-eye', 'helper-r-eye'):
        ev = {i for vs, _, g in faces if g == side for i in vs}
        cen = sum((world[i] for i in ev), Vector()) / max(1, len(ev))
        li = 0
        for vs, ts, g in faces:
            if g == side:
                for k, vi in enumerate(vs):
                    d = (world[vi] - cen).normalized()
                    th = math.acos(max(-1.0, min(1.0, -d.y)))
                    h = math.hypot(d.x, d.z) or 1.0
                    k_ = th / (math.pi / 2) * EYE_R
                    uv.data[li + k].uv = (EYE_C[0] + d.x / h * k_, EYE_C[1] + d.z / h * k_)
            li += len(vs)
    mat_skin = bpy.data.materials.new('Skin')
    mat_skin.diffuse_color = (0.78, 0.57, 0.45, 1)
    mat_eye = bpy.data.materials.new('Eye')
    setup_materials(mat_skin, mat_eye, skin_tex)
    me.materials.append(mat_skin)
    me.materials.append(mat_eye)
    for poly, (_, _, g) in zip(me.polygons, faces):
        poly.material_index = 1 if 'eye' in g else 0
        poly.use_smooth = True
    me.validate()
    body = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(body)

    # skeleton
    arm_data = bpy.data.armatures.new(name + '_rig')
    arm = bpy.data.objects.new(name + '_rig', arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')

    def anchor(spec):
        if spec.get('strategy') == 'CUBE' and spec.get('cube_name') in joint:
            return joint[spec['cube_name']] + shift
        if spec.get('strategy') == 'MEAN':
            ids = spec['vertex_indices']
            return sum((world[i] for i in ids), Vector()) / len(ids) + shift
        raise ValueError('unsupported anchor ' + json.dumps(spec)[:120])

    for bname, b in rig.items():
        eb = arm_data.edit_bones.new(bname)
        eb.head, eb.tail = anchor(b['head']), anchor(b['tail'])
        if (eb.tail - eb.head).length < 1e-4:
            eb.tail = eb.head + Vector((0, 0, 0.02))
        eb.roll = b.get('roll', 0.0)
    for bname, b in rig.items():
        if b['parent']:
            arm_data.edit_bones[bname].parent = arm_data.edit_bones[b['parent']]
    bpy.ops.object.mode_set(mode='OBJECT')

    # skinning weights (indexed on the full base mesh)
    for bname, pairs in weights.items():
        vg = body.vertex_groups.new(name=bname)
        for i, w in pairs:
            j = remap.get(i)
            if j is not None and w > 0:
                vg.add([j], w, 'REPLACE')
    head_vg = body.vertex_groups.get('Head') or body.vertex_groups.new(name='Head')
    eye_verts = {remap[i] for vs, _, g in faces if 'eye' in g for i in vs}
    for j in eye_verts:  # eyes follow the head rigidly
        for vg in body.vertex_groups:
            vg.remove([j])
        head_vg.add([j], 1.0, 'REPLACE')
    body.parent = arm
    mod = body.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm
    return arm, body, P, shift, remap


def setup_materials(skin, eye, skin_tex=None):
    skin.use_nodes = True
    bsdf = skin.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (0.78, 0.57, 0.45, 1)
    if skin_tex:
        tex = skin.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(skin_tex)
        skin.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.55
    eye.use_nodes = True
    nt = eye.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    img = bpy.data.images.load(os.path.join(MH, 'eyes', 'brown_eye.png'))
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.15


# ---------------------------------------------------------------- MakeHuman proxies and texture statistics
def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def image_mean(img, uvs=None):
    """Mean colour of an image in linear RGB: alpha-weighted over all pixels, or sampled at the given UVs."""
    import numpy as np
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    if uvs is not None:
        uv = np.asarray(uvs, dtype=np.float32) % 1.0
        s = px[(uv[:, 1] * (h - 1)).astype(int), (uv[:, 0] * (w - 1)).astype(int)]
        rgb = s[:, :3].mean(axis=0)
    else:
        a = px[..., 3:4]
        rgb = (px[..., :3] * a).sum(axis=(0, 1)) / max(1e-6, float(a.sum()))
    # byte images hold sRGB-encoded values
    return [round(_lin(float(c)), 4) for c in rgb]


def build_mh_pieces(name, ctx, arm, body, P, shift, remap, per_vertex):
    a = ASSETS[name]
    out, tex_avg = [], {}

    def add(kind, asset, piece_name, alpha=False):
        ob, delete = mhproxy.build_proxy(piece_name, os.path.join(SYS, kind, asset, asset + '.mhclo'), P, to_blender, shift,
                                         per_vertex, arm, alpha=alpha)
        ctx.cover[piece_name] = {remap[i] for i in delete if i in remap}
        out.append(ob)
        if alpha:
            tex_avg[piece_name] = image_mean(ob.data.materials[0].node_tree.nodes['Image Texture'].image)
    if a.get('brows'):  # the duo's brows are painted from the drawing
        add('eyebrows', a['brows'], 'mh_brows', alpha=True)
    add('eyelashes', a['lashes'], 'mh_lashes', alpha=True)
    for h in a.get('hair', []):
        add('hair', h, 'mh_hair_' + h, alpha=True)
    for c in a.get('suits', []):
        add('clothes', c, 'mh_suit_' + c)
    for c in a.get('shoes', []):
        add('clothes', c, 'mh_shoes_' + c)
    # skin: mean texel over the skin faces, so the game can tint it to a chosen tone
    me = body.data
    uvl = me.uv_layers[0].data
    uvs = [uvl[li].uv[:] for p in me.polygons if p.material_index == 0 for li in p.loop_indices]
    tex_avg['skin'] = image_mean(me.materials[0].node_tree.nodes['Image Texture'].image, uvs)
    return out, tex_avg


# ---------------------------------------------------------------- retargeting
def import_bvh(path):
    before = set(bpy.data.objects)
    bpy.ops.import_anim.bvh(filepath=path, global_scale=1.0, frame_start=1, use_fps_scale=False,
                            update_scene_fps=False, rotate_mode='NATIVE', axis_forward='-Z', axis_up='Y')
    src = (set(bpy.data.objects) - before).pop()
    return src


def world_rest_rot(obj, bone):
    return (obj.matrix_world.to_quaternion() @ bone.matrix_local.to_quaternion())


def bone_dir_world(obj, bone):
    return (obj.matrix_world.to_3x3() @ (bone.tail_local - bone.head_local)).normalized()


def sample_source(src, frames):
    """World-space rotations of every source bone and the hips position for each frame."""
    scene = bpy.context.scene
    out = []
    mw = src.matrix_world
    for f in frames:
        scene.frame_set(int(f), subframe=f - int(f))
        rots = {pb.name: (mw @ pb.matrix).to_quaternion() for pb in src.pose.bones}
        hips = mw @ src.pose.bones['Hips'].head
        out.append((rots, hips.copy()))
    return out


def face_forward(src, samples):
    """Rotate a clip about the vertical so the actor's average heading is the rest heading (-Y in Blender)."""
    rest = world_rest_rot(src, src.data.bones['Hips'])
    fx = fy = 0.0
    for rots, _ in samples:
        f = (rots['Hips'] @ rest.inverted()) @ Vector((0, -1, 0))
        fx, fy = fx + f.x, fy + f.y
    yaw = math.atan2(fx, -fy)  # angle of the average heading measured from -Y towards +X
    c = Quaternion((0, 0, 1), -yaw)  # rotating by -yaw about Z maps that heading back onto -Y
    return [({n: c @ q for n, q in rots.items()}, c @ hips) for rots, hips in samples]


def unturn(src, samples):
    """Remove the hips' turning from a turn-in-place clip, frame by frame: the body keeps facing forward while the feet
    step round it. The game turns the character itself, so planted feet then stay planted."""
    rest = world_rest_rot(src, src.data.bones['Hips'])

    def yaw(rots):
        f = (rots['Hips'] @ rest.inverted()) @ Vector((0, -1, 0))
        return math.atan2(f.x, -f.y)
    y0, h0 = yaw(samples[0][0]), samples[0][1]
    out = []
    for rots, hips in samples:
        c = Quaternion((0, 0, 1), -(yaw(rots) - y0))
        out.append(({n: c @ q for n, q in rots.items()}, h0 + c @ (hips - h0)))
    return out


def _mirror_name(n):
    for a, b in (('Left', 'Right'), ('LHip', 'RHip'), ('LThumb', 'RThumb')):
        if n.startswith(a):
            return b + n[len(a):]
        if n.startswith(b):
            return a + n[len(b):]
    return n


def mirror_samples(src, samples):
    """Left/right mirror of a clip: mirror each bone's world delta from the T-pose and give it to its twin."""
    rest = {b.name: world_rest_rot(src, b) for b in src.data.bones}
    mq = lambda q: Quaternion((q.w, q.x, -q.y, -q.z))  # reflection through the x = 0 plane
    out = []
    for rots, hips in samples:
        new = {}
        for n, q in rots.items():
            m = _mirror_name(n)
            new[m] = mq(q @ rest[n].inverted()) @ rest[m]
        out.append((new, Vector((-hips.x, hips.y, hips.z))))
    return out


def find_loop(samples, min_len, max_len):
    """Return (start, end) sample indices whose poses match best, for a seamless cycle."""
    names = ['LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftArm', 'RightArm']
    def dist(a, b):
        return sum(1 - abs(a[0][n].dot(b[0][n])) for n in names)
    best = (1e9, 0, min_len)
    n = len(samples)
    for s in range(n // 5, max(n // 5 + 1, n - max_len)):
        for L in range(min_len, max_len + 1):
            if s + L >= n:
                break
            d = dist(samples[s], samples[s + L])
            if d < best[0]:
                best = (d, s, s + L)
    return best[1], best[2]


def find_peak_action(samples, bones, window):
    """Pick the window with the most motion of the given bones (one punch, one kick, one jump)."""
    n = len(samples)
    best, at = -1, 0
    for s in range(0, max(1, n - window)):
        e = 0.0
        for k in range(s, min(n - 1, s + window)):
            for b in bones:
                e += 1 - abs(samples[k][0][b].dot(samples[k + 1][0][b]))
        if e > best:
            best, at = e, s
    return at, min(n - 1, at + window)


def retarget(src, dst_arm, samples, name, in_place, hip_scale):
    """Write an action on dst_arm: world rotation = Rsrc(t) * Rsrc_rest^-1 * Rdst_Tpose."""
    sb, db = src.data.bones, dst_arm.data.bones
    dmw = dst_arm.matrix_world.to_quaternion()
    # destination bone orientation when posed like the source rest (T-pose): swing its direction onto the source's
    t_pose = {}
    for b in db:
        sname = next((k for k, v in NAME_MAP.items() if v == b.name), b.name)
        if sname not in sb:
            continue
        # Only limbs are swung onto the source T-pose. Torso, clavicle and hip-joint bones follow different
        # anatomical conventions in the two skeletons (and some CMU bones are zero-length placeholders whose
        # direction is meaningless), so for those the destination rest pose is taken as matching the source rest.
        if any(k in b.name for k in SWING_KEYS):
            s_bone = sb[sname]
            while s_bone.length < 0.11 and s_bone.parent:  # zero-length placeholder: use the parent's direction
                s_bone = s_bone.parent
            swing = bone_dir_world(dst_arm, b).rotation_difference(bone_dir_world(src, s_bone))
        else:
            swing = Quaternion()
        t_pose[b.name] = (sname, swing @ world_rest_rot(dst_arm, b), world_rest_rot(src, sb[sname]))
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    dst_arm.animation_data_create()
    dst_arm.animation_data.action = action
    order = [b.name for b in db]  # parents come before children in bone order
    hips0 = samples[0][1]
    for fi, (rots, hips) in enumerate(samples):
        world_now = {}
        for bname in order:
            b = db[bname]
            pb = dst_arm.pose.bones[bname]
            if bname in t_pose:
                sname, q_t, q_s_rest = t_pose[bname]
                q_world = rots[sname] @ q_s_rest.inverted() @ q_t
            else:  # unmapped bone keeps its rest relation to its parent
                q_world = world_now[b.parent.name] @ (b.parent.matrix_local.to_quaternion().inverted() @ b.matrix_local.to_quaternion()) if b.parent else world_rest_rot(dst_arm, b)
            world_now[bname] = q_world
            # basis = (parent_world @ parent_rest^-1 @ rest)^-1 @ desired  (all in world, rotation only)
            if b.parent:
                ref = world_now[b.parent.name] @ b.parent.matrix_local.to_quaternion().inverted() @ b.matrix_local.to_quaternion()
            else:
                ref = dmw @ b.matrix_local.to_quaternion()
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = ref.inverted() @ q_world
            pb.keyframe_insert('rotation_quaternion', frame=fi + 1, group=bname)
        # root translation: vertical bob always; horizontal only when not in place
        root = dst_arm.pose.bones['Hips']
        delta = (hips - hips0) * hip_scale
        if in_place:
            delta.x = delta.y = 0.0
        rest_q = (dmw @ db['Hips'].matrix_local.to_quaternion())
        root.location = rest_q.inverted() @ delta
        root.keyframe_insert('location', frame=fi + 1, group='Hips')
    return action


# ---------------------------------------------------------------- main
def main():
    only = None
    if '--only' in sys.argv:
        only = set(sys.argv[sys.argv.index('--only') + 1].split(','))
    os.makedirs(OUT, exist_ok=True)
    V, VT, F = load_obj(os.path.join(MH, 'base.obj'))
    rig = json.load(open(os.path.join(MH, 'rig', 'rig.cmu_mb.json')))
    weights = json.load(open(os.path.join(MH, 'rig', 'weights.cmu_mb.json')))['weights']
    per_vertex = mhproxy.vertex_weights(weights)
    log('base mesh', len(V), 'verts;', len(F), 'faces; rig', len(rig), 'bones')

    # sample all mocap once (source skeleton is shared by every character)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = OUT_FPS
    clip_samples = {}
    clip_travel = {}
    want_faction = only is None or bool(only & set(FULL_CLIPS))
    all_clips = dict(CLIPS, **(FACTION_CLIPS if want_faction else {}))
    for cname, (fname, a, b, in_place, loop) in all_clips.items():
        src = import_bvh(os.path.join(SRC, 'mocap', 'cmu', fname))
        fr = src.animation_data.action.frame_range
        start, end = (a or fr[0] + 1), (b or fr[1])  # frame 1 is the T-pose
        step = BVH_FPS / OUT_FPS
        frames = [start + k * step for k in range(int((end - start) / step))]
        s = sample_source(src, frames)
        if cname == 'guard':
            lo, hi = find_loop(s, int(OUT_FPS * 1.0), int(OUT_FPS * 2.0))
            s = s[lo:hi]
        elif cname == 'sprint':
            lo, hi = find_loop(s, int(OUT_FPS * 0.55), int(OUT_FPS * 0.9))
            s = s[lo:hi]
        elif cname.startswith('turn_'):
            s = unturn(src, s)
        elif cname in ('walk', 'run'):
            lo, hi = find_loop(s, int(OUT_FPS * (0.9 if cname == 'walk' else 0.55)), int(OUT_FPS * (1.4 if cname == 'walk' else 0.9)))
            s = s[lo:hi]
        elif cname == 'punch':
            lo, hi = find_peak_action(s, ['RightForeArm', 'RightArm'], int(OUT_FPS * 0.7)); s = s[lo:hi]
        elif cname == 'kick':
            lo, hi = find_peak_action(s, ['RightUpLeg', 'RightLeg'], int(OUT_FPS * 1.2)); s = s[lo:hi]
        elif cname == 'jump':
            lo, hi = find_peak_action(s, ['LeftUpLeg', 'RightUpLeg', 'LeftArm', 'RightArm'], int(OUT_FPS * 1.4)); s = s[lo:hi]
        s = face_forward(src, s)
        travel = (s[-1][1] - s[0][1]).to_2d().length  # metres the actor covered, before the clip is made in-place
        src_hip_h = (src.matrix_world @ src.data.bones['Hips'].head_local).z - min((src.matrix_world @ bb.tail_local).z for bb in src.data.bones)
        clip_samples[cname] = (src.name, s, in_place, src_hip_h)
        clip_travel[cname] = travel / max(1e-6, (len(s) - 1) / OUT_FPS) / src_hip_h  # ground speed per metre of hip height
        log(f'clip {cname}: {fname} {len(s)} frames ({len(s)/OUT_FPS:.2f}s)')
        if cname == 'punch':
            clip_samples['punch_l'] = (src.name, mirror_samples(src, s), in_place, src_hip_h)
    for sname, *_ in clip_samples.values():  # source actions must not be exported with the characters
        src = bpy.data.objects[sname]
        act = src.animation_data.action
        if act:  # mirrored clips share their source with the original
            src.animation_data.action = None
            bpy.data.actions.remove(act)

    for name, c in CHARACTERS.items():
        if only and name not in only:
            continue
        # fresh scene keeps the BVH sources (they live in bpy.data); remove previous characters
        for o in list(bpy.data.objects):
            if o.type != 'ARMATURE' or o.name.endswith('_rig'):
                if o.name not in [v[0] for v in clip_samples.values()]:
                    bpy.data.objects.remove(o, do_unlink=True)
        for a in list(bpy.data.actions):
            if a.use_fake_user:
                bpy.data.actions.remove(a)
        for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.armatures):
            for d in list(coll):
                if d.users == 0 and d.name != 'Outfit':  # outfits.py keeps one shared 'Outfit' material
                    coll.remove(d)  # leftovers of the previous character, so names stay unsuffixed
        skin = ASSETS[name]['skin']
        # The isolated male study aims for the reference's slimmer, youthful build.
        if name == 'duo_male' and os.environ.get('ABADDON_MALE_STUDY') == '1':
            c = {**c, 'muscle': 0.38, 'weight': 0.33}
        arm, body, P, shift, remap = build_human(name, c, V, VT, F, rig, weights, os.path.join(SYS, 'skins', skin, skin + '_diffuse.jpg'))
        ctx = outfits.Ctx(arm, body)
        outfits.add_extra_bones(arm, ctx)
        outfits.tag_body_regions(ctx)
        if name in FACTION:
            extra = faction.build_faction_outfits(ctx, name)
        elif name.startswith('player'):
            extra = outfits.build_player_outfits(ctx)
        elif name.startswith('street'):
            extra = outfits.build_street_outfits(ctx, c['gender'] < 0.5)
        elif name.startswith('duo'):
            extra = duo.build_duo(ctx, c['gender'] < 0.5, os.path.join(SYS, 'skins', skin, skin + '_diffuse.jpg'))
        else:
            extra = outfits.build_civilian_outfits(ctx, c['gender'] < 0.5)
        # tactical armour (src/conflict/arms.ts) for the characters players and bots fight as
        if name in FACTION or name.startswith('street') or name.startswith('duo'):
            extra += armor.build_armor(ctx, c['gender'] < 0.5)
        mh_pieces, tex_avg = build_mh_pieces(name, ctx, arm, body, P, shift, remap, per_vertex)
        extra += mh_pieces
        for o in extra:
            log('  piece', o.name, len(o.data.vertices), 'verts,', len(ctx.cover.get(o.name, ())), 'body verts covered')
        cover_bits = outfits.tag_body_cover(ctx, extra)
        dst_hip_h = (arm.matrix_world @ arm.data.bones['Hips'].head_local).z
        for cname, (sname, s, in_place, src_hip_h) in clip_samples.items():
            if cname in FACTION_CLIPS and name not in FULL_CLIPS:
                continue
            retarget(bpy.data.objects[sname], arm, s, cname, in_place, dst_hip_h / src_hip_h)
        arm['abaddon'] = json.dumps({'hipHeight': round(dst_hip_h, 4), 'cover': cover_bits, 'texAvg': tex_avg,
                                     'clipSpeed': {k: round(v * dst_hip_h, 3) for k, v in clip_travel.items()
                                                   if name in FULL_CLIPS or k not in FACTION_CLIPS}})
        arm.animation_data.action = None  # rest pose stays the bind pose; the exporter samples each action
        # export only this character
        for o in bpy.context.scene.objects:
            o.select_set(o in (arm, body) or o in extra)
        bpy.context.view_layer.objects.active = arm
        path = os.path.join(OUT, name + '.glb')
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_animations=True,
                                  export_animation_mode='ACTIONS', export_force_sampling=True, export_frame_step=1,
                                  export_skins=True, export_morph=False, export_apply=False, export_yup=True,
                                  export_image_format='AUTO', export_texcoords=True, export_normals=True, export_attributes=True, export_extras=True)
        log('wrote', path, os.path.getsize(path) // 1024, 'KB')
        if name.startswith('duo') and not os.environ.get('ABADDON_SKIP_BLEND'):  # the editable source scene (textures referenced from assets-src/duo/tex)
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SRC, 'duo', name + '.blend'), copy=True, relative_remap=True)
            log('wrote', name + '.blend')


main()
