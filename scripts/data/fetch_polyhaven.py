"""Download the Poly Haven (CC0) surface textures the city uses and turn them into detail maps.

  python3 scripts/data/fetch_polyhaven.py <cache dir>

Each texture's 1k diffuse JPEG is fetched through the public Poly Haven API. It is written to
public/assets/textures/<id>.jpg, normalised so that its mean colour is mid-grey (128). The game multiplies a surface's
own colour by 2 x this map: the real material adds its structure (mortar joints, aggregate, slab seams) and the
surface keeps the colour the renderer gives it. The size in metres of each texture comes from the API (`dimensions`, mm)
and goes into public/assets/textures/textures.json, so the game can tile it at the real scale. Needs Pillow.
"""
import json, os, sys, urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'textures')
UA = {'User-Agent': 'abaddon-texture-fetch/1.0'}  # the API refuses the default Python user agent


def fetch(url, timeout=60):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()


# id -> what it is used for
TEXTURES = {
    'brick_wall_001': 'brick facades',
    'concrete_wall_003': 'stone and concrete facades',
    'asphalt_02': 'roads',
    'concrete_pavement': 'sidewalks',
}
# contrast gain around the mean: the pavement's slab seams are faint in the photo and vanish at street-view distance
CONTRAST = {'concrete_pavement': 2.4}


def main(cache):
    from PIL import Image, ImageStat
    os.makedirs(cache, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    meta = {}
    for tid, use in TEXTURES.items():
        info = json.loads(fetch(f'https://api.polyhaven.com/info/{tid}'))
        files = json.loads(fetch(f'https://api.polyhaven.com/files/{tid}'))
        url = files['Diffuse']['1k']['jpg']['url']
        src = os.path.join(cache, os.path.basename(url))
        if not os.path.exists(src):
            open(src, 'wb').write(fetch(url, 120))
        im = Image.open(src).convert('RGB').resize((512, 512), Image.LANCZOS)
        mean = ImageStat.Stat(im).mean
        c = CONTRAST.get(tid, 1.0)
        bands = [b.point(lambda v, m=m: max(0, min(255, round(128 + (v * 128 / m - 128) * c)))) for b, m in zip(im.split(), mean)]
        Image.merge('RGB', bands).save(os.path.join(OUT, tid + '.jpg'), quality=88, optimize=True)
        meta[tid] = {'size_m': round(info['dimensions'][0] / 1000, 3), 'use': use, 'contrast': c, 'name': info['name'],
                     'authors': info.get('authors', {}), 'source': f'https://polyhaven.com/a/{tid}', 'license': 'CC0 1.0'}
        print(tid, meta[tid]['size_m'], 'm', [round(m) for m in mean])
    json.dump(meta, open(os.path.join(OUT, 'textures.json'), 'w'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1])
