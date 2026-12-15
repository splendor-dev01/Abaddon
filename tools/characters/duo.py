"""The two ABADDON player characters of the owner's character sheet (reference/concepts/target-character-duo.png),
built as textured, game-ready models on the game's own body and skeleton (the skeleton of hero.glb: same bone names,
same orientations).

duo_male:   high-top sponge twists with a low skin fade, a short chin beard and a stud earring; an open black zip hoodie
            with white bands below the elbows and a white shoulder patch; a white tee with the ABADDON mark; black
            fingerless gloves with wrist straps; a backpack; black cargo joggers with white side stripes and rib cuffs;
            black-and-white high-top sneakers.
duo_female: cornrows into a very high ponytail of long box braids with a purple tie, laid edges, silver hoops; a cropped
            black jacket with white upper sleeves, purple bands, purple zip tape and hood lining; a black crop top with
            the ABADDON mark; a belt with a square buckle and a purple strap; black cargo joggers with purple tabs; black
            fingerless gloves with purple wrist bands; a backpack; white, black and purple high-tops.

How it is made (all in Blender, headless, from the owner's image and CC0 data):
  * Face: five landmarks (eyes, nose tip, mouth, chin) are marked on the reference image; the head is fitted to them
    (a smooth displacement of the face vertices, "sculpting" the head to the drawing), and the drawing is then painted
    onto the face through the same mapping (front projection). From the front, the face is the reference's own pixels.
  * Garments: the cuts of outfits.py's streetwear (shells copied from the body, so they deform with its own skin
    weights), each piece re-unwrapped (its own UVs) and given its own PBR maps: base colour, normal, and
    occlusion/roughness/metal, painted texel by texel from 3D (panels, stripes, rib knit, fabric grain, stitching, the
    ABADDON mark as a decal). Nothing is baked into one flat texture.
  * Hair: modelled geometry. Male: about 300 twists rooted on the scalp, the fade painted into the skin. Female:
    cornrows following the scalp from the hairline to the crown, a purple tie, and long three-strand box braids.

The sneakers in the reference carry a well-known commercial swoosh; these carry ABADDON's own chevron instead.
"""
import bpy, bmesh, math, os, random
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
import outfits
from outfits import (SKIN, SUIT, ARMOR, ACCENT, TRIM, GLOW, CLOTH, CLOTH2, LEATHER, HAIR, DARK, R,
                     rigid, add_prim, trs, aim, mirror, _verts, _mid_y, _vnoise, _sstep, _arm_s,
                     street_tee, street_jacket, street_pants, street_sneakers, street_gloves, street_backpack)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'assets-src', 'duo')
TEX = os.environ.get('ABADDON_DUO_TEX', os.path.join(SRC, 'tex'))
os.makedirs(TEX, exist_ok=True)
REF = os.path.join(SRC, 'ref.png')

# ---------------------------------------------------------------- reference landmarks (pixels in ref.png, 1312 x 1199)
# Marked by eye on 3x / 2.5x enlargements of the two faces. Order: left eye, right eye (as seen: the character's
# right eye is on the image's left), nose tip, mouth (lip line), chin.
LANDMARKS = {
    'male': dict(eye_r=(428.0, 89.5), eye_l=(470.5, 90.5), nose=(449.0, 106.5), mouth=(448.5, 128.0), chin=(447.5, 153.5),
                 face=((448.0, 104.0), (43.0, 56.0)), skin=(470, 112)),
    'female': dict(eye_r=(947.0, 135.0), eye_l=(991.0, 137.0), nose=(968.0, 158.0), mouth=(967.0, 176.0), chin=(966.0, 197.0),
                   face=((967.0, 150.0), (45.0, 50.0)), skin=(990, 160)),
}

# ---------------------------------------------------------------- palettes: role -> (sRGB colour, roughness, metal, fabric)
# fabric: fleece, rib, cotton, twill, leather, rubber, metal, nylon, lace, hair
def _c(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


PALETTE = {
    'male': {
        SUIT: ('#141416', 0.86, 0.0, 'fleece'), DARK: ('#0c0c0e', 0.9, 0.0, 'rib'), TRIM: ('#ececee', 0.8, 0.0, 'cotton'),
        ARMOR: ('#c8cad0', 0.32, 1.0, 'metal'), CLOTH: ('#f1f1f2', 0.84, 0.0, 'cotton'), CLOTH2: ('#151517', 0.82, 0.0, 'twill'),
        LEATHER: ('#121214', 0.55, 0.0, 'leather'), ACCENT: ('#e9e9ec', 0.8, 0.0, 'cotton'), GLOW: ('#e9e9ec', 0.8, 0.0, 'cotton'),
        HAIR: ('#0d0b0a', 0.6, 0.0, 'hair'),
    },
    'female': {
        SUIT: ('#141416', 0.86, 0.0, 'fleece'), DARK: ('#0c0c0e', 0.9, 0.0, 'rib'), TRIM: ('#efeff2', 0.8, 0.0, 'cotton'),
        ARMOR: ('#c9cbd1', 0.3, 1.0, 'metal'), CLOTH: ('#151517', 0.84, 0.0, 'cotton'), CLOTH2: ('#16161a', 0.82, 0.0, 'twill'),
        LEATHER: ('#111113', 0.55, 0.0, 'leather'), ACCENT: ('#7c33f0', 0.7, 0.0, 'nylon'), GLOW: ('#7c33f0', 0.7, 0.0, 'nylon'),
        HAIR: ('#0e0b0a', 0.6, 0.0, 'hair'),
    },
}
# per-piece overrides (the sneaker leather is shinier than a glove; the backpack is nylon)
PIECE_RM = {'duo_shoes': {LEATHER: 0.42, TRIM: 0.5}, 'duo_backpack': {SUIT: 0.62}}
PIECE_FAB = {'duo_shoes': {LEATHER: 'leather', TRIM: 'leather', DARK: 'rubber'}, 'duo_backpack': {SUIT: 'nylon', DARK: 'nylon'},
             'duo_gloves': {DARK: 'leather'}}

TEX_SIZE = {'duo_jacket': 1024, 'duo_pants': 1024, 'duo_tee': 512, 'duo_shoes': 512, 'duo_gloves': 256,
            'duo_backpack': 512, 'duo_hair': 512, 'duo_acc': 128}


def log(*a):
    print('[duo]', *a, flush=True)


# ================================================================ logo (ABADDON's winged V, drawn here)
def logo_mask(size=512):
    """The ABADDON mark of the character sheet: a V with its point down between two swept wings, a notch on top.
    Returned as a float array (1 = mark), size x size, row 0 at the top."""
    from PIL import Image, ImageDraw
    S = size / 100.0
    im = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(im)
    P = lambda pts: [(x * S, y * S) for x, y in pts]
    # central V
    d.polygon(P([(30, 30), (41, 30), (50, 58), (59, 30), (70, 30), (54, 74), (46, 74)]), fill=255)
    # wings: swept up and out from the V's arms
    d.polygon(P([(31, 36), (4, 24), (10, 34), (22, 40), (14, 41), (34, 50)]), fill=255)
    d.polygon(P([(69, 36), (96, 24), (90, 34), (78, 40), (86, 41), (66, 50)]), fill=255)
    # notch above the V
    d.polygon(P([(44, 30), (50, 38), (56, 30), (53, 26), (47, 26)]), fill=0)
    return np.asarray(im, dtype=np.float32) / 255.0


_LOGO = None


def logo():
    global _LOGO
    if _LOGO is None:
        _LOGO = logo_mask(512)
    return _LOGO


def decal(pos, centre, right, up, half):
    """Planar decal: value of the logo at 3D points pos (N,3), projected on the plane (centre, right, up), half = half
    width in metres. Points behind the plane's facing are the caller's problem (use the normal)."""
    c = np.asarray(centre, np.float32)
    rx = np.asarray(right, np.float32)
    uy = np.asarray(up, np.float32)
    d = pos - c
    u = (d @ rx) / (2 * half) + 0.5
    v = 0.5 - (d @ uy) / (2 * half)
    ok = (u >= 0) & (u < 1) & (v >= 0) & (v < 1)
    L = logo()
    n = L.shape[0]
    out = np.zeros(len(pos), np.float32)
    out[ok] = L[(v[ok] * n).astype(int).clip(0, n - 1), (u[ok] * n).astype(int).clip(0, n - 1)]
    return out


# ================================================================ texel rasteriser
def raster(ob, W, H, uv_name=None):
    """Every texel covered by ob's UVs: (pixel x, pixel y [row from the bottom, Blender's convention], triangle,
    barycentric weights). Uses the active UV layer."""
    me = ob.data
    me.calc_loop_triangles()
    uvl = me.uv_layers[uv_name] if uv_name else me.uv_layers.active
    nl = len(me.loops)
    uv = np.zeros(nl * 2, np.float32)
    uvl.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    nt = len(me.loop_triangles)
    tl = np.zeros(nt * 3, np.int64)
    me.loop_triangles.foreach_get('loops', tl)
    tl = tl.reshape(-1, 3)
    P = uv[tl] * np.array([W, H], np.float32) - 0.5  # (nt, 3, 2) in pixel-centre coordinates
    xs, ys, ts, bs = [], [], [], []
    for t in range(nt):
        p = P[t]
        x0, y0 = np.floor(p.min(0)).astype(int)
        x1, y1 = np.ceil(p.max(0)).astype(int)
        x0, y0 = max(x0, 0), max(y0, 0)
        x1, y1 = min(x1, W - 1), min(y1, H - 1)
        if x1 < x0 or y1 < y0:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1, dtype=np.float32), np.arange(y0, y1 + 1, dtype=np.float32))
        gx, gy = gx.ravel(), gy.ravel()
        (ax, ay), (bx, by), (cx, cy) = p
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-12:
            continue
        w0 = ((by - cy) * (gx - cx) + (cx - bx) * (gy - cy)) / den
        w1 = ((cy - ay) * (gx - cx) + (ax - cx) * (gy - cy)) / den
        w2 = 1 - w0 - w1
        e = -0.02  # a hair outside the triangle too: no cracks between triangles
        m = (w0 >= e) & (w1 >= e) & (w2 >= e)
        if not m.any():
            continue
        xs.append(gx[m].astype(np.int32))
        ys.append(gy[m].astype(np.int32))
        ts.append(np.full(m.sum(), t, np.int32))
        bw = np.stack([w0[m], w1[m], w2[m]], 1).clip(0, 1)
        bs.append(bw / np.maximum(1e-6, bw.sum(1, keepdims=True)))  # renormalised: edge texels stay on the triangle
    if not xs:
        return None
    return np.concatenate(xs), np.concatenate(ys), np.concatenate(ts), np.concatenate(bs), tl


def vertex_arrays(ob, names=()):
    me = ob.data
    n = len(me.vertices)
    co = np.zeros(n * 3, np.float32)
    me.vertices.foreach_get('co', co)
    no = np.zeros(n * 3, np.float32)
    me.vertices.foreach_get('normal', no)
    out = {'co': co.reshape(-1, 3), 'no': no.reshape(-1, 3)}
    for a in names:
        if a in me.attributes:
            v = np.zeros(n, np.float32)
            me.attributes[a].data.foreach_get('value', v)
            out[a] = v
    return out


def texel_attrs(ob, R_, names=('_role',)):
    """Interpolate vertex data at each texel. Roles are constant per face: taken from the triangle's first corner."""
    xs, ys, ts, bs, tl = R_
    me = ob.data
    tv = np.zeros(len(me.loop_triangles) * 3, np.int64)
    me.loop_triangles.foreach_get('vertices', tv)
    tv = tv.reshape(-1, 3)
    va = vertex_arrays(ob, names)
    vi = tv[ts]  # (N,3)
    out = {}
    for k, arr in va.items():
        if arr.ndim == 2:
            out[k] = (arr[vi] * bs[:, :, None]).sum(1)
        elif k == '_role':
            # roles live on the vertices: interpolate each role's indicator and keep the strongest, so a colour edge
            # runs smoothly through the triangles instead of stepping along their edges
            rv = np.rint(arr).astype(np.int32)
            roles = np.unique(rv)
            if len(roles) == 1:
                out[k] = np.full(len(ts), roles[0], np.int32)
            else:
                score = np.stack([((rv[vi] == r) * bs).sum(1) for r in roles], 1)
                out[k] = roles[np.argmax(score, 1)].astype(np.int32)
        else:
            out[k] = (arr[vi] * bs).sum(1)
    n = out['no']
    out['no'] = n / np.maximum(1e-6, np.linalg.norm(n, axis=1, keepdims=True))
    return out


def dilate(img, mask, n=8):
    """Grow painted texels into the empty space around each UV island (no dark seams when mipmapped)."""
    img = img.copy()
    m = mask.copy()
    for _ in range(n):
        acc = np.zeros_like(img)
        cnt = np.zeros(m.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            sm = np.roll(np.roll(m, dy, 0), dx, 1)
            si = np.roll(np.roll(img, dy, 0), dx, 1)
            acc += si * sm[..., None] if img.ndim == 3 else si * sm
            cnt += sm
        grow = (~m) & (cnt > 0)
        if img.ndim == 3:
            img[grow] = acc[grow] / cnt[grow][:, None]
        else:
            img[grow] = acc[grow] / cnt[grow]
        m = m | grow
    return img, m


def height_to_normal(h, texel_m, strength=1.0):
    """Tangent-space normal map (OpenGL, +Y = +V) from a height field in metres, rows from the bottom."""
    gy, gx = np.gradient(h)
    gx = gx / texel_m * strength
    gy = gy / texel_m * strength
    n = np.stack([-gx, -gy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def save_rgb(path, arr):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    """arr rows from the bottom (Blender), 0..1 floats -> PNG/JPG with the usual top-down rows."""
    from PIL import Image
    a = (np.flipud(arr).clip(0, 1) * 255 + 0.5).astype(np.uint8)
    im = Image.fromarray(a, 'RGB' if a.ndim == 3 else 'L')
    if path.endswith('.jpg'):
        im.save(path, quality=90, subsampling=0)
    else:
        im.save(path, optimize=True)


# ================================================================ fabric detail (height in metres, from 3D position)
def _noise3(p, scale, seed=0.0):
    """Cheap value-noise-like field from summed sines (vectorised; good enough for fabric grain)."""
    x, y, z = p[:, 0] / scale, p[:, 1] / scale, p[:, 2] / scale
    s = (np.sin(x * 1.7 + seed + np.sin(y * 2.3 + seed * 1.3)) + np.sin(y * 1.9 - z * 1.1 + seed * 0.7)
         + np.sin(z * 2.1 + x * 0.9 + np.sin(x * 1.3 + seed)) + np.sin((x + y + z) * 1.3 + seed * 2.1))
    return s * 0.125 + 0.5


def ring_angle(ctx, p):
    """Angle round the limb or torso each point lies on (for rib knit that runs along the limb)."""
    sh, kn = abs(ctx.sh.x), ctx.kn.z
    ang = np.zeros(len(p), np.float32)
    arm = np.abs(p[:, 0]) > sh - 0.01
    ang[arm] = np.arctan2(p[arm, 2] - ctx.sh.z, p[arm, 1] - ctx.hc.y) * 0.18 / 0.03
    leg = (~arm) & (p[:, 2] < ctx.up.z)
    cx = np.where(p[leg, 0] > 0, abs(ctx.up.x), -abs(ctx.up.x))
    ang[leg] = np.arctan2(p[leg, 0] - cx, p[leg, 1] - ctx.hc.y) * 0.3 / 0.03
    tor = ~(arm | leg)
    ang[tor] = np.arctan2(p[tor, 0], p[tor, 1] - ctx.hc.y) * 0.7 / 0.03
    return ang


def fabric_height(kind, p, ctx, role_border=None):
    if kind == 'rib':
        a = ring_angle(ctx, p)
        return 0.0008 * np.sin(a * 2 * math.pi) + 0.0002 * _noise3(p, 0.004)
    if kind == 'fleece':
        return 0.0004 * _noise3(p, 0.006) + 0.00025 * _noise3(p, 0.0021, 3.0)
    if kind == 'cotton':
        return 0.00025 * _noise3(p, 0.003) + 0.00015 * _noise3(p, 0.0012, 1.0)
    if kind == 'twill':
        return 0.00012 * _noise3(p, 0.0025, 2.0) + 0.0001 * _noise3(p, 0.008, 6.0)  # finer than a texel: just a tooth
    if kind == 'leather':
        return 0.00035 * _noise3(p, 0.0025, 5.0) ** 2
    if kind == 'nylon':
        return 0.00025 * np.sin(p[:, 2] / 0.0012) * np.sin(p[:, 0] / 0.0012) + 0.0002 * _noise3(p, 0.006)
    if kind == 'rubber':
        return 0.0006 * (np.sin(p[:, 1] / 0.0022) > 0.6)
    if kind == 'hair':
        return 0.0006 * _noise3(p, 0.0016, 4.0) + 0.0004 * np.sin(p[:, 2] / 0.0011 + 3 * _noise3(p, 0.004))
    return np.zeros(len(p), np.float32)



# ================================================================ cloth detail: folds, seams, baked occlusion
FOLDS = {'duo_jacket': 'top', 'duo_tee': 'top', 'duo_pants': 'legs'}
SEAMS = ('duo_jacket', 'duo_pants', 'duo_backpack', 'duo_shoes')  # not the tee or gloves: their prints are ink, not panels


def leg_s_np(ctx, p):
    """0 at the hip joint, 1 at the knee, 2 at the ankle (mirrored to the +x leg)."""
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    up, kn, an = (np.array([abs(v.x), v.y, v.z], np.float32) for v in (ctx.up, ctx.kn, ctx.an))
    s1 = np.clip((up[2] - q[:, 2]) / max(1e-4, up[2] - kn[2]), 0, 1.2)
    s2 = 1 + np.clip((kn[2] - q[:, 2]) / max(1e-4, kn[2] - an[2]), 0, 1.2)
    return np.where(q[:, 2] >= kn[2], s1, s2)


def fold_height(ctx, kind, p):
    """Sculpted cloth folds as a height field (metres): compression rings at the elbow, stacking at the wrist and
    ankle, folds behind the knee and diagonal drape from the armpits. Noise bends every fold so none is a clean ring."""
    h = np.zeros(len(p), np.float32)
    wob = 3.0 * _noise3(p, 0.05, 11.0)
    amp = 0.6 + 0.8 * _noise3(p, 0.04, 13.0)
    if kind == 'top':
        arm = (np.abs(p[:, 0]) > abs(ctx.sh.x) - 0.01) & (arm_dist_np(ctx, p) < 0.11)
        s = arm_s_np(ctx, p)
        elbow = np.exp(-((s - 1.0) / 0.2) ** 2)
        wrist = np.clip((s - 1.5) / 0.25, 0, 1)
        h += arm * (0.0032 * elbow * np.sin(s * 2 * math.pi * 9 + wob))
        h += arm * (0.0026 * wrist * np.sin(s * 2 * math.pi * 15 + wob))
        tor = ~arm & (p[:, 2] < ctx.sh.z - 0.05)
        side = np.clip(np.abs(p[:, 0]) / max(0.05, abs(ctx.sh.x)), 0, 1) ** 2
        h += tor * 0.0018 * side * np.sin((np.abs(p[:, 0]) * 1.1 + p[:, 2] * 0.7) / 0.028 + wob)
        hem = np.exp(-((p[:, 2] - (ctx.hip.z + 0.02)) / 0.07) ** 2)
        h += tor * 0.0016 * hem * np.sin(p[:, 2] / 0.011 + wob)
    elif kind == 'legs':
        leg = p[:, 2] < ctx.up.z + 0.02
        s = leg_s_np(ctx, p)
        a = leg_angle_np(ctx, p)
        back = np.clip((-a - 20) / 60, 0, 1)  # the back of the knee folds most
        knee = np.exp(-((s - 1.0) / 0.13) ** 2) * (0.35 + 0.65 * back)
        ankle = np.clip((s - 1.72) / 0.2, 0, 1)
        h += leg * 0.003 * knee * np.sin(s * 2 * math.pi * 11 + wob)
        h += leg * 0.0032 * ankle * np.sin(s * 2 * math.pi * 17 + wob)
        crotch = np.exp(-(s / 0.18) ** 2) * np.clip(1 - np.abs(a - 180 + 360 * (a < 0)) / 90, 0, 1)
        h += leg * 0.0015 * crotch * np.sin((p[:, 2] + np.abs(p[:, 0])) / 0.02 + wob)
    return h * amp * 1.6


def bake_ao(ob, S):
    """Ambient occlusion of ob's UV layout from everything in the scene (body, other garments), with Cycles."""
    sc = bpy.context.scene
    eng = sc.render.engine
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 48
    if sc.world is None:
        sc.world = bpy.data.worlds.new('bake_world')
    sc.world.light_settings.distance = 0.12  # creases and the body underneath, not the whole figure
    img = bpy.data.images.new('ao_' + ob.name, S, S, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    mat = bpy.data.materials.new('aobake_' + ob.name)
    mat.use_nodes = True
    node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = img
    mat.node_tree.nodes.active = node
    keep = list(ob.data.materials)
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    try:
        bpy.ops.object.bake(type='AO', margin=8, use_clear=True)
        ao = np.array(img.pixels[:], np.float32).reshape(S, S, 4)[..., 0]
    except Exception as e:
        log('  AO bake failed, no occlusion for', ob.name, e)
        ao = np.ones((S, S), np.float32)
    ob.data.materials.clear()
    for m in keep:
        ob.data.materials.append(m)
    bpy.data.materials.remove(mat)
    bpy.data.images.remove(img)
    sc.render.engine = eng
    return ao


def _shift(a, dy, dx):
    return np.roll(np.roll(a, dy, 0), dx, 1)


def seam_pass(img, mask, H, texel):
    """Stitched seams where the colour changes (panel edges): a groove on the edge and a dashed line of thread a
    few millimetres beside it, on the lighter panel."""
    lum = img @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    edge = np.zeros(mask.shape, bool)
    for dy, dx in ((1, 0), (0, 1), (-1, 0), (0, -1)):
        nb = _shift(lum, dy, dx)
        edge |= mask & _shift(mask, dy, dx) & (np.abs(nb - lum) > 0.12)
    if not edge.any():
        return img, H
    px = max(1, int(round(0.001 / max(texel, 1e-5))))  # about a millimetre per step

    def grow(m, n):
        for _ in range(n):
            m = m | _shift(m, 1, 0) | _shift(m, -1, 0) | _shift(m, 0, 1) | _shift(m, 0, -1)
        return m
    groove = grow(edge, px) & mask
    near, far = grow(edge, 3 * px), grow(edge, 4 * px)
    ys, xs = np.mgrid[0:mask.shape[0], 0:mask.shape[1]]
    dash = ((xs + ys) // max(2, 3 * px)) % 2 == 0
    stitch = far & ~near & mask & dash
    H = H - 0.0006 * groove + 0.00035 * stitch
    img = img.copy()
    img[groove] *= 0.8
    img[stitch] = np.clip(img[stitch] * 1.18 + 0.02, 0, 1)
    return img, H

# ================================================================ painting one garment
def paint_piece(ob, ctx, who, decals=(), size=None, extra=None):
    """Unwrap ob, paint base colour / normal / ORM from its roles and 3D shape, save the maps and give ob a PBR
    material that uses them. decals: [(centre, right, up, half, rgb, normal_dir, role or None)]. extra(texel attrs,
    colour, rough, metal, height) may change the arrays in place."""
    name = ob.name
    S = size or TEX_SIZE.get(name, 512)
    unwrap(ob)
    R_ = raster(ob, S, S)
    A = texel_attrs(ob, R_, ('_role', 'shade'))
    xs, ys = R_[0], R_[1]
    p, n, role = A['co'], A['no'], A['_role']
    pal = PALETTE[who]
    N = len(p)
    col = np.zeros((N, 3), np.float32)
    rough = np.zeros(N, np.float32)
    metal = np.zeros(N, np.float32)
    hgt = np.zeros(N, np.float32)
    for r in np.unique(role):
        m = role == r
        hexc, ro, me, fab = pal.get(int(r), ('#808080', 0.8, 0.0, 'cotton'))
        ro = PIECE_RM.get(name, {}).get(int(r), ro)
        fab = PIECE_FAB.get(name, {}).get(int(r), fab)
        c = np.array([x ** 2.2 for x in _c(hexc)], np.float32)  # linear for the maths, back to sRGB on save
        g = _noise3(p[m], 0.02, float(r))
        tone = 0.94 + 0.12 * g  # dye and wear variation
        col[m] = c * tone[:, None]
        rough[m] = ro + 0.06 * (g - 0.5)
        metal[m] = me
        hgt[m] = fabric_height(fab, p[m], ctx)
    for (cen, right, up, half, rgb, ndir, only_role) in decals:
        v = decal(p, cen, right, up, half)
        if ndir is not None:
            v *= np.clip((n @ np.asarray(ndir, np.float32) - 0.3) / 0.3, 0, 1)
        if only_role is not None:
            v *= np.isin(role, only_role)
        c = np.array([x ** 2.2 for x in rgb], np.float32)
        col = col * (1 - v[:, None]) + c * v[:, None]
        hgt += v * 0.0004  # printed ink stands a little proud
        rough = rough * (1 - v) + 0.6 * v
    if extra:
        extra(A, col, rough, metal, hgt)
    if name in FOLDS:
        fh = fold_height(ctx, FOLDS[name], p)
        hgt += fh
        # fold valleys catch less light, ridges are rubbed a little lighter
        col *= (1 - 0.22 * np.clip(-fh / 0.003, 0, 1) + 0.06 * np.clip(fh / 0.003, 0, 1))[:, None]
    # assemble images
    img = np.zeros((S, S, 3), np.float32)
    mask = np.zeros((S, S), bool)
    img[ys, xs] = col ** (1 / 2.2)
    mask[ys, xs] = True
    orm = np.zeros((S, S, 3), np.float32)
    orm[ys, xs] = np.stack([np.ones(N), rough.clip(0.05, 1), metal], 1)
    H = np.zeros((S, S), np.float32)
    H[ys, xs] = hgt
    area = sum(pp.area for pp in ob.data.polygons)
    texel = math.sqrt(max(area, 1e-6) / max(1, mask.sum()))
    if name in SEAMS:
        img, H = seam_pass(img, mask, H, texel)
    if os.environ.get('DUO_AO', '1') == '1' and name != 'duo_acc':
        ao = bake_ao(ob, S).clip(0, 1)
        ao = 0.25 + 0.75 * ao
        orm[..., 0] = np.where(mask, ao, 1.0)  # ambient occlusion (glTF reads red)
        img = img * (0.7 + 0.3 * ao)[..., None]  # a little cavity darkening in the colour too
    img, _ = dilate(img, mask, 10)
    orm, _ = dilate(orm, mask, 10)
    H, _ = dilate(H, mask, 10)
    nrm = height_to_normal(H, texel, 1.0)
    base = os.path.join(TEX, name.replace('duo_', who + '_'))
    os.makedirs(TEX, exist_ok=True)
    save_rgb(base + '_basecolor.png', img)
    save_rgb(base + '_normal.png', nrm)
    save_rgb(base + '_orm.png', orm)
    for suf, arr in (('_basecolor', img), ('_normal', nrm), ('_orm', orm)):
        save_rgb(base + suf + '.jpg', arr)
    pbr_material(ob, base, name)
    log(f'  painted {name}: {S}x{S}, {mask.sum()} texels, texel {texel * 1000:.2f} mm')
    return ob


def unwrap(ob):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    me = ob.data
    if 'Tex' not in me.uv_layers:
        me.uv_layers.new(name='Tex')
    for i, l in enumerate(me.uv_layers):
        if l.name == 'Tex':
            me.uv_layers.active_index = i
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, area_weight=0.0, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    # keep only the new layer, so the exporter writes one TEXCOORD set
    for l in list(me.uv_layers):
        if l.name != 'Tex' and not l.name.startswith('.'):
            me.uv_layers.remove(l)
    me.uv_layers['Tex'].name = 'UVMap'


def pbr_material(ob, base, name):
    mat = bpy.data.materials.new('tx_' + name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    ic = nt.nodes.new('ShaderNodeTexImage')
    ic.image = bpy.data.images.load(base + '_basecolor.jpg')
    nt.links.new(ic.outputs['Color'], bsdf.inputs['Base Color'])
    io = nt.nodes.new('ShaderNodeTexImage')
    io.image = bpy.data.images.load(base + '_orm.jpg')
    io.image.colorspace_settings.name = 'Non-Color'
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(io.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    # the exporter writes occlusion from a "glTF Material Output" group's Occlusion input
    g = bpy.data.node_groups.get('glTF Material Output')
    if g is None:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = nt.nodes.new('ShaderNodeGroup')
    gn.node_tree = g
    nt.links.new(sep.outputs['Red'], gn.inputs['Occlusion'])
    inn = nt.nodes.new('ShaderNodeTexImage')
    inn.image = bpy.data.images.load(base + '_normal.jpg')
    inn.image.colorspace_settings.name = 'Non-Color'
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(inn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    # textured pieces carry no palette role: the game keeps their own material
    if '_role' in ob.data.attributes:
        ob.data.attributes.remove(ob.data.attributes['_role'])
    if 'shade' in ob.data.attributes:
        ob.data.attributes.remove(ob.data.attributes['shade'])


# ================================================================ face: fit the head to the drawing, then paint it on
def head_landmarks(ctx):
    co, body = ctx.co, ctx.body
    me = body.data
    eyes = {}
    for side, sgn in (('eye_l', 1), ('eye_r', -1)):
        vv = [co[i] for i in ctx.eye if co[i].x * sgn > 0]
        eyes[side] = sum(vv, Vector()) / len(vv)
    head = [i for i in range(len(co)) if ctx.region[i] == R['head'] and i not in ctx.eye]
    mid = [co[i] for i in head if abs(co[i].x) < 0.004 and co[i].y < ctx.hc.y]
    nose = min((c for c in mid if ctx.eye_z - 0.08 < c.z < ctx.eye_z - 0.01), key=lambda c: c.y)
    chin = min((c for c in mid if c.y < nose.y + 0.05), key=lambda c: c.z)
    # lips: the front profile between nose and chin; the lip line is the deepest point between the two lip peaks
    prof = {}
    for c in mid:
        if chin.z + 0.01 < c.z < nose.z - 0.012:
            k = round(c.z * 1000)
            prof[k] = min(prof.get(k, 9), c.y)
    ks = sorted(prof)
    zz = np.array(ks, float) / 1000
    yy = np.array([prof[k] for k in ks])
    # smooth, then: upper lip = most forward point in the upper half, lower lip in the lower half
    if len(yy) > 5:
        yy = np.convolve(yy, np.ones(3) / 3, mode='same')
    zm = (nose.z + chin.z) / 2
    up = np.where(zz > zm - 0.005)[0]
    lo = np.where(zz < zm + 0.005)[0]
    iu = up[np.argmin(yy[up])] if len(up) else len(zz) - 1
    il = lo[np.argmin(yy[lo])] if len(lo) else 0
    a, b = sorted((iu, il))
    seg = range(a, b + 1)
    im = max(seg, key=lambda i: yy[i]) if b > a else (a + b) // 2
    mouth = Vector((0, yy[im], zz[im]))
    return dict(eye_l=eyes['eye_l'], eye_r=eyes['eye_r'], nose=nose, mouth=mouth, chin=chin)


def fit_similarity(src, dst):
    """Least squares px = a x - b z + tx, py = -(b x + a z) + ty for 3D (x, z) -> image (px, py)."""
    A, y = [], []
    for (x, z), (px, py) in zip(src, dst):
        A.append([x, -z, 1, 0]); y.append(px)
        A.append([-z, -x, 0, 1]); y.append(py)
    sol, *_ = np.linalg.lstsq(np.array(A), np.array(y), rcond=None)
    return sol  # a, b, tx, ty


def to_img(sol, x, z):
    a, b, tx, ty = sol
    return a * x - b * z + tx, -(b * x + a * z) + ty


def fit_face(ctx, who):
    """Move the face vertices (x and z only, smoothly) so the head's landmarks land where the drawing has them."""
    L3 = head_landmarks(ctx)
    L2 = LANDMARKS[who]
    keys = ['eye_l', 'eye_r', 'nose', 'mouth', 'chin']
    src = [(L3[k].x, L3[k].z) for k in keys]
    dst = [L2[k] for k in keys]
    sol = fit_similarity(src, dst)
    a, b = sol[0], sol[1]
    s = math.hypot(a, b)
    # residuals in metres (image px -> 3D through the inverse of the linear part)
    M = np.array([[a, -b], [-b, -a]])
    Mi = np.linalg.inv(M)
    res = []
    for (x, z), (px, py) in zip(src, dst):
        qx, qz = to_img(sol, x, z)
        d = Mi @ np.array([px - qx, py - qz])
        res.append(d)
    res = np.array(res)
    # symmetric fit: the drawing is a slightly turned head; average left/right so the model stays symmetric
    res[0, 0], res[1, 0] = (res[0, 0] - res[1, 0]) / 2, -(res[0, 0] - res[1, 0]) / 2
    res[0, 1] = res[1, 1] = (res[0, 1] + res[1, 1]) / 2
    for i in (2, 3, 4):
        res[i, 0] = 0.0
    res = np.clip(res, -0.012, 0.012)
    # Gaussian RBF through the landmarks, plus zero-displacement anchors round the face (crown, ears, jaw, neck)
    P = [np.array(c) for c in src]
    V = [r for r in res]
    hc = ctx.hc
    for ang in np.linspace(0, 2 * math.pi, 12, endpoint=False):
        P.append(np.array([hc.x + math.cos(ang) * 0.085, hc.z + math.sin(ang) * 0.115]))
        V.append(np.zeros(2))
    P = np.array(P)
    V = np.array(V)
    sig = 0.03
    K = np.exp(-((P[:, None, :] - P[None, :, :]) ** 2).sum(-1) / (2 * sig * sig)) + np.eye(len(P)) * 1e-6
    W = np.linalg.solve(K, V)
    me = ctx.body.data
    eye_c = {}
    for side, sgn in (('l', 1), ('r', -1)):
        idx = [i for i in ctx.eye if ctx.co[i].x * sgn > 0]
        eye_c[side] = (idx, sum((ctx.co[i] for i in idx), Vector()) / len(idx))

    def disp(x, z):
        k = np.exp(-((P - np.array([x, z])) ** 2).sum(-1) / (2 * sig * sig))
        return k @ W

    moved = 0
    for i, v in enumerate(me.vertices):
        if ctx.region[i] != R['head'] or i in ctx.eye:
            continue
        c = v.co
        front = max(0.0, min(1.0, (hc.y - c.y) / 0.04))  # only the front of the head
        d = disp(c.x, c.z) * front
        if abs(d[0]) + abs(d[1]) > 1e-5:
            v.co.x += d[0]; v.co.z += d[1]; moved += 1
    for side, (idx, cen) in eye_c.items():
        d = disp(cen.x, cen.z)
        for i in idx:
            me.vertices[i].co.x += d[0]; me.vertices[i].co.z += d[1]
            if who == 'male' and os.environ.get('ABADDON_MALE_STUDY') == '1':
                # Keep the working model's irises visible through the sculpted eyelids.
                me.vertices[i].co.y -= 0.003
    if who == 'female':
        # Sculpt the facial silhouette and profile on the actual skinned head mesh.  Localised,
        # smooth fields avoid seams at the ears/neck and leave the eyeballs and their weights intact.
        # The drawing has a more tapered lower face and a less projecting, narrower nose.
        nose_z = L3['nose'].z
        mouth_z = L3['mouth'].z
        for i, v in enumerate(me.vertices):
            if ctx.region[i] != R['head'] or i in ctx.eye:
                continue
            c = v.co
            face = max(0.0, min(1.0, (hc.y + 0.005 - c.y) / 0.045))
            jaw = math.exp(-((c.z - (mouth_z - 0.006)) / 0.038) ** 2) * face
            nose = math.exp(-((c.z - nose_z) / 0.020) ** 2 - (c.x / 0.027) ** 2) * face
            c.x *= 1.0 - 0.075 * jaw - 0.075 * nose
            c.y += 0.0025 * nose
        log('  female face sculpt: softened nose and tapered jaw')
    elif who == 'male' and os.environ.get('ABADDON_MALE_STUDY') == '1':
        # Bring the tall round base-mesh eyes closer to the reference's narrower eye openings.
        # Move both the eyeball and surrounding eyelid vertices so there is no detached eye.
        centers = []
        for idx, cen in eye_c.values():
            delta = disp(cen.x, cen.z)
            center = Vector((cen.x + delta[0], cen.y, cen.z + delta[1]))
            centers.append(center)
            for i in idx:
                v = me.vertices[i].co
                v.z = center.z + (v.z - center.z) * 0.76
        for i, v in enumerate(me.vertices):
            if ctx.region[i] != R['head'] or i in ctx.eye:
                continue
            c = v.co
            for center in centers:
                weight = math.exp(-((c.x - center.x) / 0.030) ** 4 - ((c.z - center.z) / 0.024) ** 4)
                front = max(0.0, min(1.0, (hc.y - c.y) / 0.04))
                c.z -= (c.z - center.z) * 0.24 * weight * front
        # Experimental male-only pass: keep the working study isolated from the live male model.
        nose_z, mouth_z = L3['nose'].z, L3['mouth'].z
        for i, v in enumerate(me.vertices):
            if ctx.region[i] != R['head'] or i in ctx.eye:
                continue
            c = v.co
            front = max(0.0, min(1.0, (hc.y + 0.005 - c.y) / 0.045))
            nose = math.exp(-((c.z - nose_z) / 0.023) ** 2 - (c.x / 0.030) ** 2) * front
            jaw = math.exp(-((c.z - (mouth_z - 0.008)) / 0.036) ** 2) * front
            c.x *= 1 - 0.035 * nose - 0.025 * jaw
            c.y += 0.002 * nose
        log('  male study: modest nose and lower-face sculpt')
    me.update()
    log(f'  face fitted: scale {s:.1f} px/m, residuals (mm) ' + ', '.join(f'{k}=({r[0]*1000:.1f},{r[1]*1000:.1f})' for k, r in zip(keys, res)), f'{moved} verts')
    # refit the mapping on the moved landmarks for the paint step
    ctx.co = [v.co.copy() for v in me.vertices]
    ctx.no = [v.normal.copy() for v in me.vertices]
    L3 = head_landmarks(ctx)
    return fit_similarity([(L3[k].x, L3[k].z) for k in keys], dst)


def paint_skin(ctx, who, sol, base_tex, out_path, size=2048):
    """Skin texture: the CC0 skin re-toned to the drawing's skin, the face painted from the drawing through the fitted
    mapping, and (male) the fade, (female) the scalp under the cornrows."""
    from PIL import Image, ImageFilter
    body = ctx.body
    ref = Image.open(REF).convert('RGB')
    refa = np.asarray(ref, np.float32) / 255.0
    # the CC0 pores turn into specks once the tone gain lifts them: smooth them out first
    sk = Image.open(base_tex).convert('RGB').filter(ImageFilter.MedianFilter(5)).resize((size, size), Image.LANCZOS)
    sk = sk.filter(ImageFilter.GaussianBlur(1.5))
    ska = np.flipud(np.asarray(sk, np.float32) / 255.0).copy()  # rows from the bottom
    L2 = LANDMARKS[who]
    # tone: match the CC0 skin's average (face texels) to the drawing's cheek colour, in linear light
    sx, sy = L2['skin']
    ref_skin = refa[sy - 3:sy + 4, sx - 3:sx + 4].reshape(-1, 3).mean(0)
    me = body.data
    R_ = raster(body, size, size)
    xs, ys, ts, bs, tl = R_
    tv = np.zeros(len(me.loop_triangles) * 3, np.int64)
    me.loop_triangles.foreach_get('vertices', tv)
    tv = tv.reshape(-1, 3)
    tri_mat = np.zeros(len(me.loop_triangles), np.int64)
    me.loop_triangles.foreach_get('material_index', tri_mat)
    keep = tri_mat[ts] == 0  # skin, not the eyes
    xs, ys, ts, bs = xs[keep], ys[keep], ts[keep], bs[keep]
    va = vertex_arrays(body, ('_region',))
    vi = tv[ts]
    p = (va['co'][vi] * bs[:, :, None]).sum(1)
    nr = (va['no'][vi] * bs[:, :, None]).sum(1)
    nr /= np.maximum(1e-6, np.linalg.norm(nr, axis=1, keepdims=True))
    region = np.rint(va['_region'][vi[:, 0]]) if '_region' in va else np.zeros(len(ts))
    is_head = region == R['head']
    lin = lambda c: np.power(c, 2.2)
    # face: sample the drawing
    px, py = to_img(sol, p[:, 0], p[:, 2])
    (fcx, fcy), (frx, fry) = L2['face']
    e = ((px - fcx) / frx) ** 2 + ((py - fcy) / fry) ** 2
    w = np.clip((1.0 - e) / 0.25, 0, 1)  # feathered ellipse
    facing = np.clip((-nr[:, 1] - 0.35) / 0.3, 0, 1)
    # under the nose and the lips the skin faces down, yet sits at the front of the face: paint it too
    front = np.clip((ctx.hc.y - p[:, 1] - 0.045) / 0.02, 0, 1) * (nr[:, 1] < 0.2)
    facing = np.maximum(facing, front)
    w *= facing * is_head
    # keep the CC0 lids round the 3D eyeballs: the drawn eye whites would ring the eyeball otherwise
    for k in ('eye_r', 'eye_l'):
        ex, ey = L2[k]
        de = ((px - ex) / 9.0) ** 2 + ((py - ey) / 4.2) ** 2
        w *= np.clip((de - 0.6) / 0.4, 0, 1)
    sel = w > 0
    if os.environ.get('DUO_DEBUG'):
        dbg = np.zeros((size, size, 3), np.float32)
        dbg[ys, xs, 0] = w
        dbg[ys, xs, 1] = facing
        dbg[ys, xs, 2] = is_head
        save_rgb(out_path[:-4] + '_wdebug.png', dbg)
    # bilinear sample from an enlarged, lightly sharpened copy of the drawing's face
    up = 4
    box = (int(fcx - frx - 8), int(fcy - fry - 8), int(fcx + frx + 8), int(fcy + fry + 8))
    crop = ref.crop(box).resize(((box[2] - box[0]) * up, (box[3] - box[1]) * up), Image.LANCZOS)
    crop = crop.filter(ImageFilter.GaussianBlur(1.2)).filter(ImageFilter.UnsharpMask(radius=3, percent=30, threshold=3))
    ca = np.asarray(crop, np.float32) / 255.0
    # de-light: the drawing carries its own shading and the game lights the face again. Divide out part of the soft
    # shading (blurred luminance), keeping the features (brows, lids, lips) which are sharper than it.
    lum = ca.mean(2)
    soft = np.asarray(Image.fromarray((lum * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(7 * up)), np.float32) / 255.0
    ratio = np.clip(np.median(lum) / np.maximum(0.03, soft), 0.6, 1.8) ** 0.55
    ca = np.clip(ca * ratio[..., None], 0, 1)
    qx = (px[sel] - box[0]) * up
    qy = (py[sel] - box[1]) * up
    x0 = np.clip(np.floor(qx).astype(int), 0, ca.shape[1] - 2)
    y0 = np.clip(np.floor(qy).astype(int), 0, ca.shape[0] - 2)
    fx = (qx - x0)[:, None]
    fy = (qy - y0)[:, None]
    smp = (ca[y0, x0] * (1 - fx) * (1 - fy) + ca[y0, x0 + 1] * fx * (1 - fy) + ca[y0 + 1, x0] * (1 - fx) * fy
           + ca[y0 + 1, x0 + 1] * fx * fy)
    # tone: scale the whole CC0 skin so its face matches the drawing's face over the same texels (linear light)
    core = w[sel] > 0.7
    # the drawing's face is lit: a little darker for albedo
    gain = 0.8 * lin(smp[core]).mean(0) / np.maximum(1e-4, lin(ska[ys[sel][core], xs[sel][core]]).mean(0))
    log(f'  skin tone gain {np.round(gain, 3)}')
    ska = np.power(np.clip(lin(ska) * gain, 0, 1), 1 / 2.2)
    cur = ska[ys, xs]
    cur[sel] = cur[sel] * (1 - w[sel, None]) + smp * w[sel, None]
    # scalp
    hc, hr = ctx.hc, ctx.hr
    if who == 'male':
        # low skin fade: dark stubble rising from above the ear to the twists
        zf0, zf1 = ctx.eye_z + 0.005, ctx.eye_z + 0.06
        t = np.clip((p[:, 2] - zf0) / (zf1 - zf0), 0, 1)
        back_or_side = (p[:, 1] > hc.y - 0.035) | (np.abs(p[:, 0] - hc.x) > hr.x * 0.72)
        g = t * t * (3 - 2 * t) * back_or_side * is_head * (w < 0.5)
        speck = _noise3(p, 0.0012, 7.0)
        hairc = np.array([0.05, 0.04, 0.035])
        a = np.clip(g * (0.55 + 0.6 * speck), 0, 0.95)
        cur = cur * (1 - a[:, None]) + hairc * a[:, None]
    else:
        # under the cornrows: the scalp, a little darker than the face, with the partings
        zh = ctx.eye_z + 0.068
        edge = zh - 0.04 * np.clip((p[:, 1] - (hc.y - 0.06)) / 0.08, 0, 1)
        # Feather the exposed scalp rather than painting an abrupt, helmet-like dark band.
        fade = np.clip((p[:, 2] - edge + 0.004) / 0.016, 0, 1) * is_head * (w < 0.6)
        cur *= (1.0 - 0.16 * fade[:, None])
    ska[ys, xs] = cur
    save_rgb(out_path, ska)
    jpg = out_path[:-4] + '.jpg'
    save_rgb(jpg, ska)
    # body material uses it
    mat = me.materials[0]
    for nd in mat.node_tree.nodes:
        if nd.type == 'TEX_IMAGE':
            nd.image = bpy.data.images.load(jpg)
    log('  skin painted', out_path)


# ================================================================ hair
def scalp_bvh(ctx):
    me = ctx.body.data
    head = {i for i in range(len(ctx.co)) if ctx.region[i] == R['head'] and i not in ctx.eye}
    polys = [list(p.vertices) for p in me.polygons if all(v in head for v in p.vertices)]
    used = sorted({v for p in polys for v in p})
    m = {v: k for k, v in enumerate(used)}
    return BVHTree.FromPolygons([me.vertices[v].co.copy() for v in used], [[m[v] for v in p] for p in polys])


def _tube(bm, rl, pts, radii, role, sides=6, twist=0.0, lobes=0, lobe_amp=0.0, cap=True):
    """Tube along pts with per-point radius. lobes > 0: a lobed cross-section that turns along the length (a plait)."""
    ring_prev = None
    first = None
    up = Vector((0, 0, 1))
    for k, p in enumerate(pts):
        d = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
        side = d.cross(up)
        if side.length < 1e-4:
            side = d.cross(Vector((1, 0, 0)))
        side.normalize()
        up2 = side.cross(d).normalized()
        ring = []
        for j in range(sides):
            a = j / sides * 2 * math.pi
            r = radii[k] * (1 + (lobe_amp * math.cos(lobes * a + twist * k) if lobes else 0))
            ring.append(bm.verts.new(p + (side * math.cos(a) + up2 * math.sin(a)) * r))
        if ring_prev:
            for j in range(sides):
                f = bm.faces.new((ring_prev[j], ring_prev[(j + 1) % sides], ring[(j + 1) % sides], ring[j]))
                f[rl] = role
        else:
            first = ring
        ring_prev = ring
    if cap:
        for ring in (first, ring_prev):
            c = sum((v.co for v in ring), Vector()) / len(ring)
            cv = bm.verts.new(c)
            for j in range(sides):
                f = bm.faces.new((ring[j], ring[(j + 1) % sides], cv))
                f[rl] = role


def hair_male(ctx):
    """Sponge twists on top (about 300 small coiled tufts), a low cap under them."""
    rnd = random.Random(7)
    study = os.environ.get('ABADDON_MALE_STUDY') == '1'
    hc, hr = ctx.hc, ctx.hr
    zt = ctx.eye_z + 0.055  # where the twists start on the sides (the fade is painted below)
    head = [i for i in range(len(ctx.co)) if ctx.region[i] == R['head'] and i not in ctx.eye]
    fr = hc.y - hr.y * 0.55  # hairline at the front

    def in_hair(c):
        if c.z < zt - 0.02 * max(0.0, (c.y - hc.y) / hr.y):
            return False
        if c.y < fr and c.z < ctx.eye_z + 0.085:  # forehead
            return False
        return True

    roots = [i for i in head if in_hair(ctx.co[i])]
    tree = scalp_bvh(ctx)

    def build(bm, rl):
        picks = rnd.sample(roots, min(len(roots), 520 if study else 320))
        for i in picks:
            c, nn = ctx.co[i], ctx.no[i]
            topness = max(0.0, min(1.0, (c.z - zt) / 0.07))
            L = (0.010 + 0.025 * topness if study else 0.018 + 0.03 * topness) + rnd.uniform(-0.004, 0.005)
            d = (nn * 0.7 + Vector((0, 0, 1)) * 0.5 + Vector((rnd.uniform(-.3, .3), rnd.uniform(-.3, .3), 0))).normalized()
            r0 = (0.0042 if study else 0.0085) + rnd.uniform(-0.001, 0.0015)
            pts, radii = [], []
            n = 6
            ph = rnd.uniform(0, 6.28)
            side = d.cross(Vector((0, 0, 1)))
            if side.length < 1e-3:
                side = Vector((1, 0, 0))
            side.normalize()
            up2 = side.cross(d).normalized()
            for k in range(n):
                t = k / (n - 1)
                coil = (side * math.cos(ph + t * 5) + up2 * math.sin(ph + t * 5)) * 0.003 * t
                pts.append(c - nn * 0.004 + d * (L * t) + coil)
                radii.append(r0 * (1 - 0.55 * t) + 0.0015)
            _tube(bm, rl, pts, radii, HAIR, sides=8 if study else 6, twist=1.1, lobes=3, lobe_amp=0.18)
        # the cap: the scalp under the twists, pushed out a little (dense hair between them)
        rs = set(roots)
        me = ctx.body.data
        vmap = {}
        for poly in me.polygons:
            if all(v in rs for v in poly.vertices):
                vs = []
                for v in poly.vertices:
                    if v not in vmap:
                        vmap[v] = bm.verts.new(ctx.co[v] + ctx.no[v] * 0.006)
                    vs.append(vmap[v])
                try:
                    f = bm.faces.new(vs)
                    f[rl] = HAIR
                except ValueError:
                    pass

    ob = rigid(ctx, 'duo_hair', build, lambda co: [('Head', 1.0)])
    return ob


def hair_female(ctx):
    """Cornrows from the hairline to the crown, a purple tie, long box braids hanging from the ponytail."""
    rnd = random.Random(11)
    hc, hr = ctx.hc, ctx.hr
    tree = scalp_bvh(ctx)
    # Use the scalp bounds, not the vertex-weighted face centre (which is biased forward).
    scalp = [ctx.co[i] for i in range(len(ctx.co)) if ctx.region[i] == R['head'] and i not in ctx.eye and ctx.co[i].z > ctx.eye_z + 0.02]
    front_y, back_y = min(c.y for c in scalp), max(c.y for c in scalp)
    scalp_y = (front_y + back_y) / 2
    crown = Vector((hc.x, scalp_y + 0.015, ctx.top - 0.004))

    def on_scalp(p, lift):
        loc, nrm, _, _ = tree.find_nearest(p)
        return loc + nrm * lift, nrm

    # hairline: an outline round the face, over the ears, round the nape
    def hairline(a):
        # a: 0 front centre, +-pi/2 sides, pi back
        x = hc.x + min(0.068, hr.x * 0.9) * math.sin(a)
        y = scalp_y - (back_y - front_y) * 0.54 * math.cos(a)
        front = max(0.0, math.cos(a))
        z = ctx.eye_z + 0.028 + 0.040 * front
        return Vector((x, y, z))

    def build(bm, rl):
        # Broader, individually readable cornrows rather than a curtain of narrow fringe.
        rows = 20
        for k in range(rows):
            a = (k + 0.5) / rows * 2 * math.pi - math.pi
            a = -math.pi + (k + 0.5) / rows * 2 * math.pi
            start = hairline(a)
            pts, radii = [], []
            n = 26
            for j in range(n):
                t = j / (n - 1)
                q = start.lerp(crown, t)
                # The path arches over the head before it is projected onto the skull.
                q.z += 0.022 * math.sin(t * math.pi)
                s, nn = on_scalp(q, 0.0012)
                pts.append(s)
                radii.append(0.0040 * (0.18 + 0.82 * min(1.0, t * 8)) * (1 - 0.2 * t))  # tapered at the hairline
            _tube(bm, rl, pts, radii, HAIR, sides=6, twist=1.6, lobes=2, lobe_amp=0.22, cap=True)
        # the tie: a purple band at the base of the ponytail
        add_prim(bm, rl, 'cyl', trs(crown + Vector((0, 0, 0.016)), (0.021, 0.021, 0.012)), ACCENT, u=16)
        # gathered ponytail: a short rising bundle above the tie
        add_prim(bm, rl, 'sphere', trs(crown + Vector((0, 0.006, 0.027)), (0.018, 0.019, 0.014)), HAIR, u=14, v=10)
        # long braids: rise from the tie, arc back over the crown and fall behind the shoulders to the waist, the
        # bundle swept towards her right side (the image's left)
        nb = 16
        for k in range(nb):
            f = (k + 0.5) / nb
            ang = f * 2 * math.pi
            off = Vector((math.cos(ang) * 0.016, math.sin(ang) * 0.016, 0))
            p0 = crown + Vector((0, 0.004, 0.045)) + off * 0.6
            p1 = crown + Vector((0, 0.06, 0.05)) + off * 1.4
            p2 = Vector((hc.x - 0.02 + off.x * 2.5, hc.y + hr.y + 0.07, ctx.neck.z + 0.02))
            xe = -0.10 - 0.16 * f + rnd.uniform(-0.02, 0.02)  # her right side
            ze = ctx.waist + 0.06 + rnd.uniform(-0.05, 0.05)
            p3 = Vector((xe, ctx.back_y + 0.09 + rnd.uniform(0, 0.03), ze + 0.25))
            p4 = Vector((xe * 1.05, ctx.back_y + 0.07 + rnd.uniform(0, 0.03), ze))
            ctrl = [p0, p1, p2, p3, p4]
            pts = catmull(ctrl, 34)
            radii = [0.0058 * (1 - 0.3 * (j / (len(pts) - 1)) ** 2) for j in range(len(pts))]
            _tube(bm, rl, pts, radii, HAIR, sides=6, twist=0.9, lobes=3, lobe_amp=0.24)

    def w(co):
        # scalp and tie on the head; hanging braids pass from the head to the upper back
        if co.z > ctx.neck.z + 0.04 and co.y < hc.y + hr.y + 0.03:
            return [('Head', 1.0)]
        t = max(0.0, min(1.0, (ctx.neck.z + 0.06 - co.z) / 0.35))
        return [('Head', 1 - t), ('Spine1', t)] if t < 1 else [('Spine1', 0.7), ('Spine', 0.3)]

    return rigid(ctx, 'duo_hair', build, w)


def catmull(ctrl, n):
    out = []
    P = [ctrl[0]] + ctrl + [ctrl[-1]]
    segs = len(ctrl) - 1
    for s in range(segs):
        p0, p1, p2, p3 = P[s], P[s + 1], P[s + 2], P[s + 3]
        m = max(2, n // segs)
        for j in range(m):
            t = j / m
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(ctrl[-1].copy())
    return out


def ear_points(ctx, female=False):
    """Earlobes: the lowest point of each ear (head vertices well out to the side, near the head's middle depth)."""
    out = {}
    for sgn in (1, -1):
        vv = [ctx.co[i] for i in range(len(ctx.co)) if ctx.region[i] == R['head'] and i not in ctx.eye
              and ctx.co[i].x * sgn > ctx.hr.x * 0.82
              and ((ctx.hc.y + 0.025 < ctx.co[i].y < ctx.hc.y + 0.085) if female else abs(ctx.co[i].y - ctx.hc.y) < 0.03)
              and ctx.co[i].z < ctx.eye_z and (not female or ctx.co[i].z > ctx.eye_z - 0.065)]
        if vv:
            out[sgn] = min(vv, key=lambda c: c.z)
    return out


def accessories(ctx, female):
    ears = ear_points(ctx, female or os.environ.get('ABADDON_MALE_STUDY') == '1')

    def build(bm, rl):
        for sgn, c in ears.items():
            if female:  # silver hoops, hanging in the plane of the ear
                cc = c + Vector((sgn * 0.006, -0.003, -0.018))
                # In the front-facing plane, so the reference's hoops are visible from the camera.
                ring = [cc + Vector((math.sin(a) * 0.013, 0, math.cos(a) * 0.020)) for a in np.linspace(0, 2 * math.pi, 33)]
                _tube(bm, rl, ring, [0.0010] * len(ring), ARMOR, sides=6, cap=False)
            elif sgn < 0:  # a stud in his right ear
                add_prim(bm, rl, 'sphere', trs(c + Vector((sgn * 0.003, -0.002, 0.004)), (0.0028, 0.0028, 0.0028)), ARMOR, u=8, v=6)
        # wrist straps over the gloves
        for sgn in (1, -1):
            wr = ctx.wr if sgn > 0 else mirror(ctx.wr)
            el = ctx.el if sgn > 0 else mirror(ctx.el)
            d = (wr - el).normalized()
            c = wr - d * 0.035
            add_prim(bm, rl, 'cyl', trs(c, (0.034, 0.034, 0.024), aim(c - d, c + d)), ACCENT if female else DARK, u=14, caps=False)

    def w(co):
        if co.z > ctx.neck.z:
            return [('Head', 1.0)]
        return [('LeftForeArm' if co.x > 0 else 'RightForeArm', 0.6), ('LeftHand' if co.x > 0 else 'RightHand', 0.4)]

    return rigid(ctx, 'duo_acc', build, w)


# ================================================================ assembly
def open_reference_collar(ctx, obs):
    """Open the front of the hood collar instead of laying a purple tube over the crop top."""
    for ob in obs:
        if not ob.name.endswith('_hood'):
            continue
        neck = [ctx.co[i] for i in range(len(ctx.co)) if ctx.region[i] == R['neck']]
        mid_y = (min(c.y for c in neck) + max(c.y for c in neck)) / 2 + 0.005
        bm = bmesh.new(); bm.from_mesh(ob.data)
        # Only the front half of the small collar cylinder; the hood behind the neck remains intact.
        remove = [f for f in bm.faces if f.calc_center_median().y < mid_y
                  and abs(f.calc_center_median().x) < 0.075
                  and ctx.neck.z - 0.075 < f.calc_center_median().z < ctx.neck.z + 0.01]
        bmesh.ops.delete(bm, geom=remove, context='FACES')
        bm.to_mesh(ob.data); bm.free(); ob.data.update()
    return obs


def build_duo(ctx, female, base_tex):
    who = 'female' if female else 'male'
    sol = fit_face(ctx, who)
    # Ctx landmarks after the face moved
    paint_skin(ctx, who, sol, base_tex, os.path.join(TEX, who + '_skin.png'))
    paint_eyes(os.path.join(TEX, who + '_eye.png'))
    mid = _mid_y(ctx)
    out = []

    def piece(name, make):
        ctx.collect = set()
        ob = make()
        if isinstance(ob, list):
            ob = [o for o in ob if o]
            ob = outfits.join(ob, name) if len(ob) > 1 else ob[0]
        ob.name = ob.data.name = name
        ctx.cover[name] = ctx.collect
        ctx.collect = None
        out.append(ob)
        return ob

    # garments (the street cuts), without their modelled prints: the marks are painted decals now
    tee = piece('duo_tee', lambda: [o for o in street_tee(ctx, 'duo_tee_t', female, None if female else ctx.hip.z - 0.11) if not o.name.endswith('_print')
                                    or bpy.data.objects.remove(o, do_unlink=True)])
    def make_jacket():
        shell = street_jacket(ctx, 'duo_jacket_j', female, base_off=0.014, decimate=0.85)
        if female:
            return prune_flaps(ctx, open_reference_collar(ctx, shell))
        if os.environ.get('ABADDON_MALE_STUDY') == '1':
            # Avoid jagged holes from the aggressive underarm-pruning pass on the study jacket.
            return prune_flaps(ctx, open_reference_collar(ctx, shell), gentle=True)
        return prune_flaps(ctx, shell)
    jacket = piece('duo_jacket', make_jacket)
    pants = piece('duo_pants', lambda: street_pants(ctx, 'duo_pants_p', female, high_waist=True, duo_pockets=female or os.environ.get('ABADDON_MALE_STUDY') == '1', relaxed_male=not female and os.environ.get('ABADDON_MALE_STUDY') == '1'))
    shoes = piece('duo_shoes', lambda: sneakers(ctx, female))
    gloves = piece('duo_gloves', lambda: street_gloves(ctx, 'duo_gloves_g', female))
    pack = piece('duo_backpack', lambda: street_backpack(ctx, 'duo_backpack_b', fitted_straps=not female and os.environ.get('ABADDON_MALE_STUDY') == '1'))
    acc = piece('duo_acc', lambda: accessories(ctx, female))
    hair = piece('duo_hair', lambda: hair_female(ctx) if female else hair_male(ctx))

    # ---- painting, with the ABADDON mark where the sheet has it
    ez = ctx.spine1.z + (0.07 if female else -0.01)
    chest = Vector((0, ctx.chest_y - 0.02, ez + 0.02))
    mark_c = (0.33, 0.33, 0.36) if female else (0.16, 0.16, 0.18)
    paint_piece(tee, ctx, who, decals=[(chest, (1, 0, 0), (0, 0, 1), 0.055, mark_c, (0, -1, 0), None)],
                extra=covered_by(jacket))
    paint_piece(jacket, ctx, who, extra=jacket_extra(ctx, who))
    knee = ctx.kn
    tag = [(Vector((s * (abs(knee.x) + 0.085), knee.y + 0.01, knee.z + 0.17)), (0, -1, 0) if s > 0 else (0, 1, 0), (0, 0, 1), 0.02,
            (0.8, 0.8, 0.82), (s, 0, 0), None) for s in (1, -1)]
    paint_piece(pants, ctx, who, decals=tag, extra=pants_extra(ctx, who))
    an = ctx.an
    shoe_marks = [(Vector((s * abs(an.x), an.y - 0.045, an.z + 0.01)), (1, 0, 0), (0, 0.55, 0.83), 0.016,
                   (0.48, 0.2, 0.94) if female else (0.1, 0.1, 0.11), (0, -0.6, 0.8), None) for s in (1, -1)]
    paint_piece(shoes, ctx, who, extra=sneaker_extra(ctx, who))
    wr = ctx.wr
    glove_marks = [(Vector((s * (abs(wr.x) + 0.05), wr.y, wr.z + 0.012)), (0, -1, 0) if s > 0 else (0, 1, 0), (0, -1, 0), 0.018,
                    (0.75, 0.75, 0.78), (0, 0, 1), None) for s in (1, -1)]
    paint_piece(gloves, ctx, who, decals=glove_marks)
    paint_piece(pack, ctx, who)
    paint_piece(acc, ctx, who)
    paint_piece(hair, ctx, who, extra=hair_extra(ctx, who))
    return out


def paint_eyes(out_path):
    """The sheet's eyes: very dark brown irises and clean whites (the CC0 eye is red-brown on a grey card, and the
    grey shows as a rim round the eyeball)."""
    from PIL import Image
    mat = bpy.data.materials.get('Eye')
    if not mat:
        return
    node = next((n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE'), None)
    src = Image.open(bpy.path.abspath(node.image.filepath)).convert('RGB')
    a = np.asarray(src, np.float32) / 255.0
    lum = a.mean(2)
    sat = a.max(2) - a.min(2)
    iris = (sat > 0.18) & (lum < 0.55)
    out = a.copy()
    # iris: keep the CC0 fibre detail, re-coloured to the drawing's near-black brown
    d = (lum[iris] / max(1e-3, lum[iris].mean()))[:, None]
    out[iris] = np.clip(np.array([0.16, 0.085, 0.05]) * d, 0, 1)
    # whites: a warm off-white everywhere else (the card behind the eyeballs included), veins kept faintly
    rest = ~iris & (lum > 0.25)
    out[rest] = np.clip(np.array([0.9, 0.86, 0.82]) * (0.85 + 0.15 * lum[rest] / max(1e-3, lum[rest].mean()))[:, None], 0, 1)
    Image.fromarray((out * 255).astype(np.uint8)).save(out_path)
    node.image = bpy.data.images.load(out_path)


def prune_flaps(ctx, obs, gentle=False):
    """Drop the membranes the relaxed shell border stretches between the inner arm and the side of the torso, under
    the armpit (flat, nearly horizontal faces that no garment has)."""
    obs = obs if isinstance(obs, list) else [obs]
    for ob in obs:
        if not ob or ob.type != 'MESH':
            continue
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bm.normal_update()
        shx = abs(ctx.sh.x)
        # half-width of the torso in 1 cm slices: anything further out that is not near the arm hangs in the gap
        tz = np.array([(c.z, abs(c.x)) for i, c in enumerate(ctx.co) if ctx.region[i] in (R['torso'], R['pelvis'])])
        z0 = tz[:, 0].min()
        hw = np.zeros(int((tz[:, 0].max() - z0) / 0.01) + 2)
        np.maximum.at(hw, ((tz[:, 0] - z0) / 0.01).astype(int), tz[:, 1])
        fc = np.array([tuple(f.calc_center_median()) for f in bm.faces], np.float32)
        fn = np.array([tuple(f.normal) for f in bm.faces], np.float32)
        ad = arm_dist_np(ctx, fc)
        k = np.clip(((fc[:, 2] - z0) / 0.01).astype(int), 0, len(hw) - 1)
        band = (fc[:, 2] < ctx.sh.z - 0.06) & (fc[:, 2] > ctx.hip.z)
        gap = band & (np.abs(fc[:, 0]) > hw[k] + 0.03) & (ad > 0.095)
        flat = band & (np.abs(fn[:, 2]) > 0.88) & (shx - 0.07 < np.abs(fc[:, 0])) & (np.abs(fc[:, 0]) < abs(ctx.el.x) + 0.06)
        faces = list(bm.faces)
        longe = np.array([max(e.calc_length() for e in f.edges) for f in faces]) > 0.035  # stretched across the gap
        mask = (gap | flat | (band & longe & (np.abs(fc[:, 0]) > hw[k] + 0.02))) if gentle else (gap | flat | (band & longe & (np.abs(fc[:, 0]) > hw[k] - 0.04)))
        kill = [faces[i] for i in np.nonzero(mask)[0]]
        if kill:
            log(f'  {ob.name}: pruned {len(kill)} underarm faces')
            bmesh.ops.delete(bm, geom=kill, context='FACES')
        # shards the pruning left behind: small loose islands out at the sides
        seen, shards = set(), []
        for f0 in bm.faces:
            if f0.index in seen or f0 in seen:
                continue
            isl, stack = [], [f0]
            seen.add(f0)
            while stack:
                f = stack.pop()
                isl.append(f)
                for e in f.edges:
                    for g in e.link_faces:
                        if g not in seen:
                            seen.add(g)
                            stack.append(g)
            if len(isl) < 60:
                c = sum((f.calc_center_median() for f in isl), Vector()) / len(isl)
                kk = int(np.clip((c.z - z0) / 0.01, 0, len(hw) - 1))
                if ctx.hip.z < c.z < ctx.sh.z - 0.04 and abs(c.x) > hw[kk] - 0.04:
                    shards += isl
        if shards and not gentle:
            log(f'  {ob.name}: removed {len(shards)} shard faces')
            bmesh.ops.delete(bm, geom=shards, context='FACES')
        bm.to_mesh(ob.data)
        bm.free()
    return obs if len(obs) > 1 else obs[0]


class Last:
    """Plan of a sneaker round one foot: heel->toe parameter t, centre line, half-width and upper height."""
    def __init__(self, ctx, side, female):
        fv = [c for i, c in enumerate(ctx.co) if ctx.region[i] == R['foot'] and c.x * side > 0]
        self.side = side
        self.z0 = min(c.z for c in fv) - 0.004
        self.heel = max(c.y for c in fv) + 0.012
        self.toe = min(c.y for c in fv) - 0.018
        self.L = self.heel - self.toe
        self.ax, self.tx = abs(ctx.an.x), abs(ctx.toe.x)
        self.W = max(abs(c.x - side * self.ax) for c in fv if abs(c.y - (self.heel - 0.7 * self.L)) < 0.02) + 0.014
        if female:
            self.W *= 0.94  # a slimmer sneaker silhouette
        self.top = ctx.an.z + (0.085 if female else (0.095 if os.environ.get('ABADDON_MALE_STUDY') == '1' else 0.07)) - self.z0  # high-top collar
        self.female = female

    def cx(self, t):
        return self.side * (self.ax + (self.tx - self.ax) * np.clip(t * 1.25, 0, 1))

    def w(self, t):
        t = np.asarray(t, np.float64)
        base = self.W * (0.74 + 0.26 * np.sin(np.pi / 2 * np.clip(t / 0.72, 0, 1)))
        heel = np.sqrt(np.clip(1 - ((0.14 - t) / 0.14) ** 2, 0.04, 1)) * (t < 0.14) + (t >= 0.14)
        toe = np.sqrt(np.clip(1 - ((t - 0.84) / 0.16) ** 2, 0.04, 1)) * (t > 0.84) + (t <= 0.84)
        return base * heel * toe

    def h(self, t):
        t = np.asarray(t, np.float64)
        hi = self.top
        k1 = np.clip((t - 0.3) / 0.2, 0, 1)
        k2 = np.clip((t - 0.5) / 0.3, 0, 1)
        k3 = np.clip((t - 0.8) / 0.2, 0, 1)
        h = hi + (0.105 - hi) * k1 * k1 * (3 - 2 * k1)
        h = h + (0.068 - 0.105) * k2
        h = h + (0.046 - 0.068) * k3
        return h

    def local(self, p):
        """t along the foot, height above the ground, lateral (outer +) as a fraction of the half-width."""
        t = np.clip((self.heel - p[:, 1]) / self.L, 0, 1)
        lat = (p[:, 0] - self.cx(t)) * self.side / np.maximum(1e-4, self.w(t))
        return t, p[:, 2] - self.z0, lat


def sneakers(ctx, female):
    """High-top sneakers modelled on a last (sole, upper, laces), weighted to the foot and toe bones. The colours are
    painted per texel from the shoe's own coordinates (sneaker_extra), not from face roles."""
    lasts = [Last(ctx, 1, female), Last(ctx, -1, female)]
    if ctx.collect is not None:
        for i, c in enumerate(ctx.co):
            if ctx.region[i] == R['foot'] or (ctx.region[i] == R['shin'] and c.z < ctx.an.z + 0.06):
                ctx.collect.add(i)

    def build(bm, rl):
        for Lt in lasts:
            nt, na = 34, 24
            ts = np.linspace(0.0, 1.0, nt) ** 1.0
            ts[0], ts[-1] = 0.004, 0.996
            rings = []
            for t in ts:
                cx, w, h = float(Lt.cx(t)), float(Lt.w(t)), float(Lt.h(t))
                y = Lt.heel - t * Lt.L
                ring = []
                for j in range(na):
                    a = j / na * 2 * math.pi
                    ca, sa = math.cos(a), math.sin(a)
                    e = 3.0 if sa > 0 else 7.0  # rounder over the top, boxy at the sole
                    x = cx + w * math.copysign(abs(ca) ** (2 / e), ca)
                    z = Lt.z0 + h * (0.5 + 0.5 * math.copysign(abs(sa) ** (2 / e), sa))
                    zz = z - Lt.z0
                    if zz < 0.032:  # the sole stands proud of the upper
                        x += (x - cx) / max(1e-4, w) * 0.004
                    if zz > h - 0.004 and t < 0.42:  # padded collar
                        x += (x - cx) / max(1e-4, w) * 0.003
                    ring.append(bm.verts.new((x, y, z)))
                rings.append(ring)
            faces = []
            for k in range(nt - 1):
                for j in range(na):
                    j2 = (j + 1) % na
                    faces.append(bm.faces.new((rings[k][j], rings[k][j2], rings[k + 1][j2], rings[k + 1][j])))
            faces.append(bm.faces.new(list(reversed(rings[0]))))
            faces.append(bm.faces.new(rings[-1]))
            for f in faces:
                f[rl] = LEATHER
            # laces: six flat bars across the tongue
            for k in range(6):
                t = 0.4 + k * 0.065
                cx, w, h = float(Lt.cx(t)), float(Lt.w(t)), float(Lt.h(t))
                M = trs(Vector((cx, Lt.heel - t * Lt.L, Lt.z0 + h + (0.002 if female or os.environ.get('ABADDON_MALE_STUDY') == '1' else -0.0005))), (w * (0.72 if female else 0.55), 0.0045 if female else 0.006, 0.0025), (0, 0, (0.20 if k % 2 else -0.20) if female or os.environ.get('ABADDON_MALE_STUDY') == '1' else 0))
                add_prim(bm, rl, 'cube', M, CLOTH)
            # tongue pull above the laces
            t = 0.36
            M = trs(Vector((float(Lt.cx(t)), Lt.heel - t * Lt.L - 0.004, Lt.z0 + float(Lt.h(t)) + 0.006)), (0.022, 0.006, 0.024), (-0.35, 0, 0))
            add_prim(bm, rl, 'cube', M, TRIM)

    def wfn(co):
        side = 'Left' if co.x > 0 else 'Right'
        Lt = lasts[0] if co.x > 0 else lasts[1]
        t = (Lt.heel - co.y) / Lt.L
        k = min(1.0, max(0.0, (t - 0.62) / 0.2))
        return [(side + 'Foot', 1 - k), (side + 'ToeBase', k)] if k > 0 else [(side + 'Foot', 1.0)]

    ob = rigid(ctx, 'duo_shoes', build, wfn)
    sneakers.lasts = lasts
    return ob


def sneaker_extra(ctx, who):
    W_, K_, P_ = (np.array(c, np.float32) ** 2.2 for c in ((0.93, 0.93, 0.94), (0.035, 0.035, 0.04), (0.48, 0.2, 0.94)))

    def f(A, col, rough, metal, hgt):
        p, n, role = A['co'], A['no'], A['_role']
        up = role == LEATHER
        for Lt in sneakers.lasts:
            m = up & (np.sign(p[:, 0]) == Lt.side)
            if not m.any():
                continue
            t, v, lat = Lt.local(p[m])
            h = Lt.h(t)
            c = np.repeat(W_[None], m.sum(), 0)
            r = np.full(m.sum(), 0.42, np.float32)
            fem = who == 'female'
            heel = t < 0.27
            collar = (v > h - 0.03) & (t < 0.45)
            eyestay = (np.abs(lat) < 0.55) & (n[m][:, 2] > 0.35) & (t > 0.3) & (t < 0.8)
            mud = (t > 0.6) & (v < 0.052) & (v > 0.03)
            u = (t - 0.5) / 0.19
            vv = (v - 0.04) / 0.07
            chev = (np.abs(lat) > 0.6) & (np.abs(u) < 1) & (np.abs(vv - 0.12 - 0.72 * np.abs(u)) < 0.17) & (v > 0.035)
            c[heel | eyestay | mud] = K_
            c[collar] = P_ if fem else K_
            c[chev] = P_ if fem else K_
            # sole: white midsole, outsole (black / purple) with a tread
            mid = v < 0.032
            c[mid] = W_
            r[mid] = 0.65
            outs = v < 0.009
            c[outs] = P_ if fem else K_
            r[outs] = 0.85
            # swoosh-free tongue mark: a small chevron near the collar front (painted on the tongue pull, below)
            col[m] = c
            rough[m] = r
            hgt[m] += np.where(mid, 0.0003 * np.sin(v / 0.0025), 0.00025 * _noise3(p[m], 0.003, 4.0))
        # Her bright laces sit over the dark tongue; keep the male's existing colour unchanged.
        if who == 'female' or (who == 'male' and os.environ.get('ABADDON_MALE_STUDY') == '1'):
            col[role == CLOTH] = W_
        # the tongue pull: purple (hers) or white (his)
        tp = role == TRIM
        col[tp] = P_ if who == 'female' else W_
    return f


def arm_s_np(ctx, p):
    """outfits._arm_s for many points: 0 shoulder joint, 1 elbow, 2 wrist."""
    sgn = np.where(p[:, 0] > 0, 1.0, -1.0)
    q = p.copy()
    q[:, 0] *= sgn  # mirror to the +x arm
    sh, el, wr = (np.array([abs(v.x), v.y, v.z], np.float32) for v in (ctx.sh, ctx.el, ctx.wr))
    a = el - sh
    s1 = (q - sh) @ a / (a @ a)
    b = wr - el
    s2 = 1 + (q - el) @ b / (b @ b)
    return np.where(s1 <= 1, s1, s2)


def arm_dist_np(ctx, p):
    """Distance from each point to the arm's bone chain (shoulder-elbow-wrist), mirrored to the +x arm."""
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    sh, el, wr = (np.array([abs(v.x), v.y, v.z], np.float32) for v in (ctx.sh, ctx.el, ctx.wr))

    def seg(a, b):
        ab = b - a
        t = np.clip((q - a) @ ab / (ab @ ab), 0, 1)
        return np.linalg.norm(q - (a + t[:, None] * ab), axis=1)
    return np.minimum(seg(sh, el), seg(el, wr))


def leg_angle_np(ctx, p):
    """outfits._leg_angle for many points (degrees: 0 out to the side, 90 forward)."""
    side = np.where(p[:, 0] > 0, 1.0, -1.0)
    q = p.copy()
    q[:, 0] *= side
    up, kn, an = (np.array([abs(v.x), v.y, v.z], np.float32) for v in (ctx.up, ctx.kn, ctx.an))
    hi = q[:, 2] > kn[2]
    a = np.where(hi[:, None], kn, an)
    b = np.where(hi[:, None], up, kn)
    t = np.clip((q[:, 2] - a[:, 2]) / np.maximum(1e-4, b[:, 2] - a[:, 2]), 0, 1)
    ctr = a + (b - a) * t[:, None]
    return np.degrees(np.arctan2(-(q[:, 1] - ctr[:, 1]), q[:, 0] - ctr[:, 0]))


def pants_extra(ctx, who):
    """The leg stripe (his white side stripe, her purple strap) per texel: its edges stay straight."""
    pal = PALETTE[who]
    lin = lambda r: np.array([x ** 2.2 for x in _c(pal[r][0])], np.float32)
    top = ctx.hip.z + (0.13 if who == 'female' else 0.07)
    cuff0 = ctx.an.z + 0.035

    def f(A, col, rough, metal, hgt):
        p, role = A['co'], A['_role']
        legs = np.isin(role, (TRIM, ACCENT, CLOTH2))  # the leg shell (not the waistband, cuffs, pockets)
        a = leg_angle_np(ctx, p)
        zp = ctx.kn.z + 0.2
        if who == 'female':
            # the sheet's strap: from the belt at the front of the hip, diagonally down to the top of the cargo pocket
            z1, z0 = top - 0.05, zp + 0.1
            k = np.clip((p[:, 2] - z0) / (z1 - z0), 0, 1)
            centre = 8 + 70 * k
            stripe = (np.abs(a - centre) < 7.5) & (p[:, 2] > z0 - 0.01) & (p[:, 2] < z1)
            sc = lin(ACCENT)
        else:
            stripe = (np.abs(a - 12) < 9) & (p[:, 2] > ctx.an.z + 0.16) & (p[:, 2] < ctx.up.z - 0.02)
            sc = lin(TRIM)
        g = (0.94 + 0.12 * _noise3(p, 0.02, 7.0))[:, None]
        # the cargo pockets (outer thigh) keep their own trims
        pocket = (np.abs(a) < 35) & (np.abs(p[:, 2] - zp) < 0.11)
        base = legs & ~stripe & np.isin(role, (TRIM, ACCENT)) & ~pocket
        col[base] = lin(CLOTH2) * g[base]
        m = legs & stripe & (p[:, 2] > cuff0 + 0.06) & ~(pocket & ~np.isin(role, (TRIM, ACCENT, CLOTH2)))
        col[m] = sc * g[m]
        if who == 'female':
            # Preserve the piping and small tab on the separate, front-facing cargo pockets.
            pocket_trim = (role == ACCENT) & (np.abs(p[:, 2] - zp) < 0.09) & (p[:, 1] < -0.13)
            col[pocket_trim] = lin(ACCENT) * g[pocket_trim]
    return f


def sleeve_bands(ctx, who, A, col):
    """The sleeve's colour bands evaluated per texel (the shell's faces are coarse, so per-face roles step along the
    band edges)."""
    p = A['co']
    role = A['_role']
    pal = PALETTE[who]
    lin = lambda r: np.array([x ** 2.2 for x in _c(pal[r][0])], np.float32)
    s = arm_s_np(ctx, p)
    sleeve = (np.abs(p[:, 0]) > abs(ctx.sh.x) - 0.01) & np.isin(role, (SUIT, TRIM, ACCENT, DARK)) & (s > 0.02)
    sleeve &= arm_dist_np(ctx, p) < 0.09  # the side of the torso under the arm is not sleeve
    # band colours the coarse faces carried onto the torso side, off the sleeve: back to the jacket colour
    stray = ~sleeve & (np.abs(p[:, 0]) > abs(ctx.sh.x) - 0.01) & np.isin(role, (TRIM, ACCENT))
    col[stray] = lin(SUIT) * (0.94 + 0.12 * _noise3(p[stray], 0.02, 3.0))[:, None]
    if who == 'female':
        bands = [(0.02, 0.9, TRIM), (0.9, 1.22, ACCENT), (1.22, 1.72, SUIT), (1.72, 9, DARK)]
    else:
        bands = [(0.02, 1.08, SUIT), (1.08, 1.22, TRIM), (1.22, 1.72, SUIT), (1.72, 9, DARK)]
    g = 0.94 + 0.12 * _noise3(p, 0.02, 3.0)
    for lo, hi, r in bands:
        m = sleeve & (s >= lo) & (s < hi)
        col[m] = lin(r) * g[m, None]


def covered_by(ob_cover, dark=0.018):
    """Texels of a garment that another garment covers (a ray out along the normal hits it within 5 cm) are painted
    near black: they are never seen, except through small gaps in the outer garment, where white would show."""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector as V
    bvh = BVHTree.FromObject(ob_cover, bpy.context.evaluated_depsgraph_get())

    def f(A, col, rough, metal, hgt):
        p, n = A['co'], A['no']
        hit = np.zeros(len(p), bool)
        for i in range(len(p)):
            d = V(n[i])
            o = V(p[i]) + d * 0.0015
            if bvh.ray_cast(o, d, 0.05)[0] is not None:
                hit[i] = True
        # the outer garment has small holes (pruned flaps at the hem): rays slip through them. Everything outside the
        # front opening (measured where the cover is solid, on the chest) and the whole back count as covered too.
        front = (n[:, 1] < -0.6) & ~hit
        if front.sum() > 50:
            xo = np.percentile(np.abs(p[front, 0]), 95) + 0.01
            hit |= (np.abs(p[:, 0]) > xo) | (n[:, 1] > 0.2)
        col[hit] = dark
        log(f'  {hit.mean() * 100:.0f}% of texels under {ob_cover.name}')
    return f


def jacket_extra(ctx, who):
    """Shoulder patch (his: a white patch on the right upper arm; hers: a black patch with the white mark on the white
    sleeve), and a slightly lighter, worn look on the creases."""
    sh = ctx.sh
    c = np.array([-(abs(sh.x) + 0.07), sh.y, sh.z - 0.03], np.float32)  # right upper arm, outer side, near the top

    def f(A, col, rough, metal, hgt):
        p, n = A['co'], A['no']
        sleeve_bands(ctx, who, A, col)
        if who == 'male':
            # his jacket body is plain black down to a black rib hem (the sheet): the coarse faces left blocks of the
            # sleeve's white trim on the front hem, so the body is cleaned per texel and the hem band drawn straight
            pal = PALETTE[who]
            lin = lambda r: np.array([x ** 2.2 for x in _c(pal[r][0])], np.float32)
            role = A['_role']
            torso = (np.abs(p[:, 0]) < abs(sh.x) - 0.01) | (arm_dist_np(ctx, p) > 0.1)
            if torso.any():
                zmin = np.percentile(p[torso, 2], 1)
                g = (0.94 + 0.12 * _noise3(p, 0.02, 3.0))[:, None]
                stray = torso & np.isin(role, (TRIM, ACCENT)) & (p[:, 2] < ctx.spine1.z)
                col[stray] = (lin(SUIT) * g)[stray]
                hem = torso & (p[:, 2] < zmin + 0.045)
                col[hem] = (lin(DARK) * g)[hem]
                hgt[hem] += fabric_height('rib', p[hem], ctx)
        crease = np.clip(_noise3(p, 0.03, 9.0) - 0.55, 0, 1) * 0.6
        col *= (1 + crease)[:, None]
        d = p - c
        side = n[:, 0] < -0.2  # outer face of the right arm
        box = (np.abs(d[:, 0]) < 0.045) & (np.abs(d[:, 1]) < 0.035) & (np.abs(d[:, 2] - 0.03) < 0.06) & side
        if who == 'male':
            col[box] = np.array([0.82, 0.82, 0.84]) ** 2.2
            hgt[box] += 0.0006
        else:
            col[box] = np.array([0.03, 0.03, 0.035])
            hgt[box] += 0.0006
            v = decal(p, c + np.array([0, 0, 0.0], np.float32), (0, -1, 0), (0, 0, 1), 0.03) * box
            col[:] = col * (1 - v[:, None]) + (np.array([0.85, 0.85, 0.88]) ** 2.2) * v[:, None]
    return f


def hair_extra(ctx, who):
    def f(A, col, rough, metal, hgt):
        p = A['co']
        sheen = _noise3(p, 0.003, 2.0)
        col *= (0.75 + 0.5 * sheen)[:, None]
        rough[:] = (0.83 + 0.12 * (1 - sheen)) if who == 'male' and os.environ.get('ABADDON_MALE_STUDY') == '1' else 0.55 + 0.15 * (1 - sheen)
    return f
