// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { clamp, lerp } from '../core/util';
import { DATA } from '../data/load';
import { AW, BW, i16, inDist } from '../data/nyc';
/* ---------- roads ---------- */
export function ordn(n) {
  const k = +n,
    m = k % 100;
  return k + (m >= 11 && m <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[k % 10] || 'th');
}
export function canonName(n) {
  let m = n.match(/^([EW]) (\d+) St$/);
  if (m) return m[1] + ' ' + ordn(m[2]) + ' St';
  m = n.match(/^(\d+) Ave$/);
  if (m) return ordn(m[1]) + ' Ave';
  if (n === 'Ave of the Americas' || n === 'Avenue of the Americas') return '6th Ave';
  if (n === 'Fashion Ave') return '7th Ave';
  return n;
}
export const ROADS = [];
{
  const a = i16(DATA.roads);
  let i = 0;
  while (i < a.length) {
    const cls = a[i],
      ni = a[i + 1],
      n = a[i + 2];
    i += 3;
    const pts = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) {
      pts[k * 2] = a[i + k * 2];
      pts[k * 2 + 1] = -a[i + k * 2 + 1];
    }
    i += n * 2;
    ROADS.push({ cls, name: canonName(DATA.names[ni] || ''), pts });
  }
}
export const MAJOR = /^[EW] (14|23|34|42|57|59|72|79|86|96|110|116|125)(th|nd|rd|st) St$/;
export function roadW(r) {
  if (r.cls === 1) return 24;
  if (r.cls === 2) {
    if (r.name === 'Broadway') return 17;
    if (r.name === 'Park Ave' || r.name === '12th Ave') return 30;
    return 21;
  }
  if (r.cls === 3) return MAJOR.test(r.name) || r.name === 'Central Park S' ? 17 : 11;
  if (r.cls === 4) return 9;
  if (r.cls === 5) return 3.2;
  return 6;
}
ROADS.forEach((r) => {
  r.w = roadW(r);
  let L = 0;
  const n = r.pts.length / 2;
  for (let k = 1; k < n; k++) L += Math.hypot(r.pts[k * 2] - r.pts[k * 2 - 2], r.pts[k * 2 + 1] - r.pts[k * 2 - 1]);
  r.len = L;
  r.inD = false;
  for (let k = 0; k < n; k++)
    if (inDist(r.pts[k * 2], r.pts[k * 2 + 1], 420)) {
      r.inD = true;
      break;
    }
});
/* road segment grid (for names, minimap, tree exclusion) */
export const RG = 40,
  rgrid = new Map();
ROADS.forEach((r, ri) => {
  const n = r.pts.length / 2;
  for (let k = 1; k < n; k++) {
    const x0 = r.pts[k * 2 - 2],
      z0 = r.pts[k * 2 - 1],
      x1 = r.pts[k * 2],
      z1 = r.pts[k * 2 + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / RG));
    const seen = new Set();
    for (let s = 0; s <= steps; s++) {
      const x = lerp(x0, x1, s / steps),
        z = lerp(z0, z1, s / steps),
        key = Math.floor(x / RG) * 65536 + Math.floor(z / RG);
      if (seen.has(key)) continue;
      seen.add(key);
      let l = rgrid.get(key);
      if (!l) {
        l = [];
        rgrid.set(key, l);
      }
      l.push(ri * 4096 + k);
    }
  }
});
export function nearestRoad(x, z, maxD, filter) {
  let best = null,
    bd = maxD * maxD;
  const i0 = Math.floor((x - maxD) / RG),
    i1 = Math.floor((x + maxD) / RG),
    j0 = Math.floor((z - maxD) / RG),
    j1 = Math.floor((z + maxD) / RG);
  for (let i = i0; i <= i1; i++)
    for (let j = j0; j <= j1; j++) {
      const l = rgrid.get(i * 65536 + j);
      if (!l) continue;
      for (const code of l) {
        const ri = Math.floor(code / 4096),
          k = code % 4096,
          r = ROADS[ri];
        if (filter && !filter(r)) continue;
        const ax = r.pts[k * 2 - 2],
          az = r.pts[k * 2 - 1],
          ex = r.pts[k * 2] - ax,
          ez = r.pts[k * 2 + 1] - az,
          l2 = ex * ex + ez * ez;
        const t = l2 ? clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1) : 0;
        const dx = ax + ex * t - x,
          dz = az + ez * t - z,
          d = dx * dx + dz * dz;
        if (d < bd) {
          bd = d;
          best = r;
        }
      }
    }
  return best;
}

export function ribbon(out, pts, hw, y, c) {
  const n = pts.length / 2;
  if (n < 2) return;
  const L = [],
    R = [];
  for (let k = 0; k < n; k++) {
    let dx, dz;
    if (k === 0) {
      dx = pts[2] - pts[0];
      dz = pts[3] - pts[1];
    } else if (k === n - 1) {
      dx = pts[k * 2] - pts[k * 2 - 2];
      dz = pts[k * 2 + 1] - pts[k * 2 - 1];
    } else {
      const ax = pts[k * 2] - pts[k * 2 - 2],
        az = pts[k * 2 + 1] - pts[k * 2 - 1],
        bx = pts[k * 2 + 2] - pts[k * 2],
        bz = pts[k * 2 + 3] - pts[k * 2 + 1],
        la = Math.hypot(ax, az) || 1,
        lb = Math.hypot(bx, bz) || 1;
      dx = ax / la + bx / lb;
      dz = az / la + bz / lb;
    }
    const l = Math.hypot(dx, dz) || 1;
    let nx = -dz / l,
      nz = dx / l;
    let m = 1;
    if (k > 0 && k < n - 1) {
      const ax = pts[k * 2] - pts[k * 2 - 2],
        az = pts[k * 2 + 1] - pts[k * 2 - 1],
        la = Math.hypot(ax, az) || 1;
      const dot = Math.abs(nx * (-az / la) + nz * (ax / la));
      m = Math.min(2.5, 1 / Math.max(0.4, dot));
    }
    L.push(pts[k * 2] + nx * hw * m, pts[k * 2 + 1] + nz * hw * m);
    R.push(pts[k * 2] - nx * hw * m, pts[k * 2 + 1] - nz * hw * m);
  }
  for (let k = 0; k < n - 1; k++) {
    const a = [L[k * 2], y, L[k * 2 + 1]],
      b = [R[k * 2], y, R[k * 2 + 1]],
      cc = [R[k * 2 + 2], y, R[k * 2 + 3]],
      d = [L[k * 2 + 2], y, L[k * 2 + 3]];
    const tri = [a, cc, b, a, d, cc];
    const ny = (cc[2] - a[2]) * (b[0] - a[0]) - (cc[0] - a[0]) * (b[2] - a[2]);
    const ord = ny < 0 ? [a, b, cc, a, cc, d] : tri;
    for (const p of ord) {
      out.p.push(p[0], p[1], p[2]);
      out.n.push(0, 1, 0);
      out.c.push(c.r, c.g, c.b);
    }
  }
}
export function rectXZ(out, cx, cz, dx, dz, len, wid, y, c) {
  const nx = -dz,
    nz = dx,
    hl = len / 2,
    hw = wid / 2;
  const P = [
    [cx - dx * hl - nx * hw, cz - dz * hl - nz * hw],
    [cx + dx * hl - nx * hw, cz + dz * hl - nz * hw],
    [cx + dx * hl + nx * hw, cz + dz * hl + nz * hw],
    [cx - dx * hl + nx * hw, cz - dz * hl + nz * hw],
  ];
  const ny = (P[2][1] - P[0][1]) * (P[1][0] - P[0][0]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]);
  const idx = ny < 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
  for (const i of idx) {
    out.p.push(P[i][0], y, P[i][1]);
    out.n.push(0, 1, 0);
    out.c.push(c.r, c.g, c.b);
  }
}
export function dashes(out, pts, off, dash, gap, wid, y, c) {
  const n = pts.length / 2;
  let carry = 0;
  for (let k = 1; k < n; k++) {
    const ax = pts[k * 2 - 2],
      az = pts[k * 2 - 1],
      ex = pts[k * 2] - ax,
      ez = pts[k * 2 + 1] - az,
      l = Math.hypot(ex, ez);
    if (l < 0.5) continue;
    const dx = ex / l,
      dz = ez / l,
      nx = -dz,
      nz = dx;
    let s = carry;
    while (s < l) {
      const e = Math.min(l, s + dash);
      if (e > s + 0.3)
        rectXZ(out, ax + (dx * (s + e)) / 2 + nx * off, az + (dz * (s + e)) / 2 + nz * off, dx, dz, e - s, wid, y, c);
      s += dash + gap;
    }
    carry = s - l;
  }
}

/* intersections (graph nodes) */
export const NODES = [],
  NMAP = new Map(),
  EDGES = [];
export function nodeAt(x, z) {
  const k = Math.round(x) + ',' + Math.round(z);
  let i = NMAP.get(k);
  if (i === undefined) {
    i = NODES.length;
    NODES.push({ x, z, e: [], maxW: 0, sig: false });
    NMAP.set(k, i);
  }
  return i;
}
export const AVDIR = {
  '11th Ave': -1,
  '10th Ave': 1,
  '9th Ave': -1,
  '8th Ave': 1,
  '7th Ave': -1,
  Broadway: -1,
  '6th Ave': 1,
  'Avenue of the Americas': 1,
  '5th Ave': -1,
  'Madison Ave': 1,
  'Lexington Ave': -1,
  '3rd Ave': 1,
  '2nd Ave': -1,
  '1st Ave': 1,
};
export function oneway(r, dx, dz) {
  if (r.cls === 1 || r.cls > 3) return 0;
  const up = dx * AW.x + dz * AW.z > 0 ? 1 : -1,
    east = dx * BW.x + dz * BW.z > 0 ? 1 : -1;
  if (r.name in AVDIR) return AVDIR[r.name] * up;
  const m = r.name.match(/^[EW] (\d+)(st|nd|rd|th) St$/);
  if (m) {
    if (MAJOR.test(r.name)) return 0;
    return (+m[1] % 2 === 0 ? 1 : -1) * east;
  }
  return 0;
}
export function buildGraph() {
  ROADS.forEach((r, ri) => {
    if (!r.inD) return;
    const n = r.pts.length / 2;
    const a = nodeAt(r.pts[0], r.pts[1]),
      b = nodeAt(r.pts[n * 2 - 2], r.pts[n * 2 - 1]);
    if (a === b) return;
    const cum = new Float32Array(n);
    for (let k = 1; k < n; k++)
      cum[k] = cum[k - 1] + Math.hypot(r.pts[k * 2] - r.pts[k * 2 - 2], r.pts[k * 2 + 1] - r.pts[k * 2 - 1]);
    const dx = r.pts[n * 2 - 2] - r.pts[0],
      dz = r.pts[n * 2 - 1] - r.pts[1],
      dl = Math.hypot(dx, dz) || 1;
    const e = {
      id: EDGES.length,
      ri,
      a,
      b,
      pts: r.pts,
      cum,
      len: cum[n - 1],
      cls: r.cls,
      name: r.name,
      w: r.w,
      ow: oneway(r, dx, dz),
      axis: Math.abs((dx * AW.x + dz * AW.z) / dl) > 0.7 ? 0 : 1,
      inD: inDist((r.pts[0] + r.pts[n * 2 - 2]) / 2, (r.pts[1] + r.pts[n * 2 - 1]) / 2, 0),
    };
    EDGES.push(e);
    NODES[a].e.push(e.id);
    NODES[b].e.push(e.id);
    if (r.cls <= 3) {
      NODES[a].maxW = Math.max(NODES[a].maxW, r.w);
      NODES[b].maxW = Math.max(NODES[b].maxW, r.w);
    }
  });
  for (const nd of NODES) {
    const car = nd.e.filter((i) => EDGES[i].cls <= 3);
    nd.sig =
      car.length >= 3 &&
      car.some((i) => EDGES[i].cls <= 2) &&
      car.some((i) => EDGES[i].axis === 0) &&
      car.some((i) => EDGES[i].axis === 1);
    nd.inD = inDist(nd.x, nd.z, 0);
  }
}
export function edgePoint(e, s, out) {
  s = clamp(s, 0, e.len);
  const c = e.cum,
    p = e.pts;
  let k = 1;
  while (k < c.length - 1 && c[k] < s) k++;
  const l = c[k] - c[k - 1] || 1,
    t = (s - c[k - 1]) / l;
  const ax = p[k * 2 - 2],
    az = p[k * 2 - 1],
    bx = p[k * 2],
    bz = p[k * 2 + 1];
  out.x = ax + (bx - ax) * t;
  out.z = az + (bz - az) * t;
  const dl = Math.hypot(bx - ax, bz - az) || 1;
  out.tx = (bx - ax) / dl;
  out.tz = (bz - az) / dl;
  return out;
}
