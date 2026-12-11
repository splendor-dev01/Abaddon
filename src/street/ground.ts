// Ground of the slice from the NYC Planimetric Database: roadbed (asphalt), sidewalks and medians raised to curb
// height with granite curb faces, block interiors behind the property line, and W 125th St's markings (double
// yellow centre line, red bus lanes, lane lines, high-visibility crosswalks, stop bars). Markings follow NYC DOT's
// Street Design Manual conventions; their exact positions here are laid out from the roadbed, not surveyed.
import * as T from 'three';
import { Grid, Poly, StreetData, inPoly, ringBounds } from './data';
import { MeshBuilder, V3, lin } from './mesh';
import { heightTex, pbr, canvasTex } from './materials';
import { LAYER_GROUND } from './reflect';
import { wetGround } from './wet';

export const CURB = 0.16; // 6-7 in curb reveal

/** Ground height (sidewalk, median, lot = curb height; roadbed = 0). */
export class GroundIndex {
  grid = new Grid<Poly>(12);
  road = new Grid<Poly>(12);
  constructor(data: StreetData) {
    for (const p of [...data.sidewalk, ...data.median]) {
      const b = ringBounds(p[0]);
      this.grid.addBox(b.x0, b.z0, b.x1, b.z1, p);
    }
    for (const p of data.roadbed) {
      const b = ringBounds(p[0]);
      this.road.addBox(b.x0, b.z0, b.x1, b.z1, p);
    }
  }
  isRoad(x: number, z: number) {
    for (const p of this.road.at(x, z)) if (inPoly(x, z, p)) return true;
    return false;
  }
  isRaised(x: number, z: number) {
    for (const p of this.grid.at(x, z)) if (inPoly(x, z, p)) return true;
    return false;
  }
  height(x: number, z: number) {
    return this.isRoad(x, z) && !this.isRaised(x, z) ? 0 : CURB;
  }
}

function toV2(r: number[]) {
  const out: T.Vector2[] = [];
  for (let i = 0; i < r.length; i += 2) out.push(new T.Vector2(r[i], r[i + 1]));
  return out;
}
/** Triangulated polygon (with holes) at height y, facing up, metric UVs = world x/z. */
function cap(m: MeshBuilder, p: Poly, y: number, c: V3) {
  const outer = toV2(p[0]);
  const holes = p.slice(1).map(toV2);
  const pts = outer.concat(...holes);
  for (const t of T.ShapeUtils.triangulateShape(outer, holes)) {
    const a = pts[t[0]],
      b = pts[t[1]],
      d = pts[t[2]];
    const cr = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
    const A: V3 = [a.x, y, a.y],
      Bv: V3 = [b.x, y, b.y],
      D: V3 = [d.x, y, d.y];
    if (cr < 0) m.tri(A, Bv, D, [0, 1, 0], [a.x, a.y, b.x, b.y, d.x, d.y], c);
    else m.tri(A, D, Bv, [0, 1, 0], [a.x, a.y, d.x, d.y, b.x, b.y], c);
  }
}
/** Vertical curb faces along a ring, facing away from the polygon. */
function curbFaces(m: MeshBuilder, ring: number[], inside: (x: number, z: number) => boolean, c: V3) {
  const n = ring.length / 2;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const ax = ring[2 * i],
      az = ring[2 * i + 1],
      bx = ring[2 * ((i + 1) % n)],
      bz = ring[2 * ((i + 1) % n) + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-3) continue;
    let nx = (bz - az) / L,
      nz = -(bx - ax) / L;
    if (inside((ax + bx) / 2 + nx * 0.05, (az + bz) / 2 + nz * 0.05)) {
      nx = -nx;
      nz = -nz;
    }
    // order the quad so it faces (nx, nz): u along t = (nz, -nx)
    const fwd = (bx - ax) * nz + (bz - az) * -nx > 0;
    const [px, pz, qx, qz] = fwd ? [ax, az, bx, bz] : [bx, bz, ax, az];
    m.quad([px, -0.02, pz], [qx, -0.02, qz], [qx, CURB, qz], [px, CURB, pz], [nx, 0, nz], [s, 0, s + L, 0, s + L, CURB + 0.02, s, CURB + 0.02], c);
    s += L;
  }
}

/** game: false for the game, which has its own land and water under the district and no W 125th St markings */
export function buildGround(data: StreetData, slice = true) {
  const group = new T.Group();
  group.name = 'ground';
  const road = new MeshBuilder(),
    walk = new MeshBuilder(),
    curb = new MeshBuilder(),
    lot = new MeshBuilder();
  const W: V3 = [1, 1, 1];
  for (const p of data.roadbed) cap(road, p, 0, W);
  for (const p of data.sidewalk) {
    cap(walk, [p[0], ...p.slice(1)], CURB, W);
    curbFaces(curb, p[0], (x, z) => inPoly(x, z, p), W);
    for (const h of p.slice(1)) cap(lot, [h], CURB - 0.005, W);
  }
  for (const p of data.median) {
    cap(walk, p, CURB, [0.92, 0.92, 0.9]);
    curbFaces(curb, p[0], (x, z) => inPoly(x, z, p), W);
  }
  // under everything: asphalt to the edge of the data window, so gaps between polygons never show the void
  const [x0, x1, z0, z1] = data.meta.window;
  if (slice) road.quad([x0, -0.03, z1], [x1, -0.03, z1], [x1, -0.03, z0], [x0, -0.03, z0], [0, 1, 0], [x0, z1, x1, z1, x1, z0, x0, z0], [0.8, 0.8, 0.8]);

  const asphalt = wetGround(pbr('asphalt_02', { normal: 0.9 }), { height: heightTex('asphalt_02'), heightSize: 3, puddle: 0.6, film: 0.62, darken: 0.32 });
  const sidewalk = wetGround(pbr('concrete_pavement', { normal: 0.7, color: 0x86837c }), {
    height: heightTex('concrete_pavement'),
    heightSize: 1.8,
    puddle: 0.5,
    film: 0.62,
    joints: 1,
    darken: 0.38,
  });
  const curbMat = wetGround(pbr('granite_tile_02', { normal: 0.6, color: 0x93908a }), { film: 0.25, darken: 0.45 });
  const lotMat = pbr('dirty_concrete', { color: 0x8a867e });
  for (const [b, m, name] of [
    [road, asphalt, 'road'],
    [walk, sidewalk, 'sidewalk'],
    [curb, curbMat, 'curb'],
    [lot, lotMat, 'lot'],
  ] as const) {
    const mesh = new T.Mesh(b.build(), m);
    mesh.name = 'ground:' + name;
    mesh.receiveShadow = true;
    mesh.layers.set(LAYER_GROUND);
    group.add(mesh);
  }
  if (slice) group.add(markings(data));
  return group;
}

// ---------------------------------------------------------------- W 125th St markings
function markings(data: StreetData) {
  const idx = new GroundIndex(data);
  const paint = new MeshBuilder(),
    red = new MeshBuilder(),
    legend = new MeshBuilder(),
    yellow = new MeshBuilder();
  const Y = 0.006;
  const strip = (m: MeshBuilder, xa: number, xb: number, za: number, zb: number, c: V3 = [1, 1, 1]) =>
    m.quad([xa, Y, zb], [xb, Y, zb], [xb, Y, za], [xa, Y, za], [0, 1, 0], [xa, zb, xb, zb, xb, za, xa, za], c);
  // curb lines of W 125th St sampled along x: the roadbed span through z = -0.5 bounded by sidewalk
  const span = (x: number): [number, number] | null => {
    if (!idx.isRoad(x, -0.5)) return null;
    let zn = -0.5,
      zs = -0.5;
    while (zn > -16 && idx.isRoad(x, zn - 0.1) && !idx.isRaised(x, zn - 0.1)) zn -= 0.1;
    while (zs < 16 && idx.isRoad(x, zs + 0.1) && !idx.isRaised(x, zs + 0.1)) zs += 0.1;
    // inside an intersection the roadbed runs on: report it so markings stop there
    if (zn <= -15.9 || zs >= 15.9) return null;
    return [zn, zs];
  };
  const step = 1;
  const X0 = -175,
    X1 = 330;
  // find intersection gaps
  const segs: [number, number][] = [];
  let start: number | null = null;
  for (let x = X0; x <= X1; x += step) {
    const s = span(x);
    if (s && start === null) start = x;
    if (!s && start !== null) {
      if (x - start > 12) segs.push([start, x - step]);
      start = null;
    }
  }
  if (start !== null) segs.push([start, X1]);
  for (const [sa, sb] of segs) {
    const a = sa + 4.5,
      b = sb - 4.5; // leave room for crosswalks
    if (b - a < 4) continue;
    for (let x = a; x < b; x += step) {
      const s = span(x + step / 2);
      if (!s) continue;
      const [zn, zs] = s;
      const zc = (zn + zs) / 2;
      const xe = Math.min(x + step, b);
      // double yellow centre line
      strip(yellow, x, xe, zc - 0.2, zc - 0.1, lin(0xe8b923));
      strip(yellow, x, xe, zc + 0.1, zc + 0.2, lin(0xe8b923));
      // bus lanes (red) between the parking lane and the travel lane, both directions
      const park = 2.6,
        bus = 3.3;
      strip(red, x, xe, zn + park, zn + park + bus, lin(0x8e3a2c));
      strip(red, x, xe, zs - park - bus, zs - park, lin(0x8e3a2c));
      // bold lane line between bus lane and general lane: dashed 3 m on, 3 m off
      if (Math.floor((x - a) / 3) % 2 === 0) {
        strip(paint, x, xe, zn + park + bus, zn + park + bus + 0.2);
        strip(paint, x, xe, zs - park - bus - 0.2, zs - park - bus);
      }
    }
    // "BUS ONLY" legends every ~70 m
    for (let x = a + 12; x < b - 8; x += 70) {
      const s = span(x);
      if (!s) continue;
      busOnly(legend, x, s[0] + 2.6 + 1.65, true);
      busOnly(legend, x, s[1] - 2.6 - 1.65, false);
    }
  }
  // crosswalks at each end of every segment (high-visibility "ladder" bars 0.6 m wide, 0.6 m apart) and stop bars
  for (const [sa, sb] of segs) {
    for (const [xc, dir] of [
      [sa + 2.2, 1],
      [sb - 2.2, -1],
    ] as const) {
      const s = span(xc) || span(xc + dir * 2);
      if (!s) continue;
      const [zn, zs] = s;
      for (let z = zn + 0.4; z < zs - 0.4; z += 1.2) strip(paint, xc - 1.9, xc + 1.9, z, z + 0.6);
      const xs = xc + dir * 3.0;
      strip(paint, Math.min(xs, xs + dir * 0.6), Math.max(xs, xs + dir * 0.6), dir > 0 ? (zn + zs) / 2 + 0.25 : zn + 2.6, dir > 0 ? zs - 2.6 : (zn + zs) / 2 - 0.25);
    }
  }
  const group = new T.Group();
  const paintMat = wetGround(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2 }), { film: 0.35, darken: 0.85 });
  const redMat = wetGround(new T.MeshStandardMaterial({ color: 0xffffff, map: wornTex(), roughness: 0.6, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1 }), { film: 0.4, darken: 0.7 });
  const legMat = wetGround(new T.MeshStandardMaterial({ color: 0xffffff, map: legendTex(), roughness: 0.6, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3 }), { film: 0.4, darken: 0.7 });
  const yMat = wetGround(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2 }), { film: 0.35, darken: 0.85 });
  for (const [b, m] of [
    [red, redMat],
    [legend, legMat],
    [paint, paintMat],
    [yellow, yMat],
  ] as const) {
    const mesh = new T.Mesh(b.build(), m);
    mesh.receiveShadow = true;
    mesh.layers.set(LAYER_GROUND);
    group.add(mesh);
  }
  return group;
}

// worn red-lane paint (tiles every 6 m) and a separate "BUS ONLY" legend texture
let _worn: T.Texture = null,
  _legend: T.Texture = null;
function wornTex() {
  if (_worn) return _worn;
  _worn = canvasTex(512, 512, (g) => {
    g.fillStyle = '#d9d0ca';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 5000; i++) {
      const v = 150 + Math.random() * 105;
      g.fillStyle = `rgba(${v},${v * 0.95},${v * 0.9},0.5)`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 4, 2 + Math.random() * 4);
    }
  });
  _worn.wrapS = _worn.wrapT = T.RepeatWrapping;
  _worn.repeat.set(1 / 6, 1 / 6);
  return _worn;
}
function legendTex() {
  if (_legend) return _legend;
  _legend = canvasTex(512, 1024, (g) => {
    g.fillStyle = '#8e3a2c';
    g.fillRect(0, 0, 512, 1024);
    g.fillStyle = '#f4f1ea';
    g.font = '900 150px Arial, sans-serif';
    g.textAlign = 'center';
    g.save();
    g.translate(256, 512);
    g.scale(1, 2.2);
    g.fillText('BUS', 0, -40);
    g.fillText('ONLY', 0, 110);
    g.restore();
  });
  return _legend;
}
function busOnly(m: MeshBuilder, x: number, z: number, flip: boolean) {
  // legend read by drivers heading along the lane: text runs along x
  const w = 2.6,
    l = 5.2,
    Y = 0.009;
  const c: V3 = [1, 1, 1];
  const A: V3 = [x - l / 2, Y, z - w / 2],
    Bv: V3 = [x + l / 2, Y, z - w / 2],
    C: V3 = [x + l / 2, Y, z + w / 2],
    D: V3 = [x - l / 2, Y, z + w / 2];
  // texture u across the lane (z), v along it (x); flipped for the opposite direction
  if (flip) m.quad(D, C, Bv, A, [0, 1, 0], [1, 1, 1, 0, 0, 0, 0, 1], c);
  else m.quad(D, C, Bv, A, [0, 1, 0], [0, 0, 0, 1, 1, 1, 1, 0], c);
}
