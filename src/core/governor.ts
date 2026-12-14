// Frame-rate governor: keeps the game smooth on whatever machine runs it.
//
// It watches real frame times. When frames are slow it first lowers the render resolution (cheap to change, and the
// biggest GPU cost on most machines), then redraws the shadows less often. It never changes the quality preset mid-run:
// that recompiles every material, which shows as a pause. When there is headroom again it gives both back. Turned off by an explicit ?quality= in the URL, by the player picking a preset in Settings, or by unticking
// "Keep it smooth".
import { ENV, QUAL } from '../environment/env';
import { renderer } from './renderer';
import { resize } from './viewport';
import { isTouch } from './util';

const params = new URLSearchParams(location.search);
export const GOV = {
  /** Adapt automatically. Automated browsers (tests) keep fixed settings unless ?adapt=1. */
  on: params.get('adapt') === '1' || (!params.get('quality') && !navigator.webdriver && params.get('adapt') !== '0'),
  /** Resolution scale applied on top of the preset's pixel ratio. */
  scale: 1,
  /** Share of the full-body crowd shown (CPU: skinning and animation), lowered after resolution and shadows. */
  crowd: 1,
  /** Average frame time of the last window (ms), for the stats panel. */
  ms: 0,
  changes: 0,
  onQuality: null as null | ((q: string) => void),
  /** Set by crowds/peds.ts (no import here: renderer.ts loads this module first). */
  setCrowd: null as null | ((share: number) => void),
};
const q = params.get('quality');
if (q === 'low' || q === 'medium' || q === 'high') ENV.quality = q;

/**
 * Shadows: the shadow map is redrawn every `every` frames (2 on desktop, 3 on phones; the governor raises it when frames
 * are slow). Between redraws the shadow camera stays where it was, so the shadows do not slide.
 */
// Phones draw only people into the shadow map (core/cull.ts phoneCasters), which is cheap enough for every frame: a
// heavy shadow frame every third frame shows as a regular stutter.
export const SHADOW = { every: isTouch ? 1 : 2, base: isTouch ? 1 : 2, n: 0 };
/** Call once per frame before rendering: true when this frame redraws the shadow map. */
export function shadowFrame() {
  if (!renderer.shadowMap.enabled) return false;
  const u = ++SHADOW.n % SHADOW.every === 0;
  renderer.shadowMap.needsUpdate = u;
  return u;
}
let acc = 0,
  n = 0,
  good = 0,
  hold = 0;
const MIN_SCALE = isTouch ? 0.5 : 0.6;
export function pixelRatio() {
  const base = Math.min(window.devicePixelRatio || 1, QUAL[ENV.quality].pr);
  return Math.max(0.5, base * GOV.scale);
}
function apply() {
  const pr = pixelRatio();
  if (Math.abs(renderer.getPixelRatio() - pr) > 0.01) {
    renderer.setPixelRatio(pr);
    resize();
  }
}
/** Call once per frame with the real (uncapped) frame time in ms. */
export function govern(frameMs: number) {
  if (!GOV.on || document.hidden || frameMs > 500) return; // tab switches and stalls say nothing about speed
  acc += frameMs;
  n++;
  if (acc < (isTouch ? 800 : 1500)) return; // phones: judge sooner, so a slow spell is short
  const avg = acc / n;
  GOV.ms = avg;
  acc = n = 0;
  if (hold > 0) {
    hold--; // let a change settle (shaders compile, blocks stream) before judging it
    return;
  }
  if (avg > (isTouch ? 19 : 21)) {
    good = 0;
    // never a preset change mid-run: switching shadows or detail recompiles every material (a freeze of a second or
    // more). Resolution first (the biggest GPU cost, free to change), then how often the shadows are redrawn.
    if (GOV.scale > MIN_SCALE + 0.01) {
      GOV.scale = Math.max(MIN_SCALE, GOV.scale * (avg > 40 ? 0.75 : 0.87));
      apply();
    } else if (SHADOW.every < 4) SHADOW.every++;
    else if (GOV.crowd > 0.35) {
      // still slow at the lowest resolution: the CPU is the limit (most laptops). Fewer animated full bodies.
      GOV.crowd = Math.max(0.35, GOV.crowd - 0.2);
      GOV.setCrowd?.(GOV.crowd);
    } else return;
    GOV.changes++;
    hold = 1;
  } else if (avg < 13.5 && (GOV.scale < 1 || SHADOW.every > SHADOW.base || GOV.crowd < 1)) {
    // sustained headroom: give back the crowd, shadows, then resolution, slowly
    if (++good >= 3) {
      good = 0;
      if (GOV.crowd < 1) {
        GOV.crowd = Math.min(1, GOV.crowd + 0.2);
        GOV.setCrowd?.(GOV.crowd);
      } else if (SHADOW.every > SHADOW.base) SHADOW.every--;
      else GOV.scale = Math.min(1, GOV.scale * 1.1);
      apply();
      GOV.changes++;
      hold = 1;
    }
  } else good = 0;
}
