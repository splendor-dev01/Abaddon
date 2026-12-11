// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { G, gb, gbAdd, gbGeo } from '../core/geom';
import { scene } from '../core/renderer';
import { player } from '../core/state';
import { pick, rnd } from '../core/util';
import { ENV, QUAL } from '../environment/env';
import { _col, _o, sigPhase, updSignals } from '../world/furniture';
import { EDGES, NODES, edgePoint } from '../world/streets';

/* ================= traffic ================= */
export const CARS = [];
export const _ep = { x: 0, z: 0, tx: 0, tz: 0 };
export function carGeo(kind) {
  const b = gb();
  const W = '#ffffff',
    glass = '#1c2734',
    tire = '#121317';
  if (kind === 'bus') {
    gbAdd(b, G.box, 0, 1.75, 0, W, { sx: 2.55, sy: 2.7, sz: 12 });
    gbAdd(b, G.box, 0, 2.05, 0, glass, { sx: 2.58, sy: 0.9, sz: 11.2 });
    gbAdd(b, G.box, 0, 0.9, 0, '#2b5fb8', { sx: 2.57, sy: 0.35, sz: 12.02 });
    for (const z of [-4, 4])
      for (const x of [-1.15, 1.15]) gbAdd(b, G.cyl, x, 0.5, z, tire, { sx: 0.5, sy: 0.35, sz: 0.5, rz: Math.PI / 2 });
    gbAdd(b, G.box, 0, 3.0, 0, '#d8d8d8', { sx: 2.3, sy: 0.25, sz: 9 });
    return gbGeo(b);
  }
  gbAdd(b, G.box, 0, 0.68, 0, W, { sx: 1.85, sy: 0.6, sz: 4.5 });
  gbAdd(b, G.box, 0, 1.2, -0.25, glass, { sx: 1.68, sy: 0.55, sz: 2.4 });
  gbAdd(b, G.box, 0, 1.48, -0.25, W, { sx: 1.7, sy: 0.08, sz: 2.2 });
  for (const x of [-0.93, 0.93])
    for (const z of [-1.45, 1.45]) gbAdd(b, G.cyl, x, 0.36, z, tire, { sx: 0.36, sy: 0.28, sz: 0.36, rz: Math.PI / 2 });
  gbAdd(b, G.box, -0.6, 0.74, 2.26, '#fff6d8', { sx: 0.42, sy: 0.16, sz: 0.04 });
  gbAdd(b, G.box, 0.6, 0.74, 2.26, '#fff6d8', { sx: 0.42, sy: 0.16, sz: 0.04 });
  gbAdd(b, G.box, -0.62, 0.76, -2.26, '#ff2a20', { sx: 0.4, sy: 0.14, sz: 0.04 });
  gbAdd(b, G.box, 0.62, 0.76, -2.26, '#ff2a20', { sx: 0.4, sy: 0.14, sz: 0.04 });
  if (kind === 'taxi') {
    gbAdd(b, G.box, 0, 1.62, -0.2, '#ffffff', { sx: 0.7, sy: 0.22, sz: 0.3 });
    gbAdd(b, G.box, 0, 0.62, 0, '#1a1a1a', { sx: 1.87, sy: 0.06, sz: 3.2 });
  }
  return gbGeo(b);
}
export let carMesh = null,
  taxiMesh = null,
  busMesh = null;
export const CAR_COLS = [
  '#d94a3a',
  '#3a7bd9',
  '#efefef',
  '#2b2f38',
  '#4fa86a',
  '#8b5fd0',
  '#b5bcc8',
  '#1d2a44',
  '#6e2a2a',
  '#c7c2b4',
];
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
    const lanes = Math.max(1, Math.floor((e.w - 2) / 3.3));
    const li = c.kind === 'bus' ? lanes - 1 : Math.floor(Math.random() * lanes);
    c.lane = -(e.w - 2) / 2 + 1.65 + li * 3.3;
  }
}
export function initTraffic() {
  const n = QUAL[ENV.quality].cars;
  carMesh = new T.InstancedMesh(carGeo('car'), new T.MeshStandardMaterial({ vertexColors: true }), 260);
  taxiMesh = new T.InstancedMesh(carGeo('taxi'), new T.MeshStandardMaterial({ vertexColors: true }), 160);
  busMesh = new T.InstancedMesh(carGeo('bus'), new T.MeshStandardMaterial({ vertexColors: true }), 24);
  for (const m of [carMesh, taxiMesh, busMesh]) {
    m.castShadow = true;
    m.count = 0;
    scene.add(m);
    m.frustumCulled = false;
  }
  for (let i = 0; i < n; i++) {
    const kind = i < n * 0.07 ? 'bus' : i % 3 === 0 ? 'taxi' : 'car';
    const c = {
      kind,
      e: 0,
      dir: 1,
      s: 0,
      v: rnd(5, 10),
      vmax: kind === 'bus' ? 9 : rnd(10, 14),
      lane: 0,
      x: 0,
      z: 0,
      yaw: 0,
      color: kind === 'taxi' ? '#f2c21b' : kind === 'bus' ? '#ffffff' : pick(CAR_COLS),
    };
    placeCar(c);
    CARS.push(c);
  }
  let ci = 0,
    ti = 0,
    bi = 0;
  for (const c of CARS) {
    const m = c.kind === 'bus' ? busMesh : c.kind === 'taxi' ? taxiMesh : carMesh;
    const idx = c.kind === 'bus' ? bi++ : c.kind === 'taxi' ? ti++ : ci++;
    c.mesh = m;
    c.idx = idx;
    m.setColorAt(idx, _col.set(c.color));
  }
  carMesh.count = ci;
  taxiMesh.count = ti;
  busMesh.count = bi;
}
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
    _o.position.set(c.x, 0, c.z);
    _o.rotation.set(0, c.yaw, 0);
    _o.scale.setScalar(1);
    _o.updateMatrix();
    c.mesh.setMatrixAt(c.idx, _o.matrix);
  }
  carMesh.instanceMatrix.needsUpdate = taxiMesh.instanceMatrix.needsUpdate = busMesh.instanceMatrix.needsUpdate = true;
}
