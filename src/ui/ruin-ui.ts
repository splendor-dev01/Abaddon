// W6: what a war does to the city, drawn from the authority's state (havoc.ts, scars.ts):
//  - high-rises on fire: flames bursting out of the windows floor after floor, a glow on the facade and a column of
//    black smoke off the roof that can be seen from across Midtown; once gutted, charred floors and a thin smoke
//  - battle scars where people fought: craters with broken asphalt, scorch, brass casings where people fired, debris,
//    and numbered evidence markers inside police tape where someone went down. No blood, no bodies.
//  - the city's devastation meter under the score, and the alerts when the city burns, falls and stands again
import * as T from 'three';
import { camera, renderer, scene } from '../core/renderer';
import { WARM } from '../core/warmup';
import { S, player } from '../core/state';
import { isTouch } from '../core/util';
import { groundAt } from '../world/district';
import { BLD, forNear, nearestEdge } from '../world/collision';
import { RUIN, TOWERS } from '../conflict/havoc';
import { HV } from './havoc-ui';
import { SOLOV } from './solo-ui';
import { envHooks } from '../environment/env';

/* ---------------------------------------------------------------- particles (one draw for flames, one for smoke) */
type Pool = { n: number; pos: Float32Array; vel: Float32Array; size: Float32Array; grow: Float32Array; alpha: Float32Array; a0: Float32Array; age: Float32Array; life: Float32Array; shade: Float32Array; head: number; geo: T.BufferGeometry; pts: T.Points; mat: T.ShaderMaterial; lift: number };
function pool(n: number, additive: boolean, lift: number): Pool {
  const p: Pool = {
    n,
    pos: new Float32Array(n * 3),
    vel: new Float32Array(n * 3),
    size: new Float32Array(n),
    grow: new Float32Array(n),
    alpha: new Float32Array(n),
    a0: new Float32Array(n),
    age: new Float32Array(n),
    life: new Float32Array(n),
    shade: new Float32Array(n),
    head: 0,
    geo: new T.BufferGeometry(),
    pts: null as any,
    mat: null as any,
    lift,
  };
  p.geo.setAttribute('position', new T.BufferAttribute(p.pos, 3).setUsage(T.DynamicDrawUsage));
  p.geo.setAttribute('aSize', new T.BufferAttribute(p.size, 1).setUsage(T.DynamicDrawUsage));
  p.geo.setAttribute('aAlpha', new T.BufferAttribute(p.alpha, 1).setUsage(T.DynamicDrawUsage));
  p.geo.setAttribute('aShade', new T.BufferAttribute(p.shade, 1).setUsage(T.DynamicDrawUsage));
  p.mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // flames are drawn solid (normal blending): added light washes out to beige against a sunlit facade
    blending: T.NormalBlending,
    uniforms: { uScale: { value: 400 }, uLight: { value: 1 } },
    vertexShader: `attribute float aSize; attribute float aAlpha; attribute float aShade; uniform float uScale;
      varying float vA; varying float vS;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = aAlpha > 0.0 ? aSize * uScale / max(0.5, -mv.z) : 0.0; vA = aAlpha; vS = aShade; }`,
    fragmentShader: additive
      ? `varying float vA; varying float vS;
        void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d) * 4.0; if (r > 1.0) discard;
          float a = vA * (1.0 - r) * (1.0 - r);
          // linear colours (the output pass converts to sRGB): white-yellow core, orange body, deep red tips
          vec3 hot = vec3(1.0, 0.72, 0.32), mid = vec3(1.0, 0.24, 0.03), cool = vec3(0.45, 0.035, 0.004);
          vec3 c = vS > 0.5 ? mix(mid, hot, (vS - 0.5) * 2.0) : mix(cool, mid, vS * 2.0);
          gl_FragColor = vec4(c * 1.15, min(1.0, a * 1.4)); }`
      : `varying float vA; varying float vS; uniform float uLight;
        void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d) * 4.0; if (r > 1.0) discard;
          float a = vA * (1.0 - r) * (1.0 - r);
          float n = fract(sin(dot(floor(gl_PointCoord * 6.0), vec2(12.9898, 78.233))) * 43758.5453);
          gl_FragColor = vec4(vec3(vS * uLight) * (0.9 + 0.1 * n), a); }`,
  });
  p.pts = new T.Points(p.geo, p.mat);
  p.pts.frustumCulled = false;
  p.pts.renderOrder = additive ? 4 : 3;
  return p;
}
function put(p: Pool, x: number, y: number, z: number, vx: number, vy: number, vz: number, s0: number, g: number, l: number, a: number, sh: number) {
  const i = p.head;
  p.head = (p.head + 1) % p.n;
  p.pos.set([x, y, z], i * 3);
  p.vel.set([vx, vy, vz], i * 3);
  p.size[i] = s0;
  p.grow[i] = g;
  p.life[i] = l;
  p.age[i] = 0;
  p.a0[i] = a;
  p.alpha[i] = a;
  p.shade[i] = sh;
}
function step(p: Pool, dt: number, light: number) {
  let live = 0;
  for (let i = 0; i < p.n; i++) {
    if (p.alpha[i] <= 0) continue;
    p.age[i] += dt;
    const k = p.age[i] / p.life[i];
    if (k >= 1) {
      p.alpha[i] = 0;
      continue;
    }
    live++;
    const drag = Math.pow(0.6, dt);
    p.vel[i * 3] = p.vel[i * 3] * drag + 0.6 * dt; // the wind off the Hudson leans every column a little east
    p.vel[i * 3 + 2] *= drag;
    p.vel[i * 3 + 1] = p.vel[i * 3 + 1] * drag + p.lift * dt;
    p.pos[i * 3] += p.vel[i * 3] * dt;
    p.pos[i * 3 + 1] += p.vel[i * 3 + 1] * dt;
    p.pos[i * 3 + 2] += p.vel[i * 3 + 2] * dt;
    p.size[i] += p.grow[i] * dt;
    p.alpha[i] = p.a0[i] * (1 - k) * Math.min(1, p.age[i] * 6);
  }
  if (live || p.pts.visible) for (const n of ['position', 'aSize', 'aAlpha', 'aShade']) (p.geo.attributes[n] as T.BufferAttribute).needsUpdate = true;
  p.pts.visible = live > 0;
  p.mat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(((camera.fov || 60) * Math.PI) / 360));
  p.mat.uniforms.uLight.value = light;
}
let FIRE: Pool | null = null,
  SMOKE: Pool | null = null;
function pools() {
  if (FIRE) return;
  FIRE = pool(isTouch ? 220 : 520, true, 2.2);
  SMOKE = pool(isTouch ? 260 : 640, false, 1.6);
  scene.add(FIRE.pts, SMOKE.pts);
}
WARM.push(() => [pool(4, true, 2.2).pts, pool(4, false, 1.6).pts]);

/* ---------------------------------------------------------------- the high-rises */
type Tw = { id: string; ok: boolean; x: number; z: number; y0: number; h: number; nx: number; nz: number; tx: number; tz: number; w: number; floors: number[]; st: string; deco: T.Group | null; glow: T.Sprite | null };
const TW: Tw[] = [];
function resolveTowers() {
  if (TW.length || !BLD.length) return;
  for (const q of TOWERS) {
    // the tallest building on the corner the authority names
    let best: any = null;
    forNear(q.x, q.z, 60, (b) => {
      if (Math.hypot(b.cx - q.x, b.cz - q.z) < 70 && (!best || b.h > best.h)) best = b;
    });
    if (!best) {
      TW.push({ id: q.id, ok: false } as Tw);
      continue;
    }
    // the face of it that looks onto the corner
    const e = nearestEdge(best, q.x, q.z);
    let nx = q.x - e.x,
      nz = q.z - e.z;
    const d = Math.hypot(nx, nz) || 1;
    ((nx /= d), (nz /= d));
    const w = Math.min(26, Math.max(10, Math.sqrt(best.area) * 0.7));
    // which floors burn first (seeded per tower, so every player sees the same floors)
    let sd = 0;
    for (const c of q.id) sd = (sd * 31 + c.charCodeAt(0)) >>> 0;
    const rnd = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
    const floors = Array.from({ length: 7 }, () => 0.18 + rnd() * 0.74).sort((a, b) => a - b);
    TW.push({ id: q.id, ok: true, x: e.x + nx * 0.4, z: e.z + nz * 0.4, y0: groundAt(e.x, e.z), h: Math.max(30, best.h), nx, nz, tx: -nz, tz: nx, w, floors, st: 'ok', deco: null, glow: null });
  }
}
let charTex: T.CanvasTexture | null = null;
function charTexture() {
  if (charTex) return charTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  // soot rising from a window: dark at the bottom, licks upwards, ragged edges
  for (let i = 0; i < 40; i++) {
    const x = 64 + (Math.random() - 0.5) * 70,
      w = 14 + Math.random() * 30;
    const gr = g.createLinearGradient(0, 256, 0, 40 + Math.random() * 60);
    gr.addColorStop(0, 'rgba(6,5,4,0.55)');
    gr.addColorStop(1, 'rgba(6,5,4,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(x, 200, w / 2, 160 + Math.random() * 40, 0, 0, Math.PI * 2);
    g.fill();
  }
  charTex = new T.CanvasTexture(c);
  charTex.colorSpace = T.SRGBColorSpace;
  return charTex;
}
let glowTex: T.CanvasTexture | null = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,170,90,1)');
  gr.addColorStop(0.4, 'rgba(255,100,30,0.4)');
  gr.addColorStop(1, 'rgba(255,60,10,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  glowTex = new T.CanvasTexture(c);
  return glowTex;
}
/** Charred floors on the facade (a gutted or damaged tower), as decals standing just off the wall. */
function charDeco(t: Tw, n: number, strong: number) {
  const g = new T.Group();
  const mat = new T.MeshBasicMaterial({ map: charTexture(), transparent: true, depthWrite: false, opacity: strong, polygonOffset: true, polygonOffsetFactor: -2 });
  for (let i = 0; i < n; i++) {
    const f = t.floors[i % t.floors.length];
    const m = new T.Mesh(new T.PlaneGeometry(t.w * (0.35 + (i % 3) * 0.12), Math.min(14, t.h * 0.16)), mat);
    const u = ((i * 0.37) % 1) - 0.5;
    m.position.set(t.x + t.nx * 0.15 + t.tx * u * t.w * 0.8, t.y0 + f * t.h, t.z + t.nz * 0.15 + t.tz * u * t.w * 0.8);
    m.lookAt(m.position.x + t.nx, m.position.y, m.position.z + t.nz);
    g.add(m);
  }
  scene.add(g);
  return g;
}
function dropDeco(t: Tw) {
  if (!t.deco) return;
  scene.remove(t.deco);
  t.deco.traverse((o: any) => {
    if (o.isMesh) {
      o.geometry.dispose();
      if (o.material && o.material.map === charTex) o.material.dispose();
    }
  });
  t.deco = null;
}
const vnow = () => SOLOV.now + (performance.now() / 1000 - SOLOV.at);
function updTowers(dt: number) {
  resolveTowers();
  if (!player) return;
  for (const t of TW) {
    if (!t.ok) continue;
    const sv = HV.sites[t.id];
    const st = sv ? sv.st : 'ok';
    const d = Math.hypot(player.x - t.x, player.z - t.z);
    // the soot stays on the facade once it has burned (until a rebuild)
    const want = d > 900 ? 'ok' : st === 'fire' ? 'fire' : st;
    if (want !== t.st) {
      dropDeco(t);
      if (want === 'ruin') t.deco = charDeco(t, 7, 0.95);
      else if (want === 'hit') t.deco = charDeco(t, 2, 0.6);
      else if (want === 'fire') t.deco = charDeco(t, 5, 0.8);
      t.st = want;
    }
    if (st === 'fire' && d < 1400) burnTower(t, dt, sv!, d);
    else if (t.glow) t.glow.visible = false;
    if (st === 'ruin' && d < 600 && Math.random() < dt * 3) {
      // what is left smoulders: a thin grey plume off the roof
      put(SMOKE!, t.x + t.tx * (Math.random() - 0.5) * t.w * 0.6 - t.nx * 4, t.y0 + t.h, t.z + t.tz * (Math.random() - 0.5) * t.w * 0.6 - t.nz * 4, 0, 1.5, 0, 4, 2.5, 9, 0.25, 0.32);
    }
  }
}
function burnTower(t: Tw, dt: number, sv: any, d: number) {
  const age = vnow() - (sv.fireT || sv.t);
  // floors catch one after another, the first ones in seconds, the whole stack within the burn
  const lit = Math.min(t.floors.length, 1 + Math.floor((age / RUIN.towerBurn) * t.floors.length * 1.4));
  const spraying = HV.engines.some((e) => e.site === t.id && e.st === 'spray');
  const k = spraying ? 0.45 : 1;
  const far = d > 500;
  for (let i = 0; i < lit; i++) {
    const y = t.y0 + t.floors[i] * t.h;
    // tongues of flame out of the windows of that floor, licking up the facade
    const n = Math.min(12, Math.floor((far ? 14 : isTouch ? 30 : 60) * k * dt + Math.random()));
    for (let j = 0; j < n; j++) {
      const u = (Math.random() - 0.5) * t.w * 0.85;
      put(FIRE!, t.x + t.tx * u + t.nx * 0.6, y + Math.random() * 1.5, t.z + t.tz * u + t.nz * 0.6, t.nx * (0.6 + Math.random()), 1.5 + Math.random() * 2.5, t.nz * (0.6 + Math.random()), 3.6 + Math.random() * 4, 1.8, 0.8 + Math.random() * 0.7, 0.9, 0.1 + Math.random() * 0.65);
    }
    // and the black smoke pouring out above it
    if (Math.random() < dt * (far ? 4 : 12) * k) {
      const u = (Math.random() - 0.5) * t.w * 0.7;
      put(SMOKE!, t.x + t.tx * u + t.nx * 1.5, y + 2.5, t.z + t.tz * u + t.nz * 1.5, t.nx * 1.4, 2.5, t.nz * 1.4, 5, 3.6, 10, 0.8, spraying ? 0.45 : 0.06);
    }
  }
  // the column off the roof: wide, dark, rising high over the skyline
  const m = Math.min(6, Math.floor((far ? 5 : 10) * dt + Math.random()));
  for (let j = 0; j < m; j++)
    put(SMOKE!, t.x - t.nx * 6 + t.tx * (Math.random() - 0.5) * t.w * 0.6, t.y0 + t.h + 2, t.z - t.nz * 6 + t.tz * (Math.random() - 0.5) * t.w * 0.6, (Math.random() - 0.5) * 1.2, 3 + Math.random() * 2, (Math.random() - 0.5) * 1.2, 10 + Math.random() * 7, 5, 18, 0.75, spraying ? 0.5 : 0.05);
  // the fire's light on the facade and the street
  if (!t.glow) {
    t.glow = new T.Sprite(new T.SpriteMaterial({ map: glowTexture(), blending: T.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
    scene.add(t.glow);
  }
  t.glow.visible = true;
  const mid = t.floors[Math.max(0, lit - 1) >> 1];
  t.glow.position.set(t.x + t.nx * 4, t.y0 + mid * t.h, t.z + t.nz * 4);
  t.glow.scale.setScalar(t.w * 2.2);
  (t.glow.material as T.SpriteMaterial).opacity = (spraying ? 0.25 : 0.55) * (0.82 + 0.18 * Math.sin(S.time * 13 + t.x) * Math.sin(S.time * 5.1));
}

/* ---------------------------------------------------------------- battle scars */
type ScarV = { id: string; x: number; z: number; w: number; c: number; f: number; d: number; t: number };
export const SCARS = { list: [] as ScarV[] };
type Drawn = { id: string; key: string; g: T.Group };
const DRAWN = new Map<string, Drawn>();
const brassGeo = new T.CylinderGeometry(0.0055, 0.0055, 0.024, 6).rotateZ(Math.PI / 2);
const brassMat = new T.MeshStandardMaterial({ color: 0xc9a23a, roughness: 0.32, metalness: 0.95 });
const rubbleGeo = new T.DodecahedronGeometry(0.12, 0);
const rubbleMat = new T.MeshStandardMaterial({ color: 0x4a4a4c, roughness: 0.95, metalness: 0 });
const chipGeo = new T.PlaneGeometry(0.22, 0.16).rotateX(-Math.PI / 2);
const chipMat = new T.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.9, side: T.DoubleSide });
const tapeMat = new T.MeshBasicMaterial({ color: 0xf2c418, side: T.DoubleSide });
const stakeGeo = new T.CylinderGeometry(0.02, 0.02, 1.0, 5);
const stakeMat = new T.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.7 });
let craterTex: T.CanvasTexture | null = null;
function craterTexture() {
  if (craterTex) return craterTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  gr.addColorStop(0, 'rgba(10,9,8,0.98)');
  gr.addColorStop(0.3, 'rgba(22,19,17,0.95)');
  gr.addColorStop(0.55, 'rgba(40,36,33,0.7)');
  gr.addColorStop(1, 'rgba(40,36,33,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  // cracks out through the asphalt
  g.strokeStyle = 'rgba(8,7,6,0.75)';
  for (let i = 0; i < 18; i++) {
    let a = Math.random() * Math.PI * 2,
      r = 18,
      x = 64 + Math.cos(a) * r,
      y = 64 + Math.sin(a) * r;
    g.lineWidth = 1 + Math.random() * 1.5;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      a += (Math.random() - 0.5) * 0.7;
      r += 6 + Math.random() * 6;
      g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    }
    g.stroke();
  }
  craterTex = new T.CanvasTexture(c);
  craterTex.colorSpace = T.SRGBColorSpace;
  return craterTex;
}
const craterGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const markerTex: T.CanvasTexture[] = [];
function markerTexture(n: number) {
  if (markerTex[n]) return markerTex[n];
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f3c51b';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#111';
  g.font = 'bold 44px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 32, 36);
  markerTex[n] = new T.CanvasTexture(c);
  markerTex[n].colorSpace = T.SRGBColorSpace;
  return markerTex[n];
}
/** A folded evidence tent: two cards leaning together, a number on each face. */
function marker(n: number) {
  const g = new T.Group();
  const m = new T.MeshStandardMaterial({ map: markerTexture(n), roughness: 0.6 });
  for (const s of [-1, 1]) {
    const p = new T.Mesh(new T.PlaneGeometry(0.11, 0.12), m);
    p.position.set(0, 0.055, s * 0.03);
    p.rotation.x = s * 0.5;
    if (s < 0) p.rotation.y = Math.PI;
    g.add(p);
  }
  return g;
}
function seeded(id: string) {
  let sd = 7;
  for (const c of id) sd = (sd * 31 + c.charCodeAt(0)) >>> 0;
  return () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function buildScar(q: ScarV) {
  const g = new T.Group();
  const rnd = seeded(q.id);
  const y = (x: number, z: number) => groundAt(x, z) + 0.02;
  // craters, and the broken asphalt thrown round them
  const nc = Math.min(4, q.c);
  const rubble = new T.InstancedMesh(rubbleGeo, rubbleMat, Math.max(1, nc * 14));
  rubble.count = 0;
  const M = new T.Matrix4(),
    Q = new T.Quaternion(),
    E = new T.Euler(),
    V = new T.Vector3(),
    Sc = new T.Vector3();
  for (let i = 0; i < nc; i++) {
    const cx = q.x + (rnd() - 0.5) * 6,
      cz = q.z + (rnd() - 0.5) * 6;
    const r = 1.4 + rnd() * 0.9;
    const m = new T.Mesh(craterGeo, new T.MeshBasicMaterial({ map: craterTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
    m.scale.set(r * 2, 1, r * 2);
    m.rotation.y = rnd() * Math.PI * 2;
    m.position.set(cx, y(cx, cz) + 0.01, cz);
    m.renderOrder = 1;
    g.add(m);
    for (let j = 0; j < 14; j++) {
      const a = rnd() * Math.PI * 2,
        rr = r * (0.7 + rnd() * 0.9);
      const x = cx + Math.cos(a) * rr,
        z = cz + Math.sin(a) * rr;
      const s = 0.5 + rnd() * 1.6;
      M.compose(V.set(x, y(x, z) + 0.03 * s, z), Q.setFromEuler(E.set(rnd() * 3, rnd() * 3, rnd() * 3)), Sc.set(s, s * 0.6, s));
      rubble.setMatrixAt(rubble.count++, M);
    }
  }
  if (rubble.count) ((rubble.castShadow = true), g.add(rubble));
  // brass where people fired
  const nb = Math.min(isTouch ? 50 : 110, Math.round(q.f * 1.3));
  if (nb) {
    const brass = new T.InstancedMesh(brassGeo, brassMat, nb);
    for (let i = 0; i < nb; i++) {
      const a = rnd() * Math.PI * 2,
        rr = Math.sqrt(rnd()) * 3.2;
      const x = q.x + Math.cos(a) * rr,
        z = q.z + Math.sin(a) * rr;
      M.compose(V.set(x, y(x, z) + 0.005, z), Q.setFromEuler(E.set(0, rnd() * 6.3, 0)), Sc.set(1, 1, 1));
      brass.setMatrixAt(i, M);
    }
    g.add(brass);
  }
  // debris: chips of plaster and glass, paper
  const nd = Math.min(40, Math.round(q.f * 0.35 + q.c * 8));
  if (nd) {
    const chips = new T.InstancedMesh(chipGeo, chipMat, nd);
    for (let i = 0; i < nd; i++) {
      const a = rnd() * Math.PI * 2,
        rr = Math.sqrt(rnd()) * 5;
      const x = q.x + Math.cos(a) * rr,
        z = q.z + Math.sin(a) * rr;
      const s = 0.4 + rnd() * 0.9;
      M.compose(V.set(x, y(x, z) + 0.01, z), Q.setFromEuler(E.set(0, rnd() * 6.3, 0)), Sc.set(s, 1, s));
      chips.setMatrixAt(i, M);
    }
    g.add(chips);
  }
  // someone went down here: numbered evidence markers, and the police tape round it all
  const nm = Math.min(6, q.d);
  for (let i = 0; i < nm; i++) {
    const a = rnd() * Math.PI * 2,
      rr = 0.8 + rnd() * 2.2;
    const x = q.x + Math.cos(a) * rr,
      z = q.z + Math.sin(a) * rr;
    const mk = marker(i + 1);
    mk.position.set(x, y(x, z), z);
    mk.rotation.y = rnd() * 6.3;
    g.add(mk);
  }
  if (q.d > 0 || q.c > 1) {
    const R = 5.5,
      pts: [number, number][] = [];
    const a0 = rnd() * Math.PI;
    for (let i = 0; i < 5; i++) {
      const a = a0 + (i / 5) * Math.PI * 2;
      pts.push([q.x + Math.cos(a) * R * (0.85 + rnd() * 0.3), q.z + Math.sin(a) * R * (0.85 + rnd() * 0.3)]);
    }
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i],
        [bx, bz] = pts[(i + 1) % pts.length];
      const st = new T.Mesh(stakeGeo, stakeMat);
      st.position.set(ax, y(ax, az) + 0.5, az);
      g.add(st);
      const L = Math.hypot(bx - ax, bz - az);
      const tp = new T.Mesh(new T.PlaneGeometry(L, 0.07), tapeMat);
      const ya = y(ax, az) + 0.9,
        yb = y(bx, bz) + 0.9;
      tp.position.set((ax + bx) / 2, (ya + yb) / 2 - 0.04, (az + bz) / 2);
      tp.rotation.y = -Math.atan2(bz - az, bx - ax);
      g.add(tp);
    }
  }
  scene.add(g);
  return g;
}
function dropScar(d: Drawn) {
  scene.remove(d.g);
  d.g.traverse((o: any) => {
    if (o.isInstancedMesh) o.dispose();
    else if (o.isMesh) {
      if (o.geometry !== craterGeo && o.geometry !== stakeGeo) o.geometry.dispose();
      if (o.material !== tapeMat && o.material !== stakeMat) {
        if (o.material.map && !markerTex.includes(o.material.map) && o.material.map !== craterTex) o.material.map.dispose();
        if (!o.material.map || o.material.map === craterTex || markerTex.includes(o.material.map)) o.material.dispose();
      }
    }
  });
}
let scarT = 0;
function updScars(dt: number) {
  if (!player) return;
  if ((scarT -= dt) > 0) return;
  scarT = 0.5;
  // the nearest dozen within reach are drawn; a scar is rebuilt when it grows a step
  const near = SCARS.list
    .map((q) => ({ q, d: Math.hypot(q.x - player.x, q.z - player.z) }))
    .filter((o) => o.d < 240)
    .sort((a, b) => a.d - b.d)
    .slice(0, isTouch ? 8 : 14);
  const keep = new Set<string>();
  for (const { q } of near) {
    const key = `${Math.min(4, q.c)}:${Math.min(6, q.d)}:${Math.round(Math.min(q.f, 120) / 10)}`;
    keep.add(q.id);
    const had = DRAWN.get(q.id);
    if (had && had.key === key) continue;
    if (had) dropScar(had);
    DRAWN.set(q.id, { id: q.id, key, g: buildScar(q) });
  }
  for (const [id, d] of DRAWN) if (!keep.has(id)) (dropScar(d), DRAWN.delete(id));
  // a fresh fight still smokes
  const t = vnow();
  for (const { q } of near) if (q.c > 0 && t - q.t < 90) put(SMOKE!, q.x + (Math.random() - 0.5) * 3, groundAt(q.x, q.z) + 0.3, q.z + (Math.random() - 0.5) * 3, 0, 0.6, 0, 0.8, 0.9, 5, 0.35, 0.3);
}

/* ---------------------------------------------------------------- the devastation meter */
let bar: HTMLElement | null = null;
function meter(v: any) {
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'wreckBar';
    bar.hidden = true;
    bar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-6 1-9.5Z" fill="currentColor"/></svg><span class="wl">City damage</span><span class="wt"><i></i></span><b></b>';
    document.body.appendChild(bar);
  }
  const c = v && v.city;
  const w = c && typeof c.wreck === 'number' ? c.wreck : 0;
  bar.hidden = !(S.mode === 'play' && w >= 1);
  document.body.classList.toggle('wrecked', !bar.hidden);
  if (bar.hidden) return;
  const fallen = !!c.fallen;
  bar.classList.toggle('fallen', fallen);
  bar.classList.toggle('hot', !fallen && w >= 50);
  (bar.querySelector('.wl') as HTMLElement).textContent = fallen ? 'CITY FALLEN' : 'City damage';
  (bar.querySelector('.wt i') as HTMLElement).style.width = Math.min(100, w) + '%';
  (bar.querySelector('b') as HTMLElement).textContent = Math.round(w) + '%';
}

/* ---------------------------------------------------------------- per frame (citywar.ts) */
let dayK = 1;
envHooks.push((day: number) => {
  dayK = Math.min(1, Math.max(0, day));
});
export function setRuin(v: any) {
  SCARS.list = (v && v.scars) || [];
  meter(v);
}
export function updRuin(dt: number) {
  pools();
  if (S.mode === 'play' && player) {
    updTowers(dt);
    updScars(dt);
  }
  step(FIRE!, dt, 1);
  step(SMOKE!, dt, Math.max(0.3, Math.min(1, dayK)));
}
export const RUIN_DEBUG = { TW, SCARS, DRAWN, TOWERS, pools: () => ({ FIRE, SMOKE }) };
