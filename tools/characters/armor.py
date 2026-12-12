"""ABADDON tactical armour: the equippable pieces of src/conflict/arms.ts, built for each body in Blender.

Every piece is fitted to the body it is built for, and skinned to its skeleton, so it moves with every animation:
  * shells: the body's own surface pushed out past the clothes (vests, sleeves, trousers, gloves, boots);
  * rigid parts bound to one bone (helmets, plates, pouches, knee caps, elbow pads).
They sit outside the outfits' own offsets (jackets about 2-3 cm, trousers about 2.4-3.3 cm) so nothing pokes through.

Colours come from the character palette (the game's one material): black-grey tactical (DARK, LEATHER, CLOTH metal
fittings) with the faction colour (ACCENT) on name tapes and seams, so a Hero in armour still reads blue and a
Destroyer red. Pieces (node names = ARMORS[..].piece): ar_helmet_l, ar_helmet_h, ar_vest_l, ar_vest_h, ar_suit,
ar_gloves, ar_legs, ar_boots. They are not registered as skin cover (the clothes under them already are).
"""
import bmesh, math
from mathutils import Vector
from outfits import (SUIT, ARMOR, ACCENT, TRIM, GLOW, CLOTH, CLOTH2, LEATHER, HAIR, DARK, R, shell, rigid, add_prim,
                     trs, aim, mirror, where, join, _sstep, _mid_y, _verts, _arm_s)


def _named(ob, name):
    ob.name = ob.data.name = name
    return ob


def _join(objs, name):
    return join(objs, name)


def _torso_w(co, zt, zb):
    return 1 - _sstep(zt - 0.06, zt, co.z) if co.z > zb else 0


def vest(ctx, name, heavy, female=False):
    """Soft vest or plate carrier: a carrier shell whose front and back are flat panels (it bridges the chest, it does
    not follow it), shoulder straps, and for the heavy one, plates, magazine pouches and a cummerbund."""
    mid = _mid_y(ctx)
    zb = ctx.waist - (0.02 if heavy else 0.0)
    # a woman's soft vest follows the bust more and starts higher, on the flat of the upper chest (a flat panel stands
    # far off the ribs below the bust, and an edge at bust height outlines it)
    zt = ctx.neck.z - (0.075 if female else 0.1)
    flat = 0.5 if female and not heavy else 0.95
    shx = abs(ctx.sh.x)
    # a woman's jacket is shaped over the bust and flares at the hem (faction.jacket bust_wrap): the carrier sits further out
    base = (0.046 if heavy else 0.04) + (0.01 if female else 0.0)

    def pred(i):
        r, c = ctx.region[i], ctx.co[i]
        if r not in (R['torso'], R['pelvis']) or c.z < zb:
            return False
        ax = abs(c.x)
        if ax > shx - 0.035 or c.z > zt:
            return False  # the shoulder straps are modelled (a shell strap folds into shards at the collar)
        return True

    front_y, back_y = ctx.chest_y, ctx.back_y

    def off(co):
        o = base
        w = 1 - _sstep(shx - 0.12, shx - 0.04, abs(co.x))
        if co.y < mid:  # the front is a flat panel just in front of the chest
            o += max(0.0, co.y - front_y) * w * flat
        else:
            o += max(0.0, back_y - co.y) * w * 0.7
        return o

    def role(c, n):
        if c.z > zt:
            return LEATHER  # straps
        if c.z < zb + 0.03:
            return LEATHER  # bottom edge binding
        if heavy and abs(c.x) > shx - 0.1:
            return CLOTH2 if c.y < mid else DARK  # cummerbund
        return DARK

    parts = [shell(ctx, name + '_carrier', pred, off, role, decimate=0.45, rim=0.006, rim_role=LEATHER, smooth=14 if female else 10,
                   cuts=[(Vector((0, 0, zt)), Vector((0, 0, 1))), (Vector((0, 0, zb + 0.03)), Vector((0, 0, 1)))],
                   lift=(1.15, 1.05))]
    fy = front_y - base - 0.006
    by = back_y + base * 0.75 + 0.004
    zc = (zb + zt) / 2 + 0.03

    # shoulder straps: a band over each shoulder, following the body's top line between the two panels
    tops = {}
    for i, co in enumerate(ctx.co):
        if ctx.region[i] == R['head'] or co.z < zt - 0.06:
            continue
        if 0.08 < abs(co.x) < 0.11:
            k = round(co.y / 0.02)
            tops[k] = max(tops.get(k, -9), co.z)
    strap_w = 0.06 if heavy else 0.05

    def straps(bm, rl):
        ks = sorted(k for k in tops if front_y - 0.01 < k * 0.02 < back_y + 0.01)
        for sx in (0.095, -0.095):
            # the ends sit on the carrier shell's own surface where it meets the strap (not on the plate line)
            near = [c for i, c in enumerate(ctx.co) if ctx.region[i] == R['torso'] and abs(c.x - sx) < 0.015
                    and abs(c.z - (zt - 0.02)) < 0.02]
            fy_s = min((c.y - off(c) for c in near if c.y < mid), default=fy)
            by_s = max((c.y + off(c) for c in near if c.y >= mid), default=by)
            pts = [Vector((sx, fy_s - 0.003, zt - 0.02))]
            pts += [Vector((sx, k * 0.02, tops[k] + 0.04)) for k in ks if fy_s < k * 0.02 < by_s]
            pts.append(Vector((sx, by_s + 0.003, zt - 0.02)))
            for a, b in zip(pts, pts[1:]):
                if (b - a).length < 0.004:
                    continue
                m = (a + b) / 2
                add_prim(bm, rl, 'cube', trs(m, (strap_w, 0.008, (b - a).length + 0.012), aim(a, b)), LEATHER, bevel=0.002)

    def build(bm, rl):
        straps(bm, rl)
        if heavy:
            # rifle plates front and back (shooter's cut), a placard of three magazine pouches, a name tape
            add_prim(bm, rl, 'cube', trs(Vector((0, fy - 0.012, zc + 0.02)), (0.25, 0.024, 0.29)), DARK, bevel=0.012)
            add_prim(bm, rl, 'cube', trs(Vector((0, by + 0.012, zc + 0.02)), (0.25, 0.024, 0.3)), DARK, bevel=0.012)
            for k in (-1, 0, 1):
                add_prim(bm, rl, 'cube', trs(Vector((k * 0.078, fy - 0.046, zb + 0.085)), (0.07, 0.042, 0.115)), LEATHER, bevel=0.008)
                add_prim(bm, rl, 'cube', trs(Vector((k * 0.078, fy - 0.069, zb + 0.13)), (0.072, 0.006, 0.035)), DARK, bevel=0.002)
            add_prim(bm, rl, 'cube', trs(Vector((0, fy - 0.026, zt - 0.03)), (0.13, 0.006, 0.034)), ACCENT, bevel=0.002)
            add_prim(bm, rl, 'cube', trs(Vector((0, by + 0.026, zt - 0.025)), (0.12, 0.006, 0.07)), LEATHER, bevel=0.004)  # drag handle
            add_prim(bm, rl, 'cube', trs(Vector((-0.07, fy - 0.028, zc + 0.07)), (0.05, 0.005, 0.06)), CLOTH, bevel=0.002)  # radio clip
        else:
            # concealable vest: a faction patch and the side strap buckles
            add_prim(bm, rl, 'cube', trs(Vector((0.06, fy - 0.004, zt - 0.04)), (0.075, 0.004, 0.028)), ACCENT, bevel=0.002)
            for s in (1, -1):
                add_prim(bm, rl, 'cube', trs(Vector((s * (shx - 0.06), mid - 0.03, zc - 0.02)), (0.012, 0.045, 0.03)), CLOTH, bevel=0.003)

    parts.append(rigid(ctx, name + '_plates', build,
                       lambda co: [('Spine1', 0.7), ('Spine', 0.3)] if co.z > ctx.waist + 0.06 else [('Spine', 0.7), ('Hips', 0.3)]))
    return _join(parts, name)


def helmet(ctx, name, heavy):
    """Bump helmet (light, high cut) or ballistic helmet (ear guards, side rails, a night-vision mount)."""
    # the cranium: head vertices above the eyes give its width and depth (the nose and jaw would make it a bucket)
    hv = [ctx.co[i] for i in range(len(ctx.co)) if ctx.region[i] == R['head'] and ctx.co[i].z > ctx.eye_z + 0.01]
    xs = [v.x for v in hv]
    ys = [v.y for v in hv]
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    top = max(v.z for v in hv)
    pad = 0.024 if heavy else 0.018
    rad = Vector(((max(xs) - min(xs)) / 2 + pad, (max(ys) - min(ys)) / 2 + pad, top - ctx.eye_z + pad - 0.01))
    c = Vector((cx, cy + 0.004, ctx.eye_z + 0.005))
    brow = ctx.eye_z + 0.03  # front edge above the eyebrows
    ear = ctx.eye_z - (0.06 if heavy else 0.005)  # sides: over the ears (ballistic) or above them (high cut)
    nape = ctx.eye_z - (0.07 if heavy else 0.045)

    def build(bm, rl):
        faces = add_prim(bm, rl, 'sphere', trs(c, (rad.x, rad.y, rad.z * 1.0)), DARK, u=22, v=16)
        cut = []
        for f in faces:
            p = f.calc_center_median()
            d = p - c
            fy = -d.y / rad.y  # 1 at the front, -1 at the back
            side = abs(d.x) / rad.x
            lim = brow if fy > 0.55 else (ear if side > 0.6 and fy > -0.4 else nape)
            if p.z < lim:
                cut.append(f)
        bmesh.ops.delete(bm, geom=cut, context='FACES')
        bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.008)
        for f in bm.faces:
            f[rl] = DARK
        if heavy:
            for sg in (1, -1):
                add_prim(bm, rl, 'sphere', trs(Vector((c.x + sg * (rad.x + 0.004), c.y + 0.0, ctx.eye_z - 0.035)), (0.022, 0.042, 0.04)), LEATHER, u=12, v=8)
                add_prim(bm, rl, 'cube', trs(Vector((c.x + sg * (rad.x - 0.004), c.y, ctx.eye_z + 0.03)), (0.01, rad.y * 1.15, 0.014)), CLOTH, bevel=0.003)
            add_prim(bm, rl, 'cube', trs(Vector((c.x, c.y - rad.y * 0.95, brow + 0.035)), (0.05, 0.018, 0.034), (0.35, 0, 0)), CLOTH, bevel=0.004)  # NVG shroud
            add_prim(bm, rl, 'cube', trs(Vector((c.x, c.y + rad.y * 0.92, c.z + rad.z * 0.45)), (0.045, 0.018, 0.05), (-0.5, 0, 0)), ACCENT, bevel=0.005)
        else:
            add_prim(bm, rl, 'cube', trs(Vector((c.x, c.y + rad.y * 0.93, c.z + rad.z * 0.4)), (0.055, 0.008, 0.02), (-0.6, 0, 0)), ACCENT, bevel=0.002)

    return rigid(ctx, name, build, lambda co: [('Head', 1.0)])


def suit(ctx, name):
    """Armoured tactical clothing: padded combat sleeves with elbow pads and arm plates, and combat trousers."""
    shx = abs(ctx.sh.x)

    def arm_pred(i):
        r, co = ctx.region[i], ctx.co[i]
        # starts below the deltoid (a cut across the arm, not along the region border, which zigzags)
        return r in (R['upperarm'], R['forearm']) and 0.2 < _arm_s(ctx, co) < 1.22

    def arm_off(co):
        return 0.036 + 0.004 * math.sin(_arm_s(ctx, co) * 40)

    def arm_role(c, n):
        s = _arm_s(ctx, c)
        return ACCENT if 0.27 < s < 0.31 else (LEATHER if s > 1.15 else CLOTH2)

    sleeves = shell(ctx, name + '_sleeves', arm_pred, arm_off, arm_role, decimate=0.5, rim=0.004, rim_role=LEATHER,
                    lift=(1.3, 1.1))

    cuff = ctx.an.z + 0.12

    def leg_pred(i):
        r, co = ctx.region[i], ctx.co[i]
        return r in (R['thigh'], R['shin']) and cuff < co.z < ctx.up.z - 0.06

    def leg_role(c, n):
        return ACCENT if abs(c.x) > abs(ctx.kn.x) + 0.045 and abs(c.y - ctx.kn.y) < 0.02 else CLOTH2

    legs = shell(ctx, name + '_trousers', leg_pred, 0.042, leg_role, decimate=0.5, rim=0.004, rim_role=LEATHER)
    el, sh = ctx.el, ctx.sh

    def build(bm, rl):
        for s in (1, -1):
            e = el if s > 0 else mirror(el)
            a = sh if s > 0 else mirror(sh)
            add_prim(bm, rl, 'sphere', trs(e + Vector((0, 0.05, 0)), (0.05, 0.036, 0.055)), LEATHER, u=12, v=8)  # elbow pad
            m = (a + e) / 2
            out = Vector((s, 0, 0.25)).normalized()
            add_prim(bm, rl, 'cube', trs(m + out * 0.07, (0.02, 0.09, 0.12), (0, -s * 0.25, 0)), DARK, bevel=0.008)  # arm plate

    pads = rigid(ctx, name + '_pads', build,
                 lambda co: [('LeftForeArm' if co.x > 0 else 'RightForeArm', 0.5), ('LeftArm' if co.x > 0 else 'RightArm', 0.5)]
                 if abs(co.z - ctx.el.z) < 0.08 and abs(abs(co.x) - abs(ctx.el.x)) < 0.08 else
                 [('LeftArm' if co.x > 0 else 'RightArm', 1.0)])
    return _join([sleeves, legs, pads], name)


def gloves(ctx, name):
    """Hard-knuckle gloves: a glove shell over the hand and wrist, the back of the hand plated."""
    wr = ctx.wr

    def pred(i):
        r, co = ctx.region[i], ctx.co[i]
        return r == R['hand'] or (r == R['forearm'] and abs(co.x) > abs(wr.x) - 0.06)

    def off(co):
        return 0.009

    def role(c, n):
        if abs(c.x) > abs(wr.x) + 0.02 and n.z > 0.45:
            return CLOTH  # knuckle and back-of-hand plate
        if abs(c.x) < abs(wr.x) - 0.035:
            return ACCENT  # cuff band
        return LEATHER

    return shell(ctx, name, pred, off, role, decimate=0.55, rim=0.004, rim_role=DARK)


def leg_guards(ctx, name):
    """Hard knee caps with straps, and thigh plates on the front of each thigh."""
    kn, up = ctx.kn, ctx.up

    def pred(i):
        r, co, no = ctx.region[i], ctx.co[i], ctx.no[i]
        # a plate on the front of the thigh, not round it (wrapped, it read as padded shorts)
        return (r == R['thigh'] and kn.z + 0.1 < co.z < up.z - 0.2 and no.y < -0.45
                and abs(abs(co.x) - abs(kn.x)) < 0.055)

    thigh = shell(ctx, name + '_thigh', pred, 0.048, lambda c, n: DARK, decimate=0.5, rim=0.008, rim_role=LEATHER, smooth=6)

    def build(bm, rl):
        for s in (1, -1):
            k = kn if s > 0 else mirror(kn)
            c = Vector((k.x, k.y - 0.075, k.z + 0.01))
            add_prim(bm, rl, 'sphere', trs(c, (0.062, 0.04, 0.078)), DARK, u=14, v=10)
            add_prim(bm, rl, 'cube', trs(c + Vector((0, -0.03, 0.0)), (0.03, 0.012, 0.05)), ACCENT, bevel=0.004)
            for dz in (0.06, -0.06):  # straps round the leg
                add_prim(bm, rl, 'cyl', trs(Vector((k.x, k.y + 0.0, k.z + dz)), (0.068, 0.07, 0.016)), LEATHER, u=14, caps=False)

    caps = rigid(ctx, name + '_caps', build, lambda co: [('LeftLeg' if co.x > 0 else 'RightLeg', 1.0)])
    return _join([thigh, caps], name)


def combat_boots(ctx, name):
    """Combat boots: a tall upper over the shoe, a thick sole, a toe cap."""
    top = ctx.an.z + (ctx.kn.z - ctx.an.z) * 0.36

    def role(c, n):
        if c.z < 0.028:
            return DARK  # sole
        if c.z > top - 0.03:
            return CLOTH2  # padded collar
        if c.y < ctx.toe.y - 0.02 and c.z < 0.07:
            return DARK  # toe cap
        return LEATHER

    return shell(ctx, name, where(ctx, 'foot', 'shin', zmax=top), lambda co: 0.03 if co.z > 0.03 else 0.034, role,
                 decimate=0.5, rim=0.006, rim_role=DARK, cuts=[(Vector((0, 0, 0.028)), Vector((0, 0, 1)))])


def build_armor(ctx, female=False):
    """All the armour pieces for this body (none of them hides skin: the clothes under them already do)."""
    saved = ctx.collect
    ctx.collect = None
    out = [
        _named(helmet(ctx, 'ar_helmet_l', False), 'ar_helmet_l'),
        _named(helmet(ctx, 'ar_helmet_h', True), 'ar_helmet_h'),
        vest(ctx, 'ar_vest_l', False, female),
        vest(ctx, 'ar_vest_h', True, female),
        suit(ctx, 'ar_suit'),
        _named(gloves(ctx, 'ar_gloves'), 'ar_gloves'),
        leg_guards(ctx, 'ar_legs'),
        _named(combat_boots(ctx, 'ar_boots'), 'ar_boots'),
    ]
    ctx.collect = saved
    return out
