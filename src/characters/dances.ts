// Dance emotes: eleven full-body dances built on the game's own skeleton (the CMU-named rig every body shares), so any
// character can dance them, the player's and everyone else's, with nothing extra to download.
//
// Each dance is a function of the beat that returns a pose in the character's own frame: how low the hips are and
// where they sway, the spine, the head, the shoulders, where each arm points, where each foot is planted. The engine
// below turns that into bone rotations on top of the idle clip: the arms are aimed like the punches are (pose.ts), the
// legs are solved with a two-bone IK so the feet stay planted on the street however deep the squat, and the whole
// thing is blended in and out so a dance never snaps.
import * as T from 'three';
import { clamp } from '../core/util';

/** A direction in the character's frame: [forward, outward (away from the body on that limb's side), up]. */
type V3 = [number, number, number];
type Arm = { u: V3; f: V3; h?: V3 };
export type Pose = {
  drop?: number; // hips lowered (m)
  sway?: number; // hips to the character's left (m)
  fwd?: number; // hips forward (m)
  spin?: number; // the whole body turned to the left (rad)
  hip?: V3; // Hips bone: [pitch forward, roll to the left, yaw to the left] (rad)
  sp?: V3; // spine, the same
  hd?: V3; // neck and head, the same
  shr?: [number, number]; // shoulders raised [left, right] (rad)
  la?: Arm;
  ra?: Arm;
  st?: number; // half the distance between the feet (m)
  lf?: V3; // left foot [forward, outward, lift] (m)
  rf?: V3;
  knee?: number; // knees pushed out (0: straight ahead, 1: about 45 degrees out)
  toe?: number; // toes turned out (rad)
};
export type Dance = {
  id: string;
  name: string;
  tag: string; // a line for the picker
  bpm: number;
  cam?: 'tiktok' | 'orbit';
  beat: { kick: number[]; snare: number[]; hat: number; bass: number[]; root: number }; // the synthesized loop (16 steps)
  pose: (b: number) => Pose;
};

// ------------------------------------------------------------------ helpers for writing dances
const TAU = Math.PI * 2;
const sin = Math.sin,
  cos = Math.cos;
/** 1 on every beat, 0 half way between (a smooth dip that lands on the beat). */
const onBeat = (b: number) => 0.5 + 0.5 * cos(TAU * b);
/** A square-ish wave in -1..1 with period p beats: snappy weight shifts that still ease through the middle. */
const shift = (b: number, p: number, k = 1.8) => clamp(k * sin((TAU * b) / p), -1, 1);
const frac = (x: number) => x - Math.floor(x);
const mix = (a: V3, c: V3, t: number): V3 => [
  a[0] + (c[0] - a[0]) * t,
  a[1] + (c[1] - a[1]) * t,
  a[2] + (c[2] - a[2]) * t,
];
const armMix = (a: Arm, c: Arm, t: number): Arm => ({
  u: mix(a.u, c.u, t),
  f: mix(a.f, c.f, t),
  h: a.h && c.h ? mix(a.h, c.h, t) : a.h || c.h,
});
/** A deterministic jitter in -1..1 for step n (the glitch dance). */
const noise = (n: number) => {
  const s = sin(n * 127.1 + 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};
/** 0 outside [a, b) in a cycle of n beats, easing up to 1 inside it. */
const win = (b: number, n: number, a: number, c: number, e = 0.35) => {
  const x = b % n;
  if (x < a || x >= c) return 0;
  return Math.min(1, (x - a) / e, (c - x) / e);
};

// arms that come back in several dances
const HIP_HAND: Arm = { u: [-0.25, 0.55, -0.8], f: [0.55, -0.6, -0.05] }; // fist on the hip, elbow out
const RELAXED: Arm = { u: [0.08, 0.18, -1], f: [0.25, 0.05, -1] };
const T_POSE: Arm = { u: [0, 1, 0], f: [0, 1, 0] };

// ------------------------------------------------------------------ the dances
export const DANCES: Dance[] = [
  {
    // The trending one (the clips the owner sent): a deep, wide squat with the knees out, dipping on every beat while the
    // weight rocks from leg to leg every two beats; the torso tilts over the loaded leg, that side's fist sits on the
    // belt with the elbow out, the free arm swings low across the body and up to the chest; the chin nods on the beat.
    id: 'lowbounce',
    name: 'Low Bounce',
    tag: 'Trending · wide squat, knees out, bounce',
    bpm: 148,
    cam: 'tiktok',
    beat: { kick: [0, 4, 8, 10, 12], snare: [4, 12], hat: 2, bass: [0, 0, -2, 3], root: 49 },
    pose: (b) => {
      const sx = shift(b, 4); // +1: weight on the left leg
      const dip = onBeat(b);
      const lw = (sx + 1) / 2;
      const swingL: Arm = { u: [0.35, 0.1, -0.9], f: [0.5, -0.75, 0.15 + 0.3 * dip] };
      const swingR: Arm = { u: [0.35, 0.1, -0.9], f: [0.5, -0.75, 0.15 + 0.3 * dip] };
      return {
        drop: 0.2 + 0.07 * dip,
        sway: 0.09 * sx,
        hip: [0.06, -0.1 * sx, 0.08 * sx],
        sp: [0.12 + 0.06 * dip, 0.17 * sx, 0.12 * sx],
        hd: [0.1 * dip - 0.04, -0.08 * sx, -0.1 * sx],
        shr: [0.12 * dip * lw, 0.12 * dip * (1 - lw)],
        la: armMix(swingL, HIP_HAND, lw),
        ra: armMix(swingR, HIP_HAND, 1 - lw),
        st: 0.34,
        knee: 0.95,
        toe: 0.45,
      };
    },
  },
  {
    // Counting a stack of bills faster and faster, then the panic: hands on the head, looking both ways.
    id: 'rentdue',
    name: 'Rent Due',
    tag: 'Count it, count it… it is not enough',
    bpm: 120,
    beat: { kick: [0, 6, 8, 14], snare: [4, 12], hat: 1, bass: [0, 0, 5, 3], root: 45 },
    pose: (b) => {
      const panic = win(b, 8, 6, 8, 0.25);
      const flick = sin(TAU * b * 2);
      const count = {
        la: { u: [0.35, 0.25, -0.85], f: [0.85, -0.45, 0.2] } as Arm,
        ra: { u: [0.4, 0.3, -0.8], f: [0.8, -0.35, 0.22 + 0.3 * flick] } as Arm,
      };
      const head: Arm = { u: [0.15, 0.75, 0.6], f: [-0.25, -0.75, 0.5] };
      return {
        drop: 0.04 + 0.03 * onBeat(b) + 0.05 * panic,
        sway: 0.03 * sin((TAU * b) / 2),
        sp: [0.22 * (1 - panic) - 0.05 * panic, 0.04 * sin(TAU * b), 0],
        hd: [0.42 * (1 - panic) - 0.1 * panic, 0, panic * 0.55 * sin(TAU * b * 1.5)],
        la: armMix(count.la, head, panic),
        ra: armMix(count.ra, head, panic),
        st: 0.15,
        knee: 0.2,
        toe: 0.2,
      };
    },
  },
  {
    // Phone held high, turning on tiptoe hunting for one bar of signal; at the end of the bar it connects: fist pump.
    id: 'wifi',
    name: 'Wi-Fi Searching',
    tag: 'One bar. ONE BAR.',
    bpm: 100,
    beat: { kick: [0, 8], snare: [4, 12], hat: 2, bass: [0, 7, 5, 7], root: 52 },
    pose: (b) => {
      const found = win(b, 16, 13, 16, 0.3);
      const pump = found * onBeat(b * 2);
      const phone: Arm = { u: [0.25, 0.15, 0.95], f: [0.3, -0.05, 0.95], h: [0.4, -0.1, 0.9] };
      const fist: Arm = { u: [0.2, 0.35, 0.3 + 0.6 * pump], f: [0.1, -0.1, 1] };
      return {
        drop: 0.02 + 0.03 * onBeat(b),
        spin: (TAU * Math.min(b % 16, 13)) / 13,
        sp: [-0.08 - 0.06 * found, 0.05 * sin(TAU * b * 0.5), 0],
        hd: [-0.35 * (1 - found) + 0.1 * pump, 0.1 * sin(TAU * b * 0.5), 0],
        ra: armMix(phone, fist, found),
        la: found > 0 ? armMix(HIP_HAND, { u: [0.3, 0.45, -0.6], f: [0.7, -0.2, 0.3] }, found) : HIP_HAND,
        st: 0.14,
        lf: [0, 0, 0.03 * onBeat(b)],
        rf: [0, 0, 0.03 * onBeat(b + 0.5)],
        knee: 0.15,
        toe: 0.15,
      };
    },
  },
  {
    // Arms out like a plate, turning slowly on the spot, humming; every four bars: DING! Jazz hands.
    id: 'microwave',
    name: 'Microwave',
    tag: 'Mmmmmmmm… DING',
    bpm: 90,
    beat: { kick: [0, 8], snare: [], hat: 4, bass: [0, 0, 0, 0], root: 40 },
    pose: (b) => {
      const ding = win(b, 16, 14.5, 16, 0.15);
      const plate: Arm = { u: [0.65, 0.25, -0.45], f: [0.9, -0.3, 0.15] };
      const jazz: Arm = { u: [0.25, 0.8, 0.45], f: [0.15, 0.6, 0.8], h: [0.1, 0.4, 0.9] };
      return {
        drop: 0.03 + 0.015 * onBeat(b) - 0.02 * ding,
        spin: (TAU * Math.min(b % 16, 14.5)) / 8,
        sp: [0.02, 0, 0],
        hd: [0.05 - 0.15 * ding, 0.12 * (1 - ding), 0],
        la: armMix(plate, jazz, ding),
        ra: armMix(plate, jazz, ding),
        st: 0.12,
        knee: 0.1,
        toe: 0.1,
      };
    },
  },
  {
    // Thumbs going at a phone held at the chest, stepping side to side; every bar: SENT, the phone goes up.
    id: 'groupchat',
    name: 'Group Chat',
    tag: 'Typing… typing… typing…',
    bpm: 128,
    beat: { kick: [0, 3, 8, 11], snare: [4, 12], hat: 1, bass: [0, 3, 0, -2], root: 47 },
    pose: (b) => {
      const sent = win(b, 8, 7, 8, 0.2);
      const tap = (k: number) => 0.08 * sin(TAU * (b * 4 + k));
      const typeL: Arm = { u: [0.4, 0.22, -0.88], f: [0.85, -0.3, 0.45 + tap(0)] };
      const typeR: Arm = { u: [0.4, 0.22, -0.88], f: [0.85, -0.3, 0.45 + tap(0.5)] };
      const up: Arm = { u: [0.35, 0.2, 0.9], f: [0.2, -0.1, 1] };
      const s = sin((TAU * b) / 2);
      return {
        drop: 0.05 + 0.03 * onBeat(b),
        sway: 0.06 * s,
        hip: [0, 0.06 * s, 0],
        sp: [0.18 * (1 - sent) - 0.1 * sent, -0.05 * s, 0.05 * s],
        hd: [0.45 * (1 - sent) - 0.25 * sent, 0.06 * s, 0],
        la: armMix(typeL, up, sent),
        ra: armMix(typeR, up, sent),
        st: 0.16,
        lf: [0, 0, 0.07 * Math.max(0, -s)],
        rf: [0, 0, 0.07 * Math.max(0, s)],
        knee: 0.25,
        toe: 0.25,
      };
    },
  },
  {
    // The day after leg day: wobbling knees that will not hold, arms windmilling for balance.
    id: 'legday',
    name: 'Leg Day',
    tag: 'Skipped it. Regret it.',
    bpm: 104,
    beat: { kick: [0, 2, 8, 10], snare: [4, 12], hat: 2, bass: [0, -1, -2, -3], root: 43 },
    pose: (b) => {
      const wob = sin(TAU * b * 3) * 0.5 + sin(TAU * b * 1.7) * 0.5;
      const mill = TAU * b * 0.5;
      const ra: Arm = {
        u: [cos(mill) * 0.6, 0.8, sin(mill) * 0.6],
        f: [cos(mill + 0.6) * 0.5, 0.85, sin(mill + 0.6) * 0.5],
      };
      const la: Arm = {
        u: [cos(mill + Math.PI) * 0.6, 0.8, sin(mill + Math.PI) * 0.6],
        f: [cos(mill + Math.PI + 0.6) * 0.5, 0.85, sin(mill + Math.PI + 0.6) * 0.5],
      };
      return {
        drop: 0.16 + 0.07 * wob,
        sway: 0.05 * sin(TAU * b * 0.5),
        hip: [0.05, 0.08 * sin(TAU * b * 0.5), 0],
        sp: [0.1, -0.12 * sin(TAU * b * 0.5), 0.1 * wob],
        hd: [-0.05, 0.15 * wob, 0],
        la,
        ra,
        st: 0.2,
        knee: -0.6 + 0.9 * wob, // the knees knock in and out
        toe: 0.3,
      };
    },
  },
  {
    // A city extra with a broken script: robotic moves snapping in quarter beats, then a glitch, then a T-pose.
    id: 'npc',
    name: 'NPC Glitch',
    tag: 'Background character, main character energy',
    bpm: 120,
    beat: { kick: [0, 4, 8, 12], snare: [4, 12], hat: 1, bass: [0, 0, 12, 0], root: 50 },
    pose: (b) => {
      const q = Math.floor(b * 4) / 4; // snap to quarter beats
      const tpose = win(b, 16, 14, 16, 0.08);
      const glitch = win(b, 8, 6, 7, 0.05);
      const n = Math.floor(b * 8);
      const g = (k: number) => glitch * 0.35 * noise(n + k);
      const ph = Math.floor(q) % 4;
      const poses: [Arm, Arm][] = [
        [{ u: [0.1, 1, 0], f: [0, 0, 1] }, RELAXED],
        [RELAXED, { u: [0.1, 1, 0], f: [0, 0, 1] }],
        [
          { u: [1, 0.1, 0], f: [1, 0, 0] },
          { u: [1, 0.1, 0], f: [0, -1, 0] },
        ],
        [
          { u: [0, 1, 0], f: [0, 0, -1] },
          { u: [0, 1, 0], f: [0, 0, -1] },
        ],
      ];
      const [la, ra] = poses[ph];
      return {
        drop: 0.04 + 0.03 * (q % 1 < 0.5 ? 1 : 0),
        spin: (Math.PI / 4) * Math.round(sin((TAU * Math.floor(b / 2)) / 8) * 1) + g(1),
        sp: [g(2), g(3), (ph % 2 ? 0.2 : -0.2) + g(4)],
        hd: [g(5), g(6), (ph % 2 ? -0.5 : 0.5) * (1 - tpose) + g(7)],
        la: armMix(la, T_POSE, tpose),
        ra: armMix(ra, T_POSE, tpose),
        st: 0.13,
        knee: 0,
        toe: 0.1,
      };
    },
  },
  {
    // Big CEO energy: chin up, shoulders shimmying, fixing one cuff and then the other.
    id: 'ceo',
    name: 'CEO Shimmy',
    tag: 'Quarterly profits are up',
    bpm: 112,
    beat: { kick: [0, 7, 8], snare: [4, 12], hat: 2, bass: [0, 5, 7, 5], root: 41 },
    pose: (b) => {
      const sh = sin(TAU * b * 2);
      const side = shift(b, 4);
      const cuffL: Arm = { u: [0.4, 0.25, -0.8], f: [0.7, -0.7, 0.12] };
      const cuffR: Arm = { u: [0.45, 0.2, -0.8], f: [0.6, -0.78, 0.05] };
      const lw = (side + 1) / 2;
      return {
        drop: 0.03 + 0.02 * onBeat(b),
        sway: 0.05 * side,
        sp: [-0.1, 0.05 * side, 0.06 * sh],
        hd: [-0.15, 0, 0.35 * sin((TAU * b) / 8)],
        shr: [0.18 * Math.max(0, sh), 0.18 * Math.max(0, -sh)],
        la: armMix(RELAXED, cuffL, lw),
        ra: armMix(cuffR, RELAXED, lw),
        st: 0.17,
        knee: 0.2,
        toe: 0.3,
      };
    },
  },
  {
    // An argument with the beat: palms up "what?!", chest bumping forward, shoulders popping one after the other.
    id: 'beef',
    name: 'Shoulder Beef',
    tag: 'Say it to my face',
    bpm: 96,
    beat: { kick: [0, 3, 6, 8, 11], snare: [4, 12], hat: 2, bass: [0, 0, 1, 0], root: 38 },
    pose: (b) => {
      const pop = Math.floor(b) % 2;
      const hit = Math.pow(onBeat(b), 3);
      const what: Arm = { u: [0.3, 0.8, -0.45], f: [0.65, 0.6, 0.05], h: [0.4, 0.5, 0.3] };
      const step = sin((TAU * b) / 4);
      return {
        drop: 0.06 + 0.04 * hit,
        fwd: 0.08 * step,
        sp: [0.05 + 0.15 * hit, pop ? 0.08 : -0.08, pop ? 0.15 : -0.15],
        hd: [0.22 * hit, pop ? -0.1 : 0.1, pop ? 0.2 : -0.2],
        shr: [pop ? 0.35 * hit : 0, pop ? 0 : 0.35 * hit],
        la: what,
        ra: what,
        st: 0.2,
        lf: [0.12, 0, 0],
        rf: [-0.08, 0, 0],
        knee: 0.3,
        toe: 0.35,
      };
    },
  },
  {
    // Midtown at rush hour: up on the toes at the kerb, arm whipping up to hail, two fingers whistling, then the
    // other way: nothing stops.
    id: 'taxi',
    name: 'Taxi!',
    tag: 'Every cab is off duty',
    bpm: 120,
    beat: { kick: [0, 8, 10], snare: [4, 12], hat: 2, bass: [0, 3, 5, 3], root: 48 },
    pose: (b) => {
      const dir = Math.floor(b / 4) % 2 ? -1 : 1;
      const hail = Math.pow(onBeat(b / 2), 2);
      const up: Arm = { u: [0.35, 0.3, 0.35 + 0.6 * hail], f: [0.25, 0.15, 1], h: [0.2, 0.3 * sin(TAU * b * 2), 1] };
      const whistle: Arm = { u: [0.55, 0.35, -0.25], f: [0.15, -0.6, 0.8] };
      const right = dir > 0;
      return {
        drop: 0.0 + 0.04 * (1 - hail),
        fwd: 0.05 * hail,
        spin: 0.45 * dir,
        sp: [0.1 * hail, 0.12 * dir * hail, 0],
        hd: [-0.1, 0, 0.35 * dir],
        la: right ? whistle : up,
        ra: right ? up : whistle,
        st: 0.15,
        lf: [0.05, 0, 0],
        knee: 0.1,
        toe: 0.2,
      };
    },
  },
  {
    // The bodega's cat: down low, paws up at the chin, swiping at nothing on the beat, the tail (the hips) going.
    id: 'cat',
    name: 'Bodega Cat',
    tag: 'Guarding the chips since 2019',
    bpm: 110,
    beat: { kick: [0, 6, 8], snare: [4, 12], hat: 2, bass: [0, 7, 3, 5], root: 46 },
    pose: (b) => {
      const swipe = Math.floor(b) % 2;
      const sw = Math.pow(onBeat(b), 2);
      const paw: Arm = { u: [0.65, 0.35, -0.3], f: [0.2, -0.35, 0.95], h: [0.5, 0, -0.7] };
      const reach: Arm = { u: [0.95, 0.1, 0.15], f: [0.9, -0.05, -0.35], h: [0.6, 0, -0.8] };
      return {
        drop: 0.28 + 0.03 * onBeat(b * 2),
        hip: [0.25, 0, 0.3 * sin(TAU * b * 2)],
        sp: [0.3, 0.06 * sin(TAU * b), 0.1 * (swipe ? 1 : -1) * sw],
        hd: [-0.3, 0.3 * sin((TAU * b) / 4), 0],
        la: swipe ? armMix(paw, reach, sw) : paw,
        ra: swipe ? paw : armMix(paw, reach, sw),
        st: 0.3,
        knee: 0.7,
        toe: 0.35,
      };
    },
  },
];
export const DANCE_BY_ID: Record<string, Dance> = Object.fromEntries(DANCES.map((d) => [d.id, d]));

// ------------------------------------------------------------------ the engine
const _up = new T.Vector3(0, 1, 0),
  _F = new T.Vector3(),
  _L = new T.Vector3(),
  _q = new T.Quaternion(),
  _base = new T.Vector3(),
  _a = new T.Vector3(),
  _b = new T.Vector3(),
  _c = new T.Vector3(),
  _d = new T.Vector3(),
  _p = new T.Vector3(),
  _hip = new T.Vector3(),
  _knee = new T.Vector3(),
  _cur = new T.Vector3(),
  _qa = new T.Quaternion(),
  _qi = new T.Quaternion(),
  _wq = new T.Quaternion(),
  _pq = new T.Quaternion();

/** Point a limb segment (bone -> child joint) along a world direction, blended by w (as pose.ts does for strikes). */
function aim(h: any, bone: string, child: string, dir: T.Vector3, w: number) {
  const b = h.bones[bone],
    c = h.bones[child];
  if (!b || !c || !b.parent || w <= 0.001) return;
  b.getWorldPosition(_a);
  c.getWorldPosition(_b);
  _cur.subVectors(_b, _a).normalize();
  _qa.setFromUnitVectors(_cur, dir);
  _qi.identity().slerp(_qa, Math.min(1, w));
  b.getWorldQuaternion(_wq).premultiply(_qi);
  b.parent.getWorldQuaternion(_pq);
  b.quaternion.copy(_pq.invert().multiply(_wq));
  b.updateMatrixWorld(true);
}
/** A direction in the character's frame to world: forward, outward on side sg (+1 left, -1 right), up. */
const toWorld = (out: T.Vector3, v: V3, sg: number) =>
  out
    .copy(_F)
    .multiplyScalar(v[0])
    .addScaledVector(_L, v[1] * sg)
    .addScaledVector(_up, v[2])
    .normalize();
/** [pitch forward, roll to the left, yaw to the left] about the character's axes, on a bone, scaled by w. */
function rot(h: any, bone: string, r: V3 | undefined, k: number) {
  if (!r || !h.bones[bone]) return;
  if (r[2]) h.addWorldRot(bone, _up, r[2] * k);
  if (r[0]) h.addWorldRot(bone, _L, r[0] * k);
  if (r[1]) h.addWorldRot(bone, _F, -r[1] * k);
}
/** Measured once per body from its idle pose: the leg lengths and how high the ankle sits. */
function legInfo(h: any, root: T.Object3D) {
  if (h._dz) return h._dz;
  const B = h.bones;
  if (!B.LeftUpLeg || !B.LeftLeg || !B.LeftFoot) return null;
  root.updateMatrixWorld(true);
  const p = (n: string) => B[n].getWorldPosition(new T.Vector3());
  const ul = p('LeftUpLeg'),
    kn = p('LeftLeg'),
    ft = p('LeftFoot'),
    toe = B.LeftToeBase ? p('LeftToeBase') : ft.clone().add(new T.Vector3(0, -0.05, 0.12));
  const rp = root.getWorldPosition(new T.Vector3());
  const td = toe.clone().sub(ft);
  h._dz = {
    l1: ul.distanceTo(kn),
    l2: kn.distanceTo(ft),
    ankle: ft.y - rp.y,
    toeUp: td.y / Math.max(td.length(), 1e-3),
  };
  return h._dz;
}
/** Two-bone IK: the thigh and shin of one leg reach for a planted foot, the knee bent towards `pole`. */
function leg(
  h: any,
  S: 'Left' | 'Right',
  sg: number,
  foot: T.Vector3,
  pole: T.Vector3,
  toeDir: T.Vector3,
  w: number,
  L: any,
) {
  const B = h.bones;
  if (!B[S + 'UpLeg'] || !B[S + 'Leg'] || !B[S + 'Foot']) return;
  B[S + 'UpLeg'].getWorldPosition(_hip);
  _d.subVectors(foot, _hip);
  const dist = clamp(_d.length(), 0.15, (L.l1 + L.l2) * 0.999);
  _d.normalize();
  // the knee: in the plane of the leg and the pole, where the two segments meet
  _c.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  const a = (L.l1 * L.l1 - L.l2 * L.l2 + dist * dist) / (2 * dist);
  const kh = Math.sqrt(Math.max(0, L.l1 * L.l1 - a * a));
  _knee.copy(_hip).addScaledVector(_d, a).addScaledVector(_c, kh);
  _p.subVectors(_knee, _hip).normalize();
  aim(h, S + 'UpLeg', S + 'Leg', _p, w);
  B[S + 'Leg'].getWorldPosition(_a);
  _p.copy(_hip).addScaledVector(_d, dist).sub(_a).normalize();
  aim(h, S + 'Leg', S + 'Foot', _p, w);
  if (B[S + 'ToeBase']) aim(h, S + 'Foot', S + 'ToeBase', toeDir, w * 0.85);
  void sg;
}

/** Put back the bones the dance moved last frame (call before the mixer runs, as restoreGunPose does for weapons). */
export function restoreDance(h: any) {
  if (!h || !h._dSaved) return;
  for (const [b, q] of h._dSave) b.quaternion.copy(q);
  h._dSaved = false;
}

/** The dance state a fighter carries (f.dance): which dance, when it started, and the blend weight. */
export type DanceState = { id: string; t: number; w: number; stop: boolean };

/**
 * Apply the fighter's dance on top of this frame's animated pose. Called from pose() after the root is placed.
 * Returns true while a dance has any weight (pose() then skips the weapon pose).
 */
export function danceOverlay(f: any, h: any, root: T.Object3D, dt: number): boolean {
  const ds: DanceState | null = f.dance;
  if (!ds) return false;
  // the mixer only writes a bone when its clip value changes: keep this frame's clip pose to put back next frame
  if (!h._dSave) h._dSave = Object.values(h.bones).map((b: any) => [b, new T.Quaternion()]);
  for (const [b, q] of h._dSave) q.copy(b.quaternion);
  h._dSaved = true;
  const D = DANCE_BY_ID[ds.id];
  if (!D) {
    f.dance = null;
    return false;
  }
  ds.t += dt;
  ds.w = ds.stop ? ds.w - dt / 0.3 : Math.min(1, ds.w + dt / 0.35);
  if (ds.w <= 0) {
    f.dance = null;
    return false;
  }
  const w = ds.w * ds.w * (3 - 2 * ds.w);
  const L = legInfo(h, root);
  const b = (ds.t * D.bpm) / 60;
  const P = D.pose(b);
  // the frame: where the body stands before the dance moves it
  _base.copy(root.position);
  if (P.spin) {
    root.rotation.y += P.spin * w;
  }
  root.updateMatrixWorld(true);
  root.getWorldQuaternion(_q);
  _L.set(1, 0, 0).applyQuaternion(_q); // the character's left
  _F.set(0, 0, 1).applyQuaternion(_q); // forward
  // the hips: down, sideways, forward (the legs are solved back onto the ground below)
  root.position
    .addScaledVector(_up, -(P.drop || 0) * w)
    .addScaledVector(_L, (P.sway || 0) * w)
    .addScaledVector(_F, (P.fwd || 0) * w);
  root.updateMatrixWorld(true);
  rot(h, 'Hips', P.hip, w);
  if (P.sp) {
    rot(h, 'Spine', P.sp, 0.5 * w);
    rot(h, 'Spine1', P.sp, 0.5 * w);
  }
  if (P.hd) {
    rot(h, 'Neck', P.hd, 0.4 * w);
    rot(h, 'Head', P.hd, 0.6 * w);
  }
  if (P.shr) {
    if (P.shr[0]) h.addWorldRot('LeftShoulder', _F, P.shr[0] * w);
    if (P.shr[1]) h.addWorldRot('RightShoulder', _F, -P.shr[1] * w);
  }
  root.updateMatrixWorld(true);
  // arms
  for (const [S, sg, A] of [
    ['Left', 1, P.la],
    ['Right', -1, P.ra],
  ] as const) {
    if (!A) continue;
    aim(h, S + 'Arm', S + 'ForeArm', toWorld(_a, A.u, sg).clone(), w);
    aim(h, S + 'ForeArm', S + 'Hand', toWorld(_a, A.f, sg).clone(), w);
    if (A.h) aim(h, S + 'Hand', S + 'FingerBase', toWorld(_a, A.h, sg).clone(), w * 0.7);
  }
  // legs: each foot planted at its spot on the street, the knee bent forward and out
  if (L) {
    const st = P.st ?? 0.13,
      knee = P.knee ?? 0.2,
      toe = P.toe ?? 0.2;
    for (const [S, sg, Fo] of [
      ['Left', 1, P.lf],
      ['Right', -1, P.rf],
    ] as const) {
      const fo = Fo || [0, 0, 0];
      const foot = _b
        .copy(_base)
        .addScaledVector(_L, sg * (st + fo[1]))
        .addScaledVector(_F, fo[0])
        .addScaledVector(_up, L.ankle + fo[2]);
      const pole = _c
        .copy(_F)
        .addScaledVector(_L, sg * knee)
        .normalize()
        .clone();
      const th = Math.sqrt(Math.max(0, 1 - L.toeUp * L.toeUp));
      const toeDir = _d
        .copy(_F)
        .multiplyScalar(Math.cos(toe) * th)
        .addScaledVector(_L, sg * Math.sin(toe) * th)
        .addScaledVector(_up, L.toeUp)
        .normalize()
        .clone();
      leg(h, S, sg, foot.clone(), pole, toeDir, w, L);
    }
  }
  return true;
}

// ------------------------------------------------------------------ the dance camera
/**
 * Where the camera goes while the player dances. 'tiktok' copies the clips: it opens on a close, low, wide-angle shot
 * of the face looking up, then pulls back and down to a worm's-eye full-body shot with a slight roll, every two bars.
 * 'orbit' sweeps slowly round the front of the dancer at chest height.
 */
export function danceCamPose(
  D: Dance,
  t: number,
  x: number,
  z: number,
  yaw: number,
  out: { p: T.Vector3; t: T.Vector3; fov: number; roll: number },
  head = 1.55,
) {
  const b = (t * D.bpm) / 60;
  const fx = Math.sin(yaw),
    fz = Math.cos(yaw);
  if (D.cam === 'tiktok') {
    const u = frac(b / 8); // two bars per pull-back
    const k = u < 0.12 ? 0 : Math.min(1, (u - 0.12) / 0.45);
    const e = k * k * (3 - 2 * k);
    // the close-up frames the face from just below it (the squat brings the head down to about 1.2 m)
    const dist = 0.95 + 2.3 * e,
      hgt = head - 0.3 - (head - 0.6) * e,
      side = 0.25 * Math.sin(TAU * (b / 16));
    out.p.set(x + fx * dist + fz * side, hgt, z + fz * dist - fx * side);
    out.t.set(x, head - 0.05 - (head - 0.95) * e, z);
    out.fov = 92 - 10 * e;
    out.roll = 0.09 * Math.sin(TAU * (b / 16));
    return;
  }
  const a = 0.6 * Math.sin((TAU * b) / 32);
  const dist = 3.4;
  out.p.set(x + Math.sin(yaw + a) * dist, 1.35, z + Math.cos(yaw + a) * dist);
  out.t.set(x, 1.0, z);
  out.fov = 60;
  out.roll = 0;
}
