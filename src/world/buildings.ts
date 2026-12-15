// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { G, MAT_LIT, gb, gbAdd, gbGeo } from '../core/geom';
import { col, hash01 } from '../core/util';
import { WALLMAT, WallBuf, cityStyle } from './cityFacade';
import { inBuilding, ringArea } from './collision';
import { addDetail } from './surfaces';
/* ---------- facades: drawn per pixel by the city facade shader (cityFacade.ts) ----------
   The earlier canvas textures (one repeating 16 m pattern per variant, a plain-colour box beyond the detail range)
   were replaced by cityFacade.ts, which gives every building at every distance its own floors, windows,
   storefronts and night lighting. */
export const ROOFMAT = addDetail(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { mode: 'world', id: 'concrete_wall_003', strength: 0.45 });
/** Kept for main.ts: the facade materials are ready at import. */
export function initFacades() {}
/* ---------- building geometry ---------- */
export function roofTris(C, b, c) {
  const toV = (r) => {
    const a = [];
    for (let k = 0; k < r.length / 2; k++) a.push(new T.Vector2(r[k * 2], r[k * 2 + 1]));
    return a;
  };
  const outer = toV(b.rings[0]),
    holes = b.rings.slice(1).map(toV);
  let faces;
  try {
    faces = T.ShapeUtils.triangulateShape(
      outer.slice(),
      holes.map((h) => h.slice()),
    );
  } catch (e) {
    return;
  }
  const all = outer.concat(...holes);
  for (const f of faces) {
    let a = all[f[0]],
      p = all[f[1]],
      q = all[f[2]];
    if (!a || !p || !q) continue;
    const ny = (p.y - a.y) * (q.x - a.x) - (p.x - a.x) * (q.y - a.y);
    if (ny < 0) {
      const t = p;
      p = q;
      q = t;
    }
    for (const v of [a, p, q]) {
      C.p.push(v.x, b.h, v.y);
      C.n.push(0, 1, 0);
      C.c.push(c.r, c.g, c.b);
    }
  }
}
export function mkGeo(A, uv) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(A.p, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(A.n, 3));
  if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(A.u, 2));
  if (A.c && A.c.length) g.setAttribute('color', new T.Float32BufferAttribute(A.c, 3));
  g.computeBoundingSphere();
  return g;
}
// Manhattan roofs from above: black tar, grey and white membranes, gravel
export const ROOFC = ['#3b3b3e', '#4f4f50', '#5f5d59', '#77746d', '#8f8c85', '#a8a69f', '#46443f'].map((h) => col(h));
/** One block or tile of buildings. mode: 'hi' (with rooftop structures, casting shadows), 'lo', or 'far'. */
/** Incremental CPU builder. It retains one set of buffers and produces the same three
 * batched meshes as the synchronous path, without exposing a half-built tile. */
export function buildingJob(list, mode) {
  const hi = mode === 'hi',
    grp = new T.Group();
  const W = new WallBuf(),
    C = { p: [], n: [], c: [] },
    P = hi ? gb() : null;
  let cursor = 0;
  function step(count = 1) {
    const end = Math.min(list.length, cursor + count);
    while (cursor < end) {
      const b = list[cursor++];
    if (mode === 'lo' && b.h < 14) continue;
    const st = cityStyle(b);
    for (let r = 0; r < b.rings.length; r++) {
      const ring = b.rings[r],
        n = ring.length / 2,
        A = ringArea(ring),
        hole = r > 0;
      let per = 0;
      const s = Math.sign(A) * (hole ? -1 : 1);
      for (let k = 0; k < n; k++) {
        const x0 = ring[k * 2],
          z0 = ring[k * 2 + 1],
          x1 = ring[((k + 1) % n) * 2],
          z1 = ring[((k + 1) % n) * 2 + 1],
          ex = x1 - x0,
          ez = z1 - z0,
          len = Math.hypot(ex, ez);
        if (len < 0.2) continue;
        const nx = (s * ez) / len,
          nz = (-s * ex) / len,
          flip = s > 0;
        W.quad(x0, z0, x1, z1, 0, b.h, per, per + len, flip, nx, nz, st, b.h);
        per += len;
      }
    }
    roofTris(C, b, ROOFC[(b.id * 7 + 3) % ROOFC.length]);
    if (hi) {
      const hv = hash01(b.id * 5 + 3);
      if (b.h > 18 && b.h < 95 && b.area > 220 && hv < 0.3 && inBuilding(b, b.cx, b.cz)) {
        const x = b.cx,
          z = b.cz,
          y = b.h;
        for (const [ox, oz] of [
          [-1.3, -1.3],
          [1.3, -1.3],
          [-1.3, 1.3],
          [1.3, 1.3],
        ])
          gbAdd(P, G.box, x + ox, y + 1.6, z + oz, '#3a3530', { sx: 0.18, sy: 3.2, sz: 0.18 });
        gbAdd(P, G.cyl12, x, y + 5.3, z, '#7b5a3d', { sx: 2.1, sy: 4.2, sz: 2.1 });
        gbAdd(P, G.cone12, x, y + 8.1, z, '#4c3a2b', { sx: 2.2, sy: 1.4, sz: 2.2 });
      } else if (b.area > 300 && b.h > 12 && inBuilding(b, b.cx, b.cz)) {
        gbAdd(P, G.box, b.cx, b.h + 1, b.cz, '#9a9ea6', { sx: 4 + hv * 6, sy: 2, sz: 3 + hv * 4 });
      }
      if (b.h > 170 && inBuilding(b, b.cx, b.cz))
        gbAdd(P, G.cyl, b.cx, b.h + 14, b.cz, '#b8bcc4', { sx: 0.5, sy: 28, sz: 0.5 });
    }
  }
    return cursor >= list.length;
  }
  function finish() {
  if (cursor < list.length) throw new Error('building job not complete');
  if (W.p.length) {
    const m = new T.Mesh(W.geometry(), WALLMAT);
    m.castShadow = hi;
    m.receiveShadow = hi;
    grp.add(m);
  }
  if (hi && P.p.length) {
    const m = new T.Mesh(gbGeo(P), MAT_LIT);
    m.castShadow = true;
    grp.add(m);
  }
  if (C.p.length) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(C.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(C.n, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(C.c, 3));
    g.computeBoundingSphere();
    const m = new T.Mesh(g, ROOFMAT);
    m.receiveShadow = hi;
    m.castShadow = hi;
    grp.add(m);
  }
  return grp;
  }
  return { step, finish };
}
export function buildBuildings(list, mode) {
  const job = buildingJob(list, mode);
  job.step(list.length);
  return job.finish();
}
export function disposeGroup(g) {
  g.traverse((o: any) => {
    if (o.isMesh && o.geometry) o.geometry.dispose();
  });
  if (g.parent) g.parent.remove(g);
}
