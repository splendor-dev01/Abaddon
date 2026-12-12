// Materials for the street slice. PBR sets are Poly Haven CC0 scans (public/assets/street/assets.json, fetched by
// scripts/data/fetch_street_assets.py). Geometry carries metric UVs; each material scales its textures by the
// scan's real-world size. Vertex colours tint each building so neighbours using the same scan still differ.
import { capTexture } from '../core/texcap';
import * as T from 'three';
import { maxAniso } from '../core/renderer';

const BASE = import.meta.env.BASE_URL + 'assets/street/';
const loader = new T.TextureLoader();
let manifest: any = null;
const cache: Record<string, T.Texture> = {};

export async function loadManifest() {
  if (!manifest) manifest = await (await fetch(BASE + 'assets.json')).json();
  return manifest;
}
export const assetManifest = () => manifest;

function tex(file: string, srgb: boolean, size: number) {
  const key = file + size;
  if (cache[key]) return cache[key];
  const t = loader.load(BASE + 'tex/' + file, capTexture);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  t.repeat.set(1 / size, 1 / size);
  return (cache[key] = t);
}

/** Wait until every texture requested so far has decoded (for screenshots and the loading screen). */
export function texturesReady() {
  return Promise.all(
    Object.values(cache).map(
      (t) =>
        new Promise<void>((res) => {
          const done = () => (t.image && (t.image as any).complete !== false && (t.image as any).width ? res() : setTimeout(done, 50));
          done();
        }),
    ),
  );
}

export type PBROpts = { rough?: number; normal?: number; metal?: number; scale?: number; color?: number; envI?: number };
/** Standard material from a Poly Haven set; vertex colours multiply the base colour. */
export function pbr(id: string, o: PBROpts = {}) {
  const info = manifest.textures[id];
  const size = info.size_m[0] * (o.scale || 1);
  const arm = tex(id + '_arm.jpg', false, size);
  const m = new T.MeshStandardMaterial({
    map: tex(id + '_d.jpg', true, size),
    normalMap: tex(id + '_n.jpg', false, size),
    aoMap: arm,
    roughnessMap: arm,
    roughness: o.rough ?? 1,
    metalness: o.metal ?? 0,
    vertexColors: true,
    envMapIntensity: o.envI ?? 1,
  });
  if (o.color !== undefined) m.color.setHex(o.color);
  m.normalScale.setScalar(o.normal ?? 1);
  m.aoMapIntensity = 0.8;
  m.name = id;
  return m;
}
export function heightTex(id: string) {
  return tex(id + '_h.jpg', false, manifest.textures[id].size_m[0]);
}
export function plain(rough: number, metal = 0, opts: T.MeshStandardMaterialParameters = {}) {
  return new T.MeshStandardMaterial({ roughness: rough, metalness: metal, vertexColors: true, ...opts });
}

/**
 * Window glass with "interior mapping": each pane shows a room behind it (floor, ceiling, walls, furniture
 * silhouettes, blinds or curtains), lit or dark, computed per pixel from the view ray, so windows have depth
 * without interior geometry. Per-window attributes:
 *   aWin  = (seed, lit 0..1, kind 0 room / 1 shop, cover 0 none / 1 blinds / 2 curtains)
 *   aWuv  = position inside the pane (0..1), aWsz = pane size in metres, aRight = facade right vector.
 * The glass itself is a smooth dielectric, so the environment reflects on it with Fresnel as usual.
 */
export function interiorGlass(opts: { night?: number } = {}) {
  const m = new T.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.06, metalness: 0, envMapIntensity: 1.3 });
  const u = { uNight: { value: opts.night ?? 1 }, uTime: { value: 0 } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aWin; attribute vec2 aWuv; attribute vec2 aWsz; attribute vec3 aRight;
        varying vec4 vWin; varying vec2 vWuv; varying vec2 vWsz; varying vec3 vRight; varying vec3 vWPos; varying vec3 vWNor;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWin = aWin; vWuv = aWuv; vWsz = aWsz; vRight = aRight;
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNor = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uNight; uniform float uTime;
        varying vec4 vWin; varying vec2 vWuv; varying vec2 vWsz; varying vec3 vRight; varying vec3 vWPos; varying vec3 vWNor;
        float h1(float n) { return fract(sin(n) * 43758.5453123); }
        float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        // shop shelving: rows of packaged goods (h = metres along the wall, v = height)
        vec3 shelves(float h, float v, float seed) {
          if (v < 0.12) return vec3(0.16, 0.16, 0.17);
          if (v > 2.2) return vec3(0.55, 0.53, 0.5);
          float row = floor(v / 0.42), fy = fract(v / 0.42);
          if (fy < 0.08) return vec3(0.2, 0.2, 0.22);
          float w = 0.09 + 0.14 * h1(row * 3.1 + seed * 7.0);
          float col = floor(h / w), fx = fract(h / w);
          float r = h2(vec2(col, row + seed * 13.0));
          vec3 prod = 0.5 + 0.5 * cos(6.2832 * (r * 1.7 + vec3(0.0, 0.33, 0.67)));
          prod = mix(vec3(0.9, 0.88, 0.84), prod, 0.55 + 0.4 * h1(r * 53.0)) * (0.45 + 0.5 * h1(r * 91.0));
          float on = step(0.07, fx) * step(fx, 0.95) * step(fy, 0.9 - 0.35 * h1(r * 17.0)) * step(0.06, h1(r * 31.0));
          // labels: a light band on some packs
          prod = mix(prod, vec3(0.92), step(0.45, fy) * step(fy, 0.55) * step(0.6, h1(r * 7.0)));
          // far away (or at grazing angles) packs are smaller than a pixel: fade to the shelf's average colour
          float aa = smoothstep(0.35, 0.9, max(fwidth(h) / w, fwidth(v) / 0.42 * 2.0));
          return mix(mix(vec3(0.07, 0.07, 0.08), prod, on), vec3(0.3, 0.28, 0.27), aa);
        }
        vec3 roomColor() {
          vec3 R = normalize(vRight), N = normalize(vWNor), U = vec3(0.0, 1.0, 0.0);
          vec3 V = normalize(vWPos - cameraPosition);
          vec3 d = vec3(dot(V, R), dot(V, U), max(dot(V, -N), 0.02));
          float seed = vWin.x, lit = vWin.y, kind = vWin.z, cover = vWin.w;
          bool shop = kind > 0.5;
          // room box around the pane: width rw, height rh (floor at y = 0), depth rd; the pane sits sillH above the floor
          float rw = shop ? max(vWsz.x, 3.0) + 1.0 : max(vWsz.x * 2.6, 3.2);
          float rh = shop ? 3.4 : 2.75;
          float rd = shop ? 7.0 : 3.6 + h1(seed * 3.1) * 1.6;
          float sillH = shop ? 0.35 : 0.85;
          vec3 p = vec3((vWuv.x - 0.5) * vWsz.x, sillH + vWuv.y * vWsz.y, 0.0);
          float tx = ((d.x > 0.0 ? rw * 0.5 : -rw * 0.5) - p.x) / d.x;
          float ty = ((d.y > 0.0 ? rh : 0.0) - p.y) / d.y;
          float tz = rd / d.z;
          float t = min(min(tx, ty), tz);
          vec3 q = p + d * t;
          // surfaces
          vec3 wall = mix(vec3(0.62, 0.58, 0.50), vec3(0.45, 0.52, 0.55), h1(seed * 7.7));
          wall = mix(wall, vec3(0.70, 0.66, 0.56), step(0.6, h1(seed * 2.3)));
          vec3 c;
          float shade = 1.0;
          if (t == ty) {
            if (d.y > 0.0) { // ceiling: one lamp in a room, rows of fluorescent tubes in a shop
              c = vec3(0.75);
              float l = length(q.xz - vec2(0.0, rd * 0.45));
              shade = shop ? 0.6 + 9.0 * step(abs(fract(q.x / 1.7 + 0.5) - 0.5) * 1.7, 0.07) * step(0.4, q.z) * step(q.z, rd - 0.6)
                           : 1.0 + 2.5 * exp(-l * l * 0.8) * lit;
            } else { // floor
              c = shop ? vec3(0.42, 0.41, 0.38) * (0.8 + 0.2 * step(0.5, fract(q.x * 1.6) + fract(q.z * 1.6) - 0.5))
                       : vec3(0.32, 0.20, 0.12) * (0.85 + 0.15 * h2(vec2(floor(q.x * 6.0), seed)));
              shade = 0.7;
            }
          } else if (t == tz) { // back wall: furniture or shelves
            c = wall;
            if (shop) {
              c = shelves(q.x + rw, q.y, seed);
            } else {
              float fw = 1.2 + h1(seed * 5.3) * 1.2, fx = (h1(seed * 9.1) - 0.5) * (rw - fw);
              if (abs(q.x - fx) < fw * 0.5 && q.y < 0.85) c = mix(vec3(0.18, 0.15, 0.13), vec3(0.35, 0.22, 0.18), h1(seed * 4.4));
              float px = (h1(seed * 6.6) - 0.5) * rw * 0.6;
              if (abs(q.x - px) < 0.35 && abs(q.y - 1.6) < 0.25) c = vec3(0.3, 0.25, 0.2) + 0.4 * h1(seed * 8.8);
            }
            shade = 0.85;
          } else { // side walls
            c = wall;
            if (shop) c = q.z > 0.6 ? shelves(q.z + 17.0 * step(0.0, q.x), q.y, seed + 0.37) : wall * 0.7;
            shade = 0.75;
          }
          // light: warm lamps at home, cool white in shops; dark rooms keep a faint blue cast
          vec3 lampC = shop ? vec3(1.0, 0.9, 0.74) : mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.85, 0.65), h1(seed * 1.9));
          float fall = 1.0 / (1.0 + 0.06 * t * t);
          float on = lit * uNight;
          vec3 light = lampC * (shop ? 1.25 : 1.7) * on * fall * shade + vec3(0.02, 0.025, 0.035) * (1.0 - on * 0.5);
          // TV flicker in a few dark rooms
          if (!shop && lit < 0.5 && h1(seed * 3.3) > 0.85) light += vec3(0.25, 0.35, 0.6) * (0.6 + 0.4 * sin(uTime * 7.0 + seed * 40.0) * sin(uTime * 2.3)) * uNight;
          vec3 col = c * light;
          // blinds or curtains just behind the glass, glowing when the room is lit
          if (cover > 0.5) {
            vec3 cc = cover < 1.5 ? vec3(0.85, 0.83, 0.78) : mix(vec3(0.55, 0.12, 0.10), vec3(0.75, 0.68, 0.5), h1(seed * 2.9));
            float drop = 0.25 + 0.6 * h1(seed * 4.7);
            float m = cover < 1.5 ? step(1.0 - drop, vWuv.y) * (0.75 + 0.25 * mix(step(0.2, fract(vWuv.y * vWsz.y * 18.0)), 0.8, clamp(fwidth(vWuv.y * vWsz.y * 18.0) * 1.5, 0.0, 1.0)))
                                  : step(abs(vWuv.x - 0.5), 0.5) * step(0.5 - 0.22 * h1(seed * 5.9) - 0.05, abs(vWuv.x - 0.5));
            col = mix(col, cc * (0.04 + lampC * 1.4 * on), clamp(m, 0.0, 1.0));
          }
          return col;
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += roomColor();`,
      );
  };
  m.customProgramCacheKey = () => 'street-interior';
  return m;
}

/** Canvas texture helper (signs, posters). */
export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new T.CanvasTexture(c);
  t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  t.anisotropy = maxAniso;
  return t;
}
