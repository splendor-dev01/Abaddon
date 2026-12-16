// R-16 presentation only: authoritative rate, ammunition, spread and hits are unchanged.
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const segment = (t: number, a: number, b: number) => ease((t - a) / (b - a));
export function riflePressure(p: number, dt: number) {
  return clamp01(p) * Math.exp(-Math.max(0, Number.isFinite(dt) ? dt : 0) * 2.9);
}
export function rifleShotPressure(p: number) { return clamp01(p + 0.23); }
export function rifleRecoil(pressure: number, aimed: boolean, shot: number) {
  const p = clamp01(pressure), scale = aimed ? 0.62 : 1;
  return { pitch: (0.006 + p * 0.005) * scale, yaw: (shot % 2 ? 1 : -1) * (0.0009 + p * 0.002) * scale };
}
export function rifleMagazine(progress: number) {
  const u = clamp01(progress);
  if (u < 0.12) return { visible: true, down: 0, side: 0 };
  if (u < 0.37) { const v = segment(u, 0.12, 0.37); return { visible: v < 0.97, down: 0.22 * v, side: 0.035 * v }; }
  if (u < 0.5) return { visible: false, down: 0, side: 0 };
  const v = 1 - segment(u, 0.5, 0.77);
  return { visible: true, down: 0.22 * v, side: 0.035 * v };
}
