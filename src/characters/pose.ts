// Drives a fighter's skinned human each frame from game state: motion-capture locomotion blended by speed
// (idle, walk, run; boxing guard in combat), one-shot clips for attacks, a held jump pose in the air, and small
// procedural overlays for hits, dodge rolls, falls and the cape. Game logic (hitboxes, timing) is unchanged.
import * as T from 'three';
import { camera } from '../core/renderer';
import { TAU, clamp } from '../core/util';
import { groundAt } from '../world/district';
import { poseGun, restoreGunPose } from '../combat/guns';
import { shieldPose } from '../combat/shields-fx';
import { throwPose } from '../combat/throw-fx';
import { relicPose } from '../combat/relic-pose';
import { danceOverlay, restoreDance } from './dances';
import { makeMaleStudyGrounder } from './male-grounding';
export const ease = (t) => t * t * (3 - 2 * t);
const ATTACK_CLIP = {
  p1: 'punch',
  p2: 'punch_l',
  b1: 'punch',
  k: 'kick',
  b2: 'kick',
  s: 'jump',
  e: 'punch',
  h: 'guard',
  hk: 'punch',
};
const _up = new T.Vector3(0, 1, 0);
/** Height of the dodge roll's pivot above the feet (m): about the hips of a tucked body. */
const ROLL_C = 0.62;
/** 0 before a0, rises to 1 at a1 (fast, eased), holds, falls back to 0 between b0 and b1. */
const env = (u: number, a0: number, a1: number, b0: number, b1: number) =>
  u < a1 ? ease(clamp((u - a0) / (a1 - a0), 0, 1)) : 1 - ease(clamp((u - b0) / (b1 - b0), 0, 1));
const _pa = new T.Vector3(),
  _pb = new T.Vector3(),
  _cur = new T.Vector3(),
  _qa = new T.Quaternion(),
  _qi = new T.Quaternion(),
  _wq = new T.Quaternion(),
  _pq2 = new T.Quaternion(),
  _fw = new T.Vector3(),
  _d1 = new T.Vector3(),
  _d2 = new T.Vector3(),
  _d3 = new T.Vector3();
/**
 * Point a limb segment (bone -> child joint) along a world direction, blended by w, on top of the animated pose. This
 * is what makes a strike reach where it should: the clip gives the rhythm, the aim gives the extension.
 */
function aim(h, bone: string, child: string, dir: T.Vector3, w: number) {
  const b = h.bones[bone],
    c = h.bones[child];
  if (!b || !c || !b.parent || w <= 0.001) return;
  b.getWorldPosition(_pa);
  c.getWorldPosition(_pb);
  _cur.subVectors(_pb, _pa).normalize();
  _qa.setFromUnitVectors(_cur, dir);
  _qi.identity().slerp(_qa, Math.min(1, w));
  b.getWorldQuaternion(_wq).premultiply(_qi);
  b.parent.getWorldQuaternion(_pq2);
  b.quaternion.copy(_pq2.invert().multiply(_wq));
  b.updateMatrixWorld(true);
}
/** Unit vector f*a + s*b + up*c (forward, the character's left, up). */
const dirOf = (out: T.Vector3, f: T.Vector3, s: T.Vector3, a: number, b: number, c: number) =>
  out.copy(f).multiplyScalar(a).addScaledVector(s, b).addScaledVector(_up, c).normalize();
/**
 * Strikes, built on the motion-capture clips (which give the rhythm) with the limbs aimed so each blow lands where a
 * real one would, timed so the full extension is the moment the game deals the damage:
 * - punches: from the guard the fist drives straight out at head height, the arm fully extended, the shoulder and hips
 *   turning into it and the weight going forward, then snaps back to the guard;
 * - kick: the knee comes up to hip height (chamber), the leg snaps out straight at waist-to-chest height while the upper
 *   body leans back for balance, then re-chambers and comes down;
 * - elbow: the arm cocks out to the side, then the torso whips round and the elbow, forearm folded across the chest,
 *   swings through at face height;
 * - headbutt: both hands reach out and grab the opponent's head, the body pulls back, then the spine, neck and head drive
 *   forward and down through the target.
 * `side` is the character's lateral axis in world space (+X, the character's left); forward is the character's +Z.
 */
export function strikeOverlay(h, k: string, u: number, side: T.Vector3) {
  const root = h.bones.Hips;
  if (!root) return;
  // forward = up x left... with +X the character's left and +Y up, forward (+Z) is left x up
  _fw.crossVectors(side, _up).normalize();
  if (k === 'p1' || k === 'p2' || k === 'b1') {
    const right = k !== 'p2',
      sg = right ? 1 : -1;
    const ext = env(u, 0.06, 0.34, 0.5, 0.88);
    h.addWorldRot('Spine', _up, 0.3 * ext * sg);
    h.addWorldRot('Spine1', _up, 0.24 * ext * sg);
    h.addWorldRot('Spine', side, 0.14 * ext);
    root.updateMatrixWorld(true);
    const S = right ? 'Right' : 'Left';
    // straight out from the shoulder at head height, slightly in towards the centre line
    dirOf(_d1, _fw, side, 1, 0.13 * sg, 0.04);
    aim(h, S + 'Arm', S + 'ForeArm', _d1, 0.96 * ext);
    aim(h, S + 'ForeArm', S + 'Hand', _d1, 0.98 * ext);
  } else if (k === 'k' || k === 'b2') {
    const lift = env(u, 0.02, 0.22, 0.66, 0.94);
    const ext = env(u, 0.2, 0.38, 0.52, 0.7);
    h.addWorldRot('Spine', side, -0.32 * lift);
    h.addWorldRot('Spine1', side, -0.14 * lift);
    h.addWorldRot('Spine', _up, -0.18 * lift);
    root.updateMatrixWorld(true);
    // thigh: forward and level in the chamber, rising to waist-chest height at full extension
    dirOf(_d1, _fw, side, 1, 0.04, -0.05)
      .lerp(dirOf(_d3, _fw, side, 0.9, 0.02, 0.42), ext)
      .normalize();
    aim(h, 'RightUpLeg', 'RightLeg', _d1, 0.97 * lift);
    // shin: folded under the knee in the chamber, in line with the thigh at full extension
    dirOf(_d2, _fw, side, -0.3, 0, -1).lerp(_d1, ext).normalize();
    aim(h, 'RightLeg', 'RightFoot', _d2, 0.97 * lift);
    // toes pointed through the kick
    dirOf(_d3, _fw, side, 0.2, 0, -1).lerp(_d1, ext).normalize();
    aim(h, 'RightFoot', 'RightToeBase', _d3, 0.8 * lift);
  } else if (k === 'e') {
    const w = env(u, 0.04, 0.3, 0.52, 0.88);
    const sw = env(u, 0.14, 0.38, 0.52, 0.88); // the swing itself
    h.addWorldRot('Spine', _up, (0.42 * sw - 0.2 * (w - sw)) * 1);
    h.addWorldRot('Spine1', _up, 0.32 * sw - 0.12 * (w - sw));
    h.addWorldRot('Spine', side, 0.12 * sw);
    root.updateMatrixWorld(true);
    // upper arm: cocked out to the right, then swung forward at shoulder height (the elbow leads)
    dirOf(_d1, _fw, side, 0.1, -1, 0.08)
      .lerp(dirOf(_d3, _fw, side, 1, -0.08, 0.1), sw)
      .normalize();
    aim(h, 'RightArm', 'RightForeArm', _d1, 0.95 * w);
    // forearm: folded tight across the chest, the fist at the left shoulder
    dirOf(_d2, _fw, side, 0.6, 0.2, 0.35)
      .lerp(dirOf(_d3, _fw, side, -0.25, 1, 0.12), sw)
      .normalize();
    aim(h, 'RightForeArm', 'RightHand', _d2, 0.95 * w);
  } else if (k === 'hk') {
    // W2: the hook. The arm stays bent at about ninety degrees, elbow up at shoulder height; the power comes from the
    // hips and shoulders turning, so the whole torso whips round and carries the fist into the side of the head.
    const w = env(u, 0.04, 0.26, 0.55, 0.9);
    const sw = env(u, 0.12, 0.4, 0.55, 0.9);
    h.addWorldRot('Spine', _up, 0.5 * sw - 0.22 * (w - sw));
    h.addWorldRot('Spine1', _up, 0.36 * sw - 0.14 * (w - sw));
    h.addWorldRot('Spine', side, 0.08 * sw);
    root.updateMatrixWorld(true);
    // upper arm: out to the right at shoulder height, swinging round to the front
    dirOf(_d1, _fw, side, 0.2, -1, 0.1)
      .lerp(dirOf(_d3, _fw, side, 0.85, -0.45, 0.12), sw)
      .normalize();
    aim(h, 'RightArm', 'RightForeArm', _d1, 0.95 * w);
    // forearm: square to the upper arm, pointing across the body to the target's head
    dirOf(_d2, _fw, side, 0.85, 0.35, 0.12)
      .lerp(dirOf(_d3, _fw, side, 0.45, 0.95, 0.1), sw)
      .normalize();
    aim(h, 'RightForeArm', 'RightHand', _d2, 0.95 * w);
  } else if (k === 'h') {
    const grab = env(u, 0, 0.24, 0.72, 0.96);
    const back = env(u, 0.06, 0.28, 0.3, 0.42);
    const drive = env(u, 0.3, 0.46, 0.56, 0.9);
    // the torso stays fairly upright (about 20 degrees forward at the blow); the neck and head snap through, the step in
    // (the move's lunge) carries the body weight behind the forehead. About 50 degrees in all, 25 back in the wind-up.
    h.addWorldRot('Spine', side, 0.2 * drive - 0.14 * back);
    h.addWorldRot('Spine1', side, 0.14 * drive - 0.1 * back);
    h.addWorldRot('Neck', side, 0.3 * drive - 0.12 * back);
    h.addWorldRot('Head', side, 0.24 * drive - 0.08 * back);
    root.updateMatrixWorld(true);
    // both hands up and out to the opponent's head, closing in behind it
    for (const [S, sg] of [
      ['Right', 1],
      ['Left', -1],
    ] as const) {
      dirOf(_d1, _fw, side, 1, 0.12 * sg, 0.32);
      aim(h, S + 'Arm', S + 'ForeArm', _d1, 0.9 * grab);
      dirOf(_d2, _fw, side, 0.75, 0.55 * sg, 0.3);
      aim(h, S + 'ForeArm', S + 'Hand', _d2, 0.9 * grab);
    }
  }
}
const _x = new T.Vector3(),
  _q = new T.Quaternion();
/** Play a one-shot reaction clip for `dur` seconds (it then fades out in pose()). Attacks take precedence. */
function react(h, r, n: string, dur: number) {
  h.playOnce(n, dur);
  r.react = { n, t: dur };
}
/**
 * W2: the body answers the blow that landed, the way it does in a real fight (and in the owner's reference videos):
 * a straight punch snaps the head back along the line of the punch, a hook turns the head and neck sideways, a kick to
 * the body folds the torso over it, a headbutt throws the head back hard. A fast snap, then the slower recovery.
 */
const _bd = new T.Vector3(),
  _ax = new T.Vector3();
function hitReaction(h, f) {
  const max = f.hurtMax || 0.34;
  const u = clamp(1 - f.hurt / max, 0, 1);
  const snap = u < 0.14 ? ease(u / 0.14) : 1 - ease((u - 0.14) / 0.86);
  _bd.set(f.hitX, 0, f.hitZ).normalize(); // from the attacker towards this body
  _ax.crossVectors(_up, _bd).normalize(); // rotating about this tips a bone along the blow
  const k = f.hitK;
  if (k === 'k' || k === 'b2') {
    // winded: folded over the kick, head down, knees giving a little
    h.addWorldRot('Spine', _ax, -0.42 * snap);
    h.addWorldRot('Spine1', _ax, -0.3 * snap);
    h.addWorldRot('Neck', _ax, -0.18 * snap);
  } else if (k === 'hk' || k === 'e') {
    // the head is turned by the blow and the neck follows; the shoulders lean away
    const sg = f.hitS || 1;
    h.addWorldRot('Head', _up, 0.62 * snap * sg);
    h.addWorldRot('Neck', _up, 0.3 * snap * sg);
    h.addWorldRot('Neck', _ax, 0.22 * snap);
    h.addWorldRot('Spine1', _ax, 0.16 * snap);
  } else if (k === 'h') {
    h.addWorldRot('Head', _ax, 0.75 * snap);
    h.addWorldRot('Neck', _ax, 0.45 * snap);
    h.addWorldRot('Spine1', _ax, 0.2 * snap);
  } else if (k === 's') {
    h.addWorldRot('Spine', _ax, 0.38 * snap);
    h.addWorldRot('Spine1', _ax, 0.2 * snap);
  } else {
    // a straight punch to the face: the head snaps back along the punch, the chin up, the body rocks back with it
    h.addWorldRot('Head', _ax, 0.55 * snap);
    h.addWorldRot('Neck', _ax, 0.35 * snap);
    h.addWorldRot('Spine1', _ax, 0.14 * snap);
    h.addWorldRot('Spine', _ax, 0.08 * snap);
  }
}
export function pose(f, dt) {
  const r = f.rig,
    h = r.human;
  // Undo the previous per-frame visual foot correction before updating the root.
  if (r._maleStudyGrounder) r._maleStudyGrounder.reset();
  // put back the arms the weapon IK moved last frame (the mixer may not rewrite a bone whose clip value is unchanged)
  if (f.gs) restoreGunPose(f);
  restoreDance(h);
  const T0 = performance.now() / 1000;
  f.phase += dt * (2 + f.speed * 1.25);
  const cs = h.meta.clipSpeed || {},
    walkV = cs.walk || 1.6,
    runV = cs.run || 3.5;
  const sp = f.speed,
    air = f.y > 0.05 && f.dead <= 0,
    combat = f.combat > 0 && !f.atk && sp < 3;
  const A = h.actions,
    downClip = A.down && f.dead > 0;
  // turning on the spot: how fast the body is turning (rad/s)
  let dyaw = r.lastYaw === undefined ? 0 : f.yaw - r.lastYaw;
  dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)) / Math.max(dt, 1e-3);
  r.lastYaw = f.yaw;
  r.turnV = (r.turnV || 0) + (dyaw - (r.turnV || 0)) * Math.min(1, dt * 10);
  // ---- locomotion
  const w: Record<string, number> = {};
  const idleClip = combat && !f.dance ? 'guard' : 'idle';
  if (air || f.dodge > 0) {
    // held pose below
  } else if (downClip) {
    // held pose below
  } else if (sp < 0.25) {
    // turning in place: step round (the faction characters have motion-captured turn steps)
    const tv = Math.abs(r.turnV);
    const k = A.turn_a && !combat ? clamp((tv - 0.9) / 1.5, 0, 1) : 0;
    w[idleClip] = 1 - k;
    if (k > 0) w[r.turnV > 0 ? 'turn_a' : 'turn_b'] = k;
  } else if (sp < walkV) {
    const k = clamp((sp - 0.25) / (walkV * 0.6), 0, 1);
    w[idleClip] = 1 - k;
    w.walk = k;
  } else {
    const k = clamp((sp - walkV * 1.15) / (runV - walkV * 1.15), 0, 1);
    w.walk = 1 - k;
    w.run = k;
    // sprinting: the faster run take, leaning further forward, above running speed
    if (A.sprint && sp > runV * 1.25) {
      const s = clamp((sp - runV * 1.25) / (runV * 0.6), 0, 1);
      w.run = k * (1 - s);
      w.sprint = s;
    }
  }
  const sprintV = cs.sprint || runV * 1.1;
  h.blend(w, {
    walk: clamp(sp / walkV, 0.6, 1.8),
    run: clamp(sp / runV, 0.8, 2.3),
    sprint: clamp(sp / sprintV, 0.8, 2.0),
    turn_a: clamp(Math.abs(r.turnV) / 1.6, 0.7, 1.8),
    turn_b: clamp(Math.abs(r.turnV) / 1.6, 0.7, 1.8),
  });
  // ---- reactions (faction characters): landing after a real fall, a flinch on every new hit, getting up after a
  // knock-down. Each runs once and then fades back to the locomotion.
  if (!air && r.wasAir && r.airT > 0.35 && A.land && !f.atk && f.dead <= 0) react(h, r, 'land', 0.5);
  if (f.hurt > 0 && !(r.lastHurt > 0) && A.hit && !f.atk && f.dead <= 0) react(h, r, 'hit', 0.42);
  if (f.dead <= 0 && r.wasDown && A.getup && Math.hypot(f.x - r.downX, f.z - r.downZ) < 3) react(h, r, 'getup', 1.6);
  if (!air) r.airT = 0;
  else r.airT = (r.airT || 0) + dt;
  r.wasAir = air;
  r.lastHurt = f.hurt;
  if (r.react) {
    r.react.t -= dt;
    if (r.react.t <= 0 || f.atk) {
      if (A[r.react.n]) A[r.react.n].fadeOut(0.18);
      r.react = null;
    }
  }
  // ---- knocked down: the motion-captured fall on the face, then lying still
  if (downClip) {
    if (!r.wasDown) {
      r.downX = f.x;
      r.downZ = f.z;
    }
    const d = A.down.getClip().duration;
    h.hold('down', Math.min(f.deadT * 1.25, d - 0.02));
  } else if (r.wasDown) h.release('down');
  r.wasDown = !!downClip;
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
  // yaw first, then the tip about the character's own left-right axis (with the default XYZ order the tip was about the
  // world's X axis: a sideways cartwheel for most headings)
  r.root.rotation.order = 'YXZ';
  r.root.rotation.x = 0;
  r.root.rotation.z = 0;
  // dodge roll: one full forward roll about the body's centre (ROLL_C above the feet), not about the feet, so the head
  // never goes under the street; the body is tucked by the crouched jump pose held above
  let rollA = 0;
  if (f.dodge > 0) {
    const u = clamp(1 - f.dodge / 0.3, 0, 1);
    rollA = u * u * (3 - 2 * u) * TAU * (f.dodgeDir || 1);
    r.root.rotation.x = rollA;
  }
  if (f.dead > 0 && !downClip) {
    const u = clamp(f.deadT / 0.55, 0, 1);
    r.root.rotation.x = -ease(u) * (Math.PI / 2);
  }
  // kerb height in the street-level district, eased so stepping up a curb is not a 16 cm pop
  const g = groundAt(f.x, f.z);
  f.gy = f.gy === undefined ? g : f.gy + (g - f.gy) * Math.min(1, dt * 14);
  r.root.position.set(f.x, f.y + f.gy + (f.dead > 0 && !downClip ? 0.12 : 0), f.z);
  if (rollA) {
    // keep the pivot (ROLL_C up from the feet) where it is while the body turns over it
    const s = Math.sin(rollA),
      c = Math.cos(rollA);
    r.root.position.x -= ROLL_C * s * Math.sin(f.yaw);
    r.root.position.z -= ROLL_C * s * Math.cos(f.yaw);
    r.root.position.y += ROLL_C * (1 - c);
  }
  h.setShadow(Math.hypot(f.x - camera.position.x, f.z - camera.position.z) < 45);
  r.root.rotation.y = f.yaw;
  r.root.updateMatrixWorld();
  // a dance emote (characters/dances.ts): the whole body, on top of the idle clip
  const dancing = f.dead <= 0 && !air && danceOverlay(f, h, r.root, dt);
  // character's lateral axis (+X is the character's left) in world space
  _x.set(1, 0, 0).applyQuaternion(r.root.getWorldQuaternion(_q));
  if (f.hurt > 0) {
    if (f.hitK !== undefined && (f.hitX || f.hitZ)) hitReaction(h, f);
    else {
      const k = f.hurt / 0.3;
      h.addWorldRot('Spine', _x, -0.35 * k);
      h.addWorldRot('Neck', _x, 0.3 * k);
    }
  }
  if (f.dodge > 0) {
    // tuck for the roll: back and neck curl forward, thighs come up to the chest (on top of the crouched jump pose), so
    // the body is a ball that rolls over its own back instead of a stiff body cartwheeling through the street
    const u = clamp(1 - f.dodge / 0.3, 0, 1),
      k = clamp(Math.min(u, 1 - u) * 7, 0, 1);
    h.addWorldRot('Spine', _x, 0.55 * k);
    h.addWorldRot('Spine1', _x, 0.45 * k);
    h.addWorldRot('Neck', _x, 0.5 * k);
    h.addWorldRot('LeftUpLeg', _x, -0.9 * k);
    h.addWorldRot('RightUpLeg', _x, -0.9 * k);
    h.addWorldRot('LeftLeg', _x, 1.1 * k);
    h.addWorldRot('RightLeg', _x, 1.1 * k);
  }
  if (f.atk && f.dead <= 0) strikeOverlay(h, f.atk.k, f.atk.t / f.atk.d.dur, _x);
  // the weapon in hand: arms onto it (IK), recoil, reloads (combat/guns.ts)
  if (f.gs && f.gs.held && !dancing) poseGun(f, dt, !!f.gunRaise);
  // dancing: the weapon is away (slung) until the dance ends and poseGun shows it again
  else if (dancing && f.gs && f.gs.held) f.gs.held.root.visible = false;
  // W4: the arm that holds a raised shield; an attacker hurt by a combat shield clutching the hand or foot
  if (f.dead <= 0 && !dancing && (f.shRaise > 0.01 || f.ouchT > 0)) shieldPose(h, f, _x);
  // W5: throwing a grenade
  if (f.throwT > 0) f.dead <= 0 && !dancing ? throwPose(h, f, _x, dt) : (f.throwT = 0);
  // W8: the Dawnstone held up
  if (f.relicUp > 0 && f.dead <= 0 && !dancing) relicPose(h, f, _x);
  if ((h.base === 'male_villain' || h.base === 'hero_male_white' || h.base === 'hero_female_white') && !h.standIn) {
    r._maleStudyGrounder ||= makeMaleStudyGrounder(h);
    const grounded = !air && f.dead <= 0 && f.dodge <= 0 && !dancing;
    r._maleStudyGrounder.update(r.root.position.y, grounded, sp >= runV * 1.15);
  }
  if (r.cape) {
    const a = 0.12 + Math.min(f.speed / 9, 1) * 0.85 + Math.sin(T0 * 3 + f.id) * 0.04 + (air ? 0.4 : 0);
    h.addWorldRot('Cape', _x, a);
  }
}
