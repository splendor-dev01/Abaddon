// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { cam, input } from '../core/state';
import { TAU, isTouch } from '../core/util';
import { turn } from './ai';
import { hostile, startAttack } from './attacks';
import { FIGHTERS } from './fighters';
import { PEDS } from '../crowds/peds';
import { MOVE_MUL } from './gunInput';
/* player */
export const keys: Record<string, boolean> = {};
export const joy = { x: 0, y: 0 };
export const touchBtn = { a: false, b: false, c: false, d: false, e: false };
/* camera yaw/pitch/distance and the queued attack live in core/state.ts (cam, input) */
export function playerInput(f, dt) {
  if (f.dead > 0 || !f.active) return;
  const fw = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) - joy.y,
    rt = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joy.x;
  let l = Math.hypot(fw, rt);
  const mag = Math.min(1, l);
  const sy = Math.sin(cam.yaw),
    cy = Math.cos(cam.yaw);
  let wx = 0,
    wz = 0;
  if (l > 0.01) {
    const nf = fw / l,
      nr = rt / l;
    wx = -sy * nf + cy * nr;
    wz = -cy * nf - sy * nr;
  }
  const sprint = keys.ShiftLeft || keys.ShiftRight || (isTouch && mag > 0.85);
  // carried weight and the weapon in hand (gunplay.ts sets MOVE_MUL; 1 without City War)
  let sp = mag * (sprint ? 8.8 : 5.2) * MOVE_MUL.v;
  if (f.atk) sp *= 0.3;
  if (f.hurt > 0) sp *= 0.25;
  if (f.dodge > 0) {
    sp = 0;
  } else {
    f.vx += (wx * sp - f.vx) * Math.min(1, dt * 10);
    f.vz += (wz * sp - f.vz) * Math.min(1, dt * 10);
  }
  if (l > 0.05 && !f.atk && f.dodge <= 0 && f.hurt <= 0) turn(f, Math.atan2(wx, wz), dt, 14);
  if ((keys.Space || touchBtn.d) && f.y <= 0.01 && !f.atk && f.hurt <= 0) {
    f.vy = 7.4;
    touchBtn.d = false;
    keys.Space = false;
  }
  if ((keys.KeyQ || keys.ControlLeft || touchBtn.e) && f.dodgeCd <= 0 && f.dodge <= 0 && f.hurt <= 0) {
    f.dodge = 0.3;
    f.inv = 0.32;
    f.dodgeCd = 0.9;
    f.atk = null;
    const dx = l > 0.05 ? wx : Math.sin(f.yaw),
      dz = l > 0.05 ? wz : Math.cos(f.yaw);
    f.vx = dx * 15;
    f.vz = dz * 15;
    f.dodgeDir = 1;
    if (l > 0.05) f.yaw = Math.atan2(dx, dz);
    touchBtn.e = false;
    keys.KeyQ = false;
    keys.ControlLeft = false;
  }
  // W4: a hand (or foot) still hurting from a combat shield throws nothing
  if (input.aim && (f.ouchT || 0) > 0) input.aim = null;
  if (input.aim && !f.atk && f.dodge <= 0 && f.hurt <= 0) {
    const q = input.aim;
    input.aim = null;
    if (q === 's') {
      if (f.skillCd <= 0) {
        f.skillCd = 7;
        autoAim(f);
        startAttack(f, 's');
      }
    } else {
      autoAim(f);
      let k = q;
      if (q === 'p') {
        // W2: a four-blow chain, as a fighter throws it: jab, cross, hook, then the roundhouse kick
        k = f.combo === 0 ? 'p1' : f.combo === 1 ? 'p2' : f.combo === 2 ? 'hk' : 'k';
        f.combo = (f.combo + 1) % 4;
        f.comboT = 0.9;
      }
      startAttack(f, k);
    }
  }
}
export function autoAim(f) {
  let best = null,
    bd = 6.5;
  for (const g of FIGHTERS) {
    if (!hostile(f, g)) continue;
    const dx = g.x - f.x,
      dz = g.z - f.z,
      d = Math.hypot(dx, dz);
    if (d > bd) continue;
    const ang = Math.abs(((((Math.atan2(dx, dz) - f.yaw + Math.PI) % TAU) + TAU) % TAU) - Math.PI);
    if (ang < 1.6 || d < 2.5) {
      bd = d;
      best = g;
    }
  }
  if (!best) {
    // nobody to fight nearby: turn to the passer-by right in front, if any
    bd = 2.6;
    for (const p of PEDS) {
      if (p.deadT > 0 || p.hid) continue;
      const dx = p.x - f.x,
        dz = p.z - f.z;
      if (Math.abs(dx) > bd || Math.abs(dz) > bd) continue;
      const d = Math.hypot(dx, dz);
      const ang = Math.abs(((((Math.atan2(dx, dz) - f.yaw + Math.PI) % TAU) + TAU) % TAU) - Math.PI);
      if (d < bd && ang < 1.1) {
        bd = d;
        best = p;
      }
    }
  }
  if (best) f.yaw = Math.atan2(best.x - f.x, best.z - f.z);
  // W2: the opponent the player squared up to is marked on the ground for a few seconds (passers-by are not)
  f.lock = best && best.cw !== undefined ? best : best && FIGHTERS.includes(best) ? best : null;
  f.lockT = f.lock ? 3 : 0;
}
