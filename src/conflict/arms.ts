// ABADDON weapons and armour: the numbers. Shared by the authority (src/conflict/rules.ts), which decides every shot,
// hit, ammunition count and armour wear, and by the game, which draws, animates and plays them. No DOM, no three.js.
//
// Damage model, decided by the authority on every shot:
//   1. the shot is legal: the weapon is in hand, not reloading or being drawn, has a round, and the fire rate allows it;
//   2. it can reach: the target is within the weapon's maximum range, in the line of fire (no building between) and
//      inside the weapon's aim cone around the shooter's facing;
//   3. it lands: a hit chance from the weapon's spread at that distance (worse moving, better aimed), rolled by the
//      authority; a shotgun rolls each pellet;
//   4. where: head, torso, arms, legs or feet, weighted (aimed marksman shots find the head more often);
//   5. how much: the weapon's damage with its range falloff, times the zone's multiplier;
//   6. armour on that zone takes its share (its protection), losing durability by what it stopped; worn-out armour
//      stops nothing. No armour stops everything: the best plate takes 60% at most, and head shots stay deadly.

export type WClass = 'melee' | 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'sniper' | 'launcher';
export type Slot = 0 | 1 | 2; // melee, sidearm, primary
export type Weapon = {
  id: string;
  name: string;
  cls: WClass;
  slot: Slot;
  /** damage per bullet (per pellet for a shotgun) at close range; melee: per blow */
  dmg: number;
  pellets: number;
  /** full damage up to `near` m, falling linearly to `minF` of it at `range` m; nothing past `range` */
  near: number;
  range: number;
  minF: number;
  /** seconds between shots (or blows) */
  rate: number;
  auto: boolean;
  /** magazine size and the reserve a full loadout carries (melee: 0) */
  mag: number;
  reserve: number;
  /** seconds for a full reload; a shotgun loads `perShell` seconds a shell */
  reload: number;
  perShell?: number;
  /** spread (radians, standing still, hip fire): the chance to hit falls with spread * distance */
  spread: number;
  /** extra spread while moving, multiplier when aiming */
  moveSpread: number;
  aimMul: number;
  /** camera kick per shot (radians) and how fast the aim recovers */
  recoil: number;
  /** half-angle of the aim cone (cos), how much the user's facing may differ from the target's direction */
  cone: number;
  /** seconds to draw or put away */
  draw: number;
  /** movement speed multiplier while it is in hand */
  move: number;
  /** extra head-shot weight when aimed (marksman rifles) */
  headAim: number;
  /** kilograms */
  kg: number;
  /** price at an armory (in-game credits); 0: standard issue */
  price: number;
  /** what the player reads in the loadout */
  blurb: string;
};

export const WEAPONS: Record<string, Weapon> = {
  knife: {
    id: 'knife', name: 'KX-7 combat knife', cls: 'melee', slot: 0, dmg: 26, pellets: 1, near: 2.2, range: 2.2, minF: 1,
    rate: 0.42, auto: false, mag: 0, reserve: 0, reload: 0, spread: 0, moveSpread: 0, aimMul: 1, recoil: 0, cone: 0.35,
    draw: 0.25, move: 1, headAim: 0, kg: 0.3, price: 0, blurb: 'Fast, quiet, close. Three quick cuts down an unarmoured fighter.',
  },
  bat: {
    id: 'bat', name: 'Riot baton', cls: 'melee', slot: 0, dmg: 34, pellets: 1, near: 2.7, range: 2.7, minF: 1,
    rate: 0.78, auto: false, mag: 0, reserve: 0, reload: 0, spread: 0, moveSpread: 0, aimMul: 1, recoil: 0, cone: 0.3,
    draw: 0.35, move: 0.98, headAim: 0, kg: 1.1, price: 0, blurb: 'Long reach, heavy blows, slow recovery.',
  },
  pistol: {
    id: 'pistol', name: 'P-9 service pistol', cls: 'pistol', slot: 1, dmg: 19, pellets: 1, near: 14, range: 45, minF: 0.55,
    rate: 0.2, auto: false, mag: 15, reserve: 60, reload: 1.45, spread: 0.018, moveSpread: 0.02, aimMul: 0.5, recoil: 0.035,
    cone: 0.93, draw: 0.32, move: 1, headAim: 0.05, kg: 0.9, price: 0,
    blurb: 'Reliable sidearm. Quick to draw and reload, accurate at short range.',
  },
  smg: {
    id: 'smg', name: 'K-7 compact SMG', cls: 'smg', slot: 2, dmg: 13, pellets: 1, near: 12, range: 40, minF: 0.45,
    rate: 0.07, auto: true, mag: 32, reserve: 128, reload: 1.9, spread: 0.04, moveSpread: 0.015, aimMul: 0.7, recoil: 0.022,
    cone: 0.92, draw: 0.45, move: 0.97, headAim: 0, kg: 2.6, price: 0,
    blurb: 'Very high rate of fire. Deadly up close, loose past 20 m. Steady on the move.',
  },
  rifle: {
    id: 'rifle', name: 'R-16 assault rifle', cls: 'rifle', slot: 2, dmg: 19, pellets: 1, near: 30, range: 95, minF: 0.6,
    rate: 0.105, auto: true, mag: 30, reserve: 120, reload: 2.35, spread: 0.012, moveSpread: 0.04, aimMul: 0.3, recoil: 0.03,
    cone: 0.95, draw: 0.6, move: 0.93, headAim: 0.08, kg: 3.6, price: 0,
    blurb: 'All-rounder. Accurate in controlled bursts, especially aimed and standing.',
  },
  shotgun: {
    id: 'shotgun', name: 'S-12 pump shotgun', cls: 'shotgun', slot: 2, dmg: 11, pellets: 9, near: 6, range: 26, minF: 0.15,
    rate: 0.85, auto: false, mag: 7, reserve: 35, reload: 0, perShell: 0.52, spread: 0.075, moveSpread: 0.01, aimMul: 0.85,
    recoil: 0.09, cone: 0.88, draw: 0.6, move: 0.94, headAim: 0, kg: 3.4, price: 0,
    blurb: 'Nine pellets a shell. Devastating within 8 m, nearly useless past 20. Loads shell by shell.',
  },
  sniper: {
    id: 'sniper', name: 'L-50 marksman rifle', cls: 'sniper', slot: 2, dmg: 78, pellets: 1, near: 120, range: 220, minF: 0.8,
    rate: 1.35, auto: false, mag: 5, reserve: 25, reload: 3.1, spread: 0.06, moveSpread: 0.12, aimMul: 0.035, recoil: 0.12,
    cone: 0.985, draw: 0.9, move: 0.86, headAim: 0.3, kg: 6.2, price: 0,
    blurb: 'One heavy round, bolt action. Hip fire is wild; aimed and still, it reaches across Midtown.',
  },
};
// N7: the heavy weapon. Explosive, so its damage is the blast's (havoc.ts), not a bullet's: dmg 0 here. Bought once at
// a gun store (stores.ts), then it can go in the primary slot.
WEAPONS.gl = {
  id: 'gl', name: 'GL-40 grenade launcher', cls: 'launcher', slot: 2, dmg: 0, pellets: 1, near: 0, range: 95, minF: 1,
  rate: 1.1, auto: false, mag: 1, reserve: 5, reload: 2.4, spread: 0.02, moveSpread: 0.03, aimMul: 0.6, recoil: 0.16,
  cone: 0.9, draw: 0.9, move: 0.88, headAim: 0, kg: 3.2, price: 2500,
  blurb: 'Single-shot 40 mm launcher. The round bursts on impact: everything within 7 m is hurt, storefronts catch fire. Firing one in the city brings the police.',
};
// W5: the rest of the heavy arsenal, bought once at a gun store like the launcher.
WEAPONS.rpg = {
  id: 'rpg', name: 'RK-9 rocket launcher', cls: 'launcher', slot: 2, dmg: 0, pellets: 1, near: 0, range: 150, minF: 1,
  rate: 1.6, auto: false, mag: 1, reserve: 4, reload: 3.4, spread: 0.015, moveSpread: 0.03, aimMul: 0.6, recoil: 0.22,
  cone: 0.9, draw: 1.1, move: 0.84, headAim: 0, kg: 7, price: 6500,
  blurb: 'Shoulder-fired rocket. Flies straight and fast; the warhead wrecks cars, guts storefronts and hurts everyone within 10 m. Mind the back-blast.',
};
WEAPONS.lmg = {
  id: 'lmg', name: 'HX-60 machine gun', cls: 'rifle', slot: 2, dmg: 21, pellets: 1, near: 35, range: 110, minF: 0.6,
  rate: 0.075, auto: true, mag: 100, reserve: 200, reload: 4.6, spread: 0.03, moveSpread: 0.08, aimMul: 0.4, recoil: 0.026,
  cone: 0.93, draw: 1.0, move: 0.84, headAim: 0, kg: 9, price: 4200,
  blurb: 'Belt-fed, a hundred rounds a box. Holds a street on its own; heavy to carry and slow to reload.',
};
export const WEAPON_IDS = Object.keys(WEAPONS);
export const PRIMARIES = WEAPON_IDS.filter((k) => WEAPONS[k].slot === 2);
export const SIDEARMS = WEAPON_IDS.filter((k) => WEAPONS[k].slot === 1);
export const MELEE = WEAPON_IDS.filter((k) => WEAPONS[k].slot === 0);

/* ---------------------------------------------------------------- armour */
export type Zone = 'head' | 'torso' | 'arms' | 'legs' | 'feet';
export const ZONES: Zone[] = ['head', 'torso', 'arms', 'legs', 'feet'];
/** how often each zone is hit (a person's silhouette), and damage multipliers */
export const ZONE_W: Record<Zone, number> = { head: 0.1, torso: 0.48, arms: 0.16, legs: 0.2, feet: 0.06 };
export const ZONE_MUL: Record<Zone, number> = { head: 1.9, torso: 1, arms: 0.75, legs: 0.8, feet: 0.6 };

export type ASlot = 'head' | 'vest' | 'suit' | 'hands' | 'legs' | 'feet';
export const ASLOTS: ASlot[] = ['head', 'vest', 'suit', 'hands', 'legs', 'feet'];
export type Armor = {
  id: string;
  name: string;
  slot: ASlot;
  /** share of damage it takes on each zone it covers */
  prot: Partial<Record<Zone, number>>;
  /** durability points: what it stops is taken from these; at 0 it stops nothing */
  dur: number;
  kg: number;
  /** the character piece it shows (a node in the character models) */
  piece: string;
  blurb: string;
};
export const ARMORS: Record<string, Armor> = {
  helmet_l: { id: 'helmet_l', name: 'Patrol helmet', slot: 'head', prot: { head: 0.3 }, dur: 70, kg: 0.9, piece: 'ar_helmet_l', blurb: 'Light bump shell. Takes the edge off a head hit.' },
  helmet_h: { id: 'helmet_h', name: 'Ballistic helmet', slot: 'head', prot: { head: 0.5 }, dur: 120, kg: 1.6, piece: 'ar_helmet_h', blurb: 'Aramid shell with ear guards and a rail. Stops half a head hit.' },
  vest_l: { id: 'vest_l', name: 'Soft body armour', slot: 'vest', prot: { torso: 0.35 }, dur: 140, kg: 2.8, piece: 'ar_vest_l', blurb: 'Concealable soft panels. Light, quiet, moderate protection.' },
  vest_h: { id: 'vest_h', name: 'Plate carrier', slot: 'vest', prot: { torso: 0.6 }, dur: 240, kg: 7.5, piece: 'ar_vest_h', blurb: 'Rifle plates front and back, magazine pouches. Heavy.' },
  suit: { id: 'suit', name: 'Armoured tactical suit', slot: 'suit', prot: { torso: 0.12, arms: 0.3, legs: 0.15 }, dur: 160, kg: 2.4, piece: 'ar_suit', blurb: 'Padded combat shirt and sleeves with arm plates.' },
  gloves: { id: 'gloves', name: 'Hard-knuckle gloves', slot: 'hands', prot: { arms: 0.12 }, dur: 60, kg: 0.3, piece: 'ar_gloves', blurb: 'Knuckle and back-of-hand guards. Harder punches land softer.' },
  legs: { id: 'legs', name: 'Knee and thigh guards', slot: 'legs', prot: { legs: 0.35 }, dur: 120, kg: 2.2, piece: 'ar_legs', blurb: 'Thigh plates and hard knee caps.' },
  boots: { id: 'boots', name: 'Combat boots', slot: 'feet', prot: { feet: 0.4, legs: 0.05 }, dur: 90, kg: 1.4, piece: 'ar_boots', blurb: 'Steel toe, ankle support.' },
};
export const ARMOR_IDS = Object.keys(ARMORS);
/** How much protection from all pieces stacks on one zone (several pieces can cover a zone). Never more than this. */
export const MAX_PROT = 0.7;

/* ---------------------------------------------------------------- loadout */
export type Loadout = { w: [string, string, string]; a: string[] };
export const DEFAULT_LOADOUT: Record<'h' | 'v', Loadout> = {
  h: { w: ['bat', 'pistol', 'rifle'], a: ['helmet_l', 'vest_l', 'gloves', 'boots'] },
  v: { w: ['knife', 'pistol', 'smg'], a: ['vest_l', 'gloves', 'boots'] },
};
/** Fists are always there: slot index -1 in the game, no item. */
export const FISTS = 'fists';

export function cleanLoadout(l: any, side: 'h' | 'v'): Loadout {
  const d = DEFAULT_LOADOUT[side];
  const pick = (v: any, slot: Slot, def: string) => (typeof v === 'string' && WEAPONS[v] && WEAPONS[v].slot === slot ? v : def);
  const w: [string, string, string] = [
    pick(l && l.w && l.w[0], 0, d.w[0]),
    pick(l && l.w && l.w[1], 1, d.w[1]),
    pick(l && l.w && l.w[2], 2, d.w[2]),
  ];
  const a: string[] = [];
  const used = new Set<ASlot>();
  for (const id of Array.isArray(l && l.a) ? l.a.slice(0, 8) : d.a) {
    const ar = typeof id === 'string' ? ARMORS[id] : null;
    if (!ar || used.has(ar.slot)) continue;
    used.add(ar.slot);
    a.push(id);
  }
  return { w, a };
}
/** Total carried weight (kg). */
export function loadKg(l: Loadout) {
  let kg = 0;
  for (const id of l.w) kg += WEAPONS[id] ? WEAPONS[id].kg : 0;
  for (const id of l.a) kg += ARMORS[id] ? ARMORS[id].kg : 0;
  return kg;
}
/**
 * Movement from what is carried: up to 6 kg costs nothing, every kilogram after that 1.6% of speed, never below 78%.
 * Sprint stamina drains faster the same way (the game) and the dodge-roll recovery gets longer.
 */
export function speedFactor(kg: number) {
  return Math.max(0.78, 1 - Math.max(0, kg - 6) * 0.016);
}

/* ---------------------------------------------------------------- shots */
/** Damage factor at a distance (1 near, falling to minF at range, 0 beyond). */
export function falloff(w: Weapon, d: number) {
  if (d > w.range) return 0;
  if (d <= w.near) return 1;
  return 1 - (1 - w.minF) * ((d - w.near) / Math.max(0.01, w.range - w.near));
}
/** Spread in radians for a shot: hip or aimed, standing or moving. */
export function spreadOf(w: Weapon, aimed: boolean, moving: boolean) {
  return (w.spread + (moving ? w.moveSpread : 0)) * (aimed ? w.aimMul : 1);
}
/** Chance that one bullet (pellet) hits a person-sized target (0.45 m half-width) at distance d. */
export function hitChance(w: Weapon, d: number, aimed: boolean, moving: boolean) {
  if (d > w.range) return 0;
  const s = spreadOf(w, aimed, moving);
  const miss = s * Math.max(1, d); // half-width of the cone at that distance
  return Math.max(0.04, Math.min(0.97, 0.45 / (0.45 + miss * 1.15)));
}
/** Pick a hit zone with the weights (rnd in 0..1). */
export function pickZone(rnd: number, headBonus = 0): Zone {
  const w = { ...ZONE_W, head: ZONE_W.head + headBonus };
  const tot = ZONES.reduce((s, z) => s + w[z], 0);
  let r = rnd * tot;
  for (const z of ZONES) {
    r -= w[z];
    if (r <= 0) return z;
  }
  return 'torso';
}
/**
 * Armour on a zone takes its share of a blow. `worn` maps armour id -> durability left; it is changed in place.
 * Returns the damage that gets through.
 */
export function absorb(worn: Record<string, number>, zone: Zone, dmg: number): { through: number; stopped: number; broke: string[] } {
  let prot = 0;
  const on: string[] = [];
  for (const [id, dur] of Object.entries(worn)) {
    const a = ARMORS[id];
    if (!a || dur <= 0 || !a.prot[zone]) continue;
    prot += a.prot[zone]!;
    on.push(id);
  }
  prot = Math.min(MAX_PROT, prot);
  if (!on.length || prot <= 0) return { through: dmg, stopped: 0, broke: [] };
  let stopped = dmg * prot;
  // the pieces share the work by their own protection; each can stop no more than it has left
  const broke: string[] = [];
  let took = 0;
  const tot = on.reduce((s, id) => s + ARMORS[id].prot[zone]!, 0);
  for (const id of on) {
    const share = (stopped * ARMORS[id].prot[zone]!) / tot;
    const t = Math.min(worn[id], share);
    worn[id] -= t;
    took += t;
    if (worn[id] <= 0.01) {
      worn[id] = 0;
      broke.push(id);
    }
  }
  stopped = took;
  return { through: dmg - stopped, stopped, broke };
}

/* ---------------------------------------------------------------- places */
/**
 * Armories: where loadouts can be changed and ammunition and armour restocked at any time (players can also change
 * their loadout for a short while after they enter or come back into the city). The two faction bases come from the
 * authority; these are the neutral supply depots, at real Midtown addresses (game frame of nyc-midtown.json).
 */
export const DEPOTS = [
  // corners from the district's street grid (nyc-midtown.json: avenue lines, and streets 42 and 47 with the uniform
  // block spacing between them), 11 m into the corner, on the sidewalk outside the building footprints
  { id: 'depot_hk', name: 'Supply depot, 10th Ave & W 46th St', x: -1416.1, z: 2140.8 },
  { id: 'depot_mh', name: 'Supply depot, Madison Ave & E 45th St', x: -94.4, z: 2967.7 },
];
export const ARMORY_R = 22;
/** Seconds after entering or coming back into the city during which the loadout can be changed anywhere. */
export const LOADOUT_WINDOW = 30;
