// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';

/**
 * Colour handling matches the prototype (three r128): hex colours are converted to linear explicitly with col()
 * below, so three's automatic colour management (on by default since r152) is turned off. This module is
 * evaluated first, before any THREE.Color is created.
 */
T.ColorManagement.enabled = false;
export const $ = (id: string): any => document.getElementById(id); // untyped DOM lookup, as in the prototype
export function fail(msg) {
  document.body.insertAdjacentHTML(
    'beforeend',
    '<p style="position:fixed;inset:0;display:grid;place-items:center;padding:30px;text-align:center;color:#e9eef8;font:16px system-ui;background:#05070d;z-index:99">' +
      msg +
      '</p>',
  );
}
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const rnd = (a, b) => a + Math.random() * (b - a),
  pick = (a) => a[Math.floor(Math.random() * a.length)];
export function mulberry(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const crand = mulberry(20260);
export const hash01 = (i) => {
  let h = Math.imul(i + 1, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
export const col = (h) => new T.Color(h).convertSRGBToLinear();
export const isTouch = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;
const lsGet = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch (e) {
    return null;
  }
};
/** The last session on this phone ended while the game was on screen, without the page being hidden or closed: the
 *  browser killed it ("Aw, Snap!", out of memory). markRunning keeps the flag that tells. */
export const CRASHED = !!isTouch && lsGet('abaddon-run') === '1' && !/[?&]lite=off/.test(location.search);
/** Lighter mode: chosen after the phone ran out of graphics memory once (core/renderer.ts) or after a crash. */
export const LITE = lsGet('abaddon-lite') === '1' || CRASHED;
if (CRASHED)
  try {
    localStorage.setItem('abaddon-lite', '1');
  } catch (e) {}
export function markRunning(on: boolean) {
  try {
    if (on) localStorage.setItem('abaddon-run', '1');
    else localStorage.removeItem('abaddon-run');
  } catch (e) {}
}
// the flag is set while the game is on screen and cleared whenever the page is hidden or closed normally
if (isTouch) {
  markRunning(true);
  document.addEventListener('visibilitychange', () => markRunning(!document.hidden));
  window.addEventListener('pagehide', () => markRunning(false));
}
export const HERO = '#35d46a',
  VILL = '#ff3348';
export function canvasEl(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
export const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
