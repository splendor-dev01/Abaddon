// Buildings of the W 125th St slice, generated from the real footprints and roof heights (NYC Open Data).
// Facades along W 125th St and the first metres of the avenues ("hero" frontages) are built as geometry: window
// openings with reveals, stone sills and lintels, double-hung sashes, storefronts with signs, gates and awnings,
// belt courses, pressed-metal cornices with brackets, fire escapes, window AC units and roof water tanks. Other
// frontages, rear walls and party walls above lower neighbours use a cheaper shader facade (windows drawn per pixel).
// Style rules (floor heights, bay widths, materials by construction year) are in
// .claude/skills/abaddon-visual-production/references/city-architecture.md. They are typical values for the
// building types, not a survey of each building: the footprints, heights and years are real; the facade details
// are generated.
import * as T from 'three';
import { Building, BuildingIndex, Poly, StreetData, inPoly, ringArea, ringBounds, rng } from './data';
import { MeshBuilder, V3, lin, mix3, scale3 } from './mesh';
import { interiorGlass, pbr, plain } from './materials';
import { SIGNS, openSign, signAtlas, signUV } from './signs';

export const HERO = { x0: -185, x1: 335, z0: -48, z1: 48 };
/** Facade geometry (windows, sills, cornices) stops at this height; above it the shader facade continues. The slice
 * leaves it unlimited (Harlem is low-rise); the game sets it for Midtown towers to keep the triangle count bounded. */
export const DETAIL = { top: Infinity };
/** Split the meshes into square cells of this size (m) so whole blocks are frustum-culled; 0 = one mesh per material. */
export const CHUNK = { size: 0 };
const BRICKS_OLD = ['brick_wall_006', 'red_brick_03', 'brick_wall_10', 'factory_brick'];
const BRICK_NEW = 'brick_wall_003';
const WIN_EX = { aWin: 4, aWuv: 2, aWsz: 2, aRight: 3 };

type Edge = { ax: number; az: number; tx: number; tz: number; nx: number; nz: number; L: number; s0: number };
type Style = {
  old: boolean;
  modern: boolean; // glass and metal (1990+ large buildings)
  brick: string;
  tint: V3;
  stone: V3;
  cornice: V3;
  frame: V3;
  gf: number;
  fh: number;
  floors: number; // storeys above the ground floor
  top: number; // height of the wall top (roof line)
  rnd: () => number;
};

export type Lights = { x: number; y: number; z: number; c: V3; i: number; r: number; kind: string }[];

/** Optional hooks for the game, which builds many blocks: a fast "is this point street" test and shared materials. */
export const FACADE_OPTS: { isStreet?: (x: number, z: number) => boolean; shareMaterials?: boolean } = {};
let SHARED: Record<string, T.Material> | null = null;
/** Time of day for the shader facades (0 day .. 1 night). */
const FLAT_U = { uNightF: { value: 1 } };
/**
 * Day and night for the shared facade materials the game uses (the slice keeps its fixed dusk): rooms lit behind
 * the glass and shop interiors (some show by day too), illuminated signs and neon.
 */
export function setStreetNight(night: number) {
  FLAT_U.uNightF.value = night;
  if (!SHARED) return;
  const g = SHARED.glass as T.MeshStandardMaterial;
  if (g.userData.u) g.userData.u.uNight.value = 0.1 + 0.9 * night;
  (SHARED.sign as T.MeshStandardMaterial).emissiveIntensity = 0.15 + 1.05 * night;
  (SHARED.neon as T.MeshBasicMaterial).color.setScalar(1.2 + 1.8 * night);
}

export function buildBuildings(data: StreetData, idx: BuildingIndex, lights: Lights) {
  const g = buildBuildingsSteps(data, idx, lights);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
/** The same build in steps: it yields after each building and each finished mesh, so the game can spread a block's
 *  construction over several frames instead of stalling one. */
export const FSTAT = { hero: 0, build: 0 };
export function* buildBuildingsSteps(data: StreetData, idx: BuildingIndex, lights: Lights): Generator<void, T.Group, void> {
  const group = new T.Group();
  group.name = 'buildings';
  const B: Record<string, MeshBuilder> = {};
  let cell = '';
  const mb = (k: string, ex?: Record<string, number>) => B[cell + k] || (B[cell + k] = new MeshBuilder(ex));
  const sidewalks = data.sidewalk,
    roads = data.roadbed;
  const isStreet =
    FACADE_OPTS.isStreet ||
    ((x: number, z: number) => sidewalks.some((p) => inPoly(x, z, p)) || roads.some((p) => inPoly(x, z, p)));

  for (const b of data.buildings) {
    const st = style(b);
    const ring = b.r[0];
    if (CHUNK.size) {
      const bb = ringBounds(ring);
      cell = Math.floor((bb.x0 + bb.x1) / 2 / CHUNK.size) + ',' + Math.floor((bb.z0 + bb.z1) / 2 / CHUNK.size) + '|';
    }
    const n = ring.length / 2;
    const area = Math.abs(ringArea(ring));
    let s0 = 0;
    for (let i = 0; i < n; i++) {
      const ax = ring[2 * i],
        az = ring[2 * i + 1],
        bx = ring[2 * ((i + 1) % n)],
        bz = ring[2 * ((i + 1) % n) + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.4) continue;
      let dx = (bx - ax) / L,
        dz = (bz - az) / L;
      let nx = dz,
        nz = -dx;
      const mx = (ax + bx) / 2,
        mz = (az + bz) / 2;
      if (inPoly(mx + nx * 0.25, mz + nz * 0.25, b.r)) {
        nx = -nx;
        nz = -nz;
      }
      // facade frame: u runs along t = up x n so quads face outward
      const tx = nz,
        tz = -nx;
      const fwd = dx * tx + dz * tz > 0;
      const e: Edge = { ax: fwd ? ax : bx, az: fwd ? az : bz, tx, tz, nx, nz, L, s0 };
      s0 += L;
      const px = mx + nx * 1.2,
        pz = mz + nz * 1.2;
      const nb = idx.at(px, pz);
      if (nb && nb !== b) {
        // party wall: only the part above the neighbour shows
        if (b.h > nb.h + 0.8) flatWall(mb, e, st, nb.h, b.h, false);
        continue;
      }
      const front = isStreet(px, pz) || isStreet(mx + nx * 3, mz + nz * 3);
      const hero = front && mx > HERO.x0 && mx < HERO.x1 && mz > HERO.z0 && mz < HERO.z1 && L >= 2.5;
      if (hero) {
        // a detailed facade is the costliest piece: it yields every few floors
        yield* heroFacade(mb, e, st, b, lights);
        yield;
      } else flatWall(mb, e, st, 0, st.top, front);
    }
    roof(mb, b, st, area);
    yield;
  }

  // materials (one draw call each, shared by every building)
  const mats = FACADE_OPTS.shareMaterials ? (SHARED ||= facadeMaterials()) : facadeMaterials();
  for (const key in B) {
    const k = key.slice(key.indexOf('|') + 1);
    const m = mats[k];
    if (!m) throw new Error('no material ' + k);
    const t0 = performance.now();
    const mesh = new T.Mesh(B[key].build(), m);
    FSTAT.build = Math.max(FSTAT.build, performance.now() - t0);
    mesh.name = 'bld:' + k;
    // every wall and window blocks the sun: buildings are solid, not shells with holes for windows
    mesh.castShadow = k !== 'neon';
    mesh.receiveShadow = k !== 'neon';
    if (k === 'neon') mesh.renderOrder = 2;
    group.add(mesh);
    yield;
  }
  group.userData.mats = mats;
  return group;
}

function facadeMaterials() {
  const mats: Record<string, T.Material> = {};
  // Flat walls are viewed across hundreds of metres. Omit every scanned map here: their high-frequency diffuse,
  // normal and packed roughness texels turn distant facade bands into black/white stipple on software/mobile GPUs.
  // Hero geometry still receives the full PBR set below.
  const flatPbr = (id: string, o: any = {}) => {
    const m = pbr(id, { ...o, envI: o.envI ?? 0.16 });
    m.map = null;
    m.normalMap = null;
    m.aoMap = null;
    m.roughnessMap = null;
    m.metalnessMap = null;
    m.normalScale.set(0, 0);
    m.needsUpdate = true;
    return flatFacadeMaterial(m);
  };
  for (const id of BRICKS_OLD.concat([BRICK_NEW])) {
    mats['brick:' + id] = pbr(id, { normal: 1.2 });
    mats['flat:' + id] = flatPbr(id);
  }
  mats.stone = pbr('concrete_wall_003', { normal: 0.8, scale: 0.6 });
  mats['flat:stone'] = flatPbr('concrete_wall_003');
  mats.cornice = plain(0.55, 0.35);
  mats.frame = plain(0.42, 0.1);
  mats.metal = plain(0.5, 0.7);
  mats.iron = plain(0.62, 0.55); // fire escapes: black-painted steel
  mats.glass = interiorGlass();
  mats.gate = pbr('painted_metal_shutter', { metal: 0.6, rough: 0.9 });
  mats.sign = new T.MeshStandardMaterial({ map: signAtlas(), emissiveMap: signAtlas(), emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.45 });
  mats.awning = plain(0.85, 0, { side: T.DoubleSide });
  mats.roof = pbr('dirty_concrete', { color: 0x5a5856 });
  mats.wood = plain(0.9, 0);
  const neon = new T.MeshBasicMaterial({ map: openSign(), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  neon.color.setScalar(3.0);
  mats.neon = neon;
  mats.ac = plain(0.55, 0.2);
  return mats;
}

// ---------------------------------------------------------------- style by year, height and footprint
function style(b: Building): Style {
  const r = rng(Number(b.bin) || b.id * 7919 + 13);
  const old = b.y === 0 || b.y < 1940;
  const modern = !old && b.y >= 1990 && b.h > 14;
  const commercialGF = 4.4;
  const gf = b.h < 6 ? Math.max(3, b.h - 0.7) : commercialGF;
  const fh = old ? 3.15 : modern ? 3.6 : 2.9;
  const top = b.h;
  const floors = b.h < 6 ? 0 : Math.max(0, Math.floor((top - gf - (old ? 0.9 : 0.4)) / fh + 0.25));
  const brick = old ? BRICKS_OLD[Math.floor(r() * BRICKS_OLD.length)] : BRICK_NEW;
  const tv = 0.82 + r() * 0.3;
  const tint: V3 = mix3([tv, tv, tv], [tv * 1.05, tv * 0.96, tv * 0.9], r());
  const stones: V3[] = [lin(0xc9bfa9), lin(0xb8ad97), lin(0x8a7563), lin(0xe8e4da), lin(0x9b9a96)];
  const cornices: V3[] = [lin(0x2b2a28), lin(0x4a3b2e), lin(0x6b6458), lin(0xd9d4c8), lin(0x23302a), lin(0x7a2e22)];
  const frames: V3[] = [lin(0xe9e9e4), lin(0xe9e9e4), lin(0x1e1e1e), lin(0x5a4636), lin(0x9a9a94)];
  return {
    old,
    modern,
    brick,
    tint,
    stone: stones[Math.floor(r() * stones.length)],
    cornice: cornices[Math.floor(r() * cornices.length)],
    frame: frames[Math.floor(r() * frames.length)],
    gf,
    fh,
    floors,
    top,
    rnd: r,
  };
}

// ---------------------------------------------------------------- helpers in facade coordinates
const P = (e: Edge, u: number, y: number, d: number): V3 => [e.ax + e.tx * u + e.nx * d, y, e.az + e.tz * u + e.nz * d];
const T3 = (e: Edge): V3 => [e.tx, 0, e.tz];
const N3 = (e: Edge): V3 => [e.nx, 0, e.nz];
const NEG = (v: V3): V3 => [-v[0], -v[1], -v[2]];

/** Wall quad in the facade plane (offset d), metric UVs continuous along the perimeter. */
function wall(m: MeshBuilder, e: Edge, u0: number, u1: number, y0: number, y1: number, c: V3, d = 0) {
  if (u1 - u0 < 1e-3 || y1 - y0 < 1e-3) return;
  const s = e.s0;
  m.quad(P(e, u0, y0, d), P(e, u1, y0, d), P(e, u1, y1, d), P(e, u0, y1, d), N3(e), [s + u0, y0, s + u1, y0, s + u1, y1, s + u0, y1], c);
}
/** Box in facade coordinates: centre u, bottom y, from the wall plane out to d1 (d0 behind). */
function fbox(m: MeshBuilder, e: Edge, u: number, w: number, y: number, h: number, d0: number, d1: number, c: V3, skip = '') {
  m.box(P(e, u, y, (d0 + d1) / 2), T3(e), N3(e), w, h, d1 - d0, c, skip);
}
/** Window opening: reveals of depth D into the wall, sash frame, glass with interior. */
function opening(B: (k: string, ex?: any) => MeshBuilder, e: Edge, st: Style, wallKey: string, u0: number, u1: number, y0: number, y1: number, D: number, opts: { shop?: boolean; lit?: number; cover?: number; seed: number; sash?: number }) {
  const m = B(wallKey);
  const s = e.s0;
  const t = T3(e),
    nn = N3(e);
  const c = st.tint;
  // reveals (left faces +t, right faces -t, head faces down, sill faces up)
  m.quad(P(e, u0, y0, 0), P(e, u0, y0, -D), P(e, u0, y1, -D), P(e, u0, y1, 0), t, [s + u0, y0, s + u0 + D, y0, s + u0 + D, y1, s + u0, y1], scale3(c, 0.8));
  m.quad(P(e, u1, y0, -D), P(e, u1, y0, 0), P(e, u1, y1, 0), P(e, u1, y1, -D), NEG(t), [s + u1 - D, y0, s + u1, y0, s + u1, y1, s + u1 - D, y1], scale3(c, 0.8));
  m.quad(P(e, u0, y1, -D), P(e, u1, y1, -D), P(e, u1, y1, 0), P(e, u0, y1, 0), [0, -1, 0], [s + u0, y1, s + u1, y1, s + u1, y1 + D, s + u0, y1 + D], scale3(c, 0.6));
  m.quad(P(e, u0, y0, 0), P(e, u1, y0, 0), P(e, u1, y0, -D), P(e, u0, y0, -D), [0, 1, 0], [s + u0, y0, s + u1, y0, s + u1, y0 + D, s + u0, y0 + D], c);
  // frame: outer border and (double-hung) meeting rail
  const f = B('frame');
  const fd = -D + 0.02,
    fw = 0.055;
  const w = u1 - u0,
    h = y1 - y0,
    uc = (u0 + u1) / 2;
  fbox(f, e, uc, w, y0, fw, fd - 0.05, fd + 0.03, st.frame);
  fbox(f, e, uc, w, y1 - fw, fw, fd - 0.05, fd + 0.03, st.frame);
  fbox(f, e, u0 + fw / 2, fw, y0, h, fd - 0.05, fd + 0.03, st.frame);
  fbox(f, e, u1 - fw / 2, fw, y0, h, fd - 0.05, fd + 0.03, st.frame);
  if (opts.sash !== 0 && !opts.shop) {
    const ym = y0 + h * (opts.sash ?? 0.52);
    fbox(f, e, uc, w - 2 * fw, ym - 0.03, 0.06, fd - 0.04, fd + 0.04, st.frame);
    if (w > 1.3) fbox(f, e, uc, 0.05, y0 + fw, h - 2 * fw, fd - 0.03, fd + 0.02, st.frame);
  }
  if (opts.shop && w > 2.2) {
    const k = Math.max(1, Math.round(w / 1.6));
    for (let i = 1; i < k; i++) fbox(f, e, u0 + (w * i) / k, 0.06, y0 + fw, h - 2 * fw, fd - 0.05, fd + 0.03, st.frame);
  }
  // glass with the room behind it
  const g = B('glass', WIN_EX);
  const gd = fd - 0.01;
  const ex = { aWin: [opts.seed, opts.lit ?? 0, opts.shop ? 1 : 0, opts.cover ?? 0], aWsz: [w, h], aRight: [e.tx, 0, e.tz] };
  // Encode the room's broad colour in the pane vertices. This is deliberately low-frequency: the original fragment
  // interior mapper could alias into white noise on software/mobile renderers, while a solid pane still reads as lit
  // at street distance and leaves the real frames, sills and awnings to provide the detail.
  const warm = (Math.abs(Math.floor(opts.seed * 17.0)) % 3) !== 0;
  const pane = opts.lit
    ? opts.shop
      ? lin(0xffb45e, 0.74)
      : warm
        ? lin(0xffc477, 0.62)
        : lin(0x86b9d1, 0.5)
    : lin(0x102737, 0.92);
  g.quad(P(e, u0, y0, gd), P(e, u1, y0, gd), P(e, u1, y1, gd), P(e, u0, y1, gd), nn, [0, 0, w, 0, w, h, 0, h], pane, ex, {
    aWuv: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  });
}

// ---------------------------------------------------------------- hero facade (full geometry)
function* heroFacade(B: (k: string, ex?: any) => MeshBuilder, e: Edge, st: Style, b: Building, lights: Lights): Generator<void, void, void> {
  const r = st.rnd;
  const wk = st.modern ? 'stone' : 'brick:' + st.brick;
  const wm = B(wk);
  const L = e.L;
  const gf = st.gf;
  // ---- ground floor: storefronts
  storefronts(B, e, st, b, lights);
  if (st.floors === 0) {
    // one-storey commercial: sign wall up to the parapet
    wall(wm, e, 0, L, gf, st.top - 0.25, st.tint);
    fbox(B('stone'), e, L / 2, L + 0.1, st.top - 0.25, 0.25, -0.05, 0.1, st.stone);
    return;
  }
  // belt course over the shops
  fbox(B('stone'), e, L / 2, L, gf - 0.05, 0.38, -0.02, 0.09, st.stone);
  const fullTop = gf + st.floors * st.fh;
  const capF = Math.max(1, Math.floor((DETAIL.top - gf) / st.fh));
  const capped = st.floors > capF;
  if (capped) {
    // tower: detailed lower floors, then the shader facade to the roof
    st = { ...st, floors: capF };
    flatWall(B, e, st, gf + capF * st.fh, Math.max(fullTop, st.top), true);
  }
  const yTop = gf + st.floors * st.fh;
  if (st.modern) return yield* modernFacade(B, e, st, gf, yTop);
  // ---- upper floors: punched windows in bays
  const nb = Math.max(1, Math.floor((L - 0.5) / (st.old ? 2.15 : 2.6)));
  const bw = L / nb;
  const ww = st.old ? Math.min(0.98, bw * 0.48) : Math.min(1.5, bw * 0.6);
  const wh = st.old ? 1.72 : 1.45;
  const D = st.old ? 0.22 : 0.14;
  const xs: number[] = [];
  for (let k = 0; k < nb; k++) xs.push((k + 0.5) * bw);
  const fire = st.old && st.floors >= 3 && L >= 6.5 && r() < 0.8;
  const feBays = fire ? fireBays(nb, r) : [];
  for (let f = 0; f < st.floors; f++) {
    const yf = gf + 0.33 + f * st.fh;
    const y0 = yf + 0.82,
      y1 = y0 + wh;
    const yN = f === st.floors - 1 ? yTop : yf + st.fh;
    wall(wm, e, 0, L, f === 0 ? gf + 0.33 : yf, y0, st.tint);
    wall(wm, e, 0, L, y1, yN, st.tint);
    let u = 0;
    for (const x of xs) {
      wall(wm, e, u, x - ww / 2, y0, y1, st.tint);
      u = x + ww / 2;
    }
    wall(wm, e, u, L, y0, y1, st.tint);
    xs.forEach((x, k) => {
      const seed = hashf(b.id, f, k);
      const lit = r() < 0.42 ? 1 : 0;
      opening(B, e, st, wk, x - ww / 2, x + ww / 2, y0, y1, D, { seed, lit, cover: r() < 0.55 ? 1 + Math.floor(r() * 2) : 0 });
      // stone sill and lintel
      fbox(B('stone'), e, x, ww + 0.22, y0 - 0.1, 0.1, -D + 0.02, 0.07, st.stone);
      if (st.old && r() < 0.85) fbox(B('stone'), e, x, ww + 0.34, y1, 0.24, -0.01, 0.035, st.stone);
      // window air conditioner on the sill
      if (r() < 0.13) {
        fbox(B('ac'), e, x, Math.min(0.66, ww - 0.12), y0, 0.42, -D + 0.05, 0.34, lin(0xd8d6cf));
      }
    });
    if (f % 3 === 2) yield;
  }
  // ---- cornice (a belt course instead where the tower continues above the detailed floors)
  if (capped) fbox(B('stone'), e, L / 2, L + 0.06, yTop - 0.05, 0.3, -0.04, 0.1, st.stone);
  else if (st.old) cornice(B, e, st, yTop, xs);
  else fbox(B('stone'), e, L / 2, L + 0.06, yTop - 0.05, 0.22, -0.04, 0.08, st.stone);
  if (fire) fireEscape(B('iron'), e, st, xs, bw, feBays, gf, yTop);
}

function fireBays(nb: number, r: () => number): number[] {
  if (nb <= 2) return [0, nb - 1];
  if (nb <= 4) return [Math.floor((nb - 2) / 2), Math.floor((nb - 2) / 2) + 1];
  const a = Math.floor(r() * (nb - 1));
  return [a, a + 1];
}

function* modernFacade(B: (k: string, ex?: any) => MeshBuilder, e: Edge, st: Style, gf: number, yTop: number): Generator<void, void, void> {
  // curtain wall: vision glass and dark spandrels per floor, aluminium mullions every ~1.5 m
  const L = e.L;
  const nm = Math.max(1, Math.round(L / 1.5));
  const mw = L / nm;
  const r = st.rnd;
  const spandrel = lin(0x2b3036);
  for (let f = 0; f < st.floors; f++) {
    const y = gf + 0.33 + f * st.fh;
    fbox(B('metal'), e, L / 2, L, y, 1.0, -0.06, 0.02, spandrel, 'b');
    for (let k = 0; k < nm; k++) {
      const u0 = k * mw,
        u1 = (k + 1) * mw;
      const g = B('glass', WIN_EX);
      const gy0 = y + 1.0,
        gy1 = y + st.fh;
      g.quad(P(e, u0, gy0, -0.05), P(e, u1, gy0, -0.05), P(e, u1, gy1, -0.05), P(e, u0, gy1, -0.05), N3(e), [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1], {
        aWin: [hashf(f, k, L), r() < 0.38 ? 1 : 0, 0, r() < 0.5 ? 1 : 0],
        aWsz: [mw, st.fh - 1.0],
        aRight: [e.tx, 0, e.tz],
      }, { aWuv: [[0, 0], [1, 0], [1, 1], [0, 1]] });
    }
    if (f % 4 === 3) yield;
  }
  for (let k = 0; k <= nm; k++) fbox(B('metal'), e, k * mw, 0.07, gf + 0.33, yTop - gf - 0.33, -0.05, 0.08, lin(0x8d939a));
  fbox(B('metal'), e, L / 2, L + 0.1, yTop, 0.4, -0.1, 0.1, lin(0x6d7278));
}

function cornice(B: (k: string, ex?: any) => MeshBuilder, e: Edge, st: Style, yTop: number, xs: number[]) {
  const m = B('cornice');
  const c = st.cornice;
  const L = e.L;
  const H = 0.95;
  const y0 = yTop - H;
  // frieze
  fbox(m, e, L / 2, L, y0, 0.48, -0.02, 0.07, c, 'b');
  // crown: soffit and top, projecting 0.55 m
  fbox(m, e, L / 2, L + 0.2, y0 + 0.48, 0.12, 0, 0.55, scale3(c, 0.9));
  fbox(m, e, L / 2, L + 0.3, y0 + 0.6, 0.35, 0.02, 0.62, c, 'b');
  // brackets under the crown at each bay edge and the ends
  const us = [0.15, L - 0.15];
  for (let i = 1; i < xs.length; i++) us.push((xs[i - 1] + xs[i]) / 2);
  for (const u of us) {
    fbox(m, e, u, 0.16, y0 + 0.08, 0.4, 0.07, 0.5, scale3(c, 0.95));
  }
  // dentil band
  for (let u = 0.25; u < L - 0.2; u += 0.32) fbox(m, e, u, 0.12, y0 + 0.4, 0.08, 0.07, 0.14, scale3(c, 0.85), 'bk');
}

function fireEscape(m: MeshBuilder, e: Edge, st: Style, xs: number[], bw: number, bays: number[], gf: number, yTop: number) {
  const c = lin(0x16171a);
  const u0 = xs[bays[0]] - bw / 2 + 0.15,
    u1 = xs[bays[1]] + bw / 2 - 0.15;
  const W = u1 - u0;
  const Dp = 1.05; // platform depth
  const bar = (a: V3, b: V3, s = 0.035) => m.bar(a, b, s, c);
  for (let f = 0; f < st.floors; f++) {
    const y = gf + 0.33 + f * st.fh + 0.55;
    // platform: slats along the facade and a perimeter frame
    for (let k = 0; k <= 7; k++) {
      const d = 0.05 + (k / 7) * (Dp - 0.05);
      bar(P(e, u0, y, d), P(e, u1, y, d), 0.03);
    }
    bar(P(e, u0, y, 0.02), P(e, u0, y, Dp), 0.05);
    bar(P(e, u1, y, 0.02), P(e, u1, y, Dp), 0.05);
    // brackets to the wall
    bar(P(e, u0 + 0.1, y - 0.7, 0.01), P(e, u0 + 0.1, y, Dp * 0.9), 0.04);
    bar(P(e, u1 - 0.1, y - 0.7, 0.01), P(e, u1 - 0.1, y, Dp * 0.9), 0.04);
    // railing: top and mid rails, balusters every 0.13 m on the three open sides
    const yr = y + 0.95;
    for (const yy of [yr, y + 0.12]) {
      bar(P(e, u0, yy, Dp), P(e, u1, yy, Dp), yy === yr ? 0.04 : 0.025);
      bar(P(e, u0, yy, 0.02), P(e, u0, yy, Dp), 0.025);
      bar(P(e, u1, yy, 0.02), P(e, u1, yy, Dp), 0.025);
    }
    for (let u = u0; u <= u1 + 1e-3; u += 0.13) bar(P(e, u, y, Dp), P(e, u, yr, Dp), 0.016);
    for (let d = 0.15; d < Dp; d += 0.13) {
      bar(P(e, u0, y, d), P(e, u0, yr, d), 0.016);
      bar(P(e, u1, y, d), P(e, u1, yr, d), 0.016);
    }
    // stair to the platform above, alternating direction
    if (f < st.floors - 1) {
      const yN = y + st.fh;
      const left = f % 2 === 0;
      const sa = left ? u0 + 0.35 : u1 - 0.35,
        sb = left ? u0 + 0.35 + W * 0.55 : u1 - 0.35 - W * 0.55;
      for (const d of [0.32, 0.85]) bar(P(e, sa, y, d), P(e, sb, yN, d), 0.04);
      const steps = Math.round((yN - y) / 0.22);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const u = sa + (sb - sa) * t,
          yy = y + (yN - y) * t;
        bar(P(e, u, yy, 0.32), P(e, u, yy, 0.85), 0.03);
      }
      // stair handrail
      bar(P(e, sa, y + 0.9, 0.88), P(e, sb, yN + 0.9, 0.88), 0.02);
    }
    // counterweighted drop ladder under the lowest platform
    if (f === 0) {
      const ul = u1 - 0.6;
      const yb = y - 2.4;
      bar(P(e, ul - 0.22, yb, Dp - 0.1), P(e, ul - 0.22, y + 0.9, Dp - 0.1), 0.03);
      bar(P(e, ul + 0.22, yb, Dp - 0.1), P(e, ul + 0.22, y + 0.9, Dp - 0.1), 0.03);
      for (let yy = yb + 0.15; yy < y + 0.9; yy += 0.3) bar(P(e, ul - 0.22, yy, Dp - 0.1), P(e, ul + 0.22, yy, Dp - 0.1), 0.022);
    }
  }
  // roof gooseneck ladder
  const yl = gf + 0.33 + (st.floors - 1) * st.fh + 0.55;
  if (yTop - yl > 1) {
    const ul = (u0 + u1) / 2;
    bar(P(e, ul - 0.22, yl, 0.4), P(e, ul - 0.22, yTop + 0.9, 0.4), 0.03);
    bar(P(e, ul + 0.22, yl, 0.4), P(e, ul + 0.22, yTop + 0.9, 0.4), 0.03);
    for (let yy = yl + 0.3; yy < yTop + 0.6; yy += 0.3) bar(P(e, ul - 0.22, yy, 0.4), P(e, ul + 0.22, yy, 0.4), 0.022);
  }
}

// ---------------------------------------------------------------- storefronts
function storefronts(B: (k: string, ex?: any) => MeshBuilder, e: Edge, st: Style, b: Building, lights: Lights) {
  const r = st.rnd;
  const L = e.L;
  const gf = st.gf;
  const ns = Math.max(1, Math.round(L / 7.2));
  const sw = L / ns;
  const pier = 0.38;
  const wk = st.modern ? 'stone' : 'brick:' + st.brick;
  const wm = B(wk);
  // residential entrance between shops (walk-ups with flats above)
  const entrance = st.floors >= 2 && L > 6 && !st.modern;
  const eu = entrance ? (r() < 0.5 ? 0.3 : L - 1.9) : -10;
  for (let i = 0; i < ns; i++) {
    let u0 = i * sw + pier / 2,
      u1 = (i + 1) * sw - pier / 2;
    // piers between shops
    wall(wm, e, i * sw, u0, 0, gf + 0.33, st.tint);
    if (i === ns - 1) wall(wm, e, u1, L, 0, gf + 0.33, st.tint);
    if (entrance && eu + 1.6 > u0 && eu < u1) {
      if (eu < u0 + 0.5) {
        doorway(B, e, st, u0, u0 + 1.5, b);
        u0 += 1.5 + 0.25;
        wall(wm, e, u0 - 0.25, u0, 0, gf + 0.33, st.tint);
      } else {
        doorway(B, e, st, u1 - 1.5, u1, b);
        u1 -= 1.5 + 0.25;
        wall(wm, e, u1, u1 + 0.25, 0, gf + 0.33, st.tint);
      }
    }
    const w = u1 - u0;
    if (w < 1.2) {
      wall(wm, e, u0, u1, 0, gf + 0.33, st.tint);
      continue;
    }
    const uc = (u0 + u1) / 2;
    // Bodega-family anchor: the north-side shops near the slice spawn follow a curated sign order
    // (BODEGA first) so the default camera framing matches the approved reference composition.
    const anchor = e.az < -8 && e.ax > -10 && e.ax < 70;
    const ORDER = [14, 0, 13, 11, 4, 8]; // BODEGA, DELI & GROCERY, GOURMET DELI, JUICE BAR, BARBERSHOP, CHECK CASHING
    const si = anchor ? ORDER[i % ORDER.length] : Math.floor(r() * SIGNS.length);
    const sg = SIGNS[si];
    const closed = r() < 0.16;
    const signY0 = gf - 1.05,
      signY1 = gf - 0.15;
    // sign band wall behind the box sign, gate housing above the glass
    wall(wm, e, u0, u1, signY1, gf + 0.33, st.tint);
    fbox(B('metal'), e, uc, w, gf - 1.38, 0.33, -0.02, 0.16, lin(0x3a3b3d));
    // box sign
    const s = B('sign');
    const [a0, v0, a1, v1] = signUV(si);
    const sd = 0.2;
    s.quad(P(e, u0, signY0, sd), P(e, u1, signY0, sd), P(e, u1, signY1, sd), P(e, u0, signY1, sd), N3(e), [a0, v0, a1, v0, a1, v1, a0, v1], closed ? [0.35, 0.35, 0.35] : [1, 1, 1]);
    fbox(B('metal'), e, uc, w + 0.04, signY0 - 0.03, signY1 - signY0 + 0.06, -0.02, sd - 0.005, lin(0x202020), 'k');
    // bulkhead and glass (or a closed roll-down gate)
    const yb = 0.45,
      yg = gf - 1.38;
    fbox(B('metal'), e, uc, w, 0, yb, -0.2, 0.02, closed ? lin(0x55585c) : lin(0x2c2d30));
    if (closed) {
      const g = B('gate');
      const ss = e.s0;
      g.quad(P(e, u0, 0, 0.03), P(e, u1, 0, 0.03), P(e, u1, yg, 0.03), P(e, u0, yg, 0.03), N3(e), [ss + u0, 0, ss + u1, 0, ss + u1, yg, ss + u0, yg], mix3([1, 1, 1], lin(0x8a8f96), r()));
    } else {
      // recessed door at one side, display glass elsewhere
      const dw = 1.05;
      const dl = r() < 0.5;
      const du0 = dl ? u0 : u1 - dw,
        du1 = dl ? u0 + dw : u1;
      opening(B, e, st, wk, dl ? du1 + 0.06 : u0, dl ? u1 : du0 - 0.06, yb, yg, 0.16, { shop: true, lit: 1, seed: hashf(b.id, i, 99), sash: 0 });
      opening(B, e, st, wk, du0, du1, 0.02, yg, 0.4, { shop: true, lit: 1, seed: hashf(b.id, i, 77), sash: 0 });
      fbox(B('frame'), e, dl ? du1 + 0.03 : du0 - 0.03, 0.08, 0, yg, -0.18, 0.02, lin(0x8f9399));
      // neon OPEN sign in the window
      if (r() < 0.55) {
        const ux = dl ? u1 - 0.9 : u0 + 0.9;
        const n = B('neon');
        const yy = yb + 1.25;
        n.quad(P(e, ux - 0.38, yy, -0.1), P(e, ux + 0.38, yy, -0.1), P(e, ux + 0.38, yy + 0.38, -0.1), P(e, ux - 0.38, yy + 0.38, -0.1), N3(e), [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]);
      }
      // the shop's light falls on the sidewalk (used by the ground light map and the dynamic light pool)
      const lp = P(e, uc, 1.6, 1.0);
      lights.push({ x: lp[0], y: lp[1], z: lp[2], c: sg.kind === 'pharmacy' || sg.kind === 'phone' ? [1, 1, 1.05] : [1, 0.78, 0.55], i: 1.35, r: 6.2, kind: 'shop' });
    }
    // fabric awning on some shops
    if (!closed && r() < 0.35) {
      const a = B('awning');
      const ya = signY0 - 0.02;
      const out = 1.15,
        drop = 0.42;
      const ac = mix3(lin(parseInt(sg.bg.slice(1), 16)), [0.05, 0.05, 0.05], 0.25);
      a.quad(P(e, u0, ya, 0.05), P(e, u1, ya, 0.05), P(e, u1, ya - drop, out), P(e, u0, ya - drop, out), norm2(e, 0.34), [0, 0, w, 0, w, 1.2, 0, 1.2], ac);
      a.quad(P(e, u0, ya - drop, out), P(e, u1, ya - drop, out), P(e, u1, ya - drop - 0.28, out), P(e, u0, ya - drop - 0.28, out), N3(e), [0, 0, w, 0, w, 0.3, 0, 0.3], scale3(ac, 0.9));
    }
  }
}
function norm2(e: Edge, upK: number): V3 {
  const l = Math.hypot(1, upK);
  return [e.nx / l, upK / l, e.nz / l];
}

function doorway(B: (k: string, ex?: any) => MeshBuilder, e: Edge, st: Style, u0: number, u1: number, b: Building) {
  const gf = st.gf;
  const wk = st.modern ? 'stone' : 'brick:' + st.brick;
  const w = u1 - u0;
  const uc = (u0 + u1) / 2;
  // stone surround, transom, glazed metal door
  fbox(B('stone'), e, u0 + 0.12, 0.24, 0, gf - 0.4, -0.02, 0.1, st.stone);
  fbox(B('stone'), e, u1 - 0.12, 0.24, 0, gf - 0.4, -0.02, 0.1, st.stone);
  fbox(B('stone'), e, uc, w + 0.2, gf - 0.4, 0.4, -0.02, 0.14, st.stone);
  wall(B(wk), e, u0 + 0.24, u1 - 0.24, gf - 0.4, gf + 0.33, st.tint);
  opening(B, e, st, wk, u0 + 0.24, u1 - 0.24, 0.15, gf - 0.4, 0.35, { seed: hashf(b.id, 5, 5), lit: 1, cover: 0, sash: 0.78 });
  fbox(B('stone'), e, uc, w, 0, 0.15, -0.35, 0.3, st.stone);
}

// ---------------------------------------------------------------- shader facade (non-hero walls)
function flatWall(B: (k: string, ex?: any) => MeshBuilder, e: Edge, st: Style, y0: number, y1: number, front: boolean) {
  const key = st.modern ? 'flat:stone' : 'flat:' + st.brick;
  const m = B(key, { aFac: 4 });
  const s = e.s0;
  // aFac = (floor height, bay width, ground floor height, seed); bay width 0 = blank wall (party walls)
  const bay = y0 > 0 ? 0 : front ? (st.old ? 2.15 : 2.6) : -(st.old ? 3.0 : 3.2);
  const ex = { aFac: [st.fh, bay, st.gf + 0.33, (hashf(e.ax, e.az, y0) % 1000) / 1000] };
  m.quad(P(e, 0, y0, 0), P(e, e.L, y0, 0), P(e, e.L, y1, 0), P(e, 0, y1, 0), N3(e), [s, y0, s + e.L, y0, s + e.L, y1, s, y1], st.tint, ex);
  // coping on top
  if (y0 === 0) fbox(B('stone'), e, e.L / 2, e.L + 0.04, y1 - 0.12, 0.16, -0.04, 0.05, st.stone, 'b');
}

/** Brick/stone material whose windows are drawn per pixel from aFac and the metric UVs. */
function flatFacadeMaterial(m: T.MeshStandardMaterial) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, FLAT_U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFac; varying vec4 vFac; varying vec2 vMUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFac = aFac; vMUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vFac; varying vec2 vMUv; uniform float uNightF;
        `,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Use broad, continuous room tones. The former shelf/product ray detail and per-room hash aliasing were the
        // source of white stipple on wide storefront rows in software and mobile renderers.
        float winMask = 0.0; vec3 winCol = vec3(0.0);
        float bayW = abs(vFac.y), hasBays = step(0.1, vFac.y);
        float fy = (vMUv.y - vFac.z) / max(vFac.x, 0.1), fx = vMUv.x / max(bayW, 0.1);
        vec2 f = fract(vec2(fx, fy));
        // Once a floor/bay cell is smaller than a pixel, fade the repeating window treatment into a stable,
        // low-frequency facade tone instead of letting the pattern shimmer.
        float cellFoot = max(fwidth(fx), fwidth(fy));
        float cellDetail = 1.0 - smoothstep(0.6, 1.8, cellFoot);
        float upper = hasBays * step(vFac.z, vMUv.y);
        float inside = upper * smoothstep(0.0, 0.035, 0.22 - abs(f.x - 0.5)) * smoothstep(0.0, 0.04, f.y - 0.22) * smoothstep(0.0, 0.04, 0.84 - f.y) * cellDetail;
        float frame = upper * (1.0 - smoothstep(0.0, 0.035, 0.22 - abs(f.x - 0.5))) * smoothstep(0.0, 0.04, f.y - 0.18) * smoothstep(0.0, 0.04, 0.88 - f.y) * cellDetail;
        float broadLit = 0.46 + 0.08 * sin(vFac.w * 23.0 + vMUv.y * 0.17 + vMUv.x * 0.013);
        float lit = broadLit * uNightF;
        float warmTone = 0.5 + 0.2 * sin(vFac.w * 17.0 + vMUv.y * 0.11);
        float coolTone = 0.5 + 0.2 * sin(vFac.w * 13.0 + vMUv.x * 0.07);
        vec3 warm = mix(vec3(0.65, 0.24, 0.07), vec3(1.0, 0.58, 0.22), warmTone);
        vec3 cool = mix(vec3(0.08, 0.18, 0.24), vec3(0.24, 0.42, 0.5), coolTone);
        vec3 room = mix(vec3(0.012, 0.02, 0.032), warm, lit) * (0.7 + 0.3 * smoothstep(0.2, 0.9, f.y));
        room = mix(room, cool, 0.06 * lit);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.028, 0.035, 0.05), inside);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.27, 0.25), frame * 0.65);
        winMask = inside; winCol = room;
        // Readable signs belong to the authored storefront meshes; shader-only walls stop at the broad window grid.
        diffuseColor.rgb *= 0.78 + 0.22 * smoothstep(0.0, 2.2, vMUv.y);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.52, winMask);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += winCol * winMask * 0.42;',
      );
  };
  m.customProgramCacheKey = () => 'flatfacade';
  return m;
}

// ---------------------------------------------------------------- roofs and water tanks
function roof(B: (k: string, ex?: any) => MeshBuilder, b: Building, st: Style, area: number) {
  const m = B('roof');
  const outer = toV2(b.r[0]);
  const holes = b.r.slice(1).map(toV2);
  const tris = T.ShapeUtils.triangulateShape(outer, holes);
  const pts = outer.concat(...holes);
  const y = b.h;
  const c: V3 = [0.9, 0.9, 0.9];
  for (const t of tris) {
    const a = pts[t[0]],
      bb = pts[t[1]],
      cc = pts[t[2]];
    // keep the triangle facing up
    const cr = (bb.x - a.x) * (cc.y - a.y) - (bb.y - a.y) * (cc.x - a.x);
    const p0: V3 = [a.x, y, a.y],
      p1: V3 = [bb.x, y, bb.y],
      p2: V3 = [cc.x, y, cc.y];
    if (cr < 0) m.tri(p0, p1, p2, [0, 1, 0], [a.x, a.y, bb.x, bb.y, cc.x, cc.y], c);
    else m.tri(p0, p2, p1, [0, 1, 0], [a.x, a.y, cc.x, cc.y, bb.x, bb.y], c);
  }
  // wooden water tank on steel legs (pre-war buildings of six storeys and more)
  if (st.old && b.h > 19 && area > 220 && st.rnd() < 0.55) {
    let cx = 0,
      cz = 0;
    for (const p of outer) {
      cx += p.x;
      cz += p.y;
    }
    cx /= outer.length;
    cz /= outer.length;
    waterTank(B, cx, b.h, cz, 2 + st.rnd() * 0.8, 3.6 + st.rnd() * 1.2, st.rnd());
  }
}
function toV2(r: number[]) {
  const out: T.Vector2[] = [];
  for (let i = 0; i < r.length; i += 2) out.push(new T.Vector2(r[i], r[i + 1]));
  return out;
}
function waterTank(B: (k: string, ex?: any) => MeshBuilder, x: number, y: number, z: number, rad: number, h: number, seed: number) {
  const iron = B('iron'),
    wood = B('wood');
  const legH = 3.2;
  const dark = lin(0x1c1c1e);
  for (const [a, b] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    iron.bar([x + a * rad * 0.7, y, z + b * rad * 0.7], [x + a * rad * 0.7, y + legH, z + b * rad * 0.7], 0.14, dark);
  iron.bar([x - rad * 0.7, y + legH * 0.5, z - rad * 0.7], [x + rad * 0.7, y + legH * 0.5, z + rad * 0.7], 0.06, dark);
  iron.bar([x + rad * 0.7, y + legH * 0.5, z - rad * 0.7], [x - rad * 0.7, y + legH * 0.5, z + rad * 0.7], 0.06, dark);
  const seg = 18;
  const woodC = mix3(lin(0x6b5847), lin(0x857565), seed);
  const y0 = y + legH,
    y1 = y0 + h;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2,
      a1 = ((i + 1) / seg) * Math.PI * 2;
    const p = (a: number, yy: number, rr = rad): V3 => [x + Math.cos(a) * rr, yy, z + Math.sin(a) * rr];
    const am = (a0 + a1) / 2;
    const nrm: V3 = [Math.cos(am), 0, Math.sin(am)];
    const sh = 0.85 + 0.15 * Math.sin(i * 12.9898 + seed * 40);
    wood.quad(p(a1, y0), p(a0, y0), p(a0, y1), p(a1, y1), nrm, [a1 * rad, y0, a0 * rad, y0, a0 * rad, y1, a1 * rad, y1], scale3(woodC, sh));
    // conical roof
    const apex: V3 = [x, y1 + rad * 0.55, z];
    wood.tri(p(a1, y1, rad + 0.12), p(a0, y1, rad + 0.12), apex, [Math.cos(am) * 0.5, 0.85, Math.sin(am) * 0.5], [0, 0, 1, 0, 0.5, 1], scale3(woodC, 0.7));
    // steel hoops
    for (const k of [0.15, 0.4, 0.65, 0.9]) {
      const yy = y0 + h * k;
      iron.quad(p(a1, yy, rad + 0.02), p(a0, yy, rad + 0.02), p(a0, yy + 0.05, rad + 0.02), p(a1, yy + 0.05, rad + 0.02), nrm, [0, 0, 1, 0, 1, 1, 0, 1], dark);
    }
  }
}

function hashf(a: number, b: number, c: number) {
  let h = Math.imul((a * 73856093) ^ (b * 19349663) ^ (c * 83492791), 2654435761) >>> 0;
  h ^= h >>> 13;
  return (h % 100000) / 100 + 1;
}
export type { Edge, Style, Poly };
