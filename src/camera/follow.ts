// The game's third-person play camera, shared by the game (camera.ts) and the W 125th St vertical slice (street.html).
// Moved out of camera.ts unchanged so both use the same code: target 1.55 m above the feet, 0.7 m right shoulder
// offset, distance cam.dist (3.8-11, wheel), pitch 0.05-1.1 rad, pulled in when the boom would enter a building.
import * as T from 'three';
import { camera } from '../core/renderer';
import { S, cam } from '../core/state';
import { clamp } from '../core/util';
import { AIM_VIEW, aimDistance } from './aim-view';
import { clearBoomDistance, easeBoom } from './boom';
import { CAMERA_PREF } from './preferences';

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

const boomOrigin = { x: 0, y: 0, z: 0 }, boomDirection = { x: 0, y: 0, z: 0 };
let boomLength = 0;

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
  SHOULDER.cs += ((CAMERA_PREF.leftShoulder ? -1 : 1) * SHOULDER.side - SHOULDER.cs) * ks;
  SHOULDER.cu += (SHOULDER.up - SHOULDER.cu) * ks;
  const dist = aimDistance(AIM_VIEW, cam.dist);
  const cp = Math.cos(cam.pitch),
    spn = Math.sin(cam.pitch),
    sy = Math.sin(cam.yaw),
    cy = Math.cos(cam.yaw);
  const rx = cy * SHOULDER.cs,
    rz = -sy * SHOULDER.cs,
    ru = SHOULDER.cu;
  // Sweep the entire vector, including the shoulder shift, from the character's pivot.
  boomOrigin.x = camTarget.x; boomOrigin.y = camTarget.y; boomOrigin.z = camTarget.z;
  const bx = sy * cp * dist + rx, by = ru + spn * dist, bz = cy * cp * dist + rz;
  const length = Math.hypot(bx, by, bz) || 1;
  boomDirection.x = bx / length; boomDirection.y = by / length; boomDirection.z = bz / length;
  const clear = clearBoomDistance(boomOrigin, boomDirection, length, blocked);
  boomLength = easeBoom(boomLength, clear, dt);
  camera.position.set(camTarget.x + boomDirection.x * boomLength,
    Math.max(0.6, camTarget.y + boomDirection.y * boomLength),
    camTarget.z + boomDirection.z * boomLength);
  if (S.shake > 0) {
    // Do not shake the camera through nearby cover.
    const shake = CAMERA_PREF.reduceShake || boomLength < length - 0.05 ? 0 : S.shake;
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    S.shake = Math.max(0, S.shake - dt * 1.6);
  }
  camera.lookAt(camTarget.x + rx, camTarget.y + ru - 0.1, camTarget.z + rz);
}
