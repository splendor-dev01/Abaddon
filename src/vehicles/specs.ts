// Drivable vehicle specifications (docs/vehicles/VEHICLE_SYSTEM_DESIGN.md §3). Figures are plausible for each class,
// not any manufacturer's published data. Each class has its own model (tools/vehicles/build_car.py CAR_CLASS=...).
// The server's speed check (src/conflict/rules.ts) reads VEH_VMAX below, so a class can't claim another's top speed.
import type { VehicleSpec } from './sim.ts';

export type DriveSpec = VehicleSpec & {
  /** Model file under public/assets/vehicles/. */
  model: string;
  /** Front axle position along the model's +Z (m); the centre of mass sits cgFront behind it. */
  axleF: number;
  /** Parked kinds (src/world/parked.ts) this model stands in for, and their paint. */
  kinds: string[];
};

export const SEDAN: DriveSpec = {
  id: 'sedan',
  name: 'Meridian sedan',
  cls: 'sedan',
  model: 'sedan.glb',
  kinds: ['sedan'],
  mass: 1490,
  L: 4.75,
  W: 1.82,
  H: 1.44,
  wheelbase: 2.8,
  track: 1.58,
  axleF: 1.42,
  cgFront: 1.18, // 58 % of the weight on the front axle, as in a front-drive sedan
  cgH: 0.52,
  wheelR: 0.33,
  drive: 'fwd',
  torque: 290,
  peakRpm: 4300,
  redline: 6600,
  idle: 800,
  gears: [3.55, 2.05, 1.4, 1.06, 0.84, 0.69],
  final: 3.65,
  reverse: 3.3,
  mu: 1.02,
  muSlide: 0.78,
  stiff: 10,
  brake: 0.98,
  brakeFront: 0.68,
  maxSteer: 0.6,
  steerRate: 2.4,
  dragK: 0.52,
  roll: 0.013,
  rollK: 0.0075,
  pitchK: 0.006,
  ride: 1.5,
  vmax: 64,
};


const make = (base: DriveSpec, o: Partial<DriveSpec>): DriveSpec => ({ ...base, ...o });

/** A small front-drive hatchback: light, short, nimble, modest power. */
export const COMPACT: DriveSpec = make(SEDAN, {
  id: 'compact', name: 'Kestrel hatchback', cls: 'compact', model: 'compact.glb', kinds: ['sedan'],
  mass: 1180, L: 4.1, W: 1.76, H: 1.47, wheelbase: 2.55, track: 1.52, axleF: 1.28, cgFront: 0.97, cgH: 0.53, wheelR: 0.31,
  drive: 'fwd', torque: 205, peakRpm: 4000, redline: 6500, gears: [3.6, 2.1, 1.4, 1.03, 0.8, 0.66], final: 4.0,
  mu: 0.98, muSlide: 0.8, stiff: 10.5, brake: 0.95, maxSteer: 0.63, steerRate: 2.7, dragK: 0.45, rollK: 0.008, ride: 1.6, vmax: 58,
});
/** A tall all-wheel-drive SUV: heavy, high centre of mass, leans and understeers, pulls well off the line. */
export const SUV: DriveSpec = make(SEDAN, {
  id: 'suv', name: 'Ridgeline SUV', cls: 'suv', model: 'suv.glb', kinds: ['suv'],
  mass: 2050, L: 4.72, W: 1.92, H: 1.8, wheelbase: 2.83, track: 1.65, axleF: 1.4, cgFront: 1.3, cgH: 0.72, wheelR: 0.37,
  drive: 'awd', torque: 430, peakRpm: 4000, redline: 6000, gears: [4.0, 2.4, 1.6, 1.2, 1.0, 0.8], final: 3.3, reverse: 3.6,
  mu: 0.95, muSlide: 0.76, stiff: 8.5, brake: 0.9, maxSteer: 0.56, steerRate: 2.0, dragK: 0.92, rollK: 0.012, pitchK: 0.008, ride: 1.3, vmax: 60,
});
/** A rear-drive sports coupe: low, stiff, sticky tyres, quick steering, a lot of power. */
export const SPORTS: DriveSpec = make(SEDAN, {
  id: 'sports', name: 'Vanta coupe', cls: 'sports', model: 'sports.glb', kinds: ['sedan'],
  mass: 1420, L: 4.45, W: 1.9, H: 1.24, wheelbase: 2.62, track: 1.62, axleF: 1.3, cgFront: 1.36, cgH: 0.44, wheelR: 0.34,
  drive: 'rwd', torque: 530, peakRpm: 5500, redline: 7800, gears: [3.3, 2.2, 1.6, 1.25, 1.0, 0.82], final: 3.5,
  mu: 1.15, muSlide: 0.8, stiff: 12, brake: 1.08, brakeFront: 0.64, maxSteer: 0.58, steerRate: 3.0, dragK: 0.5,
  rollK: 0.005, pitchK: 0.004, ride: 1.9, vmax: 86,
});
/** A big rear-drive muscle coupe: huge torque, softer tyres, steps out under power. */
export const MUSCLE: DriveSpec = make(SEDAN, {
  id: 'muscle', name: 'Brawler coupe', cls: 'muscle', model: 'muscle.glb', kinds: ['sedan'],
  mass: 1720, L: 4.92, W: 1.93, H: 1.32, wheelbase: 2.92, track: 1.62, axleF: 1.5, cgFront: 1.37, cgH: 0.5, wheelR: 0.35,
  drive: 'rwd', torque: 640, peakRpm: 4400, redline: 6400, gears: [2.9, 1.9, 1.35, 1.0, 0.8, 0.63], final: 3.4,
  mu: 0.98, muSlide: 0.66, stiff: 9, brake: 0.92, maxSteer: 0.56, steerRate: 2.3, dragK: 0.56, rollK: 0.009, ride: 1.45, vmax: 80,
});
/** A rear-drive passenger van: long, tall and heavy, slow to turn and to stop. */
export const VAN: DriveSpec = make(SEDAN, {
  id: 'van', name: 'Porter van', cls: 'van', model: 'van.glb', kinds: ['van'],
  mass: 2350, L: 5.25, W: 2.0, H: 2.13, wheelbase: 3.35, track: 1.72, axleF: 1.75, cgFront: 1.55, cgH: 0.85, wheelR: 0.35,
  drive: 'rwd', torque: 380, peakRpm: 3600, redline: 5500, gears: [4.4, 2.6, 1.6, 1.15, 0.9, 0.75], final: 3.7, reverse: 4.0,
  mu: 0.9, muSlide: 0.75, stiff: 8, brake: 0.85, brakeFront: 0.7, maxSteer: 0.58, steerRate: 1.9, dragK: 1.3,
  rollK: 0.014, pitchK: 0.009, ride: 1.25, vmax: 50,
});
/** The sedan as a taxi (same car, roof sign, yellow). */
export const TAXI: DriveSpec = make(SEDAN, { id: 'taxi', name: 'Meridian taxi', cls: 'sedan', model: 'taxi.glb', kinds: ['taxi'] });
/** The police interceptor: the sedan with a stronger engine, brakes and tyres, and a firmer chassis. */
export const POLICE: DriveSpec = make(SEDAN, {
  id: 'police', name: 'Meridian interceptor', cls: 'police', model: 'police.glb', kinds: [],
  mass: 1640, torque: 410, peakRpm: 4800, mu: 1.07, brake: 1.03, rollK: 0.0065, ride: 1.65, stiff: 10.8, vmax: 70,
});

/** Every class by id. */
export const CLASSES: Record<string, DriveSpec> = { sedan: SEDAN, compact: COMPACT, suv: SUV, sports: SPORTS, muscle: MUSCLE, van: VAN, taxi: TAXI, police: POLICE };
/** Parked kinds a player can get into (src/world/parked.ts), with the class each one is (sedan slots vary by slot). */
export const DRIVABLE: Record<string, DriveSpec> = { sedan: SEDAN, taxi: TAXI, suv: SUV, van: VAN };
/** A parked sedan-shaped slot is one of these, picked from where it stands (the same for every player). */
const SEDAN_MIX: [DriveSpec, number][] = [[SEDAN, 0.5], [COMPACT, 0.25], [SPORTS, 0.12], [MUSCLE, 0.13]];
/** Police cars park by the Midtown North precinct (rules.ts PRECINCT: W 54th St & 8th Ave). */
const PRECINCT_AT = { x: -633, z: 1846.7, r: 140 };
export function classForSlot(kind: string, x: number, z: number): DriveSpec | null {
  if (kind !== 'sedan') return DRIVABLE[kind] || null;
  let h = (Math.imul(Math.round(x * 2) | 0, 73856093) ^ Math.imul(Math.round(z * 2) | 0, 19349663)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0;
  h = ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  if (Math.hypot(x - PRECINCT_AT.x, z - PRECINCT_AT.z) < PRECINCT_AT.r && h < 0.4) return POLICE;
  for (const [sp, w] of SEDAN_MIX) if ((h -= w) < 0) return sp;
  return SEDAN;
}
/** Server-side top speed per class (m/s), with margin. */
export const VEH_VMAX: Record<string, number> = Object.fromEntries(Object.entries(CLASSES).map(([k, v]) => [k, v.vmax]));


/* ---------------------------------------------------------------- V3: security tiers of parked cars */
/** A parked car's place as a key both sides agree on (half-metre grid). */
export const slotKey = (x: number, z: number) => Math.round(x * 2) + ':' + Math.round(z * 2);
/** Security tier 0..3 of a parked car, from where it stands and its class (the same for every player and the
 * authority): 0 unlocked, 1 basic lock, 2 lock and alarm, 3 immobiliser and loud alarm. Expensive classes sit higher. */
export function tierForSlot(kind: string, x: number, z: number): number {
  const c = classForSlot(kind, x, z);
  if (!c) return -1;
  if (c.id === 'police') return 3;
  let h = (Math.imul(Math.round(x * 2) | 0, 19349663) ^ Math.imul(Math.round(z * 2) | 0, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  const r = h / 4294967296;
  // about half of ordinary cars are left unlocked; fewer SUVs and few sports cars. Unlocked (0) means get in;
  // anything else is locked and cannot be entered (the tier only says how well: a label).
  const open = c.id === 'sports' || c.id === 'muscle' ? 0.22 : c.id === 'suv' ? 0.4 : 0.55;
  if (r < open) return 0;
  const q = (r - open) / (1 - open);
  return q < 0.5 ? 1 : q < 0.85 ? 2 : 3;
}
/** How long breaking in takes at each tier (s, the authority's minimum), and the chance it sets the alarm off. */
export const BREAKIN = { time: [0, 3, 5, 8], alarm: [0, 0.2, 0.45, 0.85], noise: 0.12, range: 4 };
/** Traffic kinds a driver can be pulled out of (buses are not). */
export const JACKABLE: Record<string, string> = { sedan: 'sedan', taxi: 'taxi', suv: 'suv', van: 'van' };
