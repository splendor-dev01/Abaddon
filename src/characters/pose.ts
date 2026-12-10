<<<<<<< HEAD
// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { TAU, clamp, lerp } from '../core/util';
/* ================= pose ================= */
export const ease = (t) => t * t * (3 - 2 * t);
export function pose(f, dt) {
  const r = f.rig;
  const T0 = performance.now() / 1000;
  const sp = clamp(f.speed / 5.2, 0, 1.5),
    run = clamp(f.speed / 8.8, 0, 1);
  f.phase += dt * (2 + f.speed * 1.25);
  const s = Math.sin(f.phase),
    c = Math.cos(f.phase),
    A = 0.85 * Math.min(sp, 1.1);
  r.legL.rotation.x = -s * A;
  r.legR.rotation.x = s * A;
  r.shinL.rotation.x = Math.max(0, c) * 1.1 * Math.min(sp, 1);
  r.shinR.rotation.x = Math.max(0, -c) * 1.1 * Math.min(sp, 1);
  r.armL.rotation.x = s * A * 0.9;
  r.armR.rotation.x = -s * A * 0.9;
  r.foreL.rotation.x = -0.25 - sp * 0.5;
  r.foreR.rotation.x = -0.25 - sp * 0.5;
  r.armL.rotation.z = 0.1;
  r.armR.rotation.z = -0.1;
  r.torso.rotation.set(0.04 + run * 0.2, 0, 0);
  r.neck.rotation.set(-0.04 - run * 0.1, 0, 0);
  r.hips.position.y = 0.95 + Math.abs(c) * 0.04 * sp + (f.speed < 0.3 ? Math.sin(T0 * 2 + f.id) * 0.006 : 0);
  r.hips.rotation.set(0, 0, 0);
  r.root.rotation.x = 0;
  r.root.rotation.z = 0;
  if (f.combat > 0 && !f.atk && f.speed < 3) {
    r.armL.rotation.x = -0.9;
    r.armR.rotation.x = -0.9;
    r.foreL.rotation.x = -1.9;
    r.foreR.rotation.x = -1.9;
    r.armL.rotation.z = -0.2;
    r.armR.rotation.z = 0.2;
    r.torso.rotation.y = Math.sin(T0 * 3 + f.id) * 0.08;
  } else r.torso.rotation.y = 0;
  const air = f.y > 0.05;
  if (air) {
    r.legL.rotation.x = -0.7;
    r.legR.rotation.x = -0.2;
    r.shinL.rotation.x = 1;
    r.shinR.rotation.x = 0.6;
    r.armL.rotation.x = -1.2;
    r.armR.rotation.x = -1.2;
    r.armL.rotation.z = 0.8;
    r.armR.rotation.z = -0.8;
  }
  if (f.atk) {
    const a = f.atk,
      u = a.t / a.d.dur,
      k = a.k;
    if (k === 'p1' || k === 'p2' || k === 'b1') {
      const left = k === 'p2',
        R = left ? r.armL : r.armR,
        F = left ? r.foreL : r.foreR,
        O = left ? r.armR : r.armL,
        OF = left ? r.foreR : r.foreL;
      let ext;
      if (u < 0.3) ext = -ease(u / 0.3) * 0.35;
      else if (u < 0.55) ext = -0.35 + ease((u - 0.3) / 0.25) * 1.35;
      else ext = 1 - ease((u - 0.55) / 0.45);
      R.rotation.x = lerp(0.5, -1.6, clamp((ext + 0.35) / 1.35, 0, 1));
      F.rotation.x = lerp(-1.5, -0.1, clamp(ext, 0, 1));
      R.rotation.z = left ? 0.1 : -0.1;
      O.rotation.x = -0.8;
      OF.rotation.x = -1.7;
      r.torso.rotation.y = (left ? 1 : -1) * 0.42 * ext;
      r.hips.rotation.y = (left ? -1 : 1) * 0.15 * ext;
      r.torso.rotation.x = 0.12;
    } else if (k === 'k' || k === 'b2') {
      let w;
      if (u < 0.3) w = ease(u / 0.3) * 0.6;
      else if (u < 0.55) w = lerp(0.6, -1.5, ease((u - 0.3) / 0.25));
      else w = lerp(-1.5, 0, ease((u - 0.55) / 0.45));
      r.legR.rotation.x = w;
      r.shinR.rotation.x = u >= 0.3 && u < 0.55 ? 0.1 : 0.7;
      r.legL.rotation.x = 0.15;
      r.torso.rotation.x = 0.04 - (u >= 0.3 && u < 0.6 ? 0.35 : 0.05);
      r.armL.rotation.x = -0.5;
      r.armR.rotation.x = 0.4;
      r.armL.rotation.z = 0.9;
      r.armR.rotation.z = -0.9;
    } else if (k === 's') {
      const w = u < 0.4 ? ease(u / 0.4) : 1 - ease((u - 0.4) / 0.6);
      r.armL.rotation.x = -2.7 * w;
      r.armR.rotation.x = -2.7 * w;
      r.armL.rotation.z = 0.5 * w;
      r.armR.rotation.z = -0.5 * w;
      r.foreL.rotation.x = -0.2;
      r.foreR.rotation.x = -0.2;
      r.hips.position.y = 0.95 - 0.18 * (u < 0.3 ? ease(u / 0.3) : 0) + 0.2 * (u > 0.3 ? w : 0);
      r.legL.rotation.x = -0.5 * (u < 0.3 ? u / 0.3 : 1);
      r.legR.rotation.x = 0.5 * (u < 0.3 ? u / 0.3 : 1);
      r.shinL.rotation.x = 0.6;
      r.shinR.rotation.x = 0.6;
    }
  }
  if (f.hurt > 0) {
    const w = f.hurt / 0.3;
    r.torso.rotation.x = -0.5 * w;
    r.neck.rotation.x = 0.35 * w;
    r.armL.rotation.x = 0.6 * w;
    r.armR.rotation.x = 0.6 * w;
  }
  if (f.dodge > 0) {
    const u = 1 - f.dodge / 0.3;
    r.root.rotation.x = u * TAU * (f.dodgeDir || 1);
    r.hips.position.y = 0.7;
    r.legL.rotation.x = -1.4;
    r.legR.rotation.x = -1.4;
    r.shinL.rotation.x = 1.6;
    r.shinR.rotation.x = 1.6;
    r.armL.rotation.x = -1.4;
    r.armR.rotation.x = -1.4;
    r.foreL.rotation.x = -1.5;
    r.foreR.rotation.x = -1.5;
  }
  if (f.dead > 0) {
    const u = clamp(f.deadT / 0.55, 0, 1);
    r.root.rotation.x = -ease(u) * (Math.PI / 2);
    r.hips.position.y = 0.95 - ease(u) * 0.55;
    r.legL.rotation.x = 0.2;
    r.legR.rotation.x = -0.1;
    r.armL.rotation.z = 1.2 * u;
    r.armR.rotation.z = -1.2 * u;
  }
  if (r.cape) {
    r.cape.rotation.x = 0.12 + Math.min(f.speed / 9, 1) * 0.85 + Math.sin(T0 * 3 + f.id) * 0.04 + (air ? 0.4 : 0);
  }
  r.root.position.set(f.x, f.y + (f.dead > 0 ? 0.12 : 0), f.z);
  r.root.rotation.y = f.yaw;
=======
// Drives a fighter's skinned human each frame from game state: motion-capture locomotion blended by speed
// (idle, walk, run; boxing guard in combat), one-shot clips for attacks, a held jump pose in the air, and small
// procedural overlays for hits, dodge rolls, falls and the cape. Game logic (hitboxes, timing) is unchanged.
import * as T from 'three';
import { camera } from '../core/renderer';
import { TAU, clamp } from '../core/util';
export const ease = (t) => t * t * (3 - 2 * t);
const ATTACK_CLIP = { p1: 'punch', p2: 'punch_l', b1: 'punch', k: 'kick', b2: 'kick', s: 'jump' };
const _x = new T.Vector3(),
  _q = new T.Quaternion();
export function pose(f, dt) {
  const r = f.rig,
    h = r.human;
  const T0 = performance.now() / 1000;
  f.phase += dt * (2 + f.speed * 1.25);
  const cs = h.meta.clipSpeed || {},
    walkV = cs.walk || 1.6,
    runV = cs.run || 3.5;
  const sp = f.speed,
    air = f.y > 0.05 && f.dead <= 0,
    combat = f.combat > 0 && !f.atk && sp < 3;
  // ---- locomotion
  const w: Record<string, number> = {};
  const idleClip = combat ? 'guard' : 'idle';
  if (air || f.dodge > 0) {
    // held pose below
  } else if (sp < 0.25) w[idleClip] = 1;
  else if (sp < walkV) {
    const k = clamp((sp - 0.25) / (walkV * 0.6), 0, 1);
    w[idleClip] = 1 - k;
    w.walk = k;
  } else {
    const k = clamp((sp - walkV * 1.15) / (runV - walkV * 1.15), 0, 1);
    w.walk = 1 - k;
    w.run = k;
  }
  h.blend(w, { walk: clamp(sp / walkV, 0.6, 1.8), run: clamp(sp / runV, 0.8, 2.3) });
  // ---- attacks: one clip per attack, stretched to the attack's game duration
  if (f.atk && f.atk !== r.lastAtk && f.dead <= 0) {
    r.lastAtk = f.atk;
    h.playOnce(ATTACK_CLIP[f.atk.k] || 'punch', f.atk.d.dur);
  } else if (!f.atk && r.lastAtk) {
    r.lastAtk = null;
    if (h.oneShot) h.oneShot.fadeOut(0.12);
  }
  // ---- held poses: airborne and dodge use the crouched take-off of the jump clip
  if ((air || f.dodge > 0) && !f.atk) h.hold('jump', f.dodge > 0 ? 0.55 : 0.85);
  else h.release('jump');
  h.mixer.update(dt);
  // ---- root
  r.root.rotation.x = 0;
  r.root.rotation.z = 0;
  if (f.dodge > 0) r.root.rotation.x = (1 - f.dodge / 0.3) * TAU * (f.dodgeDir || 1);
  if (f.dead > 0) {
    const u = clamp(f.deadT / 0.55, 0, 1);
    r.root.rotation.x = -ease(u) * (Math.PI / 2);
  }
  r.root.position.set(f.x, f.y + (f.dead > 0 ? 0.12 : 0), f.z);
  h.setShadow(Math.hypot(f.x - camera.position.x, f.z - camera.position.z) < 45);
  r.root.rotation.y = f.yaw;
  r.root.updateMatrixWorld();
  // character's lateral axis (+X is the character's left) in world space
  _x.set(1, 0, 0).applyQuaternion(r.root.getWorldQuaternion(_q));
  if (f.hurt > 0) {
    const k = f.hurt / 0.3;
    h.addWorldRot('Spine', _x, -0.35 * k);
    h.addWorldRot('Neck', _x, 0.3 * k);
  }
  if (r.cape) {
    const a = 0.12 + Math.min(f.speed / 9, 1) * 0.85 + Math.sin(T0 * 3 + f.id) * 0.04 + (air ? 0.4 : 0);
    h.addWorldRot('Cape', _x, a);
  }
>>>>>>> origin/main
}
