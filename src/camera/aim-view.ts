// Camera presentation only. The server remains authoritative for aiming, shots and damage.
export type AimView = { requested: boolean; scope: boolean; blend: number; scopeBlend: number; zoom: number; baseFov: number };
export const AIM_VIEW: AimView = { requested: false, scope: false, blend: 0, scopeBlend: 0, zoom: 0, baseFov: 0 };

/** An exponential blend is consistent at different frame rates and never changes the player's orbit/zoom setting. */
export function advanceAimView(s: AimView, fov: number, dt: number) {
  const t = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.25)) : 0;
  if (s.requested && !s.baseFov) s.baseFov = fov;
  const k = 1 - Math.exp(-12 * t);
  s.blend += ((s.requested ? 1 : 0) - s.blend) * k;
  s.scopeBlend += ((s.requested && s.scope ? 1 : 0) - s.scopeBlend) * k;
  s.zoom += ((s.requested ? (s.scope ? 0.68 : 0.18) : 0) - s.zoom) * k;
  if (!s.requested && s.blend < 0.001 && s.zoom < 0.001) {
    const original = s.baseFov || fov;
    s.blend = s.scopeBlend = s.zoom = s.baseFov = 0;
    return original;
  }
  return s.baseFov ? s.baseFov * (1 - s.zoom) : fov;
}

export function aimDistance(s: AimView, userDistance: number) {
  const close = 2.4 + (1.4 - 2.4) * s.scopeBlend;
  return userDistance + (Math.min(userDistance, close) - userDistance) * s.blend;
}

/** Give an override, vehicle or menu its original field of view before it captures the camera. */
export function resetAimView(s: AimView, fov: number) {
  const original = s.baseFov || fov;
  s.requested = false;
  s.scope = false;
  s.blend = s.scopeBlend = s.zoom = s.baseFov = 0;
  return original;
}
