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
def shell(ctx, name, vpred, offset, role_fn, rim=None, rim_role=None, decimate=0.45, rim_out=0.0, relax=10, subdiv=0,
          cuts=(), lift=(2.2, 1.5), smooth=0, role_at_rest=False):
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
    if subdiv:  # finer faces: smoother print and panel borders, and room for folds (streetwear)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=subdiv, use_grid_fill=True)
    for pco, pno in cuts:  # exact edge loops where a panel or stripe ends (plane through pco, normal pno)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=pco, plane_no=pno)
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
    for _ in range(smooth):  # fabric that spans the body (does not follow its surface detail): relax the interior
        bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=0.5,
                              use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    # the relaxed border cuts chords under the skin: lift the outer two rings further so the body cannot poke out
    # role_at_rest: classify faces where they lie on the body (before the push), so panel borders follow the cut planes
    bm.faces.index_update()
    rest = [(f.calc_center_median().copy(), f.normal.copy()) for f in bm.faces] if role_at_rest else None
    ring1 = {v for v in bm.verts if v.is_boundary}
    ring2 = {e.other_vert(v) for v in ring1 for e in v.link_edges} - ring1
    for v in bm.verts:
        off = offset(v.co) if callable(offset) else offset
        off *= lift[0] if v in ring1 else (lift[1] if v in ring2 else 1.0)
        v.co += v.normal * off
    bm.normal_update()
    rl = _role_layer(bm)
    for f in bm.faces:
        f[rl] = role_fn(*rest[f.index]) if rest else role_fn(f.calc_center_median(), f.normal)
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


# ---------------------------------------------------------------- streetwear: the two playable characters of the W 125th St slice
# Original designs after the ABADDON turnaround (reference/concepts/abaddon-characters-turnaround.webp): black open jacket
# over a tee, cargo joggers, high-top sneakers, fingerless gloves; male: twists with a fade and a backpack; female:
# cropped jacket with white sleeves and purple trim, high-waisted cargo pants with a belt, long braids in a high
# ponytail and hoop earrings. The sneakers carry ABADDON's own chevron mark on the side (no commercial logo shapes).
def _hash3(x, y, z):
    h = math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
    return h - math.floor(h)


def _vnoise(p, s):
    """Smooth 3D value noise in [0, 1] with cells of s metres (folds, coils)."""
    x, y, z = p.x / s, p.y / s, p.z / s
    ix, iy, iz = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = x - ix, y - iy, z - iz
    fx, fy, fz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)
    acc = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                acc += (fx if dx else 1 - fx) * (fy if dy else 1 - fy) * (fz if dz else 1 - fz) * _hash3(ix + dx, iy + dy, iz + dz)
    return acc


def _sstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def _verts(ctx, regions, pred=lambda c: True):
    ids = {R[n] for n in regions}
    return [ctx.co[i] for i in range(len(ctx.co)) if ctx.region[i] in ids and i not in ctx.eye and pred(ctx.co[i])]


def _mid_y(ctx):
    return (ctx.chest_y + ctx.back_y) / 2


def _arm_s(ctx, c):
    """Position along the arm, projected on the bones (rest pose): 0 shoulder joint, 1 elbow, 2 wrist."""
    m = (lambda v: v) if c.x > 0 else mirror
    sh, el, wr = m(ctx.sh), m(ctx.el), m(ctx.wr)
    a = el - sh
    s = (c - sh).dot(a) / a.length_squared
    if s <= 1:
        return s
    b = wr - el
    return 1 + (c - el).dot(b) / b.length_squared


def _arm_cuts(ctx, values):
    """Cut planes across both arms at the given _arm_s values."""
    out = []
    for m in ((lambda v: v), mirror):
        sh, el, wr = m(ctx.sh), m(ctx.el), m(ctx.wr)
        for s in values:
            if s <= 1:
                out.append((sh.lerp(el, s), (el - sh).normalized()))
            else:
                out.append((el.lerp(wr, s - 1), (wr - el).normalized()))
    return out


def _leg_cuts(ctx, angles):
    """Cut planes through each leg's bone axes at the given _leg_angle values (degrees)."""
    out = []
    for side, m in ((1, lambda v: v), (-1, mirror)):
        up, kn, an = m(ctx.up), m(ctx.kn), m(ctx.an)
        for a, b in ((up, kn), (kn, an)):
            ax = (b - a).normalized()
            for deg in angles:
                t = math.radians(deg)
                d = Vector((math.cos(t) * side, -math.sin(t), 0))
                out.append((a, ax.cross(d).normalized()))
    return out


def _chevron(bm, rl, P, role, size=0.05, t=0.0025):
    """ABADDON's mark as geometry (crisp at any distance): a V with swept wings, lying on a surface.
    P(u, v) -> point on the surface (u across, v up, in metres from the centre); front faces -Y."""
    s = size
    out = Vector((0, -1, 0))
    for sg in (1, -1):
        _strap(bm, rl, P(0, -0.55 * s), P(sg * 0.5 * s, 0.25 * s), out, 0.16 * s, t, role)  # V
        _strap(bm, rl, P(sg * 0.3 * s, 0.05 * s), P(sg * 0.95 * s, 0.45 * s), out, 0.11 * s, t, role)  # wing


def _leg_angle(ctx, c):
    """Angle (degrees) of a point around the leg's bone axis: 0 = straight out to the side, 90 = forward."""
    m = (lambda v: v) if c.x > 0 else mirror
    up, kn, an = m(ctx.up), m(ctx.kn), m(ctx.an)
    a, b = (kn, up) if c.z > kn.z else (an, kn)
    t = min(1.0, max(0.0, (c.z - a.z) / max(1e-4, b.z - a.z)))
    ctr = a.lerp(b, t)
    side = 1 if c.x > 0 else -1
    return math.degrees(math.atan2(-(c.y - ctr.y), (c.x - ctr.x) * side))


def _strap(bm, rl, a, b, out, w, t, role):
    """Flat strap from a to b lying on a surface whose outward direction is `out`."""
    d = b - a
    L = d.length
    Z = d.normalized()
    X = out.cross(Z).normalized()
    Y = Z.cross(X).normalized()
    M = Matrix((X * w, Y * t, Z * L)).transposed().to_4x4()
    M.translation = (a + b) / 2
    add_prim(bm, rl, 'cube', M, role)


def street_tee(ctx, name, female, z0=None):
    mid = _mid_y(ctx)
    if z0 is None:
        z0 = ctx.waist + 0.13 if female else ctx.hip.z - 0.03  # crop top ends under the ribs
    sleeve = 0.32 if female else 0.42
    ez = ctx.spine1.z + (0.07 if female else -0.01)

    def pred(i):
        r, c = ctx.region[i], ctx.co[i]
        if r == R['upperarm']:
            return _arm_s(ctx, c) < sleeve
        return r in (R['torso'], R['pelvis']) and c.z > z0

    tee = shell(ctx, name, pred, 0.006, lambda c, n: CLOTH, decimate=0.5, rim=0.0, subdiv=1, lift=(1.3, 1.1))

    def front(u, v):  # chest surface point (body front + tee), u across, v up
        vv = _verts(ctx, ['torso'], lambda c: abs(c.x - u) < 0.02 and abs(c.z - (ez + v)) < 0.02 and c.y < mid)
        return Vector((u, min(c.y for c in vv) - 0.0085, ez + v))

    mark = rigid(ctx, name + '_print', lambda bm, rl: _chevron(bm, rl, front, TRIM if female else DARK, 0.055),
                 lambda co: [('Spine1', 1.0)])
    return [tee, mark]


def street_jacket(ctx, name, female, base_off=0.021, decimate=0.5):
    mid = _mid_y(ctx)
    wr = abs(ctx.wr.x)
    hem = ctx.waist + 0.12 if female else ctx.hip.z - 0.0
    gap0, gap1 = (0.05, 0.135) if female else (0.03, 0.07)  # hers sits open at the sides of the chest  # open front: narrow at the collar, wider at the hem

    def gap(z):
        return gap0 + (gap1 - gap0) * _sstep(ctx.neck.z - 0.02, ctx.neck.z - 0.3, z)

    def pred(i):
        r, c = ctx.region[i], ctx.co[i]
        if r not in (R['torso'], R['upperarm'], R['forearm'], R['pelvis']):
            return False
        if r in (R['torso'], R['pelvis']):
            if c.z < hem:
                return False
            if c.y < mid and abs(c.x) < gap(c.z):
                return False
        if r == R['forearm'] and abs(c.x) > wr - 0.03:
            return False
        return True

    tv = _verts(ctx, ['torso'], lambda c: c.y < mid)
    bust = min(tv, key=lambda c: c.y)  # most forward point of the chest

    def off(co):
        o = base_off + 0.004 * _vnoise(co, 0.08)
        if co.y < mid and hem < co.z < bust.z and abs(co.x) < abs(ctx.sh.x) - 0.02:
            o += max(0.0, co.y - (bust.y + 0.005)) * 0.9  # fabric falls straight from the chest, it does not hug under it
        if abs(co.x) > abs(ctx.el.x) - 0.02:  # sleeves pushed up and bunched on the forearm
            d = (co - ctx.el).length if co.x > 0 else (co - mirror(ctx.el)).length
            o += 0.006 * (0.5 + 0.5 * math.sin(d * 110 + _vnoise(co, 0.04) * 3))
        if co.z < hem + 0.05 and abs(co.x) < abs(ctx.sh.x):
            o = 0.016  # ribbed hem hugs the body
        return o

    def role(c, n):
        ax = abs(c.x)
        front = c.y < mid
        torso = ax < abs(ctx.sh.x) - 0.01
        if torso and c.z < hem + 0.05:
            return ACCENT if female else DARK  # ribbed hem
        if _arm_s(ctx, c) > 1.72 and not torso:
            return DARK  # ribbed cuff
        if front and torso and abs(ax - gap(c.z)) < 0.012:
            return ACCENT if female else ARMOR  # zip tape (purple) / metal zipper
        s = _arm_s(ctx, c)
        if female:
            if 0.05 < s < 1.0 and not torso:
                return ACCENT if 0.9 < s else TRIM  # white upper sleeve, purple band above the elbow
            if 1.0 <= s < 1.22:
                return ACCENT
            return SUIT
        if 1.08 < s < 1.22:
            return TRIM  # white band below the elbow
        if 0.25 < s < 0.6 and n.z > 0.2 and c.y > mid - 0.03 and c.y < mid + 0.06:
            return CLOTH2  # sleeve patch
        return SUIT

    bands = [0.05, 0.9, 1.0, 1.22, 1.72] if female else [1.08, 1.22, 1.72]
    cuts = _arm_cuts(ctx, bands) + [(Vector((0, 0, hem + 0.05)), Vector((0, 0, 1)))]
    jacket = shell(ctx, name + '_body', pred, off, role, decimate=decimate, rim=0.004, rim_role=DARK, subdiv=1, cuts=cuts, lift=(1.2, 1.08))
    # hood lying on the shoulders, and the collar around the neck
    nv = _verts(ctx, ['neck'])
    nyb = max(c.y for c in nv)
    nyf = min(c.y for c in nv)
    nx = max(abs(c.x) for c in nv)
    ncy = (nyb + nyf) / 2
    nz = ctx.neck.z

    def hood(bm, rl):
        add_prim(bm, rl, 'cyl', trs(Vector((0, ncy + 0.005, nz - 0.035)), (nx + 0.03, (nyb - nyf) / 2 + 0.03, 0.06)),
                 lambda f: (ACCENT if female else SUIT), u=20, r2=1.08, caps=False)
        add_prim(bm, rl, 'sphere', trs(Vector((0, nyb + 0.05, nz - 0.06)), (0.15, 0.06, 0.1), (0.35, 0, 0)), SUIT, u=18, v=10)
        add_prim(bm, rl, 'sphere', trs(Vector((0, nyb + 0.035, nz - 0.03)), (0.12, 0.045, 0.06), (0.2, 0, 0)), ACCENT if female else SUIT, u=16, v=8)
        if not female:  # drawstrings
            for s in (1, -1):
                a = Vector((s * 0.035, nyf - 0.02, nz - 0.03))
                b = Vector((s * 0.045, ctx.chest_y - 0.04, nz - 0.17))
                add_prim(bm, rl, 'cyl', trs((a + b) / 2, (0.0035, 0.0035, (b - a).length), aim(a, b)), DARK, u=6)

    def hood_w(co):
        return [('Neck', 0.35), ('Spine1', 0.65)] if co.z > nz - 0.07 else [('Spine1', 1.0)]

    return [jacket, rigid(ctx, name + '_hood', hood, hood_w)]


def street_pants(ctx, name, female, high_waist=False, duo_pockets=False, relaxed_male=False):
    top = ctx.hip.z + (0.13 if female else 0.07)
    cuff0 = ctx.an.z + 0.035
    regions = (R['pelvis'], R['thigh'], R['shin']) + ((R['torso'],) if high_waist else ())  # high: up over the belly

    def pred(i):
        r, c = ctx.region[i], ctx.co[i]
        return r in regions and cuff0 < c.z < top

    def off(co):
        o = 0.026 if co.z > ctx.kn.z - 0.05 else 0.012 + 0.016 * _sstep(cuff0 + 0.05, cuff0 + 0.2, co.z)
        if cuff0 + 0.05 < co.z < cuff0 + 0.3:  # joggers bunch above the elastic cuff
            o += 0.01 * (0.5 + 0.5 * math.sin(co.z * 105 + _vnoise(co, 0.05) * 5))
        o += 0.006 * (_vnoise(co, 0.1) - 0.5)
        if co.z > top - 0.05:
            o = 0.011  # waistband
        return o

    def role(c, n):
        if c.z > top - 0.045:
            return DARK
        if c.z < cuff0 + 0.06:
            return DARK  # rib cuff
        a = _leg_angle(ctx, c)
        if not female and abs(a - 12) < 9 and ctx.an.z + 0.16 < c.z < ctx.up.z - 0.02:
            return TRIM  # white side stripe
        if female and abs(a - 45) < 8 and ctx.kn.z + 0.1 < c.z < top - 0.045:
            return ACCENT  # purple strap
        return CLOTH2

    cuts = _leg_cuts(ctx, (37, 53) if female else (3, 21)) + [(Vector((0, 0, cuff0 + 0.06)), Vector((0, 0, 1))),
                                                              (Vector((0, 0, top - 0.045)), Vector((0, 0, 1)))]
    pants = shell(ctx, name + '_legs', pred, off, role, decimate=0.5, rim=0.004, rim_role=DARK, subdiv=1, cuts=cuts, lift=(1.25, 1.1), smooth=5 if relaxed_male else 0)

    # cargo pockets on the outer thighs
    zp = ctx.kn.z + 0.2

    def pockets(bm, rl):
        for s in (1, -1):
            band = _verts(ctx, ['thigh'], lambda c: abs(c.z - zp) < 0.02 and c.x * s > 0)
            ox = max(abs(c.x) for c in band)
            cy = sum(c.y for c in band) / len(band)
            if duo_pockets:
                # Broad, forward-facing cargo pockets and purple flap piping from the character sheet.
                x, y = s * (ox - 0.020), min(c.y for c in band) - 0.022
                add_prim(bm, rl, 'cube', trs(Vector((x, y, zp)), (0.075, 0.025, 0.16)), CLOTH2, bevel=0.006)
                add_prim(bm, rl, 'cube', trs(Vector((x, y - 0.008, zp + 0.065)), (0.079, 0.024, 0.034)), CLOTH2, bevel=0.004)
                add_prim(bm, rl, 'cube', trs(Vector((x, y - 0.022, zp + 0.050)), (0.078, 0.004, 0.008)), ACCENT if female else CLOTH2)
                add_prim(bm, rl, 'cube', trs(Vector((x + s * 0.024, y - 0.014, zp - 0.050)), (0.018, 0.004, 0.026)), ACCENT if female else TRIM)
            else:
                x = s * (ox + 0.022 + 0.008)
                add_prim(bm, rl, 'cube', trs(Vector((x, cy - 0.01, zp)), (0.02, 0.14, 0.18)), CLOTH2, bevel=0.008)
                add_prim(bm, rl, 'cube', trs(Vector((x + s * 0.006, cy - 0.01, zp + 0.08)), (0.016, 0.148, 0.05)),
                         ACCENT if female else CLOTH2, bevel=0.005)
                add_prim(bm, rl, 'cube', trs(Vector((x + s * 0.0115, cy + 0.04, zp - 0.05)), (0.004, 0.028, 0.04)),
                         ACCENT if female else TRIM)  # woven tag

    def pocket_w(co):
        return [('LeftUpLeg' if co.x > 0 else 'RightUpLeg', 1.0)]

    out = [pants, rigid(ctx, name + '_pockets', pockets, pocket_w)]
    if female:  # belt with a metal buckle
        zb = top - 0.035
        out.append(shell(ctx, name + '_belt', where(ctx, 'pelvis', 'torso', 'thigh', zmin=zb - 0.022, zmax=zb + 0.022), 0.022,
                         lambda c, n: LEATHER, decimate=0.6, rim=0.012, rim_role=LEATHER))
        fy = min(c.y for c in _verts(ctx, ['pelvis', 'torso'], lambda c: abs(c.z - zb) < 0.02 and abs(c.x) < 0.03))

        def buckle(bm, rl):
            add_prim(bm, rl, 'cube', trs(Vector((0, fy - 0.024, zb)), (0.06, 0.008, 0.04)), ARMOR, bevel=0.003)
            add_prim(bm, rl, 'cube', trs(Vector((0, fy - 0.029, zb)), (0.04, 0.004, 0.022)), LEATHER)
        out.append(rigid(ctx, name + '_buckle', buckle, lambda co: [('Hips', 1.0)]))
    return out


def street_sneakers(ctx, name, female):
    top = ctx.an.z + 0.08  # high-top collar above the ankle bone
    mark = ACCENT if female else TRIM
    fv = _verts(ctx, ['foot'])
    heel_y, toe_y = max(c.y for c in fv), min(c.y for c in fv)
    L = heel_y - toe_y

    def cx(c):  # centre line of the foot at this point (between ankle and toe)
        s = 1 if c.x > 0 else -1
        t = (heel_y - c.y) / L
        return s * (abs(ctx.an.x) + (abs(ctx.toe.x) - abs(ctx.an.x)) * min(1.0, t * 1.3))

    def pred(i):
        r, c = ctx.region[i], ctx.co[i]
        return r == R['foot'] or (r == R['shin'] and c.z < top)

    def off(co):
        t = (heel_y - co.y) / L
        o = 0.013 + 0.008 * _sstep(0.6, 0.9, t)  # roomy toe box
        return 0.004 if co.z < 0.012 else o

    def role(c, n):
        t = (heel_y - c.y) / L  # 0 heel .. 1 toe
        if c.z < 0.016:
            return DARK  # rubber outsole
        if c.z < 0.04:
            return TRIM  # white midsole
        if c.z > top - 0.02:
            return DARK  # padded collar
        dx = c.x - cx(c)
        if n.z > 0.35 and 0.42 < t < 0.8 and abs(dx) < 0.022:
            return TRIM  # laces
        if t > 0.8:
            return TRIM  # toe box
        if t < 0.2:
            return mark  # heel counter
        # side mark: ABADDON's chevron, a V with its point down, on both sides of the shoe
        if abs(n.x) > 0.45:
            u = (t - 0.5) / 0.22
            v = (c.z - 0.04) / (top - 0.06)
            if abs(u) < 1 and abs(v - 0.18 - 0.75 * abs(u)) < 0.13:
                return mark
        return LEATHER

    return shell(ctx, name, pred, off, role, decimate=0.6, rim=0.006, rim_role=DARK, subdiv=1, lift=(1.3, 1.1))


def street_gloves(ctx, name, female):
    wr = abs(ctx.wr.x)
    palm = {'LeftHand', 'RightHand', 'LeftFingerBase', 'RightFingerBase'}

    def pred(i):
        r, c = ctx.region[i], ctx.co[i]
        if r == R['hand']:
            return ctx.bone[i] in palm
        return r == R['forearm'] and abs(c.x) > wr - 0.04

    def role(c, n):
        return (ACCENT if female else DARK) if abs(c.x) < wr - 0.012 else LEATHER

    return shell(ctx, name, pred, 0.004, role, decimate=0.6, rim=0.003, rim_role=LEATHER)


def street_backpack(ctx, name, fitted_straps=False):
    zc = ctx.spine1.z - 0.03
    tv = _verts(ctx, ['torso'], lambda c: abs(c.x) < 0.06 and abs(c.z - zc) < 0.03)
    by = max(c.y for c in tv) + 0.03  # over the jacket
    w, h, d = 0.3, 0.42, 0.13
    C = Vector((0, by + d / 2, zc))
    sv = _verts(ctx, ['torso'], lambda c: abs(abs(c.x) - abs(ctx.sh.x) * 0.55) < 0.02)
    sh_top = max(c.z for c in sv) + 0.03
    sh_y = sum(c.y for c in sv if c.z > sh_top - 0.06) / max(1, len([c for c in sv if c.z > sh_top - 0.06]))

    def front_y(x, z):
        vv = _verts(ctx, ['torso'], lambda c: abs(c.x - x) < 0.025 and abs(c.z - z) < 0.025)
        return min(c.y for c in vv) - 0.03

    def build(bm, rl):
        add_prim(bm, rl, 'cube', trs(C, (w, d, h)), SUIT, bevel=0.035)
        add_prim(bm, rl, 'cube', trs(C + Vector((0, d / 2 + 0.012, -0.07)), (0.24, 0.03, 0.2)), SUIT, bevel=0.012)
        # ABADDON chevron patch on the front pocket
        for s in (1, -1):
            a = C + Vector((s * 0.035, d / 2 + 0.03, -0.03))
            b = C + Vector((0, d / 2 + 0.03, -0.075))
            _strap(bm, rl, a, b, Vector((0, 1, 0)), 0.018, 0.004, ACCENT)
        add_prim(bm, rl, 'cube', trs(C + Vector((0, d / 2 + 0.002, h / 2 - 0.03)), (0.24, 0.006, 0.008)), ARMOR)  # zip
        add_prim(bm, rl, 'cyl', trs(C + Vector((0, 0, h / 2 + 0.02)), (0.04, 0.012, 0.04), (math.pi / 2, 0, 0)), DARK, u=8, caps=False)
        for s in (1, -1):
            xs = s * abs(ctx.sh.x) * 0.55
            p0 = C + Vector((s * 0.09, -d / 2 + 0.01, h / 2 - 0.04))
            p1 = Vector((xs, sh_y, sh_top + 0.012))
            x2 = s * abs(ctx.sh.x) * (0.72 if fitted_straps else 0.55)
            x3 = s * (0.15 if fitted_straps else 0.12)
            p2 = Vector((x2, front_y(x2, ctx.spine1.z + 0.08), ctx.spine1.z + 0.08))
            p3 = Vector((x3, front_y(x3, ctx.waist + 0.16), ctx.waist + 0.16))
            p4 = Vector((s * (abs(ctx.sh.x) - 0.02), _mid_y(ctx), ctx.waist + 0.12))
            p5 = C + Vector((s * 0.12, -d / 2 + 0.01, -h / 2 + 0.05))
            pts = [p0, p1, p2, p3, p4, p5]
            for a, b in zip(pts, pts[1:]):
                m = (a + b) / 2
                out = Vector((m.x, m.y - _mid_y(ctx), 0)).normalized() if (m - Vector((0, _mid_y(ctx), m.z))).length > 1e-3 else Vector((0, 1, 0))
                if b is p1 or a is p1:
                    out = (out + Vector((0, 0, 1))).normalized()
                _strap(bm, rl, a, b, out, 0.035 if fitted_straps else 0.05, 0.006 if fitted_straps else 0.012, DARK)
            add_prim(bm, rl, 'cube', trs((p2 + p3) / 2 + Vector((0, -0.008, 0)), (0.039 if fitted_straps else 0.056, 0.007, 0.025)), LEATHER if fitted_straps else ARMOR)  # slider

    return rigid(ctx, name, build, lambda co: [('Spine1', 0.8), ('Spine', 0.2)])


def street_hair_male(ctx, name, height=0.04, tip_role=None):
    """Short twists on top, faded sides: a shell over the scalp whose thickness follows the hairstyle. tip_role: the
    tallest twists are dyed (that role) at their tips."""
    hc, hr = ctx.hc, ctx.hr
    zt = ctx.eye_z + 0.02

    def pred(i):
        if ctx.region[i] != R['head'] or i in ctx.eye:
            return False
        c = ctx.co[i]
        if c.z < zt:
            return False
        if c.y < ctx.face_y + 0.075 and c.z < ctx.eye_z + 0.075:
            return False  # forehead below the hairline
        if abs(c.x - hc.x) > hr.x * 0.82 and c.z < ctx.eye_z + 0.04:
            return False  # ears
        return True

    def off(co):
        up = (co.z - zt) / max(1e-3, ctx.top - zt)
        fade = _sstep(0.38, 0.6, up)
        if co.y < ctx.face_y + 0.1:  # front: the hair grows from the hairline, it does not overhang the forehead
            fade = min(fade, _sstep(ctx.eye_z + 0.07, ctx.eye_z + 0.1, co.z))
        coil = _vnoise(co, 0.0075) * 0.7 + _vnoise(co, 0.016) * 0.3
        return 0.002 + height * fade * (0.45 + 0.55 * coil ** 1.5)

    def role(c, n):
        if tip_role is not None and c.z > zt + 0.03:
            coil = _vnoise(c, 0.0075) * 0.7 + _vnoise(c, 0.016) * 0.3
            if coil > 0.62:
                return tip_role
        return HAIR

    return shell(ctx, name, pred, off, role, decimate=0.8, rim=0.0, relax=4, subdiv=1, lift=(1.0, 1.0))


def street_hair_female(ctx, name, strand=None, tie_role=None, braid_r=0.0058, earring=ARMOR):
    """Braids pulled back into a high ponytail: cornrowed scalp, hair tie, braids down the back; hoop earrings."""
    hc, hr = ctx.hc, ctx.hr
    zt = ctx.eye_z + 0.015

    def pred(i):
        if ctx.region[i] != R['head'] or i in ctx.eye:
            return False
        c = ctx.co[i]
        if c.z < zt - (0.05 if c.y > hc.y + hr.y * 0.3 else 0.0):
            return False
        if c.y < ctx.face_y + 0.085 and c.z < ctx.eye_z + 0.085:
            return False  # pulled back: high hairline
        if abs(c.x - hc.x) > hr.x * 0.8 and c.z < ctx.eye_z + 0.035 and c.y < hc.y + hr.y * 0.3:
            return False
        return True

    def off(co):
        return 0.004 + 0.0035 * (0.5 + 0.5 * math.cos((co.x - hc.x) * 2 * math.pi / 0.017))  # cornrow ridges

    scalp = shell(ctx, name + '_scalp', pred, off, lambda c, n: HAIR, decimate=0.9, rim=0.0, relax=4, lift=(1.0, 1.0))

    hv = _verts(ctx, ['head'])
    back_head = max(c.y for c in hv)
    tie = Vector((hc.x, hc.y + hr.y * 0.5, hc.z + hr.z * 0.78))

    def back_y(z, x):
        vv = _verts(ctx, ['torso', 'neck', 'pelvis'], lambda c: abs(c.z - z) < 0.03 and abs(c.x - x) < 0.05)
        return max(c.y for c in vv) if vv else ctx.back_y

    def cr(p0, p1, p2, p3, t):
        t2, t3 = t * t, t * t * t
        return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)

    N = 18

    def build(bm, rl):
        # hair tie
        add_prim(bm, rl, 'cyl', trs(tie + Vector((0, 0.012, 0.004)), (0.026, 0.026, 0.022), (math.radians(-60), 0, 0)), ACCENT if tie_role is None else tie_role, u=14)
        for k in range(N):
            phi = 2 * math.pi * k / N
            sx, sz = math.cos(phi), math.sin(phi)
            spread = sx * 0.02
            jit = (_hash3(k, 1, 2) - 0.5) * 0.04
            q = [tie + Vector((sx * 0.012, 0.0, sz * 0.012 - 0.02)),
                 tie + Vector((sx * 0.016, 0.01, sz * 0.016)),
                 tie + Vector((spread * 1.5, 0.08, 0.025 + sz * 0.01)),
                 Vector((hc.x + spread * 2.4, back_head + 0.06, ctx.eye_z - 0.01)),
                 Vector((spread * 3.0 + jit * 0.5, back_y(ctx.neck.z - 0.04, 0) + 0.075, ctx.neck.z - 0.05)),
                 Vector((spread * 3.6 + jit, back_y(ctx.spine1.z - 0.02, spread * 3.6) + 0.055, ctx.spine1.z - 0.06)),
                 Vector((spread * 4.0 + jit * 1.3, back_y(ctx.waist + 0.12, spread * 4) + 0.05, ctx.waist + 0.08 - abs(jit) * 1.5))]
            pts = [q[0] * 2 - q[1]] + q + [q[-1] * 2 - q[-2]]
            path = []
            for j in range(1, len(pts) - 2):
                for s in range(8):
                    path.append(cr(pts[j - 1], pts[j], pts[j + 1], pts[j + 2], s / 8))
            path.append(q[-1])
            # tube with a braided (bulging every 1.3 cm) profile
            seg, rings, length = 6, [], 0.0
            for j, p in enumerate(path):
                if j:
                    length += (p - path[j - 1]).length
                d = (path[min(j + 1, len(path) - 1)] - path[max(j - 1, 0)]).normalized()
                a = d.orthogonal().normalized()
                b = d.cross(a)
                taper = 1.0 - 0.45 * (j / (len(path) - 1)) ** 3
                r = braid_r * taper * (0.82 + 0.18 * abs(math.sin(length / 0.013 * math.pi)))
                rings.append([bm.verts.new(p + (a * math.cos(2 * math.pi * i / seg) + b * math.sin(2 * math.pi * i / seg)) * r) for i in range(seg)])
            for r0, r1 in zip(rings, rings[1:]):
                for i in range(seg):
                    f = bm.faces.new((r0[i], r0[(i + 1) % seg], r1[(i + 1) % seg], r1[i]))
                    f[rl] = strand(k) if strand else HAIR
            f = bm.faces.new(list(reversed(rings[-1])))
            f[rl] = strand(k) if strand else HAIR
        # hoop earrings at the ear lobes
        for s in (1, -1):
            ear = _verts(ctx, ['head'], lambda c: (c.x - hc.x) * s > hr.x * 0.78 and ctx.eye_z - 0.075 < c.z < ctx.eye_z + 0.02)
            if not ear:
                continue
            lobe = min(ear, key=lambda c: c.z)
            Rr, rr = 0.017, 0.0017
            cen = lobe + Vector((s * 0.004, 0.0, -Rr + 0.004))
            ring = []
            for i in range(20):
                u = 2 * math.pi * i / 20
                cu = cen + Vector((0, math.cos(u) * Rr, math.sin(u) * Rr))
                rad = Vector((0, math.cos(u), math.sin(u)))
                ring.append([bm.verts.new(cu + (rad * math.cos(2 * math.pi * j / 6) + Vector((1, 0, 0)) * math.sin(2 * math.pi * j / 6)) * rr) for j in range(6)])
            for i in range(20):
                r0, r1 = ring[i], ring[(i + 1) % 20]
                for j in range(6):
                    f = bm.faces.new((r0[j], r1[j], r1[(j + 1) % 6], r0[(j + 1) % 6]))
                    f[rl] = earring

    def wf(co):
        nz = ctx.neck.z
        if co.z > nz + 0.06 or (co - hc).length < hr.length * 0.9:
            return [('Head', 1.0)]
        if co.z > nz - 0.04:
            t = (co.z - (nz - 0.04)) / 0.1
            return [('Head', 0.5 * t), ('Neck', 0.5), ('Spine1', 0.5 * (1 - t))]
        return [('Spine1', 0.75), ('Spine', 0.25)] if co.z > ctx.spine1.z - 0.1 else [('Spine', 0.7), ('Spine1', 0.3)]

    return [scalp, rigid(ctx, name + '_braids', build, wf)]


def build_street_outfits(ctx, female):
    p = 'street_'
    def outfit():
        parts = street_tee(ctx, p + 'tee', female)
        parts += street_jacket(ctx, p + 'jacket', female)
        parts += street_pants(ctx, p + 'pants', female)
        parts.append(street_sneakers(ctx, p + 'sneakers', female))
        parts.append(street_gloves(ctx, p + 'gloves', female))
        if not female:
            parts.append(street_backpack(ctx, p + 'backpack'))
        return parts
    out = [piece(ctx, 'street_outfit', outfit)]
    if female:
        out.append(piece(ctx, 'street_hair', lambda: street_hair_female(ctx, 'street_hair')))
    else:
        out.append(piece(ctx, 'street_hair', lambda: street_hair_male(ctx, 'street_hair')))
    return out
