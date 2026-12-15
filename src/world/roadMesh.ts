// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { gb, gbGeo } from '../core/geom';
import { scene } from '../core/renderer';
import { col } from '../core/util';
import { inPark } from './land';
import { addDetail } from './surfaces';
import { inDistrict } from './district';
import { EDGES, NODES, ROADS, dashes, oneway, rectXZ, ribbon } from './streets';
import { trimRoadEnds } from './roadMarkings';
/** The polyline's runs outside the street-level district (sampled every metre), which draws its own roadbed. */
function outsideDistrict(pts: number[]): number[][] {
  const runs: number[][] = [];
  let cur: number[] = [];
  const flush = () => {
    if (cur.length >= 4) runs.push(cur);
    cur = [];
  };
  for (let k = 0; k < pts.length / 2 - 1; k++) {
    const ax = pts[k * 2],
      az = pts[k * 2 + 1],
      bx = pts[k * 2 + 2],
      bz = pts[k * 2 + 3];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
    for (let i = k === 0 ? 0 : 1; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n,
        z = az + ((bz - az) * i) / n;
      if (inDistrict(x, z)) flush();
      // keep a run's first and last sample in each segment, so long ribbons and dashes stay long
      else if (cur.length < 2 || i === n || inDistrict(ax + ((bx - ax) * (i + 1)) / n, az + ((bz - az) * (i + 1)) / n))
        cur.push(x, z);
    }
  }
  flush();
  return runs;
}
const clipRuns = (pts: number[]) => (inDistrictAny(pts) ? outsideDistrict(pts) : [pts]);
function inDistrictAny(pts: number[]) {
  for (let i = 0; i < pts.length; i += 2) if (inDistrict(pts[i], pts[i + 1])) return true;
  // long segments can cross the window without a vertex in it
  for (let i = 0; i < pts.length - 2; i += 2)
    for (let t = 0.1; t < 1; t += 0.1)
      if (inDistrict(pts[i] + (pts[i + 2] - pts[i]) * t, pts[i + 1] + (pts[i + 3] - pts[i + 1]) * t)) return true;
  return false;
}

export function buildRoads() {
  const A = gb(),
    M = gb();
  const asph = [col('#2a2d33'), col('#2f3238'), col('#33363c'), col('#2c2f35'), col('#b9ae95'), col('#3a3d42')];
  // worn thermoplastic: about half the light, not fresh paper white
  const white = col('#c4c1b8'),
    yellow = col('#c29e3c');
  const order = ROADS.slice().sort((a, b) => b.cls - a.cls);
  for (const r of order) {
    if (r.cls === 5 && !inPark(r.pts[0], r.pts[1]) && !r.inD) continue;
    const c = asph[r.cls - 1] || asph[2];
    for (const pts of clipRuns(r.pts)) ribbon(A, pts, r.w / 2, r.cls === 5 ? 0.045 : 0.05 + 0.004 * (3 - Math.min(3, r.cls)), c);
  }
  for (const r of ROADS) {
    if (!r.inD) continue;
    // lane markings and crosswalks stay in the district too: they sit above its roadbed
    for (const pts of [r.pts]) if (r.cls === 2 || r.cls === 1) {
      const two = r.cls === 1 || r.name === 'Park Ave' || r.name === '12th Ave' || r.name === 'York Ave';
      if (two) {
        dashes(M, pts, 0.25, 60, 0, 0.14, 0.075, yellow);
        dashes(M, pts, -0.25, 60, 0, 0.14, 0.075, yellow);
        dashes(M, pts, r.w / 4, 3, 6, 0.14, 0.075, white);
        dashes(M, pts, -r.w / 4, 3, 6, 0.14, 0.075, white);
      } else {
        for (const o of [-r.w / 6, r.w / 6]) dashes(M, pts, o, 3, 6, 0.14, 0.075, white);
      }
    }
  }
  // Local numbered one-way streets also need lane separation. Use the existing road mesh and paint material;
  // leave unclassified/two-way streets alone rather than inventing a traffic pattern. Pull the paint back from
  // each graph endpoint to keep crosswalks and junctions clear. No new meshes or per-frame work.
  for (const r of ROADS) {
    if (!r.inD || r.cls !== 3 || r.pts.length < 4) continue;
    const n = r.pts.length;
    if (!oneway(r, r.pts[n - 2] - r.pts[0], r.pts[n - 1] - r.pts[1])) continue;
    const middle = trimRoadEnds(r.pts, 9);
    if (middle.length >= 4) dashes(M, middle, 0, 3, 6, 0.14, 0.075, white);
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
    // the asphalt's grain shows through the paint, so markings look worn and part of the road
    addDetail(
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.75,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
      { mode: 'world', id: 'asphalt_02', strength: 0.7 },
    ),
  );
  mm.receiveShadow = true;
  scene.add(mm);
}
