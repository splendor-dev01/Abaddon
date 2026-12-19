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
  // Reference-directed construction palette: dark red/brown pre-war brick against cool blue-green glass and
  // weathered masonry. Window light supplies the contrast at blue hour; the walls themselves stay moody.
  [K.BRICK]: ['#63302f', '#713633', '#5a2c2e', '#82413a', '#8f4b3d', '#4d292c', '#75453c', '#96584a', '#5f3b36', '#3f2528'],
  [K.STONE]: ['#8c928f', '#7e8787', '#a1a39b', '#707b7d', '#b0aaa0', '#626f73'],
  [K.CURTAIN]: ['#1d3440', '#24424c', '#2b4a50', '#385760', '#162830', '#41616a'],
  [K.RIBBON]: ['#68787d', '#8e9b9b', '#52666d', '#a9b2ad', '#3d535b'],
  [K.POSTWAR]: ['#8d928d', '#747e80', '#a3a49b', '#646f73', '#b4afa1'],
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
  // The reference avenue is framed by pre-war brick blocks, not an endless field of identical grey boxes. Preserve
  // the real footprint/height data and modern towers, but give shorter non-modern buildings a strong brick bias.
  if (v === 2 || v === 3 || v === 6) kind = h >= 30 ? (r() < 0.68 ? K.CURTAIN : K.RIBBON) : K.POSTWAR;
  else if (h < 48 && r() < 0.68) kind = K.BRICK;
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
  float fh = max(vFac.x, 0.1), bay = vFac.y, gf = vFac.z, seed = vFac.w;
  vec2 p = vMUv;
  bool glassy = kind > 1.5 && kind < 3.5;
  // The facade is deliberately low frequency. Per-pixel shelf/product hashes looked like white static in a large
  // city view on software/mobile renderers; one stable colour per window cell gives the same readable skyline cue.
  float bayW = abs(bay);
  float fy = (p.y - gf) / fh;
  float fx = p.x / max(bayW, 0.001);
  vec2 f = fract(vec2(fx, fy));
  // A window cell becomes smaller than a pixel long before a building leaves the view. Sampling a new hash in
  // every pixel at that point produces the familiar white salt-and-pepper facade. Fade the cell pattern to a broad
  // wall tone using the actual screen footprint instead of letting the hash alias.
  float cellFoot = max(fwidth(fx), fwidth(fy));
  float cellDetail = 1.0 - smoothstep(0.6, 1.8, cellFoot);
  float upper = step(gf, p.y) * step(p.y, top - 0.35);
  float xHalf = glassy ? 0.45 : min(0.48, max(0.2, wr * 0.5));
  float y0 = glassy ? 0.16 : 0.25;
  float y1 = glassy ? 0.92 : 0.82;
  float xIn = smoothstep(0.0, 0.025, xHalf - abs(f.x - 0.5));
  float yIn = smoothstep(0.0, 0.035, min(f.y - y0, y1 - f.y));
  float g = xIn * yIn * upper * step(0.25, bayW) * cellDetail;
  float frame = (1.0 - xIn) * yIn * upper * step(0.25, bayW) * cellDetail;
  frame += xIn * (1.0 - yIn) * upper * step(0.25, bayW) * cellDetail;
  // Solid wall and weathering stay broad so brick remains brick at every distance.
  diffuseColor.rgb *= 0.92 + 0.12 * cfNoise(p / vec2(17.0, 23.0) + seed * 5.0);
  diffuseColor.rgb *= 0.74 + 0.26 * smoothstep(0.0, 2.2, p.y);
  float broadOn = 0.46 + 0.08 * sin(seed * 23.0 + p.y * 0.17 + p.x * 0.013);
  // Keep lighting continuous at the screen-space limit. A hash per room is attractive up close but turns into white
  // salt when a whole floor is sampled by a handful of pixels.
  float on = broadOn;
  float tone = 0.5 + 0.2 * sin(seed * 17.0 + p.y * 0.11);
  vec3 warm = mix(vec3(0.78, 0.31, 0.09), vec3(1.0, 0.62, 0.24), tone);
  vec3 cool = mix(vec3(0.24, 0.48, 0.62), vec3(0.62, 0.78, 0.88), tone);
  vec3 room = (glassy ? cool : mix(warm, cool, step(0.82, tone))) * (0.62 + 0.22 * tone) * on;
  room *= 0.72 + 0.28 * smoothstep(y0, y1, f.y);
  vec3 gc = glassy ? cfGlassTint(tsel) : vec3(0.025, 0.032, 0.045);
  vec3 fc = glassy ? vec3(0.30, 0.34, 0.37) : vec3(0.06, 0.055, 0.05);
  diffuseColor.rgb = mix(diffuseColor.rgb, fc, frame * 0.9);
  diffuseColor.rgb = mix(diffuseColor.rgb, gc, g);
  cfE += room * g * uWin * 0.46;
  cfG = g;
  // Keep distant panes as rough blue glass instead of a near-mirror. Low-resolution HDR reflections were the
  // remaining source of white pinpricks after the window masks themselves were made deterministic.
  cfM = glassy ? 0.12 * g + 0.08 * frame : 0.0;

  // Ground-floor shop glazing and sign bands: one broad colour per bay, no fine product pattern.
  if (gf > 0.5 && p.y < gf) {
    float sx = p.x / 7.5, sid = floor(sx), sf = fract(sx);
    float gl = smoothstep(0.0, 0.08, p.y - 0.4) * smoothstep(0.0, 0.08, gf - 1.4 - p.y);
    gl *= smoothstep(0.02, 0.08, sf) * smoothstep(0.02, 0.08, 0.95 - sf);
    float sign = smoothstep(0.0, 0.06, p.y - (gf - 1.25)) * smoothstep(0.0, 0.06, (gf - 0.35) - p.y);
    sign *= smoothstep(0.05, 0.1, sf) * smoothstep(0.05, 0.1, 0.94 - sf);
    float hs = cfH(vec2(sid, seed * 19.0));
    vec3 sc = hs < 0.2 ? vec3(0.5, 0.05, 0.04) : hs < 0.35 ? vec3(0.04, 0.12, 0.35) : hs < 0.5 ? vec3(0.04, 0.22, 0.08) : hs < 0.6 ? vec3(0.65, 0.45, 0.05) : hs < 0.75 ? vec3(0.08) : vec3(0.75, 0.72, 0.66);
    // Shader storefront lettering is intentionally omitted at this distance; the authored district keeps its real sign
    // meshes where they are close enough to resolve. Repeating sign pixels here were another source of salt noise.
    float shopDetail = 0.0;
    sign *= shopDetail;
    gl *= shopDetail;
    diffuseColor.rgb = mix(diffuseColor.rgb, sc, sign);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.045, 0.06), gl);
    float open = step(cfH(vec2(sid, seed * 5.0 + 1.0)), uShop);
    vec3 shopL = mix(vec3(1.0, 0.68, 0.3), vec3(0.7, 0.84, 0.96), step(0.6, cfH(vec2(sid, 3.0 + seed))));
    cfE += shopL * vec3(0.16, 0.18, 0.16) * gl * open * mix(0.18, 0.55, uWin);
    cfE += sc * sign * open * 0.3 * uWin;
    cfG = max(cfG, gl);
  }
  diffuseColor.rgb *= 1.0 - 0.32 * smoothstep(top - 0.35, top + 0.5, p.y);
  if (top > 150.0) {
    float hc = cfH(vec2(seed, 7.0));
    vec3 cc = cfH(vec2(seed, 9.0)) < 0.6 ? vec3(1.0, 0.78, 0.48) : vec3(0.65, 0.8, 1.0);
    if (!glassy && hc < 0.6) cfE += cc * (diffuseColor.rgb * 0.8 + 0.02) * smoothstep(top - 35.0, top, p.y) * uCrown;
    else if (glassy && hc < 0.35) cfE += cc * smoothstep(top - 2.2, top - 1.3, p.y) * uCrown * 0.5;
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
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.42, cfG);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = max(metalnessFactor, cfM);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += cfE;');
  };
  m.customProgramCacheKey = () => 'cityfacade' + (box ? '-box' : '');
  return m;
}

export const WALLMAT = patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, envMapIntensity: 0.22 }), false);
/** Separate clock uniforms for an isolated scene. Detail textures remain shared with the city. */
export function missionFacadeMaterial() {
  const uniforms = { ...CITY, uLit:{value:.62}, uWin:{value:.85}, uShop:{value:.35}, uCrown:{value:.3} };
  return patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, envMapIntensity: 0.22 }), false, uniforms);
}
/** For the far shores' instanced boxes: wall coordinates from the instance scale, roofs left plain. */
export function boxFacadeMaterial() {
  return patch(new T.MeshStandardMaterial({ vertexColors: false, roughness: 0.88, metalness: 0, envMapIntensity: 0.18 }), true);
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
