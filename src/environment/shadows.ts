// World shadows (docs/graphics/REALISTIC_SHADOW_SYSTEM.md).
//
// One directional sun casts every daylight shadow. Four profiles (LOW, BALANCED, HIGH, ULTRA) set how sharp the map is,
// how far it reaches and which kinds of object draw into it. The default depends on the device, and the player can
// change it in Settings.
//
// - Casters are picked with three's layers. Every mesh lives on layer 0 (the view), and people, cars, trees and street
//   furniture are also tagged with their own layer. The shadow camera then sees only the layers the profile allows.
//   Changing that mask recompiles nothing, so a profile change takes effect on the next shadow redraw.
// - The map is centred ahead of the camera, so it covers what is on screen rather than what is behind. It is snapped
//   to whole shadow texels in the light's frame, so standing shadow edges do not crawl while the player walks or
//   drives.
// - Bias is set per profile from the texel size: enough to stop acne, small enough that feet and tyres keep their
//   shadows (no peter-panning).
// - Clouds and rain soften the sun's shadows (wider filter, weaker sun) without removing them.
// - At night, two key lights cast real shadows on HIGH and ULTRA: the player's own headlights and the street lamp
//   nearest the player. Every other lamp stays unshadowed (emissive heads and light pools), as the brief asks.
import * as T from 'three';
import { camera, renderer, scene, sun } from '../core/renderer';
import { LITE, isTouch } from '../core/util';

export const LAYER = { person: 10, car: 11, tree: 12, prop: 13 } as const;
export type ShadowCat = keyof typeof LAYER;
/** Mark an object (and all its meshes) as a kind of shadow caster, so the profiles can pick it. */
export function tagShadow(o: T.Object3D, cat: ShadowCat) {
  o.traverse((c: any) => {
    if (c.isMesh) c.layers.enable(LAYER[cat]);
  });
}

export type ShadowProfile = 'off' | 'low' | 'balanced' | 'high' | 'ultra';
type Prof = {
  /** shadow map size (texels a side) */
  map: number;
  /** half width of the area the sun's map covers (m) */
  ext: number;
  /** how far ahead of the player the area is centred, as a share of ext */
  fwd: number;
  /** buildings and everything untagged cast */
  world: boolean;
  cats: ShadowCat[];
  /** redraw the map every n frames (the governor may raise it on slow frames) */
  every: number;
  /** PCF filter radius in texels (wider under cloud) */
  radius: number;
  /** key lights at night: 0 none, otherwise their shadow map size; -1 lights without shadows */
  key: number;
  /** screen-space ambient occlusion (desktop post chain only) */
  ao: boolean;
  label: string;
};
export const PROFILES: Record<Exclude<ShadowProfile, 'off'>, Prof> = {
  // phones: people and cars only, close in (5.5 cm texels): grounded characters and cars at almost no cost
  low: { map: 1024, ext: 28, fwd: 0.35, world: false, cats: ['person', 'car'], every: 1, radius: 1, key: 0, ao: false, label: 'Low' },
  // adds trees and street furniture over a wider area (4.3 cm texels), and headlight and street-lamp light at night
  // (unshadowed)
  balanced: { map: 2048, ext: 44, fwd: 0.4, world: true, cats: ['person', 'car', 'tree', 'prop'], every: 1, radius: 1, key: -1, ao: false, label: 'Balanced' },
  // everything casts, buildings onto streets and onto each other, over 190 m (4.6 cm texels); the two night key
  // lights cast too
  high: { map: 4096, ext: 95, fwd: 0.45, world: true, cats: ['person', 'car', 'tree', 'prop'], every: 2, radius: 1.2, key: 512, ao: false, label: 'High' },
  // as HIGH, redrawn every frame, sharper key-light shadows, ambient occlusion in the post chain
  ultra: { map: 4096, ext: 95, fwd: 0.45, world: true, cats: ['person', 'car', 'tree', 'prop'], every: 1, radius: 1, key: 1024, ao: true, label: 'Ultra' },
};

function autoProfile(): ShadowProfile {
  if (LITE) return 'off';
  const mem = (navigator as any).deviceMemory as number | undefined;
  const maxTex = renderer.capabilities.maxTextureSize || 4096;
  if (isTouch) return mem && mem <= 3 ? 'low' : maxTex >= 8192 && (!mem || mem >= 6) ? 'balanced' : 'low';
  return 'high';
}
const stored = (() => {
  try {
    return localStorage.getItem('abaddon.shadows') as ShadowProfile | null;
  } catch (_) {
    return null;
  }
})();
const qp = new URLSearchParams(location.search).get('shadows') as ShadowProfile | null;
const valid = (v: any): v is ShadowProfile => v === 'off' || v in PROFILES;

export const SH = {
  profile: (valid(qp) ? qp : valid(stored) ? stored : autoProfile()) as ShadowProfile,
  auto: !valid(qp) && !valid(stored),
  /** 0 clear .. 1 overcast (env.ts): softens the sun's shadows */
  cloud: 0,
  /** the profile in force */
  get p(): Prof | null {
    return SH.profile === 'off' ? null : PROFILES[SH.profile];
  },
  onChange: [] as ((p: ShadowProfile) => void)[],
};

/* ---------------------------------------------------------------- key lights for the night */
export const KEY = {
  head: null as T.SpotLight | null,
  lamp: null as T.SpotLight | null,
  /** set by vehicles/drive.ts each frame: where the player's headlights are and whether they are on */
  car: { on: false, x: 0, y: 0, z: 0, fx: 0, fz: 1 },
  /** street lamp positions (x, z, yaw) from world/furniture.ts */
  lamps: [] as [number, number, number][],
};
function makeKeyLights() {
  if (KEY.head) return;
  // headlights: one spot between the two lamps is enough for the road ahead; warm-white LED
  const h = new T.SpotLight(0xfff4e2, 0, 70, 0.55, 0.45, 1.6);
  h.name = 'key:headlights';
  // street lamp: a cobra-head pointing down, sodium-tinted LED
  const l = new T.SpotLight(0xffd9a6, 0, 26, 1.05, 0.55, 1.4);
  l.name = 'key:lamp';
  for (const s of [h, l]) {
    s.shadow.bias = -0.0004;
    s.shadow.normalBias = 0.03;
    s.shadow.camera.near = 0.3;
    scene.add(s, s.target);
  }
  KEY.head = h;
  KEY.lamp = l;
}

/* ---------------------------------------------------------------- applying a profile */
let mapSize = 0;
export function applyShadows() {
  const p = SH.p;
  const on = !!p;
  if (renderer.shadowMap.enabled !== on) {
    renderer.shadowMap.enabled = on;
    scene.traverse((o: any) => {
      if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.needsUpdate = true;
    });
  }
  sun.castShadow = on;
  if (!p) {
    if (KEY.head) KEY.head.castShadow = KEY.lamp!.castShadow = false;
    return;
  }
  if (p.map !== mapSize) {
    mapSize = p.map;
    sun.shadow.mapSize.set(p.map, p.map); // three resizes the existing map on its next redraw
  }
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -p.ext;
  sc.right = sc.top = p.ext;
  sc.near = 1;
  sc.far = 900;
  sc.updateProjectionMatrix();
  // casters: the shadow camera sees layer 0 (everything) when the world casts, otherwise only the tagged kinds
  sc.layers.disableAll();
  if (p.world) sc.layers.enable(0);
  for (const c of p.cats) sc.layers.enable(LAYER[c]);
  const texel = (2 * p.ext) / p.map;
  // normal bias of about one and a half texels along the surface normal; depth bias for the slope that is left
  sun.shadow.normalBias = texel * 1.5;
  sun.shadow.bias = -0.00025;
  // night key lights
  if (p.key !== 0) {
    makeKeyLights();
    const cast = p.key > 0;
    for (const s of [KEY.head!, KEY.lamp!]) {
      if (s.castShadow !== cast) {
        s.castShadow = cast;
        scene.traverse((o: any) => {
          if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.needsUpdate = true;
        });
      }
      if (cast && s.shadow.mapSize.x !== p.key) {
        s.shadow.mapSize.set(p.key, p.key);
      }
      // key lights: people, cars, trees, furniture; buildings only on ULTRA (a wall right beside a lamp)
      s.shadow.camera.layers.disableAll();
      if (SH.profile === 'ultra') s.shadow.camera.layers.enable(0);
      for (const c of p.cats) s.shadow.camera.layers.enable(LAYER[c]);
    }
  } else if (KEY.head) {
    KEY.head.intensity = KEY.lamp!.intensity = 0;
    KEY.head.castShadow = KEY.lamp!.castShadow = false;
  }
  renderer.shadowMap.needsUpdate = true;
}
export function setShadowProfile(v: ShadowProfile, manual = true) {
  if (!valid(v)) return;
  SH.profile = v;
  if (manual) {
    SH.auto = false;
    try {
      localStorage.setItem('abaddon.shadows', v);
    } catch (_) {}
  }
  applyShadows();
  for (const f of SH.onChange) f(v);
}

/* ---------------------------------------------------------------- per frame */
const _d = new T.Vector3(),
  _r = new T.Vector3(),
  _u = new T.Vector3(),
  _c = new T.Vector3(),
  _f = new T.Vector3();
const UP = new T.Vector3(0, 1, 0);
/**
 * Place the sun's shadow camera: the area is centred ahead of where the camera looks and snapped to whole texels in
 * the light's frame. `sun.position` holds the direction towards the sun when this is called (env.ts).
 */
export function fitSun(focus: { x: number; z: number }) {
  const p = SH.p;
  _d.copy(sun.position).normalize();
  if (_d.y < 0.05) _d.y = 0.05;
  _d.normalize();
  const ext = p ? p.ext : 90;
  camera.getWorldDirection(_f);
  _f.y = 0;
  if (_f.lengthSq() < 1e-6) _f.set(0, 0, 1);
  _f.normalize();
  _c.set(focus.x + _f.x * ext * (p ? p.fwd : 0), 0, focus.z + _f.z * ext * (p ? p.fwd : 0));
  if (p) {
    // light frame as three's lookAt builds it: right = up x dir, up' = dir x right
    _r.crossVectors(UP, _d).normalize();
    _u.crossVectors(_d, _r);
    const texel = (2 * ext) / p.map;
    const a = _c.dot(_r),
      b = _c.dot(_u);
    _c.addScaledVector(_r, Math.round(a / texel) * texel - a).addScaledVector(_u, Math.round(b / texel) * texel - b);
  }
  sun.target.position.copy(_c);
  sun.position.copy(_c).addScaledVector(_d, 420);
  // overcast and rain: the sun's disc is gone, so its shadows widen and fade (the sun's own intensity falls in env.ts)
  if (p) sun.shadow.radius = p.radius * (1 + 2.2 * SH.cloud);
  sun.shadow.intensity = 1 - 0.45 * SH.cloud;
}

const _lp = new T.Vector3();
let lampT = 0,
  lampI = -1;
/** Night key lights: headlights follow the player's car, the lamp light jumps to the street lamp nearest the player. */
export function updKeyLights(dt: number, night: number, player: { x: number; z: number }) {
  const p = SH.p;
  if (!p || p.key === 0 || !KEY.head) return;
  const dark = Math.min(1, Math.max(0, (night - 0.15) / 0.5));
  // headlights
  const h = KEY.head,
    c = KEY.car;
  if (c.on) {
    h.position.set(c.x, c.y, c.z);
    h.target.position.set(c.x + c.fx * 20, 0, c.z + c.fz * 20);
    h.target.updateMatrixWorld();
    h.intensity = 160 * Math.max(dark, 0.15);
  } else h.intensity = 0;
  // the nearest street lamp, re-chosen a few times a second
  const l = KEY.lamp!;
  lampT -= dt;
  if (lampT <= 0 && KEY.lamps.length) {
    lampT = 0.4;
    let best = -1,
      bd = 30 * 30;
    for (let i = 0; i < KEY.lamps.length; i++) {
      const q = KEY.lamps[i];
      const dx = q[0] - player.x,
        dz = q[1] - player.z,
        d = dx * dx + dz * dz;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    lampI = best;
  }
  if (lampI >= 0 && dark > 0) {
    const q = KEY.lamps[lampI];
    // the head sits 1.85 m out along the arm, 7.4 m up (world/furniture.ts lampGeo)
    _lp.set(q[0] + Math.sin(q[2]) * 1.85, 7.35, q[1] + Math.cos(q[2]) * 1.85);
    l.position.copy(_lp);
    l.target.position.set(_lp.x, 0, _lp.z);
    l.target.updateMatrixWorld();
    l.intensity = 90 * dark;
  } else l.intensity = 0;
}

/** Stats for the performance panel and tests. */
export function shadowStats() {
  let casters = 0;
  const sc = sun.shadow.camera;
  if (renderer.shadowMap.enabled)
    scene.traverse((o: any) => {
      if ((o.isMesh || o.isInstancedMesh) && o.castShadow && o.visible && o.layers.test(sc.layers)) casters++;
    });
  const p = SH.p;
  return {
    profile: SH.profile,
    auto: SH.auto,
    map: p ? p.map : 0,
    area: p ? p.ext * 2 : 0,
    every: p ? p.every : 0,
    casters,
    keyShadows: !!(KEY.head && KEY.head.castShadow),
    cloud: +SH.cloud.toFixed(2),
  };
}
