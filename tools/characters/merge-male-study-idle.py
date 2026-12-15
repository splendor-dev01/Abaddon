"""Replace only the idle clip in the authored GLB, retaining meshes, skin attributes and other clips.
Run build-male-study-idle.py first, then inspect the resulting isolated study; do not deploy it as-is.
"""
import json,struct,pathlib,os
root=pathlib.Path(__file__).resolve().parents[2]
def read(path):
    b=path.read_bytes(); n=struct.unpack_from('<I',b,12)[0]
    return json.loads(b[20:20+n]),bytearray(b[28+n:])
dst,db=read(pathlib.Path(os.environ.get('ABADDON_MALE_RAW', root/'.cache/male-improved/out/duo_male.glb')))
src,sb=read(root/'.cache/male-idle/male_idle_scratch.glb')
while len(db)%4: db.append(0)
base=len(db);db.extend(sb)
viewbase=len(dst['bufferViews']); accbase=len(dst['accessors'])
for view in src['bufferViews']:
    view['byteOffset']=view.get('byteOffset',0)+base;dst['bufferViews'].append(view)
for acc in src['accessors']:
    acc['bufferView']+=viewbase;dst['accessors'].append(acc)
lookup={n.get('name'):i for i,n in enumerate(dst['nodes'])}
a=next(a for a in src['animations'] if a['name']=='idle')
for channel in a['channels']:
    channel['target']['node']=lookup[src['nodes'][channel['target']['node']]['name']]
for sampler in a['samplers']:
    sampler['input']+=accbase;sampler['output']+=accbase
dst['animations']=[x for x in dst['animations'] if x['name']!='idle']+[a]
dst['buffers'][0]['byteLength']=len(db)
j=json.dumps(dst,separators=(',',':')).encode();j+=b' '*((-len(j))%4);db+=b'\0'*((-len(db))%4)
out=root/'.cache/male-improved/duo_male_idle.glb';out.parent.mkdir(parents=True,exist_ok=True)
out.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(j)+8+len(db))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(db),b'BIN\0')+db)
