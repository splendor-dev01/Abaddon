import { gameAudioOutput } from '../share/audio-bus';
// Police light bars and sirens, shared by every police car in the game: the one the player drives (fx.ts), units on
// patrol and in pursuit, roadblocks (puppets.ts) and the cars answering a City War incident (citywar.ts, drawn as
// puppets too).
//
// Light bar: the model's red and blue beacon lenses flash in a real-world pattern (quad flashes alternating sides,
// then a burst of both, the patterns cycling every few seconds), each lens has an additive glare flare that reads at
// a distance and in daylight, and the cars nearest the camera throw coloured light on the street from a fixed pool of
// point lights (lights are never added or removed: that would recompile every lit material in the city).
//
// Siren: an electronic siren, synthesised (two detuned oscillators, soft-clipped and band-passed like a horn speaker)
// with the cycles real units use: wail (a slow rise and fall, about 4 s), yelp (fast sweeps) and a short "whoop" when
// a car starts its run. The voices nearest the camera play, quieter and duller with distance (air absorption and the
// buildings between), panned to where the car is and Doppler-shifted by its speed toward or away from the listener.
import * as T from 'three';
import { camera, scene } from '../core/renderer';
import { S } from '../core/state';
import { ENV } from '../environment/env';
import { sfxCtx } from '../combat/guns';

export type SirenMode = 'wail' | 'yelp';
export type SirenSrc = { id: string; x: number; z: number; vx: number; vz: number; mode?: SirenMode; inside?: boolean; fresh?: boolean };
export type BarSrc = { x: number; z: number; ph: number };

/** Filled each frame by whoever draws a police car (cleared by updEmergency). */
export const EMERG = { sirens: [] as SirenSrc[], bars: [] as BarSrc[] };

/* ---------------------------------------------------------------- flash pattern */
/**
 * Brightness of the red (left) and blue (right) lenses, 0..1, at time t for a car with phase ph. Three patterns of
 * 1.2 s each, in turn: quad flash alternating sides, double flash alternating, then both sides together.
 */
export function flashPattern(t: number, ph = 0): [number, number] {
  const tt = t + ph * 3.7;
  const pat = Math.floor(tt / 3.6) % 3;
  const u = (tt % 1.2) / 1.2;
  const pulses = (x: number, n: number, w: number) => {
    // n short pulses in [0, 0.5) of the half-cycle x (0..1)
    if (x >= 0.5) return 0;
    const k = (x / 0.5) * n;
    return k % 1 < w ? 1 : 0;
  };
  if (pat === 0) {
    const half = u < 0.5;
    const x = half ? u * 2 : (u - 0.5) * 2;
    const on = pulses(x, 4, 0.55);
    return half ? [on, 0] : [0, on];
  }
  if (pat === 1) {
    const half = u < 0.5;
    const x = half ? u * 2 : (u - 0.5) * 2;
    const on = pulses(x, 2, 0.6);
    return half ? [on, 0] : [0, on];
  }
  const on = pulses(u, 3, 0.5);
  const alt = u >= 0.5 ? pulses(u - 0.5, 3, 0.5) : 0;
  return [on || alt, alt || on];
}

/* ---------------------------------------------------------------- glare flares on a car's lenses */
let flareTex: T.Texture = null;
function flareTexture() {
  if (flareTex) return flareTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  // a horizontal streak, like a lens flare from a bright point
  const st = g.createLinearGradient(0, 0, 64, 0);
  st.addColorStop(0, 'rgba(255,255,255,0)');
  st.addColorStop(0.5, 'rgba(255,255,255,0.5)');
  st.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = st;
  g.fillRect(0, 30, 64, 4);
  flareTex = new T.CanvasTexture(c);
  flareTex.colorSpace = T.SRGBColorSpace;
  return flareTex;
}
type Flares = { r: T.Sprite; b: T.Sprite };
const FLARES = new WeakMap<object, Flares | null>();
const RED = new T.Color('#ff2020'),
  BLUE = new T.Color('#2a5cff');
function lensCentre(root: T.Object3D, mat: T.Material, into: T.Object3D) {
  const box = new T.Box3();
  let found = false;
  root.updateMatrixWorld(true);
  root.traverse((o: any) => {
    if (!o.isMesh) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    if (!ms.includes(mat)) return;
    box.expandByObject(o);
    found = true;
  });
  if (!found) return null;
  return into.worldToLocal(box.getCenter(new T.Vector3()));
}
function flaresFor(car: { root: T.Object3D; chassis?: T.Object3D; mats: Record<string, T.Material> }): Flares | null {
  if (FLARES.has(car)) return FLARES.get(car);
  const M = car.mats;
  const host = car.chassis || car.root;
  let out: Flares | null = null;
  if (M.beacon_R && M.beacon_B) {
    const pr = lensCentre(car.root, M.beacon_R, host),
      pb = lensCentre(car.root, M.beacon_B, host);
    if (pr && pb) {
      const mk = (col: T.Color, p: T.Vector3) => {
        const s = new T.Sprite(new T.SpriteMaterial({ map: flareTexture(), color: col, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }));
        s.position.copy(p);
        s.position.y += 0.04;
        s.scale.setScalar(0.001);
        s.renderOrder = 5;
        host.add(s);
        return s;
      };
      out = { r: mk(RED, pr), b: mk(BLUE, pb) };
    }
  }
  FLARES.set(car, out);
  return out;
}

/**
 * Drive one police car's light bar. `on`: lights going; otherwise the lenses are dark. `ph` staggers cars so a row of
 * them does not flash in lockstep. Registers the car for light spill.
 */
export function lightBar(car: { root: T.Object3D; chassis?: T.Object3D; mats: Record<string, T.MeshStandardMaterial> }, on: boolean, ph = 0, x = 0, z = 0) {
  const M = car.mats;
  if (!M.beacon_R && !M.beacon_B) return;
  const [r, b] = on ? flashPattern(S.time, ph) : [0, 0];
  if (M.beacon_R) M.beacon_R.emissiveIntensity = on ? 0.35 + 11 * r : 0.12;
  if (M.beacon_B) M.beacon_B.emissiveIntensity = on ? 0.35 + 11 * b : 0.12;
  const fl = flaresFor(car);
  if (fl) {
    // bigger at night; a little bigger far away so it still reads as a light, not a pixel
    const d = Math.hypot(x - camera.position.x, z - camera.position.z);
    const base = (ENV.night ? 1.5 : 1.0) * (1 + Math.min(1.5, d / 60));
    fl.r.scale.setScalar(on && r ? base : 0.001);
    fl.b.scale.setScalar(on && b ? base : 0.001);
    fl.r.material.opacity = ENV.night ? 1 : 0.75;
    fl.b.material.opacity = ENV.night ? 1 : 0.75;
  }
  if (on) EMERG.bars.push({ x, z, ph });
}

/* ---------------------------------------------------------------- light spill pool */
const POOL = 2;
const SPILL: T.PointLight[] = [];
/** Create the spill lights up front (start-up, before shaders are compiled). */
export function initPoliceLights() {
  if (SPILL.length) return;
  for (let i = 0; i < POOL; i++) {
    const l = new T.PointLight('#ff2a2a', 0, 30, 2);
    scene.add(l);
    SPILL.push(l);
  }
}
function updSpill() {
  initPoliceLights();
  const cx = camera.position.x,
    cz = camera.position.z;
  // nearest lit cars, at least 8 m apart (two cars of one roadblock would otherwise take both lights)
  const bars = EMERG.bars.slice().sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz));
  const pick: BarSrc[] = [];
  for (const b of bars) {
    if (pick.length >= POOL) break;
    if (pick.every((q) => Math.hypot(q.x - b.x, q.z - b.z) > 8)) pick.push(b);
  }
  SPILL.forEach((l, i) => {
    const b = pick[i];
    if (!b || Math.hypot(b.x - cx, b.z - cz) > 160) {
      l.intensity = 0;
      return;
    }
    const [r, bl] = flashPattern(S.time, b.ph);
    l.position.set(b.x, 3.2, b.z);
    if (r || bl) l.color.copy(r && bl ? _mixRB : r ? RED : BLUE);
    l.intensity = (r || bl ? 1 : 0) * (ENV.night ? 70 : 35);
  });
}
const _mixRB = new T.Color('#c03ae0');

/* ---------------------------------------------------------------- sirens */
type Voice = { id: string; o1: OscillatorNode; o2: OscillatorNode; lp: BiquadFilterNode; g: GainNode; pan: StereoPannerNode | null; t: number; mode: SirenMode; modeT: number; whoop: number };
const VOICES: Voice[] = [];
const MAXV = 2;
function curve() {
  const n = 1024,
    c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * 2.2) / Math.tanh(2.2);
  }
  return c;
}
function voice(ctx: AudioContext, id: string): Voice {
  const o1 = ctx.createOscillator(),
    o2 = ctx.createOscillator();
  o1.type = 'square';
  o2.type = 'sawtooth';
  o2.detune.value = 9;
  const mix = ctx.createGain();
  mix.gain.value = 0.5;
  const sh = ctx.createWaveShaper();
  sh.curve = curve();
  // the horn speaker: a broad resonance around 1.1 kHz, little below 400 Hz
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 380;
  const bp = ctx.createBiquadFilter();
  bp.type = 'peaking';
  bp.frequency.value = 1150;
  bp.Q.value = 0.9;
  bp.gain.value = 6;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 5000;
  const g = ctx.createGain();
  g.gain.value = 0;
  const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
  o1.connect(mix);
  o2.connect(mix);
  mix.connect(sh).connect(hp).connect(bp).connect(lp).connect(g);
  if (pan) g.connect(pan).connect(gameAudioOutput(ctx));
  else g.connect(gameAudioOutput(ctx));
  o1.frequency.value = o2.frequency.value = 700;
  o1.start();
  o2.start();
  return { id, o1, o2, lp, g, pan, t: Math.random() * 4, mode: 'wail', modeT: 0, whoop: 0 };
}
function kill(ctx: AudioContext, v: Voice) {
  v.g.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  setTimeout(() => {
    try {
      v.o1.stop();
      v.o2.stop();
    } catch {
      /* already stopped */
    }
  }, 900);
}
const LO = 640,
  HI = 1420;
/** Siren pitch (Hz) for the voice's cycle position. */
function pitch(v: Voice): number {
  if (v.whoop > 0) {
    // the "whoop" a car gives as it pulls out: one fast rise and fall
    const k = 1 - v.whoop / 0.9;
    return LO + (HI - LO) * Math.sin(Math.PI * Math.min(1, k * 1.1));
  }
  if (v.mode === 'yelp') {
    const u = (v.t % 0.32) / 0.32;
    return LO + (HI - LO) * (u < 0.55 ? u / 0.55 : 1 - (u - 0.55) / 0.45);
  }
  const u = (v.t % 4.2) / 4.2;
  // wail: rises in about 1.6 s (fast at first), falls in about 2.6 s
  if (u < 0.38) return LO + (HI - LO) * Math.sin((u / 0.38) * (Math.PI / 2));
  const k = (u - 0.38) / 0.62;
  return HI - (HI - LO) * (0.5 - 0.5 * Math.cos(k * Math.PI));
}
const _right = new T.Vector3();
let lastCam = { x: 0, z: 0, t: 0, vx: 0, vz: 0 };
function updSirens(dt: number) {
  const ctx = sfxCtx();
  const want = EMERG.sirens;
  if (!ctx) return;
  const cx = camera.position.x,
    cz = camera.position.z;
  // the listener's own speed (for Doppler): from the camera's movement
  if (dt > 0) {
    const k = 1 - Math.exp(-dt * 4);
    lastCam.vx += ((cx - lastCam.x) / dt - lastCam.vx) * k;
    lastCam.vz += ((cz - lastCam.z) / dt - lastCam.vz) * k;
    if (Math.hypot(lastCam.vx, lastCam.vz) > 80) lastCam.vx = lastCam.vz = 0; // a teleport, not a speed
  }
  lastCam.x = cx;
  lastCam.z = cz;
  const near = want
    .map((s) => ({ s, d: s.inside ? 0 : Math.hypot(s.x - cx, s.z - cz) }))
    .filter((q) => q.d < 320)
    .sort((a, b) => a.d - b.d)
    .slice(0, MAXV);
  // drop voices whose car is gone or no longer among the nearest
  for (let i = VOICES.length - 1; i >= 0; i--)
    if (!near.some((q) => q.s.id === VOICES[i].id)) {
      kill(ctx, VOICES[i]);
      VOICES.splice(i, 1);
    }
  camera.getWorldDirection(_right);
  const fx = _right.x,
    fz = _right.z;
  const t = ctx.currentTime;
  for (const { s, d } of near) {
    let v = VOICES.find((q) => q.id === s.id);
    if (!v) {
      v = voice(ctx, s.id);
      if (s.fresh) v.whoop = 0.9;
      VOICES.push(v);
    }
    v.t += dt;
    if (v.whoop > 0) v.whoop -= dt;
    // a pursuing car switches between wail and yelp every several seconds, like an officer working the switch
    if (s.mode) v.mode = s.mode;
    else {
      v.modeT += dt;
      if (v.modeT > (v.mode === 'wail' ? 8.5 : 4.5)) {
        v.mode = v.mode === 'wail' ? 'yelp' : 'wail';
        v.modeT = 0;
      }
    }
    let f = pitch(v);
    if (!s.inside && d > 0.5) {
      // Doppler: the closing speed along the line between car and listener
      const ux = (cx - s.x) / d,
        uz = (cz - s.z) / d;
      const vs = s.vx * ux + s.vz * uz,
        vl = lastCam.vx * ux + lastCam.vz * uz;
      f *= (343 - vl) / Math.max(200, 343 - vs);
    }
    v.o1.frequency.setTargetAtTime(f, t, 0.012);
    v.o2.frequency.setTargetAtTime(f, t, 0.012);
    const vol = s.inside ? 0.05 : 0.11 * (18 / (18 + d));
    v.g.gain.setTargetAtTime(vol, t, 0.08);
    v.lp.frequency.setTargetAtTime(s.inside ? 2600 : Math.max(1300, 7000 - d * 26), t, 0.1);
    if (v.pan) {
      // left/right of the camera's view
      const ux = s.x - cx,
        uz = s.z - cz;
      // the camera's right is forward × up = (-fz, fx) on the ground
      const right = d > 1 ? (-fz * ux + fx * uz) / d : 0;
      v.pan.pan.setTargetAtTime(s.inside ? 0 : Math.max(-0.85, Math.min(0.85, right)), t, 0.05);
    }
  }
}

/** Once a frame, after every police car has registered its lights and siren. */
export function updEmergency(dt: number) {
  updSpill();
  updSirens(dt);
  EMERG.sirens.length = 0;
  EMERG.bars.length = 0;
}
/** For tests: the voices playing. */
export const EMERG_DEBUG = { voices: () => VOICES.map((v) => ({ id: v.id, mode: v.mode, f: v.o1.frequency.value, g: v.g.gain.value, pan: v.pan ? v.pan.pan.value : 0 })), flashPattern };
