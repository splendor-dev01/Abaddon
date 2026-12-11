// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { gb, gbGeo } from '../core/geom';
import { scene } from '../core/renderer';
import { col } from '../core/util';
import { inPark } from './land';
import { addDetail } from './surfaces';
import { EDGES, NODES, ROADS, dashes, rectXZ, ribbon } from './streets';
export function buildRoads() {
  const A = gb(),
    M = gb();
  const asph = [col('#2a2d33'), col('#2f3238'), col('#33363c'), col('#2c2f35'), col('#b9ae95'), col('#3a3d42')];
  const white = col('#e6e2d6'),
    yellow = col('#e8c34a');
  const order = ROADS.slice().sort((a, b) => b.cls - a.cls);
  for (const r of order) {
    if (r.cls === 5 && !inPark(r.pts[0], r.pts[1]) && !r.inD) continue;
    const c = asph[r.cls - 1] || asph[2];
    ribbon(A, r.pts, r.w / 2, r.cls === 5 ? 0.045 : 0.05 + 0.004 * (3 - Math.min(3, r.cls)), c);
  }
  for (const r of ROADS) {
    if (!r.inD) continue;
    if (r.cls === 2 || r.cls === 1) {
      const two = r.cls === 1 || r.name === 'Park Ave' || r.name === '12th Ave' || r.name === 'York Ave';
      if (two) {
        dashes(M, r.pts, 0.25, 60, 0, 0.14, 0.075, yellow);
        dashes(M, r.pts, -0.25, 60, 0, 0.14, 0.075, yellow);
        dashes(M, r.pts, r.w / 4, 3, 6, 0.14, 0.075, white);
        dashes(M, r.pts, -r.w / 4, 3, 6, 0.14, 0.075, white);
      } else {
        for (const o of [-r.w / 6, r.w / 6]) dashes(M, r.pts, o, 3, 6, 0.14, 0.075, white);
      }
    }
  }
  // crosswalks + stop bars at district intersections
  for (const nd of NODES) {
    if (!nd.inD) continue;
    const ce = nd.e.map((i) => EDGES[i]).filter((e) => e.cls <= 3);
    if (ce.length < 3) continue;
    for (const e of ce) {
      const atA = NODES[e.a] === nd;
      const p = e.pts,
        n = p.length / 2;
      let dx, dz;
      if (atA) {
        dx = p[2] - p[0];
        dz = p[3] - p[1];
      } else {
        dx = p[n * 2 - 4] - p[n * 2 - 2];
        dz = p[n * 2 - 3] - p[n * 2 - 1];
      }
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      let other = 0;
      for (const o of ce) if (o !== e) other = Math.max(other, o.w);
      const d0 = other / 2 + 2.2;
      const nx = -dz,
        nz = dx;
      for (let t = -e.w / 2 + 0.8; t <= e.w / 2 - 0.6; t += 1.25)
        rectXZ(M, nd.x + dx * d0 + nx * t, nd.z + dz * d0 + nz * t, dx, dz, 3, 0.6, 0.08, white);
      rectXZ(M, nd.x + dx * (d0 + 2.6), nd.z + dz * (d0 + 2.6), nx, nz, e.w - 0.6, 0.4, 0.08, white);
    }
  }
  const am = new T.Mesh(
    gbGeo(A),
    addDetail(
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.62, // damp asphalt picks up the sky and lamp light
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      { mode: 'world', id: 'asphalt_02', strength: 0.55 },
    ),
  );
  am.receiveShadow = true;
  scene.add(am);
  const mm = new T.Mesh(
    gbGeo(M),
    new T.MeshStandardMaterial({
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  mm.receiveShadow = true;
  scene.add(mm);
}
