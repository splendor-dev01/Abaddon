// Keeps the canvas and both cameras sized to the window.
import { gCam } from '../globe/globe';
import { camera, renderer } from './renderer';
export function resize() {
  const w = innerWidth,
    h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  gCam.aspect = w / h;
  gCam.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
