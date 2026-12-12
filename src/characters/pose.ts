// Drives a fighter's skinned human each frame from game state: motion-capture locomotion blended by speed
// (idle, walk, run; boxing guard in combat), one-shot clips for attacks, a held jump pose in the air, and small
// procedural overlays for hits, dodge rolls, falls and the cape. Game logic (hitboxes, timing) is unchanged.
import * as T from 'three';
import { camera } from '../core/renderer';
import { TAU, clamp } from '../core/util';
import { groundAt } from '../world/district';
export const ease = (t) => t * t * (3 - 2 * t);
const ATTACK_CLIP = { p1: 'punch', p2: 'punch_l', b1: 'punch', k: 'kick', b2: 'kick', s: 'jump', e: 'punch', h: 'guard' };
const _up = new T.Vector3(0, 1, 0);
/** Wind-up, strike at ~40% of the move, recover. */
const strikeCurve = (u: number) => (u < 0.4 ? ease(clamp(u / 0.4, 0, 1)) : 1 - ease(clamp((u - 0.4) / 0.6, 0, 1)));
/**
 * Moves with no motion-capture take of their own, built on a real clip plus bone rotations:
 * the elbow strike is the right straight punch with the forearm folded across and the shoulders turning into it;
 * the headbutt is the boxing guard with a short lean back and a sharp drive of the spine, neck and head forward.
 * `side` is the character's lateral axis in world space (+X, the character's left).
 */
export function strikeOverlay(h, k: string, u: number, side: T.Vector3) {
  if (k === 'e') {
    const a = strikeCurve(u);
    h.addWorldRot('RightForeArm', _up, 1.9 * a);
    h.addWorldRot('RightArm', side, -0.35 * a);
    h.addWorldRot('Spine1', _up, 0.55 * a);
    h.addWorldRot('Spine', side, 0.12 * a);
  } else if (k === 'h') {
    const back = u < 0.3 ? ease(u / 0.3) : 0;
    const a = strikeCurve(clamp((u - 0.15) / 0.85, 0, 1));
    const lean = 0.5 * a - 0.22 * back * (1 - a);
    h.addWorldRot('Spine', side, lean);
    h.addWorldRot('Spine1', side, lean * 0.6);
    h.addWorldRot('Neck', side, lean * 0.7);
    h.addWorldRot('Head', side, lean * 0.4);
  }
}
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
  if (f.atk && f.dead <= 0) strikeOverlay(h, f.atk.k, f.atk.t / f.atk.d.dur, _x);
  if (r.cape) {
    const a = 0.12 + Math.min(f.speed / 9, 1) * 0.85 + Math.sin(T0 * 3 + f.id) * 0.04 + (air ? 0.4 : 0);
    h.addWorldRot('Cape', _x, a);
  }
}
