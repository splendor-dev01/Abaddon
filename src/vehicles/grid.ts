// The Midtown street grid as numbers, for code that has no map loaded (the City War authority on a server).
// Manhattan's grid is rotated about 29° from true north. In grid coordinates s runs up the avenues (south to north,
// the street numbers rise with it) and t runs across town (west to east). The axes and the centre lines below were
// measured from public/data/nyc-midtown.json (NYC street centrelines, see DATA_SOURCES.md):
//   game x = s·a0 + t·b0,  game z = −(s·a1 + t·b1),  a = (0.48607, 0.87392), b = (0.87392, −0.48607).
const A0 = 0.48607,
  A1 = 0.87392,
  B0 = 0.87392,
  B1 = -0.48607;
/** Avenue centre lines (t), west to east: 12th, 11th, 10th, 9th, 8th, 7th, 6th. */
export const AVE_T = [-707, -441, -186, 66, 357, 631, 943];
export const AVE_NAME = ['12th Ave', '11th Ave', '10th Ave', '9th Ave', '8th Ave', '7th Ave', '6th Ave'];
/** Measured street centre lines (s) for some numbered streets; the others are interpolated between them. */
const KNOWN: [number, number][] = [
  [30, -3823],
  [34, -3507],
  [42, -2869],
  [47, -2468],
  [50, -2229],
  [53, -1992],
  [57, -1670],
  [59, -1498],
];
function streetAt(n: number) {
  for (let i = 0; i < KNOWN.length - 1; i++) {
    const [n0, s0] = KNOWN[i],
      [n1, s1] = KNOWN[i + 1];
    if (n <= n1) return s0 + ((n - n0) / (n1 - n0)) * (s1 - s0);
  }
  return KNOWN[KNOWN.length - 1][1];
}
/** W 30th to W 59th Street centre lines (s). */
export const ST_N: number[] = [];
export const ST_S: number[] = [];
for (let n = 30; n <= 59; n++) {
  ST_N.push(n);
  ST_S.push(streetAt(n));
}
export function toGrid(x: number, z: number) {
  return { s: x * A0 - z * A1, t: x * B0 - z * B1 };
}
export function fromGrid(s: number, t: number) {
  return { x: s * A0 + t * B0, z: -(s * A1 + t * B1) };
}
function nearestI(arr: number[], v: number) {
  let bi = 0,
    bd = 1e9;
  for (let i = 0; i < arr.length; i++) {
    const d = Math.abs(arr[i] - v);
    if (d < bd) (bd = d), (bi = i);
  }
  return bi;
}
const ON = 7; // metres from a centre line that still count as on that road
/** The nearest point on a road (an avenue or a numbered street) to (x, z), in game coordinates, with the road's heading. */
export function snapRoad(x: number, z: number) {
  const g = toGrid(x, z);
  const ai = nearestI(AVE_T, g.t),
    si = nearestI(ST_S, g.s);
  const da = Math.abs(AVE_T[ai] - g.t),
    ds = Math.abs(ST_S[si] - g.s);
  const s = Math.max(ST_S[0], Math.min(ST_S[ST_S.length - 1], g.s)),
    t = Math.max(AVE_T[0], Math.min(AVE_T[AVE_T.length - 1], g.t));
  return da <= ds ? { ...fromGrid(s, AVE_T[ai]), ave: true } : { ...fromGrid(ST_S[si], t), ave: false };
}
/**
 * The next point to drive to on the way from (x, z) to (tx, tz) along the grid (an L through intersections, never
 * through a block). Off the roads it heads for the nearest road first; on the target's own road it goes straight for
 * it. Returns game coordinates.
 */
export function nextWaypoint(x: number, z: number, tx: number, tz: number) {
  const g = toGrid(x, z),
    T = toGrid(tx, tz);
  const ai = nearestI(AVE_T, g.t),
    si = nearestI(ST_S, g.s);
  const onAve = Math.abs(AVE_T[ai] - g.t) < ON,
    onSt = Math.abs(ST_S[si] - g.s) < ON;
  // close enough: straight there (across a sidewalk, into a parking lane)
  if (Math.hypot(T.s - g.s, T.t - g.t) < 14) return { x: tx, z: tz };
  if (!onAve && !onSt) {
    const r = snapRoad(x, z);
    return { x: r.x, z: r.z };
  }
  // the target on (or next to) a road: its avenue and street
  const Tai = nearestI(AVE_T, T.t),
    Tsi = nearestI(ST_S, T.s);
  const tOnAve = Math.abs(AVE_T[Tai] - T.t) < ON + 4,
    tOnSt = Math.abs(ST_S[Tsi] - T.s) < ON + 4;
  const clampS = (v: number) => Math.max(ST_S[0], Math.min(ST_S[ST_S.length - 1], v)),
    clampT = (v: number) => Math.max(AVE_T[0], Math.min(AVE_T[AVE_T.length - 1], v));
  if (onAve && tOnAve && Tai === ai) return fromGrid(clampS(T.s), AVE_T[ai]);
  if (onSt && tOnSt && Tsi === si) return fromGrid(ST_S[si], clampT(T.t));
  if (onAve && onSt) {
    // at an intersection: across town to the target's avenue, then up or down it
    if (Tai !== ai) return fromGrid(ST_S[si], AVE_T[Tai]);
    return fromGrid(ST_S[Tsi], AVE_T[ai]);
  }
  // mid-block: along this avenue to the target's street, or along this street to the target's avenue
  if (onAve) return fromGrid(ST_S[Tsi], AVE_T[ai]);
  return fromGrid(ST_S[si], AVE_T[Tai]);
}
/** The names of the roads at (x, z): "8th Ave & W 44th St", or one of them, for witness descriptions. */
export function roadName(x: number, z: number) {
  const g = toGrid(x, z);
  const ai = nearestI(AVE_T, g.t),
    si = nearestI(ST_S, g.s);
  const da = Math.abs(AVE_T[ai] - g.t),
    ds = Math.abs(ST_S[si] - g.s);
  const st = 'W ' + ST_N[si] + suffix(ST_N[si]) + ' St';
  if (da < 30 && ds < 30) return AVE_NAME[ai] + ' & ' + st;
  if (da <= ds) return AVE_NAME[ai] + ' near ' + st;
  return st + ' near ' + AVE_NAME[ai];
}
function suffix(n: number) {
  const t = n % 100;
  if (t >= 11 && t <= 13) return 'th';
  return ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
}
/** The compass direction of a heading (game yaw: atan2(dx, dz)), in Manhattan terms (uptown is grid north). */
export function heading(hd: number) {
  // grid north (up the avenues) in game terms is the direction a, i.e. yaw atan2(A0, -A1)
  const up = Math.atan2(A0, -A1);
  let d = hd - up;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  const k = Math.round(d / (Math.PI / 2));
  return k === 0 ? 'uptown' : k === 2 || k === -2 ? 'downtown' : k === 1 ? 'west' : 'east';
}
