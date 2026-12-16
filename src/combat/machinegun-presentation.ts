// HX-60 cosmetic handling. Damage, movement speed, ammunition and fire rate remain authoritative.
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const seg = (x: number, a: number, b: number) => ease((x - a) / (b - a));
export function machinegunPressure(p: number, dt: number) { return clamp01(p) * Math.exp(-Math.max(0, Number.isFinite(dt) ? dt : 0) * 2.1); }
export function machinegunShotPressure(p: number) { return clamp01(p + .15); }
export function machinegunRecoil(p: number, aimed: boolean, shot: number) {
  const x = clamp01(p), scale = aimed ? .68 : 1;
  return { pitch: (.0035 + .0045 * x) * scale, yaw: (shot % 2 ? 1 : -1) * (.0012 + .0028 * x) * scale };
}
/** Open cover, replace ammunition box, place fresh belt, close and charge. */
export function machinegunReload(progress: number) {
  const u = clamp01(progress);
  const cover = seg(u, .07, .20) * (1 - seg(u, .78, .89));
  let down = 0, side = 0, box = true;
  if (u >= .22 && u < .43) { const v = seg(u,.22,.43); down = v*.3; side = v*.09; box = v < .97; }
  else if (u >= .43 && u < .54) box = false;
  else if (u >= .54 && u < .70) { const v = 1-seg(u,.54,.70); down = v*.3; side = v*.09; }
  return { cover, box, down, side, belt: u < .26 || u >= .67 };
}
