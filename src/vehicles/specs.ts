// Drivable vehicle specifications (docs/vehicles/VEHICLE_SYSTEM_DESIGN.md §3). Figures are plausible for the class
// (a mid-size front-wheel-drive four-door sedan), not any manufacturer's published data.
import type { VehicleSpec } from './sim';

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
  kinds: ['sedan', 'taxi'],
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

export const DRIVABLE: Record<string, DriveSpec> = { sedan: SEDAN, taxi: SEDAN };
