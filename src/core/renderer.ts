// Renderer, scene, main camera and the two scene lights (split from the prototype, behavior unchanged).
import * as T from 'three';
import { $, CRASHED, LITE, fail, isTouch } from './util';

/**
 * three.js r155+ uses physical light units. The prototype was tuned on r128's legacy units, where
 * ambient/hemisphere/directional lighting was effectively Math.PI times brighter. Every light intensity
 * in the game is multiplied by this factor so the look matches the prototype.
 */
export const LEGACY_LIGHT = Math.PI;

export const cv = $('view') as HTMLCanvasElement;
export function createRenderer() {
  // Phones (Safari on iPhone above all) can refuse a demanding context when memory is short: try lighter settings
  // before giving up, and say why if none works.
  const tries: T.WebGLRendererParameters[] = [
    // phones draw straight to the screen (no post), where multisampling is resolved on chip by mobile GPUs; it is left
    // off in lite mode and after a crash
    { canvas: cv, antialias: !LITE && !CRASHED, powerPreference: 'high-performance' },
    { canvas: cv, antialias: false, powerPreference: 'default' },
    { canvas: cv, antialias: false, powerPreference: 'low-power', stencil: false, failIfMajorPerformanceCaveat: false },
  ];
  let err: any = null;
  for (const o of tries)
    try {
      return new T.WebGLRenderer(o);
    } catch (e) {
      err = e;
      console.warn('3D context refused with', o.powerPreference, e);
    }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const tips = ios
    ? 'On iPhone or iPad: close other Safari tabs and reload; make sure Lockdown Mode is off (Settings, Privacy &amp; Security); the game needs iOS 15 or newer.'
    : 'Close other tabs and reload, or update your browser. Chrome, Edge, Firefox and Safari 15+ all work.';
  const why = String((err && err.message) || err || '').replace(/[<>&]/g, '').slice(0, 160);
  fail(
    'This browser couldn’t start 3D graphics.<br><br>' +
      tips +
      '<br><br><button type="button" onclick="location.reload()" style="padding:12px 24px;border-radius:24px;border:0;background:#35d46a;color:#05070d;font:700 16px system-ui">Reload</button>' +
      (why ? '<br><br><small style="opacity:.55">' + why + '</small>' : ''),
  );
  throw err;
}
export const renderer = createRenderer();
// Accumulate all scene, shadow and post-processing passes; main.ts resets once per presented frame.
renderer.info.autoReset = false;
// A phone that runs out of graphics memory loses the 3D context: say so and reload in the lighter mode, rather than
// leaving a frozen or blank page.
cv.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  try {
    localStorage.setItem('abaddon-lite', '1');
  } catch (_) {}
  fail(
    'Your phone ran out of graphics memory.<br><br><button type="button" onclick="location.reload()" style="padding:12px 24px;border-radius:24px;border:0;background:#35d46a;color:#05070d;font:700 16px system-ui">Reload in lighter mode</button>',
  );
});
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.AgXToneMapping; // filmic look locked by docs/visual/03-visual-style-guide.md
renderer.toneMappingExposure = 1.4;
renderer.shadowMap.enabled = !LITE;
// the shadow map is rendered on a schedule (core/governor.ts SHADOW), not every frame: it is a second pass over every
// shadow caster, and the sun's shadows barely change between two frames
renderer.shadowMap.autoUpdate = false;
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
  // phones only draw people into the shadow map (core/cull.ts phoneCasters), so a tighter box: sharper and cheaper
  const e = isTouch ? 32 : 90;
  sc.left = -e;
  sc.right = e;
  sc.top = e;
  sc.bottom = -e;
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
