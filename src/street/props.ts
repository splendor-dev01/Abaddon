// Street furniture of the slice. Trees (species, trunk size) and fire hydrants are at their surveyed positions (2015
// Street Tree Census, DEP hydrants). Lamps, signals, signs, litter baskets and the subway entrance are placed by
// rule along the real curbs. The subway entrance stands where the 125 St station's stairs are (St Nicholas Ave),
// with green globes (green = open entrance, an NYC convention) but no MTA route symbols or logos.
import * as T from 'three';
import { StreetData } from './data';
import { CURB, GroundIndex } from './ground';
import { Lights, HERO } from './facades';
import { MeshBuilder, V3, lin, scale3 } from './mesh';
import { canvasTex, plain } from './materials';
import { buildFurniture } from './furniture';

export type Collider = { x: number; z: number; r: number };

/** Curb lines of W 125th St at x (north curb z, south curb z), or null inside an intersection. */
export function curbSpan(g: GroundIndex, x: number): [number, number] | null {
  if (!g.isRoad(x, -0.5)) return null;
  let zn = -0.5,
    zs = -0.5;
  while (zn > -16 && g.isRoad(x, zn - 0.1) && !g.isRaised(x, zn - 0.1)) zn -= 0.1;
  while (zs < 16 && g.isRoad(x, zs + 0.1) && !g.isRaised(x, zs + 0.1)) zs += 0.1;
  if (zn <= -15.9 || zs >= 15.9) return null;
  return [zn, zs];
}

export function buildProps(data: StreetData, gi: GroundIndex, lights: Lights, colliders: Collider[]) {
  const group = new T.Group();
  group.name = 'props';
  const steel = new MeshBuilder(),
    paint = new MeshBuilder(),
    bark = new MeshBuilder(),
    leaves = new MeshBuilder(),
    glow = new MeshBuilder(),
    signs = new MeshBuilder(),
    banner = new MeshBuilder(),
    wire = new MeshBuilder(),
    soil = new MeshBuilder();
  const occupied: Collider[] = [];
  const free = (x: number, z: number, r: number) => occupied.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + r) ** 2);
  const take = (x: number, z: number, r: number, solid = true) => {
    occupied.push({ x, z, r });
    if (solid) colliders.push({ x, z, r });
  };
  const inHero = (x: number, z: number) => x > HERO.x0 - 20 && x < HERO.x1 + 20 && z > HERO.z0 - 10 && z < HERO.z1 + 10;

  // ---- trees at their census positions
  const leafCards: number[][] = [];
  for (const [x, z, dbh, species] of data.trees) {
    if (!gi.isRaised(x, z)) continue;
    const detail = inHero(x, z);
    tree(bark, leaves, soil, x, z, Math.max(3, dbh), species, detail);
    take(x, z, 0.35);
    occupied.push({ x, z, r: 2.2 });
    leafCards.push([x, z]);
  }
  // ---- hydrants at their DEP positions
  for (const [x, z] of data.hydrants) {
    if (!inHero(x, z)) continue;
    hydrant(paint, x, gi.height(x, z), z, (Math.abs(x * 7 + z * 13) | 0) % 3);
    take(x, z, 0.25);
  }
  // ---- lamps along both curbs of W 125th St, about every 30 m, 0.6 m in from the curb
  let bannerN = 0;
  for (let x = HERO.x0 + 8; x < HERO.x1 - 5; x += 2) {
    const s = curbSpan(gi, x);
    if (!s) continue;
    for (const side of [0, 1]) {
      const z = side === 0 ? s[0] - 0.6 : s[1] + 0.6;
      const key = side === 0 ? 'n' : 's';
      const last = (lampLast as any)[key] as number;
      if (x - last < 30) continue;
      if (!gi.isRaised(x, z) || !free(x, z, 1.2)) continue;
      (lampLast as any)[key] = x;
      const dir = side === 0 ? 1 : -1; // arm reaches over the road
      lamp(steel, glow, x, CURB, z, dir, lights);
      take(x, z, 0.16);
      if (bannerN++ % 3 === 1) bannerOn(banner, x, z, dir);
    }
  }
  lampLast.n = lampLast.s = -1e9;
  // ---- corners: street name signs, signals, litter baskets (at the four corners of each avenue crossing)
  const crossings = findCrossings(gi);
  for (const xc of crossings) {
    for (const side of [0, 1])
      for (const end of [-1, 1]) {
        // corner: first sidewalk point beyond the intersection along the curb
        const z0 = side === 0 ? -12 : 11;
        let x = xc;
        while (Math.abs(x - xc) < 30 && !gi.isRaised(x, z0)) x += end;
        const s = curbSpan(gi, x + end * 3);
        if (!s) continue;
        const z = side === 0 ? s[0] - 0.55 : s[1] + 0.55;
        const px = x + end * 1.2;
        if (!gi.isRaised(px, z)) continue;
        signal(steel, glow, px, CURB, z, side === 0 ? 1 : -1, end, lights);
        take(px, z, 0.15);
        if (end === -1) {
          streetSign(steel, signs, px + end * 1.6, CURB, z, xc);
          take(px + end * 1.6, z, 0.08);
        }
        const bx = px + end * 3.2,
          bz = z + (side === 0 ? -0.9 : 0.9);
        if (gi.isRaised(bx, bz) && free(bx, bz, 0.4)) {
          basket(paint, wire, bx, CURB, bz);
          take(bx, bz, 0.32);
        }
      }
  }
  // ---- subway entrance on the north sidewalk just east of St Nicholas Ave
  const sx = crossings.find((c) => Math.abs(c) < 20) ?? 0;
  subway(steel, paint, glow, signs, gi, sx, lights, colliders);
  // ---- P1 furniture: manholes, cellar doors, sidewalk shed, bus stop sign, pay stations (furniture.ts)
  group.add(buildFurniture(gi, crossings, { free, take }, lights, colliders));

  // materials
  const barkTex = barkTexture();
  const mats: [MeshBuilder, T.Material, string][] = [
    [steel, plain(0.45, 0.75), 'steel'],
    [paint, plain(0.5, 0.3), 'paint'],
    [bark, new T.MeshStandardMaterial({ map: barkTex, roughness: 0.95, vertexColors: true }), 'bark'],
    [leaves, leafMaterial(), 'leaves'],
    [glow, glowMaterial(), 'glow'],
    [signs, new T.MeshStandardMaterial({ map: signTexture(), roughness: 0.4, metalness: 0.1, vertexColors: true }), 'signs'],
    [banner, new T.MeshStandardMaterial({ map: bannerTexture(), roughness: 0.75, side: T.DoubleSide, vertexColors: true }), 'banner'],
    [soil, new T.MeshStandardMaterial({ color: 0x241c16, roughness: 1, vertexColors: true }), 'soil'],
    [wire, wireMaterial(), 'wire'],
  ];
  for (const [b, m, name] of mats) {
    if (!b.count) continue;
    const mesh = new T.Mesh(b.build(), m);
    mesh.name = 'props:' + name;
    mesh.castShadow = name !== 'glow' && name !== 'soil';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
const lampLast = { n: -1e9, s: -1e9 };

/**
 * Street furniture for a game district (src/world/district.ts): the same pieces as the slice, placed along the real
 * curb lines in any orientation instead of along one east-west street. Trees and hydrants are at their surveyed
 * positions; lamps stand every ~30 m, 0.6 m in from the curb, arm over the road; a litter basket every ~70 m.
 */
// one set of materials for every block the game streams in
let CURB_MATS: Record<string, T.Material> | null = null;
/** Street lamp heads in the game's blocks: lit lenses at night, a pale unlit lens by day (0..1). */
export function setCurbLamps(on: number) {
  if (CURB_MATS) (CURB_MATS.glow as T.MeshBasicMaterial).color.setScalar(0.16 + 0.84 * on);
}

export function buildCurbProps(data: StreetData, gi: GroundIndex, lights: Lights) {
  const group = new T.Group();
  group.name = 'props';
  const steel = new MeshBuilder(),
    paint = new MeshBuilder(),
    bark = new MeshBuilder(),
    leaves = new MeshBuilder(),
    glow = new MeshBuilder(),
    soil = new MeshBuilder(),
    wire = new MeshBuilder();
  const occ: Collider[] = [];
  // the solid part of each prop (trunk, post, hydrant body): world/posts.ts
  const posts: Collider[] = [];
  group.userData.posts = posts;
  const free = (x: number, z: number, r: number) => occ.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + r) ** 2);
  for (const [x, z, dbh, species] of data.trees) {
    if (!gi.isRaised(x, z)) continue;
    tree(bark, leaves, soil, x, z, Math.max(3, dbh), species, true);
    occ.push({ x, z, r: 2.0 });
    posts.push({ x, z, r: 0.25 });
  }
  for (const [x, z] of data.hydrants) {
    hydrant(paint, x, gi.height(x, z), z, (Math.abs(x * 7 + z * 13) | 0) % 3);
    occ.push({ x, z, r: 0.4 });
    posts.push({ x, z, r: 0.24 });
  }
  let nb = 0;
  for (const c of data.curbs) {
    let carry = 12;
    for (let i = 2; i < c.length; i += 2) {
      const ax = c[i - 2],
        az = c[i - 1],
        bx = c[i],
        bz = c[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 1e-3) continue;
      const tx = (bx - ax) / L,
        tz = (bz - az) / L;
      for (let d = carry; d < L; d += 30) {
        const px = ax + tx * d,
          pz = az + tz * d;
        // which side of the curb line is the sidewalk
        let nx = -tz,
          nz = tx;
        if (!gi.isRaised(px + nx * 0.6, pz + nz * 0.6)) {
          nx = -nx;
          nz = -nz;
        }
        const lx = px + nx * 0.6,
          lz = pz + nz * 0.6;
        if (!gi.isRaised(lx, lz) || !gi.isRoad(px - nx * 1.5, pz - nz * 1.5) || !free(lx, lz, 1.5)) continue;
        lampDir(steel, glow, lx, CURB, lz, -nx, -nz, lights);
        occ.push({ x: lx, z: lz, r: 0.3 });
        posts.push({ x: lx, z: lz, r: 0.18 });
        if (nb++ % 2 === 1) {
          const bx2 = lx + tx * 3.5 + nx * 0.3,
            bz2 = lz + tz * 3.5 + nz * 0.3;
          if (gi.isRaised(bx2, bz2) && free(bx2, bz2, 0.4)) {
            basket(paint, wire, bx2, CURB, bz2);
            occ.push({ x: bx2, z: bz2, r: 0.35 });
            posts.push({ x: bx2, z: bz2, r: 0.3 });
          }
        }
      }
      carry = Math.max(0, carry - L);
      carry = ((carry % 30) + 30) % 30;
    }
  }
  const M = (CURB_MATS ||= {
    steel: plain(0.45, 0.75),
    paint: plain(0.5, 0.3),
    bark: new T.MeshStandardMaterial({ map: barkTexture(), roughness: 0.95, vertexColors: true }),
    leaves: leafMaterial(),
    glow: glowMaterial(),
    soil: new T.MeshStandardMaterial({ color: 0x241c16, roughness: 1, vertexColors: true }),
    wire: wireMaterial(),
  });
  const mats: [MeshBuilder, T.Material, string][] = [
    [steel, M.steel, 'steel'],
    [paint, M.paint, 'paint'],
    [bark, M.bark, 'bark'],
    [leaves, M.leaves, 'leaves'],
    [glow, M.glow, 'glow'],
    [soil, M.soil, 'soil'],
    [wire, M.wire, 'wire'],
  ];
  for (const [b, m, name] of mats) {
    if (!b.count) continue;
    const mesh = new T.Mesh(b.build(), m);
    mesh.name = 'props:' + name;
    mesh.castShadow = name !== 'glow' && name !== 'soil';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Lamp with its arm along any horizontal direction (dx, dz). */
function lampDir(steel: MeshBuilder, glow: MeshBuilder, x: number, y: number, z: number, dx: number, dz: number, lights: Lights) {
  const H = 8.6;
  cyl(steel, x, y, z, 0.13, 0.075, H, 8, GREY, false);
  cyl(steel, x, y, z, 0.2, 0.17, 0.5, 8, GREY);
  const ax = x + dx * 2.4,
    az = z + dz * 2.4;
  steel.bar([x, y + H - 0.1, z], [x + dx * 0.6, y + H + 0.35, z + dz * 0.6], 0.09, GREY);
  steel.bar([x + dx * 0.6, y + H + 0.35, z + dz * 0.6], [ax, y + H + 0.45, az], 0.08, GREY);
  const hx = ax + dx * 0.3,
    hz = az + dz * 0.3;
  steel.box([hx, y + H + 0.25, hz], [dz, 0, -dx], [dx, 0, dz], 0.42, 0.22, 0.85, GREY);
  const px = dz * 0.17,
    pz = -dx * 0.17;
  glow.quad([ax - px, y + H + 0.245, az - pz], [ax + px, y + H + 0.245, az + pz], [ax + px + dx * 0.6, y + H + 0.245, az + pz + dz * 0.6], [ax - px + dx * 0.6, y + H + 0.245, az - pz + dz * 0.6], [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1], scale3(lin(0xffd9a8), 14));
  lights.push({ x: hx, y: y + H, z: hz, c: lin(0xffd2a0).map((v) => Math.min(1, v * 1.1)) as V3, i: 1, r: 11, kind: 'lamp' });
}

function findCrossings(gi: GroundIndex) {
  const xs: number[] = [];
  let inX = false,
    a = 0;
  for (let x = HERO.x0; x < HERO.x1; x += 1) {
    const s = curbSpan(gi, x);
    if (!s && !inX) {
      inX = true;
      a = x;
    }
    if (s && inX) {
      inX = false;
      if (x - a > 6) xs.push((a + x) / 2);
    }
  }
  return xs;
}

// ---------------------------------------------------------------- pieces
const GREY = lin(0x5d6166),
  BLACK = lin(0x16171a),
  NYC_GREEN = lin(0x1f4d3a);

function cyl(m: MeshBuilder, x: number, y: number, z: number, r0: number, r1: number, h: number, seg: number, c: V3, cap = true) {
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2,
      a1 = ((i + 1) / seg) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    const n: V3 = [Math.cos(am), (r0 - r1) / h, Math.sin(am)];
    m.quad([x + Math.cos(a1) * r0, y, z + Math.sin(a1) * r0], [x + Math.cos(a0) * r0, y, z + Math.sin(a0) * r0], [x + Math.cos(a0) * r1, y + h, z + Math.sin(a0) * r1], [x + Math.cos(a1) * r1, y + h, z + Math.sin(a1) * r1], n, [a1 * r0, 0, a0 * r0, 0, a0 * r1, h, a1 * r1, h], c);
    if (cap && r1 > 0) m.tri([x + Math.cos(a1) * r1, y + h, z + Math.sin(a1) * r1], [x + Math.cos(a0) * r1, y + h, z + Math.sin(a0) * r1], [x, y + h, z], [0, 1, 0], [0, 0, 1, 0, 0.5, 1], c);
  }
}
function sphere(m: MeshBuilder, x: number, y: number, z: number, r: number, c: V3, seg = 12) {
  for (let i = 0; i < seg; i++)
    for (let j = 0; j < seg / 2; j++) {
      const a0 = (i / seg) * Math.PI * 2,
        a1 = ((i + 1) / seg) * Math.PI * 2;
      const b0 = (j / (seg / 2)) * Math.PI - Math.PI / 2,
        b1 = ((j + 1) / (seg / 2)) * Math.PI - Math.PI / 2;
      const P = (a: number, b: number): V3 => [x + Math.cos(a) * Math.cos(b) * r, y + Math.sin(b) * r, z + Math.sin(a) * Math.cos(b) * r];
      const N = (a: number, b: number): V3 => [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
      m.quad(P(a1, b0), P(a0, b0), P(a0, b1), P(a1, b1), N((a0 + a1) / 2, (b0 + b1) / 2), [0, 0, 1, 0, 1, 1, 0, 1], c);
    }
}

function lamp(steel: MeshBuilder, glow: MeshBuilder, x: number, y: number, z: number, dir: number, lights: Lights) {
  // NYC-style octagonal steel pole with a davit arm and an LED cobra-head luminaire
  const H = 8.6;
  cyl(steel, x, y, z, 0.13, 0.075, H, 8, GREY, false);
  cyl(steel, x, y, z, 0.2, 0.17, 0.5, 8, GREY);
  const ax = x,
    az = z + dir * 2.4;
  steel.bar([x, y + H - 0.1, z], [x, y + H + 0.35, z + dir * 0.6], 0.09, GREY);
  steel.bar([x, y + H + 0.35, z + dir * 0.6], [ax, y + H + 0.45, az], 0.08, GREY);
  // luminaire head
  steel.box([ax, y + H + 0.25, az + dir * 0.3], [dir, 0, 0], [0, 0, dir], 0.42, 0.22, 0.85, GREY);
  glow.quad([ax - 0.17, y + H + 0.245, az + dir * 0.0], [ax + 0.17, y + H + 0.245, az + dir * 0.0], [ax + 0.17, y + H + 0.245, az + dir * 0.6], [ax - 0.17, y + H + 0.245, az + dir * 0.6], [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1], scale3(lin(0xffd9a8), 14));
  lights.push({ x: ax, y: y + H, z: az + dir * 0.3, c: lin(0xffd2a0).map((v) => Math.min(1, v * 1.1)) as V3, i: 1, r: 11, kind: 'lamp' });
}

function bannerOn(m: MeshBuilder, x: number, z: number, dir: number) {
  // vertical fabric banner on the pole, perpendicular to the curb
  const y0 = 4.4,
    y1 = 6.6,
    w = 0.62;
  const z0 = z + dir * 0.12,
    z1 = z0 + dir * w;
  m.quad([x, y0, dir > 0 ? z0 : z1], [x, y0, dir > 0 ? z1 : z0], [x, y1, dir > 0 ? z1 : z0], [x, y1, dir > 0 ? z0 : z1], [1, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]);
}

function signal(steel: MeshBuilder, glow: MeshBuilder, x: number, y: number, z: number, side: number, end: number, lights: Lights) {
  // pole with a vehicle signal head facing traffic on W 125th St and a pedestrian head facing the crosswalk
  const H = 4.2;
  cyl(steel, x, y, z, 0.1, 0.08, H, 8, BLACK);
  const hx = x + end * 0.25;
  steel.box([hx, y + H - 1.15, z], [0, 0, end], [-end, 0, 0], 0.34, 1.1, 0.3, BLACK);
  const red = false; // W 125th St has the green (traffic keeps moving); pedestrian heads across it show the hand
  const lamps: [number, number][] = [
    [0.85, 0xff2a1a],
    [0.5, 0xffb020],
    [0.15, 0x22ff88],
  ];
  lamps.forEach(([o, col], i) => {
    const on = (i === 0 && red) || (i === 2 && !red);
    const yy = y + H - 1.15 + o;
    const fx = hx - end * 0.16;
    glow.quad([fx, yy - 0.11, z + 0.11 * end], [fx, yy - 0.11, z - 0.11 * end], [fx, yy + 0.11, z - 0.11 * end], [fx, yy + 0.11, z + 0.11 * end], [-end, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1], on ? scale3(lin(col), 9) : scale3(lin(col), 0.03));
    if (on) lights.push({ x: fx - end * 0.5, y: yy, z, c: lin(col), i: 0.5, r: 5, kind: 'signal' });
  });
  // pedestrian signal (hand or walking figure as a lit square)
  const py = y + 2.6;
  steel.box([x, py, z + side * 0.2], [side, 0, 0], [0, 0, side], 0.3, 0.32, 0.22, BLACK);
  glow.quad([x - 0.11, py + 0.05, z + side * 0.315], [x + 0.11, py + 0.05, z + side * 0.315], [x + 0.11, py + 0.27, z + side * 0.315], [x - 0.11, py + 0.27, z + side * 0.315], [0, 0, side], [0, 0, 1, 0, 1, 1, 0, 1], scale3(lin(0xff7a1a), 5));
}

function streetSign(steel: MeshBuilder, signs: MeshBuilder, x: number, y: number, z: number, xc: number) {
  // green blade signs: W 125 St (along the street), the avenue across it, and the co-name of W 125th St
  cyl(steel, x, y, z, 0.05, 0.05, 3.6, 6, GREY);
  const av = Math.abs(xc) < 25 ? 1 : xc < 0 ? 2 : 3;
  // blade along x: atlas row 0 = "W 125 St"
  blade(signs, x, y + 3.35, z, [1, 0, 0], 1.25, 0);
  blade(signs, x, y + 3.05, z, [0, 0, 1], 1.45, av);
  blade(signs, x, y + 2.72, z, [1, 0, 0], 1.55, 4);
}
function blade(m: MeshBuilder, x: number, y: number, z: number, t: V3, w: number, row: number) {
  const h = 0.22;
  const v0 = 1 - (row + 1) / 6,
    v1 = 1 - row / 6;
  const n: V3 = [-t[2], 0, t[0]];
  const P = (a: number, b: number, s: number): V3 => [x + t[0] * a + n[0] * s, y + b, z + t[2] * a + n[2] * s];
  m.quad(P(-w / 2, 0, 0.012), P(w / 2, 0, 0.012), P(w / 2, h, 0.012), P(-w / 2, h, 0.012), n, [0, v0, 1, v0, 1, v1, 0, v1], [1, 1, 1]);
  const nb: V3 = [-n[0], 0, -n[2]];
  m.quad(P(w / 2, 0, -0.012), P(-w / 2, 0, -0.012), P(-w / 2, h, -0.012), P(w / 2, h, -0.012), nb, [0, v0, 1, v0, 1, v1, 0, v1], [1, 1, 1]);
}

function hydrant(m: MeshBuilder, x: number, y: number, z: number, v: number) {
  const body = [lin(0xb7b9bc), lin(0xb7b9bc), lin(0x9a1d1d)][v],
    cap = [lin(0x9a1d1d), lin(0x1a1a1a), lin(0xd9d4c8)][v];
  cyl(m, x, y, z, 0.17, 0.17, 0.06, 10, body);
  cyl(m, x, y + 0.06, z, 0.12, 0.115, 0.55, 10, body);
  cyl(m, x, y + 0.61, z, 0.15, 0.15, 0.05, 10, cap);
  cyl(m, x, y + 0.66, z, 0.12, 0.02, 0.13, 10, cap);
  m.box([x, y + 0.36, z], [1, 0, 0], [0, 0, 1], 0.42, 0.11, 0.11, cap);
  m.box([x, y + 0.34, z], [0, 0, 1], [-1, 0, 0], 0.13, 0.15, 0.32, body);
}

function basket(m: MeshBuilder, wire: MeshBuilder, x: number, y: number, z: number) {
  // DSNY-style green wire litter basket: open wire mesh between a solid foot band and rolled rim, with a liner bag
  const g = scale3(NYC_GREEN, 1.1);
  cyl(m, x, y, z, 0.24, 0.25, 0.1, 14, g, true);
  cyl(wire, x, y + 0.1, z, 0.25, 0.3, 0.78, 14, g, false);
  cyl(m, x, y + 0.86, z, 0.31, 0.31, 0.06, 14, scale3(NYC_GREEN, 0.8), false);
  cyl(m, x, y + 0.1, z, 0.22, 0.26, 0.6, 10, lin(0x1b1c1e), true); // black liner bag, three quarters full
}

function tree(bark: MeshBuilder, leaves: MeshBuilder, soil: MeshBuilder, x: number, z: number, dbh: number, species: string, detail: boolean) {
  let s = (Math.abs(Math.floor(x * 131 + z * 71)) % 9973) + 1;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const tr = Math.min(0.32, (dbh * 0.0254) / 2);
  const H = Math.min(15, 5.5 + dbh * 0.32);
  const crown = Math.min(5.5, 1.8 + dbh * 0.16);
  const trunkH = 2.6 + r() * 0.6;
  const y = CURB;
  // tree pit
  soil.quad([x - 0.65, y + 0.004, z + 0.65], [x + 0.65, y + 0.004, z + 0.65], [x + 0.65, y + 0.004, z - 0.65], [x - 0.65, y + 0.004, z - 0.65], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]);
  const lean = [(r() - 0.5) * 0.25, (r() - 0.5) * 0.25];
  const top: V3 = [x + lean[0], y + trunkH, z + lean[1]];
  const bc = lin(0x6e6458);
  taper(bark, [x, y, z], top, tr, tr * 0.75, bc);
  // main limbs
  const nb = detail ? 5 : 3;
  const ends: V3[] = [];
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + r() * 0.8;
    const up = 0.55 + r() * 0.35;
    const len = crown * (0.75 + r() * 0.35);
    const e: V3 = [top[0] + Math.cos(a) * len * (1 - up * 0.5), top[1] + len * up + (H - trunkH - crown) * 0.4, top[2] + Math.sin(a) * len * (1 - up * 0.5)];
    taper(bark, top, e, tr * 0.55, tr * 0.12, bc);
    ends.push(e);
  }
  // leaf cards clustered around the crown
  const cy = y + trunkH + (H - trunkH) * 0.55;
  const n = detail ? Math.round(70 + crown * 18) : 26;
  const green = species.includes('locust') ? lin(0x6f8a3a) : species.includes('pear') ? lin(0x4f6e35) : lin(0x4a6a32);
  for (let i = 0; i < n; i++) {
    const e = ends[i % ends.length];
    const k = r();
    const cx = e[0] * k + x * (1 - k) + (r() - 0.5) * crown * 0.9,
      cyy = e[1] * k + cy * (1 - k) + (r() - 0.5) * crown * 0.6,
      cz = e[2] * k + z * (1 - k) + (r() - 0.5) * crown * 0.9;
    const sz = (detail ? 1.3 : 2.6) * (0.8 + r() * 0.5);
    const a = r() * Math.PI,
      b = (r() - 0.5) * 1.2;
    const t: V3 = [Math.cos(a), 0, Math.sin(a)];
    const u: V3 = [-Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b)];
    const nrm: V3 = [cx - x, cyy - cy + crown * 0.5, cz - z];
    const l = Math.hypot(...nrm) || 1;
    const N: V3 = [nrm[0] / l, nrm[1] / l, nrm[2] / l];
    const P = (p: number, q: number): V3 => [cx + t[0] * p + u[0] * q, cyy + t[1] * p + u[1] * q, cz + t[2] * p + u[2] * q];
    const tone = scale3(green, 0.75 + r() * 0.5);
    const cell = Math.floor(r() * 4);
    const u0 = (cell % 2) * 0.5,
      v0 = Math.floor(cell / 2) * 0.5;
    leaves.quad(P(-sz / 2, -sz / 2), P(sz / 2, -sz / 2), P(sz / 2, sz / 2), P(-sz / 2, sz / 2), N, [u0, v0, u0 + 0.5, v0, u0 + 0.5, v0 + 0.5, u0, v0 + 0.5], tone);
  }
}
function taper(m: MeshBuilder, a: V3, b: V3, r0: number, r1: number, c: V3) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2];
  const L = Math.hypot(dx, dy, dz);
  const d: V3 = [dx / L, dy / L, dz / L];
  const ref: V3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let u: V3 = [d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0]];
  const ul = Math.hypot(...u);
  u = [u[0] / ul, u[1] / ul, u[2] / ul];
  const v: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const seg = 7;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2,
      a1 = ((i + 1) / seg) * Math.PI * 2;
    const R = (p: V3, ang: number, r: number): V3 => [p[0] + (u[0] * Math.cos(ang) + v[0] * Math.sin(ang)) * r, p[1] + (u[1] * Math.cos(ang) + v[1] * Math.sin(ang)) * r, p[2] + (u[2] * Math.cos(ang) + v[2] * Math.sin(ang)) * r];
    const am = (a0 + a1) / 2;
    const n: V3 = [u[0] * Math.cos(am) + v[0] * Math.sin(am), u[1] * Math.cos(am) + v[1] * Math.sin(am), u[2] * Math.cos(am) + v[2] * Math.sin(am)];
    m.quad(R(a, a0, r0), R(a, a1, r0), R(b, a1, r1), R(b, a0, r1), n, [(a0 / 6.283) * 1.5, 0, (a1 / 6.283) * 1.5, 0, (a1 / 6.283) * 1.5, L, (a0 / 6.283) * 1.5, L], c);
  }
}

function subway(steel: MeshBuilder, paint: MeshBuilder, glow: MeshBuilder, signs: MeshBuilder, gi: GroundIndex, xc: number, lights: Lights, colliders: Collider[]) {
  // find the north sidewalk just east of the crossing
  let x = xc + 8;
  while (x < xc + 40 && !curbSpan(gi, x)) x += 1;
  x += 6;
  const s = curbSpan(gi, x);
  if (!s) return;
  const zc = s[0] - 1.55; // stair centre line, 1.55 m in from the curb
  const L = 5.6,
    W = 1.9;
  const x0 = x,
    x1 = x + L;
  const y = CURB;
  const G = lin(0x1d4a36);
  // stair well: steps going down eastward, side walls, landing, dark below
  const steps = 16;
  for (let i = 0; i < steps; i++) {
    const xa = x0 + 0.5 + (i * (L - 0.5)) / steps,
      xb = xa + (L - 0.5) / steps;
    const yy = y - (i + 1) * 0.18;
    paint.box([(xa + xb) / 2, yy, zc], [1, 0, 0], [0, 0, 1], xb - xa, 0.18, W, lin(0x8b8a86), 'b');
  }
  for (const side of [-1, 1]) {
    const zw = zc + side * (W / 2 + 0.05);
    if (side > 0) paint.quad([x1, y - 3.2, zw], [x0, y - 3.2, zw], [x0, y, zw], [x1, y, zw], [0, 0, -1], [0, 0, L, 0, L, 3.2, 0, 3.2], lin(0xb9b4a6));
    else paint.quad([x0, y - 3.2, zw], [x1, y - 3.2, zw], [x1, y, zw], [x0, y, zw], [0, 0, 1], [0, 0, L, 0, L, 3.2, 0, 3.2], lin(0xb9b4a6));
  }
  paint.quad([x1, y - 3.2, zc - W / 2], [x1, y - 3.2, zc + W / 2], [x1, y, zc + W / 2], [x1, y, zc - W / 2], [-1, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1], lin(0x3a3936));
  // railing: green-painted steel posts, top rail and balusters on three sides (open at the west end)
  const rail = (ax: number, az: number, bx: number, bz: number) => {
    steel.bar([ax, y + 1.05, az], [bx, y + 1.05, bz], 0.06, G);
    steel.bar([ax, y + 0.15, az], [bx, y + 0.15, bz], 0.04, G);
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 0.14));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      steel.bar([ax + (bx - ax) * t, y, az + (bz - az) * t], [ax + (bx - ax) * t, y + 1.05, az + (bz - az) * t], 0.022, G);
    }
  };
  const za = zc - W / 2 - 0.1,
    zb = zc + W / 2 + 0.1;
  rail(x0, za, x1, za);
  rail(x0, zb, x1, zb);
  rail(x1, za, x1, zb);
  for (const [px, pz] of [
    [x0, za],
    [x0, zb],
    [x1, za],
    [x1, zb],
  ])
    cyl(steel, px, y, pz, 0.06, 0.06, 1.15, 6, G);
  // two lamp posts with green globes at the open end
  for (const pz of [za, zb]) {
    cyl(steel, x0, y, pz, 0.08, 0.06, 2.55, 8, G);
    cyl(steel, x0, y + 2.55, pz, 0.12, 0.12, 0.1, 8, G);
    sphere(glow, x0, y + 2.8, pz, 0.19, scale3(lin(0x5fd690), 2.4), 20);
    lights.push({ x: x0, y: y + 2.85, z: pz, c: lin(0xffd9a0), i: 0.75, r: 5.5, kind: 'globe' });
  }
  // station name panel on the railing (plain text, no route symbols)
  const py = y + 0.45;
  // atlas row 5: "125 St Station"
  const v0 = 0,
    v1 = 1 / 6;
  signs.quad([x0 + 0.5, py, zb + 0.04], [x0 + 2.4, py, zb + 0.04], [x0 + 2.4, py + 0.5, zb + 0.04], [x0 + 0.5, py + 0.5, zb + 0.04], [0, 0, 1], [0, v0, 1, v0, 1, v1, 0, v1], [1, 1, 1]);
  // solid for the player: the stair well and railings
  for (let xx = x0; xx <= x1; xx += 0.5) {
    colliders.push({ x: xx, z: za, r: 0.12 });
    colliders.push({ x: xx, z: zb, r: 0.12 });
    colliders.push({ x: xx, z: zc, r: W / 2 });
  }
}

// ---------------------------------------------------------------- textures
function signTexture() {
  // rows: W 125 St | St Nicholas Av | Morningside Av | Frederick Douglass Blvd | Dr Martin Luther King Jr Blvd
  const rows = ['W 125 St', 'St Nicholas Av', 'Morningside Av', 'Frederick Douglass Blvd', 'Dr Martin Luther King Jr Blvd', '125 Street Station South'];
  return canvasTex(1024, 768, (g) => {
    rows.forEach((t, i) => {
      const y = i * 128;
      g.fillStyle = i === 4 ? '#5a3b1e' : i === 5 ? '#111214' : '#0b5d36';
      g.fillRect(0, y, 1024, 128);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 6;
      g.strokeRect(8, y + 8, 1008, 112);
      g.fillStyle = '#ffffff';
      g.font = `600 ${i === 4 ? 58 : i === 5 ? 52 : 78}px "Helvetica Neue", Arial, sans-serif`;
      g.textAlign = i === 5 ? 'left' : 'center';
      g.textBaseline = 'middle';
      if (i === 5) {
        // station panel: name plus the routes as plain white text. No coloured route circles: the MTA's
        // bullet symbols and trunk-line colours are its own signage, so the slice does not copy them.
        g.fillText(t, 40, y + 64);
        g.textAlign = 'right';
        g.font = '700 50px "Helvetica Neue", Arial, sans-serif';
        g.fillText('A  C  B  D', 990, y + 66);
        g.textAlign = 'left';
      } else {
        g.fillText(t, 512, y + 68);
      }
    });
  });
}
function bannerTexture() {
  return canvasTex(256, 1024, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 1024);
    gr.addColorStop(0, '#1b0b2e');
    gr.addColorStop(1, '#0c0614');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 1024);
    g.fillStyle = '#7b2cff';
    g.fillRect(0, 0, 256, 10);
    g.fillRect(0, 1014, 256, 10);
    emblem(g, 128, 170, 92, '#a46bff');
    g.save();
    g.translate(150, 560);
    g.rotate(Math.PI / 2);
    g.fillStyle = '#e9e1ff';
    g.font = '900 92px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('ABADDON', 0, 0);
    g.restore();
  });
}
/** ABADDON emblem: an original angular mark (a split blade chevron over a bar). */
export function emblem(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, col: string) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(-s, -s * 0.55);
  g.lineTo(-s * 0.12, s * 0.7);
  g.lineTo(-s * 0.04, s * 0.2);
  g.lineTo(-s * 0.55, -s * 0.55);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(s, -s * 0.55);
  g.lineTo(s * 0.12, s * 0.7);
  g.lineTo(s * 0.04, s * 0.2);
  g.lineTo(s * 0.55, -s * 0.55);
  g.closePath();
  g.fill();
  g.fillRect(-s * 0.36, -s * 0.08, s * 0.72, s * 0.12);
  g.restore();
}
function barkTexture() {
  const t = canvasTex(128, 256, (g) => {
    g.fillStyle = '#7a7166';
    g.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 900; i++) {
      const v = 60 + Math.random() * 90;
      g.fillStyle = `rgba(${v},${v * 0.93},${v * 0.85},0.6)`;
      g.fillRect(Math.random() * 128, Math.random() * 256, 2 + Math.random() * 8, 4 + Math.random() * 20);
    }
  });
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}
/** Lamp lenses, globes and signal lights: vertex colour is the emitted radiance (values above 1 bloom). */
/** Welded wire mesh (diamond pattern, 7.5 cm pitch) as an alpha-tested, double-sided texture; UVs are in metres. */
function wireMaterial() {
  const t = canvasTex(64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = '#fff';
    g.lineWidth = 5;
    g.beginPath();
    for (const o of [-64, 0, 64]) {
      g.moveTo(o, 0);
      g.lineTo(o + 64, 64);
      g.moveTo(o + 64, 0);
      g.lineTo(o, 64);
    }
    g.stroke();
  });
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(1 / 0.075, 1 / 0.075);
  return new T.MeshStandardMaterial({ alphaMap: t, alphaTest: 0.5, color: 0xffffff, roughness: 0.45, metalness: 0.4, vertexColors: true, side: T.DoubleSide });
}
function glowMaterial() {
  return new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
}
function leafMaterial() {
  // 2x2 atlas of leaf clusters painted procedurally (ellipses with darker veins), alpha-tested
  const t = canvasTex(512, 512, (g) => {
    g.clearRect(0, 0, 512, 512);
    for (let c = 0; c < 4; c++) {
      const ox = (c % 2) * 256 + 128,
        oy = Math.floor(c / 2) * 256 + 128;
      for (let i = 0; i < 150; i++) {
        const a = Math.random() * Math.PI * 2,
          d = Math.pow(Math.random(), 0.7) * 108;
        const x = ox + Math.cos(a) * d,
          y = oy + Math.sin(a) * d;
        const v = 120 + Math.random() * 110;
        g.fillStyle = `rgb(${v * 0.75},${v},${v * 0.55})`;
        g.save();
        g.translate(x, y);
        g.rotate(Math.random() * Math.PI);
        g.beginPath();
        g.ellipse(0, 0, 9 + Math.random() * 6, 4 + Math.random() * 3, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  });
  t.generateMipmaps = true;
  return new T.MeshStandardMaterial({ map: t, alphaTest: 0.45, side: T.DoubleSide, roughness: 0.8, vertexColors: true, alphaToCoverage: true });
}
