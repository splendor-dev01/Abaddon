"""Download the CC0 Poly Haven materials and HDRIs used by the W 125th St vertical slice (street.html).

  python3 scripts/data/fetch_street_assets.py <download cache dir>

Writes public/assets/street/{tex,hdri}/ and public/assets/street/assets.json (ids, real-world sizes, authors, licence,
source pages). Every asset is CC0 (https://polyhaven.com/license). Files are re-encoded for the web:
  * PBR sets: base colour (sRGB JPEG), OpenGL normal map, and ARM (R = ambient occlusion, G = roughness,
    B = metalness, the packing three.js reads) at 1024 px; a 512 px height map where puddles are needed.
  * Lighting HDRI: 1k Radiance .hdr repacked as RGBE in a PNG twice as wide (left half RGB mantissas, right half the
    shared exponent), because the artifact host serves images but not .hdr. Decoded in src/street/sky.ts.
  * Sky backdrop: the upper half of a 2k HDRI, linear values divided by SKY_SCALE and stored as sRGB JPEG.
Needs Pillow and NumPy. The downloaded files are read as data.
"""
import io, json, os, sys, urllib.request

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'street')
API = 'https://api.polyhaven.com/'
UA = {'User-Agent': 'abaddon-texture-fetch/1.0'}  # the API refuses the default Python agent
# id -> what it is used for; 'h' adds the height map
SETS = {
    'brick_wall_006': 'red brick facades',
    'red_brick_03': 'dark red brick facades',
    'brick_wall_10': 'brown brick facades',
    'factory_brick': 'tan brick facades',
    'brick_wall_003': 'buff brick (post-war) facades',
    'concrete_wall_003': 'stone trim: sills, lintels, cornices, bases',
    'asphalt_02': 'roadway (height map -> puddles)',
    'concrete_pavement': 'sidewalk slabs (height map -> puddles)',
    'granite_tile_02': 'curb stones',
    'painted_metal_shutter': 'storefront roll-down gates',
    'dirty_concrete': 'empty lots, roofs',
}
HEIGHT = {'asphalt_02', 'concrete_pavement'}
HDRI_ENV = 'modern_evening_street'  # image-based lighting and reflections
HDRI_SKY = 'cedar_bridge_sunset_2'  # visible sky
SKY_SCALE = 4.0


def get(url, cache):
    path = os.path.join(cache, url.rsplit('/', 1)[-1].split('?')[0])
    if not os.path.exists(path):
        data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300).read()
        open(path, 'wb').write(data)
    return path


def api(path, cache):
    req = urllib.request.Request(API + path, headers=UA)
    return json.loads(urllib.request.urlopen(req, timeout=120).read())


def read_hdr(path):
    f = open(path, 'rb').read()
    i = f.index(b'\n\n') + 2
    j = f.index(b'\n', i)
    dims = f[i:j].split()
    H, W = int(dims[1]), int(dims[3])
    p = j + 1
    out = np.zeros((H, W, 4), np.uint8)
    for y in range(H):
        if f[p] == 2 and f[p + 1] == 2:  # new-style run-length scanline
            p += 4
            for c in range(4):
                x = 0
                while x < W:
                    n = f[p]
                    p += 1
                    if n > 128:
                        n -= 128
                        out[y, x:x + n, c] = f[p]
                        p += 1
                    else:
                        out[y, x:x + n, c] = np.frombuffer(f[p:p + n], np.uint8)
                        p += n
                    x += n
        else:
            out[y] = np.frombuffer(f[p:p + 4 * W], np.uint8).reshape(W, 4)
            p += 4 * W
    return out


def rgbe_to_float(px):
    e = px[..., 3].astype(np.int32)
    s = np.where(e > 0, np.ldexp(1.0, e - 136), 0.0)
    return px[..., :3].astype(np.float64) * s[..., None]


def save_jpg(im, path, q, size=None):
    if size and im.size[0] != size:
        im = im.resize((size, size), Image.LANCZOS)
    im.save(path, quality=q, optimize=True)


def main(cache):
    os.makedirs(cache, exist_ok=True)
    os.makedirs(os.path.join(OUT, 'tex'), exist_ok=True)
    os.makedirs(os.path.join(OUT, 'hdri'), exist_ok=True)
    manifest = {'license': 'CC0 1.0 (https://polyhaven.com/license)', 'source': 'https://polyhaven.com',
                'textures': {}, 'hdri': {}}
    for tid, use in SETS.items():
        info, files = api('info/' + tid, cache), api('files/' + tid, cache)
        t = os.path.join(OUT, 'tex', tid)
        save_jpg(Image.open(get(files['Diffuse']['1k']['jpg']['url'], cache)).convert('RGB'), t + '_d.jpg', 85, 1024)
        save_jpg(Image.open(get(files['nor_gl']['1k']['jpg']['url'], cache)).convert('RGB'), t + '_n.jpg', 90, 1024)
        save_jpg(Image.open(get(files['arm']['1k']['jpg']['url'], cache)).convert('RGB'), t + '_arm.jpg', 85, 512)
        maps = ['d', 'n', 'arm']
        if tid in HEIGHT:
            save_jpg(Image.open(get(files['Displacement']['1k']['jpg']['url'], cache)).convert('L'), t + '_h.jpg', 88, 512)
            maps.append('h')
        manifest['textures'][tid] = {'use': use, 'size_m': [round(v / 1000, 3) for v in info['dimensions']],
                                     'authors': list(info['authors']), 'maps': maps,
                                     'page': 'https://polyhaven.com/a/' + tid}
        print('texture', tid, manifest['textures'][tid]['size_m'])
    # lighting HDRI -> RGBE pair PNG
    info, files = api('info/' + HDRI_ENV, cache), api('files/' + HDRI_ENV, cache)
    px = read_hdr(get(files['hdri']['1k']['hdr']['url'], cache))
    H, W = px.shape[:2]
    pair = np.zeros((H, W * 2, 3), np.uint8)
    pair[:, :W] = px[..., :3]
    pair[:, W:] = px[..., 3:4]
    Image.fromarray(pair).save(os.path.join(OUT, 'hdri', HDRI_ENV + '_1k.rgbe.png'), optimize=True)
    manifest['hdri']['env'] = {'id': HDRI_ENV, 'file': 'hdri/' + HDRI_ENV + '_1k.rgbe.png', 'size': [W, H],
                               'authors': list(info['authors']), 'page': 'https://polyhaven.com/a/' + HDRI_ENV}
    # sky HDRI -> upper half, linear / SKY_SCALE, sRGB JPEG
    info, files = api('info/' + HDRI_SKY, cache), api('files/' + HDRI_SKY, cache)
    lin = rgbe_to_float(read_hdr(get(files['hdri']['2k']['hdr']['url'], cache)))
    up = np.clip(lin[: lin.shape[0] // 2] / SKY_SCALE, 0, 1)
    srgb = np.where(up <= 0.0031308, up * 12.92, 1.055 * np.power(up, 1 / 2.4) - 0.055)
    Image.fromarray((srgb * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, 'hdri', HDRI_SKY + '_sky.jpg'),
                                                             quality=88, optimize=True)
    manifest['hdri']['sky'] = {'id': HDRI_SKY, 'file': 'hdri/' + HDRI_SKY + '_sky.jpg', 'scale': SKY_SCALE,
                               'part': 'upper hemisphere', 'authors': list(info['authors']),
                               'page': 'https://polyhaven.com/a/' + HDRI_SKY}
    with open(os.path.join(OUT, 'assets.json'), 'w') as fh:
        json.dump(manifest, fh, indent=1)
    total = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs)
    print('wrote', OUT, total // 1024, 'KiB')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
