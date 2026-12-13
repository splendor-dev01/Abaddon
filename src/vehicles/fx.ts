// Vehicle effects (docs/vehicles/VEHICLE_SYSTEM_DESIGN.md, stage V2): tyre smoke and engine smoke (one Points draw),
// skid marks (one ring-buffer mesh), drift scoring, turn indicators and hazards, police beacons and siren.
// Everything here is presentation: the drift score is shown to the player and is not a reward (events that pay are
// stage V5 and go through the authority).
import * as T from 'three';
import { camera, renderer, scene } from '../core/renderer';
import { isTouch } from '../core/util';
import { S } from '../core/state';
import { ENV, envHooks } from '../environment/env';
import { sfxCtx } from '../combat/guns';
import { VehicleState, forwardSpeed, sideSpeed } from './sim';
import type { DriveSpec } from './specs';

/* ---------------------------------------------------------------- smoke (tyres and a damaged engine) */
const NP = isTouch ? 140 : 280; // tyres, engines and burning wrecks (burn.ts) share it
const pos = new Float32Array(NP * 3),
  size = new Float32Array(NP),
  alpha = new Float32Array(NP),
  shade = new Float32Array(NP);
const vel = new Float32Array(NP * 3),
  life = new Float32Array(NP),
  age = new Float32Array(NP),
  grow = new Float32Array(NP),
  a0 = new Float32Array(NP);
let head = 0;
const geo = new T.BufferGeometry();
geo.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage));
geo.setAttribute('aSize', new T.BufferAttribute(size, 1).setUsage(T.DynamicDrawUsage));
geo.setAttribute('aAlpha', new T.BufferAttribute(alpha, 1).setUsage(T.DynamicDrawUsage));
geo.setAttribute('aShade', new T.BufferAttribute(shade, 1).setUsage(T.DynamicDrawUsage));
const smokeMat = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uScale: { value: 400 }, uLight: { value: 1 } },
  vertexShader: `attribute float aSize; attribute float aAlpha; attribute float aShade; uniform float uScale;
    varying float vA; varying float vS;
    void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
      gl_PointSize = aAlpha > 0.0 ? aSize * uScale / max(0.5, -mv.z) : 0.0; vA = aAlpha; vS = aShade; }`,
  fragmentShader: `varying float vA; varying float vS; uniform float uLight;
    void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d) * 4.0; if (r > 1.0) discard;
      float a = vA * (1.0 - r) * (1.0 - r);
      // a little texture so a cloud is not a flat disc
      float n = fract(sin(dot(floor(gl_PointCoord * 6.0), vec2(12.9898, 78.233))) * 43758.5453);
      gl_FragColor = vec4(vec3(vS * uLight) * (0.92 + 0.08 * n), a); }`,
});
const smoke = new T.Points(geo, smokeMat);
smoke.frustumCulled = false;
smoke.renderOrder = 3;
let smokeAdded = false;
/** One smoke puff: position, velocity, start size (m), growth (m/s), life (s), alpha, shade (0 black .. 1 white). */
export function emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, s0: number, g: number, l: number, a: number, sh: number) {
  const i = head;
  head = (head + 1) % NP;
  pos[i * 3] = x;
  pos[i * 3 + 1] = y;
  pos[i * 3 + 2] = z;
  vel[i * 3] = vx;
  vel[i * 3 + 1] = vy;
  vel[i * 3 + 2] = vz;
  size[i] = s0;
  grow[i] = g;
  life[i] = l;
  age[i] = 0;
  a0[i] = a;
  alpha[i] = a;
  shade[i] = sh;
}
let live = 0;
let dayK = 1;
envHooks.push((day: number) => {
  dayK = Math.min(1, Math.max(0, day));
});
function updSmoke(dt: number) {
  live = 0;
  for (let i = 0; i < NP; i++) {
    if (alpha[i] <= 0) continue;
    age[i] += dt;
    const k = age[i] / life[i];
    if (k >= 1) {
      alpha[i] = 0;
      continue;
    }
    live++;
    const drag = Math.pow(0.25, dt);
    vel[i * 3] *= drag;
    vel[i * 3 + 2] *= drag;
    vel[i * 3 + 1] = vel[i * 3 + 1] * drag + 0.5 * dt;
    pos[i * 3] += vel[i * 3] * dt;
    pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
    pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
    size[i] += grow[i] * dt;
    alpha[i] = a0[i] * (1 - k) * Math.min(1, age[i] * 8);
  }
  if (live || smoke.visible) {
    for (const n of ['position', 'aSize', 'aAlpha', 'aShade']) (geo.attributes[n] as T.BufferAttribute).needsUpdate = true;
  }
  smoke.visible = live > 0;
  const h = renderer.domElement.height;
  smokeMat.uniforms.uScale.value = h / (2 * Math.tan(((camera.fov || 60) * Math.PI) / 360));
  smokeMat.uniforms.uLight.value = 0.3 + 0.7 * dayK;
}

/* ---------------------------------------------------------------- skid marks */
const NS = isTouch ? 400 : 900;
const sp = new Float32Array(NS * 4 * 3),
  sa = new Float32Array(NS * 4);
const sidx = new Uint32Array(NS * 6);
for (let i = 0; i < NS; i++) {
  const v = i * 4;
  sidx.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * 6);
}
const sgeo = new T.BufferGeometry();
sgeo.setAttribute('position', new T.BufferAttribute(sp, 3).setUsage(T.DynamicDrawUsage));
sgeo.setAttribute('aA', new T.BufferAttribute(sa, 1).setUsage(T.DynamicDrawUsage));
sgeo.setIndex(new T.BufferAttribute(sidx, 1));
const skidMat = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -4,
  polygonOffsetUnits: -4,
  vertexShader: `attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(0.015, 0.015, 0.017, vA); }`,
});
const skids = new T.Mesh(sgeo, skidMat);
skids.frustumCulled = false;
skids.renderOrder = 1;
let sHead = 0,
  sDirty = false;
const last: ({ x: number; z: number; px: number; pz: number } | null)[] = [null, null, null, null];
function skidSeg(w: number, x: number, z: number, strength: number) {
  const l = last[w];
  if (!l) {
    last[w] = { x, z, px: 0, pz: 0 };
    return;
  }
  const dx = x - l.x,
    dz = z - l.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.3) return;
  if (d > 3) {
    last[w] = { x, z, px: 0, pz: 0 };
    return;
  }
  const hw = 0.11;
  const px = (-dz / d) * hw,
    pz = (dx / d) * hw;
  const i = sHead;
  sHead = (sHead + 1) % NS;
  const v = i * 12;
  // join to the previous segment's end edge so the mark is continuous
  const ax = l.px || px,
    az = l.pz || pz;
  sp.set([l.x - ax, 0.012, l.z - az, l.x + ax, 0.012, l.z + az, x - px, 0.012, z - pz, x + px, 0.012, z + pz], v);
  const a = Math.min(0.55, 0.15 + strength * 0.45) * (ENV.rain ? 0.45 : 1);
  sa.set([a, a, a, a], i * 4);
  last[w] = { x, z, px, pz };
  sDirty = true;
}
function fadeSkids(dt: number) {
  // marks wear away over about two minutes (the oldest are overwritten first anyway)
  if (!sDirty && Math.random() > dt * 2) return;
  const k = Math.pow(0.992, dt * 60 * 0.12);
  for (let i = 0; i < sa.length; i++) if (sa[i] > 0.004) sa[i] *= k;
  (sgeo.attributes.position as T.BufferAttribute).needsUpdate = true;
  (sgeo.attributes.aA as T.BufferAttribute).needsUpdate = true;
  sDirty = false;
}

/* ---------------------------------------------------------------- drift */
export const DRIFT = {
  /** current run: points, multiplier, seconds held */
  pts: 0,
  mult: 1,
  held: 0,
  gap: 9,
  /** the last run's result, shown for a moment */
  last: 0,
  lastT: 0,
  lost: false,
  /** best this session */
  best: 0,
  angle: 0,
};
function updDrift(s: VehicleState, dt: number, crashed: boolean) {
  const f = forwardSpeed(s),
    l = sideSpeed(s);
  const v = Math.hypot(f, l);
  const beta = Math.abs(Math.atan2(l, Math.max(0.1, f)));
  DRIFT.angle = v > 3 ? beta : 0;
  const drifting = f > 6 && beta > 0.26 && beta < 1.75;
  if (crashed && DRIFT.pts > 0) {
    DRIFT.last = Math.round(DRIFT.pts);
    DRIFT.lost = true;
    DRIFT.lastT = 2.2;
    DRIFT.pts = 0;
    DRIFT.mult = 1;
    DRIFT.held = 0;
    DRIFT.gap = 9;
    return;
  }
  if (drifting) {
    DRIFT.gap = 0;
    DRIFT.held += dt;
    DRIFT.mult = Math.min(5, 1 + Math.floor(DRIFT.held / 2));
    DRIFT.pts += dt * v * (beta * 57.3) * 0.12 * DRIFT.mult;
  } else if ((DRIFT.gap += dt) > 1.3 && DRIFT.pts > 0) {
    const p = Math.round(DRIFT.pts);
    DRIFT.last = p;
    DRIFT.lost = false;
    DRIFT.lastT = 2.2;
    DRIFT.best = Math.max(DRIFT.best, p);
    DRIFT.pts = 0;
    DRIFT.mult = 1;
    DRIFT.held = 0;
  }
  if (DRIFT.lastT > 0) DRIFT.lastT -= dt;
}

/* ---------------------------------------------------------------- indicators, beacons, siren */
export const SIG = { ind: 0 as 0 | 1 | 2 | 3, siren: false, turned: 0 };
/** Q / E (or the touch buttons): left / right indicator, again to cancel; X hazards. */
export function indicate(which: 1 | 2 | 3) {
  SIG.ind = SIG.ind === which ? 0 : which;
  SIG.turned = 0;
}
let blinkT = 0,
  lastBlink = false;
function updSignals(c: { spec: DriveSpec; mats: Record<string, T.MeshStandardMaterial>; st: VehicleState }, dt: number, on: boolean) {
  const M = c.mats;
  blinkT += dt;
  const b = on && SIG.ind > 0 && blinkT % 0.75 < 0.4;
  // a car alarm flashes every indicator in time with the horn
  const alarm = on && (c as any).alarmUntil > S.time && blinkT % 0.45 < 0.22;
  if (M.ind_L) M.ind_L.emissiveIntensity = alarm || (b && (SIG.ind === 1 || SIG.ind === 3)) ? 4 : 0;
  if (M.ind_R) M.ind_R.emissiveIntensity = alarm || (b && (SIG.ind === 2 || SIG.ind === 3)) ? 4 : 0;
  if (on && SIG.ind > 0 && b !== lastBlink) tick(b);
  lastBlink = b;
  // a turn indicator cancels itself once the wheel has gone over and come back, as a real one does
  if (on && (SIG.ind === 1 || SIG.ind === 2)) {
    const into = SIG.ind === 1 ? c.st.steer : -c.st.steer;
    if (into > 0.18) SIG.turned = 1;
    else if (SIG.turned && Math.abs(c.st.steer) < 0.04) SIG.ind = 0;
  }
  // police: red and blue, a double flash each side
  if (M.beacon_R || M.beacon_B) {
    const lit = on && SIG.siren;
    const t = (blinkT * 1.6) % 1;
    const flash = (p: number) => (t > p && t < p + 0.09) || (t > p + 0.15 && t < p + 0.24);
    if (M.beacon_R) M.beacon_R.emissiveIntensity = lit && flash(0) ? 9 : lit ? 0.4 : 0.15;
    if (M.beacon_B) M.beacon_B.emissiveIntensity = lit && flash(0.5) ? 9 : lit ? 0.4 : 0.15;
  }
  siren(on && SIG.siren && c.spec.id === 'police');
}
function tick(on: boolean) {
  const ctx = sfxCtx();
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(),
    g = ctx.createGain();
  o.type = 'square';
  o.frequency.value = on ? 1800 : 1350;
  g.gain.setValueAtTime(0.025, t);
  g.gain.exponentialRampToValueAtTime(0.0005, t + 0.03);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + 0.04);
}
let sir: null | { o: OscillatorNode; g: GainNode; lfo: OscillatorNode } = null;
function siren(on: boolean) {
  const ctx = sfxCtx();
  if (!ctx) return;
  if (on && !sir) {
    // a wail: the pitch sweeps between about 650 and 1350 Hz
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      lfo = ctx.createOscillator(),
      lg = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.value = 1000;
    lfo.frequency.value = 0.38;
    lg.gain.value = 350;
    lfo.connect(lg).connect(o.frequency);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    g.gain.value = 0;
    o.connect(lp).connect(g).connect(ctx.destination);
    o.start();
    lfo.start();
    g.gain.setTargetAtTime(0.05, ctx.currentTime, 0.1);
    sir = { o, g, lfo };
  } else if (!on && sir) {
    const s = sir;
    sir = null;
    s.g.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    setTimeout(() => {
      s.o.stop();
      s.lfo.stop();
    }, 500);
  }
}

/* ---------------------------------------------------------------- per frame */
const _w = [
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
];
/** Effects for the car at the wheel (or null on foot: the smoke and marks still age). */
export function updVehicleFx(
  c: null | { spec: DriveSpec; mats: Record<string, T.MeshStandardMaterial>; st: VehicleState; cond: number; box: { x: number; z: number } },
  dt: number,
  crashed: boolean,
) {
  if (!smokeAdded) {
    scene.add(smoke, skids);
    smokeAdded = true;
  }
  if (c) {
    const s = c.st,
      sp = c.spec;
    const fx = Math.sin(s.yaw),
      fz = Math.cos(s.yaw),
      sx = Math.cos(s.yaw),
      sz = -Math.sin(s.yaw);
    const v = Math.hypot(s.vx, s.vz);
    const cgB = sp.wheelbase - sp.cgFront;
    for (let i = 0; i < 4; i++) {
      // sim order: 0 front right, 1 front left, 2 rear right, 3 rear left (+S is the car's left)
      const front = i < 2,
        left = i % 2 === 1;
      const a = front ? sp.cgFront : -cgB,
        b = (left ? 1 : -1) * sp.track * 0.5;
      const wx = s.x + fx * a + sx * b,
        wz = s.z + fz * a + sz * b;
      const slip = s.slip[i];
      const spinning = Math.abs(s.rpm) > 0 && slip > 0.5;
      if (slip > 0.4 && (v > 1.5 || spinning)) {
        skidSeg(i, wx, wz, slip);
        const rate = (ENV.rain ? 6 : 26) * slip * dt;
        if (Math.random() < rate) emit(wx, 0.25, wz, s.vx * 0.15 + (Math.random() - 0.5), 0.3, s.vz * 0.15 + (Math.random() - 0.5), 0.5, 2.2, 1.7, 0.33, 0.86);
      } else last[i] = null;
    }
    // a damaged engine smokes from under the hood: light grey at first, dark when it is nearly gone
    if (c.cond < 45) {
      const k = 1 - c.cond / 45;
      if (Math.random() < (6 + 22 * k) * dt) {
        const hx = s.x + fx * (sp.cgFront + 0.3),
          hz = s.z + fz * (sp.cgFront + 0.3);
        emit(hx + (Math.random() - 0.5) * 0.4, sp.H * 0.62, hz + (Math.random() - 0.5) * 0.4, s.vx * 0.3, 0.9, s.vz * 0.3, 0.35, 1.3 + k, 1.4 + k, 0.22 + 0.3 * k, 0.7 - 0.55 * k);
      }
    }
    updDrift(s, dt, crashed);
    updSignals(c, dt, true);
  } else {
    for (let i = 0; i < 4; i++) last[i] = null;
    siren(false);
    if (DRIFT.pts > 0) {
      DRIFT.pts = 0;
      DRIFT.mult = 1;
      DRIFT.held = 0;
    }
  }
  void _w;
  updSmoke(dt);
  fadeSkids(dt);
}
/** For checks (window.__fl.VFX). */
export const VFX_DEBUG = {
  get smoke() {
    return live;
  },
  get skids() {
    let n = 0;
    for (let i = 0; i < NS; i++) if (sa[i * 4] > 0.01) n++;
    return n;
  },
  DRIFT,
  SIG,
};
