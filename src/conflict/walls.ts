// Building footprints for the City War authority: is a point inside a building, and is a straight line between two
// points free of buildings? The server uses this to refuse movement through walls and hits through walls.
// It decodes the same footprints the game collides with (public/data/nyc-midtown.json "bld", see
// src/world/collision.ts) and has no DOM and no three.js, so it runs in Node, in a Cloudflare Worker and in the page.
//
// The game pushes characters 0.42 m out of every footprint (src/world/collision.ts pushOut), so an honest position is
// never inside one. The checks allow a small margin for rounding and for corners cut between two position reports.

export interface Walls {
  /** How deep (m) the point is inside a building; 0 when outside. */
  depth(x: number, z: number): number;
  /** True when the straight segment does not pass deeper than `margin` metres into any building. */
  clear(x0: number, z0: number, x1: number, z1: number, margin: number): boolean;
  /** Highest footprint roof at a point, or null outside buildings. */
  roofAt?(x: number, z: number): number | null;
  /** Height-aware visibility for elevated viewpoints. */
  clear3D?(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean;
  /** Inside the playable district (with a margin in metres)? */
  inDistrict(x: number, z: number, m: number): boolean;
  count: number;
}

type B = { h: number; rings: Float64Array[]; minx: number; maxx: number; minz: number; maxz: number };
const CG = 30;

function i16(s: string) {
  const bin = atob(s),
    n = bin.length,
    u = new Uint8Array(n);
  for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
  return new Int16Array(u.buffer);
}
function decode(s: string): B[] {
  const a = i16(s),
    out: B[] = [];
  let i = 0;
  while (i < a.length) {
    const h = Math.max(3, a[i] / 10), rc = a[i + 1];
    i += 2;
    const rings: Float64Array[] = [];
    for (let r = 0; r < rc; r++) {
      const n = a[i++];
      const ring = new Float64Array(n * 2);
      for (let k = 0; k < n; k++) {
        ring[k * 2] = a[i + k * 2];
        ring[k * 2 + 1] = -a[i + k * 2 + 1];
      }
      i += n * 2;
      rings.push(ring);
    }
    const o = rings[0];
    let minx = 1e9,
      maxx = -1e9,
      minz = 1e9,
      maxz = -1e9;
    for (let k = 0; k < o.length; k += 2) {
      minx = Math.min(minx, o[k]);
      maxx = Math.max(maxx, o[k]);
      minz = Math.min(minz, o[k + 1]);
      maxz = Math.max(maxz, o[k + 1]);
    }
    out.push({ h, rings, minx, maxx, minz, maxz });
  }
  return out;
}
function pip(r: Float64Array, x: number, z: number) {
  let ins = false;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2],
      zi = r[i * 2 + 1],
      xj = r[j * 2],
      zj = r[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
}
function edgeDist(b: B, x: number, z: number) {
  let bd = 1e18;
  for (const r of b.rings) {
    const n = r.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = r[j * 2],
        az = r[j * 2 + 1],
        ex = r[i * 2] - ax,
        ez = r[i * 2 + 1] - az,
        l2 = ex * ex + ez * ez;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
      const px = ax + ex * t - x,
        pz = az + ez * t - z;
      bd = Math.min(bd, px * px + pz * pz);
    }
  }
  return Math.sqrt(bd);
}

/** Build from the district file: { grid: {a, b}, district: [u0, u1, v0, v1], bld: base64 Int16 }. */
export function makeWalls(md: { grid: { a: number[]; b: number[] }; district: number[]; bld: string }): Walls {
  const bld = decode(md.bld);
  const grid = new Map<number, number[]>();
  bld.forEach((b, bi) => {
    for (let i = Math.floor(b.minx / CG); i <= Math.floor(b.maxx / CG); i++)
      for (let j = Math.floor(b.minz / CG); j <= Math.floor(b.maxz / CG); j++) {
        const k = i * 65536 + j;
        let l = grid.get(k);
        if (!l) grid.set(k, (l = []));
        l.push(bi);
      }
  });
  const depth = (x: number, z: number) => {
    const l = grid.get(Math.floor(x / CG) * 65536 + Math.floor(z / CG));
    if (!l) return 0;
    for (const bi of l) {
      const b = bld[bi];
      if (x < b.minx || x > b.maxx || z < b.minz || z > b.maxz || !pip(b.rings[0], x, z)) continue;
      let hole = false;
      for (let r = 1; r < b.rings.length; r++) if (pip(b.rings[r], x, z)) hole = true;
      if (!hole) return edgeDist(b, x, z);
    }
    return 0;
  };
  const GA = md.grid.a,
    GB = md.grid.b,
    D = md.district;
  return {
    count: bld.length,
    depth,
    roofAt(x, z) {
      const l = grid.get(Math.floor(x / CG) * 65536 + Math.floor(z / CG)) || [];
      let height: number | null = null;
      for (const bi of l) {
        const b = bld[bi];
        if (x < b.minx || x > b.maxx || z < b.minz || z > b.maxz || !pip(b.rings[0], x, z)) continue;
        if (b.rings.slice(1).some(r => pip(r, x, z))) continue;
        height = height === null ? b.h : Math.max(height, b.h);
      }
      return height;
    },
    clear(x0, z0, x1, z1, margin) {
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.5));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        if (depth(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t) > margin) return false;
      }
      return true;
    },
    clear3D(x0, y0, z0, x1, y1, z1) {
      if (![x0, y0, z0, x1, y1, z1].every(Number.isFinite)) return false;
      const dx = x1 - x0, dz = z1 - z0, dy = y1 - y0;
      const cross = (ax: number, az: number, bx: number, bz: number) => ax * bz - az * bx;
      for (const b of bld) {
        if (Math.max(x0, x1) < b.minx || Math.min(x0, x1) > b.maxx ||
            Math.max(z0, z1) < b.minz || Math.min(z0, z1) > b.maxz || Math.min(y0, y1) > b.h) continue;
        const cuts = [0, 1];
        for (const ring of b.rings) {
          const n = ring.length / 2;
          for (let i = 0, j = n - 1; i < n; j = i++) {
            const ax = ring[j * 2], az = ring[j * 2 + 1];
            const ex = ring[i * 2] - ax, ez = ring[i * 2 + 1] - az;
            const denom = cross(dx, dz, ex, ez);
            if (Math.abs(denom) < 1e-10) {
              // A collinear boundary touch is conservatively considered an obstruction.
              if (Math.abs(cross(ax - x0, az - z0, dx, dz)) < 1e-10) {
                const len2 = dx * dx + dz * dz;
                if (len2 > 0) {
                  const t0 = ((ax - x0) * dx + (az - z0) * dz) / len2;
                  const t1 = ((ax + ex - x0) * dx + (az + ez - z0) * dz) / len2;
                  const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(1, Math.max(t0, t1));
                  if (lo <= hi && Math.min(y0 + dy * lo, y0 + dy * hi) <= b.h) return false;
                }
              }
              continue;
            }
            const t = cross(ax - x0, az - z0, ex, ez) / denom;
            const u = cross(ax - x0, az - z0, dx, dz) / denom;
            if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
              if (y0 + dy * t <= b.h) return false;
              cuts.push(t);
            }
          }
        }
        cuts.sort((a, b) => a - b);
        for (let i = 0; i < cuts.length - 1; i++) {
          const lo = cuts[i], hi = cuts[i + 1], t = (lo + hi) / 2;
          if (Math.min(y0 + dy * lo, y0 + dy * hi) > b.h) continue;
          const x = x0 + dx * t, z = z0 + dz * t;
          if (pip(b.rings[0], x, z) && !b.rings.slice(1).some(r => pip(r, x, z))) return false;
        }
      }
      return true;
    },
    inDistrict(x, z, m) {
      const u = x * GA[0] - z * GA[1],
        v = x * GB[0] - z * GB[1];
      return u >= D[0] - m && u <= D[1] + m && v >= D[2] - m && v <= D[3] + m;
    },
  };
}
