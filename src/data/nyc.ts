// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { DATA } from './load';
/* ================= real NYC data ================= */
/* DATA is loaded in ./load.ts (formerly an embedded <script type="application/json">) */
export function i16(s) {
  const bin = atob(s),
    n = bin.length,
    u = new Uint8Array(n);
  for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
  return new Int16Array(u.buffer);
}
export const GA = DATA.grid.a,
  GBv = DATA.grid.b;
export const Uw = (x, z) => x * GA[0] - z * GA[1],
  Vw = (x, z) => x * GBv[0] - z * GBv[1];
export const fromUV = (u, v) => ({ x: u * GA[0] + v * GBv[0], z: -(u * GA[1] + v * GBv[1]) });
export const AW = { x: GA[0], z: -GA[1] },
  BW = { x: GBv[0], z: -GBv[1] };
export const LAT0 = DATA.origin.lat0,
  LON0 = DATA.origin.lon0,
  KX = 111320 * Math.cos((LAT0 * Math.PI) / 180),
  KY = 110540;
export const LL = (lat, lon) => ({ x: (lon - LON0) * KX, z: -(lat - LAT0) * KY });
export const D0 = DATA.district;
export const inDist = (x, z, m) => {
  m = m || 0;
  const u = Uw(x, z),
    v = Vw(x, z);
  return u >= D0[0] - m && u <= D0[1] + m && v >= D0[2] - m && v <= D0[3] + m;
};
export const TS = LL(40.759, -73.9845);
export const HERO_BASE = fromUV(-3170, 640),
  VILL_BASE = fromUV(-1985, 640);
export const AVE = DATA.avenues,
  STR = DATA.streets;
export const ZONES = [
  ['Times Square', STR[42] + 90, STR[47] + 40, AVE['8th Ave'] + 90, AVE['6th Ave'] - 60],
  ['Bryant Park', STR[42] - 170, STR[42] + 10, AVE['6th Ave'], AVE['5th Ave']],
  ['Herald Square', STR[34] - 40, STR[34] + 140, AVE['7th Ave'] + 40, AVE['5th Ave'] - 60],
  ['Grand Central', STR[42] - 80, STR[42] + 160, AVE['Madison Ave'], AVE['Lexington Ave']],
  ['Columbus Circle', STR[59] - 90, STR[59] + 60, AVE['9th Ave'] + 120, AVE['7th Ave'] - 100],
  ['Central Park', STR[59] + 12, STR[110], AVE['8th Ave'] + 14, AVE['5th Ave'] - 12],
  ['Hudson Yards', -4200, STR[34] + 60, -1200, AVE['9th Ave']],
  ['Hell’s Kitchen', STR[34] + 60, STR[59], -1200, AVE['8th Ave']],
  ['Koreatown', STR[30] - 80, STR[34] + 20, AVE['6th Ave'], AVE['5th Ave']],
  ['Garment District', STR[30] - 80, STR[42], AVE['9th Ave'], AVE['6th Ave']],
  ['Murray Hill', STR[30] - 80, STR[42] - 20, AVE['5th Ave'], 3200],
  ['Turtle Bay', STR[42] - 20, STR[53], AVE['Lexington Ave'], 3200],
  ['Sutton Place', STR[53], STR[59] + 20, AVE['2nd Ave'], 3200],
  ['Upper West Side', STR[59], 4000, -1200, AVE['8th Ave'] + 14],
  ['Upper East Side', STR[59] + 20, 4000, AVE['5th Ave'] - 12, 3200],
  ['Theater District', STR[42], STR[57], AVE['8th Ave'], AVE['6th Ave']],
  ['Midtown', STR[42], STR[59], AVE['8th Ave'], AVE['Lexington Ave']],
  ['Midtown East', STR[42], STR[59], AVE['Lexington Ave'], 3200],
];
export function zoneAt(x, z) {
  const u = Uw(x, z),
    v = Vw(x, z);
  for (const Z of ZONES) {
    if (u >= Z[1] && u <= Z[2] && v >= Z[3] && v <= Z[4]) return Z[0];
  }
  return 'Manhattan';
}
