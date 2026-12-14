// W8: raising the Dawnstone (ui/relic-ui.ts sets f.relicUp from the authority's view): both arms straight up, the stone
// held over the head, the head tipped back to look at it. `side` is the character's left axis (pose.ts).
import type * as T from 'three';

export function relicPose(h: any, f: any, side: T.Vector3) {
  const k = f.relicUp || 0;
  if (k <= 0) return;
  h.addWorldRot('LeftArm', side, -2.85 * k);
  h.addWorldRot('RightArm', side, -2.85 * k);
  h.addWorldRot('LeftForeArm', side, -0.25 * k);
  h.addWorldRot('RightForeArm', side, -0.25 * k);
  h.addWorldRot('Neck', side, -0.35 * k);
  h.addWorldRot('Spine1', side, -0.08 * k);
}
