// W6: battle scars. Wherever a real fight happened, the street keeps the marks: craters and scorch where something blew
// up, brass where people fired, pocked walls and debris where people were hit, evidence markers where someone went
// down. The authority records them (in cells of SCAR.cell metres) as the fight happens; they fade over the next hour
// or so, unless the fighting goes on. Everyone sees the same scars, and they are kept with the city (snapshot).
// Nothing here is gore: no blood, no bodies.
export const SCAR = {
  cell: 14, // m
  max: 80, // cells kept at once (the weakest go first)
  fade: 900, // s for one unit of weight to fade
  wMax: 8,
  show: 0.15, // weight below which a scar is no longer drawn
};
export type ScarKind = 'blast' | 'shot' | 'hit' | 'down';
export type Scar = { x: number; z: number; w: number; c: number; f: number; d: number; t: number };
const ADD: Record<ScarKind, number> = { blast: 1, shot: 0.03, hit: 0.05, down: 0.5 };

export function scarsOf(s: any): Record<string, Scar> {
  if (!s.scars) s.scars = {};
  return s.scars;
}
/** Something happened at (x, z): mark the street there. */
export function scarAt(s: any, x: number, z: number, k: ScarKind) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  const sc = scarsOf(s);
  const key = Math.floor(x / SCAR.cell) + ',' + Math.floor(z / SCAR.cell);
  let q = sc[key];
  if (!q) {
    q = sc[key] = { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, w: 0, c: 0, f: 0, d: 0, t: s.now };
    const keys = Object.keys(sc);
    if (keys.length > SCAR.max) {
      let lo = '',
        lw = 1e9;
      for (const k2 of keys) if (k2 !== key && sc[k2].w < lw) ((lw = sc[k2].w), (lo = k2));
      if (lo) delete sc[lo];
    }
  }
  q.w = Math.min(SCAR.wMax, q.w + ADD[k]);
  q.t = s.now;
  if (k === 'blast') q.c = Math.min(6, q.c + 1);
  else if (k === 'down') q.d = Math.min(6, q.d + 1);
  else q.f = Math.min(400, q.f + 1);
}
export function tickScars(s: any, dt: number) {
  if (!s.scars) return;
  const sc: Record<string, Scar> = s.scars;
  for (const k in sc) {
    const q = sc[k];
    q.w -= dt / SCAR.fade;
    if (q.w <= 0) delete sc[k];
  }
}
/** What every client draws (only scars still visible). */
export function scarView(s: any) {
  const sc: Record<string, Scar> | undefined = s.scars;
  if (!sc) return [];
  const out: { id: string; x: number; z: number; w: number; c: number; f: number; d: number; t: number }[] = [];
  for (const [id, q] of Object.entries(sc))
    if (q.w >= SCAR.show) out.push({ id, x: q.x, z: q.z, w: Math.round(q.w * 100) / 100, c: q.c, f: q.f, d: q.d, t: Math.round(q.t) });
  return out;
}
