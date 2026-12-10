// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { scene } from '../core/renderer';
import { TAU, canvasEl, hash01 } from '../core/util';
import { AW, BW, TS } from '../data/nyc';
import { BLD, ringArea } from './collision';
/* ---------- Times Square billboards (original content) ---------- */
export const ADS = [
  ['JOIN THE HEROES', 'The city needs you', '#0d3d6e', '#3db8ff'],
  ['NOVA COLA', 'Taste the skyline', '#b3261b', '#ffd25e'],
  ['VILLAINS WANTED', 'No experience required', '#1a0d0d', '#ff5a2b'],
  ['ORBIT PHONES', 'Call anyone, anywhere', '#1d1f3a', '#9fa8ff'],
  ['METRO NEWS 24', 'Times Square under siege?', '#0f2f2a', '#7cffd4'],
  ['SKYLINE', 'Running shoes for rooftops', '#e8e2d4', '#1b1b1b'],
  ['FAULT LINE', 'Protect it or destroy it', '#140c22', '#d6c8ff'],
  ['BRIGHTWATER', 'Clean energy for a loud city', '#08324a', '#7fe3ff'],
  ['ROOFTOP JAZZ', 'Every night at 9', '#3a1f0d', '#ffb05e'],
  ['PULSE RADIO', '104.7', '#2b0a3a', '#ff6bd6'],
];
export function adTex(i, wide) {
  const W = wide ? 512 : 256,
    H = wide ? 256 : 512,
    c = canvasEl(W, H),
    g = c.getContext('2d'),
    A = ADS[i % ADS.length];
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
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
export const BILLBOARDS = [];
export function buildBillboards() {
  const texW = ADS.map((_, i) => adTex(i, true)),
    texT = ADS.map((_, i) => adTex(i, false));
  let n = 0;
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
        const mat = new T.MeshBasicMaterial({
          map: (wide ? texW : texT)[(n + st * 3) % ADS.length],
          toneMapped: false,
        });
        const pl = new T.Mesh(new T.PlaneGeometry(w, h), mat);
        pl.position.set(mx + nx * 0.35, y, mz + nz * 0.35);
        pl.rotation.y = Math.atan2(nx, nz);
        scene.add(pl);
        BILLBOARDS.push({ m: pl, wide, i: (n + st * 3) % ADS.length, t: hash01(n) * 6, texW, texT });
        n++;
      }
      if (n > 180) return;
    }
  }
}
export function updBillboards(dt, night) {
  for (const b of BILLBOARDS) {
    b.t -= dt;
    if (b.t <= 0) {
      b.t = 5 + Math.random() * 4;
      b.i = (b.i + 1) % ADS.length;
      b.m.material.map = (b.wide ? b.texW : b.texT)[b.i];
    }
    b.m.material.color.setScalar(0.75 + 0.25 * night);
  }
}
