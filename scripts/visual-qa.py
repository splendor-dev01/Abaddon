#!/usr/bin/env python3
"""Visual QA helper: compares region statistics of captures against the approved target."""
import sys
from PIL import Image

def region_stats(im, box):
    r = im.crop(box).resize((64, 36))
    px = list(r.getdata())
    n = len(px)
    R = sum(p[0] for p in px) / n
    G = sum(p[1] for p in px) / n
    B = sum(p[2] for p in px) / n
    warm = sum(1 for p in px if p[0] > p[2] + 18) / n
    return dict(R=round(R, 1), G=round(G, 1), B=round(B, 1), warm=round(warm, 3))

def analyse(path, label):
    im = Image.open(path).convert('RGB')
    W, H = im.size
    print(f'--- {label} ({path}) {W}x{H}')
    zones = {
        'sky-top':    (int(W*0.25), 0, int(W*0.85), int(H*0.22)),
        'ground-near':(0, int(H*0.62), int(W*0.55), H),
        'street':     (int(W*0.55), int(H*0.55), W, int(H*0.85)),
        'storefront': (0, int(H*0.15), int(W*0.33), int(H*0.62)),
        'hud-tl':     (0, 0, int(W*0.22), int(H*0.18)),
        'hud-br':     (int(W*0.6), int(H*0.87), W, H),
    }
    for name, box in zones.items():
        s = region_stats(im, box)
        print(f'  {name:12s} R={s["R"]:6.1f} G={s["G"]:6.1f} B={s["B"]:6.1f} warm={s["warm"]}')

for path, label in [
    ('shots/street-baseline/01-default-view.png', 'BASELINE'),
    ('shots/street-final/01-default-view.png', 'FINAL'),
    ('reference/concepts/target-harlem-dusk.png', 'TARGET'),
]:
    analyse(path, label)
