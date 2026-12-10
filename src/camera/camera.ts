// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { keys } from '../combat/player';
import { camera } from '../core/renderer';
import { S, cam, player } from '../core/state';
import { clamp } from '../core/util';
import { mdown } from '../ui/input';
import { buildingAt } from '../world/collision';
import { fly, updFly } from './flyover';
/* ================= camera ================= */
export const camTarget = new T.Vector3(),
  camPos = new T.Vector3();
export function updCamera(dt) {
  if (S.camOverride) {
    if (camera.view && camera.view.enabled) camera.clearViewOffset();
    camera.position.copy(S.camOverride.p);
    camera.lookAt(S.camOverride.t);
    return;
  }
  if (S.mode === 'flyover' && fly) {
    updFly(dt);
    return;
  }
  if (S.mode === 'menu' || S.mode === 'wardrobe') {
    if (!mdown) cam.orbit += dt * 0.25;
    const f = player;
    const d = 3.8,
      h = 1.4;
    camPos.set(f.x + Math.sin(cam.orbit) * d, h, f.z + Math.cos(cam.orbit) * d);
    camera.position.lerp(camPos, Math.min(1, dt * 6));
    camera.lookAt(f.x, 1.0, f.z);
    camera.updateMatrixWorld();
    const W = innerWidth,
      H = innerHeight;
    if (W > 820) camera.setViewOffset(W, H, -200, 0, W, H);
    else camera.setViewOffset(W, H, 0, H * 0.2, W, H);
    return;
  }
  if (camera.view && camera.view.enabled) camera.clearViewOffset();
  if (keys.ArrowLeft) cam.yaw += dt * 1.9;
  if (keys.ArrowRight) cam.yaw -= dt * 1.9;
  if (keys.ArrowUp) cam.pitch = clamp(cam.pitch - dt * 1.2, 0.05, 1.1);
  if (keys.ArrowDown) cam.pitch = clamp(cam.pitch + dt * 1.2, 0.05, 1.1);
  const p = player;
  const k = 1 - Math.exp(-dt * 14);
  camTarget.x += (p.x - camTarget.x) * k;
  camTarget.y += (p.y + 1.55 - camTarget.y) * k;
  camTarget.z += (p.z - camTarget.z) * k;
  let dist = cam.dist;
  const cp = Math.cos(cam.pitch),
    spn = Math.sin(cam.pitch),
    sy = Math.sin(cam.yaw),
    cy = Math.cos(cam.yaw);
  const rx = cy * 0.7,
    rz = -sy * 0.7;
  for (let tries = 0; tries < 12; tries++) {
    const px = camTarget.x + sy * cp * dist + rx,
      pz = camTarget.z + cy * cp * dist + rz,
      py = camTarget.y + spn * dist;
    if (!buildingAt(px, pz, py)) break;
    dist -= 0.6;
    if (dist < 1.3) {
      dist = 1.3;
      break;
    }
  }
  camera.position.set(
    camTarget.x + sy * cp * dist + rx,
    Math.max(0.6, camTarget.y + spn * dist),
    camTarget.z + cy * cp * dist + rz,
  );
  if (S.shake > 0) {
    camera.position.x += (Math.random() - 0.5) * S.shake;
    camera.position.y += (Math.random() - 0.5) * S.shake;
    S.shake = Math.max(0, S.shake - dt * 1.6);
  }
  camera.lookAt(camTarget.x + rx, camTarget.y - 0.1, camTarget.z + rz);
}
