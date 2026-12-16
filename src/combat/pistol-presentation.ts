// P-9 presentation timing. Ammo and shot legality remain with the game authority.
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => { const t = clamp01(n); return t * t * (3 - 2 * t); };
const segment = (t: number, from: number, to: number) => smooth((t - from) / (to - from));

/** Slide is pushed back on the shot, returns quickly, or remains open on the last round.
 * An empty reload releases it only after the fresh magazine is seated. */
export function pistolSlide(elapsedSinceShot: number, locked: boolean, reloadProgress: number | null) {
  if (locked) return reloadProgress === null ? 1 : 1 - segment(reloadProgress, 0.83, 0.91);
  const t = Math.max(0, elapsedSinceShot);
  return t >= 0.09 ? 0 : 1 - segment(t, 0.015, 0.09);
}

/** The magazine leaves, is absent while the support hand reaches the belt, and seats firmly. */
export function pistolMagazine(progress: number) {
  const u = clamp01(progress);
  if (u < 0.12) return { visible: true, down: 0, side: 0 };
  if (u < 0.35) {
    const v = segment(u, 0.12, 0.35);
    return { visible: v < 0.96, down: v * 0.24, side: v * 0.025 };
  }
  if (u < 0.5) return { visible: false, down: 0, side: 0 };
  const v = 1 - segment(u, 0.5, 0.77);
  return { visible: true, down: v * 0.24, side: v * 0.025 };
}

/** First represented solid on a segment, as a fraction of its length; null means open air.
 * The step is bounded and the returned point is never beyond the aim endpoint. */
export function pistolSurfaceFraction(length: number, solidAtFraction: (fraction: number) => boolean) {
  if (!Number.isFinite(length) || length <= 0.01) return null;
  const steps = Math.ceil(length / 0.2);
  for (let i = 1; i <= steps; i++) {
    const fraction = Math.min(1, i * 0.2 / length);
    if (solidAtFraction(fraction)) return fraction;
  }
  return null;
}
