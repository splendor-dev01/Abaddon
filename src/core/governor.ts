// Frame-rate governor: keeps the game smooth on whatever machine runs it.
//
// It watches real frame times. When frames are slow it first lowers the render resolution (cheap to change, and the
// biggest GPU cost on most machines), then the quality preset. When there is headroom again it raises the resolution
// back. Turned off by an explicit ?quality= in the URL, by the player picking a preset in Settings, or by unticking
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
  /** Average frame time of the last window (ms), for the stats panel. */
  ms: 0,
  changes: 0,
  onQuality: null as null | ((q: string) => void),
};
const q = params.get('quality');
if (q === 'low' || q === 'medium' || q === 'high') ENV.quality = q;

let acc = 0,
  n = 0,
  good = 0,
  hold = 0;
const MIN_SCALE = isTouch ? 0.45 : 0.55;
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
  if (acc < 1500) return;
  const avg = acc / n;
  GOV.ms = avg;
  acc = n = 0;
  if (hold > 0) {
    hold--; // let a change settle (shaders compile, blocks stream) before judging it
    return;
  }
  if (avg > 21) {
    good = 0;
    if (GOV.scale > MIN_SCALE + 0.01) {
      GOV.scale = Math.max(MIN_SCALE, GOV.scale * (avg > 40 ? 0.75 : 0.87));
      apply();
    } else if (ENV.quality !== 'low') {
      // resolution alone is not enough: a lighter preset, at full resolution again
      ENV.quality = ENV.quality === 'high' ? 'medium' : 'low';
      GOV.scale = 1;
      GOV.onQuality && GOV.onQuality(ENV.quality);
    } else return;
    GOV.changes++;
    hold = 1;
  } else if (avg < 13.5 && GOV.scale < 1) {
    // sustained headroom: give back resolution slowly
    if (++good >= 3) {
      good = 0;
      GOV.scale = Math.min(1, GOV.scale * 1.1);
      apply();
      GOV.changes++;
      hold = 1;
    }
  } else good = 0;
}
