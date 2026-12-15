/** Statistics for recorded foreground frame intervals. Quantiles and 1% low need enough samples. */
export type PerfSum = { secs: number; frames: number; fps: number; p50: number; p95: number; p99: number; low1: number | null; hitch: number; stall: number; worst: number };
export function summarizeFrames(frames: readonly number[]): PerfSum | null {
  if (!frames.length) return null;
  const a = frames.filter((v) => Number.isFinite(v) && v > 0).sort((x, y) => x - y);
  if (!a.length) return null;
  const n = a.length, total = a.reduce((sum, v) => sum + v, 0), r = (v: number) => Math.round(v * 10) / 10;
  const q = (k: number) => a[Math.min(n - 1, Math.floor(n * k))];
  const count = Math.max(1, Math.ceil(n * 0.01));
  const slow = a.slice(-count).reduce((sum, v) => sum + v, 0) / count;
  return { secs: r(total / 1000), frames: n, fps: r(1000 * n / total), p50: r(q(0.5)), p95: r(q(0.95)), p99: r(q(0.99)), low1: n >= 100 ? r(1000 / slow) : null, hitch: a.filter((v) => v > 50).length, stall: a.filter((v) => v > 100).length, worst: r(a[n - 1]) };
}
