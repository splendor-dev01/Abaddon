// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { scene } from '../core/renderer';
import { player } from '../core/state';
import { isTouch, pick, rnd } from '../core/util';
import { ENV, QUAL, envHooks } from '../environment/env';
import { VEHICLE_PAINTS, VehicleKind, vehicleTemplate } from '../street/traffic';
import { AO_MAT, aoGeometry } from '../world/parked';
import { _col, _o, sigPhase, updSignals } from '../world/furniture';
import { seen } from '../core/cull';
import { EDGES, NODES, edgePoint } from '../world/streets';
import { tagShadow } from '../environment/shadows';

/* ================= traffic ================= */
export const CARS = [];
export const _ep = { x: 0, z: 0, tx: 0, tz: 0 };
export function carEdges() {
  return EDGES.filter((e) => e.cls <= 3 && e.inD && e.len > 18);
}
export function canDrive(e, fromNode) {
  if (e.cls > 3) return false;
  if (e.ow === 0) return true;
  return e.ow === 1 ? e.a === fromNode : e.b === fromNode;
}
export function placeCar(c) {
  const pool = carEdges();
  for (let t = 0; t < 30; t++) {
    const e = pick(pool);
    const dir = e.ow === 0 ? (Math.random() < 0.5 ? 1 : -1) : e.ow;
    c.e = e.id;
    c.dir = dir;
    c.s = rnd(0, e.len);
    setLane(c);
    return;
  }
}
export function setLane(c) {
  const e = EDGES[c.e];
  if (e.ow === 0) {
    c.lane = c.kind === 'bus' ? e.w / 4 : Math.max(1.8, e.w / 4 + rnd(-0.6, 0.6));
  } else {
    // a 2.2 m parking lane along each curb (parked.ts), travel lanes in between
    const tw = Math.max(3.3, e.w - 2 - 4.4);
    const lanes = Math.max(1, Math.floor(tw / 3.3));
    const li = c.kind === 'bus' ? lanes - 1 : Math.floor(Math.random() * lanes);
    c.lane = -tw / 2 + 1.65 + li * 3.3;
  }
}
/* Vehicles: the street slice's procedural bodies (src/street/traffic.ts: lofted body, glasshouse, trim, wheels,
   lights; generic shapes, no makes or liveries), one instanced mesh per kind and material. NYC paint colours
   (mostly black, white, silver and grey). Head and tail lights follow the clock, and at night every car throws its
   low beams on the road ahead. */
type Part = 'paint' | 'glass' | 'trim' | 'rubber' | 'head' | 'tail' | 'beam' | 'ao';
const KINDS: VehicleKind[] = ['sedan', 'suv', 'van', 'taxi', 'bus'];
const FLEET: Record<string, Record<Part, T.InstancedMesh>> = {};
const VMATS = {
  // phones: the standard model (clearcoat shades every paint pixel twice)
  paint: isTouch
    ? new T.MeshStandardMaterial({ roughness: 0.24, metalness: 0.5 })
    : new T.MeshPhysicalMaterial({ roughness: 0.32, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.08 }),
  glass: isTouch
    ? new T.MeshStandardMaterial({ color: 0x0a0c0f, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.4 })
    : new T.MeshPhysicalMaterial({ color: 0x0a0c0f, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.4 }),
  trim: new T.MeshStandardMaterial({ roughness: 0.55, metalness: 0.4, vertexColors: true }),
  rubber: new T.MeshStandardMaterial({ roughness: 0.85, vertexColors: true }),
  head: new T.MeshBasicMaterial({ vertexColors: true }),
  tail: new T.MeshBasicMaterial({ vertexColors: true }),
  // light on the road: the surface below is brightened in proportion to its own colour (dst * (1 + beam)), so the
  // asphalt's texture shows in the beam instead of a grey haze being painted over it
  beam: new T.MeshBasicMaterial({
    map: beamTexture(),
    color: 0x000000,
    transparent: true,
    fog: false,
    depthWrite: false,
    blending: T.CustomBlending,
    blendEquation: T.AddEquation,
    blendSrc: T.DstColorFactor,
    blendDst: T.OneFactor,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  }),
};
/** Low-beam footprint on the road (in the colour channels): bright 5 to 15 m ahead, fading out by about 30 m, wide
 *  enough to light the lane and the next one, soft at the sides; two overlapping lamp lobes. */
function beamTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  const img = g.createImageData(64, 128);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 64; x++) {
      const v = 1 - y / 127, // canvas rows are flipped on upload: v = 0 at the bumper .. 1 far ahead
        u = (x / 63) * 2 - 1;
      const spread = 0.22 + 0.78 * Math.sqrt(v);
      const lobe = (o: number) => Math.exp(-(((u - o) / (spread * 0.55)) ** 2));
      const side = Math.min(1, (lobe(-0.12) + lobe(0.12)) * 0.62);
      const along = Math.min(1, v / 0.12) * Math.pow(1 - v, 1.3);
      const a = Math.max(0, Math.min(1, side * along * 1.25));
      const i = (y * 64 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(a * 255);
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.NoColorSpace;
  return t;
}
function beamGeometry(L: number, W: number) {
  const len = 30,
    wid = Math.max(8, W * 4.2);
  const g = new T.PlaneGeometry(wid, len);
  g.rotateX(-Math.PI / 2);
  // plane's +v (uv.y = 1) at the far end: PlaneGeometry's top edge is -z after the rotation, so flip to +z forward
  g.rotateY(Math.PI);
  g.translate(0, 0.06, L / 2 + len / 2 - 0.3);
  return g;
}
export function initTraffic() {
  const n = QUAL[ENV.quality].cars;
  const kinds: VehicleKind[] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.random();
    kinds.push(i < n * 0.07 ? 'bus' : i % 3 === 0 ? 'taxi' : r < 0.58 ? 'sedan' : r < 0.9 ? 'suv' : 'van');
  }
  const count: Record<string, number> = {};
  for (const k of kinds) count[k] = (count[k] || 0) + 1;
  for (const k of KINDS) {
    if (!count[k]) continue;
    const tp = vehicleTemplate(k);
    const parts = {} as Record<Part, T.InstancedMesh>;
    for (const part of ['paint', 'glass', 'trim', 'rubber', 'head', 'tail', 'beam', 'ao'] as Part[]) {
      const geo = part === 'beam' ? beamGeometry(tp.L, tp.W) : part === 'ao' ? aoGeometry(tp.L, tp.W) : tp[part];
      const m = new T.InstancedMesh(geo, part === 'ao' ? AO_MAT : VMATS[part], count[k]);
      m.castShadow = part === 'paint' || part === 'trim' || part === 'rubber';
      m.receiveShadow = part !== 'head' && part !== 'tail' && part !== 'beam' && part !== 'ao';
      m.frustumCulled = false;
      if (m.castShadow) tagShadow(m, 'car');
      m.count = 0;
      if (part === 'beam' || part === 'ao') m.renderOrder = 1;
      scene.add(m);
      parts[part] = m;
    }
    FLEET[k] = parts;
  }
  for (let i = 0; i < n; i++) {
    const kind = kinds[i];
    const c = {
      kind: kind === 'bus' ? 'bus' : kind === 'taxi' ? 'taxi' : 'car',
      vk: kind,
      e: 0,
      dir: 1,
      s: 0,
      v: rnd(5, 10),
      vmax: kind === 'bus' ? 9 : rnd(10, 14),
      lane: 0,
      x: 0,
      z: 0,
      yaw: 0,
      idx: 0,
      color: kind === 'taxi' ? '#f2b705' : kind === 'bus' ? '#e8e9ea' : '#' + pick(VEHICLE_PAINTS).toString(16).padStart(6, '0'),
    };
    placeCar(c);
    CARS.push(c);
  }
  for (const c of CARS) {
    const P = FLEET[c.vk];
    c.idx = P.paint.count++;
    for (const part in P) if (part !== 'paint') P[part].count = P.paint.count;
    P.paint.setColorAt(c.idx, _col.set(c.color));
  }
  for (const k in FLEET) if (FLEET[k].paint.instanceColor) FLEET[k].paint.instanceColor.needsUpdate = true;
}
envHooks.push((day) => {
  // lights on from dusk; by day a faint daytime-running glow
  const on = Math.min(1, Math.max(0, (1 - day - 0.25) / 0.35));
  VMATS.head.color.setScalar(0.04 + 0.96 * on);
  VMATS.tail.color.setScalar(0.25 + 0.75 * on);
  // warm-white low beams: up to about 3.5x the light the road gets from the street lamps alone
  VMATS.beam.color.setRGB(3.5 * on, 3.3 * on, 2.9 * on);
  VMATS.beam.visible = on > 0.02;
});
export let simClock = 0;
export function updTraffic(dt) {
  simClock += dt;
  const ph = sigPhase(simClock);
  updSignals(simClock);
  const buckets = new Map();
  for (const c of CARS) {
    const k = c.e * 2 + (c.dir > 0 ? 1 : 0);
    let l = buckets.get(k);
    if (!l) {
      l = [];
      buckets.set(k, l);
    }
    l.push(c);
  }
  for (const c of CARS) {
    const e = EDGES[c.e];
    let target = c.vmax;
    const k = c.e * 2 + (c.dir > 0 ? 1 : 0);
    for (const o of buckets.get(k)) {
      if (o === c) continue;
      const gap = o.s - c.s;
      if (gap > 0 && gap < (c.kind === 'bus' || o.kind === 'bus' ? 15 : 9))
        target = Math.min(target, Math.max(0, (gap - 6) * 1.2));
    }
    const toEnd = e.len - c.s,
      endNode = NODES[c.dir > 0 ? e.b : e.a];
    if (endNode.sig) {
      const stop = endNode.maxW / 2 + 5;
      const green = ph[0] === e.axis && ph[1] === 'g';
      if (!green && toEnd > stop - 1.5 && toEnd < stop + 16)
        target = Math.min(target, Math.max(0, (toEnd - stop) * 0.9));
    }
    if (player && player.active && player.dead <= 0) {
      const dx = player.x - c.x,
        dz = player.z - c.z,
        fx = Math.sin(c.yaw),
        fz = Math.cos(c.yaw);
      const ahead = dx * fx + dz * fz,
        side = Math.abs(-dx * fz + dz * fx);
      if (ahead > 0 && ahead < 10 && side < 1.8) target = Math.min(target, Math.max(0, (ahead - 4) * 0.8));
    }
    c.v += (target - c.v) * Math.min(1, dt * (target < c.v ? 4 : 1.6));
    c.s += c.v * dt;
    if (c.s >= e.len) {
      const nodeI = c.dir > 0 ? e.b : e.a,
        nd = NODES[nodeI];
      const opts = nd.e.filter((i) => i !== c.e && canDrive(EDGES[i], nodeI) && EDGES[i].inD);
      let ne;
      if (opts.length) {
        const straight = opts.filter((i) => EDGES[i].axis === e.axis && EDGES[i].name === e.name);
        ne = straight.length && Math.random() < 0.7 ? straight[0] : pick(opts);
        c.s -= e.len;
        c.e = ne;
        c.dir = EDGES[ne].a === nodeI ? 1 : -1;
        setLane(c);
      } else {
        placeCar(c);
      }
    }
    const E = EDGES[c.e];
    edgePoint(E, c.dir > 0 ? c.s : E.len - c.s, _ep);
    const tx = _ep.tx * c.dir,
      tz = _ep.tz * c.dir;
    c.x = _ep.x + -tz * c.lane;
    c.z = _ep.z + tx * c.lane;
    c.yaw = Math.atan2(tx, tz);
  }
}
/**
 * Write the cars somebody can see into the instance buffers: those in view (headlight beams reach 30 m ahead) or
 * casting a shadow into it. Called right before rendering, after the camera has moved.
 */
export function drawTraffic() {
  const n: Record<string, number> = {};
  for (const k in FLEET) n[k] = 0;
  for (const c of CARS) {
    const P = FLEET[c.vk];
    if (!P) continue;
    const fx = Math.sin(c.yaw),
      fz = Math.cos(c.yaw);
    // one sphere around the car and its beam: centre 10 m ahead, radius to cover body (bus 12 m) and beam
    if (!seen(c.x + fx * 10, 1.5, c.z + fz * 10, 23, true)) continue;
    _o.position.set(c.x, 0, c.z);
    _o.rotation.set(0, c.yaw, 0);
    _o.scale.setScalar(1);
    _o.updateMatrix();
    const i = n[c.vk]++;
    for (const part in P) P[part].setMatrixAt(i, _o.matrix);
    P.paint.setColorAt(i, _col.set(c.color));
  }
  for (const k in FLEET)
    for (const part in FLEET[k]) {
      const m = FLEET[k][part];
      m.count = n[k];
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
}
