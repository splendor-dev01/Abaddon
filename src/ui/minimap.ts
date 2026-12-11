// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { FIGHTERS } from '../combat/fighters';
import { cam, player } from '../core/state';
import { HERO, TAU, VILL } from '../core/util';
import { TS } from '../data/nyc';
import { forNear } from '../world/collision';
import { RG, ROADS, rgrid } from '../world/streets';
import { ctlColor, mctx } from './hud';
/* minimap (real streets and footprints around you) */
/** Extra map layers (City War): drawn in world space, then in screen space for markers off the edge. */
export const MINI_HOOK = {
  world: null as null | ((ctx: CanvasRenderingContext2D) => void),
  screen: null as null | ((ctx: CanvasRenderingContext2D, px: number, pz: number, rot: number, sc: number, cx: number) => void),
};
export function drawMini() {
  const W = 280,
    cx = 140,
    sc = 0.85;
  const px = player.x,
    pz = player.z;
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.clearRect(0, 0, W, W);
  mctx.save();
  mctx.beginPath();
  mctx.arc(cx, cx, cx - 2, 0, TAU);
  mctx.clip();
  mctx.fillStyle = '#0c1322';
  mctx.fillRect(0, 0, W, W);
  const fwx = -Math.sin(cam.yaw),
    fwz = -Math.cos(cam.yaw);
  const rot = -Math.PI / 2 - Math.atan2(fwz, fwx);
  mctx.translate(cx, cx);
  mctx.rotate(rot);
  mctx.scale(sc, sc);
  mctx.translate(-px, -pz);
  const R = 180;
  const seen = new Set();
  mctx.lineCap = 'round';
  for (let i = Math.floor((px - R) / RG); i <= Math.floor((px + R) / RG); i++)
    for (let j = Math.floor((pz - R) / RG); j <= Math.floor((pz + R) / RG); j++) {
      const l = rgrid.get(i * 65536 + j);
      if (!l) continue;
      for (const code of l) {
        if (seen.has(code)) continue;
        seen.add(code);
        const ri = Math.floor(code / 4096),
          k = code % 4096,
          r = ROADS[ri];
        mctx.strokeStyle = r.cls === 5 ? '#3f5a3a' : '#3a4456';
        mctx.lineWidth = r.w;
        mctx.beginPath();
        mctx.moveTo(r.pts[k * 2 - 2], r.pts[k * 2 - 1]);
        mctx.lineTo(r.pts[k * 2], r.pts[k * 2 + 1]);
        mctx.stroke();
      }
    }
  const seenB = new Set();
  mctx.fillStyle = '#243048';
  forNear(px, pz, R, (b) => {
    if (seenB.has(b.id)) return;
    seenB.add(b.id);
    const o = b.rings[0];
    mctx.beginPath();
    for (let k = 0; k < o.length / 2; k++) {
      if (k) mctx.lineTo(o[k * 2], o[k * 2 + 1]);
      else mctx.moveTo(o[k * 2], o[k * 2 + 1]);
    }
    mctx.closePath();
    mctx.fill();
  });
  mctx.fillStyle = ctlColor();
  mctx.beginPath();
  mctx.arc(TS.x, TS.z, 9, 0, TAU);
  mctx.fill();
  for (const f of FIGHTERS) {
    if (!f.active || f.dead > 0 || f === player) continue;
    if (f.side === 'g' || f.inPrison) continue;
    mctx.fillStyle = f.side === 'h' ? HERO : f.side === 'p' ? '#cfe0ff' : VILL;
    mctx.beginPath();
    mctx.arc(f.x, f.z, f.type === 'remote' ? 6 : 4, 0, TAU);
    mctx.fill();
  }
  if (MINI_HOOK.world) MINI_HOOK.world(mctx);
  mctx.restore();
  if (MINI_HOOK.screen) MINI_HOOK.screen(mctx, px, pz, rot, sc, cx);
  mctx.save();
  mctx.translate(cx, cx);
  mctx.rotate(rot + Math.atan2(Math.cos(player.yaw), Math.sin(player.yaw)) + Math.PI / 2);
  mctx.fillStyle = '#fff';
  mctx.beginPath();
  mctx.moveTo(0, -9);
  mctx.lineTo(7, 7);
  mctx.lineTo(-7, 7);
  mctx.closePath();
  mctx.fill();
  mctx.restore();
  const dx = TS.x - px,
    dz = TS.z - pz,
    dd = Math.hypot(dx, dz);
  if (dd * sc > cx - 12) {
    const ang = Math.atan2(dz, dx) + rot;
    mctx.fillStyle = ctlColor();
    mctx.beginPath();
    mctx.arc(cx + Math.cos(ang) * (cx - 12), cx + Math.sin(ang) * (cx - 12), 6, 0, TAU);
    mctx.fill();
  }
}
