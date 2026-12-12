// Shader warm-up: compile every material in the scene behind the loading screen.
//
// three compiles a material's shader the first time it is drawn. In a big scene that happens mid-game (turning a
// corner, a car's headlights at dusk, a bot appearing) and every compile stalls the frame, often for hundreds of
// milliseconds: the "skipping" view. Here every object is made visible for a moment (hidden ones, empty instanced
// meshes, materials switched off by day) and compiled, then one real frame is drawn so the shadow-map and
// post-processing shaders compile too. Then everything is put back exactly as it was.
import * as T from 'three';
import { renderer } from './renderer';

// budgetMs: the loading screen waits at most this long; programs still compiling finish in the background (the
// driver keeps compiling them) and the forced full draw is skipped, so a slow device is not held on the loading screen.
export async function warmShaders(scene: T.Scene, camera: T.Camera, renderOnce: () => void, extra: [T.Object3D, T.Camera][] = [], budgetMs = 4000) {
  const t0 = performance.now();
  const hidden: T.Object3D[] = [];
  const counts: [T.InstancedMesh, number][] = [];
  const mats = new Set<T.Material>();
  scene.traverse((o: any) => {
    if (o.isLight) return; // which lights are on is part of the shader; leave them as they are
    if (!o.visible) {
      o.visible = true;
      hidden.push(o);
    }
    if (o.isInstancedMesh && o.count === 0 && o.instanceMatrix.count > 0) {
      counts.push([o, 0]);
      o.count = 1;
    }
    if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!m.visible) mats.add(m);
  });
  for (const m of mats) m.visible = true;
  try {
    const R = renderer as any;
    const all = (async () => {
      if (R.compileAsync) await R.compileAsync(scene, camera);
      else renderer.compile(scene, camera);
      for (const [s, c] of extra) {
        if (R.compileAsync) await R.compileAsync(s, c);
        else renderer.compile(s, c);
      }
      return true;
    })();
    const done = await Promise.race([all, new Promise((r) => setTimeout(() => r(false), budgetMs))]);
    if (done) renderOnce();
    else console.info('Shader warm-up: budget reached, the rest compiles in the background');
  } catch (e) {
    console.warn('Shader warm-up incomplete; shaders compile when first drawn', e);
  }
  for (const o of hidden) o.visible = false;
  for (const [o, n] of counts) o.count = n;
  for (const m of mats) m.visible = false;
  return performance.now() - t0;
}
