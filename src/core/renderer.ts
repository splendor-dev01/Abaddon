// Renderer, scene, main camera and the two scene lights (split from the prototype, behavior unchanged).
import * as T from 'three';
import { $, fail, isTouch } from './util';

export const cv = $('view') as HTMLCanvasElement;
export function createRenderer() {
  try {
    return new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    fail('This browser couldn’t start 3D graphics. Try another browser or device.');
    throw e;
  }
}
export const renderer = createRenderer();
renderer.outputEncoding = T.sRGBEncoding;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
export const scene = new T.Scene();
scene.fog = new T.Fog(0xffffff, 300, 2200);
export const camera = new T.PerspectiveCamera(58, 1, 0.4, 7000);
export const hemi = new T.HemisphereLight(0xcfe0ff, 0x8d7c6c, 0.9);
scene.add(hemi);
export const sun = new T.DirectionalLight(0xffd6a0, 2);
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
