"""Fit MakeHuman proxy assets (.mhclo: clothes, hair, eyebrows, eyelashes) to one built body, in Blender.

An .mhclo binds every vertex of its .obj to three base-mesh vertices with barycentric weights plus an offset that is
scaled by the body's own size (x_scale / y_scale / z_scale name two base vertices and the distance between them at
the time the asset was made). Fitting the asset to a morphed body is therefore exact and needs no shrink-wrapping.
Skinning weights are interpolated from the same three reference vertices; `delete_verts` names the body vertices
the asset hides (they become the asset's cover set, so the game can hide that skin).
Everything here is our own code reading CC0 data files.
"""
import os
import bpy
from mathutils import Vector


def parse_mhclo(path):
    d = {'scale': {}, 'refs': [], 'delete': set(), 'dir': os.path.dirname(path)}
    mode = None
    for line in open(path, encoding='utf-8', errors='replace'):
        s = line.split('#', 1)[0].strip()
        if not s:
            continue
        p = s.split()
        if p[0] in ('x_scale', 'y_scale', 'z_scale'):
            d['scale'][p[0][0]] = (int(p[1]), int(p[2]), float(p[3]))
        elif p[0] == 'obj_file':
            d['obj'] = p[1]
        elif p[0] == 'material':
            d['material'] = p[1]
        elif p[0] == 'name':
            d['name'] = p[1]
        elif p[0] == 'verts':
            mode = 'verts'
        elif p[0] == 'delete_verts':
            mode = 'delete'
        elif p[0][0].isalpha():
            pass  # other header keywords may follow 'verts 0' (material, vertexboneweights_file, ...)
        elif mode == 'verts':
            if len(p) == 1:
                d['refs'].append(((int(p[0]), 0, 0), (1.0, 0.0, 0.0), (0.0, 0.0, 0.0)))
            else:
                d['refs'].append(((int(p[0]), int(p[1]), int(p[2])), tuple(map(float, p[3:6])), tuple(map(float, p[6:9]))))
        elif mode == 'delete':
            k = 0
            while k < len(p):
                if k + 2 < len(p) and p[k + 1] == '-':
                    d['delete'].update(range(int(p[k]), int(p[k + 2]) + 1)); k += 3
                else:
                    d['delete'].add(int(p[k])); k += 1
    return d


def parse_mhmat(path):
    out = {}
    for line in open(path, encoding='utf-8', errors='replace'):
        p = line.split()
        if len(p) >= 2 and not p[0].startswith(('#', '//')):
            out[p[0]] = ' '.join(p[1:])
    return out


def load_obj(path):
    V, VT, F = [], [], []
    for line in open(path, encoding='utf-8', errors='replace'):
        if line.startswith('v '):
            V.append(tuple(map(float, line.split()[1:4])))
        elif line.startswith('vt '):
            VT.append(tuple(map(float, line.split()[1:3])))
        elif line.startswith('f '):
            vs, ts = [], []
            for tok in line.split()[1:]:
                q = tok.split('/')
                vs.append(int(q[0]) - 1)
                ts.append(int(q[1]) - 1 if len(q) > 1 and q[1] else -1)
            F.append((vs, ts))
    return V, VT, F


def fit_positions(clo, P):
    """Proxy vertex positions on the morphed base mesh P (MakeHuman space: decimetres, y up)."""
    sc = []
    for ax, k in (('x', 0), ('y', 1), ('z', 2)):
        a, b, s = clo['scale'][ax]
        sc.append(abs(P[a][k] - P[b][k]) / s)
    out = []
    for (i0, i1, i2), (w0, w1, w2), (dx, dy, dz) in clo['refs']:
        a, b, c = P[i0], P[i1], P[i2]
        out.append((w0 * a[0] + w1 * b[0] + w2 * c[0] + dx * sc[0],
                    w0 * a[1] + w1 * b[1] + w2 * c[1] + dy * sc[1],
                    w0 * a[2] + w1 * b[2] + w2 * c[2] + dz * sc[2]))
    return out


def vertex_weights(weights):
    """{bone: [(vert, w)]} -> per base vertex {bone: w}."""
    per = {}
    for bone, pairs in weights.items():
        for i, w in pairs:
            if w > 0:
                per.setdefault(i, {})[bone] = w
    return per


def build_proxy(name, mhclo_path, P, to_blender, shift, per_vertex, arm, alpha=False, max_influences=4):
    clo = parse_mhclo(mhclo_path)
    V, VT, F = load_obj(os.path.join(clo['dir'], clo['obj']))
    if len(V) != len(clo['refs']):
        raise ValueError(f'{mhclo_path}: {len(V)} obj verts but {len(clo["refs"])} mhclo verts')
    pos = [to_blender(p) + shift for p in fit_positions(clo, P)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(pos, [], [vs for vs, _ in F])
    uv = me.uv_layers.new(name='UVMap')
    li = 0
    for vs, ts in F:
        for t in ts:
            uv.data[li].uv = VT[t] if t >= 0 else (0, 0)
            li += 1
    for poly in me.polygons:
        poly.use_smooth = True
    me.validate()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)

    # skinning: blend the reference vertices' bone weights by the binding weights
    groups = {}
    for vi, (refs, ws, _) in enumerate(clo['refs']):
        acc = {}
        for r, w in zip(refs, ws):
            if w <= 0:
                continue
            for bone, bw in per_vertex.get(r, {}).items():
                acc[bone] = acc.get(bone, 0.0) + w * bw
        top = sorted(acc.items(), key=lambda kv: -kv[1])[:max_influences]
        tot = sum(w for _, w in top) or 1.0
        for bone, w in top:
            groups.setdefault(bone, []).append((vi, w / tot))
    for bone, pairs in groups.items():
        vg = ob.vertex_groups.new(name=bone)
        for vi, w in pairs:
            vg.add([vi], w, 'REPLACE')
    ob.parent = arm
    mod = ob.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm

    # material: the asset's own diffuse texture
    mat_info = parse_mhmat(os.path.join(clo['dir'], clo['material']))
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(os.path.join(clo['dir'], mat_info['diffuseTexture']))
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if alpha:
        nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
        mat.blend_method = 'CLIP' if hasattr(mat, 'blend_method') else None
    bsdf.inputs['Roughness'].default_value = 0.8
    me.materials.append(mat)
    return ob, clo['delete']
