// Phones: shrink large textures before (or right after) they reach the GPU. A phone gives a browser tab far less
// graphics memory than a desktop, and the city's 1-2K photo textures alone came to about 400 MB, enough for Chrome to
// drop the page. Each texture keeps its proportions and is scaled to at most CAP pixels in area (512 x 512;
// 320 x 320 in the lighter mode), which a phone screen cannot tell apart at street distance. Canvas textures (signs,
// billboards) are drawn once and never redrawn, so they are shrunk too; data textures are left alone.
import * as T from 'three';
import { LITE, isTouch } from './util';

const CAP = LITE ? 320 * 320 : 512 * 512;
const done = new WeakSet<T.Texture>();
// ?texcap=off keeps full-size textures (for comparing on a phone)
const OFF = /[?&]texcap=off/.test(location.search);
const KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap', 'alphaMap', 'specularMap'];

// After upload the page no longer needs a photo's pixels: they are on the graphics chip. A phone keeps every decoded
// image otherwise (about 130 MB in the city). The image is swapped for a shared 1 x 1 canvas, so an unexpected
// re-upload draws a flat colour instead of failing. Only photos and the canvases made here are released; canvases
// the game draws itself (name tags, signs) keep theirs.
let ONE: HTMLCanvasElement | null = null;
const mine = new WeakSet<object>();
function releaseAfterUpload(t: T.Texture) {
  const im: any = t.image;
  const photo =
    (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap) ||
    (typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement) ||
    mine.has(im);
  if (!photo || t.onUpdate) return;
  t.onUpdate = () => {
    t.onUpdate = null as any;
    const cur: any = t.image;
    if (cur !== im) return; // replaced meanwhile
    if (!ONE) {
      ONE = document.createElement('canvas');
      ONE.width = ONE.height = 1;
    }
    if (typeof cur.close === 'function') cur.close();
    else if (mine.has(cur)) cur.width = cur.height = 1;
    t.image = ONE;
  };
}

function shrink(t: T.Texture) {
  done.add(t);
  if ((t as any).isDataTexture || (t as any).isCompressedTexture || (t as any).isVideoTexture) return;
  const im: any = t.image;
  if (!im) return;
  const w = im.naturalWidth || im.width,
    h = im.naturalHeight || im.height;
  if (typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement && !im.complete) return void done.delete(t);
  if (!w || !h || w * h <= CAP) return void releaseAfterUpload(t);
  // an image still loading: try again on the next pass
  if (typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement && !im.complete) return void done.delete(t);
  const s = Math.sqrt(CAP / (w * h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const g = c.getContext('2d');
  if (!g) return;
  g.drawImage(im, 0, 0, c.width, c.height);
  if (typeof im.close === 'function') im.close(); // ImageBitmap: free the full-size copy
  // already on the GPU at full size: release that copy, so the smaller one replaces it (otherwise the old storage stays)
  t.dispose();
  t.image = c;
  mine.add(c);
  t.needsUpdate = true;
  releaseAfterUpload(t);
}
const on = () => isTouch && !OFF;
/** Shrink one texture now, before its first upload (loaders call this as soon as the image is there). */
export function capTexture(t: T.Texture | null | undefined) {
  if (on() && t && (t as any).isTexture && !done.has(t)) shrink(t);
}
/** Shrink a plain image (for textures built by hand from images). */
export function capImage<I>(im: I): I | HTMLCanvasElement {
  if (!on() || !im) return im;
  const t = new T.Texture(im as any);
  shrink(t);
  return t.image as any;
}
/** Shrink every material texture under an object (a glTF scene, right after loading). */
export function capObject(root: T.Object3D) {
  if (!on()) return;
  root.traverse((o: any) => {
    const m = o.material;
    if (!m) return;
    for (const mm of Array.isArray(m) ? m : [m]) for (const k of KEYS) capTexture(mm[k]);
  });
}

let last = 0;
/** Called every frame; on phones it looks for new textures twice a second. */
export function capTextures(scene: T.Scene, now: number) {
  if (!isTouch || OFF || now - last < 500) return;
  last = now;
  scene.traverse((o: any) => {
    const m = o.material;
    if (!m) return;
    for (const mm of Array.isArray(m) ? m : [m])
      for (const k of KEYS) {
        const t = mm[k];
        if (t && t.isTexture && !done.has(t)) shrink(t);
      }
  });
}
