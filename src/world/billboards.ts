// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene } from '../core/renderer';
import { TAU, canvasEl, hash01 } from '../core/util';
import { AW, BW, TS } from '../data/nyc';
import { BLD, ringArea } from './collision';
/* ---------- Times Square billboards (original content) ---------- */
export const ADS = [
  ['SAVE THE WORLD', 'The city needs you', '#0d3d6e', '#3db8ff'],
  ['NOVA COLA', 'Taste the skyline', '#b3261b', '#ffd25e'],
  ['DESTROY THE WORLD', 'No experience required', '#1a0d0d', '#ff3348'],
  ['ORBIT PHONES', 'Call anyone, anywhere', '#1d1f3a', '#9fa8ff'],
  ['METRO NEWS 24', 'Times Square under siege?', '#0f2f2a', '#7cffd4'],
  ['SKYLINE', 'Running shoes for rooftops', '#e8e2d4', '#1b1b1b'],
  ['ABADDON', 'Protect it or destroy it', '#140c22', '#d6c8ff'],
  ['BRIGHTWATER', 'Clean energy for a loud city', '#08324a', '#7fe3ff'],
  ['ROOFTOP JAZZ', 'Every night at 9', '#3a1f0d', '#ffb05e'],
  ['PULSE RADIO', '104.7', '#2b0a3a', '#ff6bd6'],
];
export function adTex(i, wide) {
  const W = wide ? 512 : 256,
    H = wide ? 256 : 512,
    c = canvasEl(W, H);
  drawAd(c.getContext('2d'), i, wide, W, H);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
/** Every ad of one shape on one canvas, stacked (wide ads in a column, tall ads in a row). */
function adAtlas(wide) {
  const W = wide ? 512 : 256,
    H = wide ? 256 : 512,
    n = ADS.length;
  const c = canvasEl(wide ? W : W * n, wide ? H * n : H),
    g = c.getContext('2d');
  for (let i = 0; i < n; i++) {
    g.save();
    g.translate(wide ? 0 : i * W, wide ? i * H : 0);
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
    drawAd(g, i, wide, W, H);
    g.restore();
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function drawAd(g, i, wide, W, H) {
  const A = ADS[i % ADS.length];
  const gr = g.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, A[2]);
  gr.addColorStop(1, '#05070d');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  g.fillStyle = A[3];
  for (let k = 0; k < 6; k++) {
    g.globalAlpha = 0.08 + k * 0.02;
    g.beginPath();
    g.arc(W * (0.2 + 0.15 * k), H * (0.7 - 0.08 * k), W * (0.25 + 0.05 * k), 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
  g.fillStyle = A[3];
  g.textAlign = 'center';
  g.font = '900 ' + (wide ? 54 : 40) + 'px "Arial Narrow",Arial,sans-serif';
  const words = A[0].split(' ');
  words.forEach((w, k) =>
    g.fillText(w, W / 2, H * (wide ? 0.42 : 0.4) + k * (wide ? 56 : 46) - (words.length - 1) * (wide ? 28 : 23)),
  );
  g.fillStyle = '#ffffff';
  g.font = '600 ' + (wide ? 22 : 18) + 'px Arial,sans-serif';
  g.fillText(A[1], W / 2, H * (wide ? 0.82 : 0.78));
}
// All billboards are two meshes (wide and tall ads), each drawn in one call from an atlas of every ad; changing
// the ad on a board moves its four UVs to another cell of the atlas.
export const BILLBOARDS = [];
const BB = { mats: [] as T.MeshBasicMaterial[], uv: { w: null as T.BufferAttribute | null, t: null as T.BufferAttribute | null } };
function setAdUV(b) {
  const a = b.wide ? BB.uv.w : BB.uv.t;
  const n = ADS.length,
    k = b.i;
  // plane vertex order: top-left, top-right, bottom-left, bottom-right
  const u0 = b.wide ? 0 : k / n,
    u1 = b.wide ? 1 : (k + 1) / n,
    v1 = b.wide ? 1 - k / n : 1,
    v0 = b.wide ? 1 - (k + 1) / n : 0;
  const o = b.v;
  a.setXY(o, u0, v1);
  a.setXY(o + 1, u1, v1);
  a.setXY(o + 2, u0, v0);
  a.setXY(o + 3, u1, v0);
  a.needsUpdate = true;
}
export function buildBillboards() {
  const parts = { w: [] as T.BufferGeometry[], t: [] as T.BufferGeometry[] };
  const counts = { w: 0, t: 0 };
  let n = 0;
  const done = () => finishBillboards(parts);
  for (const b of BLD) {
    if (Math.hypot(b.cx - TS.x, b.cz - TS.z) > 300 || b.h < 12) continue;
    const ring = b.rings[0],
      m = ring.length / 2,
      A = ringArea(ring),
      s = Math.sign(A);
    for (let k = 0; k < m; k++) {
      const x0 = ring[k * 2],
        z0 = ring[k * 2 + 1],
        x1 = ring[((k + 1) % m) * 2],
        z1 = ring[((k + 1) % m) * 2 + 1],
        ex = x1 - x0,
        ez = z1 - z0,
        len = Math.hypot(ex, ez);
      if (len < 7) continue;
      const nx = (s * ez) / len,
        nz = (-s * ex) / len,
        mx = (x0 + x1) / 2,
        mz = (z0 + z1) / 2;
      const rel = { x: mx - TS.x, z: mz - TS.z };
      const along = rel.x * AW.x + rel.z * AW.z,
        perp = rel.x * BW.x + rel.z * BW.z;
      if (Math.abs(perp) > 120 || Math.abs(along) > 320) continue;
      const toAx = -Math.sign(perp) * (nx * BW.x + nz * BW.z);
      const toAl = Math.abs(nx * AW.x + nz * AW.z);
      if (toAx < 0.25 && !(toAl > 0.8 && Math.abs(perp) < 70)) continue;
      const stack = b.h > 70 ? 4 : b.h > 40 ? 3 : 2;
      let yb = 6.5;
      for (let st = 0; st < stack; st++) {
        const wide = len > 14 && hash01(b.id + k + st) < 0.65;
        const w = Math.min(len * 0.88, wide ? 30 : 13),
          h = wide ? w * 0.52 : w * 1.5;
        const y = yb + h / 2;
        yb += h + 1.5;
        if (y + h / 2 > b.h - 1) break;
        const geo = new T.PlaneGeometry(w, h);
        geo.rotateY(Math.atan2(nx, nz));
        geo.translate(mx + nx * 0.35, y, mz + nz * 0.35);
        const key = wide ? 'w' : 't';
        parts[key].push(geo);
        BILLBOARDS.push({ wide, i: (n + st * 3) % ADS.length, t: hash01(n) * 6, v: counts[key] });
        counts[key] += 4;
        n++;
      }
      if (n > 180) return done();
    }
  }
  done();
}
function finishBillboards(parts) {
  for (const key of ['w', 't']) {
    if (!parts[key].length) continue;
    const geo = mergeGeometries(parts[key]);
    parts[key].forEach((g) => g.dispose());
    const mat = new T.MeshBasicMaterial({ map: adAtlas(key === 'w'), toneMapped: false });
    BB.mats.push(mat);
    BB.uv[key] = geo.attributes.uv as T.BufferAttribute;
    const m = new T.Mesh(geo, mat);
    m.name = 'billboards';
    scene.add(m);
  }
  for (const b of BILLBOARDS) setAdUV(b);
}
export function updBillboards(dt, night) {
  for (const b of BILLBOARDS) {
    b.t -= dt;
    if (b.t <= 0) {
      b.t = 5 + Math.random() * 4;
      b.i = (b.i + 1) % ADS.length;
      setAdUV(b);
    }
  }
  for (const m of BB.mats) m.color.setScalar(0.75 + 0.25 * night);
}
