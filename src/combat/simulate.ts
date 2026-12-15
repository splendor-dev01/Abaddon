// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { $, TAU } from '../core/util';
import { DRIVE } from '../vehicles/drive';
import { botAI, spawnPt } from './ai';
import { resolveAttack, slide } from './attacks';
import { FIGHTERS } from './fighters';
import { playerInput } from './player';
/* per-fighter update */
export function updFighter(f, dt) {
  if (f.type === 'remote' || f.type === 'npc') {
    // Remote fighters return early below, so their post-respawn invulnerability
    // must also expire here; otherwise melee ignores them forever after revival.
    if (f.inv > 0) f.inv = Math.max(0, f.inv - dt);
    f.x += (f.tx - f.x) * Math.min(1, dt * 10);
    f.z += (f.tz - f.z) * Math.min(1, dt * 10);
    f.y += (f.ty - f.y) * Math.min(1, dt * 10);
    let d = ((((f.tyaw - f.yaw + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
    f.yaw += d * Math.min(1, dt * 12);
    const mv = Math.hypot(f.x - f.px, f.z - f.pz) / Math.max(dt, 0.001);
    f.speed += (mv - f.speed) * Math.min(1, dt * 8);
    f.px = f.x;
    f.pz = f.z;
    if (f.hurt > 0) f.hurt -= dt;
    if (f.atk) {
      f.atk.t += dt;
      if (f.atk.t >= f.atk.d.dur) f.atk = null;
    }
    if (f.hp <= 0 && f.dead <= 0) {
      f.dead = 1;
      f.deadT = 0;
    }
    if (f.hp > 0 && f.dead > 0) {
      f.dead = 0;
    }
    if (f.dead > 0) f.deadT += dt;
    return;
  }
  if (f.dead > 0) {
    f.deadT += dt;
    f.respawn -= dt;
    f.vx *= Math.pow(0.05, dt);
    f.vz *= Math.pow(0.05, dt);
    slide(f, f.vx * dt, f.vz * dt);
    if (f.respawn <= 0) {
      if (f.type === 'player') {
        const p = spawnPt(f.side, true);
        f.x = p.x;
        f.z = p.z;
        f.hp = f.max;
        f.dead = 0;
        f.inv = 2.2;
        f.vx = f.vz = 0;
        $('downMsg').hidden = true;
      } else {
        const p = spawnPt(f.side, false);
        f.x = p.x;
        f.z = p.z;
        f.hp = f.max;
        f.dead = 0;
        f.inv = 1.5;
        f.vx = f.vz = 0;
        f.target = null;
      }
    }
    return;
  }
  if (f.hurt > 0) f.hurt -= dt;
  if (f.hurtImm > 0) f.hurtImm -= dt;
  if (f.inv > 0) f.inv -= dt;
  if (f.dodge > 0) f.dodge -= dt;
  if (f.dodgeCd > 0) f.dodgeCd -= dt;
  if (f.skillCd > 0) f.skillCd -= dt;
  if (f.combat > 0) f.combat -= dt;
  if (f.comboT > 0) {
    f.comboT -= dt;
    if (f.comboT <= 0) f.combo = 0;
  }
  if (f.atk) {
    f.atk.t += dt;
    if (!f.atk.done && f.atk.t >= f.atk.d.hit) {
      f.atk.done = true;
      resolveAttack(f);
    }
    if (f.atk.t >= f.atk.d.dur) {
      f.atk = null;
    }
  }
  if (f.type === 'player' && DRIVE.phase !== 'foot') {
    // in a car: src/vehicles/drive.ts moves the player with it
    f.speed = 0;
    return;
  }
  if (f.type === 'player') playerInput(f, dt);
  else if (f.type === 'bot') botAI(f, dt);
  // vertical
  f.vy -= 22 * dt;
  f.y += f.vy * dt;
  if (f.y < 0) {
    f.y = 0;
    f.vy = 0;
  }
  // friction when attacking/hurt handled by controllers; integrate
  if (f.type === 'player' && f.atk) {
    f.vx *= Math.pow(0.02, dt);
    f.vz *= Math.pow(0.02, dt);
  }
  slide(f, f.vx * dt, f.vz * dt);
  f.speed = Math.hypot(f.vx, f.vz);
  if (f.hurt > 0) {
    f.vx *= Math.pow(0.03, dt);
    f.vz *= Math.pow(0.03, dt);
  }
}
export function separate() {
  for (let i = 0; i < FIGHTERS.length; i++) {
    const a = FIGHTERS[i];
    if (!a.active || a.dead > 0) continue;
    for (let j = i + 1; j < FIGHTERS.length; j++) {
      const b = FIGHTERS[j];
      if (!b.active || b.dead > 0) continue;
      const dx = b.x - a.x,
        dz = b.z - a.z,
        d2 = dx * dx + dz * dz;
      if (d2 < 0.64 && d2 > 0.0001) {
        const d = Math.sqrt(d2),
          p = (0.8 - d) * 0.5;
        const nx = dx / d,
          nz = dz / d;
        if (a.type !== 'remote') {
          a.x -= nx * p;
          a.z -= nz * p;
        }
        if (b.type !== 'remote') {
          b.x += nx * p;
          b.z += nz * p;
        }
      }
    }
  }
}
