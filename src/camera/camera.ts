// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { keys } from '../combat/player';
import { camera } from '../core/renderer';
import { S, cam, player } from '../core/state';
import { camTarget, followCamera } from './follow';
import { mdown } from '../ui/input';
import { buildingAt } from '../world/collision';
import { fly, updFly } from './flyover';
import { driveCamera, driving } from '../vehicles/drive';
import { danceCamera } from '../ui/dance-ui';
/* ================= camera ================= */
export { camTarget };
const camPos = new T.Vector3();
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
  if (driving() && S.mode === 'play') {
    driveCamera(dt);
    return;
  }
  // a dance emote: the dance camera has the shot (ui/dance-ui.ts)
  if (S.mode === 'play' && danceCamera(dt)) return;
  followCamera(dt, player, keys, buildingAt);
}
