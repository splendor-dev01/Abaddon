"""ABADDON drivable sedan: an original mid-size four-door, modelled in Blender (bpy), exported to
public/assets/vehicles/sedan.glb.

Run:  .venv-blender/bin/python3 -I tools/vehicles/build_car.py   (about a minute; then tools/vehicles/compress.sh)

How it is modelled (no scans, no third-party models, no manufacturer's design or badge):
  body      a loft of 36 cross-sections (13 points a side: underbody, rocker, door crease, shoulder, beltline,
            window line, roof rail, roof) along a side profile (trunk deck, rear window, roof, windshield, hood),
            Catmull-Clark subdivided twice. Glass, pillars, rocker and underbody are faces of that one surface, so every
            edge between them follows the surface. Door and hood shut lines are 4 mm strips. Wheel arches are boolean
            cuts. Ambient occlusion is baked into the vertex colours (Cycles).
  details   lamps, grille, intake, plates (blank), door handles and side repeaters are patches shrink-wrapped onto the
            body and thickened, so they sit on its curvature; mirrors, wipers and exhausts are separate solids.
  interior  floor, door cards, firewall, dashboard with binnacle and screen, steering wheel on its own node, two
            front seats, rear bench, console, selector. Seen through the glass.
  wheels    18-inch five-spoke rims, 225/45 tyres with tread grooves, brake discs. Each wheel is a steering node
            (wheel_FL...) with a spinning child (spin_FL...); the caliper stays on the steering node.
  lamps     separate materials so the game can switch them: head, tail, brake, reverse, ind_L, ind_R.
  sockets   seat_driver (hip point), door_L / door_R (where a person stands to get in).

Frame: Blender +Y is the front, +X the right side, +Z up, ground at Z = 0. The root is turned 180 degrees about Z,
which after the glTF Y-up conversion puts the front of the car on three.js +Z (the game's heading convention).
"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- vehicle classes
# Every class is modelled in the sedan's reference frame (the profile functions below), with its own greenhouse,
# roof, doors and trunk, then deformed to the class's real dimensions: x by the width, y piecewise through the axles,
# z piecewise through the sill, belt and roof. The wheel arches are cut after that, at the class's own axles and tyre
# size, so they always fit the wheels. All shapes are original; none follows a manufacturer's design.
#   CAR_CLASS=sedan|compact|suv|sports|muscle|van|police|taxi
CLASSES = {
    # L, W: body; WR: tyre radius; AXF/AXR: axles; TRACK; Z: (sedan height -> class height) points
    # hcr/hcf: greenhouse rear and front ramps (s); roof(k, s) curvature; pillars: B pillars (s ranges); doors: seams;
    # handles; trunk: separate trunk lid (False: hatch / rear doors)
    'sedan': dict(L=4.75, W=1.82, WR=0.33, AXF=1.42, AXR=-1.38, TRACK=1.58, Z=[(0, 0), (1.5, 1.5)],
                  hcr=(0.2, 0.375), hcf=(0.575, 0.775), roofk=0.75, roofc=0.47, pillars=[(0.46, 0.49)],
                  doors=[0.3, 0.475, 0.705], handles=[0.635, 0.405], trunk=True),
    'compact': dict(L=4.1, W=1.76, WR=0.31, AXF=1.28, AXR=-1.27, TRACK=1.52, Z=[(0, 0), (0.925, 0.92), (1.5, 1.53)],
                    hcr=(0.045, 0.2), hcf=(0.575, 0.775), roofk=0.62, roofc=0.47, pillars=[(0.47, 0.5)],
                    doors=[0.3, 0.485, 0.705], handles=[0.64, 0.42], trunk=False),
    'suv': dict(L=4.72, W=1.92, WR=0.37, AXF=1.4, AXR=-1.43, TRACK=1.65,
                Z=[(0, 0), (0.17, 0.27), (0.925, 1.12), (1.5, 1.8)],
                hcr=(0.03, 0.12), hcf=(0.6, 0.77), roofk=0.22, roofc=0.45, pillars=[(0.46, 0.49), (0.21, 0.24)],
                doors=[0.27, 0.475, 0.705], handles=[0.64, 0.4], trunk=False),
    'sports': dict(L=4.45, W=1.9, WR=0.34, AXF=1.3, AXR=-1.32, TRACK=1.62,
                   Z=[(0, 0), (0.17, 0.11), (0.925, 0.76), (1.5, 1.24)],
                   hcr=(0.2, 0.44), hcf=(0.6, 0.76), roofk=1.1, roofc=0.5, pillars=[],
                   doors=[0.39, 0.705], handles=[0.45], trunk=True, spoiler=True),
    'muscle': dict(L=4.92, W=1.93, WR=0.35, AXF=1.5, AXR=-1.42, TRACK=1.62,
                   Z=[(0, 0), (0.17, 0.14), (0.925, 0.86), (1.5, 1.32)],
                   hcr=(0.22, 0.45), hcf=(0.58, 0.72), roofk=0.9, roofc=0.5, pillars=[],
                   doors=[0.37, 0.67], handles=[0.43], trunk=True, scoop=True),
    'van': dict(L=5.25, W=2.0, WR=0.35, AXF=1.75, AXR=-1.6, TRACK=1.72,
                Z=[(0, 0), (0.17, 0.24), (0.925, 1.08), (1.5, 2.13)],
                hcr=(0.0, 0.025), hcf=(0.8, 0.93), roofk=0.0, roofc=0.45, pillars=[(0.4, 0.42), (0.64, 0.66), (0.2, 0.22)],
                doors=[0.4, 0.62, 0.66, 0.8], handles=[0.76, 0.6], trunk=False),
}
CLASSES['police'] = dict(CLASSES['sedan'], beacons=True, stripe=True)
CLASSES['taxi'] = dict(CLASSES['sedan'], roofsign=True)
CLS_NAME = os.environ.get('CAR_CLASS', 'sedan')
C = CLASSES[CLS_NAME]
OUT = os.path.join(HERE, '..', '..', 'assets-src', 'vehicles', CLS_NAME + '_raw.glb')
os.makedirs(os.path.dirname(OUT), exist_ok=True)
BAKE = os.environ.get('CAR_AO', '0') == '1'  # vertex AO smudged the end caps; the game's contact shadow grounds the car

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- dimensions (m)
L, W = 4.75, 1.82
HW = W / 2
WR = 0.33  # tyre radius
AX_R, AX_F = -1.38, 1.42  # axle positions along Y (rear, front)
TRACK = 1.58


def mat(name, color, metal=0.0, rough=0.5, emit=None, alpha=1.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if coat:
        b.inputs['Coat Weight'].default_value = coat
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = 1.0
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
    return m


M = {
    'paint': mat('paint', (0.8, 0.8, 0.8), 0.45, 0.3, coat=1.0),
    'gloss': mat('trim_gloss', (0.012, 0.012, 0.013), 0.2, 0.12),
    'black': mat('plastic_black', (0.022, 0.022, 0.024), 0.0, 0.7),
    'gap': mat('gap', (0.005, 0.005, 0.005), 0.0, 0.9),
    'chrome': mat('chrome', (0.75, 0.76, 0.78), 1.0, 0.12),
    'glass': mat('glass', (0.02, 0.025, 0.03), 0.0, 0.03, alpha=0.62),
    'head': mat('head', (0.75, 0.77, 0.8), 0.6, 0.15, emit=(1.0, 0.96, 0.88)),
    'tail': mat('tail', (0.32, 0.015, 0.012), 0.1, 0.2, emit=(1.0, 0.04, 0.02)),
    'brake': mat('brake', (0.32, 0.015, 0.012), 0.1, 0.2, emit=(1.0, 0.02, 0.01)),
    'reverse': mat('reverse', (0.6, 0.6, 0.62), 0.3, 0.15, emit=(1.0, 1.0, 1.0)),
    'ind_L': mat('ind_L', (0.5, 0.25, 0.02), 0.2, 0.2, emit=(1.0, 0.45, 0.02)),
    'ind_R': mat('ind_R', (0.5, 0.25, 0.02), 0.2, 0.2, emit=(1.0, 0.45, 0.02)),
    'plate': mat('plate', (0.82, 0.82, 0.8), 0.0, 0.45),
    'tyre': mat('tyre', (0.025, 0.025, 0.026), 0.0, 0.88),
    'rim': mat('rim', (0.62, 0.63, 0.65), 0.9, 0.28),
    'disc': mat('disc', (0.35, 0.35, 0.36), 0.95, 0.45),
    'caliper': mat('caliper', (0.06, 0.06, 0.065), 0.4, 0.5),
    'fabric': mat('int_fabric', (0.035, 0.035, 0.038), 0.0, 0.95),
    'iplast': mat('int_plastic', (0.04, 0.04, 0.043), 0.0, 0.62),
    'screen': mat('int_screen', (0.01, 0.012, 0.016), 0.0, 0.08, emit=(0.04, 0.06, 0.09)),
    'mirror': mat('mirror_glass', (0.6, 0.62, 0.65), 1.0, 0.04),
    # class extras: police stripe and beacons, taxi roof sign (lamp materials are switched by the game by name)
    'stripe': mat('stripe', (0.02, 0.05, 0.16), 0.3, 0.35, coat=1.0),
    'beacon_R': mat('beacon_R', (0.4, 0.02, 0.02), 0.1, 0.2, emit=(1.0, 0.05, 0.03), alpha=0.9),
    'beacon_B': mat('beacon_B', (0.02, 0.05, 0.4), 0.1, 0.2, emit=(0.05, 0.2, 1.0), alpha=0.9),
    'sign': mat('sign', (0.85, 0.8, 0.55), 0.0, 0.4, emit=(1.0, 0.92, 0.6)),
}


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def table(pts, s):
    """Piecewise interpolation of (s, v) pairs with smoothstep easing between them."""
    if s <= pts[0][0]:
        return pts[0][1]
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if s <= b:
            return va + (vb - va) * smooth((s - a) / (b - a))
    return pts[-1][1]


# ---------------------------------------------------------------- side profile (s: 0 rear .. 1 front)
def Y(s):
    return (s - 0.5) * L


def zb(s):  # underbody height (rises at the overhangs)
    return table([(0, 0.33), (0.05, 0.24), (0.12, 0.17), (0.88, 0.17), (0.95, 0.23), (1, 0.27)], s)


def belt(s):
    return 0.925 - 0.05 * s


def deck(s):  # trunk lid / hood surface at the edge (centre gets a crown on top)
    return table([(0, 0.78), (0.012, 0.9), (0.045, 0.95), (0.14, 0.965), (0.2, 0.965), (0.77, 0.92), (0.86, 0.885),
                  (0.94, 0.835), (0.975, 0.79), (1, 0.7)], s)


def roof(s):
    return 1.44 - C['roofk'] * (s - C['roofc']) ** 2


def hc(s):  # how much greenhouse stands here: 0 deck, 1 full roof
    (r0, r1), (f0, f1) = C['hcr'], C['hcf']
    if s < (r1 + f0) / 2:
        return smooth((s - r0) / (r1 - r0))
    return 1 - smooth((s - f0) / (f1 - f0))


GH0, GH1 = C['hcr'][0], C['hcf'][1]  # where the greenhouse begins and ends
DF = GH1 - 0.775  # how far the cabin front (windshield base, dash, seats) sits from the sedan's


def pw(s):  # plan-view width factor (rounded nose and tail)
    return table([(0, 0.86), (0.025, 0.95), (0.07, 0.99), (0.12, 1.0), (0.9, 1.0), (0.95, 0.975), (0.985, 0.91),
                  (1, 0.82)], s)


STATIONS = [0, 0.004, 0.012, 0.026, 0.045, 0.075, 0.11, 0.15, 0.19, 0.2, 0.225, 0.26, 0.3, 0.33, 0.375, 0.42,
            0.46, 0.475, 0.49, 0.52, 0.575, 0.61, 0.65, 0.69, 0.72, 0.745, 0.77, 0.8, 0.84, 0.88, 0.92,
            0.95, 0.972, 0.988, 0.996, 1.0]
# the class's own break points (greenhouse ramps, pillars) get stations too, so its lines stay crisp
_extra = [C['hcr'][0], C['hcr'][1], C['hcf'][0], C['hcf'][1]] + [p for pr in C['pillars'] for p in pr]
STATIONS = sorted({round(x, 4) for x in STATIONS + [min(1, max(0, e)) for e in _extra]})
STATIONS = [x for i, x in enumerate(STATIONS) if i == 0 or x - STATIONS[i - 1] > 0.0035]
SEAM_DOOR = [(d - 0.002, d + 0.002) for d in C['doors']]
SEAM_TOP = [(GH1 - 0.009, GH1 - 0.005)]  # hood shut line, just ahead of the windshield
NR = 13  # points per half ring


def ring(s):
    p = pw(s) * HW
    b, d, g = belt(s), deck(s), hc(s)
    if 0.2 < s < 0.775:  # under the glass the deck line just continues at the belt
        d = max(d, b + 0.03) if g > 0 else d
    r = roof(s)
    lo = zb(s)
    # tumblehome: the glass leans in; the roof rail sits well inboard of the shoulder
    G = [(0.905 * p, b + 0.03), (0.75 * p, r - 0.075), (0.665 * p, r - 0.018), (0.34 * p, r + 0.012), (0, r + 0.018)]
    D = [(0.87 * p, d), (0.66 * p, d + 0.022), (0.46 * p, d + 0.036), (0.22 * p, d + 0.046), (0, d + 0.05)]
    top = []
    for i in range(5):
        k = g if i > 0 else max(g, 0.0)
        if i == 0:  # the window's lower edge stays on the belt wherever any glass stands
            k = min(1.0, g * 3)
        top.append((D[i][0] + (G[i][0] - D[i][0]) * k, D[i][1] + (G[i][1] - D[i][1]) * k))
    low = [(0, lo), (0.55 * p, lo), (0.88 * p, lo + 0.01), (0.95 * p, lo + 0.09), (0.985 * p, 0.38), (1.0 * p, 0.6),
           (0.992 * p, b - 0.07), (0.958 * p, b)]
    return low + top  # 13 points, x >= 0


def build_body():
    bm = bmesh.new()
    rows = []  # per station: list of verts around the full ring (0..24)
    for s in STATIONS:
        h = ring(s)
        y = Y(s)
        right = [bm.verts.new((x, y, z)) for x, z in h]
        left = [bm.verts.new((-x, y, z)) for x, z in reversed(h[1:-1])]
        rows.append(right + left)  # 0..12 right (bottom centre .. top centre), then left 11..1
    n = len(rows[0])  # 24

    def side_row(j):  # ring index -> (row band index on the half ring 0..11, side)
        if j < 12:
            return j, 1
        return 23 - j, -1

    faces = []
    for a in range(len(STATIONS) - 1):
        s0, s1 = STATIONS[a], STATIONS[a + 1]
        sm = (s0 + s1) / 2
        for j in range(n):
            jj = (j + 1) % n
            f = bm.faces.new([rows[a][j], rows[a][jj], rows[a + 1][jj], rows[a + 1][j]])
            band, side = side_row(j)  # band b spans half-ring points b..b+1
            m = 'paint'
            g = hc(sm)
            if band <= 1:
                m = 'black'  # underbody
            elif band == 2:
                m = 'black'  # rocker / lower sill
            elif band == 8:  # window band (belt line to window top)
                if g > 0.02 and GH0 + 0.035 < sm < GH1 - 0.005 and not any(a < sm < b for a, b in C['pillars']):
                    m = 'glass'
                elif g > 0.02 and GH0 <= sm < GH1:
                    m = 'gloss'  # B pillar and the window surround
            elif band == 9 and GH0 <= sm < GH1 and 0.05 < g < 0.98:
                m = 'paint'  # A and C pillars in body colour
            elif band >= 10 and GH0 <= sm < GH1 and g < 0.985 and g > 0.0:
                m = 'glass'  # windshield, rear window
            f.material_index = list(M).index(m)
            f.smooth = True
            faces.append(f)
    # nose and tail: a grid across between the two sides, with a centre column so no face spans the whole width
    for a, out in ((0, -1), (len(STATIONS) - 1, 1)):
        R = rows[a]
        CC = [R[0]]
        for k in range(1, 12):
            co = R[k].co
            CC.append(bm.verts.new((0, co.y + out * 0.012, co.z)))
        CC.append(R[12])
        for k in range(12):
            for q in ([R[k], R[k + 1], CC[k + 1], CC[k]], [CC[k], CC[k + 1], R[(n - k - 1) % n], R[(n - k) % n]]):
                uq = []
                for v in q:
                    if v not in uq:
                        uq.append(v)
                if len(uq) < 3:
                    continue
                try:
                    f = bm.faces.new(uq)
                    f.material_index = list(M).index('black' if k <= 2 else 'paint')
                    f.smooth = True
                except ValueError:
                    pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('body')
    bm.to_mesh(me)
    bm.free()
    for m in M.values():
        me.materials.append(m)
    ob = bpy.data.objects.new('body', me)
    scene.collection.objects.link(ob)
    # crease the beltline and the window line so the shoulder reads as a sharp character line
    crease = me.attributes.new('crease_edge', 'FLOAT', 'EDGE') if 'crease_edge' not in me.attributes else me.attributes['crease_edge']
    co = [v.co for v in me.vertices]
    for e in me.edges:
        a, b = co[e.vertices[0]], co[e.vertices[1]]
        if abs(a.y - b.y) > 0.01 and abs(abs(a.x) - abs(b.x)) < 0.05:  # along the length
            for s in (0.4,):
                pass
            za, zb_ = a.z, b.z
            sa = a.y / L + 0.5
            if abs(za - belt(sa)) < 0.004 and abs(abs(a.x) - 0.958 * pw(sa) * HW) < 0.01:
                crease.data[e.index].value = 0.85
    sub = ob.modifiers.new('sub', 'SUBSURF')
    sub.levels = sub.render_levels = 2
    sub.boundary_smooth = 'ALL'
    apply(ob)
    return ob


def cut_arches(ob):
    """Wheel arches: cylinders cut through the outer 0.34 m of each side, at the class's axles and tyre size
    (after the body was deformed to the class)."""
    hw, wr = C['W'] / 2, C['WR']
    for ay in (C['AXR'], C['AXF']):
        for sx in (1, -1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=wr + 0.05, depth=0.7,
                                                location=(sx * (hw - 0.34 + 0.35 + 0.02), ay, wr - 0.005),
                                                rotation=(0, math.pi / 2, 0))
            c = bpy.context.active_object
            c.data.materials.append(M['black'])
            bo = ob.modifiers.new('arch', 'BOOLEAN')
            bo.operation = 'DIFFERENCE'
            bo.solver = 'EXACT'
            bo.material_mode = 'TRANSFER'
            bo.object = c
            apply(ob)
            bpy.data.objects.remove(c, do_unlink=True)
    return ob


def apply(ob):
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


# ---------------------------------------------------------------- shrink-wrapped detail patches
_TREE = {}
BODY = []


def patch(name, outline, centre, normal, up, mat_name, thick=0.006, offset=0.002, res=(16, 6), target=None):
    target = target or BODY[0]
    """A thin part that follows the body: outline(u, v) -> (a, b) maps a unit grid (u, v in 0..1) to local offsets
    (a along the patch's right, b along up) around `centre`. Each grid point is ray cast onto the body along -normal
    and lifted `offset` off it along the surface normal; grid cells whose corners miss are left out."""
    from mathutils.bvhtree import BVHTree
    if target.name not in _TREE:
        _TREE[target.name] = BVHTree.FromObject(target, bpy.context.evaluated_depsgraph_get())
    tree = _TREE[target.name]
    n = Vector(normal).normalized()
    u_ = Vector(up).normalized()
    r_ = u_.cross(n).normalized()
    u_ = n.cross(r_).normalized()
    bm = bmesh.new()
    nu, nv = res
    vs = []
    for j in range(nv + 1):
        row = []
        for i in range(nu + 1):
            a, b = outline(i / nu, j / nv)
            p0 = Vector(centre) + r_ * a + u_ * b + n * 0.45
            hit, hn, _, _ = tree.ray_cast(p0, -n, 0.9)
            row.append(bm.verts.new(hit + hn * offset) if hit is not None and hn.dot(n) > 0.15 else None)
        vs.append(row)
    for j in range(nv):
        for i in range(nu):
            q = [vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]]
            if all(q):
                f = bm.faces.new(q)
                f.smooth = True
    for v in [v for v in bm.verts if not v.link_faces]:
        bm.verts.remove(v)
    bm.normal_update()
    for f in bm.faces:
        if f.normal.dot(n) < 0:
            f.normal_flip()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M[mat_name])
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    if thick > 0:
        so = ob.modifiers.new('so', 'SOLIDIFY')
        so.thickness = thick
        so.offset = 1.0
        so.use_even_offset = True
        apply(ob)
    return ob


def line(name, pts_fn, n_out, width=0.0045, segs=24, mat_name='gap'):
    """A panel shut line: a thin dark strip along a curve on the body, projected along -n_out."""
    def outline(u, v):
        a, b = pts_fn(u)
        return a + (v - 0.5) * width * 0, b + (v - 0.5) * width
    return outline


def rrect(w, h, r=0.35, taper=0.0, skew=0.0):
    """Rounded-rectangle-ish outline for a patch: width w, height h, corners eased; taper narrows the top."""
    def f(u, v):
        a = (u - 0.5) * w * (1 - taper * v)
        b = (v - 0.5) * h + skew * (u - 0.5) * w
        # round the corners by pulling them in
        cu, cv = abs(u - 0.5) * 2, abs(v - 0.5) * 2
        k = min(1.0, max(0.0, cu ** 6 + cv ** 6 - 1 + r) / r) if r else 0
        return a * (1 - 0.06 * k), b * (1 - 0.12 * k)
    return f


def details(body):
    obs = []
    sf = lambda s: Y(s)
    # headlights: swept lamps on the front corners
    for sx in (1, -1):
        obs.append(patch('head_' + ('R' if sx > 0 else 'L'), rrect(0.42, 0.1, taper=0.3, skew=0.12 * sx),
                         (sx * 0.6, sf(0.99), 0.7), (sx * 0.45, 1, 0.12), (0, 0, 1), 'head', target=body))
        # amber corner indicator below it
        obs.append(patch('indF_' + ('R' if sx > 0 else 'L'), rrect(0.12, 0.035), (sx * 0.72, sf(0.985), 0.6),
                         (sx * 0.6, 1, 0), (0, 0, 1), 'ind_R' if sx > 0 else 'ind_L', target=body))
        # tail lamp: outer (tail) and inner (brake) halves, wrapping the rear corners
        obs.append(patch('tail_' + ('R' if sx > 0 else 'L'), rrect(0.36, 0.11, taper=-0.1), (sx * 0.64, sf(0.012), 0.85),
                         (sx * 0.4, -1, 0.05), (0, 0, 1), 'tail', target=body))
        obs.append(patch('brake_' + ('R' if sx > 0 else 'L'), rrect(0.16, 0.06), (sx * 0.4, sf(0.0), 0.86),
                         (sx * 0.1, -1, 0.05), (0, 0, 1), 'brake', target=body))
        obs.append(patch('rev_' + ('R' if sx > 0 else 'L'), rrect(0.1, 0.04), (sx * 0.5, sf(0.0), 0.5),
                         (0, -1, 0), (0, 0, 1), 'reverse', target=body))
        obs.append(patch('indR_' + ('R' if sx > 0 else 'L'), rrect(0.08, 0.035), (sx * 0.75, sf(0.006), 0.77),
                         (sx * 0.4, -1, 0), (0, 0, 1), 'ind_R' if sx > 0 else 'ind_L', target=body))
        # side repeater on the front fender
        obs.append(patch('rep_' + ('R' if sx > 0 else 'L'), rrect(0.06, 0.018), (sx * HW, sf(min(0.74, GH1 - 0.03)), 0.72),
                         (sx, 0, 0), (0, 0, 1), 'ind_R' if sx > 0 else 'ind_L', target=body))
        # door handles
        for s in C['handles']:
            obs.append(patch('handle', rrect(0.15, 0.03), (sx * HW, sf(s), belt(s) - 0.1), (sx, 0, 0), (0, 0, 1),
                             'chrome', thick=0.012, offset=0.004, target=body))
    # grille and lower intake, front and rear plates
    obs.append(patch('grille', rrect(0.78, 0.14, taper=0.08), (0, sf(1.0), 0.54), (0, 1, 0.05), (0, 0, 1), 'gloss',
                     thick=0.008, target=body))
    for k in range(4):  # horizontal slats inside the grille
        obs.append(patch('slat', rrect(0.7, 0.01), (0, sf(1.0), 0.49 + k * 0.03), (0, 1, 0.05), (0, 0, 1), 'chrome',
                         thick=0.006, offset=0.009, res=(12, 1), target=body))
    obs.append(patch('intake', rrect(1.1, 0.1, taper=-0.1), (0, sf(1.0), 0.31), (0, 1, -0.1), (0, 0, 1), 'black',
                     thick=0.01, target=body))
    obs.append(patch('plateF', rrect(0.5, 0.11, r=0.05), (0, sf(1.0), 0.4), (0, 1, 0), (0, 0, 1), 'plate', offset=0.012,
                     target=body))
    obs.append(patch('plateR', rrect(0.5, 0.11, r=0.05), (0, sf(0.0), 0.6), (0, -1, 0.1), (0, 0, 1), 'plate',
                     target=body))
    obs.append(patch('diffuser', rrect(1.2, 0.09), (0, sf(0.0), 0.37), (0, -1, -0.2), (0, 0, 1), 'black', thick=0.01,
                     target=body))
    # panel shut lines: doors (vertical, rocker to belt), hood and trunk lid (across and along the fender tops)
    for sx in (1, -1):
        for s0 in C['doors']:
            zt = belt(s0) - 0.01
            obs.append(patch('shut', lambda u, v, zt=zt: ((v - 0.5) * 0.0045, (u - 0.5) * (zt - 0.3)),
                             (sx * HW, Y(s0), (zt + 0.3) / 2), (sx, 0, 0), (0, 0, 1), 'gap', thick=0, offset=0.0008,
                             res=(1, 24)))
        for s0, s1 in ((GH1 - 0.005, 0.985),) + (((0.015, C['hcr'][0]),) if C['trunk'] else ()):
            xm = sx * 0.83 * HW
            obs.append(patch('shut', lambda u, v, s0=s0, s1=s1: ((v - 0.5) * 0.0045, (u - 0.5) * (s1 - s0) * L),
                             (xm, Y((s0 + s1) / 2), 1.0), (0, 0, 1), (0, 1, 0), 'gap', thick=0, offset=0.0008,
                             res=(1, 30)))
    for s0 in (GH1 - 0.005,) + ((C['hcr'][0],) if C['trunk'] else ()):
        obs.append(patch('shut', lambda u, v: ((u - 0.5) * 1.66 * 0.83 * 1.0, (v - 0.5) * 0.0045), (0, Y(s0) + (0.02 if s0 > 0.5 else -0.03), 1.0),
                         (0, 0, 1), (0, 1, 0), 'gap', thick=0, offset=0.0008, res=(30, 1)))
    if C.get('stripe'):  # police: a dark band along both sides at door-handle height
        for sx in (1, -1):
            obs.append(patch('stripe', rrect(0.5 * L, 0.11, r=0.02), (sx * HW, Y(0.5), 0.66), (sx, 0, 0), (0, 0, 1),
                             'stripe', thick=0.002, offset=0.0015, res=(60, 2), target=body))
    return obs


# ---------------------------------------------------------------- solids built from primitives
class Part:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []

    def _mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def _tag(self, before, m, sm=True):
        mi = self._mi(M[m])
        for f in self.bm.faces:
            if f not in before:
                f.material_index = mi
                f.smooth = sm

    def box(self, c, s, m, rot=(0, 0, 0), bevel=0.0, segs=2):
        before = set(self.bm.faces)
        r = bmesh.ops.create_cube(self.bm, size=1.0)
        R = Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
        bmesh.ops.transform(self.bm, matrix=Matrix.Translation(Vector(c)) @ R @ Matrix.Diagonal((*s, 1)), verts=r['verts'])
        new = [f for f in self.bm.faces if f not in before]
        if bevel:
            edges = list({e for f in new for e in f.edges})
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, offset_type='OFFSET', segments=segs, profile=0.5,
                            affect='EDGES', clamp_overlap=True)
        self._tag(before, m)
        return self

    def cyl(self, a, b, r, m, r2=None, segs=24, caps=True):
        a, b = Vector(a), Vector(b)
        d = b - a
        before = set(self.bm.faces)
        res = bmesh.ops.create_cone(self.bm, cap_ends=caps, cap_tris=False, segments=segs, radius1=r,
                                    radius2=r if r2 is None else r2, depth=d.length)
        q = Vector((0, 0, 1)).rotation_difference(d.normalized())
        bmesh.ops.transform(self.bm, matrix=Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4(), verts=res['verts'])
        self._tag(before, m)
        return self

    def lathe(self, prof, m, segs=48, axis='X', closed=False, phase=0.0):
        """Revolve a profile [(r, x), ...] around the X axis."""
        before = set(self.bm.faces)
        grid = []
        for k in range(segs):
            t = 2 * math.pi * k / segs + phase
            c, s = math.cos(t), math.sin(t)
            grid.append([self.bm.verts.new((x, r * c, r * s)) for r, x in prof])
        n = len(prof)
        for k in range(segs):
            A, B = grid[k], grid[(k + 1) % segs]
            for i in range(n - 1 + (1 if closed else 0)):
                i2 = (i + 1) % n
                try:
                    self.bm.faces.new([A[i], A[i2], B[i2], B[i]])
                except ValueError:
                    pass
        self._tag(before, m)
        return self

    def torus(self, c, R, r, m, rot=(0, 0, 0), segs=40, rsegs=10):
        before = set(self.bm.faces)
        grid = []
        for k in range(segs):
            t = 2 * math.pi * k / segs
            row = []
            for j in range(rsegs):
                p = 2 * math.pi * j / rsegs
                row.append(self.bm.verts.new(((R + r * math.cos(p)) * math.cos(t), (R + r * math.cos(p)) * math.sin(t),
                                              r * math.sin(p))))
            grid.append(row)
        for k in range(segs):
            A, B = grid[k], grid[(k + 1) % segs]
            for j in range(rsegs):
                j2 = (j + 1) % rsegs
                self.bm.faces.new([A[j], B[j], B[j2], A[j2]])
        Rm = Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
        vs = [v for row in grid for v in row]
        bmesh.ops.transform(self.bm, matrix=Matrix.Translation(Vector(c)) @ Rm, verts=vs)
        self._tag(before, m)
        return self

    def build(self, parent=None, subsurf=0):
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-6)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        ob = bpy.data.objects.new(self.name, me)
        scene.collection.objects.link(ob)
        if subsurf:
            s = ob.modifiers.new('s', 'SUBSURF')
            s.levels = subsurf
            apply(ob)
        try:
            me.set_sharp_from_angle(angle=math.radians(40))
        except Exception:
            pass
        if parent:
            ob.parent = parent
        return ob


def empty(name, loc, parent=None, rot=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.05
    e.location = loc
    e.rotation_euler = rot
    if parent:
        e.parent = parent
    scene.collection.objects.link(e)
    return e


def mirrors_wipers_exhaust():
    p = Part('fittings')
    for sx in (1, -1):
        s = GH1 - 0.04
        y = Y(s)
        x = sx * (0.905 * HW + 0.02)
        z = belt(s) + 0.06
        # stalk from the door to the housing, housing with mirror face toward the rear
        p.box((x + sx * 0.06, y, z - 0.01), (0.12, 0.05, 0.03), 'black', bevel=0.008)
        p.box((x + sx * 0.16, y - 0.01, z + 0.03), (0.2, 0.09, 0.12), 'paint', rot=(0, 0, -sx * 6), bevel=0.035, segs=3)
        p.box((x + sx * 0.165, y - 0.058, z + 0.03), (0.17, 0.008, 0.095), 'mirror', rot=(0, 0, -sx * 6), bevel=0.01)
    # wipers lying at the base of the windshield
    yb = Y(GH1 - 0.003)
    zbase = deck(GH1 - 0.003) + 0.06
    for xc, ang in ((-0.28, 8), (0.3, 4)):
        p.box((xc, yb - 0.03, zbase), (0.62, 0.016, 0.012), 'black', rot=(0, 0, ang))
    # twin exhaust tips under the rear bumper
    for sx in (1, -1):
        p.cyl((sx * 0.55, Y(0.015), 0.27), (sx * 0.55, Y(0.06), 0.27), 0.036, 'chrome', segs=20)
        p.cyl((sx * 0.55, Y(0.01), 0.27), (sx * 0.55, Y(0.016), 0.27), 0.03, 'black', segs=20)
    # under-car tray so nothing shows between the arches
    p.box((0, 0, 0.19), (W - 0.5, L - 0.8, 0.02), 'black')
    return p.build()


# ---------------------------------------------------------------- interior
def interior():
    p = Part('interior')
    s_fw, s_rear = 0.765 + DF, max(0.25, GH0 + 0.05)  # firewall and parcel shelf
    yf, yr = Y(s_fw), Y(s_rear)
    floor = 0.3
    xin = 0.83
    # floor tub, door cards, firewall, rear bulkhead
    p.box((0, (yf + yr) / 2, floor), (2 * xin, yf - yr, 0.02), 'fabric')
    for sx in (1, -1):
        for y0, y1 in ((Y(0.48 + DF), Y(0.74 + DF)), (Y(0.3), Y(0.47 + DF))):
            p.box((sx * xin, (y0 + y1) / 2, 0.62), (0.03, y1 - y0, 0.62), 'iplast', bevel=0.01)
            p.box((sx * (xin - 0.04), (y0 + y1) / 2, 0.72), (0.06, y1 - y0 - 0.1, 0.05), 'iplast', bevel=0.015)  # armrest
    p.box((0, yf, 0.62), (2 * xin, 0.03, 0.64), 'iplast')
    p.box((0, yr, 0.62), (2 * xin, 0.03, 0.64), 'fabric')
    if C['trunk']:
        p.box((0, Y(0.225), belt(0.225) - 0.02), (2 * xin, 0.32, 0.03), 'fabric')  # parcel shelf
    # dashboard: a rounded slab across the car, binnacle in front of the driver, centre screen
    yd = Y(0.72 + DF)
    p.box((0, yd, 0.86), (2 * xin, 0.42, 0.16), 'iplast', bevel=0.05, segs=3)
    p.box((0, yd - 0.12, 0.72), (2 * xin - 0.1, 0.22, 0.14), 'iplast', bevel=0.04, segs=2)
    p.box((-0.37, yd - 0.12, 0.96), (0.34, 0.12, 0.08), 'iplast', bevel=0.03, segs=2)  # binnacle hood
    p.box((-0.37, yd - 0.16, 0.92), (0.28, 0.01, 0.08), 'screen')  # instrument display
    p.box((0, yd - 0.2, 0.9), (0.26, 0.015, 0.16), 'screen', rot=(-12, 0, 0), bevel=0.004)  # centre screen
    # centre console with selector
    p.box((0, Y(0.57 + DF), 0.45), (0.22, 0.75, 0.24), 'iplast', bevel=0.04, segs=2)
    p.cyl((0, Y(0.6 + DF), 0.57), (0, Y(0.6 + DF), 0.65), 0.018, 'iplast')
    p.box((0, Y(0.6 + DF), 0.665), (0.035, 0.05, 0.03), 'chrome', bevel=0.008)
    # front seats: cushion, backrest, headrest
    for sx in (1, -1):
        x = sx * 0.37
        ys = Y(0.55 + DF)
        p.box((x, ys, 0.47), (0.5, 0.52, 0.13), 'fabric', rot=(-4, 0, 0), bevel=0.04, segs=3)
        p.box((x, ys - 0.3, 0.8), (0.5, 0.12, 0.62), 'fabric', rot=(-14, 0, 0), bevel=0.045, segs=3)
        p.box((x, ys - 0.38, 1.2), (0.26, 0.09, 0.17), 'fabric', rot=(-10, 0, 0), bevel=0.035, segs=3)
        p.box((x - sx * 0.22, ys - 0.05, 0.53), (0.07, 0.5, 0.1), 'fabric', bevel=0.03, segs=2)  # bolster
    # rear bench (two-door cars have a small one further back; vans a bench behind the sliding door)
    yb = Y(0.34 if len(C['doors']) > 2 else 0.33)
    p.box((0, yb, 0.45), (1.42, 0.5, 0.14), 'fabric', rot=(-5, 0, 0), bevel=0.05, segs=3)
    if len(C['doors']) > 2:
        p.box((0, yb - 0.27, 0.78), (1.42, 0.13, 0.58), 'fabric', rot=(-18, 0, 0), bevel=0.05, segs=3)
        for x in (-0.4, 0.4):
            p.box((x, yb - 0.34, 1.12), (0.24, 0.08, 0.13), 'fabric', rot=(-14, 0, 0), bevel=0.03, segs=2)
    else:  # coupe: a low occasional bench under the fastback, no headrests
        p.box((0, yb - 0.22, 0.68), (1.3, 0.13, 0.38), 'fabric', rot=(-26, 0, 0), bevel=0.05, segs=3)
    return p.build()


def steering(parent):
    # column axis: from the dash toward the driver, tilted up; the node's local -Z points along it toward the driver
    c = Vector((-0.37, Y(0.655 + DF), 0.88))
    tilt = math.radians(62)  # wheel plane leaned back from vertical
    node = empty('steer_wheel', c, parent, rot=(tilt, 0, 0))
    p = Part('steer_wheel_mesh')
    p.torus((0, 0, 0), 0.185, 0.016, 'iplast', rot=(0, 0, 0))
    p.cyl((0, 0, -0.02), (0, 0, 0.03), 0.05, 'iplast', segs=24)  # hub
    for ang in (0, 180, 270):
        a = math.radians(ang)
        p.box((math.cos(a) * 0.1, math.sin(a) * 0.1, 0), (0.17 if ang != 270 else 0.03, 0.03 if ang != 270 else 0.17, 0.015),
              'iplast', bevel=0.006)
    p.cyl((0, 0, 0.03), (0, 0, 0.25), 0.03, 'iplast', segs=16)  # column into the dash
    ob = p.build(node)
    return node


# ---------------------------------------------------------------- wheels
def wheel(name, loc, outward):
    """A steering node at the hub with the spinning tyre/rim/disc under it; outward = +1 (right) or -1 (left)."""
    node = empty('wheel_' + name, loc, None, rot=(0, 0, 0 if outward > 0 else math.pi))
    spin = empty('spin_' + name, (0, 0, 0), node)
    # tyre: lathe profile (radius, x) from the inner bead round the tread to the outer bead, with tread grooves
    hw = 0.112
    prof = [(0.232, -hw + 0.01), (0.262, -hw - 0.004), (0.3, -hw - 0.002), (0.322, -hw + 0.008), (0.33, -hw + 0.024)]
    for gx in (-0.062, -0.022, 0.022, 0.062):
        prof += [(0.33, gx - 0.006), (0.322, gx - 0.005), (0.322, gx + 0.005), (0.33, gx + 0.006)]
    prof += [(0.33, hw - 0.024), (0.322, hw - 0.008), (0.3, hw + 0.002), (0.262, hw + 0.004), (0.232, hw - 0.01)]
    p = Part('tyre_' + name)
    p.lathe(prof, 'tyre', segs=56)
    # rim: barrel, outer lip, dished face with five double spokes, hub, cap and nuts
    p.lathe([(0.224, -0.1), (0.229, -0.1), (0.229, 0.096), (0.236, 0.1), (0.226, 0.106), (0.212, 0.1),
             (0.205, -0.09), (0.224, -0.1)], 'rim', segs=48)
    p.lathe([(0.0, 0.085), (0.04, 0.086), (0.062, 0.082), (0.07, 0.07), (0.062, 0.05), (0.0, 0.05)], 'rim', segs=32)
    for k in range(5):
        for off in (-7.5, 7.5):
            a = math.radians(k * 72 + off)
            r0, r1 = 0.06, 0.214
            rm = (r0 + r1) / 2
            ca, sa = math.cos(a), math.sin(a)
            # a tapered bar from hub to lip, its outer face sweeping out (dish)
            p.box((0.084, ca * rm, sa * rm), (0.026, 0.026, r1 - r0), 'rim', rot=(math.degrees(a) - 90, 0, 0), bevel=0.006)
    for k in range(5):
        a = math.radians(k * 72 + 36)
        p.cyl((0.08, math.cos(a) * 0.045, math.sin(a) * 0.045), (0.094, math.cos(a) * 0.045, math.sin(a) * 0.045), 0.009,
              'chrome', segs=6)
    p.cyl((0.084, 0, 0), (0.092, 0, 0), 0.028, 'gloss', segs=24)  # centre cap (no badge)
    # brake disc behind the spokes
    p.lathe([(0.08, -0.015), (0.17, -0.015), (0.17, 0.012), (0.08, 0.012)], 'disc', segs=40, closed=True)
    ob = p.build(spin)
    # caliper: on the steering node, at the trailing top of the disc (does not spin)
    c = Part('caliper_' + name)
    c.box((0.0, -0.12, 0.08), (0.06, 0.07, 0.13), 'caliper', rot=(-35, 0, 0), bevel=0.012)
    c.build(node)
    return node


# ---------------------------------------------------------------- deformation to the class
def pwl(pts, v):
    """Piecewise-linear map through (from, to) points, extended past the ends with the end slopes."""
    if v <= pts[0][0]:
        (a, A), (b, B) = pts[0], pts[1]
    elif v >= pts[-1][0]:
        (a, A), (b, B) = pts[-2], pts[-1]
    else:
        for (a, A), (b, B) in zip(pts, pts[1:]):
            if v <= b:
                break
    return A + (B - A) * (v - a) / (b - a)


YMAP = [(-L / 2, -C['L'] / 2), (AX_R, C['AXR']), (AX_F, C['AXF']), (L / 2, C['L'] / 2)]
XK = C['W'] / W


def deform_co(co):
    return Vector((co.x * XK, pwl(YMAP, co.y), pwl(C['Z'], co.z)))


def deform(ob):
    for v in ob.data.vertices:
        v.co = deform_co(v.co)
    ob.data.update()


def extras(root):
    """Class fittings, built in the class's own frame (after the deformation)."""
    obs = []
    roof_z = pwl(C['Z'], roof(0.5) + 0.018)
    if C.get('beacons'):  # police light bar across the roof, push bar on the nose
        p = Part('beacons')
        y = pwl(YMAP, Y(0.5))
        p.box((0, y, roof_z + 0.03), (1.2, 0.26, 0.05), 'black', bevel=0.012)
        p.box((-0.33, y, roof_z + 0.09), (0.5, 0.22, 0.08), 'beacon_R', bevel=0.03, segs=2)
        p.box((0.33, y, roof_z + 0.09), (0.5, 0.22, 0.08), 'beacon_B', bevel=0.03, segs=2)
        p.box((0, y, roof_z + 0.09), (0.14, 0.22, 0.07), 'chrome', bevel=0.02)
        yn = C['L'] / 2 + 0.06
        for sx in (1, -1):
            p.box((sx * 0.42, yn - 0.03, 0.5), (0.05, 0.12, 0.42), 'black', bevel=0.012)
        p.box((0, yn, 0.62), (1.0, 0.05, 0.05), 'black', bevel=0.012)
        p.box((0, yn, 0.4), (1.0, 0.05, 0.05), 'black', bevel=0.012)
        obs.append(p.build())
    if C.get('roofsign'):  # taxi: a lit sign on the roof (blank: no company name)
        p = Part('roofsign')
        y = pwl(YMAP, Y(0.48))
        p.box((0, y, roof_z + 0.02), (0.5, 0.2, 0.03), 'black')
        p.box((0, y, roof_z + 0.11), (0.62, 0.15, 0.16), 'sign', bevel=0.03, segs=2)
        obs.append(p.build())
    if C.get('spoiler'):  # sports: a lip on the trunk lid
        p = Part('spoiler')
        y = pwl(YMAP, Y(0.04))
        z = pwl(C['Z'], deck(0.04) + 0.05)
        p.box((0, y, z + 0.03), (1.35, 0.16, 0.022), 'gloss', rot=(8, 0, 0), bevel=0.008)
        for sx in (1, -1):
            p.box((sx * 0.5, y + 0.02, z), (0.03, 0.08, 0.06), 'gloss', bevel=0.006)
        obs.append(p.build())
    if C.get('scoop'):  # muscle: a raised scoop on the hood
        p = Part('scoop')
        y = pwl(YMAP, Y(0.86))
        z = pwl(C['Z'], deck(0.86) + 0.05)
        p.box((0, y, z), (0.62, 0.6, 0.07), 'paint', bevel=0.03, segs=3)
        p.box((0, y + 0.29, z + 0.005), (0.44, 0.02, 0.045), 'black')
        obs.append(p.build())
    for ob in obs:
        ob.parent = root
    return obs


# ---------------------------------------------------------------- assemble
print('class', CLS_NAME)
print('body...')
body = build_body()
BODY.append(body)
print('details...')
parts = details(body)
fit = mirrors_wipers_exhaust()
print('interior...')
inside = interior()
root = empty(CLS_NAME, (0, 0, 0))
sw = steering(root)
# sockets: the driver sits on the left
seat = empty('seat_driver', (-0.37, Y(0.55 + DF), 0.52), root)
doorL = empty('door_L', (-(HW + 0.55), Y(0.6 + DF), 0.0), root)
doorR = empty('door_R', (HW + 0.55, Y(0.6 + DF), 0.0), root)
print('deforming to the class...')
for ob in [body, fit, inside] + parts:
    deform(ob)
for e in (sw, seat, doorL, doorR):
    e.location = deform_co(Vector(e.location))
for e in (doorL, doorR):  # a person stands just outside the class's own width
    e.location.x = (1 if e.location.x > 0 else -1) * (C['W'] / 2 + 0.55)
    e.location.z = 0.0
_TREE.clear()
body = cut_arches(body)
for ob in [body, fit, inside] + parts:
    ob.parent = root
extras(root)
WK = C['WR'] / WR
for nm, (x, y) in {'FL': (-C['TRACK'] / 2, C['AXF']), 'FR': (C['TRACK'] / 2, C['AXF']), 'RL': (-C['TRACK'] / 2, C['AXR']),
                   'RR': (C['TRACK'] / 2, C['AXR'])}.items():
    wn = wheel(nm, (x, y, C['WR']), 1 if x > 0 else -1)
    wn.scale = (WK, WK, WK)
    wn.parent = root

# join the shrink-wrapped patches into the body as one mesh (fewer draw calls), keeping their materials
bpy.ops.object.select_all(action='DESELECT')
for ob in parts:
    ob.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
# drop material slots nothing uses
me = body.data
used = {p.material_index for p in me.polygons}
for i in reversed(range(len(me.materials))):
    if i not in used:
        body.active_material_index = i
        bpy.ops.object.material_slot_remove()

if BAKE:
    print('baking AO to vertex colours...')
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 48
    scene.cycles.device = 'CPU'
    world = bpy.data.worlds.new('w')
    scene.world = world
    world.light_settings.distance = 0.6
    # a ground plane so the underbody and the lower doors darken toward the road
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
    ground = bpy.context.active_object
    for ob in (body, inside):
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        if 'ao' not in ob.data.color_attributes:
            ob.data.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER')
        ob.data.color_attributes.active_color = ob.data.color_attributes['ao']
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    bpy.data.objects.remove(ground, do_unlink=True)

root.rotation_euler = (0, 0, math.pi)
bpy.ops.object.select_all(action='DESELECT')
tri = 0
for ob in scene.objects:
    if ob.type == 'MESH':
        tri += sum(len(p.vertices) - 2 for p in ob.data.polygons)
print('triangles', tri)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True,
                          export_vertex_color='ACTIVE' if BAKE else 'NONE', export_all_vertex_colors=False,
                          export_animations=False, export_cameras=False, export_lights=False)
bpy.ops.wm.save_as_mainfile(filepath=OUT.replace('_raw.glb', '.blend'))
print('wrote', OUT)
