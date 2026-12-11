// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { scene } from '../core/renderer';
import { ENV, QUAL } from '../environment/env';
import { buildBuildings, disposeGroup } from './buildings';
import { BLD } from './collision';
/* tiles: streamed high detail, always-on low detail */
export const TILE = 300,
  TILES = new Map();
BLD.forEach((b) => {
  const ti = Math.floor(b.cx / TILE),
    tj = Math.floor(b.cz / TILE),
    k = ti + ',' + tj;
  let t = TILES.get(k);
  if (!t) {
    t = { k, cx: (ti + 0.5) * TILE, cz: (tj + 0.5) * TILE, list: [], hi: null, lo: null };
    TILES.set(k, t);
  }
  t.list.push(b);
});
export const TILE_ARR = [...TILES.values()];
export let streamT = 0;
export const TSTAT = { max: 0, n: 0, sum: 0 };
export function streamTiles(dt, fx, fz, budgetMs) {
  streamT -= dt;
  const R = QUAL[ENV.quality].R;
  const t0 = performance.now();
  const want = TILE_ARR.filter((t) => !t.hi && Math.hypot(t.cx - fx, t.cz - fz) < R).sort(
    (a, b) => Math.hypot(a.cx - fx, a.cz - fz) - Math.hypot(b.cx - fx, b.cz - fz),
  );
  for (const t of want) {
    if (performance.now() - t0 > budgetMs) break;
    const ts = performance.now();
    t.hi = buildBuildings(t.list, 'hi');
    const ms = performance.now() - ts;
    TSTAT.max = Math.max(TSTAT.max, ms);
    TSTAT.n++;
    TSTAT.sum += ms;
    scene.add(t.hi);
    if (t.lo) t.lo.visible = false;
  }
  if (streamT <= 0) {
    streamT = 0.5;
    for (const t of TILE_ARR) {
      if (t.hi && Math.hypot(t.cx - fx, t.cz - fz) > R + 380) {
        disposeGroup(t.hi);
        t.hi = null;
        if (t.lo) t.lo.visible = true;
      }
    }
  }
}
