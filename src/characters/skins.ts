// Player looks. The saved/networked skin record keeps the prototype's fields (su, ac, gl, tn, hg, cp, bd, em)
// and adds sk (skin set: Vanguard, Shadow Operative, Rogue Commander, Dread Knight, Celestial) and gd (body).
import { clamp, pick } from '../core/util';
import { CAPE_PIECES, CIV_BASES, HEADGEAR_PIECES, Look, SETS, baseLoaded, ensureBase, mhPieces } from './humans';
/* ================= characters ================= */
export const HEADS = ['Bare', 'Helmet', 'Mask', 'Horns', 'Hood', 'Halo'],
  CAPES = ['None', 'Short', 'Long'],
  BUILDS = ['Slim', 'Standard', 'Heavy'],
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
];
/** Streetwear hairstyles: real MakeHuman hair (strand cards with photographed texture) per body, then the sculpted
 * original. Index = skin field `hr`. */
export const HAIR_STYLES = [
  ['Short', 'Afro', 'Crop', 'Sculpted'], // male: short02, afro01, short04
  ['Braids', 'Ponytail', 'Long', 'Sculpted'], // female: braid01, ponytail01, long01
];
const HAIR_PIECES = [
  ['mh_hair_short02', 'mh_hair_afro01', 'mh_hair_short04', 'street_hair'],
  ['mh_hair_braid01', 'mh_hair_ponytail01', 'mh_hair_long01', 'street_hair'],
];
/** Index of the Streetwear set (realistic people, as in street.html): the default look of every fighter. */
export const STREET_SET = SETS.findIndex((s) => s.id === 'street');
/** Index of the faction set: the Hero (side h) or the Destroyer (side v), the default look of players. */
export const FACTION_SET = SETS.findIndex((s) => s.id === 'faction');
export const DUO_SET = SETS.findIndex((s) => s.id === 'duo');
export function defaultSkin(side) {
  const p = (side === 'h' ? HERO_P : VILL_P)[0];
  return {
    su: p.su,
    ac: p.ac,
    gl: p.gl,
    tn: TONES[1],
    hg: side === 'h' ? 1 : 3,
    cp: 1,
    bd: 1,
    em: side === 'h' ? 0 : 2,
    sk: FACTION_SET,
    // the key art's Hero is a man and its Destroyer a woman; Body on the setup screen picks the other
    gd: side === 'v' ? 1 : 0,
    gx: 0, // 1 once the player has picked Body themselves (then it is kept when they change sides)
    hr: 0,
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
  // records saved before skin sets existed keep their old look's faction default
  o.sk = typeof s.sk === 'number' ? clamp(s.sk | 0, 0, SETS.length - 1) : d.sk;
  o.gd = clamp(s.gd | 0, 0, 1);
  o.gx = s.gx ? 1 : 0;
  o.hr = clamp(s.hr | 0, 0, HAIR_STYLES[0].length - 1);
  if (s.v === 2 || s.v === 3 || s.v === 4) o.v = s.v;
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
  if (sk && sk.inm) return inmateLook(sk);
  if (side === 'p' || side === 'g') return uniformLook(sk, side);
  const set = SETS[sk.sk] || SETS[0];
  if (set.id === 'street') return streetFighterLook(sk, side);
  if (set.id === 'duo') return duoLook(sk.gd === 1);
  if (set.id === 'faction') {
    // Hero counterparts keep the same body and animations, with separate white-clothing textures.
    if (side === 'h') {
      const female = sk.gd === 1;
      const base = female ? 'hero_female_white' : 'hero_male_white';
      ensureBase(base);
      return { ...duoLook(female), base };
    }
    // The reference male is the Destroyer faction's male body, loaded on demand.
    if (side === 'v' && sk.gd === 0) {
      ensureBase('male_villain');
      return { ...duoLook(false), base: 'male_villain' };
    }
    // The approved reference woman replaces the default female faction body; other wardrobe sets remain unchanged.
    if (sk.gd === 1) { ensureBase('duo_female'); return duoLook(true); }
    // Body picks the gender (0 man, 1 woman). The other-gender models load on first use; until then the character shows
    // in the faction's default body (fighters.ts re-dresses them when the model arrives)
    if (side === 'v') return sk.gd === 0 && ensureBase('destroyer_m') ? destroyerLook(true) : destroyerLook();
    return sk.gd === 1 && ensureBase('hero_f') ? heroLook(true) : heroLook();
  }
  const base = sk.gd === 1 ? 'player_female' : 'player_male';
  // bare heads wear real (MakeHuman) hair; the original sculpted hair piece hg_bare stays in the model as a fallback
  const realHair = sk.hg === 0 ? mhPieces(base, 'mh_hair_')[0] : null;
  const pieces = ['set_' + set.id, realHair || HEADGEAR_PIECES[sk.hg]];
  if (sk.hg !== 1 && sk.hg !== 4) pieces.push('mh_brows', 'mh_lashes'); // helmet and hood cover the face
  if (CAPE_PIECES[sk.cp]) pieces.push(CAPE_PIECES[sk.cp]);
  const hero = side === 'h';
  const suit = mix(sk.su, hero ? '#141a26' : '#0b0b0e', 0.78);
  return {
    base,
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

/**
 * Streetwear fighter: the street.html pair (real clothes and hair, photographed skin), with the faction in the
 * trims, the ABADDON mark and the glow. Headgear, cape and skin tone do not apply to this set (the menu says so).
 */
function streetFighterLook(sk, side): Look {
  const L = streetLook(sk.gd === 1);
  const hair = HAIR_PIECES[sk.gd === 1 ? 1 : 0][sk.hr | 0] || 'street_hair';
  L.pieces = L.pieces.map((p) => (p === 'street_hair' ? hair : p));
  const hero = side === 'h';
  // faction colour: the preset's strongest colour (hero suits are blue, villain accents crimson)
  const team = hero ? sk.su : sk.ac;
  L.colors = {
    ...L.colors,
    ACCENT: team,
    GLOW: sk.gl,
    // jacket and backpack: near-black with a hint of the faction
    SUIT: mix(team, '#111114', 0.86),
  };
  L.scale = [
    [0.95, 1, 0.95],
    [1, 1, 1],
    [1.07, 1.02, 1.08],
  ][sk.bd] as [number, number, number];
  return L;
}

/**
 * The Hero (Team Save the World): the same clean tactical cut as the Destroyer, in white. White hooded tactical jacket
 * with a white front panel, silver shoulder plates and pocket panels, thin blue piping, white cargo trousers, knee
 * pads, white gloves with silver plates, white high-tops with glowing soles. Built by tools/characters/faction.py;
 * roles as described there (CLOTH is the metal hardware).
 */
export function heroLook(female = false): Look {
  return {
    base: female ? 'hero_f' : 'hero',
    pieces: female ? ['hero_outfit', 'hero_hair', 'mh_brows', 'mh_lashes'] : ['hero_outfit', 'hero_hair', 'hero_beard', 'mh_brows', 'mh_lashes'],
    colors: {
      SKIN: '#5b3a29',
      SUIT: '#e9ecf1', // jacket
      ARMOR: '#aeb6c2', // silver panels, shoulder plate rims, pockets, sneaker uppers
      ACCENT: '#3d8bff', // piping, hood lining
      TRIM: '#f6f7f9', // white front panel, cuffs, shoulder plates
      GLOW: '#59b8ff', // soles, shoulder strip
      CLOTH: '#8f96a0', // buckles, zip, snaps
      CLOTH2: '#dde1e7', // cargo trousers
      LEATHER: '#c9ced6', // gloves, belt, harness
      HAIR: '#0b0908',
      DARK: '#2a2d33',
    },
    rm: { SUIT: [0.72, 0], ARMOR: [0.45, 0.05], ACCENT: [0.5, 0], TRIM: [0.55, 0], CLOTH: [0.3, 0.9], CLOTH2: [0.84, 0], LEATHER: [0.45, 0.05], HAIR: [0.62, 0], DARK: [0.8, 0] },
    rawSkin: true,
    regions: { torso: 1, pelvis: 7, upperarm: 1, forearm: 4, hand: 8, thigh: 7, shin: 7, foot: 2 },
  };
}

/**
 * The Destroyer (Team Destroy the World), after the key art: black cropped jacket with a high collar, red shoulder
 * plates and sleeves, black crop top, lower-face mask, black cargo trousers with red slash stripes, belts and a hanging
 * strap, black gloves with red backs, combat boots with red soles, braids in a very high ponytail with red strands.
 */
export function destroyerLook(male = false): Look {
  return {
    base: male ? 'destroyer_m' : 'destroyer',
    pieces: ['destroyer_outfit', 'destroyer_mask', 'destroyer_hair', 'mh_brows', 'mh_lashes'],
    colors: {
      SKIN: '#7a4a33',
      SUIT: '#0f0f12', // jacket, crop top, mask
      ARMOR: '#c0161d', // red shoulder plates and sleeves
      ACCENT: '#e3242b', // red stripes, edges, soles, red braids
      TRIM: '#5a0d10',
      GLOW: '#ff2a2a',
      CLOTH: '#8d9299', // buckles, rings, studs
      CLOTH2: '#111114', // cargo trousers
      LEATHER: '#0c0c0e', // gloves, belts, boots
      HAIR: '#0a0807',
      DARK: '#070708',
    },
    rm: { SUIT: [0.6, 0], ARMOR: [0.42, 0.05], ACCENT: [0.55, 0], TRIM: [0.6, 0], CLOTH: [0.3, 0.9], CLOTH2: [0.84, 0], LEATHER: [0.4, 0.05], HAIR: [0.6, 0], DARK: [0.8, 0] },
    rawSkin: true,
    // the woman's midriff stays skin (the crop top and the cropped jacket end under the ribs); the man wears a tee
    regions: male
      ? { torso: 1, pelvis: 7, upperarm: 2, forearm: 2, hand: 8, thigh: 7, shin: 7, foot: 8 }
      : { pelvis: 7, upperarm: 2, forearm: 2, hand: 8, thigh: 7, shin: 7, foot: 8 },
  };
}

/** City War NPCs in uniform: police (navy, light-blue shirt, gold trim) and prison guards (charcoal and khaki). */
/**
 * Police officers and prison guards wear a duty uniform on the everyday body: long-sleeve shirt and trousers in one
 * colour (dark navy for police, slate grey shirt over charcoal for corrections), black duty boots. The cap, badge,
 * patches and duty belt are separate pieces fitted to the body (gear.ts, attached in rig.ts).
 */
function uniformLook(sk, side): Look {
  const female = sk.gd === 1;
  const base = female ? 'civ_female_a' : 'civ_male_a';
  const hairs = mhPieces(base, 'mh_hair_');
  // short hair or a tied bun under the cap (no afro or loose long hair through it)
  const fit = hairs.filter((n) => /short|bob|ponytail/.test(n));
  const hair = (fit.length ? fit : hairs)[(sk.hr | 0) % Math.max(1, (fit.length ? fit : hairs).length)];
  const cop = side === 'p';
  const pieces = ['top_long', 'bottom_pants', 'shoes', 'mh_brows', 'mh_lashes'];
  if (hair) pieces.push(hair);
  return {
    base,
    pieces,
    colors: {
      SKIN: sk.sc || pick(TONES),
      CLOTH: cop ? '#1a2238' : '#3f4752', // shirt
      CLOTH2: cop ? '#151b2c' : '#2a2e34', // trousers
      ACCENT: cop ? '#1a2238' : '#3f4752',
      LEATHER: '#0b0b0d', // boots
      HAIR: '#120d0a',
      TRIM: '#0b0b0d',
      DARK: '#0b0b0d',
    },
    rm: { CLOTH: [0.78, 0], CLOTH2: [0.74, 0], LEATHER: [0.32, 0.05], ACCENT: [0.8, 0] },
    rawSkin: true,
    regions: { torso: 6, pelvis: 7, upperarm: 6, forearm: 6, thigh: 7, shin: 7, foot: 8 },
  };
}

/** An inmate: the same everyday body in a one-piece orange jumpsuit (shirt and trousers in one colour), white slip-ons.
 * The stencilled lettering is a gear piece (gear.ts). */
export function inmateLook(sk): Look {
  const female = sk.gd === 1;
  const base = female ? 'civ_female_a' : 'civ_male_a';
  const hairs = mhPieces(base, 'mh_hair_');
  const hair = hairs[(sk.hr | 0) % Math.max(1, hairs.length)];
  const pieces = ['top_long', 'bottom_pants', 'shoes', 'mh_brows', 'mh_lashes'];
  if (hair) pieces.push(hair);
  return {
    base,
    pieces,
    colors: {
      SKIN: sk.sc || '#8d5a3b',
      CLOTH: '#d2520e',
      CLOTH2: '#cf500e',
      ACCENT: '#d2520e',
      LEATHER: '#e9e9e6',
      HAIR: '#120d0a',
      TRIM: '#d0d0cc',
      DARK: '#202022',
    },
    rm: { CLOTH: [0.86, 0], CLOTH2: [0.86, 0], LEATHER: [0.7, 0], ACCENT: [0.86, 0] },
    rawSkin: true,
    regions: { torso: 6, pelvis: 7, upperarm: 6, forearm: 6, thigh: 7, shin: 7, foot: 8 },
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
export function civilianLook(base = pick(CIV_BASES.some(baseLoaded) ? CIV_BASES.filter(baseLoaded) : CIV_BASES)): Look {
  const female = base.includes('female');
  const hairs = mhPieces(base, 'mh_hair_'),
    suits = mhPieces(base, 'mh_suit_'),
    shoes = mhPieces(base, 'mh_shoes_');
  const hairCol = (old: boolean) => (old && Math.random() < 0.6 ? pick(HAIRS.slice(6)) : pick(HAIRS.slice(0, 6)));
  const isOld = base === 'civ_male_b' || base === 'civ_female_b';
  // most people wear real MakeHuman clothes (textured); the rest wear the original palette-coloured garments
  if (suits.length && Math.random() < 0.75) {
    const pieces = [pick(suits), 'mh_brows', 'mh_lashes'];
    if (shoes.length) pieces.push(pick(shoes));
    if (hairs.length) pieces.push(pick(hairs));
    return { base, pieces, colors: { HAIR: hairCol(isOld) }, regions: {}, rawSkin: true };
  }
  const top = pick(['top_tee', 'top_tee', 'top_long', 'top_jacket']);
  const bottom = female
    ? pick(['bottom_pants', 'bottom_skirt', 'bottom_pants', 'bottom_shorts'])
    : pick(['bottom_pants', 'bottom_pants', 'bottom_shorts']);
  const hair = hairs.length ? pick(hairs) : female ? pick(['hair_long', 'hair_bun', 'hair_short']) : pick(['hair_short', 'hair_short', null]);
  const pieces = [top, bottom, 'shoes', 'mh_brows', 'mh_lashes'];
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
      HAIR: hairCol(old),
      TRIM: '#9aa0a8',
      DARK: '#15161a',
    },
    rm: { ACCENT: [0.8, 0], TRIM: [0.4, 0.6] }, // jackets are fabric, not metal
    rawSkin: true,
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

/**
 * The playable streetwear pair of the W 125th St slice (street.html), after the ABADDON character turnaround: black
 * open jacket over a tee, black cargo joggers, high-tops, fingerless gloves; white accents for him, purple for her.
 * Clothes and hair are the `street_outfit` and `street_hair` pieces of the street_male / street_female bases.
 */
export function streetLook(female: boolean): Look {
  return {
    base: female ? 'street_female' : 'street_male',
    pieces: ['street_outfit', 'street_hair', 'mh_brows', 'mh_lashes'],
    colors: {
      SKIN: female ? '#6b4330' : '#5b3a29',
      SUIT: '#141418', // jacket, backpack
      ARMOR: '#b9bdc5', // zipper, buckle, earrings
      ACCENT: female ? '#6c2ee0' : '#7438e0', // purple trim and the ABADDON mark
      TRIM: '#e8e8eb', // white panels, stripes, laces, midsoles
      GLOW: '#7438e0',
      CLOTH: female ? '#121215' : '#e2e2e4', // tee: black crop top / white tee
      CLOTH2: '#17171b', // cargo pants
      LEATHER: '#111113', // sneaker uppers, gloves, belt
      HAIR: '#0d0a08',
      DARK: '#0b0b0d', // ribbing, outsoles
    },
    rm: { SUIT: [0.78, 0], ARMOR: [0.3, 0.9], ACCENT: [0.7, 0], TRIM: [0.72, 0], CLOTH: [0.88, 0], CLOTH2: [0.84, 0], LEATHER: [0.5, 0.05], HAIR: [0.62, 0], DARK: [0.82, 0] },
    rawSkin: true,
    // body faces at the borders of the clothes take the clothes' colours, so no skin shows through at joints
    regions: female ? { pelvis: 7, upperarm: 4, forearm: 1, thigh: 7, shin: 7, foot: 8 } : { torso: 6, pelvis: 7, upperarm: 1, forearm: 1, thigh: 7, shin: 7, foot: 8 },
  };
}

/**
 * The two characters of the ABADDON character sheet (reference/concepts/target-character-duo.png), built by
 * tools/characters/duo.py: every garment and the hair carry their own base colour / ORM / normal maps, and the skin
 * texture has the face painted from the drawing, so nothing here is tinted. A fixed design, like the faction armour.
 */
export function duoLook(female: boolean): Look {
  const p = ['duo_tee', 'duo_jacket', 'duo_pants', 'duo_shoes', 'duo_gloves', 'duo_backpack', 'duo_acc', 'duo_hair', 'mh_lashes'];
  return {
    base: female ? 'duo_female' : 'duo_male',
    pieces: p,
    colors: { SKIN: female ? '#6b4330' : '#5b3a29' },
    // Slightly softer skin highlights on the reference woman, while retaining the authored complexion.
    ...(female ? { rm: { SKIN: [0.64, 0] as [number, number] } } : {}),
    rawSkin: true,
    // the body under the clothes is hidden by the garments' cover bits; borders keep the skin texture
    regions: {},
  };
}
