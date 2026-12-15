// Visual ground correction for the reference-based Heroes and male villain during grounded locomotion and strikes.
// Call after animation overlays; disable for jump/fall/dodge and reset before changing models.
import * as T from 'three';

export function makeMaleStudyGrounder(h: any) {
  const shoes = h.model.getObjectByName('duo_shoes') as T.SkinnedMesh;
  if (!shoes?.isSkinnedMesh) throw new Error('Male study shoes are missing');
  const position = shoes.geometry.getAttribute('position');
  let sole = Infinity;
  for (let i = 0; i < position.count; i++) sole = Math.min(sole, position.getY(i));
  // Retain sole and toe-edge vertices from both shoes; evaluate a bounded subset every frame.
  const candidates: number[] = [];
  for (let i = 0; i < position.count; i++) if (position.getY(i) < sole + 0.025) candidates.push(i);
  const stride = Math.max(1, Math.ceil(candidates.length / 64));
  const indices = candidates.filter((_, i) => i % stride === 0);
  if (indices.length < 2) throw new Error('Male study sole samples missing');
  const v = new T.Vector3();
  let applied = 0;
  return {
    sampleCount: indices.length,
    // baseY is the world-floor level of the model root before this correction.
    update(baseY: number, enabled = true, allowFlight = false) {
      h.root.position.y -= applied;
      applied = 0;
      if (!enabled) return 0;
      h.root.updateMatrixWorld(true);
      shoes.skeleton.update();
      let bottom = Infinity;
      for (const i of indices) {
        shoes.getVertexPosition(i, v);
        shoes.localToWorld(v);
        bottom = Math.min(bottom, v.y);
      }
      if (!Number.isFinite(bottom)) throw new Error('Invalid male study foot pose');
      // Bounded correction: do not disturb the physical fighter or let a bad pose move the mesh excessively.
      const offset = baseY - 0.004 - bottom;
      // Running can have a real airborne phase: lift feet out of the floor but never pin a flight frame down.
      applied = T.MathUtils.clamp(allowFlight ? Math.max(0, offset) : offset, -0.12, 0.12);
      h.root.position.y += applied;
      h.root.updateMatrixWorld(true);
      return applied;
    },
    reset() { h.root.position.y -= applied; applied = 0; },
  };
}
