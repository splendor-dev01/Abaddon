"""Reduce the oversize dark irises to fit the visible eye opening of the female character.
Works on an uncompressed GLB and preserves its mesh, rig, metadata and animation data.
"""
import io, json, os, pathlib, struct
from PIL import Image, ImageDraw, ImageFilter
root=pathlib.Path(__file__).resolve().parents[2]
path=pathlib.Path(os.environ.get('ABADDON_FEMALE_RAW', root/'.cache/female-rebuild/out/duo_female.glb'))
b=path.read_bytes(); n=struct.unpack_from('<I',b,12)[0]; j=json.loads(b[20:20+n]); data=bytearray(b[28+n:])
image=next(im for im in j['images'] if im.get('name')=='female_eye')
view=j['bufferViews'][image['bufferView']]; off=view.get('byteOffset',0)
im=Image.open(io.BytesIO(data[off:off+view['byteLength']])).convert('RGB')
# Texture supplied by the character builder: two round irises on warm sclera.
for cx,cy in [(722,305),(298,728)]:
    # Replace each iris with a slightly smaller copy, preserving its radial fibre texture.
    r=120; factor=0.65
    old=im.crop((cx-r,cy-r,cx+r,cy+r))
    bg=Image.new('RGB', (2*r,2*r), im.getpixel((cx-r-8,cy)))
    patch=old.resize((round(2*r*factor),round(2*r*factor)),Image.Resampling.LANCZOS)
    mask=Image.new('L',patch.size);ImageDraw.Draw(mask).ellipse((2,2,patch.width-3,patch.height-3), fill=255)
    mask=mask.filter(ImageFilter.GaussianBlur(1))
    pos=((2*r-patch.width)//2,(2*r-patch.height)//2);bg.paste(patch,pos,mask); im.paste(bg,(cx-r,cy-r))
out=io.BytesIO();im.save(out,format='PNG');blob=out.getvalue()
while len(data)%4:data.append(0)
view['byteOffset']=len(data);view['byteLength']=len(blob);data.extend(blob);j['buffers'][0]['byteLength']=len(data)
s=json.dumps(j,separators=(',',':')).encode();s+=b' '*((-len(s))%4);data+=b'\0'*((-len(data))%4)
path.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(s)+8+len(data))+struct.pack('<I4s',len(s),b'JSON')+s+struct.pack('<I4s',len(data),b'BIN\0')+data)
