// Compile guard: no frame ever waits for a shader to compile.
//
// three compiles a material's shader the first time something using it is drawn, and the draw waits for it: on a
// phone GPU that is 50-300 ms, a visible freeze (the first explosion, the first fire, a car type seen for the first
// time). The loading screen compiles everything in the scene then (core/warmup.ts), but effects made later are new.
// So: whenever something is added to the scene, its shaders start compiling straight away. If any of them is not
// ready yet, the object stays hidden until it is (a frame or two later), instead of the frame waiting for it. On
// devices with parallel shader compilation (KHR_parallel_shader_compile: most Chrome, Edge and Android browsers) the
// compile then happens off the main thread entirely. Objects whose shaders are already compiled are never held back.
import * as T from 'three';
import { renderer } from './renderer';

import { forTarget } from './warmup';
export const GUARD = { held: 0, compiled: 0, parallel: false, on: true };
const known = new WeakSet<T.Material>();
const mats: T.Material[] = [];

function ready(m: T.Material) {
  const p: any = (renderer.properties.get(m) as any).currentProgram;
  return !p || p.isReady();
}
export function guardCompiles(scene: T.Scene, camera: T.Camera) {
  GUARD.parallel = renderer.extensions.get('KHR_parallel_shader_compile') !== null;
  // production: do not ask the driver for each new shader's status the moment it is first used (it blocks until the
  // compile finishes); errors still show as a missing object, and dev builds keep the check
  if ((import.meta as any).env?.PROD) renderer.debug.checkShaderErrors = false;
  scene.addEventListener('childadded', (e: any) => {
    const o: T.Object3D = e.child;
    if (!GUARD.on || !o || !o.visible || (o.userData && o.userData.noGuard)) return;
    mats.length = 0;
    o.traverse((x: any) => {
      const m = x.material;
      if (!m) return;
      for (const mm of Array.isArray(m) ? m : [m]) if (!known.has(mm)) mats.push(mm);
    });
    if (!mats.length) return;
    for (const m of mats) known.add(m);
    let wait = false;
    try {
      forTarget(() => renderer.compile(o, camera, scene)); // shaders already compiled are reused; only new ones start compiling
      for (const m of mats) if (!ready(m)) wait = true;
    } catch (err) {
      return;
    }
    if (!wait) return;
    GUARD.held++;
    o.visible = false;
    const list = mats.slice();
    const t0 = performance.now();
    const check = () => {
      if (o.parent === null) return; // already removed (a short effect): nothing to show
      if (list.every(ready) || performance.now() - t0 > 3000) {
        GUARD.compiled++;
        o.visible = true;
        return;
      }
      setTimeout(check, 8);
    };
    setTimeout(check, 8);
  });
}
