// W1: where a bullet ends up. Every tracer that stops somewhere leaves the mark the real thing leaves there:
//   - a storefront or a window: the pane breaks with the sound of breaking glass, shards fall and lie on the sidewalk,
//     and the frame keeps a spider-webbed hole;
//   - a wall: a chipped bullet hole and a puff of masonry dust (and now and then the whine of a ricochet);
//   - the street: a puff of dust and grit;
//   - a person: a dull hit (the blood is drawn by whoever is hit).
// The marks stay (bullet holes, broken panes and glass on the ground), so a block where a gunfight happened looks it.
// Drawn only: what a shot did to a person is decided by the authority (rules.ts) or the crowd (peds.ts).
import * as T from 'three';
import { scene, camera } from '../core/renderer';
import { buildingAt } from '../world/collision';
import { groundAt } from '../world/district';
import { DOT_TEX, sparkBurst } from './effects';
import { playAt } from './gunsound';

/* ---------------------------------------------------------------- textures (drawn once) */
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
/** A bullet hole in masonry: a dark core, a ring of chipped, lighter stone. */
const holeTex = canvasTex(64, 64, (g) => {
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  gr.addColorStop(0, 'rgba(10,8,6,1)');
  gr.addColorStop(0.18, 'rgba(25,20,16,0.95)');
  gr.addColorStop(0.3, 'rgba(160,150,135,0.8)');
  gr.addColorStop(0.62, 'rgba(120,112,100,0.35)');
  gr.addColorStop(1, 'rgba(100,95,90,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(30,26,22,0.7)';
  g.lineWidth = 1.2;
  for (let i = 0; i < 7; i++) {
    const a = Math.random() * Math.PI * 2,
      r0 = 6,
      r1 = 12 + Math.random() * 14;
    g.beginPath();
    g.moveTo(32 + Math.cos(a) * r0, 32 + Math.sin(a) * r0);
    g.lineTo(32 + Math.cos(a + 0.2) * r1, 32 + Math.sin(a + 0.2) * r1);
    g.stroke();
  }
});
/** A broken pane: a hole with the radial and ring cracks of tempered/float glass struck by a bullet. */
const webTex = canvasTex(256, 256, (g) => {
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(8,10,14,0.92)';
  g.beginPath();
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2,
      r = 16 + Math.random() * 10;
    g[i ? 'lineTo' : 'moveTo'](128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
  }
  g.fill();
  g.strokeStyle = 'rgba(235,245,255,0.85)';
  const rays: number[] = [];
  for (let i = 0; i < 14; i++) rays.push((i / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.3);
  g.lineWidth = 1.6;
  for (const a of rays) {
    g.beginPath();
    let r = 20,
      x = 128 + Math.cos(a) * r,
      y = 128 + Math.sin(a) * r;
    g.moveTo(x, y);
    while (r < 124) {
      r += 10 + Math.random() * 16;
      const aa = a + (Math.random() - 0.5) * 0.18;
      x = 128 + Math.cos(aa) * r;
      y = 128 + Math.sin(aa) * r;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  g.lineWidth = 1;
  for (const R of [34, 58, 88]) {
    g.beginPath();
    for (let i = 0; i < rays.length; i++) {
      const a = rays[i],
        b = rays[(i + 1) % rays.length];
      const r = R + (Math.random() - 0.5) * 10;
      g.moveTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
      g.lineTo(128 + Math.cos(b) * (r + (Math.random() - 0.5) * 8), 128 + Math.sin(b) * (r + (Math.random() - 0.5) * 8));
    }
    g.stroke();
  }
});

/* ---------------------------------------------------------------- decals (persistent battle scars) */
const HOLES = 260;
const holeMesh = new T.InstancedMesh(
  new T.PlaneGeometry(0.16, 0.16),
  new T.MeshStandardMaterial({ map: holeTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4 }),
  HOLES,
);
holeMesh.count = 0;
holeMesh.frustumCulled = false;
holeMesh.renderOrder = 3;
scene.add(holeMesh);
let holeI = 0;
const WEBS = 48;
const webMesh = new T.InstancedMesh(
  new T.PlaneGeometry(1.4, 1.4),
  new T.MeshStandardMaterial({ map: webTex, transparent: true, depthWrite: false, roughness: 0.1, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -4 }),
  WEBS,
);
webMesh.count = 0;
webMesh.frustumCulled = false;
webMesh.renderOrder = 3;
scene.add(webMesh);
let webI = 0;
const _m = new T.Matrix4(),
  _q = new T.Quaternion(),
  _s = new T.Vector3(),
  _p = new T.Vector3(),
  _n = new T.Vector3(),
  _up = new T.Vector3(0, 0, 1);

function placeDecal(mesh: T.InstancedMesh, i: number, p: T.Vector3, n: T.Vector3, size: number) {
  _q.setFromUnitVectors(_up, n);
  _q.multiply(new T.Quaternion().setFromAxisAngle(_up, Math.random() * Math.PI * 2));
  _s.setScalar(size);
  _m.compose(_p.copy(p).addScaledVector(n, 0.02), _q, _s);
  mesh.setMatrixAt(i, _m);
  mesh.instanceMatrix.needsUpdate = true;
}

/* ---------------------------------------------------------------- glass shards (physics, then they lie there) */
const SHARDS = 360;
const shardGeo = new T.BufferGeometry();
shardGeo.setAttribute('position', new T.Float32BufferAttribute([0, 0.05, 0, -0.04, -0.03, 0, 0.05, -0.02, 0], 3));
shardGeo.computeVertexNormals();
const shardMesh = new T.InstancedMesh(
  shardGeo,
  new T.MeshStandardMaterial({ color: '#cfe6ee', roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.78, side: T.DoubleSide }),
  SHARDS,
);
shardMesh.count = SHARDS;
shardMesh.frustumCulled = false;
scene.add(shardMesh);
type Shard = { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; rz: number; wx: number; wy: number; s: number; rest: number; live: boolean };
const SH: Shard[] = [];
for (let i = 0; i < SHARDS; i++) {
  SH.push({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, s: 1, rest: 0, live: false });
  _m.makeTranslation(0, -99, 0);
  shardMesh.setMatrixAt(i, _m);
}
let shardI = 0;
const _e = new T.Euler();
function spawnShards(p: T.Vector3, n: T.Vector3, dir: T.Vector3, count: number, w: number, h: number) {
  // the pane falls out away from the shot (most of it inward, some back toward the shooter) and down
  const tx = -n.z,
    tz = n.x; // along the facade
  for (let k = 0; k < count; k++) {
    const o = SH[shardI];
    shardI = (shardI + 1) % SHARDS;
    const u = (Math.random() - 0.5) * w,
      v = (Math.random() - 0.5) * h;
    o.x = p.x + tx * u;
    o.z = p.z + tz * u;
    o.y = p.y + v;
    const out = Math.random() < 0.65 ? 1.2 + Math.random() * 2.2 : -(0.4 + Math.random());
    o.vx = n.x * out + dir.x * 0.6 + (Math.random() - 0.5) * 1.2;
    o.vz = n.z * out + dir.z * 0.6 + (Math.random() - 0.5) * 1.2;
    o.vy = Math.random() * 1.4 - 0.2;
    o.rx = Math.random() * 6;
    o.ry = Math.random() * 6;
    o.rz = Math.random() * 6;
    o.wx = (Math.random() - 0.5) * 22;
    o.wy = (Math.random() - 0.5) * 22;
    o.s = 0.6 + Math.random() * 1.8;
    o.rest = 0;
    o.live = true;
  }
}

/* ---------------------------------------------------------------- dust puffs */
const DUST = 90;
const dustGeo = new T.BufferGeometry();
const dPos = new Float32Array(DUST * 3),
  dVel = new Float32Array(DUST * 3),
  dLife = new Float32Array(DUST);
dustGeo.setAttribute('position', new T.BufferAttribute(dPos, 3));
const dustPts = new T.Points(
  dustGeo,
  new T.PointsMaterial({ color: '#b7ab98', map: DOT_TEX, size: 0.35, transparent: true, opacity: 0.4, depthWrite: false, sizeAttenuation: true }),
);
dustPts.frustumCulled = false;
scene.add(dustPts);
let dustI = 0;
for (let i = 0; i < DUST; i++) dPos[i * 3 + 1] = -99;
function puff(p: T.Vector3, n: T.Vector3, k: number) {
  for (let j = 0; j < k; j++) {
    const i = dustI;
    dustI = (dustI + 1) % DUST;
    dPos[i * 3] = p.x;
    dPos[i * 3 + 1] = p.y;
    dPos[i * 3 + 2] = p.z;
    const s = 0.6 + Math.random() * 1.6;
    dVel[i * 3] = n.x * s + (Math.random() - 0.5) * 0.8;
    dVel[i * 3 + 1] = n.y * s + Math.random() * 0.6;
    dVel[i * 3 + 2] = n.z * s + (Math.random() - 0.5) * 0.8;
    dLife[i] = 0.5 + Math.random() * 0.6;
  }
}

/* ---------------------------------------------------------------- what the bullet hit */
/** Panes already broken (a 2.4 m grid on each facade): a second shot goes through the hole. */
const broken = new Set<string>();
export const IMPACT_STAT = { glass: 0, holes: 0, ground: 0, flesh: 0 };
const _d = new T.Vector3(),
  _o = new T.Vector3();
/** Which way the wall at `p` faces: the side of the point that is outside a building (axis-aligned enough here). */
function wallNormal(p: T.Vector3, dir: T.Vector3, out: T.Vector3) {
  const e = 0.35;
  const ox = !buildingAt(p.x + e, p.z, p.y) ? 1 : !buildingAt(p.x - e, p.z, p.y) ? -1 : 0;
  const oz = !buildingAt(p.x, p.z + e, p.y) ? 1 : !buildingAt(p.x, p.z - e, p.y) ? -1 : 0;
  if (ox && oz) {
    // a corner: the face the bullet came at more squarely
    if (Math.abs(dir.x) > Math.abs(dir.z)) out.set(ox, 0, 0);
    else out.set(0, 0, oz);
  } else if (ox || oz) out.set(ox, 0, oz);
  else out.set(-dir.x, 0, -dir.z);
  return out.normalize();
}
/**
 * A bullet from `a` stopped at `b`. `hitPerson` when it struck someone. Draws the mark and plays the sound; nothing
 * else. Far from the camera (beyond 70 m) only the sound is kept.
 */
export function bulletImpact(a: T.Vector3, b: T.Vector3, hitPerson: boolean) {
  _d.subVectors(b, a);
  const L = _d.length();
  if (L < 0.01) return;
  _d.divideScalar(L);
  const far = Math.hypot(b.x - camera.position.x, b.z - camera.position.z) > 70;
  if (hitPerson) {
    IMPACT_STAT.flesh++;
    playAt('flesh', b.x, b.z, 0.55);
    return;
  }
  const gy = groundAt(b.x, b.z);
  // walk back to the surface: the tracer ends a little inside the building or the ground
  _o.copy(b);
  for (let i = 0; i < 12 && (buildingAt(_o.x, _o.z, _o.y) || _o.y < gy); i++) _o.addScaledVector(_d, -0.06);
  if (b.y <= gy + 0.05 || !buildingAt(b.x, b.z, b.y)) {
    // the street
    IMPACT_STAT.ground++;
    if (!far) {
      _n.set(0, 1, 0);
      _o.y = gy + 0.03;
      puff(_o, _n, 5);
      sparkBurst(_o.x, _o.y + 0.02, _o.z, '#e8d9b8', 2, 2);
    }
    playAt(Math.random() < 0.12 ? 'rico' : 'concrete', b.x, b.z, 0.32);
    return;
  }
  wallNormal(_o, _d, _n);
  const h = _o.y - gy;
  // shop windows on the street floor, windows above: glass most of the time on the ground floor, often higher up
  const glassy = h > 0.35 && (h < 3.2 ? Math.random() < 0.75 : Math.random() < 0.4);
  const cell = `${Math.round((_o.x * Math.abs(_n.z) + _o.z * Math.abs(_n.x)) / 2.4)}:${Math.round(h / 3)}:${Math.round(_o.x / 6)}:${Math.round(_o.z / 6)}`;
  if (glassy && !broken.has(cell)) {
    broken.add(cell);
    IMPACT_STAT.glass++;
    playAt('glass', _o.x, _o.z, 0.9);
    if (!far) {
      const big = h < 3.2;
      spawnShards(_o, _n, _d, big ? 46 : 24, big ? 1.8 : 1.1, big ? 1.6 : 1.0);
      placeDecal(webMesh, webI, _o, _n, big ? 1.4 : 0.9);
      webI = (webI + 1) % WEBS;
      webMesh.count = Math.min(WEBS, webMesh.count + 1);
    }
    return;
  }
  IMPACT_STAT.holes++;
  playAt(Math.random() < 0.18 ? 'rico' : 'concrete', _o.x, _o.z, 0.4);
  if (far) return;
  placeDecal(holeMesh, holeI, _o, _n, 0.7 + Math.random() * 0.6);
  holeI = (holeI + 1) % HOLES;
  holeMesh.count = Math.min(HOLES, holeMesh.count + 1);
  puff(_o, _n, 6);
  sparkBurst(_o.x, _o.y, _o.z, '#ffd9a0', 3, 3);
}
/** Glass from a car window or anything else that breaks without a facade (the car's own code calls it). */
export function shatterAt(p: T.Vector3, n: T.Vector3, size = 1) {
  playAt('glass', p.x, p.z, 0.8);
  spawnShards(p, n, n, Math.round(30 * size), 1.2 * size, 0.6 * size);
}

export function updImpacts(dt: number) {
  // shards: fall, tumble, skid to a stop on the ground and stay there (two minutes), glinting
  let any = false;
  for (let i = 0; i < SHARDS; i++) {
    const o = SH[i];
    if (!o.live) continue;
    any = true;
    const gy = groundAt(o.x, o.z) + 0.012;
    if (o.rest === 0) {
      o.vy -= 9.8 * dt;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.z += o.vz * dt;
      o.rx += o.wx * dt;
      o.ry += o.wy * dt;
      if (o.y <= gy) {
        o.y = gy;
        if (Math.abs(o.vy) > 1.6) {
          // one bounce, most of the energy gone
          o.vy = -o.vy * 0.22;
          o.vx *= 0.4;
          o.vz *= 0.4;
        } else {
          o.rest = 1e-3;
          o.rx = Math.PI / 2 + (Math.random() - 0.5) * 0.2; // flat on the ground
          o.ry = Math.random() * 6;
        }
      }
    } else {
      o.rest += dt;
      if (o.rest > 120) {
        o.live = false;
        o.y = -99;
      }
    }
    _e.set(o.rx, o.ry, o.rz);
    _q.setFromEuler(_e);
    _s.setScalar(o.s);
    _m.compose(_p.set(o.x, o.y, o.z), _q, _s);
    shardMesh.setMatrixAt(i, _m);
  }
  if (any) shardMesh.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < DUST; i++) {
    if (dLife[i] <= 0) continue;
    dLife[i] -= dt;
    const k = Math.exp(-dt * 3);
    dVel[i * 3] *= k;
    dVel[i * 3 + 1] = dVel[i * 3 + 1] * k - 0.3 * dt;
    dVel[i * 3 + 2] *= k;
    dPos[i * 3] += dVel[i * 3] * dt;
    dPos[i * 3 + 1] += dVel[i * 3 + 1] * dt;
    dPos[i * 3 + 2] += dVel[i * 3 + 2] * dt;
    if (dLife[i] <= 0) dPos[i * 3 + 1] = -99;
  }
  dustGeo.attributes.position.needsUpdate = true;
}
