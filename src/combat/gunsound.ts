import { gameAudioOutput } from '../share/audio-bus';
// W1: gunfire, glass and impact sounds built from the physics of the real thing, not from recordings (no recording
// with a licence that allows shipping it was available). Every sound is computed once into an AudioBuffer when the
// audio context first exists, then played as a buffer: cheap at fire rate, and the same on every device.
//
//   Muzzle blast  the pressure wave of the propellant gas leaving the barrel, modelled as a Friedlander waveform
//                 p(t) = P (1 - t/td) e^(-b t/td): an instant rise, a positive phase of td (0.6-2 ms for small arms)
//                 and a longer negative phase. Played back it is the deep "boom" of a gunshot.
//   Ballistic crack  a supersonic bullet drags an N-shaped shock wave behind it (a sharp rise, a linear fall through
//                 zero, a sharp return), 150-350 us long: the high "crack" heard when a rifle round passes.
//   Mechanism     the action cycling (slide, bolt, carrier): short bright metal transients.
//   Street        an impulse response made for a street canyon: a direct gap, early slaps off the facing walls
//                 (12-45 ms), then a dense diffuse tail that decays over 0.7-1.6 s. Each shot is convolved with it, so
//                 the city answers every shot the way a real block does.
//   Glass         a pane breaking: the fracture crack, then dozens of shards ringing at their own (inharmonic)
//                 modes and hitting the ground over the next second.
// What is drawn and decided lives elsewhere (guns.ts, gunplay.ts, rules.ts); this file only sounds.
import { camera } from '../core/renderer';

let ctx: AudioContext | null = null;
let street: ConvolverNode | null = null;
let streetIn: GainNode | null = null;
const BUF: Record<string, AudioBuffer[]> = {};

/** Seeded noise, so the same weapon always has its own voice. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
/** One-pole low-pass / high-pass in place (cheap, enough for shaping). */
function lowpass(a: Float32Array, sr: number, fc: number) {
  const k = 1 - Math.exp((-2 * Math.PI * fc) / sr);
  let y = 0;
  for (let i = 0; i < a.length; i++) a[i] = y += k * (a[i] - y);
}
function highpass(a: Float32Array, sr: number, fc: number) {
  const k = Math.exp((-2 * Math.PI * fc) / sr);
  let xp = 0,
    y = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    y = k * (y + x - xp);
    xp = x;
    a[i] = y;
  }
}
function normalize(a: Float32Array, peak = 0.95) {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]));
  if (m > 0) for (let i = 0; i < a.length; i++) a[i] *= peak / m;
}
/** A soft clip, the way a microphone and the ear compress a blast. */
function sat(a: Float32Array, drive: number) {
  const n = Math.tanh(drive);
  for (let i = 0; i < a.length; i++) a[i] = Math.tanh(a[i] * drive) / n;
}

type Voice = {
  td: number; // positive phase of the muzzle blast, s
  b: number; // decay constant of the Friedlander wave
  body: number; // a low resonance of the blast (the gas and the shooter's chest), Hz
  crack: number; // 0 when the round is subsonic, else the N-wave strength
  nwave: number; // N-wave length, s
  mech: number; // loudness of the action cycling
  bright: number; // upper cut of the blast, Hz
  dur: number; // buffer length, s
  drive: number;
  wet: number; // how much of the street is heard
};
// Small arms, from the published ranges: pistols ~0.5-1 ms positive phase, rifles shorter and with a crack (the
// round is supersonic), shotguns long and low, the marksman rifle the strongest crack.
export const VOICES: Record<string, Voice> = {
  pistol: { td: 0.0011, b: 1.3, body: 110, crack: 0, nwave: 0, mech: 0.22, bright: 7000, dur: 0.35, drive: 2.2, wet: 0.5 },
  smg: { td: 0.0009, b: 1.4, body: 130, crack: 0, nwave: 0, mech: 0.18, bright: 6500, dur: 0.28, drive: 2.0, wet: 0.42 },
  rifle: { td: 0.0007, b: 1.1, body: 95, crack: 0.55, nwave: 0.00022, mech: 0.2, bright: 9000, dur: 0.45, drive: 2.6, wet: 0.6 },
  shotgun: { td: 0.0021, b: 0.9, body: 70, crack: 0, nwave: 0, mech: 0.1, bright: 5200, dur: 0.6, drive: 3.0, wet: 0.7 },
  sniper: { td: 0.0012, b: 0.8, body: 60, crack: 0.9, nwave: 0.0003, mech: 0.12, bright: 11000, dur: 0.8, drive: 3.2, wet: 0.85 },
  lmg: { td: 0.0008, b: 1.1, body: 85, crack: 0.6, nwave: 0.00025, mech: 0.25, bright: 8500, dur: 0.42, drive: 2.8, wet: 0.6 },
  gl: { td: 0.004, b: 0.7, body: 45, crack: 0, nwave: 0, mech: 0.1, bright: 1800, dur: 0.5, drive: 1.6, wet: 0.5 },
  rpg: { td: 0.006, b: 0.6, body: 40, crack: 0, nwave: 0, mech: 0, bright: 2600, dur: 1.4, drive: 1.8, wet: 0.7 },
};

function makeShot(sr: number, v: Voice, seed: number): AudioBuffer {
  const n = Math.floor(v.dur * sr);
  const r = rng(seed);
  const a = new Float32Array(n);
  // 1. the Friedlander blast (with a little turbulence riding on it)
  const pre = Math.floor(0.0004 * sr);
  for (let i = 0; i < n; i++) {
    const t = (i - pre) / sr;
    if (t < 0) continue;
    const x = t / v.td;
    const f = (1 - x) * Math.exp(-v.b * x);
    a[i] += f * (1 + (r() - 0.5) * 0.25 * Math.exp(-x * 0.3));
  }
  // the gas cloud's low resonance: a damped low sine, which gives the blast its weight
  for (let i = 0; i < n; i++) {
    const t = (i - pre) / sr;
    if (t < 0) continue;
    a[i] += 0.55 * Math.sin(2 * Math.PI * v.body * t) * Math.exp(-t * 28);
  }
  // turbulent hiss of the blast, falling fast
  for (let i = 0; i < n; i++) {
    const t = (i - pre) / sr;
    if (t < 0) continue;
    a[i] += (r() * 2 - 1) * 0.35 * Math.exp(-t * 55);
  }
  lowpass(a, sr, v.bright);
  // 2. the ballistic N-wave, ahead of the blast (the bullet outruns the sound of the muzzle)
  if (v.crack > 0) {
    const L = Math.max(4, Math.floor(v.nwave * sr));
    for (let i = 0; i < L; i++) a[i] += v.crack * 2.2 * (1 - (2 * i) / L);
  }
  // 3. the action cycling, 25-70 ms after the shot
  if (v.mech > 0) {
    for (const at of [0.028 + r() * 0.01, 0.06 + r() * 0.012]) {
      const s = Math.floor(at * sr);
      const f = 2600 + r() * 2400;
      for (let i = 0; i < 0.012 * sr && s + i < n; i++) {
        const t = i / sr;
        a[s + i] += v.mech * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 600) * (0.6 + r() * 0.4);
      }
    }
  }
  highpass(a, sr, 28);
  sat(a, v.drive);
  normalize(a, 0.95);
  const b = ctx!.createBuffer(1, n, sr);
  b.copyToChannel(a, 0);
  return b;
}

/** A street canyon: direct gap, early slaps off both building lines, a dense tail. Stereo, so it is wide. */
function makeStreetIR(sr: number): AudioBuffer {
  const len = Math.floor(1.6 * sr);
  const b = ctx!.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const r = rng(7 + c * 31);
    const a = new Float32Array(len);
    a[0] = 1;
    // early reflections: the facing walls and the ground, at street-width delays
    for (const [ms, g] of [
      [11, 0.45],
      [19, 0.38],
      [27, 0.3],
      [38, 0.26],
      [46, 0.2],
      [63, 0.16],
      [88, 0.12],
    ]) {
      const i = Math.floor(((ms + (r() - 0.5) * 3) / 1000) * sr);
      if (i < len) a[i] += g * (r() < 0.5 ? -1 : 1);
    }
    // the diffuse tail: noise with an exponential decay, darker as it goes
    for (let i = Math.floor(0.03 * sr); i < len; i++) {
      const t = i / sr;
      a[i] += (r() * 2 - 1) * 0.22 * Math.exp(-t * 4.2);
    }
    lowpass(a, sr, 5200);
    b.copyToChannel(a, c);
  }
  return b;
}

function makeGlass(sr: number, seed: number): AudioBuffer {
  const dur = 1.4;
  const n = Math.floor(dur * sr);
  const r = rng(seed);
  const a = new Float32Array(n);
  // the fracture: a very short bright crack
  for (let i = 0; i < 0.012 * sr; i++) a[i] += (r() * 2 - 1) * Math.exp(-i / (0.0025 * sr)) * 1.2;
  // the pane: a burst of high noise for the first 60 ms
  for (let i = 0; i < 0.09 * sr; i++) a[i] += (r() * 2 - 1) * 0.5 * Math.exp(-i / (0.03 * sr));
  // shards: each rings at a few inharmonic modes and lands later (falling ~1 m) with its own tinkle
  const shards = 46;
  for (let k = 0; k < shards; k++) {
    const at = Math.pow(r(), 1.6) * 0.95 + (k < 10 ? 0 : 0.06);
    const s = Math.floor(at * sr);
    const f0 = 2200 + r() * 5600;
    const g = (0.12 + r() * 0.25) * (k < 10 ? 1.2 : 0.8);
    const dec = 0.02 + r() * 0.06;
    const modes = [1, 1.59 + r() * 0.2, 2.31 + r() * 0.3];
    for (let i = 0; i < dec * 5 * sr && s + i < n; i++) {
      const t = i / sr;
      let v = 0;
      for (let m = 0; m < modes.length; m++) v += Math.sin(2 * Math.PI * f0 * modes[m] * t) / (m + 1);
      a[s + i] += g * v * Math.exp(-t / dec);
    }
  }
  highpass(a, sr, 900);
  normalize(a, 0.9);
  const b = ctx!.createBuffer(1, n, sr);
  b.copyToChannel(a, 0);
  return b;
}

/** Bullet impacts: flesh (a dull wet thud), concrete (a sharp chip and a little dust), metal (a ping), a ricochet. */
function makeImpact(sr: number, k: string, seed: number): AudioBuffer {
  const r = rng(seed);
  const dur = k === 'rico' ? 0.7 : k === 'metal' ? 0.5 : 0.25;
  const n = Math.floor(dur * sr);
  const a = new Float32Array(n);
  if (k === 'flesh') {
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      a[i] = Math.sin(2 * Math.PI * (90 - t * 120) * t) * Math.exp(-t * 32) + (r() * 2 - 1) * 0.4 * Math.exp(-t * 90);
    }
    lowpass(a, sr, 1400);
  } else if (k === 'concrete') {
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      a[i] = (r() * 2 - 1) * Math.exp(-t * 70) + Math.sin(2 * Math.PI * 1800 * t) * 0.2 * Math.exp(-t * 120);
    }
    highpass(a, sr, 500);
  } else if (k === 'metal') {
    const f = 1900 + r() * 900;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      a[i] =
        (Math.sin(2 * Math.PI * f * t) + 0.6 * Math.sin(2 * Math.PI * f * 2.76 * t) + 0.3 * Math.sin(2 * Math.PI * f * 5.4 * t)) *
          Math.exp(-t * 9) +
        (r() * 2 - 1) * 0.5 * Math.exp(-t * 200);
    }
  } else {
    // a ricochet: the classic whine, a tone that falls as the deformed bullet tumbles away
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const f = 3400 * Math.exp(-t * 1.4) + 600;
      a[i] = Math.sin(2 * Math.PI * f * t + Math.sin(t * 90) * 0.6) * Math.exp(-t * 4) * Math.min(1, t * 120) + (i < 0.006 * sr ? (r() * 2 - 1) : 0);
    }
  }
  normalize(a, 0.85);
  const b = ctx!.createBuffer(1, n, sr);
  b.copyToChannel(a, 0);
  return b;
}

/** Build everything once for this audio context (about 40 ms of work, done the first time a gun is heard). */
export function initGunSound(c: AudioContext) {
  if (ctx === c && street) return;
  ctx = c;
  lastAt = -Infinity;
  const sr = c.sampleRate;
  for (const id in VOICES) BUF[id] = [0, 1, 2].map((s) => makeShot(sr, VOICES[id], id.length * 97 + s * 13));
  BUF.glass = [0, 1, 2].map((s) => makeGlass(sr, 501 + s * 7));
  for (const k of ['flesh', 'concrete', 'metal', 'rico']) BUF[k] = [0, 1].map((s) => makeImpact(sr, k, 900 + s * 11 + k.length));
  street = c.createConvolver();
  street.normalize = true;
  street.buffer = makeStreetIR(sr);
  streetIn = c.createGain();
  streetIn.gain.value = 1;
  const wetOut = c.createGain();
  wetOut.gain.value = 0.55;
  streetIn.connect(street).connect(wetOut).connect(gameAudioOutput(c));
}
export const gunSoundReady = () => !!street;

function dist(x?: number, z?: number) {
  return x === undefined ? 0 : Math.hypot(x - camera.position.x, z! - camera.position.z);
}
/** Left/right from the camera's view, for a pan. */
function panOf(x?: number, z?: number) {
  if (x === undefined) return 0;
  const dx = x - camera.position.x,
    dz = z! - camera.position.z;
  const yaw = Math.atan2(-camera.matrixWorld.elements[8], -camera.matrixWorld.elements[10]);
  const ang = Math.atan2(dx, dz) - yaw;
  return Math.max(-0.85, Math.min(0.85, -Math.sin(ang)));
}
/** Time scale for sounds (the bullet camera slows the world; the sounds it plays slow with it). */
export const SND = { rate: 1 };
let lastAt = -Infinity;
/**
 * Play one of the built sounds at a place. `vol` 0..1; far sounds are quieter, darker (air absorbs the highs) and
 * wetter (more of the street than of the gun), the way gunfire across a city really sounds.
 */
export function playAt(k: string, x?: number, z?: number, vol = 1, at = 0) {
  const c = ctx;
  if (!c || !street || !BUF[k]) return false;
  const d = dist(x, z);
  if (d > 320) return true;
  if (c.currentTime - lastAt < 0.008 && k in VOICES) return true; // a dozen guns at once: no pile-up
  if (k in VOICES) lastAt = c.currentTime;
  const v = VOICES[k];
  const s = c.createBufferSource();
  const list = BUF[k];
  s.buffer = list[(Math.random() * list.length) | 0];
  s.playbackRate.value = (0.96 + Math.random() * 0.08) * SND.rate;
  const g = c.createGain();
  g.gain.value = vol * Math.min(1, 1 / (1 + d / 14));
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.max(700, 18000 / (1 + d / 30));
  const p = c.createStereoPanner();
  p.pan.value = panOf(x, z);
  s.connect(lp).connect(g).connect(p).connect(gameAudioOutput(c));
  // the street: louder in proportion when far away
  const w = c.createGain();
  w.gain.value = vol * (v ? v.wet : 0.35) * Math.min(1.2, 0.35 + d / 60) * Math.min(1, 1 / (1 + d / 40));
  lp.connect(w).connect(streetIn!);
  s.start(c.currentTime + at);
  return true;
}
