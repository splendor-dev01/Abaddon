// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { HERO_BASE, VILL_BASE } from '../data/nyc';
import { EDGES, NODES } from '../world/streets';
/* ================= navigation (A* on the real street graph) ================= */
export const NG = 60,
  ngrid = new Map();
export function indexNodes() {
  NODES.forEach((n, i) => {
    if (!n.e.length) return;
    const k = Math.floor(n.x / NG) * 65536 + Math.floor(n.z / NG);
    let l = ngrid.get(k);
    if (!l) {
      l = [];
      ngrid.set(k, l);
    }
    l.push(i);
  });
}
export function nearestNode(x, z) {
  for (let r = 0; r < 6; r++) {
    let best = -1,
      bd = 1e18;
    const ci = Math.floor(x / NG),
      cj = Math.floor(z / NG);
    for (let i = ci - r; i <= ci + r; i++)
      for (let j = cj - r; j <= cj + r; j++) {
        const l = ngrid.get(i * 65536 + j);
        if (!l) continue;
        for (const n of l) {
          const d = (NODES[n].x - x) ** 2 + (NODES[n].z - z) ** 2;
          if (d < bd) {
            bd = d;
            best = n;
          }
        }
      }
    if (best >= 0) return best;
  }
  return 0;
}
export function astar(s, g) {
  if (s === g) return [g];
  const open = [[0, s]],
    gs = new Map([[s, 0]]),
    came = new Map(),
    H = (i) => Math.hypot(NODES[i].x - NODES[g].x, NODES[i].z - NODES[g].z);
  let it = 0;
  while (open.length && it++ < 6000) {
    let bi = 0;
    for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k;
    const [, cur] = open.splice(bi, 1)[0];
    if (cur === g) {
      const p = [g];
      let c = g;
      while (came.has(c)) {
        c = came.get(c);
        p.unshift(c);
      }
      return p;
    }
    for (const ei of NODES[cur].e) {
      const e = EDGES[ei];
      if (e.cls === 1) continue;
      const nb = e.a === cur ? e.b : e.a;
      const ng = gs.get(cur) + e.len;
      if (ng < (gs.has(nb) ? gs.get(nb) : 1e18)) {
        gs.set(nb, ng);
        came.set(nb, cur);
        open.push([ng + H(nb), nb]);
      }
    }
  }
  return null;
}
export function navTo(f, tx, tz, dt) {
  if (Math.hypot(tx - f.x, tz - f.z) < 32) return [tx, tz];
  f.repath = (f.repath || 0) - dt;
  if (!f.path || f.repath <= 0 || !f.pathGoal || Math.hypot(f.pathGoal.x - tx, f.pathGoal.z - tz) > 25) {
    f.repath = 4;
    f.path = astar(nearestNode(f.x, f.z), nearestNode(tx, tz)) || [];
    f.pi = 0;
    f.pathGoal = { x: tx, z: tz };
  }
  while (f.pi < f.path.length) {
    const n = NODES[f.path[f.pi]];
    if (Math.hypot(n.x - f.x, n.z - f.z) < 5) f.pi++;
    else return [n.x, n.z];
  }
  return [tx, tz];
}
export let STAGE = { h: [], v: [] };
export function initStaging() {
  for (const side of ['h', 'v']) {
    const B = side === 'h' ? HERO_BASE : VILL_BASE;
    STAGE[side] = NODES.map((n, i) => i).filter(
      (i) => NODES[i].e.length && NODES[i].inD && Math.hypot(NODES[i].x - B.x, NODES[i].z - B.z) < 170,
    );
    if (!STAGE[side].length) STAGE[side] = [nearestNode(B.x, B.z)];
  }
}
