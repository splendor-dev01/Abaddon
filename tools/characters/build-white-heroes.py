"""Create white-clad Hero variants from the exact shipped character GLBs.

Only selected garment base-colour images change; mesh, rig, skin, hair, eyes,
normal/ORM maps and animation data remain identical. Original assets are untouched.
Requires Pillow with WebP support and numpy.
"""
import io, json, pathlib, struct
import numpy as np
from PIL import Image

root = pathlib.Path(__file__).resolve().parents[2]
assets = root / 'public/assets/characters'
pairs = [('male_villain.glb', 'hero_male_white.glb', 'male'),
         ('duo_female.glb', 'hero_female_white.glb', 'female')]
for src_name, dst_name, gender in pairs:
    raw = (assets / src_name).read_bytes()
    length = struct.unpack_from('<I', raw, 12)[0]
    doc = json.loads(raw[20:20 + length])
    binary = bytearray(raw[28 + length:])
    garments = {'jacket', 'pants', 'shoes', 'gloves', 'backpack'}
    if gender == 'female': garments.update({'tee', 'acc'})  # his shirt is already white with a dark emblem
    changed = []
    for image in doc['images']:
        if image.get('name') not in {f'{gender}_{part}_basecolor' for part in garments}:
            continue
        view = doc['bufferViews'][image['bufferView']]
        offset = view.get('byteOffset', 0)
        im = Image.open(io.BytesIO(binary[offset:offset + view['byteLength']])).convert('RGB')
        rgb = np.asarray(im, dtype=np.float32) / 255
        lum = rgb[..., 0] * .2126 + rgb[..., 1] * .7152 + rgb[..., 2] * .0722
        # Invert dark fabric to off-white, preserving panel/print contrast as silver-grey.
        is_accessory = image['name'] == 'female_acc_basecolor'
        is_female_jacket = image['name'] == 'female_jacket_basecolor'
        shade = np.clip(.94 - (.17 if is_female_jacket else .48) * lum, .46, .94)
        white = np.stack((shade * .985, shade * .995, shade), axis=2)
        if is_accessory:
            # Only recolour the purple fabric wrist bands, preserving silver hoop earrings.
            purple = (rgb[..., 2] > rgb[..., 1] * 1.45) & (rgb[..., 2] > rgb[..., 0] * 1.2) & (rgb[..., 2] > .45)
            white = np.where(purple[..., None], .91, rgb)
        encoded = Image.fromarray(np.uint8(np.clip(white * 255 + .5, 0, 255)), 'RGB')
        out = io.BytesIO(); encoded.save(out, format='WEBP', quality=92, method=4)
        while len(binary) % 4: binary.append(0)
        view['byteOffset'] = len(binary); view['byteLength'] = len(out.getvalue())
        binary.extend(out.getvalue()); changed.append(image['name'])
    assert len(changed) == len(garments), (src_name, changed)
    doc['buffers'][0]['byteLength'] = len(binary)
    encoded = json.dumps(doc, separators=(',', ':')).encode(); encoded += b' ' * (-len(encoded) % 4)
    binary += b'\0' * (-len(binary) % 4)
    (assets / dst_name).write_bytes(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(encoded) + 8 + len(binary)) +
                                   struct.pack('<I4s', len(encoded), b'JSON') + encoded +
                                   struct.pack('<I4s', len(binary), b'BIN\0') + binary)
    print(dst_name, ', '.join(changed))
