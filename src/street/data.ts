// Data for the W 125th St vertical slice: public/data/w125.json, written by scripts/data/build_w125.py from NYC Open
// Data (building footprints, planimetric sidewalks/roadbed/medians/curbs, street trees, hydrants) and TIGER/Line.
// Frame: metres, origin at W 125th St x St Nicholas Ave, +x along W 125th St toward Frederick Douglass Blvd,
// -z toward the street's north side. Rings are flat [x0, z0, x1, z1, ...] arrays, not closed.

export type Ring = number[];
export type Poly = Ring[]; // outer ring, then holes
export type Building = { bin: string; y: number; h: number; g: number; r: Ring[]; id: number };
export type StreetData = {
  meta: any;
  buildings: Building[];
  sidewalk: Poly[];
  roadbed: Poly[];
  median: Poly[];
  curbs: number[][];
  hydrants: [number, number][];
  trees: [number, number, number, string, string][];
  streets: { name: string; mtfcc: string; p: number[] }[];
};

export async function loadStreetData(): Promise<StreetData> {
  const r = await fetch(import.meta.env.BASE_URL + 'data/w125.json');
  if (!r.ok) throw new Error('w125.json: HTTP ' + r.status);
  const d = (await r.json()) as StreetData;
  d.buildings.forEach((b, i) => (b.id = i));
  return d;
}

/** Signed area (positive = counter-clockwise in the x-z plane with z up, i.e. clockwise seen from above). */
export function ringArea(r: Ring) {
  let a = 0;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) a += r[2 * j] * r[2 * i + 1] - r[2 * i] * r[2 * j + 1];
  return a / 2;
}
export function inRing(x: number, z: number, r: Ring) {
  let c = false;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = r[2 * i],
      zi = r[2 * i + 1],
      xj = r[2 * j],
      zj = r[2 * j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
export function inPoly(x: number, z: number, p: Poly) {
  if (!inRing(x, z, p[0])) return false;
  for (let k = 1; k < p.length; k++) if (inRing(x, z, p[k])) return false;
  return true;
}
export function ringBounds(r: Ring) {
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i < r.length; i += 2) {
    x0 = Math.min(x0, r[i]);
    x1 = Math.max(x1, r[i]);
    z0 = Math.min(z0, r[i + 1]);
    z1 = Math.max(z1, r[i + 1]);
  }
  return { x0, z0, x1, z1 };
}

/** Uniform grid over the slice for point and segment queries. */
export class Grid<T> {
  cells = new Map<number, T[]>();
  constructor(public size = 8) {}
  key(ix: number, iz: number) {
    return (ix + 4096) * 8192 + (iz + 4096);
  }
  addBox(x0: number, z0: number, x1: number, z1: number, v: T) {
    const s = this.size;
    for (let ix = Math.floor(x0 / s); ix <= Math.floor(x1 / s); ix++)
      for (let iz = Math.floor(z0 / s); iz <= Math.floor(z1 / s); iz++) {
        const k = this.key(ix, iz);
        let c = this.cells.get(k);
        if (!c) this.cells.set(k, (c = []));
        c.push(v);
      }
  }
  at(x: number, z: number): T[] {
    return this.cells.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size))) || EMPTY;
  }
}
const EMPTY: any[] = [];

/** Deterministic per-id random numbers (same street every load). */
export function rng(seed: number) {
  let a = seed | 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hashStr = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Index of the slice's buildings for "which footprint is here" and solid tests (camera, player, props). */
export class BuildingIndex {
  grid = new Grid<Building>(10);
  constructor(public list: Building[]) {
    for (const b of list) {
      const bb = ringBounds(b.r[0]);
      this.grid.addBox(bb.x0, bb.z0, bb.x1, bb.z1, b);
    }
  }
  at(x: number, z: number): Building | null {
    for (const b of this.grid.at(x, z)) if (inPoly(x, z, b.r)) return b;
    return null;
  }
  solid(x: number, z: number, y: number) {
    const b = this.at(x, z);
    return !!b && y < b.h;
  }
}
