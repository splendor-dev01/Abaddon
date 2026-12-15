// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { TAU, pick, rnd } from '../core/util';
import { TS } from '../data/nyc';
import { STAGE, navTo } from '../navigation/nav';
import { NODES } from '../world/streets';
import { hostile, startAttack } from './attacks';
import { FIGHTERS, NAMES_A, NAMES_B, botSkin, mkFighter, removeFighter } from './fighters';
/** City War hooks (set by src/conflict/citywar.ts): objectives for bots, and prison life. */
export const BOT_HOOK = {
  goal: null as null | ((f) => null | { x: number; z: number; engage: number; stand?: boolean }),
  prison: null as null | ((f, dt: number) => void),
  /** City War: a bot with a gun fights at range (true: it handled this frame) */
  gun: null as null | ((f, g, d: number, dt: number) => boolean),
  /** W6: a bot with nobody to fight (Destroyers fire on passers-by) */
  idle: null as null | ((f, dt: number) => void),
  /** City War on a server: only real players fight, so no bots are spawned. */
  off: false,
};
export function spawnPt(side, near) {
  const l = STAGE[side];
  const n = NODES[pick(l)];
  return { x: n.x + rnd(-3, 3), z: n.z + rnd(-3, 3) };
}
export function spawnBot(side) {
  const p = spawnPt(side, false);
  const nm = pick(NAMES_A) + '-' + pick(NAMES_B);
  return mkFighter({
    type: 'bot',
    side,
    name: nm,
    skin: botSkin(side),
    x: p.x,
    z: p.z,
    yaw: side === 'h' ? Math.PI / 2 : -Math.PI / 2,
    hp: 70,
  });
}
export function resetBots(allySide, nA, nE) {
  for (const f of FIGHTERS.slice()) if (f.type === 'bot') removeFighter(f);
  if (BOT_HOOK.off) return;
  const es = allySide === 'h' ? 'v' : 'h';
  for (let i = 0; i < nA; i++) spawnBot(allySide);
  for (let i = 0; i < nE; i++) spawnBot(es);
}

export function steerTo(f, tx, tz, spd, dt, acc?) {
  const dx = tx - f.x,
    dz = tz - f.z,
    d = Math.hypot(dx, dz) || 1;
  const wx = (dx / d) * spd,
    wz = (dz / d) * spd;
  f.vx += (wx - f.vx) * Math.min(1, dt * (acc || 8));
  f.vz += (wz - f.vz) * Math.min(1, dt * (acc || 8));
}
export function turn(f, ty, dt, rate?) {
  let d = ((((ty - f.yaw + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  f.yaw += d * Math.min(1, dt * (rate || 12));
}

export function botAI(f, dt) {
  if (f.inPrison && BOT_HOOK.prison) return BOT_HOOK.prison(f, dt);
  if (f.arrestCd > 0) f.arrestCd -= dt;
  const cwg = BOT_HOOK.goal ? BOT_HOOK.goal(f) : null;
  f.think -= dt;
  if (f.think <= 0) {
    f.think = 0.25 + Math.random() * 0.25;
    let best = null,
      bd = cwg ? cwg.engage : 34;
    for (const g of FIGHTERS) {
      if (!hostile(f, g)) continue;
      const d = Math.hypot(g.x - f.x, g.z - f.z);
      if (d < bd) {
        bd = d;
        best = g;
      }
    }
    f.target = best;
  }
  f.cd -= dt;
  f.strafeT -= dt;
  if (f.strafeT <= 0) {
    f.strafeT = 1 + Math.random() * 1.6;
    f.strafe = Math.random() < 0.5 ? -1 : 1;
  }
  if (f.hurt > 0 || f.atk) {
    f.vx *= Math.pow(0.02, dt);
    f.vz *= Math.pow(0.02, dt);
    if (f.atk && f.target) turn(f, Math.atan2(f.target.x - f.x, f.target.z - f.z), dt, 6);
    return;
  }
  let tx,
    tz,
    spd = 4.4,
    stop = 0;
  if (f.target) {
    const g = f.target;
    tx = g.x;
    tz = g.z;
    const d = Math.hypot(g.x - f.x, g.z - f.z);
    f.combat = 3;
    if (BOT_HOOK.gun && BOT_HOOK.gun(f, g, d, dt)) return;
    if (d > 14) spd = 6.6;
    else if (d > 2.3) spd = 4.8;
    if (d < 2.3) {
      spd = 0;
      turn(f, Math.atan2(g.x - f.x, g.z - f.z), dt, 14);
      if (f.cd <= 0) {
        startAttack(f, Math.random() < 0.7 ? 'b1' : 'b2');
        // W2: fighters throw blows in twos and threes, then reset: a quick follow-up now and then, else a pause
        f.chain = (f.chain || 0) + 1;
        if (f.chain < 3 && Math.random() < 0.45) f.cd = 0.72 + Math.random() * 0.2;
        else {
          f.chain = 0;
          f.cd = 1.1 + Math.random() * 1.1;
        }
      }
    } else if (d < 5) {
      const nx = (g.x - f.x) / d,
        nz = (g.z - f.z) / d;
      tx = g.x + -nz * f.strafe * 3;
      tz = g.z + nx * f.strafe * 3;
    }
    if (d >= 2.3) {
      const w = navTo(f, tx, tz, dt);
      steerTo(f, w[0], w[1], spd, dt);
    } else {
      f.vx *= Math.pow(0.01, dt);
      f.vz *= Math.pow(0.01, dt);
    }
  } else if (cwg) {
    // City War objective: go there (and stay, when the job is to stand at a storefront)
    const d = Math.hypot(cwg.x - f.x, cwg.z - f.z);
    if (d < (cwg.stand ? 1.2 : 0.8)) {
      f.vx *= Math.pow(0.02, dt);
      f.vz *= Math.pow(0.02, dt);
    } else {
      const w = navTo(f, cwg.x, cwg.z, dt);
      steerTo(f, w[0], w[1], d > 12 ? 6.2 : 4.2, dt);
    }
  } else {
    if (!f.goal || Math.hypot(f.goal.x - f.x, f.goal.z - f.z) < 4) {
      const a = Math.random() * TAU,
        r = rnd(3, 13);
      f.goal = { x: TS.x + Math.cos(a) * r, z: TS.z + Math.sin(a) * r };
    }
    const w = navTo(f, f.goal.x, f.goal.z, dt);
    steerTo(f, w[0], w[1], 4.6, dt);
  }
  const sp = Math.hypot(f.vx, f.vz);
  if (sp > 0.4 && !(f.civT > 0)) turn(f, Math.atan2(f.vx, f.vz), dt, 10);
  if (!f.target && BOT_HOOK.idle) BOT_HOOK.idle(f, dt);
}
