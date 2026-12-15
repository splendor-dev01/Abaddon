// Shader warm-up: compile every material in the scene behind the loading screen.
//
// three compiles a material's shader the first time it is drawn. In a big scene that happens mid-game (turning a
// corner, a car's headlights at dusk, a bot appearing) and every compile stalls the frame, often for hundreds of
// milliseconds: the "skipping" view. Here every object is made visible for a moment (hidden ones, empty instanced
// meshes, materials switched off by day) and compiled, then one real frame is drawn so the shadow-map and
// post-processing shaders compile too. Then everything is put back exactly as it was.
import * as T from 'three';
import { renderer } from './renderer';

/** Effects that only appear mid-game (fire, explosions, muzzle flashes, the relic) register a factory of sample objects
 *  here. warmShaders adds the samples for a moment so their shaders compile behind the loading screen too: three keys
 *  programs by material settings, so one sample compiles the program every later copy uses. */
export const WARM: (() => T.Object3D[])[] = [];
/** Where the city is really drawn: the post-processing target on desktop, the screen (null) on phones and "low". A shader
 *  is built for its target (output colour space and tone mapping are part of the program), so compiling for the screen
 *  while the game draws into a target builds a program that is never used, and the real one stalls the first frame that
 *  needs it. main.ts sets this once the look is built. */
export const WARM_RT = { get: (): T.WebGLRenderTarget | null => null };
/** Run a compile with the game's real render target bound. */
export function forTarget<R>(fn: () => R): R {
  const prev = renderer.getRenderTarget();
  const rt = WARM_RT.get();
  if (rt !== prev) renderer.setRenderTarget(rt);
  try {
    return fn();
  } finally {
    if (rt !== prev) renderer.setRenderTarget(prev);
  }
}
/** Compile something that arrives after the loading screen (a car model) in the background, without drawing it. */
export function warmLate(o: T.Object3D, scene: T.Scene, camera: T.Camera) {
  const R = renderer as any;
  if (!R.compileAsync) return;
  const added = !o.parent;
  if (added) scene.add(o);
  const vis: T.Object3D[] = [];
  o.traverse((c) => {
    if (!c.visible) ((c.visible = true), vis.push(c));
  });
  let p: Promise<any>;
  try {
    p = forTarget(() => R.compileAsync(o, camera, scene));
  } catch (e) {
    p = Promise.resolve();
  }
  // compileAsync takes what it needs synchronously; put things back at once so nothing shows
  for (const c of vis) c.visible = false;
  if (added) scene.remove(o);
  return p.catch(() => {});
}

// budgetMs: the loading screen waits at most this long; programs still compiling finish in the background (the
// driver keeps compiling them) and the forced full draw is skipped, so a slow device is not held on the loading screen.
export async function warmShaders(scene: T.Scene, camera: T.Camera, renderOnce: () => void, extra: [T.Object3D, T.Camera][] = [], budgetMs = 4000) {
  const t0 = performance.now();
  const temp: T.Object3D[] = [];
  for (const f of WARM)
    try {
      for (const o of f())
        if (!o.parent) {
          scene.add(o);
          temp.push(o);
        }
    } catch (e) {
      console.warn('warm sample', e);
    }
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
      // the programs are created synchronously inside compileAsync, so the target only has to be bound for the call
      const p = forTarget(() => (R.compileAsync ? R.compileAsync(scene, camera) : renderer.compile(scene, camera)));
      await p;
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
  for (const o of temp) scene.remove(o);
  return performance.now() - t0;
}
