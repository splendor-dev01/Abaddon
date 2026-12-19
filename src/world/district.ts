// Street-level Midtown: the W 125th St slice's generators (src/street/) building the game's city at the slice's
// quality, streamed in blocks around the player. Data: public/data/district_midtown.json
// (scripts/data/build_district.py: NYC Open Data footprints, planimetric sidewalks, roadbed, medians and curbs, street
// trees, hydrants) in the game's own frame, so it lines up with the rest of the city, its collision and the minimap.
//
// Inside the district the game's own simplified buildings, road ribbons, trees, lamps and hydrants are left out (see
// inDistrict() in roadMesh and furniture, and claimBuildings for the tiles) and replaced by:
//   - the real sidewalk / roadbed / median polygons with curbs and the slice's PBR asphalt, pavers and granite (whole
//     district, built once: it is light);
//   - per 150 m block, three versions of its buildings, of which one shows:
//       detail  near the player: the slice's facades (storefronts, windows with reveals, cornices, fire escapes) up to
//               DETAIL.top and the slice's shader facade above, plus census trees, hydrants, lamps, litter baskets;
//       hi      the game's own textured boxes, out to the game's normal detail range;
//       lo      the game's plain boxes beyond that;
//   - light pools from shop windows and lamps, baked around the player, and point lights following the player.
// Characters stand on the real ground height (sidewalks are 16 cm above the road) through groundAt().
import * as T from 'three';
import { BuildingIndex, StreetData } from '../street/data';
import { GroundIndex, buildGround } from '../street/ground';
import { DETAIL, FACADE_OPTS, HERO, Lights, buildBuildingsSteps, setStreetNight } from '../street/facades';
import { buildCurbProps, setCurbLamps } from '../street/props';
import { loadManifest, texturesReady } from '../street/materials';
import { POOL, POOL_BOX, LightRig, bakeLightPool } from '../street/lightpool';
import { WET } from '../street/wet';
import { ENV, QUAL } from '../environment/env';
import { isTouch } from '../core/util';
import { buildBuildings as gameBuildings, disposeGroup } from './buildings';
import { MergedBlocks, MergedHandle } from './loTiles';
import { D0, Uw, Vw } from '../data/nyc';
import { addPosts, removePosts } from './posts';

const CELL = 150;
type Cell = {
  k: string;
  cx: number;
  cz: number;
  blds: StreetData['buildings'];
  trees: StreetData['trees'];
  hydrants: StreetData['hydrants'];
  curbs: number[][];
  game: any[]; // the game's own records of the same buildings, for the hi and lo versions
  detail: T.Group | null;
  lights: Lights;
  hi: T.Object3D | null;
  lo: MergedHandle | null; // far version, inside a merged chunk (world/loTiles.ts)
};

export const DIST = {
  on: false,
  name: '',
  win: [0, 0, 0, 0] as number[], // x0, x1, z0, z1
  data: null as StreetData | null,
  gi: null as GroundIndex | null,
  bi: null as BuildingIndex | null,
  cells: new Map<string, Cell>(),
  group: null as T.Group | null,
  scene: null as T.Scene | null,
  rig: null as LightRig | null,
  lights: [] as Lights,
  /** the player's velocity (m/s, set by the game each frame): streaming looks ahead when driving fast */
  vx: 0,
  vz: 0,
  stats: {
    detail: 0,
    built: 0,
    ms: 0,
    times: [] as number[],
    bakeMs: [] as number[],
    stepMax: 0,
    showMax: 0,
    dropMax: 0,
  },
};
// how far the district reaches past the game's district rectangle (the data keeps 60 m)
const MARGIN = 40;

/** True inside the street-level district: the data window, and for Midtown the game's district rectangle plus a margin. */
export function inDistrict(x: number, z: number) {
  const w = DIST.win;
  if (!DIST.on || x < w[0] || x > w[1] || z < w[2] || z > w[3]) return false;
  if (DIST.name !== 'midtown') return true;
  const u = Uw(x, z),
    v = Vw(x, z);
  return u >= D0[0] - MARGIN && u <= D0[1] + MARGIN && v >= D0[2] - MARGIN && v <= D0[3] + MARGIN;
}

/** True where the district draws the building: inside the district, or on a district footprint straddling its edge. */
export function coveredByDistrict(x: number, z: number) {
  return inDistrict(x, z) || (!!DIST.bi && DIST.on && !!DIST.bi.at(x, z));
}

/** Ground height under (x, z): the district's sidewalks and medians are kerb height, everything else 0. */
export function groundAt(x: number, z: number) {
  return DIST.gi && inDistrict(x, z) ? DIST.gi.height(x, z) : 0;
}

/** Fetch the district data. Call before the game builds its own city so it can leave the district out. */
export async function loadDistrict(name = 'midtown') {
  const q = new URLSearchParams(location.search).get('district');
  if (q === '0') return;
  if (q && /^[a-z_]+$/.test(q)) name = q;
  try {
    const r = await fetch(import.meta.env.BASE_URL + 'data/district_' + name + '.json');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = (await r.json()) as StreetData;
    d.buildings.forEach((b, i) => (b.id = i));
    DIST.data = d;
    DIST.name = name;
    DIST.win = d.meta.window;
    DIST.gi = new GroundIndex(d);
    DIST.bi = new BuildingIndex(d.buildings);
    DIST.on = true;
  } catch (e) {
    console.warn('Street-level district unavailable, the city keeps its simplified streets', e);
  }
}

const cellKey = (x: number, z: number) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
function cellAt(x: number, z: number) {
  const k = cellKey(x, z);
  let c = DIST.cells.get(k);
  if (!c) {
    const [i, j] = k.split(',').map(Number);
    c = {
      k,
      cx: (i + 0.5) * CELL,
      cz: (j + 0.5) * CELL,
      blds: [],
      trees: [],
      hydrants: [],
      curbs: [],
      game: [],
      detail: null,
      lights: [],
      hi: null,
      lo: null,
    };
    DIST.cells.set(k, c);
  }
  return c;
}
function ringCentre(r: number[]) {
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (let i = 0; i < r.length; i += 2) {
    x0 = Math.min(x0, r[i]);
    x1 = Math.max(x1, r[i]);
    z0 = Math.min(z0, r[i + 1]);
    z1 = Math.max(z1, r[i + 1]);
  }
  return [(x0 + x1) / 2, (z0 + z1) / 2];
}

/**
 * Take the game's buildings that the district covers out of its tiles (`tiles`: the tiles, whose building lists are
 * changed in place) and sort everything into blocks. Call after loadDistrict, before the game builds its tiles.
 */
export function claimBuildings(tiles: { list: any[] }[]) {
  const d = DIST.data;
  if (!d) return;
  const cellOf = new Map<number, Cell>();
  for (const b of d.buildings) {
    const [x, z] = ringCentre(b.r[0]);
    const c = cellAt(x, z);
    c.blds.push(b);
    cellOf.set(b.id, c);
  }
  for (const t of d.trees) cellAt(t[0], t[1]).trees.push(t);
  for (const h of d.hydrants) cellAt(h[0], h[1]).hydrants.push(h);
  for (const cu of d.curbs) {
    const m = (cu.length >> 2) << 1;
    cellAt(cu[m], cu[m + 1]).curbs.push(cu);
  }
  for (const t of tiles) {
    t.list = t.list.filter((b) => {
      if (!coveredByDistrict(b.cx, b.cz)) return true;
      // the same footprint's block, so the game's version and the detailed one swap together
      const sb = DIST.bi!.at(b.cx, b.cz);
      const c = (sb && cellOf.get(sb.id)) || cellAt(b.cx, b.cz);
      c.game.push(b);
      return false;
    });
  }
}

/** Radius of the detailed blocks around the player (m). */
// desktop was 450 m on high: about six times the phone's blocks, so detail streaming ran nearly all the time while
// moving (3.5 ms of every frame). Beyond this the mid-distance blocks still show every building.
const DR = () => (isTouch ? 0.4 : 1) * (ENV.quality === 'low' ? 210 : ENV.quality === 'medium' ? 260 : 320);

/** Build the district's ground, the far versions of every block and the detailed blocks around (x, z). */
export async function buildDistrict(scene: T.Scene, x: number, z: number, step?: () => Promise<void>) {
  const d = DIST.data;
  if (!d) return;
  const [x0, x1, z0, z1] = DIST.win;
  // The street facade generator was authored for the Harlem slice, whose hero rectangle is centred at the origin. The
  // playable Midtown data is in the shared NYC frame, so move that same detail budget onto the player's opening
  // blocks. This is what puts real cornices, fire escapes, storefront glazing and roof tanks in the foreground instead
  // of leaving the entire district as shader-only boxes.
  const heroRadius = isTouch ? 125 : 240;
  Object.assign(HERO, {
    x0: Math.max(x0, x - heroRadius),
    x1: Math.min(x1, x + heroRadius),
    z0: Math.max(z0, z - heroRadius),
    z1: Math.min(z1, z + heroRadius),
  });
  // Midtown towers: full facade detail (windows with reveals, sills, fire escapes) on the lower floors only, the
  // shader facade above. The cap follows the quality setting at load.
  DETAIL.top = isTouch
    ? ENV.quality === 'low'
      ? 6
      : 10
    : ENV.quality === 'low'
      ? 12
      : ENV.quality === 'medium'
        ? 20
        : 30;
  FACADE_OPTS.shareMaterials = true;
  // Low preset keeps the same brick/glass facade shader and wet lighting, but skips the geometry-heavy interior
  // mapper. This prevents mobile/SwiftShader from turning every shop window into unstable white stipple while the
  // medium/high presets retain full reveals, fire escapes and enterable-looking storefronts.
  FACADE_OPTS.isStreet =
    ENV.quality === 'low'
      ? () => false
      : (px, pz) => DIST.gi!.isRaised(px, pz) || DIST.gi!.isRoad(px, pz);
  POOL.ppm = 1.5;
  await loadManifest();
  DIST.scene = scene;
  const g = new T.Group();
  g.name = 'district';
  const ground = buildGround(d, false);
  // the slice keeps its ground on a layer of its own for the planar reflection; the game's camera draws layer 0
  ground.traverse((o) => o.layers.set(0));
  g.add(ground);
  // the game's land plane is at y = 0 like the district's roadbed: lift the district 2 cm to keep them apart
  g.position.y = 0.02;
  scene.add(g);
  DIST.group = g;
  // no planar reflection pass in the game (it would draw the whole city twice): the wet shader reflects one colour
  // instead, a dim share of the haze colour that follows the time of day (updDistrict), plus the light pools. Start
  // the reference city with a rain-darkened film and puddles; the normal clock dries it gradually when rain is off.
  WET.tLight.value = REFL;
  WET.tSoft.value = REFL;
  WET.uWet.value = 0.68;
  DIST.rig = new LightRig(scene, DIST.lights, 6);
  // far versions of every block, like the game's own tiles; then the detailed blocks around the start
  // (merged into a few large meshes; each block's c.lo is a handle that shows or hides it: world/loTiles.ts)
  const withGame = [...DIST.cells.values()].filter((c) => c.game.length);
  const merged = new MergedBlocks('district:lo', withGame.length, 600);
  for (const c of withGame) c.lo = merged.add(gameBuildings(c.game, 'lo'), c.cx, c.cz);
  merged.finish(scene);
  const near = [...DIST.cells.values()]
    // phones build the nearest blocks behind the loading screen; the rest stream in while playing (stepJob)
    .filter((c) => Math.hypot(c.cx - x, c.cz - z) < DR() * (isTouch ? 0.6 : 1))
    .sort((a, b) => Math.hypot(a.cx - x, a.cz - z) - Math.hypot(b.cx - x, b.cz - z));
  for (const c of near) {
    buildDetail(c);
    if (step) await step();
  }
  showCells(x, z);
  bakeAround(x, z);
  // never hold the game's loading screen on a texture that fails to arrive
  // (a phone waits at most 3 s: a texture arriving later just appears)
  await Promise.race([texturesReady(), new Promise((r) => setTimeout(r, isTouch ? 3000 : 8000))]);
}

/** A frame boundary inside a job: the step loop stops here even with budget left (spreads GPU uploads). */
const FRAME = Symbol('frame');
/** Bytes of new geometry the GPU is given per frame while a block goes up (the rest waits for later frames). */
const UPLOAD = () => (isTouch ? 2e6 : 4e6);
/**
 * Hand a finished block to the GPU a few meshes per frame instead of all at once (a block can be 10-15 MB of vertex
 * data, a visible hitch on a phone when it lands in one frame). Each mesh is drawn with an empty draw range, which
 * uploads its buffers and draws nothing; the whole block appears together once every piece is on the GPU, so the
 * mid-distance version never flickers against a half-shown block.
 */
function* uploadSteps(grp: T.Object3D): Generator<unknown, void, void> {
  const meshes: T.Mesh[] = [];
  grp.traverse((o) => {
    if ((o as T.Mesh).isMesh && (o as T.Mesh).geometry && o.visible) meshes.push(o as T.Mesh);
  });
  const saved = meshes.map((m) => ({ start: m.geometry.drawRange.start, count: m.geometry.drawRange.count, cull: m.frustumCulled }));
  for (const m of meshes) {
    m.visible = false;
    m.geometry.setDrawRange(0, 0);
    m.frustumCulled = false;
  }
  DIST.group!.add(grp);
  if (!job || !job.burst) {
    let bytes = 0;
    for (const m of meshes) {
      m.visible = true;
      const g = m.geometry;
      for (const k in g.attributes) bytes += (g.attributes[k] as T.BufferAttribute).array.byteLength;
      if (g.index) bytes += g.index.array.byteLength;
      if (bytes >= UPLOAD()) {
        bytes = 0;
        yield FRAME;
      }
    }
    yield FRAME;
  }
  meshes.forEach((m, i) => {
    m.visible = true;
    m.geometry.setDrawRange(saved[i].start, saved[i].count);
    m.frustumCulled = saved[i].cull;
  });
}
/** Building a detailed block, in steps (one building or one finished mesh per step). */
type Job = { c: Cell; it: Generator<unknown, void, void>; ms: number; burst: boolean };
let job: Job | null = null;
function* detailSteps(c: Cell): Generator<unknown, void, void> {
  const d = DIST.data!;
  const lights: Lights = [];
  const grp = new T.Group();
  grp.name = 'block ' + c.k;
  if (c.blds.length) grp.add(yield* buildBuildingsSteps({ ...d, buildings: c.blds }, DIST.bi!, lights));
  if (c.trees.length || c.hydrants.length || c.curbs.length) {
    const props = buildCurbProps({ ...d, trees: c.trees, hydrants: c.hydrants, curbs: c.curbs }, DIST.gi!, lights);
    grp.add(props);
    addPosts('block ' + c.k, props.userData.posts || []);
  }
  yield* uploadSteps(grp);
  c.detail = grp;
  c.lights = lights;
  DIST.stats.built++;
  relight();
}
/** Advance the block being built for at most `budget` ms; true when it is finished. */
function stepJob(budget: number) {
  if (!job) return true;
  const t0 = performance.now();
  for (;;) {
    const ts = performance.now();
    const r = job.it.next();
    const done = r.done;
    DIST.stats.stepMax = Math.max(DIST.stats.stepMax, performance.now() - ts);
    if (done) {
      job.ms += performance.now() - t0;
      DIST.stats.ms = job.ms;
      DIST.stats.times.push(job.ms);
      if (DIST.stats.times.length > 60) DIST.stats.times.shift();
      job = null;
      return true;
    }
    if (performance.now() - t0 >= budget || (r.value === FRAME && !job.burst)) break;
  }
  job.ms += performance.now() - t0;
  return false;
}
/** Build a whole block now (used while the loading screen is up). */
function buildDetail(c: Cell) {
  job = { c, it: detailSteps(c), ms: 0, burst: true };
  stepJob(1e9);
}
/** Milliseconds of block building allowed per frame: small enough not to show as a hitch. */
// the same small slice on every preset (and smaller on phones): a higher preset streams in a little later, never in a hitch
const BUDGET = () => (isTouch ? 2.5 : 2.5);
function dropDetail(c: Cell) {
  if (!c.detail) return;
  const ts = performance.now();
  try {
    dropDetail0(c);
  } finally {
    DIST.stats.dropMax = Math.max(DIST.stats.dropMax, performance.now() - ts);
  }
}
function dropDetail0(c: Cell) {
  removePosts('block ' + c.k);
  disposeGroup(c.detail); // geometry only: the materials are shared by every block
  c.detail = null;
  c.lights = [];
  relight();
}
let lightsDirty = true;
function relight() {
  DIST.lights.length = 0;
  for (const c of DIST.cells.values()) if (c.detail) for (const l of c.lights) DIST.lights.push(l);
  lightsDirty = true;
}
function showCells(x: number, z: number) {
  const ts = performance.now();
  showCells0(x, z);
  DIST.stats.showMax = Math.max(DIST.stats.showMax, performance.now() - ts);
}
function showCells0(x: number, z: number) {
  // phones: mid-distance blocks (with rooftop structures) only this close; the far versions show beyond
  const R = isTouch ? Math.min(380, QUAL[ENV.quality].R) : QUAL[ENV.quality].R;
  let n = 0,
    made = 0;
  for (const c of DIST.cells.values()) {
    const dist = Math.hypot(c.cx - x, c.cz - z);
    if (c.detail) n++;
    // at most one new mid-distance block per pass (they are built synchronously); the far version shows meanwhile
    if (c.game.length && !c.detail && !c.hi && dist < R && made < 1) {
      made++;
      c.hi = gameBuildings(c.game, 'hi');
      DIST.scene!.add(c.hi);
    } else if (c.hi && dist > R + 380) {
      disposeGroup(c.hi);
      c.hi = null;
    }
    if (c.hi) c.hi.visible = !c.detail;
    if (c.lo) c.lo.visible = !c.detail && !c.hi;
  }
  DIST.stats.detail = n;
}
// light pools: baked over a square around the player, again when the player has moved on or blocks changed
let poolAt = { x: 1e9, z: 1e9 };
function bakeAround(x: number, z: number) {
  const h = DR() + 60;
  Object.assign(POOL_BOX, {
    x0: Math.round(x - h),
    x1: Math.round(x + h),
    z0: Math.round(z - h),
    z1: Math.round(z + h),
  });
  const old = WET.tPool.value;
  const t0 = performance.now();
  bakeLightPool(DIST.lights);
  DIST.stats.bakeMs.push(performance.now() - t0);
  if (DIST.stats.bakeMs.length > 20) DIST.stats.bakeMs.shift();
  if (old && old !== WET.tPool.value) old.dispose();
  poolAt = { x, z };
  lightsDirty = false;
}

const REFL = new T.DataTexture(new Uint8Array([8, 9, 12, 255]), 1, 1);
REFL.needsUpdate = true;
let reflT = 0,
  wetT = 0,
  lastT = 0,
  streamT = 0;

/** Per frame: stream blocks, lights nearest the player, rain ripples, the reflected colour. */
export function updDistrict(x: number, z: number, t: number, rain: boolean, haze?: T.Color) {
  if (!DIST.group) return;
  streamT -= Math.min(0.1, Math.max(0, t - lastT));
  lastT = t;
  // the block under construction advances a few milliseconds every frame
  let finished = false;
  if (job) {
    finished = stepJob(BUDGET());
    if (finished) showCells(x, z);
  }
  if (streamT <= 0 && !job) {
    streamT = 0.2;
    const dr = DR();
    // the nearest missing block is started next
    // at speed in a car the street ahead matters: a detailed block is only started nearer the car and never behind
    // it (each one built is a big upload, and at 30 m/s it is passed in seconds); the mid-distance version covers the
    // rest. Blocks already built are kept to the usual distance, so nothing pops in and out.
    const sp = Math.hypot(DIST.vx, DIST.vz),
      fast = sp > 8;
    let best: Cell | null = null,
      bd = fast ? dr * Math.max(0.5, 1 - (sp - 8) / 30) : dr;
    for (const c of DIST.cells.values()) {
      const dist = Math.hypot(c.cx - x, c.cz - z);
      const behind = fast && dist > 60 && (c.cx - x) * DIST.vx + (c.cz - z) * DIST.vz < 0;
      if (!c.detail && !behind && dist < bd && (c.blds.length || c.curbs.length)) {
        best = c;
        bd = dist;
      } else if (c.detail && dist > dr + 120) dropDetail(c);
    }
    if (best) job = { c: best, it: detailSteps(best), ms: 0, burst: false };
    showCells(x, z);
    if (Math.hypot(x - poolAt.x, z - poolAt.z) > 90 || (lightsDirty && !best)) bakeAround(x, z);
  }
  // the clock switches the street on: lamps from dusk, rooms and signs with the dark
  const dark = 1 - ENV.day,
    lampOn = Math.min(1, Math.max(0, (dark - 0.25) / 0.35));
  setStreetNight(dark);
  setCurbLamps(lampOn);
  WET.uPoolK.value = 1.8 * (0.04 + 0.96 * lampOn);
  DIST.rig!.scale = 0.1 + 0.9 * lampOn;
  DIST.rig!.update(x, z);
  WET.uTime.value = t;
  WET.uRain.value = rain ? 1 : 0;
  // the street follows the weather: soaked within a minute of rain, drying over about ten minutes after it; a
  // faint sheen when dry
  const dtw = Math.min(0.1, Math.max(0, t - wetT));
  wetT = t;
  WET.uWet.value = rain ? Math.min(1, WET.uWet.value + dtw / 60) : Math.max(0.1, WET.uWet.value - dtw / 600);
  if (haze && Math.abs(t - reflT) > 0.5) {
    reflT = t;
    const a = REFL.image.data as Uint8Array;
    a[0] = Math.min(255, haze.r * 0.3 * 255);
    a[1] = Math.min(255, haze.g * 0.3 * 255);
    a[2] = Math.min(255, haze.b * 0.3 * 255);
    REFL.needsUpdate = true;
  }
}
