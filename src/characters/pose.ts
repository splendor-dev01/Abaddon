// Drives a fighter's skinned human each frame from game state: motion-capture locomotion blended by speed
// (idle, walk, run; boxing guard in combat), one-shot clips for attacks, a held jump pose in the air, and small
// procedural overlays for hits, dodge rolls, falls and the cape. Game logic (hitboxes, timing) is unchanged.
import * as T from 'three';
import { camera } from '../core/renderer';
import { TAU, clamp } from '../core/util';
import { groundAt } from '../world/district';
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
  // kerb height in the street-level district, eased so stepping up a curb is not a 16 cm pop
  const g = groundAt(f.x, f.z);
  f.gy = f.gy === undefined ? g : f.gy + (g - f.gy) * Math.min(1, dt * 14);
  r.root.position.set(f.x, f.y + f.gy + (f.dead > 0 ? 0.12 : 0), f.z);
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
}
