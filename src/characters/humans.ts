// Skinned human characters built by tools/characters/build_humans.py (MakeHuman CC0 bodies, CMU motion capture,
// original armour and clothing). One GLB per body base; every outfit piece is in it, hidden until equipped.
// A whole character is drawn with one palette material: each vertex carries a material role (`_role`), and the
// body carries a region (`_region`) so covered regions can be painted as suit/clothing or hidden.
import { capImage, capObject } from '../core/texcap';
import { retryingAssetCache } from './asset-cache';
import * as T from 'three';
import { LAYER } from '../environment/shadows';
import { addRim, contactShadow, placeContactShadow } from './charlook';
import { seen } from '../core/cull';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
// pure-JavaScript meshopt decoder (meshoptimizer 1.3.0 reference decoder, MIT): slower, but it works in browsers where
// WebAssembly is switched off (Edge "Enhanced security: Strict", iOS Lockdown Mode, some company policies)
import { MeshoptDecoder as MeshoptDecoderJS } from './vendor/meshopt_decoder_reference.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { renderer } from '../core/renderer';
import { LITE, col, isTouch } from '../core/util';
import { MeshoptSimplifier } from 'meshoptimizer';

export const ROLE = {
  SKIN: 0,
  SUIT: 1,
  ARMOR: 2,
  ACCENT: 3,
  TRIM: 4,
  GLOW: 5,
  CLOTH: 6,
  CLOTH2: 7,
  LEATHER: 8,
  HAIR: 9,
  DARK: 10,
};
const NROLE = 11;
export const REGION = ['head', 'neck', 'torso', 'pelvis', 'upperarm', 'forearm', 'hand', 'thigh', 'shin', 'foot'];
const HIDE = -1;

export const PLAYER_BASES = ['player_male', 'player_female'];
export const CIV_BASES = ['civ_male_a', 'civ_male_b', 'civ_male_c', 'civ_female_a', 'civ_female_b', 'civ_female_c'];
// phones: two passer-by bodies instead of six (about 10 MB less to download and much less graphics memory); the crowd
// still varies through clothing colours, skins and hair
if (isTouch) CIV_BASES.splice(0, CIV_BASES.length, 'civ_male_a', 'civ_female_a');
// the streetwear pair of the W 125th St slice (street.html): the game's default fighters
export const STREET_BASES = ['street_male', 'street_female'];
// Playable skins (silhouette sets). Index = skin field `sk`.
export const SETS = [
  { id: 'vanguard', n: 'Vanguard', hg: 1 },
  { id: 'shadow', n: 'Shadow Operative', hg: 4 },
  { id: 'rogue', n: 'Rogue Commander', hg: 2 },
  { id: 'dread', n: 'Dread Knight', hg: 3 },
  { id: 'celestial', n: 'Celestial', hg: 5 },
  // realistic people in streetwear, as in street.html (street_male / street_female bases): the default since 2026-12-11
  { id: 'street', n: 'Streetwear', hg: 0 },
  // the faction characters (tools/characters/faction.py): the Hero for Team Save the World, the Destroyer for Team
  // Destroy the World. The player's side picks the character; the default for players since 2026-12-12
  { id: 'faction', n: 'Hero / Destroyer', hg: 0 },
  // the two characters of the ABADDON character sheet (tools/characters/duo.py): their own PBR textures, a fixed design
  { id: 'duo', n: 'ABADDON Duo', hg: 0 },
];
/** The character-sheet pair: loaded only when somebody wears them (ensureBase). */
export const DUO_BASES = ['duo_male', 'duo_female'];
export const FACTION_BASES = ['hero', 'destroyer'];
/** The same two characters in the other gender: loaded only when somebody in the game wears them (phone memory). */
export const FACTION_ALT = ['hero_f', 'destroyer_m'];
export const HEADGEAR_PIECES = ['hg_bare', 'hg_helmet', 'hg_mask', 'hg_horns', 'hg_hood', 'hg_halo'];
export const CAPE_PIECES = [null, 'cape_short', 'cape_long'];

// Hosts that cannot serve .glb get the same models as embedded glTF JSON (scripts/glb-to-gltf-json.mjs).
const CHAR_EXT = import.meta.env.VITE_CHAR_EXT || '.glb';

type Base = { scene: T.Object3D; clips: T.AnimationClip[]; meta: any };

// ---------------------------------------------------------------- fabric detail (CC0 Poly Haven, see fabric.json)
// Clothes keep their own colours; these give them a woven surface (normal) and uneven sheen (roughness).
// Index: 0 cotton jersey (tees), 1 jogging melange (joggers, ribbing), 2 bi-stretch (jackets), 3 leather.
const FABRICS = ['cotton_jersey', 'jogging_melange', 'bi_stretch', 'fabric_leather_02'];
const FABRIC_M = [0.264, 0.273, 0.265, 0.5]; // real-world tile size, metres
// fabric per role for the palette-coloured pieces (-1: none). Metallic roles never get one (see setLook).
const ROLE_FABRIC = [-1, 2, -1, 2, 2, -1, 0, 1, 3, -1, 1];
/** Per fabric: R,G = normal (OpenGL), B = roughness. Used by the palette material. */
const FAB_TEX: T.Texture[] = [];
/** Per fabric: the plain normal map, for the textured MakeHuman garments. */
const FAB_NORMAL: T.Texture[] = [];
const fabWhite = new T.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
fabWhite.needsUpdate = true;
async function loadFabrics() {
  if (FAB_TEX.length) return;
  const img = (u: string) =>
    new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = u;
    });
  const dir = import.meta.env.BASE_URL + 'assets/characters/fabric/';
  try {
    for (let k = 0; k < FABRICS.length; k++) {
      const [n0, arm] = await Promise.all([img(dir + FABRICS[k] + '_n.jpg'), img(dir + FABRICS[k] + '_arm.jpg')]);
      const n = capImage(n0); // phones: at most TEX_CAP pixels on a side (core/texcap.ts)
      const c = document.createElement('canvas');
      c.width = n.width;
      c.height = n.height;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(arm, 0, 0, c.width, c.height);
      const a = g.getImageData(0, 0, c.width, c.height);
      g.drawImage(n, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < d.data.length; i += 4) d.data[i + 2] = a.data[i + 1];
      g.putImageData(d, 0, 0);
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.NoColorSpace;
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.anisotropy = 4;
      FAB_TEX[k] = t;
      const nt = new T.Texture(n);
      nt.colorSpace = T.NoColorSpace;
      nt.wrapS = nt.wrapT = T.RepeatWrapping;
      nt.needsUpdate = true;
      FAB_NORMAL[k] = nt;
    }
  } catch (e) {
    console.warn('Fabric detail textures unavailable; clothes stay smooth', e);
    FAB_TEX.length = FAB_NORMAL.length = 0;
  }
}
const BASES: Record<string, Base> = {};
let envTex: T.Texture = null;

/** The fast WebAssembly decoder when this browser can run it, else the JavaScript one. */
export async function meshoptDecoder() {
  if (MeshoptDecoder.supported) {
    try {
      await MeshoptDecoder.ready;
      return MeshoptDecoder;
    } catch (e) {
      console.warn('WebAssembly meshopt decoder failed to start; using the JavaScript decoder', e);
    }
  } else console.warn('WebAssembly is unavailable in this browser; characters are decoded in JavaScript (slower load)');
  return MeshoptDecoderJS as unknown as typeof MeshoptDecoder;
}
// Downloads start as early as possible (startCharacterDownloads at boot) and run while the city is built; loadHumans
// then only waits for what is not there yet. Each file is fetched and parsed once.
let _loader: Promise<GLTFLoader> | null = null;
// Phones load the KTX2 copies (tools/characters/ktx2.sh): their textures stay compressed on the graphics chip, so a
// phone can keep them at full size (WebP ones are cut to 512 px there by core/texcap.ts). ?ktx2=off, the lite mode
// and hosts that serve glTF JSON keep the WebP models; a KTX2 model that fails to load falls back to its WebP one.
const KTX2_ON = isTouch && !LITE && CHAR_EXT === '.glb' && !/[?&]ktx2=off/.test(location.search) || /[?&]ktx2=on/.test(location.search);
let ktx2: KTX2Loader | null = null;
const charLoader = () =>
  (_loader ||= meshoptDecoder().then((d) => {
    const l = new GLTFLoader().setMeshoptDecoder(d);
    try {
      ktx2 = new KTX2Loader().setTranscoderPath(import.meta.env.BASE_URL + 'assets/basis/').detectSupport(renderer);
      l.setKTX2Loader(ktx2);
    } catch (e) {
      console.warn('KTX2 textures unavailable; characters use WebP textures', e);
      ktx2 = null;
    }
    return l;
  }));
const fetchBase = retryingAssetCache((n: string) => {
  const url = (ext: string) => import.meta.env.BASE_URL + 'assets/characters/' + n + ext;
  return charLoader().then((l) =>
    // These authored models have newer animations than their old KTX2 variants; use the WebP build on every device.
    KTX2_ON && ktx2 && n !== 'duo_female' && n !== 'male_villain' && n !== 'hero_female_white' && n !== 'hero_male_white'
      ? l.loadAsync(url('.ktx2.glb')).catch((e) => {
          console.warn('KTX2 model failed, loading the WebP one: ' + n, e);
          return l.loadAsync(url(CHAR_EXT));
        })
      : l.loadAsync(url(CHAR_EXT)),
  );
});
/** The bodies the first screen needs: the faction pair (the player and the bots wear them until their own arrive). */
export const CORE_BASES = ['hero', 'destroyer'];
/** Every other body, loaded after the loading screen, one at a time (whoever needs one is re-dressed when it lands). */
// phones keep memory low: the older armour sets (player_*) load only if someone actually wears one (ensureBase)
export const LATER_BASES = () => ['civ_male_a', 'civ_female_a', ...STREET_BASES, ...CIV_BASES, ...(isTouch ? [] : PLAYER_BASES)].filter((n) => !CORE_BASES.includes(n));
export function startCharacterDownloads(names = CORE_BASES) {
  for (const n of names) fetchBase(n).catch(() => {});
}
export async function loadLaterBases(each?: (n: string) => void) {
  for (const n of LATER_BASES()) {
    if (BASES[n]) continue;
    pending.add(n);
    try {
      await loadHumans(undefined, [n]);
      onBaseLoaded.forEach((fn) => fn(n));
      each && each(n);
    } catch (e) {
      console.warn('Could not load character ' + n, e);
    } finally {
      pending.delete(n);
    }
  }
}
export const baseLoaded = (n: string) => !!BASES[n];
export async function loadHumans(onProgress?: (k: number) => void, only?: string[]) {
  // the character files are quantized and meshopt-compressed (tools/characters/compress.sh)
  const names = only || [...FACTION_BASES, ...PLAYER_BASES, ...STREET_BASES, ...CIV_BASES];
  let done = 0;
  await Promise.all(
    names.map(async (n) => {
      if (!BASES[n]) {
        const g = await fetchBase(n);
        capObject(g.scene); // phones: smaller textures (core/texcap.ts)
        let meta: any = {};
        g.scene.traverse((o: any) => {
          if (o.userData && o.userData.abaddon) meta = JSON.parse(o.userData.abaddon);
        });
        BASES[n] = { scene: g.scene, clips: g.animations, meta };
      }
      onProgress && onProgress(++done / names.length);
    }),
  );
  await loadFabrics();
  await prepareLods();
  // a small neutral studio environment so metal armour has something to reflect (characters only)
  if (!envTex) {
    const pm = new T.PMREMGenerator(renderer);
    envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
  }
}
/** Light characters with another environment map (the street slice uses its dusk HDRI); call before creating them. */
export function setHumanEnv(tex: T.Texture, intensity = 1) {
  envTex = tex;
  envScale = intensity;
}
let envScale = 1;
export const humansReady = () => Object.keys(BASES).length > 0;
const pending = new Set<string>();
const retryDelay = new Map<string, number>();
/** Called with a base's name once ensureBase has loaded it (fighters.ts re-dresses whoever was waiting for it). */
export const onBaseLoaded: ((name: string) => void)[] = [];
/** Load a base that is not loaded at start (FACTION_ALT). Returns true when it is already there. */
export function ensureBase(name: string): boolean {
  if (BASES[name]) return true;
  if (pending.has(name) || !humansReady()) return false;
  pending.add(name);
  loadHumans(undefined, [name])
    .then(() => {
      retryDelay.delete(name);
      onBaseLoaded.forEach((fn) => fn(name));
    })
    .catch((e) => {
      console.warn('Could not fully initialize character ' + name, e);
      // A later, nonessential initialization step can fail after the base was published. In that
      // case it is usable already: re-dress its stand-ins rather than retrying a base that is loaded.
      if (BASES[name]) {
        retryDelay.delete(name);
        onBaseLoaded.forEach((fn) => fn(name));
        return;
      }
      // Retry while a selected character is still drawn as a stand-in, without a busy download loop.
      if (name === 'male_villain' || name === 'hero_male_white' || name === 'hero_female_white') {
        const ms = retryDelay.get(name) || 5000;
        retryDelay.set(name, Math.min(ms * 2, 60000));
        setTimeout(() => {
          if ([...LIVE].some((h) => h.base === name && h.standIn)) ensureBase(name);
          else retryDelay.delete(name);
        }, ms);
      }
    })
    .finally(() => pending.delete(name));
  return false;
}
/** Names of the MakeHuman pieces a base carries with a given prefix (e.g. 'mh_hair_', 'mh_suit_'). */
export function mhPieces(base: string, prefix: string): string[] {
  const B = BASES[base];
  if (!B) return [];
  if (!B.meta._names) {
    const names: string[] = [];
    B.scene.traverse((o) => isMH(o.name) && names.push(o.name));
    B.meta._names = names;
  }
  return B.meta._names.filter((n: string) => n.startsWith(prefix));
}

// ---------------------------------------------------------------- distance LOD
// Reduced versions of every character mesh for people farther than a few tens of metres: the same vertices (so the
// skinning, UVs and roles still apply) with a simplified triangle list (meshoptimizer, MIT). Eyebrows and eyelashes
// are dropped at that distance.
const LOD = new Map<T.BufferGeometry, T.BufferGeometry>();
let lodReady = false;
const lodDone = new Set<string>();
function lodRatio(name: string) {
  if (name === 'mh_brows' || name === 'mh_lashes') return 0;
  if (name.startsWith('mh_hair') || name.endsWith('_hair')) return 0.4;
  return 0.16;
}
function makeLod(g: T.BufferGeometry, ratio: number) {
  const lg = new T.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) lg.setAttribute(k, a);
  lg.boundingSphere = g.boundingSphere;
  if (ratio <= 0 || !g.index) {
    lg.setIndex(new T.BufferAttribute(new Uint32Array(0), 1));
    return lg;
  }
  const idx = new Uint32Array(g.index.array);
  const pa = g.attributes.position as T.BufferAttribute;
  const pos = new Float32Array(pa.count * 3);
  for (let i = 0; i < pa.count; i++) {
    pos[i * 3] = pa.getX(i);
    pos[i * 3 + 1] = pa.getY(i);
    pos[i * 3 + 2] = pa.getZ(i);
  }
  const target = Math.max(3, Math.floor((idx.length * ratio) / 3) * 3);
  const [out] = MeshoptSimplifier.simplify(idx, pos, 3, target, 0.02, ['ErrorAbsolute']);
  lg.setIndex(new T.BufferAttribute(out, 1));
  return lg;
}
/** Build the reduced meshes of every loaded body (once, after loadHumans). */
export async function prepareLods() {
  if (!MeshoptSimplifier.supported) {
    console.warn('Character LOD unavailable without WebAssembly; every person is drawn in full');
    return;
  }
  try {
    await MeshoptSimplifier.ready;
    for (const [n, B] of Object.entries(BASES)) {
      if (lodDone.has(n)) continue;
      lodDone.add(n);
      B.scene.traverse((o: any) => {
        if (o.isMesh && !LOD.has(o.geometry)) LOD.set(o.geometry, makeLod(o.geometry, lodRatio(o.name)));
      });
    }
    lodReady = true;
  } catch (e) {
    console.warn('Character LOD unavailable; every person is drawn in full', e);
  }
}

// ---------------------------------------------------------------- palette material
function paletteMaterial(body: boolean, map: T.Texture = null) {
  // skin gets a soft, warm sheen at grazing angles: light scattered under the skin, which keeps faces from looking
  // like painted plastic. Clothes and armour use the standard model.
  // (phones use the standard model for skin too: sheen is a second specular lobe on every skin pixel)
  const m = body && !isTouch
    ? new T.MeshPhysicalMaterial({
        map,
        color: 0xffffff,
        roughness: 0.6,
        metalness: 0,
        envMap: envTex,
        envMapIntensity: 0.55 * envScale,
        sheen: 1,
        sheenRoughness: 0.45,
        sheenColor: new T.Color(0.32, 0.1, 0.06),
        specularIntensity: 0.6,
      })
    : new T.MeshStandardMaterial({
        map,
        color: 0xffffff,
        roughness: 0.6,
        metalness: 0,
        envMap: envTex,
        envMapIntensity: 0.55 * envScale,
      });
  const fab = FAB_TEX.length === 4;
  const u: any = {
    uPal: { value: Array.from({ length: NROLE }, () => new T.Color(0.5, 0.5, 0.5)) },
    uRM: { value: Array.from({ length: NROLE }, () => new T.Vector2(0.6, 0)) },
    uEmis: { value: new Array(NROLE).fill(0) },
    uRegRole: { value: new Array(REGION.length).fill(0) },
    uHide: { value: 0 },
    uSkinTint: { value: new T.Vector3(1, 1, 1) },
    uFab: { value: new Array(NROLE).fill(-1) },
    uFabS: { value: FABRIC_M.map((v) => 1 / v) },
    tFab0: { value: FAB_TEX[0] || fabWhite },
    tFab1: { value: FAB_TEX[1] || fabWhite },
    tFab2: { value: FAB_TEX[2] || fabWhite },
    tFab3: { value: FAB_TEX[3] || fabWhite },
  };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        ${
          body
            ? `attribute float _region; attribute float _cover; uniform float uRegRole[${REGION.length}]; uniform int uHide;
        uniform vec3 uPal[${NROLE}]; uniform vec2 uRM[${NROLE}]; varying vec3 vBodyCol; varying vec2 vBodyRM; varying float vSkinW;
        varying vec2 vSkinUv;`
            : 'attribute float _role; varying vec3 vRest; varying vec3 vRestN;'
        }
        flat varying float vRole;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${
          body
            ? `float bodyRole = uRegRole[int(_region + 0.5)];
        vRole = (int(_cover + 0.5) & uHide) != 0 ? -1.0 : bodyRole;
        // colour is interpolated (not flat) so region borders blend instead of showing a sawtooth of triangles
        vBodyCol = uPal[int(max(bodyRole, 0.0) + 0.5)]; vBodyRM = uRM[int(max(bodyRole, 0.0) + 0.5)];
        vSkinW = bodyRole < 0.5 ? 1.0 : 0.0; // bare skin shows the skin texture
        vSkinUv = uv;`
            : `vRole = _role;
        // bind-pose position and normal: fabric detail is projected from them, so it moves with the body
        vRest = position; vRestN = normal;`
        }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uPal[${NROLE}]; uniform vec2 uRM[${NROLE}]; uniform float uEmis[${NROLE}];
        flat varying float vRole;
        ${
          body
            ? 'varying vec3 vBodyCol; varying vec2 vBodyRM; varying float vSkinW; uniform vec3 uSkinTint; varying vec2 vSkinUv;'
            : `varying vec3 vRest; varying vec3 vRestN; uniform float uFab[${NROLE}]; uniform float uFabS[4];
        uniform sampler2D tFab0, tFab1, tFab2, tFab3;
        vec3 fabSample(int f, vec2 uv) {
          if (f == 0) return texture2D(tFab0, uv).rgb;
          if (f == 1) return texture2D(tFab1, uv).rgb;
          if (f == 2) return texture2D(tFab2, uv).rgb;
          return texture2D(tFab3, uv).rgb;
        }`
        }
        // tangent frame from screen-space derivatives (no tangent attribute needed)
        mat3 abCotangent(vec3 N, vec3 p, vec2 uv) {
          vec3 dp1 = dFdx(p), dp2 = dFdy(p);
          vec2 duv1 = dFdx(uv), duv2 = dFdy(uv);
          vec3 dp2perp = cross(dp2, N), dp1perp = cross(N, dp1);
          vec3 Tg = dp2perp * duv1.x + dp1perp * duv2.x;
          vec3 Bg = dp2perp * duv1.y + dp1perp * duv2.y;
          float inv = inversesqrt(max(max(dot(Tg, Tg), dot(Bg, Bg)), 1e-12));
          return mat3(Tg * inv, Bg * inv, N);
        }
        float abHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float abNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(abHash(i), abHash(i + vec2(1, 0)), f.x), mix(abHash(i + vec2(0, 1)), abHash(i + vec2(1, 1)), f.x), f.y);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vRole < -0.5) discard;
        int rIdx = int(vRole + 0.5);
        diffuseColor.rgb = ${body ? 'mix(vBodyCol, diffuseColor.rgb * uSkinTint, vSkinW)' : 'uPal[rIdx]'};`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
 roughnessFactor = ${body ? 'vBodyRM.x' : 'uRM[rIdx].x'};`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
 metalnessFactor = ${body ? 'vBodyRM.y' : 'uRM[rIdx].y'};`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        ${
          body
            ? `if (vSkinW > 0.5) {
          // skin: fine pores and creases, and an uneven oiliness (forehead and nose shine, cheeks less)
          vec2 su = vSkinUv * 900.0;
          float h0 = abNoise(su), hx = abNoise(su + vec2(0.35, 0.0)), hy = abNoise(su + vec2(0.0, 0.35));
          vec3 pn = normalize(vec3((h0 - hx) * 0.35, (h0 - hy) * 0.35, 1.0));
          normal = normalize(abCotangent(normal, -vViewPosition, vSkinUv) * pn);
          roughnessFactor = clamp(roughnessFactor * (0.82 + 0.3 * abNoise(vSkinUv * 40.0)), 0.3, 1.0);
        }`
            : `${fab ? '' : '//'}int fIdx = int(uFab[rIdx] + 0.5);
        ${fab ? '' : '//'}if (uFab[rIdx] > -0.5) {
        ${fab ? '' : '//'}  float sc = uFabS[fIdx];
        ${fab ? '' : '//'}  vec3 w = pow(abs(normalize(vRestN)), vec3(4.0)); w /= (w.x + w.y + w.z);
        ${fab ? '' : '//'}  vec2 ux = vRest.zy * sc, uy = vRest.xz * sc, uz = vRest.xy * sc;
        ${fab ? '' : '//'}  vec3 sx = fabSample(fIdx, ux), sy = fabSample(fIdx, uy), sz = fabSample(fIdx, uz);
        ${fab ? '' : '//'}  vec3 p = -vViewPosition;
        ${fab ? '' : '//'}  vec3 nx = abCotangent(normal, p, ux) * normalize(vec3((sx.xy * 2.0 - 1.0) * 0.9, 1.0));
        ${fab ? '' : '//'}  vec3 ny = abCotangent(normal, p, uy) * normalize(vec3((sy.xy * 2.0 - 1.0) * 0.9, 1.0));
        ${fab ? '' : '//'}  vec3 nz = abCotangent(normal, p, uz) * normalize(vec3((sz.xy * 2.0 - 1.0) * 0.9, 1.0));
        ${fab ? '' : '//'}  normal = normalize(nx * w.x + ny * w.y + nz * w.z);
        ${fab ? '' : '//'}  float rr = sx.z * w.x + sy.z * w.y + sz.z * w.z;
        ${fab ? '' : '//'}  roughnessFactor = clamp(roughnessFactor * (0.7 + 0.6 * rr), 0.2, 1.0);
        ${fab ? '' : '//'}  diffuseColor.rgb *= 0.9 + 0.2 * rr; // weave shading
        ${fab ? '' : '//'}}`
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
 ${body ? '' : 'totalEmissiveRadiance += uPal[rIdx] * uEmis[rIdx];'}`,
      );
  };
  m.customProgramCacheKey = () => (body ? 'abaddon-body2' : 'abaddon-piece2' + (fab ? 'f' : ''));
  return m;
}

// roughness, metalness, emissive strength per role
const RM: [number, number, number][] = [
  [0.55, 0, 0], // skin
  [0.7, 0.05, 0], // suit
  [0.32, 0.75, 0], // armor
  [0.3, 0.8, 0], // accent
  [0.25, 0.95, 0], // trim
  [0.4, 0, 1.25], // glow
  [0.85, 0, 0], // cloth
  [0.85, 0, 0], // cloth2
  [0.6, 0.05, 0], // leather
  [0.75, 0, 0], // hair
  [0.45, 0.3, 0], // dark
];

export type Look = {
  base: string;
  pieces: string[]; // names of the outfit pieces to show
  colors: Partial<Record<keyof typeof ROLE, string>>;
  regions: Partial<Record<string, number>>; // region -> role (or -1 to hide); default skin
  scale?: [number, number, number];
  rm?: Partial<Record<keyof typeof ROLE, [number, number]>>; // roughness/metalness overrides
  rawSkin?: boolean; // show the skin texture as photographed instead of tinting it to colors.SKIN
};

// MakeHuman asset pieces (clothes, hair, eyebrows, eyelashes: node names start with mh_) keep their own textures.
const isMH = (n: string) => n.startsWith('mh_');
const ALPHA_MH = (n: string) => n.startsWith('mh_hair') || n === 'mh_brows' || n === 'mh_lashes';
// ratio that turns a texture whose mean colour is `avg` into one whose mean is `c` (clamped so it stays a tint)
function tintFor(c: T.Color, avg: number[], out: T.Color) {
  const f = (a: number, b: number) => Math.min(4, a / Math.max(0.004, b));
  return out.setRGB(f(c.r, avg[0]), f(c.g, avg[1]), f(c.b, avg[2]));
}

/** Every character alive, for the per-frame visibility test (cullHumans). */
const LIVE = new Set<Human>();
/**
 * Skip characters nobody can see: not in view and not casting a shadow into it. Their meshes have culling off
 * (skinned bounds do not follow the animation), so without this every person in the city is skinned and drawn every
 * frame, behind the camera too. Call right before rendering.
 */
export function cullHumans() {
  for (const h of LIVE) {
    const e = h.root.matrixWorld.elements;
    const sc = h.model.scale.y || 1;
    h.model.visible = seen(e[12], e[13] + 0.95 * sc, e[14], 1.6 * sc, h.shadow);
    // the contact shadow is for people near enough to have a real shadow too; far ones skip the draw
    h.blob.visible = h.model.visible && h.shadow && h.root.visible;
    if (h.blob.visible) placeContactShadow(h.blob, h.root, h.bones.Hips, sc);
  }
}
export class Human {
  root = new T.Group();
  model: T.Object3D;
  mixer: T.AnimationMixer;
  actions: Record<string, T.AnimationAction> = {};
  bones: Record<string, T.Bone> = {};
  meta: any;
  pieceMat = paletteMaterial(false);
  bodyMat: T.MeshStandardMaterial = null;
  mhMats: Record<string, T.MeshStandardMaterial> = {};
  pieces: Record<string, T.Object3D> = {};
  body: T.SkinnedMesh = null;
  extras: T.Object3D[] = [];
  base: string;
  /** Drawn with another loaded body while look.base downloads (re-dressed by onBaseLoaded). */
  standIn = false;
  /** Soft shadow disc under the person (charlook.ts). */
  blob = contactShadow();
  constructor(look: Look) {
    LIVE.add(this);
    // a body not downloaded yet: stand in with a loaded one of the same kind and fetch it (fighters are re-dressed
    // when it lands, see onBaseLoaded)
    let B = BASES[look.base];
    this.standIn = !B;
    if (!B) {
      ensureBase(look.base);
      const fem = /female|_f$|destroyer$/.test(look.base);
      B = (fem ? BASES.destroyer || BASES.civ_female_a : BASES.hero || BASES.civ_male_a) || Object.values(BASES)[0];
    }
    this.base = look.base;
    this.meta = B.meta;
    this.model = SkeletonUtils.clone(B.scene);
    this.root.add(this.model);
    this.model.traverse((o: any) => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isMesh) {
        o.castShadow = true;
        o.layers.enable(LAYER.person); // a person for the shadow profiles (environment/shadows.ts)
        o.frustumCulled = false; // skinned bounds do not follow the animation
        const geo = o.geometry as T.BufferGeometry;
        if (isMH(o.name)) {
          const src = o.material as T.MeshStandardMaterial;
          const m = new T.MeshStandardMaterial({ map: src.map, roughness: 0.85, metalness: 0, envMap: envTex, envMapIntensity: 0.35 * envScale });
          // textured MakeHuman garments: woven detail from the fabric normal maps (their UVs span the garment)
          if ((o.name.startsWith('mh_suit') || o.name.startsWith('mh_shoes')) && FAB_NORMAL.length) {
            m.normalMap = FAB_NORMAL[o.name.startsWith('mh_shoes') ? 3 : 0];
            m.normalScale.set(0.7, 0.7);
            // a separate texture object per repeat would be needed for other repeats; one shared setting is enough
            m.normalMap.repeat.set(8, 8);
          }
          if (o.name.startsWith('mh_hair')) {
            m.roughness = 0.5; // hair has a sheen along the strands
            m.envMapIntensity = 0.5 * envScale;
          }
          if (ALPHA_MH(o.name)) {
            // strands are alpha-cut cards: no sorting needed, both faces drawn
            m.alphaTest = 0.4;
            m.side = T.DoubleSide;
            m.alphaToCoverage = true;
            o.castShadow = o.name.startsWith('mh_hair');
          }
          o.material = m;
          this.mhMats[o.name] = m;
          this.pieces[o.name] = o;
        } else if (o.name.startsWith('duo_') && !geo.getAttribute('_region') && !geo.getAttribute('_role')) {
          // character-sheet garments and hair: their own base colour / ORM / normal maps (tools/characters/duo.py)
          const m = o.material as T.MeshStandardMaterial;
          m.envMap = envTex;
          m.envMapIntensity = 0.45 * envScale;
          this.pieces[o.name] = o;
        } else if (geo.getAttribute('_role')) {
          o.material = this.pieceMat;
          this.pieces[o.name] = o; // node name = Blender object name (set_vanguard, hg_helmet, cape_long...)
        } else if (geo.getAttribute('_region')) {
          if (Array.isArray(o.material) || !o.material.name.startsWith('Skin')) {
            // Eyes retain the authored map; a softer glint keeps them from looking like polished plastic.
            if (!this.standIn && (['duo_female', 'male_villain', 'hero_female_white', 'hero_male_white'].includes(look.base)) && !Array.isArray(o.material) && o.material.name === 'Eye') {
              (o.material as T.MeshStandardMaterial).roughness = 0.28;
            }
            return;
          }
          this.bodyMat = paletteMaterial(true, o.material.map);
          o.material = this.bodyMat;
          this.body = o;
        }
      }
    });
    this.root.add(this.blob);
    // sky rim on every lit material of this person (shared glTF materials are patched once)
    addRim(this.pieceMat);
    if (this.bodyMat) addRim(this.bodyMat);
    for (const m of Object.values(this.mhMats)) addRim(m);
    for (const o of Object.values(this.pieces)) addRim((o as any).material);
    this.mixer = new T.AnimationMixer(this.model);
    for (const c of B.clips) this.actions[c.name] = this.mixer.clipAction(c);
    this.setLook(look);
  }
  setLook(look: Look) {
    for (const k in this.pieces) this.pieces[k].visible = look.pieces.includes(k);
    const pu = this.pieceMat.userData.u,
      bu = this.bodyMat.userData.u;
    for (const [name, i] of Object.entries(ROLE)) {
      const hex = look.colors[name as keyof typeof ROLE];
      if (hex) {
        const c = col(hex);
        pu.uPal.value[i].copy(c);
        bu.uPal.value[i].copy(c);
      }
      const [r, m, e] = RM[i];
      pu.uRM.value[i].set(r, m);
      bu.uRM.value[i].set(r, m);
      pu.uEmis.value[i] = e;
      bu.uEmis.value[i] = e;
    }
    REGION.forEach((r, i) => (bu.uRegRole.value[i] = look.regions[r] ?? ROLE.SKIN));
    const avg = this.meta.texAvg || {};
    if (look.rawSkin || !avg.skin || !look.colors.SKIN) bu.uSkinTint.value.set(1, 1, 1);
    else {
      tintFor(col(look.colors.SKIN), avg.skin, _c);
      bu.uSkinTint.value.set(_c.r, _c.g, _c.b);
    }
    for (const [n, m] of Object.entries(this.mhMats))
      if (n.startsWith('mh_hair') && look.colors.HAIR && avg[n]) tintFor(col(look.colors.HAIR), avg[n], m.color);
    // hide the skin under every equipped piece that fully covers it
    let hide = 0;
    for (const p of look.pieces) hide |= (this.meta.cover && this.meta.cover[p]) || 0;
    bu.uHide.value = hide;
    if (look.rm)
      for (const [name, v] of Object.entries(look.rm)) {
        const i = ROLE[name as keyof typeof ROLE];
        pu.uRM.value[i].set(v[0], v[1]);
        bu.uRM.value[i].set(v[0], v[1]);
      }
    // fabric detail on fabric roles; metallic roles (armour plates, buckles) stay smooth
    for (let i = 0; i < NROLE; i++) pu.uFab.value[i] = pu.uRM.value[i].y < 0.3 ? ROLE_FABRIC[i] : -1;
    if (look.scale) this.model.scale.set(...look.scale);
  }
  lod = false;
  /** Distance LOD: the reduced meshes (prepareLods) for people far from the camera. */
  setLod(on: boolean) {
    if (on === this.lod || !lodReady) return;
    this.lod = on;
    this.model.traverse((o: any) => {
      if (!o.isMesh) return;
      if (!o.userData.g0) o.userData.g0 = o.geometry;
      o.geometry = on ? LOD.get(o.userData.g0) || o.userData.g0 : o.userData.g0;
      // eyebrows and eyelashes are a few pixels beyond LOD distance: skip their draw calls there
      if (/brows|lashes/.test(o.name)) o.visible = !on;
    });
  }
  shadow = true;
  /** Distance LOD: far characters skip the shadow pass (their shadow is a few pixels). */
  setShadow(on: boolean) {
    if (on === this.shadow) return;
    this.shadow = on;
    this.model.traverse((o: any) => {
      if (o.isMesh) o.castShadow = on;
    });
  }
  // ---- animation helpers
  cur: Record<string, number> = {};
  /** Set the weight of looping clips (the rest fade to 0). */
  blend(weights: Record<string, number>, rates: Record<string, number> = {}) {
    for (const n of LOOPS) {
      const a = this.actions[n];
      if (!a) continue;
      const w = weights[n] || 0;
      if (w > 0.001 && !a.isRunning()) {
        a.reset();
        a.play();
      }
      a.setEffectiveWeight(w);
      a.setEffectiveTimeScale(rates[n] ?? 1);
    }
  }
  oneShot: T.AnimationAction = null;
  /** Play a one-shot clip lasting `dur` seconds over the locomotion. */
  playOnce(name: string, dur: number) {
    const a = this.actions[name];
    if (!a) return;
    if (this.oneShot && this.oneShot !== a) this.oneShot.stop();
    a.reset();
    a.setLoop(T.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.setEffectiveTimeScale(a.getClip().duration / Math.max(0.05, dur));
    a.setEffectiveWeight(1);
    a.play();
    this.oneShot = a;
  }
  /** Hold a clip at a fixed time (used for airborne and dodge poses). */
  hold(name: string, t: number, w = 1) {
    const a = this.actions[name];
    if (!a) return;
    if (!a.isRunning()) a.play();
    a.paused = true;
    a.time = t;
    a.setEffectiveWeight(w);
  }
  release(name: string) {
    const a = this.actions[name];
    if (a && a.paused) {
      a.paused = false;
      a.stop();
    }
  }
  /** Rotate a bone about a world-space axis, on top of the animated pose. */
  addWorldRot(bone: string, axis: T.Vector3, angle: number) {
    const b = this.bones[bone];
    if (!b || !b.parent) return;
    b.parent.getWorldQuaternion(_pq);
    _q.setFromAxisAngle(_a.copy(axis).applyQuaternion(_pq.clone().invert()), angle);
    b.quaternion.premultiply(_q);
  }
}
// looping clips mixed by blend(); sprint and the turn steps exist on the faction characters only
const LOOPS = ['idle', 'walk', 'run', 'guard', 'sprint', 'turn_a', 'turn_b'];
const _c = new T.Color();
const _pq = new T.Quaternion(),
  _q = new T.Quaternion(),
  _a = new T.Vector3();

// dispose per-character materials (geometry and textures are shared with the loaded base)
export function disposeHuman(h: Human) {
  LIVE.delete(h);
  h.mixer.stopAllAction();
  h.pieceMat.dispose();
  (h.blob.material as T.Material).dispose();
  h.bodyMat && h.bodyMat.dispose();
  for (const m of Object.values(h.mhMats)) m.dispose();
}
