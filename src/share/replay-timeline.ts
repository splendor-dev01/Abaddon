/* Bounded-time sampling of recorded transforms, independent of frame rate and render speed.
 * This module does not capture a game scene on its own: the recorder must supply complete, timestamped state. */
export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];
export type ReplayPose = {
  position: Vec3; rotation: Quat; scale: Vec3; visible: boolean; cut?: boolean;
  /** Instance order can change as visibility/culling changes, so these values are held, not interpolated. */
  instances?: { count: number; matrices: number[]; colors?: number[] };
  morph?: number[];
  light?: { intensity: number; color: Vec3 };
};
export type ReplayFrame = { time: number; camera: ReplayPose; fov: number; actors: Record<string, ReplayPose> };

function vec(a: Vec3, b: Vec3, k: number): Vec3 { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
function rotation(a: Quat, b: Quat, k: number): Quat {
  let cos = a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
  let x = b[0], y = b[1], z = b[2], w = b[3];
  if (cos < 0) { cos = -cos; x = -x; y = -y; z = -z; w = -w; }
  cos = Math.min(1, cos);
  let left = 1-k, right = k;
  if (cos < 0.9995) { const angle = Math.acos(cos), den = Math.sin(angle); left = Math.sin((1-k)*angle)/den; right = Math.sin(k*angle)/den; }
  const q: [number,number,number,number] = [left*a[0]+right*x, left*a[1]+right*y, left*a[2]+right*z, left*a[3]+right*w];
  const n = Math.hypot(...q); return n ? [q[0]/n,q[1]/n,q[2]/n,q[3]/n] : [0,0,0,1];
}
function pose(a: ReplayPose, b: ReplayPose, k: number): ReplayPose {
  if (b.cut || a.visible !== b.visible) return a;
  return { ...a, position: vec(a.position,b.position,k), rotation: rotation(a.rotation,b.rotation,k), scale: vec(a.scale,b.scale,k) };
}
function validatePose(p: ReplayPose) {
  if (!p || p.position?.length !== 3 || p.rotation?.length !== 4 || p.scale?.length !== 3 || typeof p.visible !== 'boolean' || ![...p.position,...p.rotation,...p.scale].every(Number.isFinite) || Math.hypot(...p.rotation) < 1e-9)
    throw new Error('Invalid replay pose.');
  // Slerp assumes unit quaternions; accept floating-point error but not malformed or corrupt values.
  if (Math.abs(Math.hypot(...p.rotation) - 1) > 0.001) throw new Error('Replay rotation is not normalized.');
  if (p.instances) {
    const { count, matrices, colors } = p.instances;
    if (!Number.isSafeInteger(count) || count < 0 || count > 100000 || !Array.isArray(matrices) || matrices.length !== count * 16 || !matrices.every(Number.isFinite) || (colors && (!Array.isArray(colors) || colors.length !== count * 3 || !colors.every(Number.isFinite))))
      throw new Error('Invalid replay instances.');
  }
  if (p.morph && (!Array.isArray(p.morph) || p.morph.length > 10000 || !p.morph.every(Number.isFinite))) throw new Error('Invalid replay morph targets.');
  if (p.light && (!Number.isFinite(p.light.intensity) || p.light.color?.length !== 3 || !p.light.color.every(Number.isFinite))) throw new Error('Invalid replay light.');
}
/** Ensures invalid, duplicated or out-of-order data cannot silently corrupt a replay. */
export function validateReplayFrame(frame: ReplayFrame, previousTime = -Infinity): void {
  if (!Number.isFinite(frame.time) || frame.time < 0 || frame.time <= previousTime || !Number.isFinite(frame.fov) || frame.fov <= 0 || frame.fov >= 180 || !frame.actors || typeof frame.actors !== 'object')
    throw new Error('Invalid replay frame time, camera or actor set.');
  validatePose(frame.camera);
  for (const p of Object.values(frame.actors)) validatePose(p);
}
/** Exact samples preserve discrete changes. Between samples, interpolate only actors present in both frames.
 * Long gaps are held rather than inventing motion across a network outage or missing observations. */
export function sampleReplay(frames: readonly ReplayFrame[], time: number, maxGap = 0.5): ReplayFrame {
  if (!frames.length || !Number.isFinite(time) || !Number.isFinite(maxGap) || maxGap <= 0) throw new Error('Cannot sample an empty or invalid replay.');
  let lo = 0, hi = frames.length - 1;
  if (time <= frames[lo].time) return frames[lo];
  if (time >= frames[hi].time) return frames[hi];
  while (lo + 1 < hi) { const mid = (lo + hi) >>> 1; if (frames[mid].time <= time) lo = mid; else hi = mid; }
  const a = frames[lo], b = frames[hi];
  if (time === a.time || b.time - a.time > maxGap) return a;
  const k = (time - a.time) / (b.time - a.time), actors: Record<string, ReplayPose> = Object.create(null);
  for (const id of Object.keys(a.actors)) actors[id] = b.actors[id] ? pose(a.actors[id], b.actors[id], k) : a.actors[id];
  return { time, camera: pose(a.camera, b.camera, k), fov: b.camera.cut ? a.fov : a.fov + (b.fov - a.fov) * k, actors };
}
