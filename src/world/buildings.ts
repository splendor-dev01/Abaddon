// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { G, MAT_LIT, gb, gbAdd, gbGeo } from '../core/geom';
import { maxAniso } from '../core/renderer';
import { canvasEl, col, hash01, mulberry } from '../core/util';
import { envHooks } from '../environment/env';
import { inBuilding, ringArea } from './collision';
import { addDetail } from './surfaces';
/* ---------- facade textures (original, procedural) ---------- */
export const FAC = [
  {
    wall: '#8b4a3a',
    noise: 1,
    cols: 6,
    rows: 5,
    px: 0.2,
    py: 0.2,
    pb: 0.14,
    frame: '#ebe3d4',
    g1: '#3c4a5d',
    g2: '#1c2532',
    mull: '#ebe3d4',
    lit: 0.3,
    base: '#8b4a3a',
  },
  {
    wall: '#b6a789',
    noise: 1,
    cols: 6,
    rows: 5,
    px: 0.22,
    py: 0.2,
    pb: 0.14,
    frame: '#a08f6d',
    g1: '#3a4759',
    g2: '#1b232f',
    mull: '#a08f6d',
    lit: 0.28,
    base: '#b2a486',
  },
  {
    wall: '#294462',
    noise: 0,
    cols: 8,
    rows: 5,
    px: 0.03,
    py: 0.03,
    pb: 0.07,
    frame: null,
    g1: '#b4d3ee',
    g2: '#4f7ba8',
    mull: '#1b2b3e',
    lit: 0.14,
    base: '#557ea6',
  },
  {
    wall: '#192130',
    noise: 0,
    cols: 8,
    rows: 5,
    px: 0.04,
    py: 0.05,
    pb: 0.08,
    frame: null,
    g1: '#62778f',
    g2: '#1d2838',
    mull: '#10161f',
    lit: 0.3,
    base: '#2f3a4d',
  },
  {
    wall: '#c5c3ba',
    noise: 0,
    cols: 4,
    rows: 5,
    px: 0.04,
    py: 0.32,
    pb: 0.22,
    frame: null,
    g1: '#52617a',
    g2: '#2a3549',
    mull: '#b5b3aa',
    lit: 0.26,
    base: '#bfbdb4',
  },
  {
    wall: '#5c3b31',
    noise: 1,
    cols: 5,
    rows: 5,
    px: 0.22,
    py: 0.18,
    pb: 0.16,
    frame: '#cdbb9c',
    g1: '#2e3542',
    g2: '#141a24',
    mull: '#cdbb9c',
    lit: 0.25,
    base: '#5c3b31',
  },
  {
    wall: '#22433d',
    noise: 0,
    cols: 8,
    rows: 5,
    px: 0.03,
    py: 0.03,
    pb: 0.07,
    frame: null,
    g1: '#a6d6c9',
    g2: '#3e7a6d',
    mull: '#152e29',
    lit: 0.12,
    base: '#4f857a',
  },
];
export function facadeTex(v, emi) {
  const S = 512,
    c = canvasEl(S, S),
    g = c.getContext('2d'),
    r = mulberry(91 + v * 17 + (emi ? 5 : 0)),
    P = FAC[v];
  g.fillStyle = emi ? '#000' : P.wall;
  g.fillRect(0, 0, S, S);
  if (!emi && P.noise) {
    for (let k = 0; k < 5000; k++) {
      g.fillStyle = 'rgba(0,0,0,' + (r() * 0.08).toFixed(3) + ')';
      g.fillRect(r() * S, r() * S, 3 + r() * 8, 2 + r() * 2);
    }
  }
  const cw = S / P.cols,
    rh = S / P.rows;
  for (let j = 0; j < P.rows; j++) {
    for (let i = 0; i < P.cols; i++) {
      const x = i * cw,
        y = j * rh,
        wx = x + cw * P.px,
        wy = y + rh * P.py,
        ww = cw * (1 - 2 * P.px),
        wh = rh * (1 - P.py - P.pb);
      if (emi) {
        if (r() < P.lit) {
          g.globalAlpha = 0.55 + r() * 0.45;
          g.fillStyle = r() < 0.8 ? '#ffcf86' : '#d6e8ff';
          g.fillRect(wx, wy, ww, wh);
          g.globalAlpha = 1;
        }
        continue;
      }
      if (P.frame) {
        g.fillStyle = P.frame;
        g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
      }
      const gr = g.createLinearGradient(0, wy, 0, wy + wh);
      gr.addColorStop(0, P.g1);
      gr.addColorStop(1, P.g2);
      g.fillStyle = gr;
      g.fillRect(wx, wy, ww, wh);
      g.fillStyle = 'rgba(255,255,255,' + (r() * 0.12).toFixed(3) + ')';
      g.fillRect(wx, wy, ww * r(), wh);
      if (P.mull) {
        g.fillStyle = P.mull;
        g.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
        if (!P.frame) g.fillRect(wx, wy + wh * 0.5, ww, 2);
      }
    }
    if (!emi && P.frame) {
      g.fillStyle = 'rgba(0,0,0,.18)';
      g.fillRect(0, j * rh + rh - 4, S, 4);
    }
  }
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}
export const SHOPS = [
  'DELI',
  'PIZZA',
  'CAFÉ',
  'PHARMACY',
  'BANK',
  'HOTEL',
  'BAGELS',
  'NEWS',
  'SHOES',
  'GROCERY',
  'DINER',
  'BOOKS',
  'FLOWERS',
  'TACOS',
  'RAMEN',
  'GYM',
];
export function storeTex(emi) {
  const W = 2048,
    H = 512,
    c = canvasEl(W, H),
    g = c.getContext('2d'),
    r = mulberry(emi ? 303 : 301);
  g.fillStyle = emi ? '#000' : '#2a2622';
  g.fillRect(0, 0, W, H);
  const signs = ['#b3261b', '#1f4e8c', '#2d6a3e', '#e0a526', '#6b2d6b', '#1b1b1b', '#c4501d', '#0f6b6b'];
  for (let row = 0; row < 2; row++)
    for (let k = 0; k < 4; k++) {
      const x = k * 512,
        y = row * 256,
        sc = signs[(row * 4 + k) % signs.length],
        word = SHOPS[(row * 4 + k * 3 + 1) % SHOPS.length];
      if (emi) {
        g.fillStyle = '#ffd99a';
        g.globalAlpha = 0.85;
        g.fillRect(x + 30, y + 88, 452, 150);
        g.globalAlpha = 1;
        g.fillStyle = '#fff3d6';
        g.font = '700 40px sans-serif';
        g.textAlign = 'center';
        g.fillText(word, x + 256, y + 62);
        continue;
      }
      g.fillStyle = '#3b342d';
      g.fillRect(x, y, 512, 256);
      g.fillStyle = sc;
      g.fillRect(x + 12, y + 20, 488, 58);
      g.fillStyle = '#f4efe4';
      g.font = '700 40px sans-serif';
      g.textAlign = 'center';
      g.fillText(word, x + 256, y + 62);
      const gr = g.createLinearGradient(0, y + 88, 0, y + 238);
      gr.addColorStop(0, '#c9b48a');
      gr.addColorStop(1, '#5b4a36');
      g.fillStyle = gr;
      g.fillRect(x + 30, y + 88, 452, 150);
      g.fillStyle = '#211d19';
      g.fillRect(x + 250, y + 88, 4, 150);
      g.fillRect(x + 380, y + 100, 70, 138);
      g.fillStyle = '#8f8676';
      g.fillRect(x + 384, y + 104, 62, 134);
      if (r() < 0.5) {
        for (let s = 0; s < 8; s++) {
          g.fillStyle = s % 2 ? sc : '#efe9dc';
          g.beginPath();
          g.moveTo(x + 24 + s * 58, y + 80);
          g.lineTo(x + 24 + (s + 1) * 58, y + 80);
          g.lineTo(x + 24 + (s + 1) * 58 + 6, y + 104);
          g.lineTo(x + 24 + s * 58 + 6, y + 104);
          g.fill();
        }
      }
    }
  const t = new T.CanvasTexture(c);
  t.wrapS = T.RepeatWrapping;
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}
// facade variant -> [Poly Haven texture, strength]; variants 2, 3 and 6 are glass
const FAC_DETAIL: Record<number, [string, number]> = {
  0: ['brick_wall_001', 0.6],
  1: ['concrete_wall_003', 0.35],
  4: ['concrete_wall_003', 0.3],
  5: ['brick_wall_001', 0.55],
};
export let FACMAT = [],
  STOREMAT = null;
export const ROOFMAT = new T.MeshStandardMaterial({ vertexColors: true });
export const LOMAT = new T.MeshStandardMaterial({ vertexColors: true, emissive: 0x000000 });
export function initFacades() {
  FACMAT = FAC.map((P, v) => {
    const m = new T.MeshStandardMaterial({
      map: facadeTex(v, false),
      emissiveMap: facadeTex(v, true),
      emissive: 0xffffff,
      emissiveIntensity: 0.2,
    });
    // masonry variants get real brick / stone texture on their wall areas (glass curtain walls stay as drawn)
    const d = FAC_DETAIL[v];
    return d ? addDetail(m, { mode: 'uv', id: d[0], strength: d[1], uvMetres: 16, wall: col(P.wall) }) : m;
  });
  STOREMAT = new T.MeshStandardMaterial({
    map: storeTex(false),
    emissiveMap: storeTex(true),
    emissive: 0xffffff,
    emissiveIntensity: 0.3,
  });
}
envHooks.push((day, night) => {
  for (const m of FACMAT) m.emissiveIntensity = 0.04 + 1.15 * night + (1 - day) * 0.25;
  if (STOREMAT) STOREMAT.emissiveIntensity = 0.25 + 1.1 * night;
  LOMAT.emissive.setRGB(0.11 * night, 0.09 * night, 0.06 * night);
});

/* ---------- building geometry ---------- */
export const VARCOL = FAC.map((P) => col(P.base));
export function quadUV(A, x0, z0, x1, z1, y0, y1, u0, u1, v0, v1, flip, nx, nz) {
  if (flip) {
    const t = u0;
    u0 = u1;
    u1 = t;
  }
  const P = [
    [x0, y0, z0, u0, v0],
    [x1, y0, z1, u1, v0],
    [x1, y1, z1, u1, v1],
    [x0, y1, z0, u0, v1],
  ];
  const idx = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
  for (const k of idx) {
    const q = P[k];
    A.p.push(q[0], q[1], q[2]);
    A.n.push(nx, 0, nz);
    A.u.push(q[3], q[4]);
  }
}
export function quadC(A, x0, z0, x1, z1, y0, y1, flip, nx, nz, c) {
  const P = [
    [x0, y0, z0],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z0],
  ];
  const idx = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
  for (const k of idx) {
    const q = P[k];
    A.p.push(q[0], q[1], q[2]);
    A.n.push(nx, 0, nz);
    A.c.push(c.r, c.g, c.b);
  }
}
export function roofTris(C, b, c) {
  const toV = (r) => {
    const a = [];
    for (let k = 0; k < r.length / 2; k++) a.push(new T.Vector2(r[k * 2], r[k * 2 + 1]));
    return a;
  };
  const outer = toV(b.rings[0]),
    holes = b.rings.slice(1).map(toV);
  let faces;
  try {
    faces = T.ShapeUtils.triangulateShape(
      outer.slice(),
      holes.map((h) => h.slice()),
    );
  } catch (e) {
    return;
  }
  const all = outer.concat(...holes);
  for (const f of faces) {
    let a = all[f[0]],
      p = all[f[1]],
      q = all[f[2]];
    if (!a || !p || !q) continue;
    const ny = (p.y - a.y) * (q.x - a.x) - (p.x - a.x) * (q.y - a.y);
    if (ny < 0) {
      const t = p;
      p = q;
      q = t;
    }
    for (const v of [a, p, q]) {
      C.p.push(v.x, b.h, v.y);
      C.n.push(0, 1, 0);
      C.c.push(c.r, c.g, c.b);
    }
  }
}
export function mkGeo(A, uv) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(A.p, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(A.n, 3));
  if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(A.u, 2));
  if (A.c && A.c.length) g.setAttribute('color', new T.Float32BufferAttribute(A.c, 3));
  g.computeBoundingSphere();
  return g;
}
export const ROOFC = [col('#5a616d'), col('#6b6f76'), col('#4b525c'), col('#7a786f')];
export function buildBuildings(list, mode) {
  const hi = mode === 'hi',
    grp = new T.Group();
  const W = hi ? FAC.map(() => ({ p: [], n: [], u: [] })) : null,
    ST = hi ? { p: [], n: [], u: [] } : null,
    C = { p: [], n: [], c: [] },
    P = hi ? gb() : null;
  for (const b of list) {
    if (mode === 'lo' && b.h < 14) continue;
    const vc = VARCOL[b.v];
    for (let r = 0; r < b.rings.length; r++) {
      const ring = b.rings[r],
        n = ring.length / 2,
        A = ringArea(ring),
        hole = r > 0;
      let per = 0;
      const s = Math.sign(A) * (hole ? -1 : 1);
      for (let k = 0; k < n; k++) {
        const x0 = ring[k * 2],
          z0 = ring[k * 2 + 1],
          x1 = ring[((k + 1) % n) * 2],
          z1 = ring[((k + 1) % n) * 2 + 1],
          ex = x1 - x0,
          ez = z1 - z0,
          len = Math.hypot(ex, ez);
        if (len < 0.2) continue;
        const nx = (s * ez) / len,
          nz = (-s * ex) / len,
          flip = s > 0;
        if (hi) {
          const sh = Math.min(5, b.h);
          quadUV(ST, x0, z0, x1, z1, 0, sh, per / 48, (per + len) / 48, b.sr, b.sr + sh / 10, flip, nx, nz);
          if (b.h > 5)
            quadUV(
              W[b.v],
              x0,
              z0,
              x1,
              z1,
              5,
              b.h,
              per / 16 + b.ou,
              (per + len) / 16 + b.ou,
              5 / 16 + b.ov,
              b.h / 16 + b.ov,
              flip,
              nx,
              nz,
            );
        } else quadC(C, x0, z0, x1, z1, 0, b.h, flip, nx, nz, vc);
        per += len;
      }
    }
    roofTris(C, b, ROOFC[b.id % 4]);
    if (hi) {
      const hv = hash01(b.id * 5 + 3);
      if (b.h > 18 && b.h < 95 && b.area > 220 && hv < 0.3 && inBuilding(b, b.cx, b.cz)) {
        const x = b.cx,
          z = b.cz,
          y = b.h;
        for (const [ox, oz] of [
          [-1.3, -1.3],
          [1.3, -1.3],
          [-1.3, 1.3],
          [1.3, 1.3],
        ])
          gbAdd(P, G.box, x + ox, y + 1.6, z + oz, '#3a3530', { sx: 0.18, sy: 3.2, sz: 0.18 });
        gbAdd(P, G.cyl12, x, y + 5.3, z, '#7b5a3d', { sx: 2.1, sy: 4.2, sz: 2.1 });
        gbAdd(P, G.cone12, x, y + 8.1, z, '#4c3a2b', { sx: 2.2, sy: 1.4, sz: 2.2 });
      } else if (b.area > 300 && b.h > 12 && inBuilding(b, b.cx, b.cz)) {
        gbAdd(P, G.box, b.cx, b.h + 1, b.cz, '#9a9ea6', { sx: 4 + hv * 6, sy: 2, sz: 3 + hv * 4 });
      }
      if (b.h > 170 && inBuilding(b, b.cx, b.cz))
        gbAdd(P, G.cyl, b.cx, b.h + 14, b.cz, '#b8bcc4', { sx: 0.5, sy: 28, sz: 0.5 });
    }
  }
  if (hi) {
    W.forEach((A, v) => {
      if (!A.p.length) return;
      const m = new T.Mesh(mkGeo(A, true), FACMAT[v]);
      m.castShadow = true;
      m.receiveShadow = true;
      grp.add(m);
    });
    if (ST.p.length) {
      const m = new T.Mesh(mkGeo(ST, true), STOREMAT);
      m.receiveShadow = true;
      grp.add(m);
    }
    if (P.p.length) {
      const m = new T.Mesh(gbGeo(P), MAT_LIT);
      m.castShadow = true;
      grp.add(m);
    }
  }
  if (C.p.length) {
    const m = new T.Mesh(mkGeo(C, false), hi ? ROOFMAT : LOMAT);
    m.receiveShadow = hi;
    m.castShadow = hi;
    grp.add(m);
  }
  return grp;
}
export function disposeGroup(g) {
  g.traverse((o: any) => {
    if (o.isMesh && o.geometry) o.geometry.dispose();
  });
  if (g.parent) g.parent.remove(g);
}
