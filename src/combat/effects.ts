// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { _v } from '../core/geom';
import { camera, scene } from '../core/renderer';
import { $, TAU } from '../core/util';
/* ================= effects ================= */
export const PN = 240;
export const pPos = new Float32Array(PN * 3),
  pCol = new Float32Array(PN * 3),
  pVel = new Float32Array(PN * 3),
  pLife = new Float32Array(PN);
export let pHead = 0;
export const pGeo = new T.BufferGeometry();
pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new T.BufferAttribute(pCol, 3));
export const pPts = new T.Points(
  pGeo,
  new T.PointsMaterial({
    size: 0.26,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
  }),
);
pPts.frustumCulled = false;
scene.add(pPts);
for (let i = 0; i < PN; i++) pPos[i * 3 + 1] = -50;
export const _c = new T.Color();
export function sparkBurst(x, y, z, color, n, spd) {
  _c.set(color);
  for (let k = 0; k < n; k++) {
    const i = pHead;
    pHead = (pHead + 1) % PN;
    pPos[i * 3] = x;
    pPos[i * 3 + 1] = y;
    pPos[i * 3 + 2] = z;
    const a = Math.random() * TAU,
      u = Math.random() * 0.9 + 0.1;
    pVel[i * 3] = Math.cos(a) * u * spd;
    pVel[i * 3 + 1] = Math.random() * spd * 0.9 + 1;
    pVel[i * 3 + 2] = Math.sin(a) * u * spd;
    pCol[i * 3] = _c.r;
    pCol[i * 3 + 1] = _c.g;
    pCol[i * 3 + 2] = _c.b;
    pLife[i] = 0.5 + Math.random() * 0.3;
  }
}
export function updParticles(dt) {
  for (let i = 0; i < PN; i++) {
    if (pLife[i] <= 0) {
      pPos[i * 3 + 1] = -50;
      continue;
    }
    pLife[i] -= dt;
    pVel[i * 3 + 1] -= 14 * dt;
    pPos[i * 3] += pVel[i * 3] * dt;
    pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
    pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    if (pPos[i * 3 + 1] < 0.05) {
      pPos[i * 3 + 1] = 0.05;
      pVel[i * 3 + 1] *= -0.3;
    }
  }
  pGeo.attributes.position.needsUpdate = true;
  pGeo.attributes.color.needsUpdate = true;
}
export const RINGS = [];
for (let i = 0; i < 6; i++) {
  const m = new T.Mesh(
    new T.RingGeometry(0.88, 1, 48),
    new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  scene.add(m);
  RINGS.push({ m, t: 9, r: 1 });
}
export function ring(x, z, r, color) {
  const o = RINGS.find((q) => q.t >= 1) || RINGS[0];
  o.t = 0;
  o.r = r;
  o.m.position.set(x, 0.2, z);
  o.m.material.color.set(color);
  o.m.visible = true;
}
export function updRings(dt) {
  for (const o of RINGS) {
    if (o.t >= 1) {
      o.m.visible = false;
      continue;
    }
    o.t += dt / 0.55;
    const s = Math.max(0.01, o.r * Math.min(1, o.t * 1.4));
    o.m.scale.set(s, s, 1);
    o.m.material.opacity = 1 - o.t;
  }
}
export const FAULT_C = '#d6c8ff';
export function popup(x, y, z, text, color) {
  _v.set(x, y, z).project(camera);
  if (_v.z > 1 || Math.abs(_v.x) > 1.1 || Math.abs(_v.y) > 1.1) return;
  const d = document.createElement('div');
  d.className = 'pop';
  d.textContent = text;
  d.style.color = color;
  d.style.left = (_v.x * 0.5 + 0.5) * innerWidth + 'px';
  d.style.top = (-_v.y * 0.5 + 0.5) * innerHeight + 'px';
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 760);
}
export let flashT = 0;
export function flashHurt() {
  $('flash').classList.add('on');
  flashT = 0.18;
}
export function updFlash(dt) {
  if (flashT > 0) {
    flashT -= dt;
    if (flashT <= 0) $('flash').classList.remove('on');
  }
}
