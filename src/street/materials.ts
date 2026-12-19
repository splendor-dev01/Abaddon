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
  // Hero windows use vertex-coloured panes. The previous glossy/interior-mapped fragment path was visually rich on a
  // discrete GPU but became a field of white speckles on SwiftShader when a facade was viewed at an angle. The pane
  // colours below keep the same warm-room / cool-glass language with no unstable ray divisions or environment lookup.
  const m = new T.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
  const u = { uNight: { value: opts.night ?? 1 } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n        uniform float uNight;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n        diffuseColor.rgb *= mix(0.64, 1.0, clamp(uNight, 0.0, 1.0));',
      );
  };
  m.customProgramCacheKey = () => 'street-vertex-pane';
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
