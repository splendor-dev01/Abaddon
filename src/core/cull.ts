// Per-object visibility for things three cannot cull by itself: instanced cars (one mesh spans the whole city) and
// skinned people (their bounds do not follow the animation). Updated once per frame right before rendering, after
// the camera has moved, so nothing pops in at the screen edge.
//
// An object is drawn when it is in the camera's view, or when it casts a shadow that can fall into the sun's shadow
// map. Everything the player can see is drawn exactly as before; only work nobody sees is skipped.
import * as T from 'three';
import { camera, sun } from './renderer';

const VIEW = new T.Frustum();
const _m = new T.Matrix4();
const _s = new T.Sphere();
let shadowOn = true;

export function updateCull(shadowNow = true) {
  camera.updateMatrixWorld();
  _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  VIEW.setFromProjectionMatrix(_m);
  shadowOn = sun.castShadow && sun.visible && shadowNow;
  if (shadowOn) {
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    sun.shadow.updateMatrices(sun);
  }
}
/**
 * Phones: only people (skinned meshes) and objects marked userData.phoneShadow draw into the shadow map. Buildings,
 * trees and street furniture would draw the near city a second time every shadow redraw; cars keep their contact
 * shadows. Changing castShadow recompiles nothing, so this runs now and then over the whole scene.
 */
let nextCasters = 0;
export function phoneCasters(scene: T.Scene, now: number) {
  if (now < nextCasters) return;
  nextCasters = now + 1000;
  scene.traverse((o: any) => {
    if (o.castShadow && !o.isSkinnedMesh && !o.isLight && !(o.userData && o.userData.phoneShadow)) o.castShadow = false;
  });
}
/** Is a sphere (centre, radius) in view, or (casts) inside the sun's shadow map? */
export function seen(x: number, y: number, z: number, r: number, casts = false) {
  _s.center.set(x, y, z);
  _s.radius = r;
  if (VIEW.intersectsSphere(_s)) return true;
  return casts && shadowOn && sun.shadow.getFrustum().intersectsSphere(_s);
}
