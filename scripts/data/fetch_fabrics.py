"""Download the CC0 Poly Haven fabric materials used on the characters' clothes (weave detail and roughness).

  python3 scripts/data/fetch_fabrics.py <download cache dir>

Writes public/assets/characters/fabric/<id>_n.jpg (OpenGL normal map) and <id>_arm.jpg (R = ambient occlusion,
G = roughness, B = metalness), 512 px, plus fabric.json (ids, real-world sizes, authors, licence, source pages).
The colours of the clothes stay the characters' own: only the surface detail comes from these. Every asset is CC0
(https://polyhaven.com/license). Needs Pillow. The downloaded files are read as data.
"""
import json, os, sys, urllib.request

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'characters', 'fabric')
API = 'https://api.polyhaven.com/'
UA = {'User-Agent': 'abaddon-texture-fetch/1.0'}  # the API refuses the default Python agent
SETS = {
    'cotton_jersey': 'tees and tops',
    'jogging_melange': 'joggers and cargo pants',
    'bi_stretch': 'jackets, backpacks',
    'fabric_leather_02': 'sneakers, gloves, belts',
}


def get(url, cache):
    path = os.path.join(cache, url.rsplit('/', 1)[-1].split('?')[0])
    if not os.path.exists(path):
        data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300).read()
        open(path, 'wb').write(data)
    return path


def api(path):
    req = urllib.request.Request(API + path, headers=UA)
    return json.loads(urllib.request.urlopen(req, timeout=120).read())


def save(img, path, q):
    img.resize((512, 512), Image.LANCZOS).save(path, quality=q, optimize=True)


def main(cache):
    os.makedirs(cache, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    manifest = {'license': 'CC0 1.0 (https://polyhaven.com/license)', 'source': 'https://polyhaven.com', 'fabrics': {}}
    for fid, use in SETS.items():
        info, files = api('info/' + fid), api('files/' + fid)
        t = os.path.join(OUT, fid)
        save(Image.open(get(files['nor_gl']['1k']['jpg']['url'], cache)).convert('RGB'), t + '_n.jpg', 90)
        save(Image.open(get(files['arm']['1k']['jpg']['url'], cache)).convert('RGB'), t + '_arm.jpg', 88)
        manifest['fabrics'][fid] = {'use': use, 'size_m': [round(v / 1000, 3) for v in info['dimensions']],
                                    'authors': list(info['authors']), 'page': 'https://polyhaven.com/a/' + fid}
        print('fabric', fid, manifest['fabrics'][fid]['size_m'])
    with open(os.path.join(OUT, 'fabric.json'), 'w') as fh:
        json.dump(manifest, fh, indent=1)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
