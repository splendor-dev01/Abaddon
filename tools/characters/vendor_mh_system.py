"""Fetch and vendor the MakeHuman 1.1 system assets (skins, hair, eyebrows, eyelashes, clothes) that the character
build uses. All of them are CC0 1.0 (MakeHuman LICENSE.md, section C: "the base mesh, proxies, targets, textures,
clothes and other MHCLO-based assets ... are released under CC0"); the AGPL text in the 2016 file headers predates
that relicensing. See DATA_SOURCES.md.

  python3 tools/characters/vendor_mh_system.py fetch  <download dir>   # mirror the needed folders (tuxfamily)
  python3 tools/characters/vendor_mh_system.py vendor <download dir>   # copy the used subset into assets-src/

Vendoring keeps the text files (.mhclo, .obj, .mhmat, .mhw) unchanged and re-encodes only the diffuse textures,
smaller (the game draws characters a few hundred pixels tall): opaque ones as JPEG, ones with alpha as palette PNG.
Needs Pillow. Reads the downloaded files as data only.
"""
import os, re, shutil, sys, urllib.request, concurrent.futures as cf

BASE_URL = 'https://download.tuxfamily.org/makehuman/assets/1.1/base/'
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DEST = os.path.join(ROOT, 'assets-src', 'makehuman', 'system')

SKINS = ['young_caucasian_male', 'young_caucasian_female', 'young_african_male', 'old_caucasian_male',
         'young_asian_male', 'middleage_african_female', 'young_asian_female', 'young_african_female']
HAIR = ['short02', 'short04', 'afro01', 'short01', 'bob01', 'bob02', 'long01', 'ponytail01', 'short03', 'braid01']
EYEBROWS = ['eyebrow001', 'eyebrow006']
EYELASHES = ['eyelashes01', 'eyelashes02']
CLOTHES = ['male_casualsuit01', 'male_casualsuit02', 'male_casualsuit03', 'male_casualsuit04', 'male_casualsuit05',
           'male_casualsuit06', 'male_worksuit01', 'male_elegantsuit01', 'female_casualsuit01',
           'female_casualsuit02', 'female_elegantsuit01', 'female_sportsuit01', 'shoes01', 'shoes02', 'shoes03']
# Not used: shoes05 and shoes06 are sneakers with stripe/swoosh marks that resemble commercial trademarks.

# Several shirts print the MakeHuman logo. A game's civilians should not wear another project's brand, so the logo
# is covered with plain fabric copied from just below it (feathered). Boxes are in texture space (u0, v0, u1, v1;
# v from the top of the image) with the offset (du, dv) of the source fabric (often the matching spot on the back panel).
LOGO_PATCHES = {
    'female_casualsuit01': [(0.69, 0.14, 0.89, 0.33, -0.53, 0.0)],
    'female_casualsuit02': [(0.69, 0.14, 0.89, 0.33, -0.53, 0.0)],
    'male_casualsuit02': [(0.465, 0.075, 0.66, 0.265, -0.45, 0.0)],
    'male_casualsuit04': [(0.465, 0.075, 0.66, 0.265, -0.45, 0.0)],
    'male_casualsuit06': [(0.43, 0.095, 0.65, 0.235, 0.0, 0.14), (0.18, 0.105, 0.32, 0.175, 0.0, 0.08),
                          (0.725, 0.145, 0.765, 0.185, 0.0, 0.06)],
}
TEX_SIZE = {'skins': 1024, 'hair': 1024, 'clothes': 1024, 'eyebrows': 256, 'eyelashes': 256}


def fetch(out):
    def ls(u):
        h = urllib.request.urlopen(u, timeout=60).read().decode()
        return [x for x in re.findall(r'href="([^"]+)"', h) if not x.startswith(('..', '?'))]
    jobs = []
    for d in ('skins', 'hair', 'eyebrows', 'eyelashes', 'clothes'):
        for f in ls(BASE_URL + d + '/'):
            if f.endswith('/'):
                jobs += [d + '/' + f + g for g in ls(BASE_URL + d + '/' + f) if not g.endswith(('/', '.thumb'))]
            elif not f.endswith('.thumb'):
                jobs.append(d + '/' + f)

    def get(p):
        dst = os.path.join(out, p)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if os.path.exists(dst):
            return 0
        data = urllib.request.urlopen(BASE_URL + p, timeout=120).read()
        open(dst, 'wb').write(data)
        return len(data)
    with cf.ThreadPoolExecutor(4) as ex:
        tot = sum(ex.map(get, jobs))
    print(len(jobs), 'files,', tot // 1048576, 'MiB new')


def mhmat_textures(path):
    out = {}
    for line in open(path, encoding='utf-8', errors='replace'):
        p = line.split()
        if len(p) >= 2 and p[0].endswith('Texture'):
            out[p[0]] = p[1]
    return out


def patch_logos(im, boxes):
    import numpy as np
    from PIL import Image, ImageFilter
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    h, w = a.shape[:2]
    for u0, v0, u1, v1, du, dv in boxes:
        x0, y0, x1, y1 = int(u0 * w), int(v0 * h), int(u1 * w), int(v1 * h)
        ox, oy = int(du * w), int(dv * h)
        m = Image.new('L', (w, h), 0)
        from PIL import ImageDraw
        ImageDraw.Draw(m).ellipse((x0, y0, x1, y1), fill=255)
        m = np.asarray(m.filter(ImageFilter.GaussianBlur(max(2, (x1 - x0) // 14)))).astype(np.float32)[..., None] / 255
        src = np.roll(a, (-oy, -ox), axis=(0, 1))
        a = a * (1 - m) + src * m
    out = Image.fromarray(a.clip(0, 255).astype(np.uint8))
    if im.mode == 'RGBA':
        out.putalpha(im.getchannel('A'))
    return out


def encode_texture(src, dst_noext, size, logos=None):
    from PIL import Image
    im = Image.open(src)
    im.load()
    if logos:
        im = patch_logos(im, logos)
    has_alpha = im.mode in ('RGBA', 'LA') and im.getchannel('A').getextrema()[0] < 250
    im = im.convert('RGBA' if has_alpha else 'RGB')
    if max(im.size) > size:
        im = im.resize((size, size), Image.LANCZOS)
    if has_alpha:
        dst = dst_noext + '.png'
        im.quantize(256, method=Image.Quantize.FASTOCTREE).save(dst, optimize=True)
    else:
        dst = dst_noext + '.jpg'
        im.save(dst, quality=86, optimize=True, progressive=False)
    return os.path.basename(dst)


def vendor(src):
    if os.path.isdir(DEST):
        shutil.rmtree(DEST)
    total = 0
    for kind, names in (('hair', HAIR), ('eyebrows', EYEBROWS), ('eyelashes', EYELASHES), ('clothes', CLOTHES)):
        for n in names:
            sd, dd = os.path.join(src, kind, n), os.path.join(DEST, kind, n)
            os.makedirs(dd)
            for f in os.listdir(sd):
                if f.endswith(('.mhclo', '.obj', '.mhw')):
                    shutil.copy(os.path.join(sd, f), dd)
            mat = os.path.join(sd, n + '.mhmat')
            tex = mhmat_textures(mat)['diffuseTexture']
            out = encode_texture(os.path.join(sd, tex), os.path.join(dd, n + '_diffuse'), TEX_SIZE[kind], LOGO_PATCHES.get(n))
            # the vendored material points at the re-encoded diffuse texture; everything else is kept
            text = open(mat, encoding='utf-8', errors='replace').read()
            text = re.sub(r'^(diffuseTexture)\s+\S+', lambda m: m.group(1) + ' ' + out, text, flags=re.M)
            open(os.path.join(dd, n + '.mhmat'), 'w').write(text)
    for n in SKINS:
        sd, dd = os.path.join(src, 'skins', n), os.path.join(DEST, 'skins', n)
        os.makedirs(dd)
        mat = os.path.join(sd, n + '.mhmat')
        tex = mhmat_textures(mat)['diffuseTexture']
        out = encode_texture(os.path.normpath(os.path.join(sd, tex)), os.path.join(dd, n + '_diffuse'), TEX_SIZE['skins'])
        text = open(mat, encoding='utf-8', errors='replace').read()
        text = re.sub(r'^(diffuseTexture)\s+\S+', lambda m: m.group(1) + ' ' + out, text, flags=re.M)
        open(os.path.join(dd, n + '.mhmat'), 'w').write(text)
    for dp, _, fs in os.walk(DEST):
        total += sum(os.path.getsize(os.path.join(dp, f)) for f in fs)
    print('vendored into', DEST, total // 1024, 'KiB')


if __name__ == '__main__':
    {'fetch': fetch, 'vendor': vendor}[sys.argv[1]](sys.argv[2])
