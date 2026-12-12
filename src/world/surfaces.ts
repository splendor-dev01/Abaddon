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
    if (world)
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vDetailW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDetailW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uDetail; uniform float uDetailK, uDetailSize, uDetailRep; uniform vec3 uWallCol;
        ${world ? 'varying vec2 vDetailW;' : ''}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${
          world
            ? 'float dMask = 1.0; vec2 dUv = vDetailW / uDetailSize;'
            : // wall pixels are the ones close to the variant's wall colour; windows, frames and mullions keep theirs
              'float dMask = 1.0 - smoothstep(0.035, 0.1, length(diffuseColor.rgb - uWallCol)); vec2 dUv = vMapUv * uDetailRep;'
        }
        diffuseColor.rgb *= mix(vec3(1.0), texture2D(uDetail, dUv).rgb * 2.0, uDetailK * dMask);`,
      );
  };
  m.customProgramCacheKey = () => 'detail-' + o.mode;
  return m;
}
