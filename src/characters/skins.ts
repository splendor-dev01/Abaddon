<<<<<<< HEAD
// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { clamp } from '../core/util';
=======
// Player looks. The saved/networked skin record keeps the prototype's fields (su, ac, gl, tn, hg, cp, bd, em)
// and adds sk (skin set: Vanguard, Shadow Operative, Rogue Commander, Dread Knight, Celestial) and gd (body).
import { clamp, pick } from '../core/util';
import { CAPE_PIECES, CIV_BASES, HEADGEAR_PIECES, Look, SETS } from './humans';
>>>>>>> origin/main
/* ================= characters ================= */
export const HEADS = ['Bare', 'Helmet', 'Mask', 'Horns', 'Hood', 'Halo'],
  CAPES = ['None', 'Short', 'Long'],
  BUILDS = ['Slim', 'Standard', 'Heavy'],
<<<<<<< HEAD
  EMBS = ['Bolt', 'Star', 'Skull', 'Eye', 'Flame', 'Shield'];
export const TONES = ['#f2d0b0', '#e0ac84', '#c68a62', '#a06a47', '#7a4a31', '#4e2f20'];
export const HERO_P = [
  { n: 'Aegis', su: '#2f7fe0', ac: '#f1f5fb', gl: '#7fe3ff' },
  { n: 'Solar', su: '#e8e4d6', ac: '#e7a622', gl: '#ffd25e' },
  { n: 'Verdant', su: '#1f2a2a', ac: '#47b05b', gl: '#9dff7a' },
  { n: 'Titan', su: '#6d7683', ac: '#f08a2a', gl: '#ffe0a8' },
  { n: 'Aurora', su: '#6b4bd6', ac: '#f4eefc', gl: '#ff8fe4' },
  { n: 'Sentinel', su: '#1c2f54', ac: '#c4cfe0', gl: '#5db5ff' },
];
export const VILL_P = [
  { n: 'Ember', su: '#b3261b', ac: '#16181f', gl: '#ff7a2b' },
  { n: 'Venom', su: '#2a1646', ac: '#0e0e12', gl: '#79ff5c' },
  { n: 'Wraith', su: '#15171d', ac: '#9aa3b5', gl: '#e9eef8' },
  { n: 'Onyx', su: '#0f1014', ac: '#c79a2b', gl: '#ffd25e' },
  { n: 'Crimson', su: '#5c0f1a', ac: '#7c8696', gl: '#ff4b5c' },
  { n: 'Toxic', su: '#1b3b2b', ac: '#d6e24a', gl: '#c8ff3c' },
=======
  EMBS = ['Bolt', 'Star', 'Skull', 'Eye', 'Flame', 'Shield'],
  BODIES = ['Male', 'Female'],
  SET_NAMES = SETS.map((s) => s.n);
export const TONES = ['#f2d0b0', '#e0ac84', '#c68a62', '#a06a47', '#7a4a31', '#4e2f20'];
// Faction colour schemes. Team Save the World: blue, silver, white. Team Destroy the World: black, crimson,
// corrupted metal. The colour pickers stay free, but every preset reads as its faction at a glance.
export const HERO_P = [
  { n: 'Aegis', su: '#2f6fd0', ac: '#e9eef6', gl: '#7fe3ff' },
  { n: 'Sentinel', su: '#1c2f54', ac: '#c4cfe0', gl: '#5db5ff' },
  { n: 'Paladin', su: '#e8edf4', ac: '#9fb2c8', gl: '#8fd8ff' },
  { n: 'Glacier', su: '#cfe3f5', ac: '#3a78c2', gl: '#bff4ff' },
  { n: 'Solar', su: '#eef0f4', ac: '#d9b25a', gl: '#ffe38a' },
  { n: 'Azure', su: '#3f8fe8', ac: '#18223a', gl: '#a6f0ff' },
];
export const VILL_P = [
  { n: 'Crimson', su: '#1a1b20', ac: '#a3121f', gl: '#ff3b3b' },
  { n: 'Ember', su: '#5a0f14', ac: '#16181f', gl: '#ff6a2b' },
  { n: 'Onyx', su: '#0f1014', ac: '#5d6068', gl: '#ff2a48' },
  { n: 'Blight', su: '#2b2a2c', ac: '#6e2a24', gl: '#ff5a1f' },
  { n: 'Wraith', su: '#15171d', ac: '#8a1c2b', gl: '#e9e3f0' },
  { n: 'Inferno', su: '#3a0a0e', ac: '#c2541c', gl: '#ffb03b' },
>>>>>>> origin/main
];
export function defaultSkin(side) {
  const p = (side === 'h' ? HERO_P : VILL_P)[0];
  return {
    su: p.su,
    ac: p.ac,
    gl: p.gl,
    tn: TONES[1],
<<<<<<< HEAD
    hg: side === 'h' ? 1 : 2,
    cp: 1,
    bd: 1,
    em: side === 'h' ? 0 : 2,
=======
    hg: side === 'h' ? 1 : 3,
    cp: 1,
    bd: 1,
    em: side === 'h' ? 0 : 2,
    sk: side === 'h' ? 0 : 3,
    gd: 0,
>>>>>>> origin/main
  };
}
export const HEX = /^#[0-9a-f]{6}$/i;
export function cleanSkin(s, side) {
  const d = defaultSkin(side);
  if (!s || typeof s !== 'object') return d;
  const o: any = {};
  for (const k of ['su', 'ac', 'gl', 'tn']) o[k] = typeof s[k] === 'string' && HEX.test(s[k]) ? s[k] : d[k];
  o.hg = clamp(s.hg | 0, 0, 5);
  o.cp = clamp(s.cp | 0, 0, 2);
  o.bd = clamp(s.bd | 0, 0, 2);
  o.em = clamp(s.em | 0, 0, 5);
<<<<<<< HEAD
  return o;
}
=======
  // records saved before skin sets existed keep their old look's faction default
  o.sk = typeof s.sk === 'number' ? clamp(s.sk | 0, 0, SETS.length - 1) : d.sk;
  o.gd = clamp(s.gd | 0, 0, 1);
  return o;
}

const mix = (a: string, b: string, t: number) => {
  const pa = parseInt(a.slice(1), 16),
    pb = parseInt(b.slice(1), 16);
  let o = '#';
  for (const sh of [16, 8, 0]) {
    const v = Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
    o += v.toString(16).padStart(2, '0');
  }
  return o;
};

/** Combatant look: skin set + headgear + cape over a full-body suit, in the faction's palette. */
export function fighterLook(sk, side): Look {
  const set = SETS[sk.sk] || SETS[0];
  const pieces = ['set_' + set.id, HEADGEAR_PIECES[sk.hg]];
  if (CAPE_PIECES[sk.cp]) pieces.push(CAPE_PIECES[sk.cp]);
  const hero = side === 'h';
  const suit = mix(sk.su, hero ? '#141a26' : '#0b0b0e', 0.78);
  return {
    base: sk.gd === 1 ? 'player_female' : 'player_male',
    pieces,
    colors: {
      SKIN: sk.tn,
      SUIT: suit,
      ARMOR: sk.su,
      ACCENT: sk.ac,
      TRIM: hero ? '#b9c4d2' : '#4a3a3a',
      GLOW: sk.gl,
      CLOTH: mix(sk.su, sk.ac, 0.15),
      CLOTH2: mix(sk.su, '#000000', 0.4),
      LEATHER: hero ? '#3a3f4a' : '#221a19',
      HAIR: '#241a14',
      DARK: '#0c0e13',
    },
    regions: { torso: 1, pelvis: 1, upperarm: 1, forearm: 1, hand: 1, thigh: 1, shin: 1, foot: 1, neck: 1 },
    scale: [
      [0.95, 1, 0.95],
      [1, 1, 1],
      [1.07, 1.02, 1.08],
    ][sk.bd] as [number, number, number],
  };
}

// ---------------------------------------------------------------- ordinary people
const SHIRTS = [
  '#e8e6e1',
  '#2b2f36',
  '#6f8fb3',
  '#a33a32',
  '#d8c49a',
  '#3d5a45',
  '#c97f8b',
  '#f0f0f0',
  '#454b7a',
  '#8b6f4e',
];
const TROUSERS = ['#2a3242', '#1d1f24', '#4b5563', '#6b5a43', '#2f3b52', '#8a8478', '#3b2f2a'];
const JACKETS = ['#1f2228', '#4a3b2c', '#2d3a4f', '#5b6170', '#7a2e2a', '#c4b49a', '#30402f'];
const HAIRS = ['#120d0a', '#2a1c12', '#4a3020', '#6b4a2e', '#a07a4f', '#d6c09a', '#8a8a8a', '#c8c8c8'];
const SHOES = ['#1a1a1a', '#3d2b1f', '#e6e6e6', '#5a4632', '#20242c'];

/** A random everyday outfit for one of the civilian bodies. Ordinary people never wear armour. */
export function civilianLook(base = pick(CIV_BASES)): Look {
  const female = base.includes('female');
  const top = pick(['top_tee', 'top_tee', 'top_long', 'top_jacket']);
  const bottom = female
    ? pick(['bottom_pants', 'bottom_skirt', 'bottom_pants', 'bottom_shorts'])
    : pick(['bottom_pants', 'bottom_pants', 'bottom_shorts']);
  const hair = female ? pick(['hair_long', 'hair_bun', 'hair_short']) : pick(['hair_short', 'hair_short', null]);
  const pieces = [top, bottom, 'shoes'];
  if (hair) pieces.push(hair);
  const old = base === 'civ_male_b' || base === 'civ_female_b';
  const cloth = pick(SHIRTS),
    cloth2 = pick(JACKETS);
  const legs = bottom === 'bottom_skirt' ? pick(SHIRTS) : pick(TROUSERS);
  return {
    base,
    pieces,
    colors: {
      SKIN: pick(TONES),
      CLOTH: cloth,
      CLOTH2: legs,
      ACCENT: cloth2, // jacket
      LEATHER: pick(SHOES),
      HAIR: old && Math.random() < 0.6 ? pick(HAIRS.slice(6)) : pick(HAIRS.slice(0, 6)),
      TRIM: '#9aa0a8',
      DARK: '#15161a',
    },
    rm: { ACCENT: [0.8, 0], TRIM: [0.4, 0.6] }, // jackets are fabric, not metal
    // paint the body under clothes in the clothes' colours so nothing skin-coloured shows through at joints
    regions: {
      torso: 6,
      pelvis: 7,
      upperarm: top === 'top_tee' ? 0 : 6,
      forearm: top === 'top_tee' ? 0 : 6,
      thigh: bottom === 'bottom_pants' ? 7 : 0,
      shin: bottom === 'bottom_pants' ? 7 : 0,
      foot: 8,
    },
  };
}
>>>>>>> origin/main
