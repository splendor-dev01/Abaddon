// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { clamp, hash01 } from '../core/util';
import { DATA } from '../data/load';
import { i16 } from '../data/nyc';
/* ---------- buildings ---------- */
export function ringArea(r) {
  let a = 0;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) a += r[j * 2] * r[i * 2 + 1] - r[i * 2] * r[j * 2 + 1];
  return a / 2;
}
export function pickVariant(h, i) {
  const r = hash01(i * 3 + 1);
  if (h < 20) return r < 0.42 ? 0 : r < 0.72 ? 5 : r < 0.9 ? 1 : 4;
  if (h < 60) return r < 0.32 ? 0 : r < 0.58 ? 1 : r < 0.74 ? 5 : r < 0.88 ? 4 : 2;
  if (h < 150) return r < 0.24 ? 1 : r < 0.5 ? 2 : r < 0.7 ? 3 : r < 0.86 ? 4 : 6;
  return r < 0.38 ? 2 : r < 0.66 ? 3 : r < 0.82 ? 6 : 1;
}
export function decodeB(s, base) {
  const a = i16(s),
    out = [];
  let i = 0,
    id = base;
  while (i < a.length) {
    const h = Math.max(3, a[i] / 10),
      rc = a[i + 1];
    i += 2;
    const rings = [];
    for (let r = 0; r < rc; r++) {
      const n = a[i++];
      const ring = new Float32Array(n * 2);
      for (let k = 0; k < n; k++) {
        ring[k * 2] = a[i + k * 2];
        ring[k * 2 + 1] = -a[i + k * 2 + 1];
      }
      i += n * 2;
      rings.push(ring);
    }
    const o = rings[0];
    let minx = 1e9,
      maxx = -1e9,
      minz = 1e9,
      maxz = -1e9,
      cx = 0,
      cz = 0;
    const n = o.length / 2;
    for (let k = 0; k < n; k++) {
      const x = o[k * 2],
        z = o[k * 2 + 1];
      if (x < minx) minx = x;
      if (x > maxx) maxx = x;
      if (z < minz) minz = z;
      if (z > maxz) maxz = z;
      cx += x;
      cz += z;
    }
    const b = {
      id,
      h,
      rings,
      minx,
      maxx,
      minz,
      maxz,
      cx: cx / n,
      cz: cz / n,
      area: Math.abs(ringArea(o)),
      v: pickVariant(h, id),
      ou: Math.floor(hash01(id * 7) * 4) / 4,
      ov: Math.floor(hash01(id * 11) * 5) / 5,
      sr: hash01(id * 13) < 0.5 ? 0 : 0.5,
    };
    out.push(b);
    id++;
  }
  return out;
}
export const BLD = decodeB(DATA.bld, 0),
  LODB = decodeB(DATA.lod, 100000);
/* collision grid */
export const CG = 30,
  cgrid = new Map();
BLD.forEach((b, bi) => {
  for (let i = Math.floor(b.minx / CG); i <= Math.floor(b.maxx / CG); i++)
    for (let j = Math.floor(b.minz / CG); j <= Math.floor(b.maxz / CG); j++) {
      const k = i * 65536 + j;
      let l = cgrid.get(k);
      if (!l) {
        l = [];
        cgrid.set(k, l);
      }
      l.push(bi);
    }
});
export function pip(r, x, z) {
  let ins = false;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2],
      zi = r[i * 2 + 1],
      xj = r[j * 2],
      zj = r[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
}
export function inBuilding(b, x, z) {
  if (x < b.minx || x > b.maxx || z < b.minz || z > b.maxz) return false;
  if (!pip(b.rings[0], x, z)) return false;
  for (let r = 1; r < b.rings.length; r++) if (pip(b.rings[r], x, z)) return false;
  return true;
}
export const _ne = { d: 0, x: 0, z: 0 };
export function nearestEdge(b, x, z) {
  let bd = 1e18,
    bx = 0,
    bz = 0;
  for (const r of b.rings) {
    const n = r.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = r[j * 2],
        az = r[j * 2 + 1],
        ex = r[i * 2] - ax,
        ez = r[i * 2 + 1] - az,
        l2 = ex * ex + ez * ez;
      let t = l2 > 0 ? ((x - ax) * ex + (z - az) * ez) / l2 : 0;
      t = clamp(t, 0, 1);
      const px = ax + ex * t,
        pz = az + ez * t,
        d = (px - x) * (px - x) + (pz - z) * (pz - z);
      if (d < bd) {
        bd = d;
        bx = px;
        bz = pz;
      }
    }
  }
  _ne.d = Math.sqrt(bd);
  _ne.x = bx;
  _ne.z = bz;
  return _ne;
}
export function forNear(x, z, r, fn) {
  const i0 = Math.floor((x - r) / CG),
    i1 = Math.floor((x + r) / CG),
    j0 = Math.floor((z - r) / CG),
    j1 = Math.floor((z + r) / CG);
  for (let i = i0; i <= i1; i++)
    for (let j = j0; j <= j1; j++) {
      const l = cgrid.get(i * 65536 + j);
      if (l) for (const bi of l) fn(BLD[bi]);
    }
}
/** Other solid things fighters are pushed out of (parked cars): fn(f, r) moves f out. */
import { pushOutPosts } from './posts';
export const PUSHERS: ((f: { x: number; z: number }, r: number) => void)[] = [];
export function pushOut(f, r) {
  let seen = null;
  forNear(f.x, f.z, r, (b) => {
    if (f.x < b.minx - r || f.x > b.maxx + r || f.z < b.minz - r || f.z > b.maxz + r) return;
    const ins = inBuilding(b, f.x, f.z);
    const e = nearestEdge(b, f.x, f.z);
    if (ins) {
      let dx = e.x - f.x,
        dz = e.z - f.z;
      const d = Math.hypot(dx, dz) || 1;
      f.x = e.x + (dx / d) * r;
      f.z = e.z + (dz / d) * r;
    } else if (e.d < r && e.d > 1e-4) {
      const dx = (f.x - e.x) / e.d,
        dz = (f.z - e.z) / e.d;
      f.x = e.x + dx * r;
      f.z = e.z + dz * r;
    }
  });
  pushOutPosts(f, r);
  for (const p of PUSHERS) p(f, r);
}
export function buildingAt(x, z, y) {
  let hit = false;
  forNear(x, z, 0, (b) => {
    if (!hit && y < b.h + 0.5 && inBuilding(b, x, z)) hit = true;
  });
  return hit;
}
