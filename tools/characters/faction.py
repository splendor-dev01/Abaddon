"""ABADDON's two faction characters, after the owner's "Choose your side" key art (December 2026; described in
docs/CHARACTERS.md, "Hero and Destroyer"). Original geometry generated in Blender from the body itself, like the rest
of outfits.py: shells copied from the body surface (they deform with the body's own skin weights) and modelled parts
bound to bones.

Hero (Team Save the World): a black hooded tactical jacket with blue panels and a white front panel, white-and-blue
shoulder plates, white rolled cuffs, black gloves with blue knuckle plates, a black belt with a blue pouch, black cargo
trousers with blue thigh pockets and straps, knee pads, blue high-top sneakers with glowing soles, a short fade.
The glowing globe on the chest is the faction insignia (a texture on the Emblem bone, drawn by the game).

Destroyer (Team Destroy the World): a black cropped jacket with a high collar, red shoulder plates and red forearm
sleeves, a black crop top, a lower-face mask, black cargo trousers with red slash stripes, a belt with a long hanging
strap, a thigh strap and pouch, black gloves with red backs, combat boots with red soles, long braids in a very high
ponytail with red strands.

Material roles are the palette roles of outfits.py; the game's heroLook / destroyerLook (src/characters/skins.ts) give
them their colours. Here they mean:
  SUIT black jacket fabric   ARMOR faction panels and plates   ACCENT faction piping, linings, stripes
  TRIM white (hero) / dark red (destroyer)   GLOW lit parts   CLOTH metal hardware (buckles, zips, rings)
  CLOTH2 cargo trousers   LEATHER gloves, belts, straps, boot uppers   HAIR hair   DARK rubber, ribbing, soles
"""
import math
from mathutils import Vector
from outfits import (SUIT, ARMOR, ACCENT, TRIM, GLOW, CLOTH, CLOTH2, LEATHER, HAIR, DARK, R,
                     shell as _shell, rigid, add_prim, trs, aim, mirror, where, piece, _verts, _mid_y, _arm_s, _arm_cuts,
                     _leg_cuts, _leg_angle, _strap, _sstep, _vnoise, _hash3, street_hair_male, street_hair_female)

METAL = CLOTH


def shell(*a, **k):
    """outfits.shell, with face roles taken where the faces lie on the body: panel borders then follow the cut planes
    exactly (the push out along the normals would shift them off)."""
    k.setdefault('role_at_rest', True)
    return _shell(*a, **k)
DECIMATE_JACKET = 0.5


def _side_bone(co, left, right):
    return left if co.x > 0 else right


def _ring_y(ctx, regions, z, x=None, dz=0.02, dx=0.03, front=True):
    vv = _verts(ctx, regions, lambda c: abs(c.z - z) < dz and (x is None or abs(c.x - x) < dx))
    if not vv:
        return ctx.chest_y if front else ctx.back_y
    return min(c.y for c in vv) if front else max(c.y for c in vv)


# ---------------------------------------------------------------- shared parts
def jacket(ctx, name, hem, sleeve_end, role, off_extra=None, open_gap=None, crop=False, arm_bands=(0.12, 0.9), extra_cuts=(), bust_wrap=False):
    """Jacket shell over torso and arms. role(c, n, s, torso, front) gives the role of each face. open_gap(z) -> half
    width of an open front (None: closed)."""
    mid = _mid_y(ctx)
    tv = _verts(ctx, ['torso'], lambda c: c.y < mid)
    bust = min(tv, key=lambda c: c.y)

    def pred(i):
        r, c = ctx.region[i], ctx.co[i]
        if r not in (R['torso'], R['upperarm'], R['forearm'], R['pelvis']):
            return False
        if r in (R['upperarm'], R['forearm']) and abs(c.x) > abs(ctx.sh.x) - 0.005:
            return _arm_s(ctx, c) < sleeve_end
        if c.z < hem:
            return False
        if open_gap and c.y < mid and abs(c.x) < open_gap(c.z):
            return False
        return True

    def off(co):
        o = 0.02 + 0.004 * _vnoise(co, 0.08)
        if not crop and co.y < mid and hem < co.z < bust.z and abs(co.x) < abs(ctx.sh.x) - 0.02:
            o += max(0.0, co.y - (bust.y + 0.005)) * 0.45  # falls from the chest
        if bust_wrap and co.y < mid and abs(co.x) < abs(ctx.sh.x) - 0.02:
            # stretched across the bust like a real fitted jacket: pushed out to a smooth surface just in front of it
            w = (1 - _sstep(0.07, 0.15, abs(co.x))) * (1 - _sstep(0.06, 0.14, abs(co.z - bust.z)))
            if w > 0 and co.y > bust.y - 0.008:
                o += (co.y - (bust.y - 0.008)) * w * 0.95
        if abs(co.x) > abs(ctx.el.x) - 0.02:
            d = (co - ctx.el).length if co.x > 0 else (co - mirror(ctx.el)).length
            o += 0.005 * (0.5 + 0.5 * math.sin(d * 110 + _vnoise(co, 0.04) * 3))  # bunched sleeve
        if off_extra:
            o += off_extra(co)
        return o

    def rf(c, n):
        torso = abs(c.x) < abs(ctx.sh.x) - 0.01
        return role(c, n, _arm_s(ctx, c), torso, c.y < mid)

    seam = abs(ctx.sh.x) - 0.01
    cuts = (_arm_cuts(ctx, list(arm_bands)) + [(Vector((0, 0, hem + 0.04)), Vector((0, 0, 1)))] + list(extra_cuts)
            + [(Vector((seam, 0, 0)), Vector((1, 0, 0))), (Vector((-seam, 0, 0)), Vector((1, 0, 0)))])
    return shell(ctx, name, pred, off, rf, decimate=DECIMATE_JACKET, rim=0.004, rim_role=DARK, subdiv=1, cuts=cuts, lift=(1.2, 1.08),
                 **({'smooth': 12} if bust_wrap else {}))


def collar(ctx, name, height, role_out, role_in, flare=1.1, back_hood=False, hood_role=None, open_front=False):
    """Stand-up collar around the neck (a short tube widening at the top), optionally with a hood folded on the back."""
    nv = _verts(ctx, ['neck'])
    nyb, nyf = max(c.y for c in nv), min(c.y for c in nv)
    nx = max(abs(c.x) for c in nv)
    ncy = (nyb + nyf) / 2
    nz = ctx.neck.z

    def build(bm, rl):
        z0 = nz - 0.06
        add_prim(bm, rl, 'cyl', trs(Vector((0, ncy + 0.004, z0 + height / 2)), (nx + 0.028, (nyb - nyf) / 2 + 0.03, height)),
                 lambda f: role_out if (f.normal.x * f.calc_center_median().x + f.normal.y * (f.calc_center_median().y - ncy)) > 0 else role_in,
                 u=22, r2=flare, caps=False)
        if open_front:  # a standing collar open at the front (it frames the neck instead of closing round it)
            import bmesh
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().y < ncy - 0.012], context='FACES')
        if back_hood:
            hr = hood_role if hood_role is not None else role_in
            add_prim(bm, rl, 'sphere', trs(Vector((0, nyb + 0.035, nz - 0.1)), (0.12, 0.04, 0.09), (0.45, 0, 0)), role_out, u=18, v=10)
            add_prim(bm, rl, 'sphere', trs(Vector((0, nyb + 0.03, nz - 0.045)), (0.105, 0.035, 0.05), (0.25, 0, 0)), hr, u=16, v=8)

    def w(co):
        return [('Neck', 0.4), ('Spine1', 0.6)] if co.z > nz - 0.03 else [('Spine1', 1.0)]

    return rigid(ctx, name, build, w)


def shoulder_plates(ctx, name, base, edge, band=None, band_s=0.42, radius=0.1, off=0.03, lines=()):
    """Moulded plates over both shoulders: the shoulder surface itself, pushed out over the jacket, with a thick edge of
    `edge`. With `band`, the part of the plate down the arm (past arm position band_s) is that colour; `lines` are arm
    positions where a thin `edge` line separates segments (layered plates)."""
    def pred(i):
        r, c = ctx.region[i], ctx.co[i]
        if r not in (R['upperarm'], R['torso']):
            return False
        sh = ctx.sh if c.x > 0 else mirror(ctx.sh)
        d = c - sh
        if c.z < sh.z - 0.02:
            return False  # the top of the shoulder only, not the armpit
        return d.length < radius and abs(c.x) > abs(ctx.sh.x) * 0.6

    def role(c, n):
        s_ = _arm_s(ctx, c)
        for l in lines:
            if abs(s_ - l) < 0.025:
                return edge
        if band is not None and s_ > band_s:
            return band
        return base

    cuts = _arm_cuts(ctx, [band_s] if band is not None else []) + _arm_cuts(ctx, [l + d for l in lines for d in (-0.025, 0.025)])
    return shell(ctx, name, pred, off, role, decimate=0.6, rim=0.02, rim_role=edge, relax=12, subdiv=1, cuts=cuts, lift=(1.0, 1.0))


def gloves(ctx, name, base, plate, cuff_s=1.62):
    """Full tactical gloves with a short gauntlet up the forearm and a `plate` coloured strap round the wrist."""
    def pred(i):
        r, c = ctx.region[i], ctx.co[i]
        if r == R['hand']:
            return True
        return r == R['forearm'] and _arm_s(ctx, c) > cuff_s

    a0, a1 = cuff_s + 0.07, min(1.95, cuff_s + 0.2)

    def role(c, n):
        if ctx.region and abs(c.x) < abs(ctx.wr.x) + 0.005 and a0 < _arm_s(ctx, c) < a1:
            return plate
        return base

    return shell(ctx, name, pred, 0.0045, role, decimate=0.6, rim=0.003, rim_role=base, cuts=_arm_cuts(ctx, [a0, a1]))


def cargo_pants(ctx, name, top, role, cuff_z):
    return cargo_pants_cut(ctx, name, top, role, cuff_z, [])


def cargo_pants_cut(ctx, name, top, role, cuff_z, extra_cuts):
    """Cargo trousers from `top` down to `cuff_z` (tucked into the shoes). role(c, n, a) with a = leg angle."""
    def pred(i):
        r, c = ctx.region[i], ctx.co[i]
        return r in (R['pelvis'], R['thigh'], R['shin']) and cuff_z < c.z < top

    def off(co):
        o = 0.024 if co.z > ctx.kn.z - 0.05 else 0.014 + 0.012 * _sstep(cuff_z + 0.04, cuff_z + 0.2, co.z)
        if cuff_z + 0.03 < co.z < cuff_z + 0.24:  # stacked folds above the shoe
            o += 0.009 * (0.5 + 0.5 * math.sin(co.z * 100 + _vnoise(co, 0.05) * 5))
        if ctx.kn.z - 0.02 < co.z < ctx.kn.z + 0.08:  # creases behind the knee
            o += 0.004 * _vnoise(co, 0.02)
        o += 0.005 * (_vnoise(co, 0.1) - 0.5)
        if co.z > top - 0.05:
            o = 0.011  # waistband
        return o

    def rf(c, n):
        return role(c, n, _leg_angle(ctx, c))

    cuts = [(Vector((0, 0, top - 0.045)), Vector((0, 0, 1)))] + list(extra_cuts)
    return shell(ctx, name, pred, off, rf, decimate=0.5, rim=0.004, rim_role=DARK, subdiv=1, cuts=cuts, lift=(1.25, 1.1))


def thigh_pockets(ctx, name, body_role, flap_role, z=None, strap_role=None, size=1.0, angle=28):
    """Cargo pockets on both thighs at leg angle `angle` (0 = straight out to the side, 90 = front), with a snap, and
    optionally a strap round the thigh above them."""
    zp = ctx.kn.z + 0.2 if z is None else z

    def build(bm, rl):
        for s in (1, -1):
            band = _verts(ctx, ['thigh'], lambda c: abs(c.z - zp) < 0.015 and c.x * s > 0)
            cx = sum(c.x for c in band) / len(band)
            cy = sum(c.y for c in band) / len(band)
            spot = [c for c in band if abs(_leg_angle(ctx, c) - angle) < 14] or band
            px = sum(c.x for c in spot) / len(spot)
            py = sum(c.y for c in spot) / len(spot)
            out = Vector((px - cx, py - cy, 0)).normalized()
            rot = (0, 0, math.atan2(out.y, out.x))  # local +X points out of the leg
            base = Vector((px, py, zp)) + out * 0.03
            add_prim(bm, rl, 'cube', trs(base, (0.035, 0.12 * size, 0.16 * size), rot), body_role, bevel=0.012)
            add_prim(bm, rl, 'cube', trs(base + out * 0.008 + Vector((0, 0, 0.065 * size)), (0.026, 0.13 * size, 0.05 * size), rot), flap_role, bevel=0.007)
            add_prim(bm, rl, 'cube', trs(base + out * 0.022 + Vector((0, 0, 0.05 * size)), (0.006, 0.02, 0.016), rot), METAL)
            if strap_role is not None:
                zs = zp + 0.12 * size
                ring = _verts(ctx, ['thigh'], lambda c: abs(c.z - zs) < 0.012 and c.x * s > 0)
                if ring:
                    rx0 = sum(c.x for c in ring) / len(ring)
                    ry0 = sum(c.y for c in ring) / len(ring)
                    rx = max(abs(c.x - rx0) for c in ring) + 0.03
                    ry = max(abs(c.y - ry0) for c in ring) + 0.03
                    add_prim(bm, rl, 'cyl', trs(Vector((rx0, ry0, zs)), (rx, ry, 0.03)), strap_role, u=22, caps=False)

    return rigid(ctx, name, build, lambda co: [(_side_bone(co, 'LeftUpLeg', 'RightUpLeg'), 1.0)])


def belt(ctx, name, zb, role, buckle_role=METAL, h=0.045):
    b = shell(ctx, name, where(ctx, 'pelvis', 'torso', 'thigh', zmin=zb - h / 2, zmax=zb + h / 2), 0.03,
              lambda c, n: role, decimate=0.6, rim=0.014, rim_role=role)
    fy = min(c.y for c in _verts(ctx, ['pelvis', 'torso'], lambda c: abs(c.z - zb) < 0.02 and abs(c.x) < 0.03))

    def buckle(bm, rl):
        add_prim(bm, rl, 'cube', trs(Vector((0, fy - 0.034, zb)), (0.065, 0.01, 0.048)), buckle_role, bevel=0.004)
        add_prim(bm, rl, 'cube', trs(Vector((0, fy - 0.04, zb)), (0.042, 0.004, 0.026)), role)

    return [b, rigid(ctx, name + '_buckle', buckle, lambda co: [('Hips', 1.0)])]


def hip_pouch(ctx, name, zb, x, role, flap):
    """Pouch hanging from the belt at side x (m)."""
    s = 1 if x > 0 else -1
    yy = _ring_y(ctx, ['pelvis', 'thigh'], zb - 0.06, x, front=True)

    def build(bm, rl):
        c = Vector((x, yy - 0.03, zb - 0.07))
        add_prim(bm, rl, 'cube', trs(c, (0.085, 0.05, 0.1)), role, bevel=0.012)
        add_prim(bm, rl, 'cube', trs(c + Vector((0, -0.006, 0.035)), (0.09, 0.046, 0.035)), flap, bevel=0.008)
        add_prim(bm, rl, 'cube', trs(c + Vector((0, -0.03, 0.03)), (0.014, 0.004, 0.012)), METAL)

    return rigid(ctx, name, build, lambda co: [('Hips', 0.6), (_side_bone(co, 'LeftUpLeg', 'RightUpLeg'), 0.4)])


def high_tops(ctx, name, upper, panel, sole, laces, top_extra=0.08, boot=False):
    """High-top sneakers (or combat boots with boot=True) as a shell over the foot and ankle."""
    top = ctx.an.z + top_extra
    fv = _verts(ctx, ['foot'])
    heel_y, toe_y = max(c.y for c in fv), min(c.y for c in fv)
    L = heel_y - toe_y

    def cx(c):
        s = 1 if c.x > 0 else -1
        t = (heel_y - c.y) / L
        return s * (abs(ctx.an.x) + (abs(ctx.toe.x) - abs(ctx.an.x)) * min(1.0, t * 1.3))

    def pred(i):
        r, c = ctx.region[i], ctx.co[i]
        return r == R['foot'] or (r == R['shin'] and c.z < top)

    def off(co):
        t = (heel_y - co.y) / L
        o = 0.014 + 0.008 * _sstep(0.6, 0.9, t)
        if boot and co.z > ctx.an.z:
            o += 0.004
        return 0.005 if co.z < 0.012 else o

    def role(c, n):
        t = (heel_y - c.y) / L
        if c.z < 0.018:
            return sole
        if c.z < (0.034 if boot else 0.04):
            return DARK if boot else panel  # rubber rand / white-blue midsole
        if c.z > top - 0.022:
            return DARK  # padded collar
        dx = c.x - cx(c)
        if n.z > 0.3 and (0.4 if not boot else 0.3) < t < 0.8 and abs(dx) < 0.022:
            return laces
        if boot and c.z > ctx.an.z + 0.02 and abs(n.y) > 0.6 and n.y < 0 and abs(dx) < 0.026:
            return laces  # laces run up the boot shaft
        if not boot and (t > 0.8 or t < 0.2):
            return panel  # toe box and heel counter
        if not boot and abs(n.x) > 0.45 and 0.25 < t < 0.75 and c.z < ctx.an.z - 0.005:
            return panel  # side panel
        if boot and t > 0.86:
            return panel  # toe cap
        return upper

    return shell(ctx, name, pred, off, role, decimate=0.6, rim=0.006, rim_role=DARK, subdiv=1, lift=(1.3, 1.1))


def knee_pads(ctx, name, base, plate, accent):
    kn = ctx.kn

    def build(bm, rl):
        for s in (1, -1):
            ring = _verts(ctx, ['thigh', 'shin'], lambda c: abs(c.z - kn.z) < 0.02 and c.x * s > 0)
            fy = min(c.y for c in ring)
            c = Vector((kn.x * s, fy - 0.03, kn.z + 0.005))
            add_prim(bm, rl, 'sphere', trs(c + Vector((0, 0.012, 0)), (0.062, 0.03, 0.082)), base, u=14, v=10)
            add_prim(bm, rl, 'cube', trs(c + Vector((0, -0.016, 0.006)), (0.07, 0.016, 0.085), (0.1, 0, 0)), plate, bevel=0.012)
            add_prim(bm, rl, 'cube', trs(c + Vector((s * 0.03, -0.012, -0.028)), (0.014, 0.012, 0.05), (0.1, 0, -0.5 * s)), accent, bevel=0.004)
            # elastic straps round the back of the knee
            for dz in (0.05, -0.045):
                rr = _verts(ctx, ['thigh', 'shin'], lambda q: abs(q.z - (kn.z + dz)) < 0.012 and q.x * s > 0)
                if rr:
                    cx = sum(q.x for q in rr) / len(rr)
                    cy = sum(q.y for q in rr) / len(rr)
                    rx = max(abs(q.x - cx) for q in rr) + 0.012
                    ry = max(abs(q.y - cy) for q in rr) + 0.012
                    add_prim(bm, rl, 'cyl', trs(Vector((cx, cy, kn.z + dz)), (rx, ry, 0.022)), base, u=18, caps=False)

    def w(co):
        leg = _side_bone(co, 'LeftLeg', 'RightLeg')
        up = _side_bone(co, 'LeftUpLeg', 'RightUpLeg')
        t = _sstep(kn.z - 0.03, kn.z + 0.06, co.z)
        return [(leg, 1 - t * 0.6), (up, t * 0.6)]

    return rigid(ctx, name, build, w)


def chest_harness(ctx, name, role, z_top_side=1, buckle=METAL, bridge=False):
    """A diagonal strap from one shoulder to the opposite hip, front and back, with a quick-release buckle."""
    s = z_top_side
    sv = _verts(ctx, ['torso'], lambda c: abs(c.x - s * abs(ctx.sh.x) * 0.55) < 0.02)
    sh_top = max(c.z for c in sv) + 0.022

    def fy(x, z):
        y = _ring_y(ctx, ['torso', 'pelvis'], z, x, 0.025, 0.025, True) - 0.032
        if bridge:  # over a bust the strap bridges across the front, like the jacket under it
            y = min([y] + [_ring_y(ctx, ['torso'], z, xx, 0.025, 0.025, True) - 0.04 for xx in (-0.1, -0.05, 0.05, 0.1)])
        return y

    def by(x, z):
        return _ring_y(ctx, ['torso', 'pelvis'], z, x, 0.025, 0.025, False) + 0.03

    def build(bm, rl):
        xs = s * abs(ctx.sh.x) * 0.55
        zs = [ctx.spine1.z + 0.12, ctx.spine1.z - 0.02, ctx.waist + 0.12, ctx.waist + 0.02]
        xf = [s * 0.08, -s * 0.0, -s * 0.09, -s * 0.15]
        front = [Vector((xs, _mid_y(ctx) - 0.02, sh_top))] + [Vector((x, fy(x, z), z)) for x, z in zip(xf, zs)]
        back = [Vector((xs, _mid_y(ctx) + 0.03, sh_top - 0.005))] + [Vector((x, by(x, z), z)) for x, z in zip(xf, zs)]
        for pts, outy in ((front, -1), (back, 1)):
            for a, b in zip(pts, pts[1:]):
                out = Vector((0, outy, 0.0)) if a.z < sh_top - 0.03 else Vector((0, outy * 0.4, 1)).normalized()
                _strap(bm, rl, a, b, out, 0.042, 0.008, role)
        _strap(bm, rl, front[0], back[0], Vector((0, 0, 1)), 0.042, 0.008, role)
        m = front[2]
        add_prim(bm, rl, 'cube', trs(m + Vector((0, -0.008, 0)), (0.05, 0.012, 0.04)), buckle, bevel=0.004)

    return rigid(ctx, name, build, lambda co: [('Spine1', 0.7), ('Spine', 0.3)] if co.z > ctx.waist + 0.06 else [('Spine', 0.7), ('Hips', 0.3)])


# ---------------------------------------------------------------- Hero
def hero_outfit(ctx, female=False):
    p = 'hero_'
    pants_top = ctx.hip.z + 0.09
    zb = pants_top - 0.035
    hem = zb + 0.035
    zip_x = 0.012
    shx = abs(ctx.sh.x)
    # the white front panel (character's left chest) widens from the collar to the hem: its outer edge is a straight
    # line in the x-z plane, from (x0, z0) to (x1, z1)
    x0, z0, x1, z1 = zip_x + 0.075, ctx.neck.z - 0.05, zip_x + 0.125, hem
    ex = lambda z: x0 + (x1 - x0) * (z - z0) / (z1 - z0)
    en = Vector((z1 - z0, 0, -(x1 - x0))).normalized()  # normal of the edge plane
    pipe = 0.012
    yoke_z = ctx.spine1.z + 0.06
    sp_x, sp_z = shx * 0.74, ctx.spine1.z - 0.03

    def role(c, n, s, torso, front):
        ax = abs(c.x)
        if torso:
            if c.z < hem + 0.04:
                return DARK  # ribbed hem
            if front:
                if abs(c.x - zip_x) < 0.007:
                    return METAL  # zip
                if zip_x + 0.007 <= c.x and c.x < ex(c.z):
                    return TRIM  # white front panel
                if ex(c.z) <= c.x < ex(c.z) + pipe:
                    return ACCENT  # blue piping
            elif c.z > yoke_z:
                return ARMOR  # blue yoke across the back
            return SUIT
        # sleeves: blue upper sleeve, a light-blue band, black to the elbow and forearm, thick white rolled cuff
        if s > 1.3:
            return TRIM
        if 0.12 < s < 0.62:
            return ARMOR
        if 0.62 <= s < 0.68:
            return ACCENT
        return SUIT

    cuts = [(Vector((zip_x - 0.007, 0, 0)), Vector((1, 0, 0))), (Vector((zip_x + 0.007, 0, 0)), Vector((1, 0, 0))),
            (Vector((x0, 0, z0)), en), (Vector((x0 + pipe, 0, z0)), en),
            (Vector((sp_x, 0, 0)), Vector((1, 0, 0))), (Vector((-sp_x, 0, 0)), Vector((1, 0, 0))),
            (Vector((0, 0, sp_z)), Vector((0, 0, 1))), (Vector((0, 0, yoke_z)), Vector((0, 0, 1)))]

    def cuff_bulk(co):
        return 0.012 if (abs(co.x) > shx and _arm_s(ctx, co) > 1.3) else 0.0

    def outfit():
        parts = [jacket(ctx, p + 'jacket', hem, 1.48, role, off_extra=cuff_bulk, arm_bands=(0.12, 0.62, 0.68, 1.3),
                        extra_cuts=cuts, bust_wrap=female)]
        parts.append(collar(ctx, p + 'collar', 0.075, SUIT, ACCENT, back_hood=True, hood_role=ARMOR))
        parts.append(shoulder_plates(ctx, p + 'shoulders', TRIM, ARMOR, band=ARMOR, band_s=0.5))
        parts.append(chest_harness(ctx, p + 'harness', LEATHER, z_top_side=1, bridge=female))
        parts.append(gloves(ctx, p + 'gloves', LEATHER, ARMOR))

        def pant_role(c, n, a):
            if c.z > pants_top - 0.045:
                return DARK
            return CLOTH2

        parts.append(cargo_pants(ctx, p + 'pants', pants_top, pant_role, ctx.an.z + 0.05))
        parts.append(thigh_pockets(ctx, p + 'pockets', ARMOR, SUIT, strap_role=LEATHER, angle=35))
        parts.append(knee_pads(ctx, p + 'knees', DARK, TRIM, ARMOR))
        parts += belt(ctx, p + 'belt', zb, LEATHER)
        parts.append(hip_pouch(ctx, p + 'pouch_r', zb, -0.13, ARMOR, ACCENT))
        parts.append(hip_pouch(ctx, p + 'pouch_l', zb, 0.135, LEATHER, LEATHER))
        parts.append(high_tops(ctx, p + 'sneakers', ARMOR, LEATHER, GLOW, DARK, top_extra=0.09))
        return parts

    if female:
        # the Hero as a woman: the same kit; a short natural afro instead of the twists and beard
        return [piece(ctx, 'hero_outfit', outfit),
                piece(ctx, 'hero_hair', lambda: street_hair_male(ctx, 'hero_hair', height=0.05))]
    return [piece(ctx, 'hero_outfit', outfit),
            piece(ctx, 'hero_hair', lambda: street_hair_male(ctx, 'hero_hair', height=0.034)),
            piece(ctx, 'hero_beard', lambda: beard(ctx, 'hero_beard'))]


def beard(ctx, name):
    """Short beard along the jaw and chin (below the lower lip), close-cropped: a thin shell that leaves the cheeks and
    lips bare."""
    hc = ctx.hc
    ez = ctx.eye_z

    def pred(i):
        if ctx.region[i] != R['head'] or i in ctx.eye:
            return False
        c = ctx.co[i]
        if c.y > hc.y - 0.005:
            return False  # front half of the face only
        jaw = ez - 0.165 + 0.35 * max(0.0, abs(c.x) - 0.02)  # the jawline rises towards the ears
        return ez - 0.2 < c.z < min(ez - 0.112, jaw + 0.03) and c.z > jaw - 0.04

    def off(co):
        return 0.0016 + 0.0016 * _vnoise(co, 0.004)

    return shell(ctx, name, pred, off, lambda c, n: HAIR, decimate=0.9, rim=0.0, relax=6, lift=(1.0, 1.0))


# ---------------------------------------------------------------- Destroyer
def destroyer_outfit(ctx, male=False):
    p = 'destroyer_'
    pants_top = ctx.waist + 0.035  # high-waisted
    zb = pants_top - 0.03
    # cropped jacket ending under the ribs; the man's version comes down to the belt over a black tee
    hem = pants_top + 0.05 if male else ctx.waist + 0.17
    shx = abs(ctx.sh.x)
    sp_x, sp_z = shx * 0.7, ctx.spine1.z - 0.02

    def gap(z):  # open front: a deep V showing the crop top
        return 0.06 + 0.06 * _sstep(ctx.neck.z - 0.02, ctx.spine1.z - 0.06, z)

    def role(c, n, s, torso, front):
        if torso:
            if c.z < hem + 0.04:
                return LEATHER  # stiff waistband
            if front and abs(c.x) > sp_x and c.z > sp_z:
                return ARMOR  # red panels at the front of the shoulders
            return SUIT
        if s > 1.1:
            return ARMOR  # red forearm sleeve
        if 1.04 < s <= 1.1:
            return ACCENT
        if 0.12 < s < 0.5:
            return ARMOR  # red upper sleeve
        if 0.5 <= s < 0.56:
            return ACCENT
        return SUIT

    jcuts = [(Vector((sp_x, 0, 0)), Vector((1, 0, 0))), (Vector((-sp_x, 0, 0)), Vector((1, 0, 0))),
             (Vector((0, 0, sp_z)), Vector((0, 0, 1)))]
    # red slashes: three bold blades per thigh and two per shin, slanting up towards the outside of each leg
    slashes = [(ctx.kn.z + 0.3, 0.05), (ctx.kn.z + 0.19, 0.045), (ctx.kn.z + 0.08, 0.035),
               (ctx.an.z + 0.3, 0.04), (ctx.an.z + 0.19, 0.03)]
    k_slope = 0.55

    def u_of(c):
        return c.z - k_slope * abs(c.x)

    pcuts = _leg_cuts(ctx, (8, 100))
    for u0, w in slashes:
        for sg in (1, -1):
            nrm = Vector((-k_slope * sg, 0, 1)).normalized()
            for uu in (u0, u0 + w):
                pcuts.append((Vector((0, 0, uu)), nrm))

    def outfit():
        parts = [jacket(ctx, p + 'jacket', hem, 1.86, role, open_gap=gap, crop=not male,
                        arm_bands=(0.12, 0.5, 0.56, 1.04, 1.1), extra_cuts=jcuts)]
        parts.append(collar(ctx, p + 'collar', 0.085, SUIT, ACCENT, flare=1.15, open_front=True))
        parts.append(shoulder_plates(ctx, p + 'shoulders', ARMOR, SUIT, lines=(0.28,), radius=0.11, off=0.032))
        parts.append(crop_top(ctx, p + 'top', hem, z0=pants_top - 0.03 if male else None, smooth=0 if male else 12))
        parts.append(gloves(ctx, p + 'gloves', LEATHER, ARMOR, cuff_s=1.8))

        def pant_role(c, n, a):
            if c.z > pants_top - 0.04:
                return LEATHER
            if 8 < a < 100:
                u = u_of(c)
                for u0, w in slashes:
                    if u0 <= u < u0 + w:
                        return ACCENT
            return CLOTH2

        parts.append(cargo_pants_cut(ctx, p + 'pants', pants_top, pant_role, ctx.an.z + 0.11, pcuts))
        parts += belt(ctx, p + 'belt', zb, LEATHER)
        parts.append(hanging_strap(ctx, p + 'strap', zb))
        parts.append(thigh_pockets(ctx, p + 'holster', LEATHER, LEATHER, z=ctx.kn.z + 0.24, strap_role=LEATHER, size=0.8, angle=5))
        parts.append(hip_pouch(ctx, p + 'pouch', zb, -0.12, LEATHER, LEATHER))
        parts.append(high_tops(ctx, p + 'boots', LEATHER, LEATHER, ACCENT, ACCENT, top_extra=0.2, boot=True))
        return parts

    if male:
        # the Destroyer as a man: the same mask and kit; short twists dyed red at the tips instead of the braids
        return [piece(ctx, 'destroyer_outfit', outfit),
                piece(ctx, 'destroyer_mask', lambda: face_mask(ctx, 'destroyer_mask')),
                piece(ctx, 'destroyer_hair', lambda: street_hair_male(ctx, 'destroyer_hair', height=0.04))]
    return [piece(ctx, 'destroyer_outfit', outfit),
            piece(ctx, 'destroyer_mask', lambda: face_mask(ctx, 'destroyer_mask')),
            piece(ctx, 'destroyer_hair', lambda: street_hair_female(ctx, 'destroyer_hair', strand=lambda k: ACCENT if k % 3 == 1 else HAIR,
                                                                   tie_role=LEATHER, braid_r=0.0085, earring=METAL))]


def crop_top(ctx, name, jacket_hem, z0=None, smooth=12):
    """Black crop top under the open jacket: ends under the bust, red band along the neckline and the hem. The fabric
    spans the chest smoothly (it does not follow the body's surface detail)."""
    z0 = ctx.waist + 0.15 if z0 is None else z0  # given: a full-length tee tucked into the belt
    zt = ctx.neck.z - 0.07
    mid = _mid_y(ctx)
    tv = _verts(ctx, ['torso'], lambda c: c.y < mid and c.z > z0)
    bust = min(tv, key=lambda c: c.y)

    def pred(i):
        r, c = ctx.region[i], ctx.co[i]
        return r == R['torso'] and z0 < c.z < zt and abs(c.x) < abs(ctx.sh.x) - 0.03

    def off(co):
        o = 0.008
        # the front is stretched across the bust: towards a smooth surface just in front of it (no body detail), fading
        # out above and below the bust and towards the sides
        w = (1 - _sstep(0.06, 0.13, abs(co.x))) * (1 - _sstep(0.05, 0.11, abs(co.z - bust.z)))
        if co.y < mid and w > 0:
            o = max(0.004, o + (co.y - (bust.y - 0.006)) * w * 0.9) if co.y > bust.y - 0.006 else 0.006
        return o

    def role(c, n):
        if c.z > zt - 0.025 or c.z < z0 + 0.022:
            return ACCENT
        return SUIT

    cuts = [(Vector((0, 0, zt - 0.025)), Vector((0, 0, 1))), (Vector((0, 0, z0 + 0.022)), Vector((0, 0, 1)))]
    return shell(ctx, name, pred, off, role, decimate=0.5, rim=0.0, subdiv=1, cuts=cuts, lift=(1.3, 1.1), smooth=smooth)


def hanging_strap(ctx, name, zb):
    """A long strap hanging from the belt down the front of the right thigh, with metal rings and studs."""
    x0 = -0.035
    fy = _ring_y(ctx, ['pelvis'], zb, x0)

    def build(bm, rl):
        pts = [Vector((x0, fy - 0.04, zb)), Vector((x0 - 0.01, fy - 0.045, zb - 0.12)),
               Vector((x0 - 0.02, _ring_y(ctx, ['thigh'], zb - 0.24, x0 - 0.06) - 0.04, zb - 0.24)),
               Vector((x0 - 0.03, _ring_y(ctx, ['thigh'], zb - 0.36, x0 - 0.07) - 0.04, zb - 0.36))]
        for a, b in zip(pts, pts[1:]):
            _strap(bm, rl, a, b, Vector((0, -1, 0)), 0.036, 0.006, LEATHER)
        for k, q in enumerate(pts[1:]):
            add_prim(bm, rl, 'cube', trs(q + Vector((0, -0.006, 0.02)), (0.026, 0.006, 0.012)), METAL, bevel=0.002)
            add_prim(bm, rl, 'cube', trs(q + Vector((0, -0.006, -0.01)), (0.008, 0.006, 0.008)), ACCENT)
        add_prim(bm, rl, 'cyl', trs(pts[1] + Vector((0, -0.01, -0.035)), (0.016, 0.004, 0.016), (math.pi / 2, 0, 0)), METAL, u=12, caps=False)

    def w(co):
        t = _sstep(zb - 0.05, zb - 0.3, co.z)
        return [('Hips', 1 - t), ('RightUpLeg', t)]

    return rigid(ctx, name, build, w)


def face_mask(ctx, name):
    """Lower-face mask: a fitted plate from the bridge of the nose to under the chin, with a red centre ridge."""
    hc = ctx.hc
    top_z, chin_z = ctx.eye_z - 0.035, ctx.eye_z - 0.16

    def pred(i):
        if ctx.region[i] != R['head'] or i in ctx.eye:
            return False
        c = ctx.co[i]
        return chin_z < c.z < top_z and c.y < hc.y - 0.005 and abs(c.x - hc.x) < ctx.hr.x * 0.82

    def off(co):
        return 0.008 + (0.003 if co.y < ctx.face_y + 0.04 else 0.0)

    def role(c, n):
        return ACCENT if abs(c.x) < 0.007 else SUIT

    cuts = [(Vector((0.007, 0, 0)), Vector((1, 0, 0))), (Vector((-0.007, 0, 0)), Vector((1, 0, 0)))]
    return shell(ctx, name, pred, off, role, decimate=0.8, rim=0.004, rim_role=DARK, relax=14, subdiv=1, cuts=cuts, lift=(1.2, 1.1))


def build_faction_outfits(ctx, which):
    if which.startswith('hero'):
        return hero_outfit(ctx, female=which == 'hero_f')
    return destroyer_outfit(ctx, male=which == 'destroyer_m')
