// Facades for every building that is not in the detailed street blocks: the game's Midtown tiles, the skyline beyond
// Midtown and the far shores. Windows, storefronts and night lighting are drawn per pixel from metric wall
// coordinates, so a building looks like a building at every distance without extra geometry:
//   - five construction types, picked per building from its height and variant: pre-war brick, limestone, post-war
//     masonry, glass curtain wall, ribbon-window office tower; each with its own floor height, bay width and window
//     size, and colours from real Manhattan materials;
//   - brick and stone photo detail (Poly Haven, CC0) near the camera, weathering, grime at the base, a parapet cap;
//   - ground-floor storefronts with sign bands;
//   - by night every window is its own room: lit or dark, warm homes, cooler offices that light whole floors, a few
//     TV-blue rooms; the share of lit windows follows the clock; shops close late; some towers floodlight their crowns;
//   - windows smaller than a pixel blend into their average, so the skyline does not shimmer.
import * as T from 'three';
import { clamp, hash01, mulberry } from '../core/util';
import { ENV, envHooks } from '../environment/env';
import { detailTex } from './surfaces';

/** Shared uniforms: the clock drives them (envHooks below). */
export const CITY = {
  uLit: { value: 0.5 }, // share of rooms with the light on
  uWin: { value: 0 }, // how much interior light shows (0 by day .. 1 by night)
  uShop: { value: 0.9 }, // share of shops open
  uCrown: { value: 0 }, // tower crown floodlights
  uDetailK: { value: 0 },
  tBrick: { value: null as T.Texture | null },
  tStone: { value: null as T.Texture | null },
};
let loaded = 0;
CITY.tBrick.value = detailTex('brick_wall_001', () => (CITY.uDetailK.value = ++loaded >= 2 ? 1 : 0));
CITY.tStone.value = detailTex('concrete_wall_003', () => (CITY.uDetailK.value = ++loaded >= 2 ? 1 : 0));

/** Construction types (aSty.x). */
export const K = { BRICK: 0, STONE: 1, CURTAIN: 2, RIBBON: 3, POSTWAR: 4 };
const PAL: Record<number, string[]> = {
  [K.BRICK]: ['#7d4031', '#8a4a37', '#6f3b2e', '#965540', '#a0624a', '#7a5242', '#b07a5a', '#c49a72', '#d2c3a8', '#5d3a2e'],
  [K.STONE]: ['#c8bca4', '#b9ad94', '#d4cbb6', '#a89c86', '#e0d8c6', '#9d978c'],
  [K.CURTAIN]: ['#2b3540', '#33403f', '#3d3a36', '#4a5058', '#1f2328', '#5a6470'],
  [K.RIBBON]: ['#9da3a8', '#c2c0b8', '#6f767e', '#d8d6ce', '#4a4f55'],
  [K.POSTWAR]: ['#b8b2a6', '#a29d94', '#c9c3b5', '#8d8880', '#d6d0c2'],
};
const PALC: Record<number, T.Color[]> = {};
for (const k in PAL) PALC[k] = PAL[k].map((h) => new T.Color(h));

export type CityStyle = { kind: number; fh: number; bay: number; gf: number; wr: number; tsel: number; seed: number; tint: T.Color };
/** A building's construction, from its height and the game's facade variant (deterministic per id). */
export function cityStyle(b: { id: number; h: number; v: number }): CityStyle {
  const r = mulberry(b.id * 7919 + 17);
  r();
  const h = b.h,
    v = b.v;
  let kind: number;
  if (v === 2 || v === 3 || v === 6) kind = h >= 30 ? (r() < 0.68 ? K.CURTAIN : K.RIBBON) : K.POSTWAR;
  else if (v === 0 || v === 5) kind = h > 110 ? K.STONE : K.BRICK;
  else kind = h > 90 ? (r() < 0.5 ? K.RIBBON : K.STONE) : r() < 0.6 ? K.STONE : K.POSTWAR;
  const pal = PALC[kind];
  const tint = pal[Math.floor(r() * pal.length)].clone().multiplyScalar(0.9 + r() * 0.18);
  const FH = [3.05, 3.3, 3.95, 3.75, 2.95],
    fh = FH[kind] * (0.96 + r() * 0.08);
  const bay =
    kind === K.CURTAIN || kind === K.RIBBON ? 1.5 + r() * 0.1 : kind === K.POSTWAR ? 2.8 + r() * 0.6 : kind === K.STONE ? 2.3 + r() * 0.6 : 2.0 + r() * 0.6;
  const wr = kind === K.POSTWAR ? 0.6 + r() * 0.15 : kind === K.STONE ? 0.45 + r() * 0.1 : 0.42 + r() * 0.12;
  const gf = h > 9 ? 4.2 + r() * 0.8 : 0;
  return { kind, fh, bay, gf, wr, tsel: r(), seed: hash01(b.id * 3.17 + 0.5), tint };
}

/** Wall geometry with metric wall coordinates and per-building style attributes. Indexed quads. */
export class WallBuf {
  p: number[] = [];
  n: number[] = [];
  m: number[] = [];
  c: number[] = [];
  f: number[] = [];
  s: number[] = [];
  i: number[] = [];
  quad(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, u0: number, u1: number, flip: boolean, nx: number, nz: number, st: CityStyle, top: number) {
    if (flip) [u0, u1] = [u1, u0];
    const b = this.p.length / 3;
    const P = [
      [x0, y0, z0, u0],
      [x1, y0, z1, u1],
      [x1, y1, z1, u1],
      [x0, y1, z0, u0],
    ];
    for (const q of P) {
      this.p.push(q[0], q[1], q[2]);
      this.n.push(nx, 0, nz);
      this.m.push(q[3], q[1]);
      this.c.push(st.tint.r, st.tint.g, st.tint.b);
      this.f.push(st.fh, st.bay, st.gf, st.seed);
      this.s.push(st.kind, top, st.wr, st.tsel);
    }
    if (flip) this.i.push(b, b + 2, b + 1, b, b + 3, b + 2);
    else this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aMUv', new T.Float32BufferAttribute(this.m, 2));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aFac', new T.Float32BufferAttribute(this.f, 4));
    g.setAttribute('aSty', new T.Float32BufferAttribute(this.s, 4));
    const n = this.p.length / 3;
    g.setIndex(n > 65535 ? new T.Uint32BufferAttribute(this.i, 1) : new T.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    return g;
  }
}

const GLSL_COMMON = /* glsl */ `
uniform float uLit, uWin, uShop, uCrown, uDetailK;
uniform sampler2D tBrick, tStone;
varying vec2 vMUv; varying vec4 vFac; varying vec4 vSty; varying float vRoof;
float cfH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// 1 inside [a, b], antialiased over w
float cfBox(float x, float a, float b, float w) { return clamp(min(x - a, b - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float cfNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cfH(i), cfH(i + vec2(1.0, 0.0)), f.x), mix(cfH(i + vec2(0.0, 1.0)), cfH(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 cfGlassTint(float t) {
  return t < 0.3 ? vec3(0.13, 0.17, 0.22) : t < 0.5 ? vec3(0.12, 0.19, 0.17) : t < 0.65 ? vec3(0.2, 0.15, 0.1) : t < 0.85 ? vec3(0.24, 0.26, 0.28) : vec3(0.06, 0.07, 0.08);
}
`;

// after <color_fragment>: diffuseColor holds the building's tint
const GLSL_FACADE = /* glsl */ `
float cfG = 0.0, cfM = 0.0; vec3 cfE = vec3(0.0);
if (vRoof < 0.5) {
  float kind = vSty.x, top = vSty.y, wr = vSty.z, tsel = vSty.w;
  float fh = vFac.x, bay = vFac.y, gf = vFac.z, seed = vFac.w;
  vec2 p = vMUv;
  bool glassy = kind > 1.5 && kind < 3.5;
  // real brick / stone structure near the camera, faded out before its texels get smaller than a pixel
  vec2 duv = p / 3.0;
  float tw = length(fwidth(duv));
  float dk = (1.0 - smoothstep(0.012, 0.07, tw)) * uDetailK * (glassy ? 0.0 : 0.75);
  vec3 dtx = kind < 0.5 ? texture2D(tBrick, duv).rgb : texture2D(tStone, duv).rgb;
  diffuseColor.rgb *= mix(vec3(1.0), dtx * 2.0, dk);
  // weathering: broad blotches and rain streaks, grime at the base
  diffuseColor.rgb *= 0.9 + 0.2 * cfNoise(p / vec2(11.0, 17.0) + seed * 7.0);
  diffuseColor.rgb *= 0.94 + 0.06 * cfNoise(vec2(p.x * 1.3, p.y * 0.05) + seed * 3.0);
  diffuseColor.rgb *= 0.72 + 0.28 * smoothstep(0.0, 2.2, p.y);
  float par = top - 1.0;
  float fy = (p.y - gf) / fh, fx = p.x / bay;
  vec2 cell = floor(vec2(fx, fy)), f = fract(vec2(fx, fy));
  float wx = fwidth(fx), wy = fwidth(fy);
  float far = smoothstep(0.25, 0.6, max(wx, wy));
  float upper = step(gf, p.y) * (1.0 - smoothstep(par - 0.6, par - 0.3, p.y));
  float g = 0.0, cover = 0.0, frm = 0.0, edge = 0.0;
  if (!glassy) {
    float x0 = 0.5 - wr * 0.5, x1 = 0.5 + wr * 0.5, y0 = 0.3, y1 = 0.84;
    g = cfBox(f.x, x0, x1, wx) * cfBox(f.y, y0, y1, wy);
    float fr = cfBox(f.x, x0 - 0.045, x1 + 0.045, wx) * cfBox(f.y, y0 - 0.06, y1 + 0.035, wy);
    frm = fr - g;
    // reveal: shadow along the top and one side of the opening
    edge = g * (1.0 - smoothstep(0.0, 0.07, min(y1 - f.y, f.x - x0)));
    cover = wr * (y1 - y0);
    // sash bar for older buildings
    if (kind < 1.5) frm = max(frm, g * (1.0 - cfBox(f.y, 0.0, 0.565, wy) * 1.0 - cfBox(f.y, 0.59, 1.0, wy)) * (1.0 - far));
  } else if (kind < 2.5) {
    float mull = 1.0 - cfBox(f.x, 0.035, 0.965, wx);
    float spand = 1.0 - cfBox(f.y, 0.26, 0.995, wy);
    g = (1.0 - mull) * (1.0 - spand);
    frm = mull;
    cover = 0.93 * 0.735;
  } else {
    float band = cfBox(f.y, 0.36, 0.9, wy);
    float mull = 1.0 - cfBox(f.x, 0.025, 0.975, wx);
    g = band * (1.0 - mull);
    frm = band * mull;
    cover = 0.95 * 0.54;
  }
  g = mix(g, cover, far) * upper;
  frm = frm * (1.0 - far) * upper;
  edge *= (1.0 - far) * upper;
  // stone belt course over the shopfronts of masonry buildings
  if (!glassy && gf > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.58, 0.5), cfBox(p.y, gf - 0.05, gf + 0.4, fwidth(p.y)) * (kind < 0.5 ? 1.0 : 0.0));
  // a room behind every window
  float r = cfH(cell + seed * 31.0);
  float rf = cfH(vec2(cell.y, seed * 13.0));
  // offices empty out after work: whole floors stay lit for cleaning crews and late shifts
  float on = glassy ? step(rf, uLit * 0.55) * step(0.12, r) : step(r, uLit);
  vec3 warm = mix(vec3(1.0, 0.56, 0.26), vec3(1.0, 0.76, 0.5), cfH(cell * 1.7 + seed));
  vec3 cool = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.96, 0.9), cfH(cell * 2.3 + seed));
  float tv = step(0.93, cfH(cell * 4.1 + seed));
  vec3 lc = glassy ? cool : mix(warm, cool, step(0.8, cfH(cell * 3.1 + seed)));
  lc = mix(lc, vec3(0.35, 0.5, 1.0) * 0.6, tv * (glassy ? 0.0 : 1.0));
  float br = 0.3 + 0.7 * cfH(cell * 5.3 + seed);
  // curtains / blinds drawn in some homes, ceiling light brighter at the top
  float blind = glassy ? 0.0 : step(0.55, cfH(cell * 7.7 + seed)) * (1.0 - far);
  float shade = mix(1.0, 0.35 + 0.65 * smoothstep(0.3, 0.75, f.y), blind);
  vec3 room = lc * br * shade * (0.55 + 0.45 * smoothstep(0.2, 0.95, f.y)) * on * (glassy ? 0.7 : 1.0);
  // windows stay individual points of light down to a fraction of a pixel (a night skyline is a field of lights, not
  // a grey wall); only far below that do they fade to a dimmed average
  vec3 avg = (glassy ? vec3(0.85, 0.9, 1.0) * 0.23 : vec3(1.0, 0.68, 0.42)) * uLit * 0.3;
  room = mix(room, avg, smoothstep(1.5, 4.0, max(wx, wy)));
  // glass by day: dark, reflective; offices tinted and coated
  vec3 gc = glassy ? cfGlassTint(tsel) : vec3(0.03, 0.035, 0.045);
  vec3 fc = glassy ? vec3(0.32, 0.34, 0.36) : (tsel > 0.55 ? vec3(0.72, 0.71, 0.68) : vec3(0.05, 0.05, 0.05));
  diffuseColor.rgb = mix(diffuseColor.rgb, fc, frm);
  diffuseColor.rgb = mix(diffuseColor.rgb, gc * (1.0 - 0.6 * edge), g);
  cfE += room * g * (1.0 - 0.75 * edge) * uWin * 2.4;
  cfG = g;
  cfM = glassy ? 0.75 * g + 0.6 * frm : 0.0;
  // ground floor: storefronts under sign bands
  if (gf > 0.5 && p.y < gf) {
    float sx = p.x / 7.5, sid = floor(sx), sf = fract(sx), sw = fwidth(sx), yw = fwidth(p.y);
    float gl = cfBox(p.y, 0.4, gf - 1.4, yw) * cfBox(sf, 0.05, 0.95, sw);
    gl *= 1.0 - (1.0 - cfBox(fract(p.x / 2.5), 0.03, 0.97, fwidth(p.x / 2.5))) * (1.0 - far);
    float sign = cfBox(p.y, gf - 1.25, gf - 0.35, yw) * cfBox(sf, 0.06, 0.94, sw);
    float hs = cfH(vec2(sid, seed * 19.0));
    vec3 sc = hs < 0.2 ? vec3(0.5, 0.05, 0.04) : hs < 0.35 ? vec3(0.04, 0.12, 0.35) : hs < 0.5 ? vec3(0.04, 0.22, 0.08) : hs < 0.6 ? vec3(0.65, 0.45, 0.05) : hs < 0.75 ? vec3(0.08) : vec3(0.75, 0.72, 0.66);
    diffuseColor.rgb = mix(diffuseColor.rgb, sc, sign);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.04, 0.045), gl);
    float open = step(cfH(vec2(sid, seed * 5.0 + 1.0)), uShop);
    vec3 shopL = mix(vec3(1.0, 0.86, 0.66), vec3(0.92, 0.96, 1.0), step(0.6, cfH(vec2(sid, 3.0 + seed))));
    // A low-cost display behind the glass, not an enterable interior: shelves and varied
    // product silhouettes use the existing wall shader and add no objects or draw calls.
    // Filter to an average at a distance to avoid flickering on sub-pixel shelves.
    float row = floor((p.y - 0.4) / 0.52), ry = fract((p.y - 0.4) / 0.52);
    float col = floor(p.x / 0.32), rx = fract(p.x / 0.32);
    float product = step(0.08, rx) * step(rx, 0.87) * step(0.12, ry) * step(ry, 0.76);
    float pr = cfH(vec2(col + sid * 13.0, row + seed * 31.0));
    vec3 pack = mix(vec3(0.52, 0.46, 0.38), mix(vec3(0.32, 0.43, 0.38), vec3(0.65, 0.49, 0.35), pr), 0.75);
    float shelf = 1.0 - smoothstep(0.05, 0.11, ry);
    vec3 display = mix(vec3(0.16, 0.17, 0.17), pack, product);
    display = mix(display, vec3(0.11), shelf);
    float displayFar = smoothstep(0.18, 0.5, max(fwidth(p.x / 0.32), fwidth(p.y / 0.52)));
    display = mix(display, vec3(0.32, 0.31, 0.28), displayFar);
    cfE += shopL * display * gl * open * mix(0.25, 1.2, uWin);
    cfE += sc * sign * open * 1.6 * uWin;
    cfG = max(cfG, gl);
  }
  // parapet cap
  diffuseColor.rgb *= 1.0 - 0.4 * cfBox(p.y, top - 0.3, top + 1.0, fwidth(p.y));
  // tower tops at night: floodlit crowns on masonry towers, a thin LED line on some glass ones
  if (top > 150.0) {
    float hc = cfH(vec2(seed, 7.0));
    vec3 cc = cfH(vec2(seed, 9.0)) < 0.6 ? vec3(1.0, 0.85, 0.6) : vec3(0.75, 0.85, 1.0);
    if (!glassy && hc < 0.6) {
      float k = smoothstep(top - 35.0, top, p.y);
      cfE += cc * (diffuseColor.rgb * 1.3 + 0.03) * k * k * uCrown;
    } else if (glassy && hc < 0.35) {
      cfE += cc * cfBox(p.y, top - 2.2, top - 1.3, fwidth(p.y)) * uCrown * 0.9;
    }
  }
}
`;

function patch(m: T.MeshStandardMaterial, box: boolean, uniforms = CITY) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aMUv; attribute vec4 aFac; attribute vec4 aSty;
        varying vec2 vMUv; varying vec4 vFac; varying vec4 vSty; varying float vRoof;`,
      )
      .replace(
        '#include <begin_vertex>',
        box
          ? `#include <begin_vertex>
          vec3 cfS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vMUv = vec2(aMUv.x * mix(cfS.x, cfS.z, step(0.5, abs(normal.x))), aMUv.y * cfS.y);
          vRoof = step(0.5, abs(normal.y)); vFac = aFac; vSty = vec4(aSty.x, cfS.y, aSty.zw);`
          : `#include <begin_vertex>
          vMUv = aMUv; vFac = aFac; vSty = aSty; vRoof = 0.0;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_COMMON)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + GLSL_FACADE)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.05, cfG);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = max(metalnessFactor, cfM);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += cfE;');
  };
  m.customProgramCacheKey = () => 'cityfacade' + (box ? '-box' : '');
  return m;
}

export const WALLMAT = patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }), false);
/** Separate clock uniforms for an isolated scene. Detail textures remain shared with the city. */
export function missionFacadeMaterial() {
  const uniforms = { ...CITY, uLit:{value:.62}, uWin:{value:.85}, uShop:{value:.35}, uCrown:{value:.3} };
  return patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }), false, uniforms);
}
/** For the far shores' instanced boxes: wall coordinates from the instance scale, roofs left plain. */
export function boxFacadeMaterial() {
  return patch(new T.MeshStandardMaterial({ vertexColors: false, roughness: 0.88, metalness: 0 }), true);
}

/** Share of lit rooms by hour: evening peak, late-night low, a morning rise. */
export function litShare(tod: number) {
  const h = ((tod % 24) + 24) % 24;
  if (h >= 17 && h < 19.5) return 0.35 + ((h - 17) / 2.5) * 0.2;
  if (h >= 19.5 && h < 23) return 0.55;
  if (h >= 23) return 0.55 - ((h - 23) / 3) * 0.3;
  if (h < 2) return 0.45 - (h / 2) * 0.2;
  if (h < 5) return 0.2;
  if (h < 8) return 0.2 + ((h - 5) / 3) * 0.15;
  return 0.35;
}
envHooks.push((day, night) => {
  const h = ((ENV.tod % 24) + 24) % 24;
  CITY.uLit.value = litShare(ENV.tod);
  CITY.uWin.value = clamp(0.03 + 0.97 * (1 - day), 0, 1);
  CITY.uShop.value = h >= 23 || h < 6 ? 0.3 : 0.88;
  CITY.uCrown.value = night * (h >= 2 && h < 5 ? 0.3 : 1);
});
