"""Draw the two faction insignia as textures for the characters' chests (original drawings after the owner's
"Choose your side" key art): the Hero's glowing globe (Team Save the World) and the Destroyer's spiked skull
(Team Destroy the World). Continents are rough hand-made outlines in longitude/latitude, drawn on an orthographic
globe; they are a stylised emblem, not a map.

Run: python3 tools/characters/insignia.py   (needs Pillow and numpy) -> public/assets/characters/insignia_*.png
"""
import math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'characters')
S = 512  # drawn at 512, saved at 256

# rough continent outlines (lon, lat)
LAND = {
    'north_america': [(-165, 65), (-150, 70), (-125, 70), (-95, 72), (-80, 68), (-62, 60), (-56, 52), (-66, 45), (-70, 42),
                      (-76, 35), (-81, 31), (-80, 25), (-83, 29), (-90, 30), (-97, 26), (-97, 21), (-92, 18), (-87, 21),
                      (-88, 16), (-83, 10), (-79, 8), (-86, 12), (-92, 14), (-105, 20), (-110, 24), (-115, 30), (-118, 34),
                      (-124, 40), (-124, 48), (-133, 56), (-145, 60), (-160, 58), (-165, 62)],
    'south_america': [(-79, 8), (-72, 12), (-62, 10), (-52, 4), (-35, -6), (-38, -13), (-41, -22), (-48, -26), (-53, -34),
                      (-58, -38), (-63, -42), (-66, -48), (-69, -52), (-73, -52), (-74, -46), (-73, -38), (-71, -30),
                      (-70, -18), (-76, -14), (-81, -6), (-80, 0), (-78, 6)],
    'greenland': [(-55, 60), (-43, 60), (-22, 70), (-20, 78), (-35, 83), (-60, 82), (-70, 77), (-58, 70)],
    'africa': [(-17, 15), (-17, 21), (-10, 30), (-6, 36), (10, 37), (11, 33), (20, 31), (32, 31), (34, 28), (43, 12),
               (51, 11), (40, -2), (40, -15), (35, -24), (27, -34), (19, -35), (12, -18), (13, -6), (9, 4), (-8, 4),
               (-13, 8)],
    'europe': [(-9, 37), (-9, 43), (-2, 44), (-4, 48), (2, 51), (8, 54), (10, 58), (5, 61), (14, 66), (25, 71), (40, 68),
               (45, 55), (40, 45), (28, 41), (26, 38), (22, 37), (20, 40), (13, 45), (14, 41), (8, 44), (3, 42), (-1, 37)],
    'britain': [(-5, 50), (1, 51), (2, 53), (-2, 56), (-3, 58.5), (-6, 58), (-5, 54), (-3, 52)],
}
LON0, LAT0 = -45.0, 18.0  # the globe faces the Atlantic: the Americas and the edge of Africa and Europe


def ortho(lon, lat, r, cx, cy):
    l, p = math.radians(lon - LON0), math.radians(lat)
    p0 = math.radians(LAT0)
    x = math.cos(p) * math.sin(l)
    y = math.cos(p0) * math.sin(p) - math.sin(p0) * math.cos(p) * math.cos(l)
    z = math.sin(p0) * math.sin(p) + math.cos(p0) * math.cos(p) * math.cos(l)
    return cx + x * r, cy - y * r, z


def densify(poly, step=2.0):
    out = []
    for (a, b), (c, d) in zip(poly, poly[1:] + poly[:1]):
        n = max(1, int(max(abs(c - a), abs(d - b)) / step))
        out += [(a + (c - a) * k / n, b + (d - b) * k / n) for k in range(n)]
    return out


def globe():
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    cx = cy = S / 2
    r = S * 0.4
    # outer glow
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([cx - r * 1.12, cy - r * 1.12, cx + r * 1.12, cy + r * 1.12], fill=(40, 140, 255, 170))
    img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(S * 0.04)))
    # ocean: radial gradient, lit from the upper left
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    dx, dy = (xx - cx) / r, (yy - cy) / r
    d = np.sqrt(dx * dx + dy * dy)
    light = np.clip(1.0 - np.sqrt((dx + 0.35) ** 2 + (dy + 0.4) ** 2) * 0.55, 0, 1)
    ocean = np.zeros((S, S, 4), np.float32)
    ocean[..., 0] = 10 + 60 * light
    ocean[..., 1] = 60 + 120 * light
    ocean[..., 2] = 170 + 85 * light
    ocean[..., 3] = np.where(d <= 1.0, 255, 0)
    img = Image.alpha_composite(img, Image.fromarray(ocean.astype(np.uint8), 'RGBA'))
    dr = ImageDraw.Draw(img)
    # graticule
    for lat in range(-60, 90, 30):
        pts = [ortho(lon, lat, r, cx, cy) for lon in range(-180, 181, 3)]
        seg = [(x, y) for x, y, z in pts if z > 0]
        if len(seg) > 1:
            dr.line(seg, fill=(150, 210, 255, 70), width=2)
    for lon in range(-180, 180, 30):
        pts = [ortho(lon, lat, r, cx, cy) for lat in range(-90, 91, 3)]
        seg = [(x, y) for x, y, z in pts if z > 0]
        if len(seg) > 1:
            dr.line(seg, fill=(150, 210, 255, 70), width=2)
    # land: bright, almost white-blue, as the emblem glows
    for poly in LAND.values():
        pts = [ortho(lon, lat, r, cx, cy) for lon, lat in densify(poly)]
        if sum(1 for p in pts if p[2] > 0) < 3:
            continue
        pts = [(x, y) if z > 0 else (cx + (x - cx) / max(1e-3, math.hypot(x - cx, y - cy)) * r, cy + (y - cy) / max(1e-3, math.hypot(x - cx, y - cy)) * r)
               for x, y, z in pts]
        dr.polygon(pts, fill=(215, 238, 255, 255))
    # rim
    dr.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(200, 235, 255, 255), width=int(S * 0.018))
    return img


def skull():
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    cx, cy = S / 2, S * 0.53
    red, dark = (226, 30, 36, 255), (60, 0, 4, 255)
    # spiked crown burst behind the skull
    burst = []
    n = 14
    for i in range(n * 2):
        a = -math.pi / 2 + i * math.pi / n
        rr = S * (0.47 if i % 2 == 0 else 0.25)
        if i % 2 == 0 and abs(math.sin(a)) < 0.25:
            rr *= 0.82
        if i % 2 == 0 and math.sin(a) > 0.6:
            rr *= 0.7  # shorter spikes below
        burst.append((cx + math.cos(a) * rr, cy - S * 0.04 + math.sin(a) * rr))
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).polygon(burst, fill=(255, 40, 40, 200))
    img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(S * 0.03)))
    dr = ImageDraw.Draw(img)
    dr.polygon(burst, fill=red)
    # skull: cranium, cheekbones and jaw with teeth, cut out of a dark backing so it reads at small size
    sk = S * 0.2
    dr.ellipse([cx - sk * 1.05, cy - sk * 1.25, cx + sk * 1.05, cy + sk * 0.55], fill=dark)
    dr.polygon([(cx - sk * 0.95, cy), (cx + sk * 0.95, cy), (cx + sk * 0.6, cy + sk * 1.05), (cx - sk * 0.6, cy + sk * 1.05)], fill=dark)
    dr.ellipse([cx - sk * 0.95, cy - sk * 1.15, cx + sk * 0.95, cy + sk * 0.45], fill=red)
    dr.polygon([(cx - sk * 0.85, cy), (cx + sk * 0.85, cy), (cx + sk * 0.52, cy + sk * 0.95), (cx - sk * 0.52, cy + sk * 0.95)], fill=red)
    # angry eye sockets (slanted), nose, teeth
    for s in (1, -1):
        dr.polygon([(cx + s * sk * 0.12, cy - sk * 0.18), (cx + s * sk * 0.72, cy - sk * 0.42), (cx + s * sk * 0.7, cy + sk * 0.05),
                    (cx + s * sk * 0.22, cy + sk * 0.12)], fill=dark)
    dr.polygon([(cx, cy + sk * 0.16), (cx - sk * 0.14, cy + sk * 0.42), (cx + sk * 0.14, cy + sk * 0.42)], fill=dark)
    for k in range(-2, 3):
        x = cx + k * sk * 0.18
        dr.rectangle([x - sk * 0.05, cy + sk * 0.58, x + sk * 0.05, cy + sk * 0.92], fill=dark)
    return img


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, fn in (('insignia_hero', globe), ('insignia_destroyer', skull)):
        im = fn().resize((256, 256), Image.LANCZOS)
        im.save(os.path.join(OUT, name + '.png'), optimize=True)
        print('wrote', name, os.path.getsize(os.path.join(OUT, name + '.png')) // 1024, 'KB')


main()
