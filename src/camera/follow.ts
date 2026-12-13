// The game's third-person play camera, shared by the game (camera.ts) and the W 125th St vertical slice (street.html).
// Moved out of camera.ts unchanged so both use the same code: target 1.55 m above the feet, 0.7 m right shoulder
// offset, distance cam.dist (3.8-11, wheel), pitch 0.05-1.1 rad, pulled in when the boom would enter a building.
import * as T from 'three';
import { camera } from '../core/renderer';
import { S, cam } from '../core/state';
import { clamp } from '../core/util';

export const camTarget = new T.Vector3();
/** Over-the-shoulder framing: how far right of the character the camera sits (m) and how much higher it looks.
 * Callers set `side`/`up` (a firearm in hand moves the character left so the crosshair is clear of the body, as in
 * third-person shooters); `cs`/`cu` ease towards them. Defaults are the original 0.7 m shoulder offset. */
export const SHOULDER = { side: 0.7, up: 0, cs: 0.7, cu: 0 };

/** Mouse/touch look, as in the game: yaw -dx*0.0055, pitch +dy*0.0045 clamped to 0.05..1.1. */
export function lookBy(dx: number, dy: number) {
  cam.yaw -= dx * 0.0055;
  cam.pitch = clamp(cam.pitch + dy * 0.0045, 0.05, 1.1);
}

/**
 * Play-mode camera for one frame. `p` is the followed character (x, y = feet height, z), `keys` the held keys
 * (arrows orbit), `blocked(x, z, y)` says whether a point is inside solid geometry.
 */
export function followCamera(
  dt: number,
  p: { x: number; y: number; z: number },
  keys: Record<string, boolean>,
  blocked: (x: number, z: number, y: number) => boolean,
) {
  if (camera.view && camera.view.enabled) camera.clearViewOffset();
  if (keys.ArrowLeft) cam.yaw += dt * 1.9;
  if (keys.ArrowRight) cam.yaw -= dt * 1.9;
  if (keys.ArrowUp) cam.pitch = clamp(cam.pitch - dt * 1.2, 0.05, 1.1);
  if (keys.ArrowDown) cam.pitch = clamp(cam.pitch + dt * 1.2, 0.05, 1.1);
  const k = 1 - Math.exp(-dt * 14);
  camTarget.x += (p.x - camTarget.x) * k;
  camTarget.y += (p.y + 1.55 - camTarget.y) * k;
  camTarget.z += (p.z - camTarget.z) * k;
  const ks = 1 - Math.exp(-dt * 7);
  SHOULDER.cs += (SHOULDER.side - SHOULDER.cs) * ks;
  SHOULDER.cu += (SHOULDER.up - SHOULDER.cu) * ks;
  let dist = cam.dist;
  const cp = Math.cos(cam.pitch),
    spn = Math.sin(cam.pitch),
    sy = Math.sin(cam.yaw),
    cy = Math.cos(cam.yaw);
  const rx = cy * SHOULDER.cs,
    rz = -sy * SHOULDER.cs,
    ru = SHOULDER.cu;
  for (let tries = 0; tries < 12; tries++) {
    const px = camTarget.x + sy * cp * dist + rx,
      pz = camTarget.z + cy * cp * dist + rz,
      py = camTarget.y + ru + spn * dist;
    if (!blocked(px, pz, py)) break;
    dist -= 0.6;
    if (dist < 1.3) {
      dist = 1.3;
      break;
    }
  }
  camera.position.set(
    camTarget.x + sy * cp * dist + rx,
    Math.max(0.6, camTarget.y + ru + spn * dist),
    camTarget.z + cy * cp * dist + rz,
  );
  if (S.shake > 0) {
    camera.position.x += (Math.random() - 0.5) * S.shake;
    camera.position.y += (Math.random() - 0.5) * S.shake;
    S.shake = Math.max(0, S.shake - dt * 1.6);
  }
  camera.lookAt(camTarget.x + rx, camTarget.y + ru - 0.1, camTarget.z + rz);
}
