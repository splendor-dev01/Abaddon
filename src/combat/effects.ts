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
/** A soft round dot: particles are drawn as droplets and motes, not squares. */
export const DOT_TEX = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return new T.CanvasTexture(c);
})();
export const pPts = new T.Points(
  pGeo,
  new T.PointsMaterial({
    size: 0.11, // W4: small hot points (0.26 read as snowballs at fight distance)
    map: DOT_TEX,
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

/* ---- blood: droplets (normal blending, so they read as liquid, not light) and pools on the ground */
const BN = 180;
const bPos = new Float32Array(BN * 3),
  bVel = new Float32Array(BN * 3),
  bLife = new Float32Array(BN);
let bHead = 0;
const bGeo = new T.BufferGeometry();
bGeo.setAttribute('position', new T.BufferAttribute(bPos, 3));
const bPts = new T.Points(
  bGeo,
  new T.PointsMaterial({ size: 0.09, map: DOT_TEX, color: 0x7a0000, transparent: true, opacity: 0.95, depthWrite: false, alphaTest: 0.05 }),
);
bPts.frustumCulled = false;
scene.add(bPts);
for (let i = 0; i < BN; i++) bPos[i * 3 + 1] = -50;
/** Blood sprayed from a blow at (x,y,z), mostly along the blow's direction (kx,kz). */
export function bloodBurst(x, y, z, kx, kz, n) {
  for (let k = 0; k < n; k++) {
    const i = bHead;
    bHead = (bHead + 1) % BN;
    bPos[i * 3] = x + (Math.random() - 0.5) * 0.15;
    bPos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.15;
    bPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.15;
    const sp = 1.2 + Math.random() * 2.4,
      a = (Math.random() - 0.5) * 1.6;
    const ca = Math.cos(a),
      sa = Math.sin(a);
    bVel[i * 3] = (kx * ca - kz * sa) * sp;
    bVel[i * 3 + 1] = Math.random() * 1.6 + 0.4;
    bVel[i * 3 + 2] = (kx * sa + kz * ca) * sp;
    bLife[i] = 0.6 + Math.random() * 0.5;
  }
}
const POOLS: { m: T.Mesh; t: number; r: number; x: number; z: number; life: number }[] = [];
{
  // a soft irregular stain (radial texture drawn once)
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  for (let k = 0; k < 9; k++) {
    const x = 64 + (Math.random() - 0.5) * 50,
      y = 64 + (Math.random() - 0.5) * 50,
      r = 18 + Math.random() * 30;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(70,0,0,0.95)');
    gr.addColorStop(0.7, 'rgba(60,0,0,0.85)');
    gr.addColorStop(1, 'rgba(50,0,0,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  const geo = new T.PlaneGeometry(1, 1);
  for (let i = 0; i < 12; i++) {
    const m = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        roughness: 0.15,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    m.rotation.x = -Math.PI / 2;
    m.visible = false;
    m.renderOrder = 2;
    scene.add(m);
    POOLS.push({ m, t: 0, r: 0, x: 0, z: 0, life: 0 });
  }
}
/** A pool of blood spreading on the ground at (x, y, z) up to radius r, gone after `life` seconds. */
export function bloodPool(x, y, z, r = 0.9, life = 40) {
  const o = POOLS.reduce((a, b) => (b.life < a.life ? b : a), POOLS[0]);
  o.t = 0;
  o.r = r;
  o.life = life;
  o.m.position.set(x, y + 0.02, z);
  o.m.rotation.z = Math.random() * TAU;
  o.m.scale.set(0.01, 0.01, 1);
  (o.m.material as T.MeshStandardMaterial).opacity = 1;
  o.m.visible = true;
  return o;
}
export function updBlood(dt) {
  for (let i = 0; i < BN; i++) {
    if (bLife[i] <= 0) {
      bPos[i * 3 + 1] = -50;
      continue;
    }
    bLife[i] -= dt;
    bVel[i * 3 + 1] -= 9.8 * dt;
    bPos[i * 3] += bVel[i * 3] * dt;
    bPos[i * 3 + 1] += bVel[i * 3 + 1] * dt;
    bPos[i * 3 + 2] += bVel[i * 3 + 2] * dt;
    if (bPos[i * 3 + 1] < 0.03) {
      bPos[i * 3 + 1] = 0.03;
      bVel[i * 3] = bVel[i * 3 + 1] = bVel[i * 3 + 2] = 0;
    }
  }
  bGeo.attributes.position.needsUpdate = true;
  for (const o of POOLS) {
    if (!o.m.visible) continue;
    o.t += dt;
    o.life -= dt;
    // spreads over ~6 s, fades out over the last 5 s
    const s = o.r * 2 * Math.min(1, Math.sqrt(o.t / 6));
    o.m.scale.set(s, s, 1);
    (o.m.material as T.MeshStandardMaterial).opacity = Math.min(1, o.life / 5);
    if (o.life <= 0) o.m.visible = false;
  }
}
