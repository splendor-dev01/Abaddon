// Skinned human characters built by tools/characters/build_humans.py (MakeHuman CC0 bodies, CMU motion capture,
// original armour and clothing). One GLB per body base; every outfit piece is in it, hidden until equipped.
// A whole character is drawn with one palette material: each vertex carries a material role (`_role`), and the
// body carries a region (`_region`) so covered regions can be painted as suit/clothing or hidden.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { renderer } from '../core/renderer';
import { col } from '../core/util';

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
];
export const HEADGEAR_PIECES = ['hg_bare', 'hg_helmet', 'hg_mask', 'hg_horns', 'hg_hood', 'hg_halo'];
export const CAPE_PIECES = [null, 'cape_short', 'cape_long'];

// Hosts that cannot serve .glb get the same models as embedded glTF JSON (scripts/glb-to-gltf-json.mjs).
const CHAR_EXT = import.meta.env.VITE_CHAR_EXT || '.glb';

type Base = { scene: T.Object3D; clips: T.AnimationClip[]; meta: any };
const BASES: Record<string, Base> = {};
let envTex: T.Texture = null;

export async function loadHumans(onProgress?: (k: number) => void, only?: string[]) {
  const loader = new GLTFLoader();
  const names = only || [...PLAYER_BASES, ...STREET_BASES, ...CIV_BASES];
  let done = 0;
  await Promise.all(
    names.map(async (n) => {
      const g = await loader.loadAsync(import.meta.env.BASE_URL + 'assets/characters/' + n + CHAR_EXT);
      let meta: any = {};
      g.scene.traverse((o: any) => {
        if (o.userData && o.userData.abaddon) meta = JSON.parse(o.userData.abaddon);
      });
      BASES[n] = { scene: g.scene, clips: g.animations, meta };
      onProgress && onProgress(++done / names.length);
    }),
  );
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

// ---------------------------------------------------------------- palette material
function paletteMaterial(body: boolean, map: T.Texture = null) {
  const m = new T.MeshStandardMaterial({
    map,
    color: 0xffffff,
    roughness: 0.6,
    metalness: 0,
    envMap: envTex,
    envMapIntensity: 0.55 * envScale,
  });
  const u = {
    uPal: { value: Array.from({ length: NROLE }, () => new T.Color(0.5, 0.5, 0.5)) },
    uRM: { value: Array.from({ length: NROLE }, () => new T.Vector2(0.6, 0)) },
    uEmis: { value: new Array(NROLE).fill(0) },
    uRegRole: { value: new Array(REGION.length).fill(0) },
    uHide: { value: 0 },
    uSkinTint: { value: new T.Vector3(1, 1, 1) },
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
        uniform vec3 uPal[${NROLE}]; uniform vec2 uRM[${NROLE}]; varying vec3 vBodyCol; varying vec2 vBodyRM; varying float vSkinW;`
            : 'attribute float _role;'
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
        vSkinW = bodyRole < 0.5 ? 1.0 : 0.0; // bare skin shows the skin texture`
            : 'vRole = _role;'
        }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uPal[${NROLE}]; uniform vec2 uRM[${NROLE}]; uniform float uEmis[${NROLE}];
        flat varying float vRole;
        ${body ? 'varying vec3 vBodyCol; varying vec2 vBodyRM; varying float vSkinW; uniform vec3 uSkinTint;' : ''}`,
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
        `#include <roughnessmap_fragment>\n roughnessFactor = ${body ? 'vBodyRM.x' : 'uRM[rIdx].x'};`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>\n metalnessFactor = ${body ? 'vBodyRM.y' : 'uRM[rIdx].y'};`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n ${body ? '' : 'totalEmissiveRadiance += uPal[rIdx] * uEmis[rIdx];'}`,
      );
  };
  m.customProgramCacheKey = () => (body ? 'abaddon-body' : 'abaddon-piece');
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
  constructor(look: Look) {
    const B = BASES[look.base] || BASES.player_male;
    this.base = look.base;
    this.meta = B.meta;
    this.model = SkeletonUtils.clone(B.scene);
    this.root.add(this.model);
    this.model.traverse((o: any) => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isMesh) {
        o.castShadow = true;
        o.frustumCulled = false; // skinned bounds do not follow the animation
        const geo = o.geometry as T.BufferGeometry;
        if (isMH(o.name)) {
          const src = o.material as T.MeshStandardMaterial;
          const m = new T.MeshStandardMaterial({ map: src.map, roughness: 0.85, metalness: 0, envMap: envTex, envMapIntensity: 0.35 * envScale });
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
        } else if (geo.getAttribute('_role')) {
          o.material = this.pieceMat;
          this.pieces[o.name] = o; // node name = Blender object name (set_vanguard, hg_helmet, cape_long...)
        } else if (geo.getAttribute('_region')) {
          if (Array.isArray(o.material) || !o.material.name.startsWith('Skin')) return; // eyes keep their texture
          this.bodyMat = paletteMaterial(true, o.material.map);
          o.material = this.bodyMat;
          this.body = o;
        }
      }
    });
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
    if (look.scale) this.model.scale.set(...look.scale);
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
    for (const n of ['idle', 'walk', 'run', 'guard']) {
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
const _c = new T.Color();
const _pq = new T.Quaternion(),
  _q = new T.Quaternion(),
  _a = new T.Vector3();

// dispose per-character materials (geometry and textures are shared with the loaded base)
export function disposeHuman(h: Human) {
  h.mixer.stopAllAction();
  h.pieceMat.dispose();
  h.bodyMat && h.bodyMat.dispose();
  for (const m of Object.values(h.mhMats)) m.dispose();
}
