// Renderer, scene, main camera and the two scene lights (split from the prototype, behavior unchanged).
import * as T from 'three';
import { $, fail, isTouch } from './util';

/**
 * three.js r155+ uses physical light units. The prototype was tuned on r128's legacy units, where
 * ambient/hemisphere/directional lighting was effectively Math.PI times brighter. Every light intensity
 * in the game is multiplied by this factor so the look matches the prototype.
 */
export const LEGACY_LIGHT = Math.PI;

export const cv = $('view') as HTMLCanvasElement;
export function createRenderer() {
  try {
    // phones: no multisample antialiasing (a large share of a phone GPU's frame at native resolution)
    return new T.WebGLRenderer({ canvas: cv, antialias: !isTouch, powerPreference: 'high-performance' });
  } catch (e) {
    fail('This browser couldn’t start 3D graphics. Try another browser or device.');
    throw e;
  }
}
export const renderer = createRenderer();
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.AgXToneMapping; // filmic look locked by docs/visual/03-visual-style-guide.md
renderer.toneMappingExposure = 1.4;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap; // PCFSoftShadowMap was removed in r180; three already fell back to this
export const scene = new T.Scene();
scene.fog = new T.Fog(0xffffff, 300, 2200);
export const camera = new T.PerspectiveCamera(58, 1, 0.4, 7000);
export const hemi = new T.HemisphereLight(0xcfe0ff, 0x8d7c6c, 0.9 * LEGACY_LIGHT);
scene.add(hemi);
export const sun = new T.DirectionalLight(0xffd6a0, 2 * LEGACY_LIGHT);
sun.castShadow = true;
sun.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
{
  const sc = sun.shadow.camera;
  sc.left = -90;
  sc.right = 90;
  sc.top = 90;
  sc.bottom = -90;
  sc.near = 1;
  sc.far = 900;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.5;
}
scene.add(sun, sun.target);
export const maxAniso = Math.min(
  8,
  renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1,
);
