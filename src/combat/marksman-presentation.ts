// L-50 presentation helpers only: the authority decides cadence, ammunition, spread and hits.
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const seg = (t: number, a: number, b: number) => ease((t - a) / (b - a));
/** Lift bolt, pull to the rear, push forward, then rotate closed over a 0.9 second cycle. */
export function marksmanBolt(elapsed: number) {
  const t = clamp01(elapsed / 0.9);
  return { back: seg(t, .16, .46) * (1 - seg(t, .52, .80)), lift: seg(t, .02, .20) * (1 - seg(t, .80, .98)) };
}
/** Magazine withdrawn and replaced in the support hand. */
export function marksmanMagazine(progress: number) {
  const u = clamp01(progress);
  if (u < .12) return { visible: true, down: 0, side: 0 };
  if (u < .39) { const v = seg(u, .12, .39); return { visible: v < .97, down: .24 * v, side: .03 * v }; }
  if (u < .52) return { visible: false, down: 0, side: 0 };
  const v = 1 - seg(u, .52, .76);
  return { visible: true, down: .24 * v, side: .03 * v };
}
