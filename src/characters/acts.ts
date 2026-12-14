// Everyday poses: sitting at a table eating, playing cards, watching TV, talking with your hands, cheering, curling a
// bar, on the phone, serving food, shadow-boxing, squaring up, sitting hurt on the ground. They are written exactly like
// the dances (a pose as a function of time, see dances.ts) and run through the same engine, so any body can do them;
// they are registered by id but not in the emote list, so players do not see them in the dance picker.
//
// bpm 60 throughout: the pose function's argument is simply seconds.
import { DANCE_BY_ID, type Dance, type Pose } from './dances';

type V3 = [number, number, number];
type Arm = { u: V3; f: V3; h?: V3 };
const TAU = Math.PI * 2;
const sin = Math.sin;
const mix = (a: V3, c: V3, t: number): V3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
const armMix = (a: Arm, c: Arm, t: number): Arm => ({ u: mix(a.u, c.u, t), f: mix(a.f, c.f, t) });
/** 0..1..0 bump that lasts `len` seconds, once every `per` seconds, starting `off` seconds in. */
const bump = (t: number, per: number, len: number, off = 0) => {
  const x = (((t - off) % per) + per) % per;
  return x < len ? sin((Math.PI * x) / len) : 0;
};
const quiet = { kick: [], snare: [], hat: 0, bass: [], root: 0 };

const RELAXED: Arm = { u: [0.08, 0.18, -1], f: [0.25, 0.05, -1] };
const ON_TABLE: Arm = { u: [0.4, 0.18, -0.85], f: [1, -0.3, 0.05] };
const ON_THIGH: Arm = { u: [0.25, 0.2, -0.95], f: [1, -0.05, -0.35] };
const TO_MOUTH: Arm = { u: [0.55, 0.15, -0.7], f: [-0.05, -0.4, 1] };
const GUARD: Arm = { u: [0.55, 0.35, -0.6], f: [0.35, -0.45, 1] };
const JAB: Arm = { u: [1, 0.05, 0.1], f: [1, 0, 0.12] };
const ARMS_FOLD: Arm = { u: [0.35, 0.25, -0.85], f: [0.4, -1, 0.15] };

/** Seated on a bench or chair of knee height: the hips go down, the feet forward. */
const SEAT: Pose = { drop: 0.47, fwd: 0.02, st: 0.12, lf: [0.44, 0, 0], rf: [0.44, 0, 0], knee: 0.12, toe: 0.12 };
const seated = (p: Pose): Pose => ({ ...SEAT, ...p });
// each person on their own timing: the clips take the fighter's own phase via the start time the caller sets

const ACTS: Dance[] = [
  {
    id: 'sit_eat',
    name: 'Eating',
    tag: '',
    bpm: 60,
    beat: quiet,
    // the fork goes to the mouth every few seconds; between bites the hands rest on the tray, the head bent over it
    pose: (t) => {
      const bite = bump(t, 3.4, 1.3, 0.6);
      const sip = bump(t, 11, 1.8, 7);
      return seated({
        sp: [0.16 - 0.08 * bite, 0, 0.03 * sin(t * 0.7)],
        hd: [0.22 - 0.18 * bite - 0.25 * sip, 0, 0.05 * sin(t * 0.4)],
        ra: armMix(ON_TABLE, TO_MOUTH, bite),
        la: armMix(ON_TABLE, TO_MOUTH, sip),
      });
    },
  },
  {
    id: 'sit_cards',
    name: 'Cards',
    tag: '',
    bpm: 60,
    beat: quiet,
    // the hand of cards held up in the left, the right laying one down now and then, slamming the winner
    pose: (t) => {
      const play = bump(t, 6.5, 0.9, 1);
      const slam = bump(t, 23, 0.5, 17);
      const hold: Arm = { u: [0.45, 0.2, -0.8], f: [0.85, -0.45, 0.45] };
      return seated({
        sp: [0.14 + 0.1 * play + 0.12 * slam, 0, 0.05 * sin(t * 0.5)],
        hd: [0.12 + 0.1 * play, 0, 0.12 * sin(t * 0.33)],
        la: hold,
        ra: armMix(armMix(hold, { u: [0.85, 0.05, -0.4], f: [1, -0.15, -0.25] }, play), { u: [0.7, 0.1, 0.2], f: [1, 0, -0.6] }, slam),
      });
    },
  },
  {
    id: 'sit_tv',
    name: 'Watching TV',
    tag: '',
    bpm: 60,
    beat: quiet,
    // slumped back, hands on the thighs; jumps up a little at a big play
    pose: (t) => {
      const big = bump(t, 19, 1.6, 12);
      return seated({
        sp: [-0.12 + 0.2 * big, 0, 0],
        hd: [-0.05, 0, 0.04 * sin(t * 0.3)],
        la: armMix(ON_THIGH, { u: [0.4, 0.35, 0.6], f: [0.2, 0.2, 1] }, big),
        ra: armMix(ON_THIGH, { u: [0.4, 0.35, 0.6], f: [0.2, 0.2, 1] }, big * 0.7),
      });
    },
  },
  {
    id: 'talk',
    name: 'Talking',
    tag: '',
    bpm: 60,
    beat: quiet,
    // standing with the weight on one leg, talking with the hands, nodding, now and then a laugh
    pose: (t) => {
      const g1 = 0.5 + 0.5 * sin(t * 2.1),
        g2 = 0.5 + 0.5 * sin(t * 1.7 + 1.3);
      const say = bump(t, 7, 4, 0.5);
      const laugh = bump(t, 13, 1.4, 9);
      const hand: Arm = { u: [0.35, 0.3, -0.85], f: [0.95, 0.25 * g1, 0.15 + 0.45 * g2] };
      return {
        sway: 0.04,
        hip: [0, 0.06, 0],
        sp: [-0.05 * laugh, -0.04, 0.08 * sin(t * 0.6)],
        hd: [0.08 * sin(t * 3.1) * say - 0.2 * laugh, 0.04, 0.12 * sin(t * 0.5)],
        ra: armMix(RELAXED, hand, say),
        la: armMix(RELAXED, { u: [0.3, 0.35, -0.85], f: [0.9, -0.1 * g2, 0.2 + 0.3 * g1] }, say * 0.6),
        st: 0.14,
        lf: [0.05, 0.02, 0],
      };
    },
  },
  {
    id: 'cheer',
    name: 'Cheering',
    tag: '',
    bpm: 60,
    beat: quiet,
    pose: (t) => {
      const up = bump(t, 5, 1.8, 0.5);
      const clap = 0.5 + 0.5 * sin(t * TAU * 2);
      const clapArm = (k: number): Arm => ({ u: [0.75, 0.2, -0.45], f: [0.6, -0.55 - 0.3 * k, 0.6] });
      const high: Arm = { u: [0.2, 0.35, 1], f: [0.1, 0.3, 1] };
      return {
        drop: 0.03 * clap,
        sp: [-0.08 * up, 0, 0],
        hd: [-0.15 * up, 0, 0],
        la: armMix(clapArm(clap), high, up),
        ra: armMix(clapArm(clap), high, up),
        st: 0.14,
      };
    },
  },
  {
    id: 'lift',
    name: 'Curls',
    tag: '',
    bpm: 60,
    beat: quiet,
    // standing curls: elbows pinned at the sides, the forearms come up together, a breath at the top
    pose: (t) => {
      const c = 0.5 - 0.5 * Math.cos((TAU * t) / 2.6);
      const arm: Arm = { u: [0.06, 0.12, -1], f: mix([0.35, 0, -1], [0.3, -0.12, 1], c) };
      return {
        sp: [-0.04 * c, 0, 0],
        hd: [-0.06 * c, 0, 0],
        shr: [0.05 * c, 0.05 * c],
        la: arm,
        ra: arm,
        st: 0.17,
        knee: 0.3,
      };
    },
  },
  {
    id: 'phone',
    name: 'On the phone',
    tag: '',
    bpm: 60,
    beat: quiet,
    pose: (t) => ({
      sway: 0.04 * sin(t * 0.4),
      hip: [0, 0.05, 0],
      sp: [0.05, 0, 0.06 * sin(t * 0.25)],
      hd: [0.12 + 0.05 * sin(t * 0.8), 0.12, 0],
      ra: { u: [0.25, 0.55, -0.55], f: [-0.05, -0.45, 1] },
      la: ARMS_FOLD,
      st: 0.13,
      rf: [0.05, 0.02, 0],
    }),
  },
  {
    id: 'serve',
    name: 'Serving',
    tag: '',
    bpm: 60,
    beat: quiet,
    // the ladle out of the pan and over to the tray held out at the counter
    pose: (t) => {
      const s = 0.5 + 0.5 * sin((TAU * t) / 2.2);
      return {
        sp: [0.12, 0, 0.18 * (s - 0.5)],
        hd: [0.2, 0, 0.1 * (s - 0.5)],
        ra: { u: [0.65, 0.2 - 0.3 * s, -0.55], f: [1, -0.2 - 0.4 * s, -0.25 + 0.3 * bump(t, 2.2, 0.5, 0.9)] },
        la: { u: [0.45, 0.25, -0.8], f: [1, -0.2, -0.05] },
        st: 0.15,
      };
    },
  },
  {
    id: 'box',
    name: 'Shadow-boxing',
    tag: '',
    bpm: 60,
    beat: quiet,
    // light on the feet behind a high guard, jab, jab, cross
    pose: (t) => {
      const k = t % 2.4;
      const j1 = k < 0.4 ? sin((Math.PI * k) / 0.4) : 0;
      const j2 = k > 0.55 && k < 0.95 ? sin((Math.PI * (k - 0.55)) / 0.4) : 0;
      const cr = k > 1.1 && k < 1.6 ? sin((Math.PI * (k - 1.1)) / 0.5) : 0;
      const bob = 0.5 + 0.5 * sin(t * TAU * 1.6);
      return {
        drop: 0.06 + 0.03 * bob,
        spin: -0.35 + 0.35 * cr,
        hip: [0.05, 0, 0.1 * cr],
        sp: [0.12, 0, -0.25 * cr + 0.12 * (j1 + j2)],
        hd: [0.18, 0, 0],
        la: armMix(GUARD, JAB, Math.max(j1, j2)),
        ra: armMix(GUARD, JAB, cr),
        st: 0.18,
        lf: [0.16, 0, 0],
        rf: [-0.14, 0, 0],
        knee: 0.3,
      };
    },
  },
  {
    id: 'fight',
    name: 'Squared up',
    tag: '',
    bpm: 60,
    beat: quiet,
    // the stance between blows (the blows themselves are the combat attack clips)
    pose: (t) => {
      const bob = 0.5 + 0.5 * sin(t * TAU * 2.2);
      return {
        drop: 0.08 + 0.03 * bob,
        spin: -0.3,
        sp: [0.14, 0, 0.06 * sin(t * 3)],
        hd: [0.2, 0, 0],
        la: GUARD,
        ra: GUARD,
        st: 0.2,
        lf: [0.18, 0, 0],
        rf: [-0.16, 0, 0],
        knee: 0.35,
      };
    },
  },
  {
    id: 'down',
    name: 'Knocked down',
    tag: '',
    bpm: 60,
    beat: quiet,
    // sat on the ground, leaning back on the hands, head hanging, slowly getting the breath back
    pose: (t) => ({
      drop: 0.8,
      fwd: -0.08,
      sp: [-0.25, 0, 0],
      hd: [0.35 + 0.08 * sin(t * 1.2), 0.08, 0],
      la: { u: [-0.6, 0.35, -0.75], f: [-0.3, 0.1, -1] },
      ra: { u: [-0.6, 0.35, -0.75], f: [-0.3, 0.1, -1] },
      st: 0.16,
      lf: [0.62, 0.02, 0],
      rf: [0.5, 0.06, 0.05],
      knee: 0.2,
      toe: 0.3,
    }),
  },
];
for (const a of ACTS) DANCE_BY_ID[a.id] = a;
export const ACT_IDS = ACTS.map((a) => a.id);
