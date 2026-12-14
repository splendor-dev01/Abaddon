// Parked cars along the district's real curbs (NYC Planimetric Database curb lines), the way Manhattan streets look:
// nose to tail in the parking lane, 1.2 m off the curb, never within 15 ft (4.6 m) of a hydrant (NYC rule), clear of
// the corners and crosswalks, on the roadbed side of the curb only. The nearest few hundred are drawn with the same
// instanced bodies as the traffic (src/street/traffic.ts templates); they are solid for players and bots.
// Every car, parked or moving, also gets a soft contact shadow on the road, which grounds it at any hour.
import * as T from 'three';
import { isTouch, mulberry } from '../core/util';
import { ENV } from '../environment/env';
import { VEHICLE_PAINTS, VehicleKind, vehicleTemplate } from '../street/traffic';
import { PUSHERS } from './collision';
import { seen } from '../core/cull';
import { camera } from '../core/renderer';
import { DIST } from './district';
import { tagShadow } from '../environment/shadows';
import { STRIP, onStrip } from '../conflict/strip';

export type Slot = { x: number; z: number; yaw: number; kind: VehicleKind; color: number; L: number; W: number; idx: number; hidden?: boolean;
  /** drawn by its real model (vehicles/drive.ts): still solid, but the stand-in is not drawn */
  shown?: boolean };
const SLOTS: Slot[] = [];
const GRID = new Map<number, Slot[]>();
const GC = 24;
const gkey = (x: number, z: number) => Math.floor(x / GC) * 65536 + Math.floor(z / GC);
type Part = 'paint' | 'glass' | 'trim' | 'rubber' | 'ao';
const KINDS: VehicleKind[] = ['sedan', 'suv', 'van', 'taxi'];
const MESH: Partial<Record<VehicleKind, Record<Part, T.InstancedMesh>>> = {};
const MAX = () => (isTouch ? (ENV.quality === 'low' ? 50 : 80) : ENV.quality === 'low' ? 140 : ENV.quality === 'medium' ? 260 : 320);

const PMATS = {
  // phones: the standard model (clearcoat shades every paint pixel twice)
  paint: isTouch
    ? new T.MeshStandardMaterial({ roughness: 0.26, metalness: 0.5 })
    : new T.MeshPhysicalMaterial({ roughness: 0.34, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.1 }),
  glass: isTouch
    ? new T.MeshStandardMaterial({ color: 0x0a0c0f, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.4 })
    : new T.MeshPhysicalMaterial({ color: 0x0a0c0f, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.4 }),
  trim: new T.MeshStandardMaterial({ roughness: 0.55, metalness: 0.4, vertexColors: true }),
  rubber: new T.MeshStandardMaterial({ roughness: 0.85, vertexColors: true }),
};

/** Contact shadow: darkens the road under and just around a car (multiplies what is already drawn). */
export const AO_MAT = new T.MeshBasicMaterial({
  map: aoTexture(),
  transparent: true,
  depthWrite: false,
  fog: false,
  blending: T.CustomBlending,
  blendEquation: T.AddEquation,
  blendSrc: T.ZeroFactor,
  blendDst: T.SrcColorFactor,
  polygonOffset: true,
  polygonOffsetFactor: -3,
  polygonOffsetUnits: -3,
});
function aoTexture() {
  const S = 64,
    c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      // rounded rectangle distance, soft falloff: 0.3 under the car, 1 at the edge of the quad
      const u = Math.abs((x + 0.5) / S - 0.5) * 2,
        v = Math.abs((y + 0.5) / S - 0.5) * 2;
      const d = Math.hypot(Math.max(0, u - 0.55), Math.max(0, v - 0.7)) / 0.45;
      const k = 0.3 + 0.7 * Math.min(1, Math.max(0, d) ** 1.4 + Math.max(0, Math.max(u, v) - 0.98) * 50);
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(Math.min(1, k) * 255);
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.NoColorSpace;
  return t;
}
/** Contact-shadow quad for a vehicle of length L and width W, in its local frame. */
export function aoGeometry(L: number, W: number) {
  const g = new T.PlaneGeometry(W + 1.0, L + 1.0);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.045, 0);
  return g;
}

/** Find the parking slots along every curb of the district. Call once after the district data has loaded. */
/** Counters for checks in the browser (window.__fl.PARKED). */
export const PARKED = { slots: 0, curbs: 0, noSide: 0, rejected: 0 };
export function planParking() {
  const d = DIST.data,
    gi = DIST.gi;
  if (!d || !gi) return;
  const r = mulberry(1907);
  const hyd = new Map<number, [number, number][]>();
  for (const h of d.hydrants) {
    const k = gkey(h[0], h[1]);
    (hyd.get(k) || hyd.set(k, []).get(k)!).push([h[0], h[1]]);
  }
  const nearHydrant = (x: number, z: number, rad: number) => {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const l = hyd.get(gkey(x + i * GC, z + j * GC));
        if (l) for (const h of l) if ((h[0] - x) ** 2 + (h[1] - z) ** 2 < rad * rad) return true;
      }
    return false;
  };
  const taken = (x: number, z: number, rad: number) => {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const l = GRID.get(gkey(x + i * GC, z + j * GC));
        if (l) for (const s of l) if ((s.x - x) ** 2 + (s.z - z) ** 2 < rad * rad) return true;
      }
    return false;
  };
  for (const cu of d.curbs) {
    PARKED.curbs++;
    const n = cu.length / 2;
    // arc length along the curb line
    const acc = [0];
    for (let i = 1; i < n; i++) acc.push(acc[i - 1] + Math.hypot(cu[i * 2] - cu[i * 2 - 2], cu[i * 2 + 1] - cu[i * 2 - 1]));
    const total = acc[n - 1];
    const END = 10; // corners, crosswalks and the no-standing zone before them
    if (total < 2 * END + 5) continue;
    let s = END + r() * 3;
    let seg = 0;
    while (s < total - END) {
      const kind: VehicleKind = r() < 0.1 ? 'taxi' : r() < 0.32 ? 'suv' : r() < 0.1 ? 'van' : 'sedan';
      const tp = vehicleTemplate(kind);
      const half = tp.L / 2;
      const sc = s + half;
      if (sc + half > total - END) break;
      while (seg < n - 2 && acc[seg + 1] < sc) seg++;
      const t = (sc - acc[seg]) / Math.max(1e-6, acc[seg + 1] - acc[seg]);
      const ax = cu[seg * 2],
        az = cu[seg * 2 + 1],
        bx = cu[seg * 2 + 2],
        bz = cu[seg * 2 + 3];
      const px = ax + (bx - ax) * t,
        pz = az + (bz - az) * t;
      const L = Math.hypot(bx - ax, bz - az) || 1;
      const tx = (bx - ax) / L,
        tz = (bz - az) / L;
      // which side is the roadbed (and wide enough for a parking lane plus a travel lane)
      let side = 0;
      for (const sg of [1, -1]) {
        const nx = -tz * sg,
          nz = tx * sg;
        if (gi.isRoad(px + nx * 1.2, pz + nz * 1.2) && !gi.isRaised(px + nx * 1.2, pz + nz * 1.2) && gi.isRoad(px + nx * 5.5, pz + nz * 5.5) && !gi.isRaised(px + nx * 5.5, pz + nz * 5.5)) side = sg;
      }
      const gap = 0.8 + r() * 1.6;
      if (!side) PARKED.noSide++;
      if (side && r() < 0.86) {
        const nx = -tz * side,
          nz = tx * side;
        const off = 0.25 + tp.W / 2;
        const x = px + nx * off,
          z = pz + nz * off;
        // the whole car on the roadbed (curved curbs at corners), away from hydrants and other cars
        const ok =
          [-half + 0.3, half - 0.3].every((o) => gi.isRoad(x + tx * o, z + tz * o) && !gi.isRaised(x + tx * o, z + tz * o)) &&
          !nearHydrant(x, z, 4.6 + half) &&
          !taken(x, z, half + 1.2);
        if (!ok) PARKED.rejected++;
        if (ok) {
          const yaw = Math.atan2(tx, tz) + (r() < 0.5 ? 0 : Math.PI); // parked facing the traffic direction (unknown here)
          const slot: Slot = { x, z, yaw, kind, color: kind === 'taxi' ? 0xf2b705 : VEHICLE_PAINTS[Math.floor(r() * VEHICLE_PAINTS.length)], L: tp.L, W: tp.W, idx: -1 };
          // The Strip (12th Ave, W 32nd to W 40th St) is closed to parking: its lanes are the race course
          const o = onStrip(x, z);
          if (o.d > -30 && o.d < STRIP.len + 40 && o.off < STRIP.half + 3) slot.hidden = true;
          SLOTS.push(slot);
          PARKED.slots++;
          const k = gkey(x, z);
          (GRID.get(k) || GRID.set(k, []).get(k)!).push(slot);
        }
      }
      s += tp.L + gap;
    }
  }
}

export function initParked(scene: T.Scene) {
  if (!SLOTS.length) return;
  const m = MAX();
  for (const k of KINDS) {
    const tp = vehicleTemplate(k);
    const parts = {} as Record<Part, T.InstancedMesh>;
    for (const part of ['paint', 'glass', 'trim', 'rubber', 'ao'] as Part[]) {
      const mesh = new T.InstancedMesh(part === 'ao' ? aoGeometry(tp.L, tp.W) : tp[part], part === 'ao' ? AO_MAT : PMATS[part], m);
      mesh.count = 0;
      mesh.name = `parked:${k}:${part}`;
      mesh.frustumCulled = false;
      mesh.receiveShadow = part !== 'ao';
      // the detailed model casts no shadow: a box per nearby car does (SHADOW_BOX below). As one instanced mesh, every
      // parked car in view, down the whole avenue, used to go through the shadow pass at full detail.
      mesh.castShadow = false;
      if (part === 'ao') mesh.renderOrder = 1;
      scene.add(mesh);
      parts[part] = mesh;
    }
    MESH[k] = parts;
  }
  // shadow-only boxes: drawn into the sun's shadow map, invisible in the view (no colour, no depth)
  const box = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  SHADOW_BOX = new T.InstancedMesh(box, new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), 96);
  SHADOW_BOX.name = 'parked:shadow';
  SHADOW_BOX.count = 0;
  SHADOW_BOX.frustumCulled = false;
  SHADOW_BOX.castShadow = true;
  tagShadow(SHADOW_BOX, 'car');
  scene.add(SHADOW_BOX);
}
let SHADOW_BOX: T.InstancedMesh | null = null;
/** Roof height of each kind, for its shadow box (m). */
const ROOF: Record<string, number> = { sedan: 1.42, taxi: 1.5, suv: 1.78, van: 2.05 };
/** Parked cars within this distance of the camera cast a shadow (beyond it the shadow is a few pixels). */
const SHADOW_R = 70;

const _m = new T.Matrix4(),
  _q = new T.Quaternion(),
  _p = new T.Vector3(),
  _s = new T.Vector3(1, 1, 1),
  _up = new T.Vector3(0, 1, 0),
  _sb = new T.Vector3(),
  _c = new T.Color();
let at = { x: 1e9, z: 1e9 };
/** Show the parked cars nearest (x, z). Cheap when the player has not moved far. */
export function updParked(x: number, z: number) {
  if (!SLOTS.length || !MESH.sedan) return;
  if ((x - at.x) ** 2 + (z - at.z) ** 2 < 15 * 15) return;
  at = { x, z };
  const R = isTouch ? 150 : ENV.quality === 'low' ? 160 : ENV.quality === 'medium' ? 220 : 300;
  const near: [number, Slot][] = [];
  for (let i = Math.floor((x - R) / GC); i <= Math.floor((x + R) / GC); i++)
    for (let j = Math.floor((z - R) / GC); j <= Math.floor((z + R) / GC); j++) {
      const l = GRID.get(i * 65536 + j);
      if (l) for (const s of l) near.push([(s.x - x) ** 2 + (s.z - z) ** 2, s]);
    }
  near.sort((a, b) => a[0] - b[0]);
  const m = MAX();
  const per: Record<string, number> = {};
  ACTIVE.length = 0;
  for (let n = 0; n < near.length && ACTIVE.length < m * KINDS.length; n++) {
    const sl = near[n][1];
    if ((per[sl.kind] = (per[sl.kind] || 0) + 1) > m) continue;
    ACTIVE.push(sl);
  }
}
/** The parked cars near the player (updParked); drawParked draws those somebody can see. */
const ACTIVE: Slot[] = [];
/** Per frame, right before rendering: cars in view, or casting a shadow into it (high quality only). */
export function drawParked() {
  if (!MESH.sedan) return;
  const casts = ENV.quality === 'high' && !isTouch;
  const n: Record<string, number> = {};
  for (const k of KINDS) n[k] = 0;
  let nb = 0;
  const cx = camera.position.x,
    cz = camera.position.z;
  for (const sl of ACTIVE) {
    if (casts && SHADOW_BOX && nb < 96 && !sl.hidden && !sl.shown && (sl.x - cx) ** 2 + (sl.z - cz) ** 2 < SHADOW_R * SHADOW_R && seen(sl.x, 0.8, sl.z, sl.L / 2 + 0.5, true)) {
      _p.set(sl.x, 0.02, sl.z);
      _q.setFromAxisAngle(_up, sl.yaw);
      _sb.set(sl.W * 0.92, ROOF[sl.kind] || 1.5, sl.L * 0.95);
      _m.compose(_p, _q, _sb);
      SHADOW_BOX.setMatrixAt(nb++, _m);
    }
    if (sl.hidden || sl.shown || !seen(sl.x, 0.8, sl.z, sl.L / 2 + 0.5, false)) continue;
    const P = MESH[sl.kind]!;
    const i = n[sl.kind]++;
    _p.set(sl.x, 0.02, sl.z);
    _q.setFromAxisAngle(_up, sl.yaw);
    _m.compose(_p, _q, _s);
    for (const p in P) P[p as Part].setMatrixAt(i, _m);
    P.paint.setColorAt(i, _c.setHex(sl.color));
  }
  if (SHADOW_BOX) {
    SHADOW_BOX.count = nb;
    SHADOW_BOX.instanceMatrix.needsUpdate = true;
  }
  for (const k of KINDS) {
    const P = MESH[k]!;
    for (const p in P) {
      P[p as Part].count = n[k];
      P[p as Part].instanceMatrix.needsUpdate = true;
    }
    if (P.paint.instanceColor) P.paint.instanceColor.needsUpdate = true;
  }
}

/** Keep fighters out of parked cars (oriented boxes). */
PUSHERS.push((f: { x: number; z: number }, r: number) => {
  const l = GRID.get(gkey(f.x, f.z));
  const check = (s: Slot) => {
    if (s.hidden) return;
    const dx = f.x - s.x,
      dz = f.z - s.z;
    const fx = Math.sin(s.yaw),
      fz = Math.cos(s.yaw);
    const a = dx * fx + dz * fz, // along the car
      b = dx * fz - dz * fx; // across
    const ha = s.L / 2 + r,
      hb = s.W / 2 + r;
    if (Math.abs(a) >= ha || Math.abs(b) >= hb) return;
    // out through the nearest side
    if (ha - Math.abs(a) < hb - Math.abs(b)) {
      const na = Math.sign(a || 1) * ha;
      f.x = s.x + fx * na + fz * b;
      f.z = s.z + fz * na - fx * b;
    } else {
      const nb = Math.sign(b || 1) * hb;
      f.x = s.x + fx * a + fz * nb;
      f.z = s.z + fz * a - fx * nb;
    }
  };
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const ll = i === 0 && j === 0 ? l : GRID.get(gkey(f.x + i * GC, f.z + j * GC));
      if (ll) for (const s of ll) if (Math.abs(s.x - f.x) < 6 && Math.abs(s.z - f.z) < 6) check(s);
    }
});

/** Parked cars within r of (x, z) (the drivable-car code: getting in, and bumping into them). */
export function slotsNear(x: number, z: number, r: number, fn: (s: Slot) => void) {
  for (let i = Math.floor((x - r) / GC); i <= Math.floor((x + r) / GC); i++)
    for (let j = Math.floor((z - r) / GC); j <= Math.floor((z + r) / GC); j++) {
      const l = GRID.get(i * 65536 + j);
      if (l) for (const s of l) if (!s.hidden && Math.abs(s.x - x) < r + 3 && Math.abs(s.z - z) < r + 3) fn(s);
    }
}
/** Take a parked car off the street (a player drives it away), or put one back. Redraws on the next frame. */
export function hideSlot(s: Slot, hidden: boolean) {
  s.hidden = hidden;
}
