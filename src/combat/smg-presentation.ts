// K-7 camera/weapon presentation only. The authority decides ammunition, spread and hits.
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const segment = (t: number, a: number, b: number) => ease((t - a) / (b - a));

/** Pressure builds over a burst and fades smoothly after release; no frame-rate-dependent counter. */
export function smgPressure(pressure: number, dt: number) {
  return Math.max(0, Math.min(1, pressure)) * Math.exp(-Math.max(0, Number.isFinite(dt) ? dt : 0) * 2.5);
}
export function smgShotPressure(pressure: number) { return Math.min(1, Math.max(0, pressure) + 0.19); }
/** Small per-shot movement which gets livelier over a burst, with alternating lateral impulses. */
export function smgRecoil(pressure: number, aimed: boolean, shot: number) {
  const p = clamp01(pressure), scale = aimed ? 0.65 : 1;
  return { pitch: (0.004 + 0.004 * p) * scale, yaw: (shot % 2 ? 1 : -1) * (0.001 + 0.0025 * p) * scale };
}
/** The K-7's straight magazine drops, disappears at the belt, then returns to the well. */
export function smgMagazine(progress: number) {
  const u = clamp01(progress);
  if (u < 0.1) return { visible: true, down: 0, side: 0 };
  if (u < 0.38) {
    const v = segment(u, 0.1, 0.38);
    return { visible: v < 0.96, down: v * 0.25, side: v * 0.02 };
  }
  if (u < 0.49) return { visible: false, down: 0, side: 0 };
  const v = 1 - segment(u, 0.49, 0.76);
  return { visible: true, down: v * 0.25, side: v * 0.02 };
}
