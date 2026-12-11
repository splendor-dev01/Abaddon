// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { gb, gbGeo } from '../core/geom';
import { scene } from '../core/renderer';
import { col } from '../core/util';
import { DATA } from '../data/load';
import { i16 } from '../data/nyc';
import { pip } from './collision';
import { addDetail } from './surfaces';
/* ---------- land ---------- */
export const LAND = [];
{
  const a = i16(DATA.land);
  let i = 0;
  for (const [nm, n] of DATA.landNames) {
    const end = i + n,
      polys = [];
    while (i < end) {
      const rc = a[i++],
        rings = [];
      for (let r = 0; r < rc; r++) {
        const vc = a[i++],
          ring = new Float32Array(vc * 2);
        for (let k = 0; k < vc; k++) {
          ring[k * 2] = a[i + k * 2];
          ring[k * 2 + 1] = a[i + k * 2 + 1];
        }
        i += vc * 2;
        rings.push(ring);
      }
      polys.push(rings);
    }
    LAND.push({ name: nm, polys });
  }
}
export const MANH = LAND.find((l) => l.name === 'Manhattan');
export function onLand(x, z) {
  const y = -z;
  for (const p of MANH.polys) {
    if (pip(p[0], x, y)) {
      let hole = false;
      for (let r = 1; r < p.length; r++) if (pip(p[r], x, y)) hole = true;
      if (!hole) return true;
    }
  }
  return false;
}
export function shapeFrom(rings) {
  const pts = [];
  const o = rings[0];
  for (let k = 0; k < o.length / 2; k++) pts.push(new T.Vector2(o[k * 2], o[k * 2 + 1]));
  const s = new T.Shape(pts);
  for (let r = 1; r < rings.length; r++) {
    const h = [];
    const q = rings[r];
    for (let k = 0; k < q.length / 2; k++) h.push(new T.Vector2(q[k * 2], q[k * 2 + 1]));
    s.holes.push(new T.Path(h));
  }
  return s;
}
export function buildLand() {
  for (const L of LAND) {
    const shapes = L.polys.map(shapeFrom);
    const g = new T.ShapeGeometry(shapes);
    const m = new T.Mesh(
      g,
      // the open ground between buildings and kerbs is sidewalk: concrete slabs (Poly Haven CC0)
      addDetail(
        new T.MeshStandardMaterial({
          color: col(L.name === 'Manhattan' ? '#8f908b' : L.name === 'New Jersey' ? '#6f7a66' : '#7f8279'),
          // pushed back in depth: the street-level district's ground lies 2 cm above this plane, and without the
          // offset the plane won the depth test far from the camera and showed through the roads
          polygonOffset: true,
          polygonOffsetFactor: 4,
          polygonOffsetUnits: 8,
        }),
        { mode: 'world', id: 'concrete_pavement', strength: L.name === 'Manhattan' ? 1 : 0.4 },
      ),
    );
    m.rotation.x = -Math.PI / 2;
    m.receiveShadow = true;
    scene.add(m);
    // seawall
    const b = gb();
    const sw = col('#5d584f');
    for (const p of L.polys) {
      const o = p[0],
        n = o.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const x0 = o[i * 2],
          z0 = -o[i * 2 + 1],
          x1 = o[j * 2],
          z1 = -o[j * 2 + 1];
        b.p.push(x0, 0, z0, x1, -2.2, z1, x1, 0, z1, x0, 0, z0, x0, -2.2, z0, x1, -2.2, z1);
        const ex = x1 - x0,
          ez = z1 - z0,
          l = Math.hypot(ex, ez) || 1;
        for (let k = 0; k < 6; k++) {
          b.n.push(ez / l, 0, -ex / l);
          b.c.push(sw.r, sw.g, sw.b);
        }
      }
    }
    const wm = new T.Mesh(gbGeo(b), new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }));
    scene.add(wm);
  }
  // parks
  for (const [nm, poly] of DATA.parks) {
    const s = new T.Shape(poly.map((p) => new T.Vector2(p[0], p[1])));
    const m = new T.Mesh(
      new T.ShapeGeometry(s),
      new T.MeshStandardMaterial({
        color: col('#476b35'),
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.03;
    m.receiveShadow = true;
    scene.add(m);
  }
}
export const PARKS = DATA.parks.map(([nm, poly]) => {
  const r = new Float32Array(poly.length * 2);
  poly.forEach((p, i) => {
    r[i * 2] = p[0];
    r[i * 2 + 1] = -p[1];
  });
  return { name: nm, ring: r };
});
export const inPark = (x, z) => PARKS.some((p) => pip(p.ring, x, z));
