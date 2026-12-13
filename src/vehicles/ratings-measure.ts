// How the showroom numbers are measured: each class driven through the same simulation the game drives
// (src/vehicles/sim.ts, fixed 120 Hz steps), on dry asphalt, undamaged. Nothing here is typed in by hand.
import { STEP, forwardSpeed, newState, step, type VehicleSpec } from './sim.ts';

export type Measured = { topKmh: number; t100: number; stop100: number; latG: number };

const run = (spec: VehicleSpec, secs: number, inp: (s: ReturnType<typeof newState>, t: number) => any, until?: (s: any, t: number) => boolean) => {
  const s = newState(spec, 0, 0, 0);
  let t = 0;
  for (; t < secs; t += STEP) {
    step(spec, s, inp(s, t), STEP);
    if (until && until(s, t)) break;
  }
  return { s, t };
};

export function measure(spec: VehicleSpec): Measured {
  // top speed: full throttle on a long straight until it stops gaining (90 s cap)
  let top = 0;
  {
    const s = newState(spec, 0, 0, 0);
    let last = 0;
    for (let t = 0; t < 90; t += STEP) {
      step(spec, s, { throttle: 1, brake: 0, steer: 0, handbrake: false }, STEP);
      const v = forwardSpeed(s);
      if (v > top) top = v;
      if (t > 10 && Math.abs(t % 5) < STEP) {
        if (top - last < 0.05) break;
        last = top;
      }
    }
  }
  // 0-100 km/h
  const a = run(spec, 60, () => ({ throttle: 1, brake: 0, steer: 0, handbrake: false }), (s) => forwardSpeed(s) >= 100 / 3.6);
  const t100 = forwardSpeed(a.s) >= 100 / 3.6 - 0.01 ? a.t : NaN;
  // 100-0 km/h: get to 100, then full brakes; distance from the moment the brakes go on
  let stop100 = NaN;
  {
    const s = newState(spec, 0, 0, 0);
    s.vz = 100 / 3.6;
    const z0 = s.z;
    for (let t = 0; t < 20; t += STEP) {
      step(spec, s, { throttle: 0, brake: 1, steer: 0, handbrake: false }, STEP);
      if (forwardSpeed(s) <= 0.05) {
        stop100 = Math.hypot(s.x, s.z - z0);
        break;
      }
    }
  }
  // cornering: the highest speed it holds on a 40 m radius circle (steer to the path, throttle to hold speed)
  let latG = 0;
  for (let v = 8; v < 30; v += 0.25) {
    const s = newState(spec, 0, 0, 0);
    s.vz = v;
    const R = 40;
    let ok = true;
    let err = 0,
      n = 0,
      I = 0;
    for (let t = 0; t < 10; t += STEP) {
      // yaw rate wanted v/R: steering from the kinematic angle, corrected by the yaw-rate error
      const u = Math.max(1, forwardSpeed(s));
      // a PI driver: the kinematic angle plus the yaw-rate error and its integral (so understeer is steered out)
      I += (u / R - s.r) * STEP;
      const want = Math.atan(spec.wheelbase / R) + (u / R - s.r) * 0.4 + I * 1.5;
      const thr = u < v ? Math.min(1, (v - u) * 0.8) : 0;
      step(spec, s, { throttle: thr, brake: 0, steer: Math.max(-1, Math.min(1, want / spec.maxSteer)), handbrake: false }, STEP);
      if (u < v - 2) {
        ok = false;
        break;
      }
      // settled over the last 4 s: following the circle (yaw rate within 6% of v/R) (the tyres holding it there)
      if (t > 6) {
        err += Math.abs(s.r - u / R) / (u / R);
        n++;
      }
    }
    if (!ok || err / Math.max(1, n) > 0.06) break;
    latG = (v * v) / R / 9.81;
  }
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return { topKmh: Math.round(top * 3.6), t100: r1(t100), stop100: r1(stop100), latG: Math.round(latG * 100) / 100 };
}

export function measureAll(classes: Record<string, VehicleSpec>) {
  const out: Record<string, Measured> = {};
  for (const [k, sp] of Object.entries(classes)) out[k] = measure(sp);
  return out;
}
