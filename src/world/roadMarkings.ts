// Trim a road centreline by distance at both ends so lane paint does not run into intersections.
// Returns an empty path for short or degenerate segments.
export function trimRoadEnds(points: ArrayLike<number>, margin: number): number[] {
  const count = Math.floor(points.length / 2);
  if (count < 2 || !Number.isFinite(margin)) return [];
  const dist = [0];
  for (let i = 1; i < count; i++) {
    const length = Math.hypot(points[i * 2] - points[i * 2 - 2], points[i * 2 + 1] - points[i * 2 - 1]);
    if (!Number.isFinite(length)) return [];
    dist.push(dist[i - 1] + length);
  }
  const start = Math.max(0, margin), end = dist[count - 1] - Math.max(0, margin);
  if (end <= start) return [];
  const out: number[] = [];
  for (let i = 1; i < count; i++) {
    const a = dist[i - 1], b = dist[i];
    if (b <= a || b < start || a > end) continue;
    for (const d of [Math.max(a, start), Math.min(b, end)]) {
      const t = (d - a) / (b - a);
      const x = points[(i - 1) * 2] + (points[i * 2] - points[(i - 1) * 2]) * t;
      const z = points[(i - 1) * 2 + 1] + (points[i * 2 + 1] - points[(i - 1) * 2 + 1]) * t;
      if (!out.length || Math.hypot(x - out[out.length - 2], z - out[out.length - 1]) > 1e-6) out.push(x, z);
    }
  }
  return out;
}
