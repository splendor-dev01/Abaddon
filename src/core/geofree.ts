// Free the JavaScript copy of static geometry once the graphics chip has it.
//
// three.js keeps every vertex array in page memory after uploading it, so the city's static meshes are held twice:
// once on the graphics chip and once in the page (about 130 MB on a phone in the city, measured in
// docs/MOBILE.md). Nothing reads those arrays back after loading (no ray tests; the merges in world/loTiles.ts run
// during loading), so once a mesh has been drawn its arrays are replaced with empty ones. This is the pattern three.js
// documents for BufferAttribute.onUpload. `?geofree=off` turns it off for comparison.
import * as T from 'three';
import { G } from './geom';

const OFF = /[?&]geofree=off\b/.test(location.search);
const done = new WeakSet<T.BufferGeometry>();
const keep = new WeakSet<T.BufferGeometry>(Object.values(G) as T.BufferGeometry[]);
let freedBytes = 0;

/** Geometry that must keep its arrays (it is cloned, merged or edited later). */
export function keepArrays(g: T.BufferGeometry) {
  keep.add(g);
}

function staticAttr(a: any) {
  return a && a.isBufferAttribute && !a.isInterleavedBufferAttribute && a.usage === T.StaticDrawUsage && a.array && a.array.length;
}

function free(g: T.BufferGeometry) {
  if (done.has(g)) return;
  done.add(g);
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (!g.boundingBox) g.computeBoundingBox();
  for (const k in g.attributes) {
    const a: any = g.attributes[k];
    if (!staticAttr(a)) continue;
    freedBytes += a.array.byteLength;
    a.array = new a.array.constructor(0);
  }
  const ix: any = g.index;
  if (staticAttr(ix)) {
    freedBytes += ix.array.byteLength;
    ix.array = new ix.array.constructor(0);
  }
}

function candidate(o: any): boolean {
  if (!o.isMesh || o.isSkinnedMesh || o.morphTargetInfluences) return false;
  const g = o.geometry as T.BufferGeometry;
  if (!g || done.has(g) || keep.has(g) || (g as any).morphAttributes?.position) return false;
  if (g.userData && g.userData.keepArrays) return false;
  let bytes = 0;
  for (const k in g.attributes) {
    const a: any = g.attributes[k];
    if (!staticAttr(a)) return false; // anything updated per frame keeps its arrays
    bytes += a.array.byteLength;
  }
  return bytes > 32768;
}

/** Mark the scene's large static meshes: each frees its arrays right after its next draw. Cheap; call every few s. */
export function sweepGeometry(root: T.Object3D) {
  if (OFF) return;
  root.traverse((o: any) => {
    if (o.__gf || !candidate(o)) return;
    o.__gf = true;
    const prev = o.onAfterRender;
    o.onAfterRender = function (...args: any[]) {
      o.onAfterRender = prev;
      prev && prev.apply(this, args);
      free(o.geometry);
    };
  });
}

export function geoFreeInfo() {
  return { off: OFF, freedMB: +(freedBytes / 1e6).toFixed(1) };
}
