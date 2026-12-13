// Real surface detail from Poly Haven (CC0) photo textures: brick and stone on facades, asphalt on roads, concrete
// slabs on sidewalks. scripts/data/fetch_polyhaven.py stores each texture normalised to a mid-grey mean, so
// multiplying by 2 x texel adds the material's structure (mortar joints, aggregate, slab seams) and keeps the colour
// the surface already has. Textures tile at their real size (public/assets/textures/textures.json).
import { capTexture } from '../core/texcap';
import * as T from 'three';
import { maxAniso } from '../core/renderer';

const SIZE_M: Record<string, number> = {
  brick_wall_001: 3,
  concrete_wall_003: 3,
  asphalt_02: 3,
  concrete_pavement: 1.8,
};
const cache: Record<string, { tex: T.Texture; ready: boolean; waiting: (() => void)[] }> = {};
const loader = new T.TextureLoader();
export function detailTex(id: string, onReady: () => void) {
  let c = cache[id];
  if (!c) {
    c = cache[id] = { tex: null, ready: false, waiting: [] };
    const entry = c;
    entry.tex = loader.load(
      import.meta.env.BASE_URL + 'assets/textures/' + id + '.jpg',
      () => {
        capTexture(entry.tex);
        entry.ready = true;
        entry.waiting.forEach((f) => f());
        entry.waiting = [];
      },
      undefined,
      () => console.warn('surface texture missing: ' + id), // the surface keeps its plain colour
    );
    entry.tex.wrapS = entry.tex.wrapT = T.RepeatWrapping;
    entry.tex.colorSpace = T.NoColorSpace; // a ratio, not a colour
    entry.tex.anisotropy = maxAniso;
  }
  if (c.ready) onReady();
  else c.waiting.push(onReady);
  return c.tex;
}

type Opts =
  | { mode: 'world'; id: string; strength: number } // tiled by world x/z (ground surfaces)
  | { mode: 'uv'; id: string; strength: number; uvMetres: number; wall: T.Color }; // facade UVs; only wall pixels

/** Add a detail texture to a Lambert material. Strength 0..1 is how much of the photo's contrast shows. */
export function addDetail(m: T.MeshStandardMaterial, o: Opts) {
  const u = {
    uDetail: { value: null as T.Texture },
    uDetailK: { value: 0 }, // stays 0 until the image has loaded, so nothing renders black meanwhile
    uDetailSize: { value: SIZE_M[o.id] || 2 },
    uDetailRep: { value: o.mode === 'uv' ? o.uvMetres / (SIZE_M[o.id] || 2) : 1 },
    uWallCol: { value: o.mode === 'uv' ? o.wall.clone() : new T.Color() },
  };
  u.uDetail.value = detailTex(o.id, () => (u.uDetailK.value = o.strength));
  const world = o.mode === 'world';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    // world position for the large-scale variation (both modes) and the world-tiled detail (ground surfaces)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetailP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDetailP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uDetail; uniform float uDetailK, uDetailSize, uDetailRep; uniform vec3 uWallCol;
        varying vec3 vDetailP;
        float dHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float dNoise(vec2 p) { // value noise, 0..1
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(dHash(i), dHash(i + vec2(1, 0)), f.x), mix(dHash(i + vec2(0, 1)), dHash(i + vec2(1, 1)), f.x), f.y);
        }
        float dMacro; // large-scale variation, set in the colour step and reused for roughness`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${
          world
            ? 'float dMask = 1.0; vec2 dUv = vDetailP.xz / uDetailSize;'
            : // wall pixels are the ones close to the variant's wall colour; windows, frames and mullions keep theirs
              'float dMask = 1.0 - smoothstep(0.035, 0.1, length(diffuseColor.rgb - uWallCol)); vec2 dUv = vMapUv * uDetailRep;'
        }
        // break up the tiling: a second, rotated and larger copy of the photo fades in and out across the city
        vec3 dA = texture2D(uDetail, dUv).rgb, dB = texture2D(uDetail, mat2(0.8, -0.6, 0.6, 0.8) * dUv * 0.43 + 0.31).rgb;
        float dBlend = smoothstep(0.3, 0.7, dNoise(vDetailP.xz / 17.0 + 3.1));
        diffuseColor.rgb *= mix(vec3(1.0), mix(dA, dB, dBlend) * 2.0, uDetailK * dMask);
        // large-scale variation every few tens of metres (weathering, patches, dye lots), and grime near the ground
        // on walls; only where the photo detail is (the same pixels), so markings, windows and signs keep their colour
        dMacro = dNoise(vDetailP.xz / 29.0) * 0.65 + dNoise(vDetailP.xz / 7.3 + 11.0) * 0.35;
        float dK = (uDetailK > 0.0 ? 1.0 : 0.0) * dMask;
        diffuseColor.rgb *= mix(1.0, 0.86 + 0.24 * dMacro, dK);
        ${world ? '' : 'diffuseColor.rgb *= mix(1.0, mix(0.74, 1.0, smoothstep(0.2, 3.2, vDetailP.y)), dK);'}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (dMacro - 0.5) * 0.16 * (uDetailK > 0.0 ? 1.0 : 0.0), 0.05, 1.0);`,
      );
  };
  m.customProgramCacheKey = () => 'detail2-' + o.mode;
  return m;
}
