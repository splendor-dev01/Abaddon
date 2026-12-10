"""Original armour, clothing, hair and headgear for ABADDON's characters, generated in Blender from the body itself.

Two kinds of geometry, both skinned to the character's skeleton so they deform with every animation:
  * shells: a region of the body surface copied, pushed out along its normals, decimated and given an inward rim
    (suits, chest plates, coats, trousers, shirts, shoes, short hair). They fit every body shape exactly.
  * rigid parts: modelled primitives bound to one or a few bones (pauldrons, helmets, horns, wings, halo, skirts).

Every face carries a material *role* (exported as the vertex attribute `_role`), so the game colours a whole
character with one material and a palette: skin, suit, armour, accent, metal trim, glow, cloth, leather, hair...
The body gets `_region` (head, torso, upper arm...) so the game can paint covered regions as suit or hide them.
"""
import bpy, bmesh, math
from mathutils import Vector, Matrix, Quaternion

# material roles (index into the game's palette; keep in sync with src/characters/humans.ts)
SKIN, SUIT, ARMOR, ACCENT, TRIM, GLOW, CLOTH, CLOTH2, LEATHER, HAIR, DARK = range(11)
REGIONS = ['head', 'neck', 'torso', 'pelvis', 'upperarm', 'forearm', 'hand', 'thigh', 'shin', 'foot']
R = {n: i for i, n in enumerate(REGIONS)}


def bone_region(b):
    if b in ('Head', 'Neck1'):
        return 'head'
    if b == 'Neck':
        return 'neck'
    if b in ('LowerBack', 'Spine', 'Spine1') or b.endswith('Shoulder'):
        return 'torso'
    if b == 'Hips' or b.endswith('HipJoint'):
        return 'pelvis'
    if 'ForeArm' in b:
        return 'forearm'
    if b.endswith('Arm'):
        return 'upperarm'
    if 'Hand' in b or 'Finger' in b or 'Thumb' in b:
        return 'hand'
    if 'UpLeg' in b:
        return 'thigh'
    if b.endswith('Leg'):
        return 'shin'
    return 'foot'


class Ctx:
    """Landmarks and per-vertex data of one built body (rest pose, metres, z up, front = -Y, character left = +X)."""

    def __init__(self, arm, body):
        self.arm, self.body = arm, body
        me = body.data
        names = [g.name for g in body.vertex_groups]
        self.co = [v.co.copy() for v in me.vertices]
        self.no = [v.normal.copy() for v in me.vertices]
        self.bone = []
        for v in me.vertices:
            best = max(v.groups, key=lambda g: g.weight, default=None)
            self.bone.append(names[best.group] if best else 'Hips')
        self.region = [R[bone_region(b)] for b in self.bone]
        eye = {i for p in me.polygons if p.material_index == 1 for i in p.vertices}
        for i in eye:
            self.region[i] = R['head']
        self.eye = eye
        B = arm.data.bones
        h = lambda n: B[n].head_local.copy()
        self.hip, self.spine1, self.neck, self.head = h('Hips'), h('Spine1'), h('Neck'), h('Head')
        self.sh, self.el, self.wr = h('LeftArm'), h('LeftForeArm'), h('LeftHand')
        self.up, self.kn, self.an, self.toe = h('LeftUpLeg'), h('LeftLeg'), h('LeftFoot'), h('LeftToeBase')
        self.top = max(c.z for c in self.co)
        hv = [self.co[i] for i in range(len(self.co)) if self.region[i] == R['head'] and i not in eye]
        self.hc = sum(hv, Vector()) / len(hv)  # head centre
        self.hr = Vector((max(abs(c.x - self.hc.x) for c in hv), max(abs(c.y - self.hc.y) for c in hv),
                          max(abs(c.z - self.hc.z) for c in hv)))
        self.eye_z = sum((self.co[i].z for i in eye), 0.0) / max(1, len(eye))
        self.face_y = min(c.y for c in hv)  # nose tip (front)
        tv = [self.co[i] for i in range(len(self.co)) if self.region[i] == R['torso']]
        self.chest_y = min(c.y for c in tv if c.z > self.spine1.z - 0.05)  # chest front
        self.back_y = max(c.y for c in tv)
        self.waist = self.hip.z + 0.08
        self.vg_names = names
        self.collect = None  # set of covered body vertices while a piece is being built
        self.cover = {}  # piece name -> covered body vertex indices

    def f(self, i):
        """Vertex i normalised by body landmarks: (side x, front y, height fraction)."""
        return self.co[i]


# ---------------------------------------------------------------- bmesh helpers
def _role_layer(bm):
    return bm.faces.layers.int.get('role') or bm.faces.layers.int.new('role')


def _finish(name, bm, ctx, parent_arm, weight_fn=None):
    """bmesh -> skinned object with _role point attribute (split at role borders)."""
    rl = _role_layer(bm)
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.link_faces[0][rl] != e.link_faces[1][rl]]
    if edges:
        bmesh.ops.split_edges(bm, edges=edges)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    roles = [0.0] * len(me.vertices)
    fr = [f[rl] for f in bm.faces]
    for p, r in zip(me.polygons, fr):
        p.use_smooth = True
        for vi in p.vertices:
            roles[vi] = float(r)
    bm.free()
    if '_region' in me.attributes:  # shells inherit the body's region tags; pieces do not need them
        me.attributes.remove(me.attributes['_region'])
    at = me.attributes.new('_role', 'FLOAT', 'POINT')
    at.data.foreach_set('value', roles)
    me.materials.append(outfit_material())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for n in ctx.vg_names:
        if n not in ob.vertex_groups:
            ob.vertex_groups.new(name=n)
    if weight_fn:
        for v in me.vertices:
            for bn, w in weight_fn(v.co):
                g = ob.vertex_groups.get(bn) or ob.vertex_groups.new(name=bn)
                g.add([v.index], w, 'REPLACE')
    ob.parent = parent_arm
    m = ob.modifiers.new('Armature', 'ARMATURE')
    m.object = parent_arm
    return ob


_OUTFIT_MAT = {}


def outfit_material():
    m = _OUTFIT_MAT.get('m')
    if m is None or m.name not in bpy.data.materials:
        m = bpy.data.materials.new('Outfit')
        m.diffuse_color = (0.6, 0.6, 0.6, 1)
        _OUTFIT_MAT['m'] = m
    return m


# ---------------------------------------------------------------- shells
def shell(ctx, name, vpred, offset, role_fn, rim=None, rim_role=None, decimate=0.45, rim_out=0.0, relax=10):
    """Copy the body faces whose vertices all satisfy vpred(i), push them out by offset (m, or fn(co)), give each
    face a role (role_fn(center, normal)) at full resolution, split at role borders so panel lines stay crisp,
    decimate, and close the border with an inward rim. The body vertices it fully covers are recorded so the game
    can hide the skin underneath (no poke-through)."""
    body = ctx.body
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    ok = [vpred(i) and i not in ctx.eye for i in range(len(bm.verts))]
    kept = {f for f in bm.faces if all(ok[v.index] for v in f.verts)}
    if ctx.collect is not None:
        # interior vertices (every face around them is under the shell), eroded by two rings so that no body face
        # that reaches past the (relaxed) border is hidden: the shader hides faces by one corner's flag
        inner = {v for v in bm.verts if v.link_faces and all(f in kept for f in v.link_faces)}
        for _ in range(2):
            inner = {v for v in inner if all(e.other_vert(v) in inner for e in v.link_edges)}
        ctx.collect.update(v.index for v in inner)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in kept], context='FACES_ONLY')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    # relax the border: a selection made of whole faces has stair steps; slide border vertices towards the
    # average of their border neighbours so hems and necklines become smooth curves
    for _ in range(relax):
        moves = {}
        for v in bm.verts:
            if v.is_boundary:
                nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
                if len(nb) == 2:
                    moves[v] = v.co * 0.4 + (nb[0].co + nb[1].co) * 0.3
        for v, c in moves.items():
            v.co = c
    bm.normal_update()
    # the relaxed border cuts chords under the skin: lift the outer two rings further so the body cannot poke out
    ring1 = {v for v in bm.verts if v.is_boundary}
    ring2 = {e.other_vert(v) for v in ring1 for e in v.link_edges} - ring1
    for v in bm.verts:
        off = offset(v.co) if callable(offset) else offset
        off *= 2.2 if v in ring1 else (1.5 if v in ring2 else 1.0)
        v.co += v.normal * off
    bm.normal_update()
    rl = _role_layer(bm)
    for f in bm.faces:
        f[rl] = role_fn(f.calc_center_median(), f.normal)
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.link_faces[0][rl] != e.link_faces[1][rl]]
    if edges:
        bmesh.ops.split_edges(bm, edges=edges)
    me = bpy.data.meshes.new(name + '_tmp')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name + '_tmp', me)
    bpy.context.scene.collection.objects.link(ob)
    for g in body.vertex_groups:  # same group order -> deform layer indices stay valid
        ob.vertex_groups.new(name=g.name)
    if decimate and decimate < 1:
        d = ob.modifiers.new('Decimate', 'DECIMATE')
        d.ratio = decimate
        dg = bpy.context.evaluated_depsgraph_get()
        me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        ob.modifiers.remove(d)
        old = ob.data
        ob.data = me2
        bpy.data.meshes.remove(old)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bpy.data.objects.remove(ob, do_unlink=True)
    rl = _role_layer(bm)
    bm.normal_update()
    if rim is None:  # thin fabric needs no rim (it would only fray at the border); armour gets a thick edge
        rim = offset * 0.9 if not callable(offset) and offset >= 0.012 else 0.0
    if rim > 0:
        # only the true outline gets a rim (role splits are boundaries too, but have a twin edge in the same place)
        key = lambda e: tuple(sorted((tuple(round(c, 5) for c in e.verts[0].co), tuple(round(c, 5) for c in e.verts[1].co))))
        count = {}
        for e in bm.edges:
            if e.is_boundary:
                count[key(e)] = count.get(key(e), 0) + 1
        bnd = [e for e in bm.edges if e.is_boundary and count[key(e)] == 1]
        nrm = {}
        for e in bnd:
            for v in e.verts:
                nrm[(round(v.co.x, 5), round(v.co.y, 5), round(v.co.z, 5))] = v.normal.copy()
        if bnd:
            ret = bmesh.ops.extrude_edge_only(bm, edges=bnd)
            for g in ret['geom']:
                if isinstance(g, bmesh.types.BMVert):
                    n = nrm.get((round(g.co.x, 5), round(g.co.y, 5), round(g.co.z, 5)))
                    if n is not None:
                        g.co += n * (rim_out - rim)
                elif isinstance(g, bmesh.types.BMFace):
                    g[rl] = rim_role if rim_role is not None else TRIM
    return _finish(name, bm, ctx, ctx.arm)  # weights came through the bmesh deform layer


def rigid(ctx, name, build, weight_fn):
    """Modelled part: build(bm, rl) adds geometry (setting face roles); weight_fn(co) -> [(bone, w)]."""
    bm = bmesh.new()
    rl = _role_layer(bm)
    build(bm, rl)
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _finish(name, bm, ctx, ctx.arm, weight_fn)


def _new_faces(bm, before):
    return [f for f in bm.faces if f.index < 0 or f not in before]


def add_prim(bm, rl, kind, M, role, **kw):
    before = set(bm.faces)
    if kind == 'sphere':
        bmesh.ops.create_uvsphere(bm, u_segments=kw.get('u', 16), v_segments=kw.get('v', 10), radius=1.0, matrix=M)
    elif kind == 'cube':
        bmesh.ops.create_cube(bm, size=1.0, matrix=M)
    elif kind == 'cone':
        bmesh.ops.create_cone(bm, cap_ends=True, segments=kw.get('u', 10), radius1=kw.get('r1', 1.0),
                              radius2=kw.get('r2', 0.0), depth=1.0, matrix=M)
    elif kind == 'cyl':
        bmesh.ops.create_cone(bm, cap_ends=kw.get('caps', True), segments=kw.get('u', 14), radius1=1.0,
                              radius2=kw.get('r2', 1.0), depth=1.0, matrix=M)
    faces = [f for f in bm.faces if f not in before]
    for f in faces:
        f[rl] = role(f) if callable(role) else role
    if kw.get('bevel') and kind == 'cube':
        edges = list({e for f in faces for e in f.edges})
        bmesh.ops.bevel(bm, geom=edges, offset=kw['bevel'], segments=2, affect='EDGES', profile=0.5)
        for f in bm.faces:
            if f not in before and f[rl] == 0 and role != 0:
                f[rl] = role(f) if callable(role) else role
    return faces


def trs(loc, scale, rot=None):
    """Matrix from location, per-axis scale and an optional rotation (Quaternion or Euler-like tuple)."""
    R4 = Matrix.Identity(4)
    if rot is not None:
        q = rot if isinstance(rot, Quaternion) else Quaternion(Vector((1, 0, 0)), rot[0]) @ Quaternion(Vector((0, 1, 0)), rot[1]) @ Quaternion(Vector((0, 0, 1)), rot[2])
        R4 = q.to_matrix().to_4x4()
    S = Matrix.Diagonal((*scale, 1))
    return Matrix.Translation(loc) @ R4 @ S


def aim(a, b):
    """Quaternion turning +Z onto the direction a->b."""
    return Vector((0, 0, 1)).rotation_difference((b - a).normalized())


def mirror(v):
    return Vector((-v.x, v.y, v.z))


def side_bone(co, left, right):
    return left if co.x > 0 else right


# ---------------------------------------------------------------- region predicates
def in_regions(ctx, *names):
    ids = {R[n] for n in names}
    return lambda i: ctx.region[i] in ids


def where(ctx, *names, zmin=-9, zmax=9, pred=None):
    ids = {R[n] for n in names}
    return lambda i: ctx.region[i] in ids and zmin <= ctx.co[i].z <= zmax and (pred is None or pred(ctx.co[i], ctx.no[i]))


# ---------------------------------------------------------------- pieces shared by several sets
def boots(ctx, name, role=LEATHER, height=0.33, off=0.012, cuff=ACCENT):
    top = ctx.an.z + (ctx.kn.z - ctx.an.z) * height
    return shell(ctx, name, where(ctx, 'foot', 'shin', zmax=top), off,
                 lambda c, n: cuff if c.z > top - 0.025 else (DARK if c.z < 0.025 else role), decimate=0.5)


def gloves(ctx, name, role=LEATHER):
    wr = ctx.wr
    return shell(ctx, name, lambda i: ctx.region[i] == R['hand'] or (ctx.region[i] == R['forearm'] and abs(ctx.co[i].x) > abs(wr.x) - 0.04),
                 0.004, lambda c, n: role, decimate=0.6, rim=0.003)


def belt(ctx, name, role=TRIM, glow=True, z0=None, h=0.06):
    z0 = ctx.hip.z + 0.02 if z0 is None else z0
    def rf(c, n):
        if glow and abs(c.x) < 0.035 and c.y < 0:
            return GLOW
        return role
    return shell(ctx, name, where(ctx, 'pelvis', 'torso', 'thigh', zmin=z0, zmax=z0 + h), 0.02, rf, decimate=0.6, rim=0.015)


def chest_plate(ctx, name, off, pattern, zmin=None, decimate=0.4):
    zmin = ctx.waist + 0.02 if zmin is None else zmin
    return shell(ctx, name, where(ctx, 'torso', zmin=zmin), off, pattern, decimate=decimate, rim_role=TRIM)


def pauldrons(ctx, name, scale=1.0, role=ARMOR, spikes=0, layers=2, edge=TRIM):
    sh = ctx.sh

    def build(bm, rl):
        for sgn in (1, -1):
            c = Vector((sh.x * sgn + 0.025 * sgn, sh.y, sh.z + 0.03))
            for k in range(layers):
                s = scale * (1.0 - 0.18 * k)
                cc = c + Vector((0.035 * k * sgn, 0, -0.055 * k))
                add_prim(bm, rl, 'sphere', trs(cc, (0.095 * s, 0.115 * s, 0.075 * s), (0, -0.35 * sgn, 0)),
                         lambda f, k=k, cc=cc: edge if (f.calc_center_median() - cc).z < -0.035 * scale else role, u=18, v=10)
            for j in range(spikes):
                base = c + Vector((0.02 * sgn, (j - (spikes - 1) / 2) * 0.05, 0.05 * scale))
                tip = base + Vector((0.07 * sgn, (j - (spikes - 1) / 2) * 0.03, 0.12)) * scale
                q = aim(base, tip)
                add_prim(bm, rl, 'cone', trs((base + tip) / 2, (0.025 * scale, 0.025 * scale, (tip - base).length), q), ACCENT, u=8)

    return rigid(ctx, name, build, lambda co: [('LeftArm' if co.x > 0 else 'RightArm', 0.55),
                                               ('LeftShoulder' if co.x > 0 else 'RightShoulder', 0.45)])


def knee_guards(ctx, name, role=ACCENT, size=1.0, spike=False):
    kn = ctx.kn

    def build(bm, rl):
        for sgn in (1, -1):
            c = Vector((kn.x * sgn, kn.y - 0.06, kn.z + 0.01))
            add_prim(bm, rl, 'sphere', trs(c, (0.055 * size, 0.035 * size, 0.07 * size)), role, u=12, v=8)
            if spike:
                add_prim(bm, rl, 'cone', trs(c + Vector((0, -0.07, 0.02)), (0.02, 0.02, 0.09), (math.radians(-80), 0, 0)), TRIM, u=8)

    return rigid(ctx, name, build, lambda co: [('LeftLeg' if co.x > 0 else 'RightLeg', 1.0)])


def skirt(ctx, name, z_top, z_bot, flare, role_fn, open_front=0.0, segs=28, rings=6, rad_extra=0.015, plates=0):
    """Tube from the waist down (coat tails, tassets, skirts), weighted from Hips to the thighs."""
    pts = [ctx.co[i] for i in range(len(ctx.co)) if ctx.region[i] in (R['pelvis'], R['thigh']) and abs(ctx.co[i].z - z_top) < 0.03]
    cx = sum((p.x for p in pts), 0) / len(pts)
    cy = sum((p.y for p in pts), 0) / len(pts)
    rx = max(abs(p.x - cx) for p in pts) + rad_extra
    ry = max(abs(p.y - cy) for p in pts) + rad_extra

    def build(bm, rl):
        rows = []
        for r in range(rings + 1):
            t = r / rings
            z = z_top + (z_bot - z_top) * t
            k = 1 + flare * t
            row = []
            for s in range(segs):
                a = 2 * math.pi * s / segs  # a = 0 at the front (-Y)
                row.append(bm.verts.new((cx + math.sin(a) * rx * k, cy - math.cos(a) * ry * k, z)))
            rows.append(row)
        for r in range(rings):
            for s in range(segs):
                a = 2 * math.pi * (s + 0.5) / segs
                if open_front and (a < open_front or a > 2 * math.pi - open_front):
                    continue
                if plates and (s % max(1, segs // plates)) == segs // plates - 1:
                    continue  # gaps between tasset plates
                f = bm.faces.new((rows[r][s], rows[r][(s + 1) % segs], rows[r + 1][(s + 1) % segs], rows[r + 1][s]))
                f[rl] = role_fn(r / rings, a)
        # outward normals
        for f in bm.faces:
            f.normal_update()
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])

    def wf(co):
        t = max(0.0, min(1.0, (z_top - co.z) / max(0.01, z_top - z_bot)))
        leg = 'LeftUpLeg' if co.x > cx else 'RightUpLeg'
        side = min(1.0, abs(co.x - cx) / rx) if rx > 0 else 0
        wl = t * (0.35 + 0.45 * side)
        return [('Hips', 1 - wl), (leg, wl)]

    ob = rigid(ctx, name, build, wf)
    return ob


def cape(ctx, name, length, width=0.42, role=CLOTH, edge=ACCENT):
    """Cape on the extra 'Cape' bone (the game swings that bone procedurally)."""
    top = Vector((0, ctx.back_y + 0.03, ctx.neck.z - 0.03))

    def build(bm, rl):
        cols, rows = 8, 8
        grid = []
        for r in range(rows + 1):
            t = r / rows
            row = []
            for c in range(cols + 1):
                u = c / cols - 0.5
                w = width * (0.75 + 0.5 * t)
                bulge = 0.05 * (1 - (2 * u) ** 2)
                row.append(bm.verts.new((u * w, top.y + bulge + 0.04 * t, top.z - length * t)))
            grid.append(row)
        for r in range(rows):
            for c in range(cols):
                f = bm.faces.new((grid[r][c], grid[r + 1][c], grid[r + 1][c + 1], grid[r][c + 1]))
                f[rl] = edge if (c == 0 or c == cols - 1 or r == rows - 1) else role

    return rigid(ctx, name, build, lambda co: [('Cape', 1.0)])


# ---------------------------------------------------------------- headgear (slot shared by all sets)
def hair_short(ctx, name, role=HAIR, thick=0.012, fringe=0.0):
    """Short hair: the scalp above the brow line, and behind the ears down to the nape."""
    hc = ctx.hc
    brow_z = ctx.eye_z + 0.03 - fringe * 0.04  # hairline height at the front
    ear_y = ctx.face_y + 0.115  # roughly the ear plane, measured back from the nose tip
    def pred(i):
        if ctx.region[i] != R['head'] or i in ctx.eye:
            return False
        c = ctx.co[i]
        if c.z > brow_z + 0.035:
            return True  # crown and forehead above the hairline
        if c.z > brow_z and c.y > ctx.face_y + 0.035:
            return True  # temples, slightly back from the forehead
        return c.y > ear_y and c.z > ctx.eye_z - 0.075  # back of the head down to the nape
    return shell(ctx, name, pred, lambda co: thick * (1.5 if co.z > hc.z + 0.06 else 1.0),
                 lambda c, n: role, decimate=0.5, rim_role=role, relax=6)


def hair_long(ctx, name, role=HAIR):
    base = hair_short(ctx, name + '_cap', role, thick=0.014, fringe=0.1)
    hc, hr = ctx.hc, ctx.hr
    z0, z1 = hc.z + hr.z * 0.2, ctx.spine1.z - 0.02

    def build(bm, rl):
        cols, rows = 10, 7
        grid = []
        for r in range(rows + 1):
            t = r / rows
            row = []
            for c in range(cols + 1):
                a = math.pi * (0.15 + 0.7 * c / cols)  # back half circle, from one side to the other
                rx, ry = hr.x * (1.08 + 0.25 * t), hr.y * (1.0 + 0.35 * t)
                row.append(bm.verts.new((hc.x + math.cos(a) * rx, hc.y + math.sin(a) * ry * 0.95 + 0.02, z0 - (z0 - z1) * t)))
            grid.append(row)
        for r in range(rows):
            for c in range(cols):
                f = bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
                f[rl] = role

    def wf(co):
        t = max(0.0, min(1.0, (z0 - co.z) / (z0 - z1)))
        return [('Head', 1 - t), ('Neck', t * 0.5), ('Spine1', t * 0.5)]

    hang = rigid(ctx, name + '_hang', build, wf)
    return join([base, hang], name)


def hair_bun(ctx, name, role=HAIR):
    base = hair_short(ctx, name + '_cap', role, thick=0.012)
    hc, hr = ctx.hc, ctx.hr
    bun = rigid(ctx, name + '_bun', lambda bm, rl: add_prim(bm, rl, 'sphere', trs(hc + Vector((0, hr.y * 0.95, hr.z * 0.45)), (0.05, 0.045, 0.045)), role, u=12, v=8),
                lambda co: [('Head', 1.0)])
    return join([base, bun], name)


def helmet(ctx, name, crest=False, open_face=False):
    hc, hr = ctx.hc, ctx.hr
    c = hc + Vector((0, 0.004, 0.012))
    rad = (hr.x * 1.16 + 0.012, hr.y * 1.12 + 0.012, hr.z * 1.1 + 0.012)

    def role(f):
        p = (f.calc_center_median() - c)
        if p.y < -rad[1] * 0.55 and abs(p.z + (c.z - ctx.eye_z)) < 0.022:
            return GLOW  # visor slit at eye level
        if p.y < -rad[1] * 0.55 and p.z < c.z - ctx.eye_z - 0.02 + 0.0 and p.z > -rad[2] * 0.75:
            return DARK  # face plate
        if abs(p.x) < 0.018 and p.z > 0:
            return TRIM  # centre ridge
        return ARMOR

    def build(bm, rl):
        faces = add_prim(bm, rl, 'sphere', trs(c, rad), role, u=24, v=16)
        # open the bottom (neck)
        cut = [f for f in faces if (f.calc_center_median() - c).z < -rad[2] * 0.82]
        bmesh.ops.delete(bm, geom=cut, context='FACES')
        if crest:
            add_prim(bm, rl, 'cube', trs(c + Vector((0, 0.01, rad[2] * 0.92)), (0.022, rad[1] * 1.6, 0.06)), ACCENT, bevel=0.006)
        # cheek guards
        for s in (1, -1):
            add_prim(bm, rl, 'cube', trs(c + Vector((s * rad[0] * 0.86, -rad[1] * 0.25, -rad[2] * 0.45)), (0.03, rad[1] * 0.9, 0.08), (0, 0, s * 0.25)), ACCENT, bevel=0.008)

    return rigid(ctx, name, build, lambda co: [('Head', 1.0)])


def mask(ctx, name):
    """Respirator: a plate over the mouth and nose with two filter canisters, plus short hair."""
    hair = hair_short(ctx, name + '_hair')
    top_z, chin_z = ctx.eye_z - 0.028, ctx.eye_z - 0.13
    plate = shell(ctx, name + '_plate', lambda i: ctx.region[i] == R['head'] and i not in ctx.eye and ctx.co[i].y < ctx.face_y + 0.075
                  and chin_z < ctx.co[i].z < top_z, 0.014, lambda c, n: DARK if abs(c.z - (top_z - 0.05)) < 0.012 else ARMOR, decimate=0.6, relax=8)

    def build(bm, rl):
        for s in (1, -1):
            c = Vector((s * 0.045, ctx.face_y + 0.04, ctx.eye_z - 0.085))
            q = aim(c, c + Vector((s * 0.7, -0.7, -0.25)))
            add_prim(bm, rl, 'cyl', trs(c + Vector((s * 0.02, -0.02, 0)), (0.024, 0.024, 0.045), q), lambda f: TRIM, u=12)
            add_prim(bm, rl, 'cyl', trs(c + Vector((s * 0.035, -0.035, -0.006)), (0.018, 0.018, 0.012), q), GLOW, u=12)  # filter intake light

    parts = rigid(ctx, name + '_filters', build, lambda co: [('Head', 1.0)])
    return join([hair, plate, parts], name)


def horns(ctx, name):
    hc, hr = ctx.hc, ctx.hr
    h = helmet(ctx, name + '_helm')

    def build(bm, rl):
        for s in (1, -1):
            prev = hc + Vector((s * hr.x * 0.8, -0.01, hr.z * 0.55))
            d = Vector((s * 0.6, 0.15, 1.0)).normalized()
            r = 0.028
            for k in range(4):
                d = (Quaternion(Vector((0, 1, 0)), -s * 0.35) @ d).normalized()
                nxt = prev + d * 0.055
                add_prim(bm, rl, 'cone', trs((prev + nxt) / 2, (r, r, 0.06), aim(prev, nxt)), ACCENT, u=10, r1=1.0, r2=0.72)
                prev, r = nxt, r * 0.72

    hs = rigid(ctx, name + '_horns', build, lambda co: [('Head', 1.0)])
    return join([h, hs], name)


def hood(ctx, name):
    hc, hr = ctx.hc, ctx.hr
    c = hc + Vector((0, 0.02, 0.02))
    rad = (hr.x * 1.3 + 0.02, hr.y * 1.25 + 0.02, hr.z * 1.2 + 0.02)

    def build(bm, rl):
        faces = add_prim(bm, rl, 'sphere', trs(c, rad), CLOTH, u=22, v=14)
        cut = [f for f in faces if ((f.calc_center_median() - c).y < -rad[1] * 0.35 and abs((f.calc_center_median() - c).z) < rad[2] * 0.62)
               or (f.calc_center_median() - c).z < -rad[2] * 0.8]
        bmesh.ops.delete(bm, geom=cut, context='FACES')
        # peak at the back
        add_prim(bm, rl, 'cone', trs(c + Vector((0, rad[1] * 0.75, rad[2] * 0.45)), (0.07, 0.07, 0.2), (math.radians(-60), 0, 0)), CLOTH, u=10)
        # shadowed face plate with glowing eyes
        add_prim(bm, rl, 'sphere', trs(Vector((0, ctx.face_y + 0.045, ctx.eye_z - 0.025)), (0.075, 0.03, 0.1)), DARK, u=14, v=8)
        for s in (1, -1):
            add_prim(bm, rl, 'cube', trs(Vector((s * 0.034, ctx.face_y + 0.005, ctx.eye_z)), (0.03, 0.01, 0.009)), GLOW)

    return rigid(ctx, name, build, lambda co: [('Head', 1.0)] if co.z > ctx.neck.z + 0.03 else [('Head', 0.5), ('Neck', 0.5)])


def halo(ctx, name):
    hc, hr = ctx.hc, ctx.hr
    hair = hair_short(ctx, name + '_hair')

    def build(bm, rl):
        segs, R0, r0 = 32, 0.13, 0.012
        ring = []
        for s in range(segs):
            a = 2 * math.pi * s / segs
            cen = Vector((math.cos(a) * R0, math.sin(a) * R0, 0))
            row = []
            for t in range(6):
                b = 2 * math.pi * t / 6
                d = Vector((math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)))
                row.append(bm.verts.new(hc + Vector((0, 0.04, hr.z + 0.11)) + cen + d * r0))
            ring.append(row)
        for s in range(segs):
            for t in range(6):
                f = bm.faces.new((ring[s][t], ring[(s + 1) % segs][t], ring[(s + 1) % segs][(t + 1) % 6], ring[s][(t + 1) % 6]))
                f[rl] = GLOW

    h = rigid(ctx, name + '_ring', build, lambda co: [('Head', 1.0)])
    return join([hair, h], name)


def join(objs, name):
    """Join objects (same skeleton) into one mesh, keeping weights and the _role attribute."""
    objs = [o for o in objs if o]
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    return ob


# ---------------------------------------------------------------- the five player skins
def set_vanguard(ctx, p):
    def chest(c, n):
        if c.y < ctx.chest_y + 0.05 and 0.035 < abs(c.x) < 0.05 and c.z > ctx.waist + 0.08:
            return GLOW
        if ctx.waist + 0.02 < c.z < ctx.waist + 0.12:
            return ACCENT
        if c.z > ctx.neck.z - 0.04:
            return TRIM
        return ARMOR
    return [
        chest_plate(ctx, p + 'chest', 0.024, chest),
        pauldrons(ctx, p + 'pauldrons', 1.0),
        shell(ctx, p + 'bracers', where(ctx, 'forearm', pred=lambda co, no: abs(co.x) < abs(ctx.wr.x) - 0.03), 0.014,
              lambda c, n: GLOW if n.z > 0.6 and abs(c.x) > (abs(ctx.el.x) + abs(ctx.wr.x)) / 2 - 0.01 and abs(c.x) < (abs(ctx.el.x) + abs(ctx.wr.x)) / 2 + 0.01 else ARMOR),
        shell(ctx, p + 'cuisses', where(ctx, 'thigh', zmin=ctx.kn.z + 0.08, zmax=ctx.up.z - 0.06, pred=lambda co, no: no.y < 0.1), 0.014,
              lambda c, n: ACCENT if c.z < ctx.kn.z + 0.13 else ARMOR),
        boots(ctx, p + 'greaves', ARMOR, height=0.8, off=0.016, cuff=TRIM),
        knee_guards(ctx, p + 'knees', ACCENT),
        belt(ctx, p + 'belt'),
    ]


def set_shadow(ctx, p):
    def vest(c, n):
        # diagonal glowing straps across the chest
        d1 = abs((c.x - 0) + (c.z - ctx.spine1.z) * 0.9)
        if c.y < 0 and d1 < 0.016:
            return GLOW
        return DARK if c.z > ctx.waist + 0.06 else LEATHER
    return [
        chest_plate(ctx, p + 'vest', 0.012, vest),
        shell(ctx, p + 'wraps', where(ctx, 'forearm'), 0.008, lambda c, n: LEATHER, decimate=0.5),
        knee_guards(ctx, p + 'knees', DARK, 0.85),
        boots(ctx, p + 'boots', LEATHER, height=0.45, off=0.012, cuff=DARK),
        belt(ctx, p + 'belt', LEATHER),
        rigid(ctx, p + 'holster', lambda bm, rl: add_prim(bm, rl, 'cube', trs(Vector((-(ctx.up.x + 0.06), ctx.up.y + 0.0, ctx.up.z - 0.16)), (0.04, 0.09, 0.16)), LEATHER, bevel=0.01),
              lambda co: [('RightUpLeg', 1.0)]),
    ]


def set_rogue(ctx, p):
    coat_top = shell(ctx, p + 'coat', lambda i: ctx.region[i] in (R['torso'], R['upperarm'], R['forearm'], R['pelvis'])
                     and ctx.co[i].z > ctx.hip.z - 0.06 and not (ctx.region[i] == R['forearm'] and abs(ctx.co[i].x) > abs(ctx.wr.x) - 0.03),
                     0.02, lambda c, n: (ACCENT if (c.y < ctx.chest_y + 0.06 and abs(c.x) < 0.02) else CLOTH), decimate=0.4, rim_role=ACCENT)
    tails = skirt(ctx, p + 'tails', ctx.hip.z - 0.02, ctx.kn.z - 0.05, 0.55,
                  lambda t, a: ACCENT if t > 0.84 else CLOTH, open_front=0.45, rad_extra=0.045)
    collar = rigid(ctx, p + 'collar', lambda bm, rl: add_prim(bm, rl, 'cyl', trs(Vector((0, ctx.neck.y + 0.012, ctx.neck.z + 0.015)), (0.085, 0.075, 0.07)), lambda f: ACCENT if f.calc_center_median().z > ctx.neck.z + 0.04 else CLOTH, u=16, r2=1.15, caps=False),
                   lambda co: [('Neck', 0.5), ('Spine1', 0.5)])
    return [
        coat_top, tails, collar,
        pauldrons(ctx, p + 'pauldron', 0.85, ARMOR, layers=1),
        boots(ctx, p + 'boots', LEATHER, height=0.55, off=0.014, cuff=TRIM),
        belt(ctx, p + 'belt', LEATHER),
        gloves(ctx, p + 'gloves'),
    ]


def set_dread(ctx, p):
    def chest(c, n):
        if c.y < 0 and abs(c.x) < 0.05 and abs(c.z - (ctx.spine1.z - 0.02)) < 0.05:
            return GLOW  # burning core
        if c.y < 0 and int((c.z - ctx.waist) / 0.045) % 2 == 0 and c.z < ctx.spine1.z - 0.08:
            return ACCENT  # ribbed abdomen plates
        if c.z > ctx.neck.z - 0.05:
            return TRIM
        return ARMOR
    return [
        chest_plate(ctx, p + 'cuirass', 0.034, chest, decimate=0.35),
        pauldrons(ctx, p + 'pauldrons', 1.3, ARMOR, spikes=3, layers=3),
        shell(ctx, p + 'gauntlets', lambda i: ctx.region[i] in (R['forearm'], R['hand']), 0.018,
              lambda c, n: TRIM if abs(c.x) > abs(ctx.wr.x) else ARMOR, decimate=0.4),
        skirt(ctx, p + 'tassets', ctx.hip.z + 0.03, ctx.hip.z - 0.22, 0.45, lambda t, a: TRIM if t > 0.8 else ARMOR, plates=6, rad_extra=0.03),
        boots(ctx, p + 'sabatons', ARMOR, height=0.85, off=0.022, cuff=TRIM),
        knee_guards(ctx, p + 'knees', ACCENT, 1.25, spike=True),
        belt(ctx, p + 'belt', TRIM),
    ]


def set_celestial(ctx, p):
    def chest(c, n):
        if abs(c.x) < 0.012 and c.y < 0:
            return GLOW
        if c.z > ctx.neck.z - 0.05 or ctx.waist + 0.02 < c.z < ctx.waist + 0.07:
            return ACCENT  # gold borders
        return ARMOR
    sp = ctx.spine1

    def wings(bm, rl):
        for s in (1, -1):
            root = Vector((s * 0.08, ctx.back_y + 0.04, sp.z + 0.08))
            for k in range(6):
                ang = math.radians(8 + k * 15)
                length = 0.62 - k * 0.06
                d = Vector((s * math.cos(ang) * 0.7, 0.75, math.sin(ang) - 0.1)).normalized()
                mid = root + d * length / 2
                q = Vector((0, 0, 1)).rotation_difference(d)
                add_prim(bm, rl, 'cube', trs(mid, (0.06, 0.01, length), q), lambda f, mid=mid, length=length: GLOW if (f.calc_center_median() - mid).dot(d) > length * 0.32 else ARMOR, bevel=0.004)

    return [
        chest_plate(ctx, p + 'chest', 0.022, chest),
        pauldrons(ctx, p + 'pauldrons', 1.05, ARMOR, layers=2, edge=ACCENT),
        shell(ctx, p + 'vambraces', where(ctx, 'forearm'), 0.012, lambda c, n: ACCENT if abs(c.x) > abs(ctx.wr.x) - 0.03 else ARMOR),
        rigid(ctx, p + 'wings', wings, lambda co: [('Spine1', 1.0)]),
        skirt(ctx, p + 'tabard', ctx.hip.z + 0.0, ctx.kn.z + 0.02, 0.5, lambda t, a: ACCENT if t > 0.82 else CLOTH, rad_extra=0.045,
              open_front=0.0, plates=0),
        boots(ctx, p + 'greaves', ARMOR, height=0.75, off=0.015, cuff=ACCENT),
        belt(ctx, p + 'belt', ACCENT),
    ]


PLAYER_SETS = [('vanguard', set_vanguard), ('shadow', set_shadow), ('rogue', set_rogue), ('dread', set_dread), ('celestial', set_celestial)]
HEADGEAR = [('hg_bare', hair_short), ('hg_helmet', helmet), ('hg_mask', mask), ('hg_horns', horns), ('hg_hood', hood), ('hg_halo', halo)]


def piece(ctx, name, make):
    """Build one equippable piece and remember which body vertices it covers."""
    ctx.collect = set()
    ob = make()
    if isinstance(ob, list):
        ob = join(ob, name)
    ob.name = ob.data.name = name
    ctx.cover[name] = ctx.collect
    ctx.collect = None
    return ob


def build_player_outfits(ctx):
    out = []
    for sname, fn in PLAYER_SETS:
        out.append(piece(ctx, 'set_' + sname, lambda: fn(ctx, sname + '_')))
    for n, fn in HEADGEAR:
        out.append(piece(ctx, n, lambda: fn(ctx, n)))
    out.append(piece(ctx, 'cape_short', lambda: cape(ctx, 'cape_short', 0.62)))
    out.append(piece(ctx, 'cape_long', lambda: cape(ctx, 'cape_long', 1.05)))
    return out


# ---------------------------------------------------------------- civilian clothing
def build_civilian_outfits(ctx, female):
    sleeve_t = ctx.sh.x + (ctx.el.x - ctx.sh.x) * 0.55
    wr = abs(ctx.wr.x)
    P = lambda name, make: piece(ctx, name, make)
    out = [
        P('top_tee', lambda: shell(ctx, 'top_tee', lambda i: ctx.region[i] in (R['torso'], R['upperarm'], R['pelvis']) and ctx.co[i].z > ctx.hip.z - 0.02
                                   and (ctx.region[i] != R['upperarm'] or abs(ctx.co[i].x) < abs(sleeve_t)), 0.008, lambda c, n: CLOTH, decimate=0.4, rim_role=CLOTH)),
        P('top_long', lambda: shell(ctx, 'top_long', lambda i: ctx.region[i] in (R['torso'], R['upperarm'], R['forearm'], R['pelvis']) and ctx.co[i].z > ctx.hip.z - 0.02
                                    and not (ctx.region[i] == R['forearm'] and abs(ctx.co[i].x) > wr - 0.02), 0.01, lambda c, n: CLOTH, decimate=0.4, rim_role=CLOTH)),
        P('top_jacket', lambda: shell(ctx, 'top_jacket', lambda i: ctx.region[i] in (R['torso'], R['upperarm'], R['forearm'], R['pelvis']) and ctx.co[i].z > ctx.hip.z - 0.08
                                      and not (ctx.region[i] == R['forearm'] and abs(ctx.co[i].x) > wr - 0.025), 0.022,
                                      lambda c, n: TRIM if (c.y < 0 and abs(c.x) < 0.006) else ACCENT, decimate=0.4, rim_role=ACCENT)),
        P('bottom_pants', lambda: shell(ctx, 'bottom_pants', lambda i: ctx.region[i] in (R['pelvis'], R['thigh'], R['shin']) and ctx.co[i].z > ctx.an.z + 0.03
                                        and ctx.co[i].z < ctx.hip.z + 0.07, 0.009, lambda c, n: DARK if ctx.hip.z + 0.035 < c.z else CLOTH2, decimate=0.4, rim_role=CLOTH2)),
        P('bottom_shorts', lambda: shell(ctx, 'bottom_shorts', lambda i: ctx.region[i] in (R['pelvis'], R['thigh']) and ctx.co[i].z > ctx.kn.z + 0.12
                                         and ctx.co[i].z < ctx.hip.z + 0.07, 0.009, lambda c, n: CLOTH2, decimate=0.4, rim_role=CLOTH2)),
        P('shoes', lambda: shell(ctx, 'shoes', where(ctx, 'foot', 'shin', zmax=ctx.an.z + 0.035), 0.008, lambda c, n: DARK if c.z < 0.02 else LEATHER, decimate=0.5)),
        P('hair_short', lambda: hair_short(ctx, 'hair_short')),
    ]
    if female:
        out.append(P('bottom_skirt', lambda: [shell(ctx, 'skirt_brief', where(ctx, 'pelvis', 'thigh', zmin=ctx.hip.z - 0.12, zmax=ctx.hip.z + 0.07), 0.008, lambda c, n: CLOTH2, decimate=0.4),
                                             skirt(ctx, 'skirt_tube', ctx.hip.z - 0.02, ctx.kn.z + 0.04, 0.25, lambda t, a: CLOTH2, rad_extra=0.02)]))
        out.append(P('hair_long', lambda: hair_long(ctx, 'hair_long')))
        out.append(P('hair_bun', lambda: hair_bun(ctx, 'hair_bun')))
    return out


def tag_body_cover(ctx, pieces):
    """Body attribute _cover: bit k set where piece k fully covers the skin. Returns {piece: bit}."""
    bits, cover = {}, [0] * len(ctx.co)
    k = 0
    for ob in pieces:
        if not ctx.cover.get(ob.name):
            continue  # covers no skin (eyebrows, hair): no bit needed
        if k > 30:
            raise ValueError('more than 31 covering pieces: the game keeps the hide mask in one int')
        bits[ob.name] = 1 << k
        for i in ctx.cover[ob.name]:
            cover[i] |= 1 << k
        k += 1
    at = ctx.body.data.attributes.new('_cover', 'FLOAT', 'POINT')
    at.data.foreach_set('value', [float(c) for c in cover])
    return bits


def add_extra_bones(arm, ctx):
    """'Cape' (swung by the game) and 'Emblem' (chest badge anchor), both children of Spine1, unanimated."""
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    c = eb.new('Cape')
    c.head = Vector((0, ctx.back_y + 0.03, ctx.neck.z - 0.03))
    c.tail = c.head + Vector((0, 0, -0.2))
    c.parent = eb['Spine1']
    e = eb.new('Emblem')
    e.head = Vector((0, ctx.chest_y - 0.03, ctx.spine1.z + 0.02))
    e.tail = e.head + Vector((0, -0.05, 0))
    e.parent = eb['Spine1']
    bpy.ops.object.mode_set(mode='OBJECT')


def tag_body_regions(ctx):
    me = ctx.body.data
    at = me.attributes.new('_region', 'FLOAT', 'POINT')
    at.data.foreach_set('value', [float(r) for r in ctx.region])
