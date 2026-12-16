export type Point3 = { x: number; y: number; z: number };
export type CameraBlock = (x: number, z: number, y: number) => boolean;

/** Sweep from the camera pivot outwards, rather than testing only the end of the boom.
 * A small set of probes leaves space for the camera near plane around corners. The collision
 * callback is the same world collision used by the game; geometry it does not contain cannot be detected. */
export function clearBoomDistance(origin: Point3, direction: Point3, distance: number, blocked: CameraBlock, radius = 0.16) {
  const max = Math.max(0, distance);
  const hit = (d: number) => {
    const x = origin.x + direction.x * d, y = origin.y + direction.y * d, z = origin.z + direction.z * d;
    return blocked(x, z, y) || blocked(x + radius, z, y) || blocked(x - radius, z, y) ||
      blocked(x, z + radius, y) || blocked(x, z - radius, y) || blocked(x, z, y + radius) || blocked(x, z, y - radius);
  };
  if (hit(0)) return 0;
  // Sampling is bounded by maximum zoom distance; no per-frame allocations or raycaster objects.
  const steps = Math.max(1, Math.ceil(max / 0.2));
  let prev = 0;
  for (let i = 1; i <= steps; i++) {
    const d = max * i / steps;
    if (hit(d)) {
      let lo = prev, hi = d;
      for (let j = 0; j < 5; j++) {
        const mid = (lo + hi) * 0.5;
        if (hit(mid)) hi = mid;
        else lo = mid;
      }
      return Math.max(0, lo - 0.03);
    }
    prev = d;
  }
  return max;
}

/** Enter cover immediately; move away smoothly so the camera does not pop. */
export function easeBoom(previous: number, clear: number, dt: number) {
  if (!Number.isFinite(previous) || previous <= 0 || clear < previous) return clear;
  return Math.min(clear, previous + (clear - previous) * (1 - Math.exp(-8 * Math.max(0, dt))));
}

/** Conservative presentation-side visibility test; authoritative hit validation still runs on the server. */
export function clearSight(from: Point3, to: Point3, blocked: CameraBlock) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / 0.25));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (blocked(from.x + dx * t, from.z + dz * t, from.y + dy * t)) return false;
  }
  return true;
}
