"""ABADDON weapons: original models generated in Blender (bpy), exported to public/assets/weapons/weapons.glb.

Run:  .venv-blender/bin/python -I tools/weapons/build_weapons.py   (then tools/characters/compress.sh for meshopt)

Every weapon is modelled from beveled boxes, cylinders and extruded side profiles (the silhouette of a grip, a stock,
a blade), with physically based materials (gunmetal, polymer, steel, wood, rubber, glass). Fictional designs: they
follow the real layout of each class (a pistol's slide and frame, a rifle's upper and lower receiver, a pump gun's
tube magazine) without copying any manufacturer's product.

Frame (Blender): +Y is the barrel direction, +Z up, +X the weapon's right. The origin of each weapon is where the
firing hand holds it (the grip). Each weapon is an empty named after its id (src/conflict/arms.ts) with:
  body       the static mesh
  mag        magazine (a separate node: it leaves the weapon during the reload)
  slide/bolt/pump   the part that moves when it fires or is cycled
  shell      a 12-gauge shell (shotgun only, shown while loading)
  sockets (empties): muzzle, fore (support hand), eject (ejection port), sight (eye point for aiming)
Loose rounds for ejected brass: casing_s (pistol / SMG), casing_r (rifle), casing_m (marksman), shell_12.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix, Euler

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'weapons', 'weapons.glb')

# ---------------------------------------------------------------- scene and materials
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def mat(name, color, metal, rough, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = 1.0
    return m


M = {
    'gun': mat('gunmetal', (0.045, 0.047, 0.05), 0.85, 0.38),
    'steel': mat('steel', (0.32, 0.33, 0.34), 1.0, 0.28),
    'blued': mat('blued', (0.03, 0.035, 0.045), 0.9, 0.3),
    'poly': mat('polymer', (0.028, 0.029, 0.031), 0.0, 0.62),
    'fde': mat('polymer_fde', (0.17, 0.135, 0.09), 0.0, 0.66),
    'odg': mat('polymer_od', (0.075, 0.085, 0.055), 0.0, 0.68),
    'wood': mat('walnut', (0.075, 0.032, 0.014), 0.0, 0.45),
    'rubber': mat('rubber', (0.016, 0.016, 0.017), 0.0, 0.92),
    'glass': mat('lens', (0.02, 0.05, 0.08), 0.2, 0.04),
    'brass': mat('brass', (0.78, 0.55, 0.22), 1.0, 0.3),
    'red': mat('hull_red', (0.5, 0.04, 0.03), 0.0, 0.5),
    'blade': mat('blade', (0.5, 0.51, 0.52), 1.0, 0.2),
    'dot': mat('dot', (0.9, 0.05, 0.03), 0.0, 0.4, emit=(1.0, 0.05, 0.02)),
}


# ---------------------------------------------------------------- mesh building
class Part:
    """One mesh node built from primitives; every primitive carries a material."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []

    def _mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def _finish(self, geom_faces, m, bevel, segs=1, size=1.0):
        mi = self._mi(m)
        for f in geom_faces:
            f.material_index = mi
            f.smooth = True
        # small details stay sharp boxes: a bevel there costs triangles nobody sees on a phone screen
        if bevel > 0 and size > 0.006:
            edges = list({e for f in geom_faces for e in f.edges})
            try:
                bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, offset_type='OFFSET', segments=segs, profile=0.5,
                                affect='EDGES', clamp_overlap=True)
            except Exception:
                pass

    def box(self, c, s, m, bevel=0.0015, rot=(0, 0, 0), segs=1):
        """Box at centre c with full size s (x, y, z), rotated (degrees, XYZ)."""
        before = set(self.bm.faces)
        r = bmesh.ops.create_cube(self.bm, size=1.0)
        vs = r['verts']
        R = Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
        M4 = Matrix.Translation(Vector(c)) @ R @ Matrix.Diagonal((*s, 1))
        bmesh.ops.transform(self.bm, matrix=M4, verts=vs)
        self._finish([f for f in self.bm.faces if f not in before], m, min(bevel, min(s) * 0.45), segs, size=sorted(s)[1])
        return self

    def cyl(self, a, b, r, m, r2=None, segs=20, bevel=0.0008, caps=True):
        segs = max(8, int(segs * 0.7))
        """Cylinder (or cone, r -> r2) from point a to point b."""
        a, b = Vector(a), Vector(b)
        d = b - a
        L = d.length
        before = set(self.bm.faces)
        res = bmesh.ops.create_cone(self.bm, cap_ends=caps, cap_tris=False, segments=segs, radius1=r,
                                    radius2=r if r2 is None else r2, depth=L)
        q = Vector((0, 0, 1)).rotation_difference(d.normalized())
        M4 = Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4()
        bmesh.ops.transform(self.bm, matrix=M4, verts=res['verts'])
        self._finish([f for f in self.bm.faces if f not in before], m, 0)  # smooth sides need no bevel
        return self

    def prism(self, pts, x0, x1, m, bevel=0.0015, segs=1):
        """A side profile (list of (y, z) points, counter-clockwise seen from +X) extruded from x0 to x1."""
        before = set(self.bm.faces)
        v0 = [self.bm.verts.new((x0, y, z)) for y, z in pts]
        v1 = [self.bm.verts.new((x1, y, z)) for y, z in pts]
        n = len(pts)
        self.bm.faces.new(list(reversed(v0)))
        self.bm.faces.new(v1)
        for i in range(n):
            j = (i + 1) % n
            self.bm.faces.new([v0[i], v0[j], v1[j], v1[i]])
        self._finish([f for f in self.bm.faces if f not in before], m, min(bevel, abs(x1 - x0) * 0.4), segs, size=1)
        return self

    def top_prism(self, pts, z0, z1, m, bevel=0.001):
        """A top-down outline (list of (x, y)) extruded from z0 to z1 (blades)."""
        before = set(self.bm.faces)
        v0 = [self.bm.verts.new((x, y, z0)) for x, y in pts]
        v1 = [self.bm.verts.new((x, y, z1)) for x, y in pts]
        n = len(pts)
        self.bm.faces.new(list(reversed(v0)))
        self.bm.faces.new(v1)
        for i in range(n):
            j = (i + 1) % n
            self.bm.faces.new([v0[i], v0[j], v1[j], v1[i]])
        self._finish([f for f in self.bm.faces if f not in before], m, bevel, size=1)
        return self

    def rail(self, y0, y1, z, w=0.021, m=None, teeth=True):
        """Picatinny-style rail along Y at height z (top surface)."""
        m = m or M['gun']
        self.box((0, (y0 + y1) / 2, z - 0.004), (w * 0.72, y1 - y0, 0.008), m, 0.0008)
        self.box((0, (y0 + y1) / 2, z - 0.0085), (w, y1 - y0, 0.004), m, 0.0006)
        if teeth:
            n = int((y1 - y0) / 0.012)
            for i in range(n):
                y = y0 + 0.005 + i * (y1 - y0 - 0.006) / max(1, n)
                self.box((0, y, z + 0.0012), (w * 0.72, 0.0052, 0.0025), m, 0.0004, segs=1)
        return self

    def build(self, parent=None):
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-6)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        ob = bpy.data.objects.new(self.name, me)
        scene.collection.objects.link(ob)
        if parent:
            ob.parent = parent
        try:
            me.set_sharp_from_angle(angle=math.radians(38))
        except Exception:
            pass
        return ob


def empty(name, loc, parent):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.02
    e.location = loc
    e.parent = parent
    scene.collection.objects.link(e)
    return e


def root(name):
    r = bpy.data.objects.new(name, None)
    scene.collection.objects.link(r)
    return r


def grooves(p, y0, y1, n, z0, z1, x, m, depth=0.0012, w=0.0018):
    """Raised ridges (slide serrations, grip texture) on the side at x."""
    for i in range(n):
        y = y0 + (y1 - y0) * (i + 0.5) / n
        p.box((x, y, (z0 + z1) / 2), (depth * 2, w, z1 - z0), m, 0.0004, segs=1)


def grip_profile(top, bot, back0, front0, rake, bulge=0.004):
    """Pistol-grip side profile: (y, z) points; raked back by `rake` (m of setback over its length)."""
    h = top - bot
    pts = []
    for i in range(7):  # front edge, top to bottom, with finger grooves
        t = i / 6
        z = top - h * t
        y = front0 - rake * t + (math.sin(t * math.pi * 3) * 0.0025 if 0.15 < t < 0.85 else 0)
        pts.append((y, z))
    pts.append((front0 - rake - 0.002, bot - 0.004))
    pts.append((back0 - rake + 0.002, bot - 0.004))
    for i in range(6, -1, -1):  # back edge, bottom to top, with a palm swell
        t = i / 6
        z = top - h * t
        y = back0 - rake * t - math.sin(t * math.pi) * bulge
        pts.append((y, z))
    return list(reversed(pts))


# ---------------------------------------------------------------- the weapons
def pistol():
    R = root('pistol')
    b = Part('pistol_body')
    # frame: dust cover with an accessory rail, trigger guard, raked grip with texture
    b.prism([(-0.052, 0.018), (0.098, 0.018), (0.1, 0.032), (-0.055, 0.032)], -0.0118, 0.0118, M['poly'], 0.002)
    b.rail(0.03, 0.094, 0.018 - 0.0, 0.019, M['poly'], teeth=True)
    b.prism(grip_profile(0.02, -0.088, -0.048, -0.004, 0.02, 0.005), -0.0145, 0.0145, M['poly'], 0.003)
    for sx in (-1, 1):  # stippled panels
        for i in range(5):
            for j in range(3):
                b.box((sx * 0.0148, -0.034 + j * 0.011 - i * 0.004, 0.004 - i * 0.017), (0.0012, 0.008, 0.012), M['poly'], 0.0004, segs=1)
    # trigger guard (a loop of bars), trigger, beavertail
    b.box((0, 0.034, -0.011), (0.009, 0.004, 0.034), M['poly'], 0.0012, rot=(-12, 0, 0))
    b.box((0, 0.013, -0.027), (0.009, 0.046, 0.004), M['poly'], 0.0012)
    b.box((0, 0.006, 0.006), (0.005, 0.004, 0.02), M['blued'], 0.001, rot=(18, 0, 0))
    b.box((0, -0.058, 0.026), (0.02, 0.016, 0.008), M['poly'], 0.002, rot=(-20, 0, 0))
    b.box((0.0122, 0.012, 0.026), (0.002, 0.012, 0.004), M['blued'], 0.0005)  # slide stop
    b.box((0.0122, -0.03, 0.026), (0.0022, 0.008, 0.005), M['blued'], 0.0005)  # takedown
    b.build(R)
    s = Part('pistol_slide')
    s.prism([(-0.058, 0.032), (0.106, 0.032), (0.108, 0.055), (0.1, 0.062), (-0.054, 0.062), (-0.06, 0.054)], -0.0122, 0.0122, M['gun'], 0.0022)
    grooves(s, -0.054, -0.026, 8, 0.036, 0.058, 0.0122, M['gun'])
    grooves(s, -0.054, -0.026, 8, 0.036, 0.058, -0.0122, M['gun'])
    grooves(s, 0.07, 0.092, 5, 0.04, 0.058, 0.0122, M['gun'])
    grooves(s, 0.07, 0.092, 5, 0.04, 0.058, -0.0122, M['gun'])
    s.box((0.0085, 0.02, 0.05), (0.002, 0.03, 0.011), M['blued'], 0.0006)  # ejection port rim
    s.cyl((0, 0.098, 0.044), (0, 0.11, 0.044), 0.0068, M['steel'], segs=18)  # barrel crown
    s.cyl((0, 0.111, 0.044), (0, 0.1115, 0.044), 0.0044, M['poly'], segs=14)  # bore
    s.box((0, 0.098, 0.065), (0.0035, 0.006, 0.006), M['blued'], 0.0008)  # front sight
    s.box((0, -0.05, 0.066), (0.018, 0.008, 0.007), M['blued'], 0.0012)  # rear sight
    s.box((0, 0.1003, 0.0665), (0.0016, 0.0015, 0.0016), M['dot'], 0)
    s.build(R)
    mg = Part('pistol_mag')
    mg.prism(grip_profile(0.012, -0.086, -0.04, -0.01, 0.02, 0.0), -0.0105, 0.0105, M['blued'], 0.0012)
    mg.box((0, -0.044, -0.093), (0.026, 0.04, 0.008), M['poly'], 0.002, rot=(12, 0, 0))  # base plate
    mg.build(R)
    empty('muzzle', (0, 0.112, 0.044), R)
    empty('fore', (-0.03, -0.012, -0.03), R)
    empty('eject', (0.012, 0.02, 0.056), R)
    empty('sight', (0, -0.05, 0.068), R)
    return R


def rifle():
    R = root('rifle')
    b = Part('rifle_body')
    # lower receiver with magazine well and trigger guard
    b.prism([(-0.11, 0.0), (0.075, 0.0), (0.085, 0.022), (0.086, 0.044), (-0.12, 0.044), (-0.125, 0.02)], -0.0135, 0.0135, M['gun'], 0.002)
    b.prism([(0.012, -0.032), (0.078, -0.032), (0.082, 0.002), (0.008, 0.002)], -0.0155, 0.0155, M['gun'], 0.002)  # magwell
    b.box((0, -0.002, -0.017), (0.01, 0.07, 0.004), M['gun'], 0.0012)
    b.box((0, 0.032, -0.01), (0.01, 0.004, 0.018), M['gun'], 0.0012)
    b.box((0, 0.002, -0.005), (0.005, 0.004, 0.018), M['blued'], 0.001, rot=(14, 0, 0))  # trigger
    b.box((0.0145, -0.045, 0.022), (0.002, 0.016, 0.01), M['blued'], 0.0005)  # selector
    b.box((-0.0145, 0.03, 0.012), (0.002, 0.012, 0.009), M['blued'], 0.0005)  # mag release
    b.prism(grip_profile(0.006, -0.1, -0.05, -0.012, 0.03, 0.004), -0.0155, 0.0155, M['fde'], 0.003)
    # upper receiver, forward assist, dust cover, top rail
    b.prism([(-0.13, 0.044), (0.17, 0.044), (0.17, 0.078), (-0.128, 0.078)], -0.0145, 0.0145, M['gun'], 0.002)
    b.cyl((0.017, -0.07, 0.06), (0.017, -0.03, 0.06), 0.006, M['gun'], segs=12)
    b.box((0.0148, 0.02, 0.06), (0.0012, 0.05, 0.016), M['blued'], 0.0005)
    b.rail(-0.125, 0.165, 0.0885, 0.021)
    # handguard: long, slotted, rails at the top; free-floated barrel and gas block
    b.prism([(0.17, 0.028), (0.46, 0.03), (0.465, 0.04), (0.465, 0.074), (0.17, 0.078)], -0.019, 0.019, M['fde'], 0.004)
    for i in range(7):
        y = 0.2 + i * 0.037
        for sx in (-1, 1):
            b.box((sx * 0.0192, y, 0.054), (0.0012, 0.022, 0.009), M['poly'], 0.0004, segs=1)
    b.rail(0.18, 0.46, 0.0885, 0.021)
    b.cyl((0, 0.46, 0.059), (0, 0.66, 0.059), 0.0085, M['blued'], segs=18)
    b.box((0, 0.48, 0.059), (0.016, 0.022, 0.02), M['gun'], 0.002)  # gas block
    b.cyl((0, 0.66, 0.059), (0, 0.712, 0.059), 0.0115, M['gun'], segs=16)  # flash hider
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        b.box((math.cos(a) * 0.0105, 0.698, 0.059 + math.sin(a) * 0.0105), (0.004, 0.02, 0.004), M['poly'], 0.0003, segs=1,
              rot=(0, -math.degrees(a), 0))
    # buffer tube, adjustable stock, rubber pad, sling plate
    b.cyl((0, -0.13, 0.052), (0, -0.33, 0.052), 0.0155, M['gun'], segs=18)
    b.prism([(-0.22, 0.068), (-0.37, 0.076), (-0.375, 0.074), (-0.378, -0.04), (-0.35, -0.045), (-0.3, 0.006), (-0.24, 0.03), (-0.215, 0.034)],
            -0.019, 0.019, M['fde'], 0.004)
    b.box((0, -0.381, 0.018), (0.034, 0.012, 0.12), M['rubber'], 0.004)
    b.box((0, -0.25, 0.028), (0.012, 0.03, 0.01), M['gun'], 0.002)
    # charging handle
    b.box((0, -0.125, 0.074), (0.034, 0.012, 0.007), M['gun'], 0.0015)
    # red-dot sight on the rail
    b.box((0, -0.03, 0.096), (0.03, 0.05, 0.012), M['gun'], 0.002)
    b.cyl((0, -0.055, 0.115), (0, -0.005, 0.115), 0.016, M['gun'], segs=22)
    b.cyl((0, -0.0558, 0.115), (0, -0.054, 0.115), 0.0135, M['glass'], segs=22)
    b.cyl((0, -0.0058, 0.115), (0, -0.004, 0.115), 0.0135, M['glass'], segs=22)
    b.box((0.017, -0.03, 0.114), (0.006, 0.014, 0.012), M['gun'], 0.001)
    b.box((0, -0.03, 0.115), (0.0012, 0.0012, 0.0012), M['dot'], 0)
    # folding front sight
    b.box((0, 0.44, 0.098), (0.016, 0.012, 0.016), M['gun'], 0.0015)
    b.build(R)
    bolt = Part('rifle_bolt')
    bolt.box((0.0146, 0.02, 0.062), (0.0018, 0.04, 0.012), M['steel'], 0.0006)
    bolt.build(R)
    mg = Part('rifle_mag')
    # a 30-round box magazine: one curved side profile (front and back edges follow the same arc)
    front, back = [], []
    for i in range(9):
        t = i / 8
        a = math.radians(6 + 26 * t)
        cy, cz = 0.045 + 0.075 * t * t * 0.55 + 0.012 * t, -0.002 - 0.18 * t
        front.append((cy + 0.03 * math.cos(a), cz - 0.03 * math.sin(a) * 0.3))
        back.append((cy - 0.03 * math.cos(a), cz + 0.03 * math.sin(a) * 0.3))
    mg.prism(list(reversed(front)) + back, -0.0115, 0.0115, M['fde'], 0.0018)
    mg.box((0, front[-1][0] - 0.03, -0.188), (0.026, 0.068, 0.01), M['poly'], 0.002, rot=(30, 0, 0))
    for i in range(4):  # grip ridges
        mg.box((0.0118, 0.052 + i * 0.006, -0.05 - i * 0.03), (0.0014, 0.05, 0.004), M['fde'], 0.0, rot=(10 + i * 6, 0, 0))
    mg.build(R)
    empty('muzzle', (0, 0.715, 0.059), R)
    empty('fore', (-0.004, 0.3, 0.025), R)
    empty('eject', (0.016, 0.02, 0.062), R)
    empty('sight', (0, -0.085, 0.115), R)
    return R


def smg():
    R = root('smg')
    b = Part('smg_body')
    # one-piece polymer receiver with an integral grip and a short shroud
    b.prism([(-0.11, 0.0), (0.24, 0.004), (0.25, 0.018), (0.25, 0.066), (0.2, 0.072), (-0.12, 0.072), (-0.13, 0.04)], -0.0175, 0.0175, M['poly'], 0.004)
    b.prism(grip_profile(0.004, -0.11, -0.046, -0.008, 0.026, 0.005), -0.0165, 0.0165, M['poly'], 0.003)
    for sx in (-1, 1):
        for i in range(6):
            b.box((sx * 0.0168, -0.03 - i * 0.004, -0.012 - i * 0.015), (0.0012, 0.022, 0.006), M['poly'], 0.0004, segs=1)
    b.box((0, 0.008, -0.02), (0.011, 0.06, 0.004), M['poly'], 0.0012)
    b.box((0, 0.036, -0.012), (0.011, 0.004, 0.02), M['poly'], 0.0012)
    b.box((0, 0.012, -0.006), (0.005, 0.004, 0.016), M['blued'], 0.001, rot=(16, 0, 0))
    # vertical foregrip
    b.prism([(0.16, 0.004), (0.192, 0.004), (0.188, -0.07), (0.182, -0.078), (0.16, -0.078), (0.156, -0.07)], -0.0135, 0.0135, M['poly'], 0.004)
    # top rail, steel barrel and a stubby compensator
    b.rail(-0.1, 0.22, 0.082, 0.02)
    b.cyl((0, 0.25, 0.042), (0, 0.29, 0.042), 0.0105, M['gun'], segs=16)
    for i in range(3):
        b.box((0, 0.258 + i * 0.01, 0.0535), (0.007, 0.004, 0.004), M['poly'], 0.0004, segs=1)
    # folding/retractable wire stock: two rods and a butt plate
    for sx in (-1, 1):
        b.cyl((sx * 0.013, -0.12, 0.05), (sx * 0.013, -0.3, 0.05), 0.0042, M['steel'], segs=10)
    b.box((0, -0.305, 0.03), (0.038, 0.012, 0.075), M['rubber'], 0.003)
    # flip-up iron sights
    b.box((0, -0.08, 0.094), (0.02, 0.008, 0.014), M['gun'], 0.0012)
    b.box((0, 0.2, 0.094), (0.016, 0.008, 0.014), M['gun'], 0.0012)
    b.box((0.0176, 0.06, 0.05), (0.0014, 0.04, 0.012), M['blued'], 0.0005)  # ejection port
    b.build(R)
    bolt = Part('smg_bolt')
    bolt.box((-0.019, -0.06, 0.06), (0.006, 0.014, 0.008), M['steel'], 0.0012)  # charging handle (left)
    bolt.build(R)
    mg = Part('smg_mag')
    mg.prism([(-0.014, 0.0), (0.006, 0.0), (0.002, -0.17), (-0.02, -0.17)], -0.0115, 0.0115, M['blued'], 0.0015)
    mg.box((0, -0.009, -0.174), (0.027, 0.03, 0.009), M['poly'], 0.002)
    mg.build(R)
    empty('muzzle', (0, 0.292, 0.042), R)
    empty('fore', (-0.004, 0.174, -0.04), R)
    empty('eject', (0.018, 0.06, 0.05), R)
    empty('sight', (0, -0.1, 0.098), R)
    return R


def shotgun():
    R = root('shotgun')
    b = Part('shotgun_body')
    # steel receiver with a loading port underneath
    b.prism([(-0.09, 0.0), (0.16, 0.0), (0.165, 0.012), (0.165, 0.058), (-0.08, 0.06), (-0.095, 0.04)], -0.0155, 0.0155, M['blued'], 0.002)
    b.box((0.0157, 0.04, 0.038), (0.0014, 0.06, 0.018), M['gun'], 0.0005)
    b.box((0, -0.005, -0.017), (0.01, 0.065, 0.004), M['blued'], 0.0012)
    b.box((0, 0.025, -0.008), (0.01, 0.004, 0.018), M['blued'], 0.0012)
    b.box((0, -0.002, -0.004), (0.005, 0.004, 0.016), M['steel'], 0.001, rot=(14, 0, 0))
    # walnut stock with a wrist and a rubber pad
    b.prism([(-0.085, 0.058), (-0.42, 0.044), (-0.43, 0.04), (-0.43, -0.098), (-0.41, -0.104), (-0.2, -0.04), (-0.1, -0.02), (-0.06, -0.012), (-0.06, 0.0), (-0.09, 0.0)],
            -0.0185, 0.0185, M['wood'], 0.006)
    b.box((0, -0.437, -0.028), (0.038, 0.016, 0.148), M['rubber'], 0.004)
    # barrel with a vent rib and bead, magazine tube with its cap
    b.cyl((0, 0.16, 0.042), (0, 0.69, 0.042), 0.0112, M['blued'], segs=20)
    b.box((0, 0.42, 0.056), (0.008, 0.52, 0.004), M['blued'], 0.0008)
    for i in range(12):
        b.box((0, 0.18 + i * 0.042, 0.052), (0.006, 0.006, 0.006), M['blued'], 0.0006, segs=1)
    b.cyl((0, 0.68, 0.0595), (0, 0.684, 0.0595), 0.0022, M['brass'], segs=8)
    b.cyl((0, 0.16, 0.014), (0, 0.6, 0.014), 0.0105, M['blued'], segs=18)
    b.cyl((0, 0.6, 0.014), (0, 0.625, 0.014), 0.012, M['gun'], segs=18)
    b.box((0, 0.62, 0.028), (0.012, 0.012, 0.03), M['blued'], 0.0015)  # barrel clamp
    b.build(R)
    pump = Part('shotgun_pump')
    pump.cyl((0, 0.24, 0.022), (0, 0.44, 0.022), 0.022, M['poly'], segs=22)
    for i in range(9):
        pump.cyl((0, 0.262 + i * 0.02, 0.022), (0, 0.27 + i * 0.02, 0.022), 0.0232, M['poly'], segs=22)
    for sx in (-1, 1):  # action bars
        pump.box((sx * 0.012, 0.16, 0.018), (0.003, 0.16, 0.006), M['steel'], 0.0006)
    pump.build(R)
    sh = Part('shotgun_shell')
    sh.cyl((0, -0.034, 0), (0, 0.035, 0), 0.0105, M['red'], segs=14)
    sh.cyl((0, -0.036, 0), (0, -0.018, 0), 0.0112, M['brass'], segs=14)
    sh.build(R)
    empty('muzzle', (0, 0.692, 0.042), R)
    empty('fore', (-0.004, 0.34, 0.0), R)
    empty('eject', (0.016, 0.04, 0.04), R)
    empty('sight', (0, -0.1, 0.06), R)
    empty('port', (0, 0.06, -0.006), R)
    return R


def sniper():
    R = root('sniper')
    b = Part('sniper_body')
    # round steel action, heavy fluted barrel, muzzle brake
    b.cyl((0, -0.1, 0.046), (0, 0.17, 0.046), 0.0205, M['blued'], segs=24)
    b.cyl((0, 0.17, 0.046), (0, 0.8, 0.046), 0.0135, M['blued'], r2=0.011, segs=20)
    for i in range(6):
        a = i * math.pi / 3
        b.box((math.sin(a) * 0.0125, 0.36, 0.046 + math.cos(a) * 0.0125), (0.003, 0.28, 0.003), M['gun'], 0.0004, segs=1,
              rot=(0, -math.degrees(a), 0))
    b.box((0, 0.835, 0.046), (0.034, 0.07, 0.024), M['gun'], 0.003)
    for i in range(3):
        for sx in (-1, 1):
            b.box((sx * 0.0172, 0.815 + i * 0.02, 0.046), (0.0012, 0.01, 0.016), M['poly'], 0.0003, segs=1)
    # chassis: forend with M-LOK slots, magazine well, thumbhole stock, cheek riser, adjustable butt
    b.prism([(-0.08, 0.02), (0.55, 0.024), (0.56, 0.034), (0.555, 0.026), (0.555, -0.012), (0.18, -0.02), (0.1, -0.03), (-0.06, -0.03)],
            -0.0215, 0.0215, M['odg'], 0.005)
    for i in range(8):
        for sx in (-1, 1):
            b.box((sx * 0.0218, 0.2 + i * 0.042, 0.004), (0.0012, 0.026, 0.01), M['poly'], 0.0004, segs=1)
    b.prism(grip_profile(-0.025, -0.115, -0.05, -0.012, 0.028, 0.006), -0.0165, 0.0165, M['odg'], 0.004)
    b.box((0, 0.0, -0.04), (0.011, 0.07, 0.004), M['odg'], 0.0012)
    b.box((0, -0.005, -0.03), (0.005, 0.004, 0.016), M['steel'], 0.001, rot=(14, 0, 0))
    b.prism([(-0.075, 0.03), (-0.42, 0.04), (-0.44, 0.03), (-0.44, -0.11), (-0.4, -0.12), (-0.3, -0.06), (-0.18, -0.035), (-0.11, -0.115), (-0.075, -0.11), (-0.06, -0.03)],
            -0.019, 0.019, M['odg'], 0.006)
    b.prism([(-0.17, 0.028), (-0.38, 0.036), (-0.38, 0.07), (-0.19, 0.066)], -0.016, 0.016, M['poly'], 0.004)  # cheek riser
    b.box((0, -0.448, -0.04), (0.036, 0.016, 0.16), M['rubber'], 0.004)
    b.cyl((0, -0.38, -0.1), (0, -0.38, -0.125), 0.008, M['gun'], segs=10)  # monopod
    # scope: tube, objective and eyepiece bells, turrets, rings and mounts, lenses
    b.rail(-0.09, 0.2, 0.072, 0.02)
    b.cyl((0, -0.06, 0.108), (0, 0.2, 0.108), 0.0152, M['gun'], segs=26)
    b.cyl((0, 0.2, 0.108), (0, 0.24, 0.108), 0.0152, M['gun'], r2=0.026, segs=26)
    b.cyl((0, 0.24, 0.108), (0, 0.3, 0.108), 0.026, M['gun'], segs=26)
    b.cyl((0, 0.299, 0.108), (0, 0.3015, 0.108), 0.0225, M['glass'], segs=26)
    b.cyl((0, -0.12, 0.108), (0, -0.06, 0.108), 0.021, M['gun'], r2=0.0152, segs=26)
    b.cyl((0, -0.122, 0.108), (0, -0.119, 0.108), 0.0185, M['glass'], segs=26)
    b.cyl((0, 0.07, 0.123), (0, 0.07, 0.142), 0.011, M['gun'], segs=18)
    b.cyl((0.015, 0.07, 0.108), (0.034, 0.07, 0.108), 0.0105, M['gun'], segs=18)
    for y in (-0.02, 0.15):
        b.cyl((0, y - 0.008, 0.108), (0, y + 0.008, 0.108), 0.019, M['gun'], segs=22)
        b.box((0, y, 0.084), (0.022, 0.018, 0.024), M['gun'], 0.002)
    # folded bipod under the forend
    b.box((0, 0.49, -0.022), (0.03, 0.03, 0.016), M['gun'], 0.002)
    for sx in (-1, 1):
        b.cyl((sx * 0.012, 0.49, -0.028), (sx * 0.012, 0.3, -0.028), 0.0055, M['gun'], segs=10)
        b.cyl((sx * 0.012, 0.3, -0.028), (sx * 0.012, 0.29, -0.028), 0.0075, M['rubber'], segs=10)
    b.build(R)
    bolt = Part('sniper_bolt')
    bolt.cyl((0.0, -0.075, 0.062), (0.045, -0.075, 0.046), 0.004, M['steel'], segs=10)
    bolt.cyl((0.045, -0.075, 0.046), (0.05, -0.075, 0.044), 0.0095, M['gun'], segs=16)
    bolt.cyl((0, -0.12, 0.046), (0, -0.1, 0.046), 0.0125, M['steel'], segs=18)
    bolt.build(R)
    mg = Part('sniper_mag')
    mg.box((0, 0.04, -0.045), (0.022, 0.085, 0.05), M['blued'], 0.002)
    mg.box((0, 0.04, -0.072), (0.026, 0.09, 0.008), M['poly'], 0.002)
    mg.build(R)
    empty('muzzle', (0, 0.872, 0.046), R)
    empty('fore', (-0.004, 0.36, -0.01), R)
    empty('eject', (0.02, 0.02, 0.06), R)
    empty('sight', (0, -0.16, 0.108), R)
    return R


def knife():
    R = root('knife')
    b = Part('knife_body')
    # clip-point blade: the spine and the edge are separate slabs so the grind catches the light
    blade = [(-0.0105, 0.012), (0.0115, 0.012), (0.0125, 0.06), (0.012, 0.12), (0.0085, 0.16), (0.0, 0.183), (-0.0035, 0.168), (-0.0055, 0.13),
             (-0.0105, 0.11)]
    b.top_prism([(z, y) for z, y in blade], -0.0022, 0.0022, M['blade'], 0.0008)
    b.top_prism([(z, y) for z, y in [(-0.0105, 0.016), (-0.003, 0.016), (-0.003, 0.11), (-0.0105, 0.105)]], -0.0029, 0.0029, M['blued'], 0.0006)
    # guard, handle with ridges, pommel
    b.box((0, 0.008, 0), (0.042, 0.008, 0.012), M['blued'], 0.002)
    b.cyl((0, -0.105, 0), (0, 0.004, 0), 0.0135, M['rubber'], r2=0.0125, segs=16)
    for i in range(6):
        b.cyl((0, -0.09 + i * 0.016, 0), (0, -0.084 + i * 0.016, 0), 0.0148, M['rubber'], segs=16)
    b.cyl((0, -0.118, 0), (0, -0.104, 0), 0.0142, M['blued'], r2=0.012, segs=16)
    b.build(R)
    # blade lies in the x-y plane: turn it so the edge faces down (-Z), like a knife held point forward
    for c in R.children:
        c.rotation_euler = (0, math.radians(90), 0)
    empty('muzzle', (0, 0.18, 0), R)
    empty('fore', (-0.03, -0.04, -0.03), R)
    empty('eject', (0, 0, 0), R)
    empty('sight', (0, -0.1, 0.05), R)
    return R


def bat():
    R = root('bat')
    b = Part('bat_body')
    # straight riot baton: hard polymer shaft, rubber grip with rings, knob, impact tip
    b.cyl((0, 0.06, 0), (0, 0.56, 0), 0.0155, M['poly'], r2=0.017, segs=20)
    b.cyl((0, -0.12, 0), (0, 0.06, 0), 0.0165, M['rubber'], segs=20)
    for i in range(9):
        b.cyl((0, -0.11 + i * 0.019, 0), (0, -0.104 + i * 0.019, 0), 0.0178, M['rubber'], segs=20)
    b.cyl((0, -0.14, 0), (0, -0.12, 0), 0.022, M['poly'], r2=0.017, segs=20)
    b.cyl((0, 0.56, 0), (0, 0.585, 0), 0.0185, M['steel'], r2=0.014, segs=20)
    b.cyl((0, 0.06, 0), (0, 0.075, 0), 0.0195, M['steel'], segs=20)
    b.build(R)
    empty('muzzle', (0, 0.58, 0), R)
    empty('fore', (0, -0.08, 0), R)
    empty('eject', (0, 0, 0), R)
    empty('sight', (0, -0.1, 0.05), R)
    return R


def rounds():
    for name, r, L, bl in (('casing_s', 0.0049, 0.019, 0.0), ('casing_r', 0.0048, 0.045, 0.0), ('casing_m', 0.0065, 0.069, 0.0)):
        R = root(name)
        p = Part(name + '_m')
        p.cyl((0, -L / 2, 0), (0, L / 2 - 0.006, 0), r, M['brass'], segs=10)
        p.cyl((0, L / 2 - 0.006, 0), (0, L / 2, 0), r, M['brass'], r2=r * 0.65, segs=10)
        p.build(R)
    R = root('shell_12')
    p = Part('shell_12_m')
    p.cyl((0, -0.034, 0), (0, 0.035, 0), 0.0105, M['red'], segs=12)
    p.cyl((0, -0.036, 0), (0, -0.018, 0), 0.0112, M['brass'], segs=12)
    p.build(R)


for fn in (pistol, rifle, smg, shotgun, sniper, knife, bat):
    fn()
rounds()
# the weapons sit side by side in the file (for previews); the game places them itself
x = 0
for ob in scene.objects:
    if ob.parent is None:
        ob.location.x = x
        x += 0.25

os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=False, export_apply=True, export_yup=True,
                          export_extras=False, export_materials='EXPORT')
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects if o.type == 'MESH')
print(f'[weapons] wrote {OUT} ({os.path.getsize(OUT) // 1024} KB, {tris} triangles)')
