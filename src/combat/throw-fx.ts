// W5: the overhand grenade throw: wind up (the arm goes back over the shoulder, the other arm points at the target,
// the chest turns), release (the arm whips through, the body follows) and recover. Driven by f.throwT (0.75 s), which
// gunplay.ts sets when the authority accepts a throw (or predicts it online).
import * as T from 'three';

const _up = new T.Vector3(0, 1, 0);
export const THROW_DUR = 0.75;
const ease = (x: number) => x * x * (3 - 2 * x);
/** The arm pose for one frame. `side` is the character's left axis in world space (pose.ts). */
export function throwPose(h: any, f: any, side: T.Vector3, dt: number) {
  f.throwT = Math.max(0, (f.throwT || 0) - dt);
  const u = 1 - f.throwT / THROW_DUR;
  // weights of the three phases
  const wind = u < 0.38 ? ease(u / 0.38) : u < 0.52 ? 1 - ease((u - 0.38) / 0.14) : 0;
  const rel = u < 0.38 ? 0 : u < 0.52 ? ease((u - 0.38) / 0.14) : u < 0.7 ? 1 : 1 - ease((u - 0.7) / 0.3);
  // wind-up: the hand back past the ear, the elbow high, the chest turned away, the free arm out at the target
  h.addWorldRot('RightArm', side, -2.9 * wind);
  h.addWorldRot('RightForeArm', side, -1.5 * wind);
  h.addWorldRot('Spine', _up, 0.45 * wind);
  h.addWorldRot('Spine1', _up, 0.3 * wind);
  h.addWorldRot('Spine', side, -0.12 * wind);
  h.addWorldRot('LeftArm', side, -1.35 * wind);
  // release: the arm whips through forward and down, the chest turns back and folds over
  h.addWorldRot('RightArm', side, -1.45 * rel);
  h.addWorldRot('RightForeArm', side, -0.25 * rel);
  h.addWorldRot('Spine', _up, -0.3 * rel);
  h.addWorldRot('Spine', side, 0.16 * rel);
  h.addWorldRot('Spine1', side, 0.08 * rel);
  h.addWorldRot('LeftArm', side, -0.5 * rel);
}
