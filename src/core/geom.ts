// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { col } from './util';
/* geometry helpers */
export const G = {
  box: new T.BoxGeometry(1, 1, 1).toNonIndexed(),
  sph: new T.SphereGeometry(1, 10, 8).toNonIndexed(),
  cyl: new T.CylinderGeometry(1, 1, 1, 8).toNonIndexed(),
  cyl12: new T.CylinderGeometry(1, 1, 1, 12).toNonIndexed(),
  cone: new T.ConeGeometry(1, 1, 6).toNonIndexed(),
  cone12: new T.ConeGeometry(1, 1, 12).toNonIndexed(),
  ico: new T.IcosahedronGeometry(1, 0),
  ico1: new T.IcosahedronGeometry(1, 1),
  oct: new T.OctahedronGeometry(1, 0),
  tor: new T.TorusGeometry(1, 0.12, 6, 18).toNonIndexed(),
};
export const _m = new T.Matrix4(),
  _q = new T.Quaternion(),
  _e = new T.Euler(),
  _v = new T.Vector3(),
  _s = new T.Vector3();
export function gb() {
  return { p: [], n: [], c: [] };
}
export function gbAdd(b, geo, x, y, z, color, o) {
  o = o || {};
  const g = geo.clone();
  _e.set(o.rx || 0, o.ry || 0, o.rz || 0);
  _q.setFromEuler(_e);
  _v.set(x, y, z);
  _s.set(o.sx || 1, o.sy || 1, o.sz || 1);
  _m.compose(_v, _q, _s);
  g.applyMatrix4(_m);
  const pa = g.attributes.position.array,
    na = g.attributes.normal.array,
    cc = color.isColor ? color : col(color);
  for (let i = 0; i < pa.length; i++) {
    b.p.push(pa[i]);
    b.n.push(na[i]);
  }
  for (let i = 0; i < pa.length / 3; i++) b.c.push(cc.r, cc.g, cc.b);
  g.dispose();
}
export function gbGeo(b) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3));
  g.computeBoundingSphere();
  return g;
}
export const MAT_LIT = new T.MeshStandardMaterial({ vertexColors: true });
export const MAT_GLOW = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
