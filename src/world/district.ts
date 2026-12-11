// Street-level districts: the W 125th St slice's generators (src/street/) building a part of the game's city at the
// slice's quality. Data: public/data/district_*.json (scripts/data/build_district.py: NYC Open Data footprints,
// planimetric sidewalks, roadbed, medians and curbs, street trees, hydrants) in the game's own frame, so the
// district lines up with the rest of the city, its collision and the minimap.
//
// Inside the district window the game's own simplified buildings, road ribbons, trees, lamps and hydrants are left
// out (see inDistrict() in streaming, roadMesh and furniture) and replaced by:
//   - buildings with full facades (storefronts, windows with reveals, cornices, fire escapes) up to DETAIL.top, and
//     the slice's shader facade above that on towers;
//   - the real sidewalk / roadbed / median polygons with curbs and the slice's PBR asphalt and concrete;
//   - census trees, hydrants, lamps and litter baskets along the real curbs;
//   - baked light pools from shop windows and lamps, and point lights following the player.
// Characters stand on the real ground height (sidewalks are 16 cm above the road) through groundAt().
import * as T from 'three';
import { BuildingIndex, StreetData } from '../street/data';
import { GroundIndex, buildGround } from '../street/ground';
import { CHUNK, DETAIL, HERO, Lights, buildBuildings } from '../street/facades';
import { buildCurbProps } from '../street/props';
import { loadManifest, texturesReady } from '../street/materials';
import { POOL, POOL_BOX, LightRig, bakeLightPool } from '../street/lightpool';
import { WET } from '../street/wet';
import { ENV } from '../environment/env';

export const DIST = {
  on: false,
  win: [0, 0, 0, 0] as number[], // x0, x1, z0, z1
  data: null as StreetData | null,
  gi: null as GroundIndex | null,
  bi: null as BuildingIndex | null,
  group: null as T.Group | null,
  rig: null as LightRig | null,
};

/** True inside the window of the street-level district. */
export function inDistrict(x: number, z: number) {
  const w = DIST.win;
  return DIST.on && x >= w[0] && x <= w[1] && z >= w[2] && z <= w[3];
}

/** True where the district draws the building: inside the window, or on a district footprint straddling its edge. */
export function coveredByDistrict(x: number, z: number) {
  return inDistrict(x, z) || (!!DIST.bi && DIST.on && !!DIST.bi.at(x, z));
}

/** Ground height under (x, z): the district's sidewalks and medians are kerb height, everything else 0. */
export function groundAt(x: number, z: number) {
  return DIST.gi && inDistrict(x, z) ? DIST.gi.height(x, z) : 0;
}

/** Fetch the district data. Call before the game builds its own city so it can leave the district out. */
export async function loadDistrict(name = 'times_square') {
  if (new URLSearchParams(location.search).get('district') === '0') return;
  try {
    const r = await fetch(import.meta.env.BASE_URL + 'data/district_' + name + '.json');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = (await r.json()) as StreetData;
    d.buildings.forEach((b, i) => (b.id = i));
    DIST.data = d;
    DIST.win = d.meta.window;
    DIST.gi = new GroundIndex(d);
    DIST.bi = new BuildingIndex(d.buildings);
    DIST.on = true;
  } catch (e) {
    console.warn('Street-level district unavailable, the city keeps its simplified streets', e);
  }
}

/** Build the district's geometry into the scene (after loadDistrict). */
export async function buildDistrict(scene: T.Scene) {
  const d = DIST.data;
  if (!d) return;
  const [x0, x1, z0, z1] = DIST.win;
  Object.assign(HERO, { x0, x1, z0, z1 });
  // Midtown towers: full facade detail (windows with reveals, sills, fire escapes) on the lower floors only, the
  // shader facade above. The cap follows the quality setting at load, as the geometry is built once.
  DETAIL.top = ENV.quality === 'low' ? 14 : ENV.quality === 'medium' ? 26 : 40;
  CHUNK.size = 150; // about a block: the camera and the sun's shadow map skip what they cannot see
  Object.assign(POOL_BOX, { x0, x1, z0, z1 });
  POOL.ppm = 1.5;
  await loadManifest();
  const lights: Lights = [];
  const g = new T.Group();
  g.name = 'district';
  const ground = buildGround(d);
  // the slice keeps its ground on a layer of its own for the planar reflection; the game's camera draws layer 0
  ground.traverse((o) => o.layers.set(0));
  g.add(ground);
  g.add(buildBuildings(d, DIST.bi!, lights));
  g.add(buildCurbProps(d, DIST.gi!, lights));
  // the game's land plane is at y = 0 like the district's roadbed: lift the district 2 cm to keep them apart
  g.position.y = 0.02;
  scene.add(g);
  bakeLightPool(lights);
  // no planar reflection pass in the game (it would draw the whole city twice): the wet shader reflects one colour
  // instead, a dim share of the haze colour that follows the time of day (updDistrict), plus the light pools
  WET.tLight.value = REFL;
  WET.tSoft.value = REFL;
  WET.uWet.value = 0.7;
  DIST.rig = new LightRig(scene, lights, 6);
  DIST.group = g;
  // never hold the game's loading screen on a texture that fails to arrive
  await Promise.race([texturesReady(), new Promise((r) => setTimeout(r, 8000))]);
}

const REFL = new T.DataTexture(new Uint8Array([8, 9, 12, 255]), 1, 1);
REFL.needsUpdate = true;
let reflT = 0;

/** Per frame: lights nearest the player, rain ripples, the reflected colour. */
export function updDistrict(x: number, z: number, t: number, rain: boolean, haze?: T.Color) {
  if (!DIST.group) return;
  if (haze && t - reflT > 0.5) {
    reflT = t;
    const a = REFL.image.data as Uint8Array;
    a[0] = Math.min(255, haze.r * 0.3 * 255);
    a[1] = Math.min(255, haze.g * 0.3 * 255);
    a[2] = Math.min(255, haze.b * 0.3 * 255);
    REFL.needsUpdate = true;
  }
  DIST.rig!.update(x, z);
  WET.uTime.value = t;
  WET.uRain.value = rain ? 1 : 0;
}
