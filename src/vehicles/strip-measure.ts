// Drag times for The Strip, measured in the driving simulation (see scripts/vehicles/strip-times.ts).
import { STEP, newState, step, type VehicleSpec } from './sim.ts';

/** Every STRIP_DX metres up to STRIP_LEN: the time (s) a class takes from a standstill, flat out. */
export const STRIP_DX = 25;
export const STRIP_LEN = 650;
export type StripCurve = { t: number[] };

export function measureStrip(classes: Record<string, VehicleSpec>) {
  const out: Record<string, StripCurve> = {};
  for (const [k, spec] of Object.entries(classes)) {
    const s = newState(spec, 0, 0, 0);
    const t: number[] = [0];
    let time = 0;
    while (t.length * STRIP_DX <= STRIP_LEN && time < 120) {
      step(spec, s, { throttle: 1, brake: 0, steer: 0, handbrake: false }, STEP);
      time += STEP;
      const d = Math.hypot(s.x, s.z);
      while (d >= t.length * STRIP_DX && t.length * STRIP_DX <= STRIP_LEN) t.push(Math.round(time * 1000) / 1000);
    }
    out[k] = { t };
  }
  return out;
}
