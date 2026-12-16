import { gameAudioOutput } from '../share/audio-bus';
// W2: what a fight sounds and feels like. Synthesized (no recordings): a punch landing is a short low thump (the
// body) with a sharp slap on top (skin and cloth), a kick the same heavier and longer, every swing cuts the air with a
// whoosh, and the contact point flashes for a frame. The one being hit feels it: the screen pulses red at the edges as
// their health goes, and under a third of it their heartbeat is heard.
// Drawn and heard only. Who hit whom and for how much is decided by the authority (rules.ts) in City War.
import * as T from 'three';
import { camera, scene } from '../core/renderer';
import { sfxCtx } from './guns';
import { SND } from './gunsound';

function ctxNear(x: number, z: number, range = 45) {
  const d = Math.hypot(x - camera.position.x, z - camera.position.z);
  if (d > range) return null;
  const c = sfxCtx();
  if (!c) return null;
  return { c, g: 1 / (1 + d / 6) };
}
let noise: AudioBuffer | null = null;
function noiseBuf(c: AudioContext) {
  if (!noise) {
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}
function nz(c: AudioContext, out: AudioNode, t: number, dur: number, type: BiquadFilterType, f0: number, f1: number, q: number, gain: number) {
  const s = c.createBufferSource();
  s.buffer = noiseBuf(c);
  s.playbackRate.value = SND.rate;
  const f = c.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.006, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.6, dur + 0.02);
}
function tone(c: AudioContext, out: AudioNode, t: number, f0: number, f1: number, dur: number, gain: number) {
  const o = c.createOscillator();
  o.frequency.setValueAtTime(f0 * SND.rate, t);
  o.frequency.exponentialRampToValueAtTime(f1 * SND.rate, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}
/** A blow landing: `k` the strike (p1, p2, hk, k, e, h, b1, b2, s), `strong` a hard hit. */
export function blowSound(k: string, strong: boolean, x: number, z: number) {
  const n = ctxNear(x, z);
  if (!n) return;
  const { c, g } = n;
  const t = c.currentTime;
  const out = c.createGain();
  out.gain.value = Math.min(1, g * (strong ? 1.1 : 0.85));
  out.connect(gameAudioOutput(c));
  const kick = k === 'k' || k === 'b2' || k === 's';
  const head = k === 'h';
  // the body: a low thump
  tone(c, out, t, kick ? 105 : head ? 140 : 125, kick ? 42 : 55, kick ? 0.16 : 0.1, kick ? 0.9 : 0.7);
  // the skin and cloth: a sharp slap
  nz(c, out, t, kick ? 0.06 : 0.04, 'bandpass', kick ? 1800 : 2600, kick ? 900 : 1300, 1.2, kick ? 0.55 : 0.7);
  // a hard hit cracks a little more and rings in the chest
  if (strong) {
    nz(c, out, t + 0.004, 0.03, 'highpass', 3500, 2500, 0.7, 0.35);
    tone(c, out, t + 0.01, 70, 40, 0.22, 0.4);
  }
}
/** The air cut by a swing. */
export function swingSound(k: string, x: number, z: number) {
  const n = ctxNear(x, z, 25);
  if (!n) return;
  const { c, g } = n;
  const t = c.currentTime;
  const out = c.createGain();
  out.gain.value = g * 0.5;
  out.connect(gameAudioOutput(c));
  const kick = k === 'k' || k === 'b2';
  nz(c, out, t, kick ? 0.2 : 0.13, 'bandpass', kick ? 300 : 500, kick ? 1100 : 1700, 2.2, kick ? 0.5 : 0.35);
}

/* ---------------------------------------------------------------- the contact flash */
const starTex = (() => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d')!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.2, 'rgba(255,240,220,0.75)');
  gr.addColorStop(1, 'rgba(255,220,180,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  // a few short rays
  x.strokeStyle = 'rgba(255,255,255,0.8)';
  x.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    x.beginPath();
    x.moveTo(32 + Math.cos(a) * 8, 32 + Math.sin(a) * 8);
    x.lineTo(32 + Math.cos(a) * 30, 32 + Math.sin(a) * 30);
    x.stroke();
  }
  return new T.CanvasTexture(cv);
})();
const STARS: { s: T.Sprite; t: number }[] = [];
for (let i = 0; i < 6; i++) {
  const s = new T.Sprite(new T.SpriteMaterial({ map: starTex, transparent: true, blending: T.AdditiveBlending, depthWrite: false, depthTest: false }));
  s.visible = false;
  s.renderOrder = 998;
  scene.add(s);
  STARS.push({ s, t: 0 });
}
let starI = 0;
export function impactFlash(x: number, y: number, z: number, strong: boolean) {
  if (Math.hypot(x - camera.position.x, z - camera.position.z) > 40) return;
  const o = STARS[starI];
  starI = (starI + 1) % STARS.length;
  o.s.position.set(x, y, z);
  o.s.material.rotation = Math.random() * Math.PI;
  o.t = strong ? 0.13 : 0.09;
  o.s.userData.big = strong ? 0.9 : 0.55;
  o.s.visible = true;
}

/* ---------------------------------------------------------------- the one being hit feels it */
let painEl: HTMLDivElement | null = null;
let beatT = 0;
function heartbeat(gain: number) {
  const c = sfxCtx();
  if (!c) return;
  for (const at of [0, 0.26]) {
    const t = c.currentTime + at;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(58, t);
    o.frequency.exponentialRampToValueAtTime(36, t + 0.15);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain * (at ? 0.7 : 1), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    o.connect(g).connect(gameAudioOutput(c));
    o.start(t);
    o.stop(t + 0.21);
  }
}
/** Each frame, with the player's health fraction (0..1) and whether they are in play. */
export function updPain(frac: number, live: boolean, dt: number) {
  for (const o of STARS) {
    if (!o.s.visible) continue;
    o.t -= dt;
    const k = Math.max(0, o.t) / 0.13;
    o.s.scale.setScalar(o.s.userData.big * (1.4 - k * 0.6));
    o.s.material.opacity = k;
    if (o.t <= 0) o.s.visible = false;
  }
  if (!painEl) {
    painEl = document.createElement('div');
    painEl.id = 'pain';
    document.body.appendChild(painEl);
  }
  const low = live ? Math.max(0, Math.min(1, (0.45 - frac) / 0.4)) : 0;
  const pulse = low > 0 ? 0.75 + 0.25 * Math.sin(performance.now() / 1000 * (5 + low * 4)) : 0;
  painEl.style.opacity = (low * pulse).toFixed(3);
  if (live && frac < 0.32 && frac > 0) {
    beatT -= dt;
    if (beatT <= 0) {
      beatT = 0.62 + frac * 1.2; // faster as it gets worse
      heartbeat(0.25 + (0.32 - frac));
    }
  } else beatT = 0;
}

/* ---------------------------------------------------------------- the opponent you are squared up to */
const lockRing = new T.Mesh(
  new T.RingGeometry(0.42, 0.5, 40),
  new T.MeshBasicMaterial({ color: '#ff3b3b', transparent: true, opacity: 0.75, depthWrite: false, side: T.DoubleSide }),
);
lockRing.rotation.x = -Math.PI / 2;
lockRing.visible = false;
lockRing.renderOrder = 5;
scene.add(lockRing);
/** Each frame: `t` the fighter the player last turned to strike (or null), `gy` the ground under them. */
export function updLock(t: any, gy: number, dt: number) {
  const on = !!(t && t.active !== false && !(t.dead > 0));
  lockRing.visible = on;
  if (!on) return;
  lockRing.position.set(t.x, gy + 0.04, t.z);
  const k = 1 + 0.08 * Math.sin(performance.now() / 120);
  lockRing.scale.set(k, k, 1);
}
