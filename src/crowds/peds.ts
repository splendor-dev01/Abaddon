// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { TONES } from '../characters/skins';
import { G, gb, gbAdd, gbGeo } from '../core/geom';
import { scene } from '../core/renderer';
import { TAU, isTouch, pick, rnd } from '../core/util';
import { TS } from '../data/nyc';
import { ENV, QUAL } from '../environment/env';
import { _ep } from '../traffic/traffic';
import { _col, _o } from '../world/furniture';
import { EDGES, NODES, edgePoint } from '../world/streets';
/* ================= sidewalk crowds (lightweight instanced pedestrians) ================= */
export const PEDS = [];
export let pedTorso, pedHead, pedLegL, pedLegR;
export function initPeds() {
  const n = QUAL[ENV.quality].peds;
  const walk = EDGES.filter((e) => (e.cls === 2 || e.cls === 3) && e.inD && e.len > 12);
  const w = walk.map((e) => {
    const p = edgePoint(e, e.len / 2, { x: 0, z: 0, tx: 0, tz: 0 });
    const dd = Math.hypot(p.x - TS.x, p.z - TS.z);
    return 1 + 5 * Math.exp(-dd / 500) + (dd < 260 ? 28 : 0);
  });
  const tot = w.reduce((a, b) => a + b, 0);
  const bT = gb();
  gbAdd(bT, G.box, 0, 1.18, 0, '#ffffff', { sx: 0.42, sy: 0.58, sz: 0.24 });
  gbAdd(bT, G.box, -0.27, 1.15, 0, '#ffffff', { sx: 0.1, sy: 0.52, sz: 0.12 });
  gbAdd(bT, G.box, 0.27, 1.15, 0, '#ffffff', { sx: 0.1, sy: 0.52, sz: 0.12 });
  const bH = gb();
  gbAdd(bH, G.ico, 0, 1.62, 0, '#ffffff', { sx: 0.14, sy: 0.16, sz: 0.15 });
  gbAdd(bH, G.ico, 0, 1.7, -0.02, '#2a2018', { sx: 0.14, sy: 0.09, sz: 0.15 });
  const bL = gb();
  gbAdd(bL, G.box, 0, -0.44, 0, '#2b2e36', { sx: 0.15, sy: 0.88, sz: 0.17 });
  const M = () => new T.MeshLambertMaterial({ vertexColors: true });
  pedTorso = new T.InstancedMesh(gbGeo(bT), M(), n);
  pedHead = new T.InstancedMesh(gbGeo(bH), M(), n);
  pedLegL = new T.InstancedMesh(gbGeo(bL), M(), n);
  pedLegR = new T.InstancedMesh(gbGeo(bL), M(), n);
  for (const m of [pedTorso, pedHead, pedLegL, pedLegR]) {
    m.frustumCulled = false;
    m.castShadow = !isTouch;
    scene.add(m);
  }
  const shirts = [
    '#c25b4a',
    '#4a78c2',
    '#e0b34a',
    '#5aa56b',
    '#8a6bc2',
    '#e4e4e4',
    '#3b3f4a',
    '#cf7a3a',
    '#1f2a44',
    '#a33d5c',
    '#2f6f73',
    '#d8c3a5',
  ];
  for (let i = 0; i < n; i++) {
    let r = Math.random() * tot,
      ei = 0;
    while (r > w[ei] && ei < w.length - 1) {
      r -= w[ei];
      ei++;
    }
    const e = walk[ei];
    const p = {
      e: e.id,
      dir: Math.random() < 0.5 ? 1 : -1,
      s: rnd(0, e.len),
      side: Math.random() < 0.5 ? -1 : 1,
      off: 2.1 + Math.random() * 1.6,
      v: 1.1 + Math.random() * 0.6,
      ph: Math.random() * TAU,
      panic: 0,
      x: 0,
      z: 0,
      yaw: 0,
    };
    PEDS.push(p);
    pedTorso.setColorAt(i, _col.set(pick(shirts)));
    pedHead.setColorAt(i, _col.set(pick(TONES)));
  }
  pedTorso.count = pedHead.count = pedLegL.count = pedLegR.count = n;
}
export let lastFight = { x: 0, z: 0, t: -99 };
export function updPeds(dt, now) {
  if (!pedTorso) return;
  const n = pedTorso.count;
  for (let i = 0; i < n; i++) {
    const p = PEDS[i];
    let e = EDGES[p.e];
    if (now - lastFight.t < 2 && Math.hypot(p.x - lastFight.x, p.z - lastFight.z) < 22) p.panic = 3;
    if (p.panic > 0) {
      p.panic -= dt;
      if (p.panic > 2.9) {
        const fx = Math.sin(p.yaw),
          fz = Math.cos(p.yaw);
        if ((lastFight.x - p.x) * fx + (lastFight.z - p.z) * fz > 0) p.dir *= -1;
      }
    }
    const v = p.panic > 0 ? 4.6 : p.v;
    p.s += v * dt;
    if (p.s >= e.len) {
      const nodeI = p.dir > 0 ? e.b : e.a,
        nd = NODES[nodeI];
      const opts = nd.e.filter((k) => k !== p.e && (EDGES[k].cls === 2 || EDGES[k].cls === 3) && EDGES[k].inD);
      if (opts.length) {
        const ne = pick(opts);
        p.s -= e.len;
        p.e = ne;
        p.dir = EDGES[ne].a === nodeI ? 1 : -1;
      } else {
        p.dir *= -1;
        p.s = e.len - p.s;
      }
      e = EDGES[p.e];
    }
    edgePoint(e, p.dir > 0 ? p.s : e.len - p.s, _ep);
    const tx = _ep.tx * p.dir,
      tz = _ep.tz * p.dir;
    const o = (e.w / 2 + p.off) * p.side;
    p.x = _ep.x + -_ep.tz * o;
    p.z = _ep.z + _ep.tx * o;
    p.yaw = Math.atan2(tx, tz);
    p.ph += dt * v * 3.2;
    const bob = Math.abs(Math.sin(p.ph)) * 0.05,
      sw = Math.sin(p.ph) * 0.55 * (v / 1.4);
    _o.position.set(p.x, bob, p.z);
    _o.rotation.set(0, p.yaw, 0);
    _o.scale.setScalar(1);
    _o.updateMatrix();
    pedTorso.setMatrixAt(i, _o.matrix);
    pedHead.setMatrixAt(i, _o.matrix);
    _o.position.set(p.x + Math.cos(p.yaw) * -0.1, 0.9 + bob, p.z - Math.sin(p.yaw) * -0.1);
    _o.rotation.set(sw, p.yaw, 0, 'YXZ');
    _o.updateMatrix();
    pedLegL.setMatrixAt(i, _o.matrix);
    _o.position.set(p.x + Math.cos(p.yaw) * 0.1, 0.9 + bob, p.z - Math.sin(p.yaw) * 0.1);
    _o.rotation.set(-sw, p.yaw, 0, 'YXZ');
    _o.updateMatrix();
    pedLegR.setMatrixAt(i, _o.matrix);
    _o.rotation.order = 'XYZ';
  }
  pedTorso.instanceMatrix.needsUpdate =
    pedHead.instanceMatrix.needsUpdate =
    pedLegL.instanceMatrix.needsUpdate =
    pedLegR.instanceMatrix.needsUpdate =
      true;
}
