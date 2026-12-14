// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { G, gb, gbAdd, gbGeo } from '../core/geom';
import { scene } from '../core/renderer';
import { TAU, hash01, isTouch, lerp, mulberry } from '../core/util';
import { AW, BW, TS, inDist } from '../data/nyc';
import { ENV, LAMP_OFF, LAMP_ON, QUAL, envHooks } from '../environment/env';
import { forNear, inBuilding, nearestEdge, pip } from './collision';
import { PARKS } from './land';
import { NODES, ROADS, nearestRoad } from './streets';
import { groundAt, inDistrict } from './district';
import { KEY, tagShadow } from '../environment/shadows';
import { addPosts, type Post } from './posts';
/* ---------- street furniture (instanced) ---------- */
export function instanced(geoBuilder, mat, count) {
  const g = geoBuilder();
  const m = new T.InstancedMesh(g, mat, Math.max(1, count));
  m.count = 0;
  // street furniture casts (tagged 'prop' so the shadow profiles can pick it: environment/shadows.ts); unlit glow
  // parts are switched off again by their callers
  m.castShadow = !(mat as any).isMeshBasicMaterial;
  m.receiveShadow = !(mat as any).isMeshBasicMaterial;
  tagShadow(m, 'prop');
  scene.add(m);
  return m;
}
export const _o = new T.Object3D(),
  _col = new T.Color();
export const FURN: any = {};
export function treeGeo() {
  // Street-tree canopy: a tapered trunk with several offset lobes of varied greens (vertex colours)
  // instead of one big icosphere — reads as foliage mass at distance without leaf cards on the
  // instanced geometry. Style target: references/environmental-lighting.md + city-architecture.md.
  const b = gb();
  gbAdd(b, G.cyl, 0, 1.55, 0, '#5c4530', { sx: 0.17, sy: 3.1, sz: 0.17 });
  gbAdd(b, G.cyl, 0, 3.1, 0, '#54402c', { sx: 0.11, sy: 1.1, sz: 0.11, rz: 0.18 });
  const greens = ['#41602e', '#4c6c35', '#38542a', '#587a3d', '#2f4823', '#4a6630'];
  const lobes: [number, number, number, number, number][] = [
    [0, 4.35, 0, 1.55, 1.15],
    [0.95, 4.05, 0.55, 1.15, 0.9],
    [-0.9, 4.15, -0.5, 1.1, 0.88],
    [0.55, 5.15, -0.65, 1.05, 0.85],
    [-0.7, 5.05, 0.6, 1.0, 0.82],
    [0.15, 5.85, 0.1, 0.95, 0.75],
    [1.25, 4.75, -0.15, 0.8, 0.66],
    [-1.3, 4.6, 0.15, 0.78, 0.64],
    [0.35, 3.6, -0.95, 0.85, 0.7],
    [-0.45, 3.7, 1.0, 0.82, 0.68],
  ];
  // G.ico (20 faces) per lobe: silhouette and colour variation carry the look — this geometry is
  // instanced thousands of times, so the triangle budget matters more than lobe smoothness.
  // phones: the six largest lobes (about 60% of the triangles); the canopy keeps its mass and colour variation
  const nl = isTouch ? 6 : lobes.length;
  for (let i = 0; i < nl; i++) {
    const [x, y, z, s, sy] = lobes[i];
    gbAdd(b, G.ico, x, y, z, greens[i % greens.length], { sx: s, sy, sz: s, ry: i * 0.7 });
  }
  return gbGeo(b);
}
export function lampGeo() {
  const b = gb();
  gbAdd(b, G.cyl, 0, 3.8, 0, '#3b4049', { sx: 0.09, sy: 7.6, sz: 0.09 });
  gbAdd(b, G.box, 0, 7.6, 0.9, '#3b4049', { sx: 0.1, sy: 0.1, sz: 1.9 });
  gbAdd(b, G.box, 0, 7.5, 1.85, '#2f333b', { sx: 0.4, sy: 0.16, sz: 0.7 });
  return gbGeo(b);
}
export function lampGlowGeo() {
  const b = gb();
  gbAdd(b, G.box, 0, 7.4, 1.85, '#ffffff', { sx: 0.32, sy: 0.04, sz: 0.55 });
  return gbGeo(b);
}
export function sigPoleGeo() {
  const b = gb();
  gbAdd(b, G.cyl, 0, 3, 0, '#40454e', { sx: 0.13, sy: 6, sz: 0.13 });
  gbAdd(b, G.box, 0, 5.9, 2.2, '#40454e', { sx: 0.12, sy: 0.12, sz: 4.4 });
  gbAdd(b, G.box, 0, 5.2, 3.6, '#1d2026', { sx: 0.42, sy: 1.15, sz: 0.38 });
  return gbGeo(b);
}
export function sigLightGeo() {
  const b = gb();
  gbAdd(b, G.box, 0, 5.25, 3.4, '#ffffff', { sx: 0.26, sy: 0.26, sz: 0.05 });
  return gbGeo(b);
}
export function hydGeo() {
  const b = gb();
  gbAdd(b, G.cyl, 0, 0.4, 0, '#ffffff', { sx: 0.17, sy: 0.8, sz: 0.17 });
  gbAdd(b, G.cone, 0, 0.88, 0, '#ffffff', { sx: 0.17, sy: 0.16, sz: 0.17 });
  gbAdd(b, G.box, 0, 0.55, 0, '#ffffff', { sx: 0.45, sy: 0.1, sz: 0.1 });
  return gbGeo(b);
}
export const SIGNALS = [];
export function buildFurniture() {
  const q = QUAL[ENV.quality];
  const TSP = ENV.quality === 'low' ? 24 : ENV.quality === 'medium' ? 16 : 12;
  const trees = [],
    lamps = [],
    hyd = [];
  for (const r of ROADS) {
    if (!r.inD) continue;
    const n = r.pts.length / 2;
    let acc = 0,
      accL = 0,
      accH = hash01(r.len * 7) * 40;
    for (let k = 1; k < n; k++) {
      const ax = r.pts[k * 2 - 2],
        az = r.pts[k * 2 - 1],
        ex = r.pts[k * 2] - ax,
        ez = r.pts[k * 2 + 1] - az,
        l = Math.hypot(ex, ez);
      if (l < 1) continue;
      const dx = ex / l,
        dz = ez / l,
        nx = -dz,
        nz = dx;
      for (let s = 0; s < l; s += 1) {
        const x = ax + dx * s,
          z = az + dz * s;
        // the street-level district places its own census trees, lamps and hydrants along the real curbs
        if (!inDist(x, z, -10) || inDistrict(x, z)) continue;
        acc += 1;
        accL += 1;
        accH += 1;
        if (r.cls === 3 && acc >= TSP) {
          acc = 0;
          for (const side of [-1, 1]) {
            if (hash01(Math.floor(x * 13 + z * 7 + side)) < (ENV.quality === 'low' ? 0.3 : 0.5)) {
              const px = x + nx * side * (r.w / 2 + 1.3),
                pz = z + nz * side * (r.w / 2 + 1.3);
              if (!buildingNear(px, pz, 1.2)) trees.push([px, pz, 0.75 + hash01(Math.floor(px * 3 + pz)) * 0.45]);
            }
          }
        }
        if (r.cls <= 2 && accL >= (ENV.quality === 'low' ? 60 : 38)) {
          accL = 0;
          for (const side of [-1, 1]) {
            const px = x + nx * side * (r.w / 2 + 0.8),
              pz = z + nz * side * (r.w / 2 + 0.8);
            if (!buildingNear(px, pz, 0.6)) lamps.push([px, pz, Math.atan2(-nx * side, -nz * side)]);
          }
        }
        if (r.cls <= 3 && accH >= 130) {
          accH = 0;
          const side = hash01(Math.floor(x + z)) < 0.5 ? -1 : 1;
          const px = x + nx * side * (r.w / 2 + 0.9),
            pz = z + nz * side * (r.w / 2 + 0.9);
          if (!buildingNear(px, pz, 0.5)) hyd.push([px, pz]);
        }
      }
    }
  }
  // park trees
  const cp = PARKS[0].ring;
  let minx = 1e9,
    maxx = -1e9,
    minz = 1e9,
    maxz = -1e9;
  for (let k = 0; k < cp.length / 2; k++) {
    minx = Math.min(minx, cp[k * 2]);
    maxx = Math.max(maxx, cp[k * 2]);
    minz = Math.min(minz, cp[k * 2 + 1]);
    maxz = Math.max(maxz, cp[k * 2 + 1]);
  }
  const r = mulberry(55);
  let tries = 0;
  const parkTrees = [];
  while (parkTrees.length < q.trees && tries < q.trees * 8) {
    tries++;
    const x = lerp(minx, maxx, r()),
      z = lerp(minz, maxz, r());
    if (!pip(cp, x, z)) continue;
    if (Math.hypot(x - TS.x, z - TS.z) > 3600) continue;
    const nr = nearestRoad(x, z, 4.5, (rr) => rr.cls >= 4);
    if (nr) continue;
    if (buildingNear(x, z, 2)) continue;
    parkTrees.push([x, z, 1 + r() * 0.7]);
  }
  const bp = PARKS[1].ring;
  {
    let c = 0;
    const rr = mulberry(9);
    let bminx = 1e9,
      bmaxx = -1e9,
      bminz = 1e9,
      bmaxz = -1e9;
    for (let k = 0; k < bp.length / 2; k++) {
      bminx = Math.min(bminx, bp[k * 2]);
      bmaxx = Math.max(bmaxx, bp[k * 2]);
      bminz = Math.min(bminz, bp[k * 2 + 1]);
      bmaxz = Math.max(bmaxz, bp[k * 2 + 1]);
    }
    while (c < 70) {
      const x = lerp(bminx, bmaxx, rr()),
        z = lerp(bminz, bmaxz, rr());
      if (pip(bp, x, z)) {
        parkTrees.push([x, z, 0.9 + rr() * 0.3]);
        c++;
      }
    }
  }
  const all = trees.concat(parkTrees);
  // Trees in 160 m cells, one instanced mesh per cell sharing one geometry and material: each cell has its own bounds,
  // so the renderer skips the cells out of view and, above all, out of the sun's shadow box (about 90 m around the
  // player). As a single mesh, every tree in the city went through the shadow pass every frame.
  const CELL = 160,
    cells = new Map<string, number[]>();
  all.forEach((t, i) => {
    const k = Math.floor(t[0] / CELL) + ',' + Math.floor(t[1] / CELL);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(i);
  });
  const tGeo = treeGeo(),
    tMat = new T.MeshStandardMaterial({ vertexColors: true });
  FURN.treeCells = [];
  for (const idx of cells.values()) {
    const m = new T.InstancedMesh(tGeo, tMat, idx.length);
    idx.forEach((i, j) => {
      const t = all[i];
      _o.position.set(t[0], 0, t[1]);
      _o.rotation.set(0, hash01(i) * TAU, 0);
      _o.scale.setScalar(t[2]);
      _o.updateMatrix();
      m.setMatrixAt(j, _o.matrix);
      _col.setHSL(0.25 + hash01(i * 3) * 0.08, 0.45 + hash01(i * 5) * 0.2, 0.32 + hash01(i * 7) * 0.12);
      m.setColorAt(j, _col);
    });
    m.computeBoundingSphere();
    m.castShadow = true; // the shadow profile decides (tree layer)
    m.receiveShadow = true;
    tagShadow(m, 'tree');
    scene.add(m);
    FURN.treeCells.push(m);
  }
  FURN.trees = FURN.treeCells[0] || null;
  for (const m of FURN.treeCells) m.userData.c = m.boundingSphere ? m.boundingSphere.center.clone() : null;
  FURN.lamps = instanced(lampGeo, new T.MeshStandardMaterial({ vertexColors: true }), lamps.length);
  FURN.glow = instanced(lampGlowGeo, new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), lamps.length);
  lamps.forEach((l, i) => {
    _o.position.set(l[0], 0, l[1]);
    _o.rotation.set(0, l[2], 0);
    _o.scale.setScalar(1);
    _o.updateMatrix();
    FURN.lamps.setMatrixAt(i, _o.matrix);
    FURN.glow.setMatrixAt(i, _o.matrix);
  });
  FURN.lamps.count = FURN.glow.count = lamps.length;
  KEY.lamps = lamps as [number, number, number][];
  FURN.hyd = instanced(hydGeo, new T.MeshStandardMaterial({ vertexColors: true }), hyd.length);
  hyd.forEach((h, i) => {
    _o.position.set(h[0], 0, h[1]);
    _o.rotation.set(0, 0, 0);
    _o.scale.setScalar(1);
    _o.updateMatrix();
    FURN.hyd.setMatrixAt(i, _o.matrix);
    FURN.hyd.setColorAt(i, _col.set(hash01(i) < 0.7 ? '#c8352b' : '#e0b72a'));
  });
  FURN.hyd.count = hyd.length;
  // signals
  const poles = [];
  for (const nd of NODES) {
    if (!nd.sig || !nd.inD) continue;
    const off = nd.maxW / 2 + 1.4;
    for (const sg of [
      [1, 1],
      [-1, -1],
    ]) {
      const px = nd.x + AW.x * off * sg[0] + BW.x * off * sg[1],
        pz = nd.z + AW.z * off * sg[0] + BW.z * off * sg[1];
      if (buildingNear(px, pz, 0.4)) continue;
      // head facing avenue traffic (axis 0) and street traffic (axis 1)
      const toAv = Math.atan2(-BW.x * sg[1], -BW.z * sg[1]),
        toSt = Math.atan2(-AW.x * sg[0], -AW.z * sg[0]);
      poles.push([px, pz, toAv, 0]);
      poles.push([px, pz, toSt, 1]);
    }
  }
  FURN.sig = instanced(sigPoleGeo, new T.MeshStandardMaterial({ vertexColors: true }), poles.length);
  FURN.sigL = instanced(sigLightGeo, new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), poles.length);
  poles.forEach((p, i) => {
    _o.position.set(p[0], groundAt(p[0], p[1]), p[1]);
    _o.rotation.set(0, p[2], 0);
    _o.scale.setScalar(1);
    _o.updateMatrix();
    FURN.sig.setMatrixAt(i, _o.matrix);
    FURN.sigL.setMatrixAt(i, _o.matrix);
    FURN.sigL.setColorAt(i, _col.set('#ff3b30'));
    SIGNALS.push(p[3]);
  });
  FURN.sig.count = FURN.sigL.count = poles.length;
  // solid: lamp posts, signal poles, tree trunks and hydrants stop people and cars (world/posts.ts)
  const posts: Post[] = [];
  for (const t of all) posts.push({ x: t[0], z: t[1], r: 0.22 * t[2] });
  for (const l of lamps) posts.push({ x: l[0], z: l[1], r: 0.16 });
  for (const h of hyd) posts.push({ x: h[0], z: h[1], r: 0.22 });
  for (let i = 0; i < poles.length; i += 2) posts.push({ x: poles[i][0], z: poles[i][1], r: 0.18 });
  addPosts('furniture', posts);
  envHooks.push((day, night) => {
    FURN.glow.material.color.copy(night > 0.15 ? LAMP_ON : LAMP_OFF);
  });
}
export function buildingNear(x, z, r) {
  let hit = false;
  forNear(x, z, r, (b) => {
    if (hit) return;
    if (inBuilding(b, x, z) || nearestEdge(b, x, z).d < r) hit = true;
  });
  return hit;
}
export let sigPhaseShown = -1;
export function sigPhase(t): [number, string] {
  const c = t % 40;
  return c < 17 ? [0, 'g'] : c < 20 ? [0, 'y'] : c < 37 ? [1, 'g'] : [1, 'y'];
} // [axis with right of way, state]
export function updSignals(t) {
  if (!FURN.sigL) return;
  const ph = sigPhase(t),
    key = ph[0] * 2 + (ph[1] === 'y' ? 1 : 0);
  if (key === sigPhaseShown) return;
  sigPhaseShown = key;
  for (let i = 0; i < SIGNALS.length; i++) {
    const ax = SIGNALS[i];
    const c = ax === ph[0] ? (ph[1] === 'g' ? '#3cff7a' : '#ffc21e') : '#ff3b30';
    FURN.sigL.setColorAt(i, _col.set(c));
  }
  FURN.sigL.instanceColor.needsUpdate = true;
}

/**
 * Phones: tree cells beyond `far` metres are hidden. Their canopies are a few pixels wide there and half lost in the
 * haze, but every one of them still costs its full triangle count. Called a few times a second.
 */
export function cullTrees(x: number, z: number, far: number) {
  if (!FURN.treeCells) return;
  for (const m of FURN.treeCells) {
    const c = m.userData.c;
    if (c) m.visible = Math.hypot(c.x - x, c.z - z) < far + 80;
  }
}
