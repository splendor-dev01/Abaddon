// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
<<<<<<< HEAD
import { TONES } from '../characters/skins';
import { G, gb, gbAdd, gbGeo } from '../core/geom';
import { scene } from '../core/renderer';
=======
import { CIV_BASES, Human } from '../characters/humans';
import { TONES, civilianLook } from '../characters/skins';
import { G, gb, gbAdd, gbGeo } from '../core/geom';
import { camera, scene } from '../core/renderer';
>>>>>>> origin/main
import { TAU, isTouch, pick, rnd } from '../core/util';
import { TS } from '../data/nyc';
import { ENV, QUAL } from '../environment/env';
import { _ep } from '../traffic/traffic';
import { _col, _o } from '../world/furniture';
import { EDGES, NODES, edgePoint } from '../world/streets';
<<<<<<< HEAD
/* ================= sidewalk crowds (lightweight instanced pedestrians) ================= */
=======
/* ================= sidewalk crowds =================
   Every pedestrian is simulated here. Far away they are drawn as lightweight instanced figures; the ones nearest
   the camera are drawn as full skinned people (MakeHuman bodies, everyday clothes, motion-captured walk/run)
   from a small pool, so the street up close is populated by ordinary-looking humans. */
>>>>>>> origin/main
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
<<<<<<< HEAD
=======
  initPeople(QUAL[ENV.quality].people || 0);
}
/* ---- near pedestrians as skinned people */
const PEOPLE: { h: Human; base: string; ped: number }[] = [];
const PEOPLE_RANGE = 70;
let peopleT = 0;
const HIDDEN = new T.Matrix4().makeScale(0, 0, 0);
function initPeople(k) {
  for (let i = 0; i < k; i++) {
    const base = CIV_BASES[i % CIV_BASES.length];
    const h = new Human(civilianLook(base));
    h.root.visible = false;
    scene.add(h.root);
    PEOPLE.push({ h, base, ped: -1 });
  }
  PEDS.forEach((p, i) => (p.base = CIV_BASES[i % CIV_BASES.length]));
}
function assignPeople() {
  // nearest pedestrians per body base; keep existing assignments that are still near
  const cx = camera.position.x,
    cz = camera.position.z;
  const near = {};
  PEDS.forEach((p, i) => {
    const d = Math.hypot(p.x - cx, p.z - cz);
    if (d < PEOPLE_RANGE) (near[p.base] = near[p.base] || []).push([d, i]);
  });
  for (const b of CIV_BASES) {
    const slots = PEOPLE.filter((s) => s.base === b);
    const list = (near[b] || [])
      .sort((a, c) => a[0] - c[0])
      .slice(0, slots.length)
      .map((a) => a[1]);
    const want = new Set(list);
    const free = [];
    for (const s of slots) {
      if (s.ped >= 0 && want.has(s.ped)) want.delete(s.ped);
      else free.push(s);
    }
    for (const s of free) {
      const next = want.values().next();
      if (next.done) {
        s.ped = -1;
        s.h.root.visible = false;
        continue;
      }
      want.delete(next.value);
      s.ped = next.value;
      const p = PEDS[s.ped];
      if (!p.look) p.look = civilianLook(b); // each pedestrian keeps its own outfit
      s.h.setLook(p.look);
      s.h.root.visible = true;
    }
  }
}
function updPeople(dt) {
  if (!PEOPLE.length) return;
  peopleT -= dt;
  if (peopleT <= 0) {
    peopleT = 0.4;
    assignPeople();
  }
  for (const s of PEOPLE) {
    if (s.ped < 0) continue;
    const p = PEDS[s.ped],
      h = s.h;
    const v = p.panic > 0 ? 4.6 : p.v;
    const cs = h.meta.clipSpeed || {};
    const run = p.panic > 0;
    h.blend(run ? { run: 1 } : { walk: 1 }, { walk: v / (cs.walk || 1.6), run: v / (cs.run || 3.5) });
    h.mixer.update(dt);
    h.root.position.set(p.x, 0, p.z);
    h.root.rotation.y = p.yaw;
    h.setShadow(Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < 35);
    pedTorso.setMatrixAt(s.ped, HIDDEN);
    pedHead.setMatrixAt(s.ped, HIDDEN);
    pedLegL.setMatrixAt(s.ped, HIDDEN);
    pedLegR.setMatrixAt(s.ped, HIDDEN);
  }
>>>>>>> origin/main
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
<<<<<<< HEAD
=======
  updPeople(dt);
>>>>>>> origin/main
  pedTorso.instanceMatrix.needsUpdate =
    pedHead.instanceMatrix.needsUpdate =
    pedLegL.instanceMatrix.needsUpdate =
    pedLegR.instanceMatrix.needsUpdate =
      true;
}
