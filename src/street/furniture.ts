// P1 street furniture of the slice (docs/visual 07 plan): manhole covers in the roadbed, steel cellar doors against
// the building line, one sidewalk shed, a bus stop sign and parking pay stations. None of these come from a dataset:
// they are placed by rule along the real curbs and building lines, and the artwork (cover pattern, diamond plate,
// signs) is original canvas work. The bus routes on the sign (M60-SBS, Bx15, M100, M101) are the routes that run on
// W 125th St, from general knowledge and not from MTA data; the sign is not the MTA's design and carries no logo.
import * as T from 'three';
import { GroundIndex, CURB } from './ground';
import { Lights, HERO } from './facades';
import { MeshBuilder, V3, lin, scale3 } from './mesh';
import { canvasTex, plain } from './materials';
import { Collider, curbSpan } from './props';

type Place = {
  free: (x: number, z: number, r: number) => boolean;
  take: (x: number, z: number, r: number, solid?: boolean) => void;
};

// atlas quadrants (u0, v0, u1, v1), v up as in three.js (flipY)
const A_MANHOLE = [0, 0.5, 0.5, 1];
const A_PLATE = [0.5, 0.5, 1, 1];
const A_BUS = [0, 0, 0.5, 0.5];
const A_METER = [0.5, 0, 1, 0.5];
const quv = (a: number[]) => [a[0], a[1], a[2], a[1], a[2], a[3], a[0], a[3]];

const IRON = lin(0x4a4844),
  WHITE: V3 = [1, 1, 1],
  SHED_GREEN = lin(0x2d4a36),
  PLY = lin(0x8a7552),
  METER_GREY = lin(0x6c7177);

/** z of the building line seen from a curb point, walking away from the road (dir -1 = north, +1 = south). */
function buildingLine(gi: GroundIndex, x: number, zCurb: number, dir: number) {
  let z = zCurb + dir * 0.3;
  let k = 0;
  while (k++ < 120 && gi.isRaised(x, z + dir * 0.1)) z += dir * 0.1;
  return z;
}

export function buildFurniture(gi: GroundIndex, crossings: number[], place: Place, lights: Lights, colliders: Collider[]) {
  const group = new T.Group();
  group.name = 'furniture';
  const iron = new MeshBuilder(),
    plate = new MeshBuilder(),
    shed = new MeshBuilder(),
    signs = new MeshBuilder(),
    metal = new MeshBuilder(), // untextured painted/galvanised steel (frames, kiosks, poles)
    glow = new MeshBuilder();
  const { free, take } = place;
  const stats = { manholes: 0, cellarDoors: 0, shedM: 0, busStops: 0, meters: 0, at: {} as Record<string, number[]> };
  const nearCrossing = (x: number, d: number) => crossings.some((c) => Math.abs(c - x) < d);

  // ---- manhole covers: in the travel lanes and at the crossings, roughly every 30-45 m
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let x = HERO.x0 + 10; x < HERO.x1 - 10; x += 28 + rnd() * 18) {
    const z = [-4.6, -1.5, 1.6, 4.4][(rnd() * 4) | 0] + (rnd() - 0.5) * 0.6;
    if (!gi.isRoad(x, z) || gi.isRaised(x, z)) continue;
    manhole(iron, x, z, 0.38, rnd() * Math.PI);
    stats.manholes++;
    if (!stats.at.manhole && x > 0) stats.at.manhole = [x, z];
  }

  // ---- sidewalk spans between crossings (one per side), used by the other pieces
  type Span = { x0: number; x1: number; side: number };
  const spans: Span[] = [];
  for (const side of [0, 1]) {
    let a: number | null = null;
    for (let x = HERO.x0; x <= HERO.x1; x += 1) {
      const ok = !!curbSpan(gi, x) && !nearCrossing(x, 6);
      if (ok && a === null) a = x;
      if ((!ok || x === HERO.x1) && a !== null) {
        if (x - a > 25) spans.push({ x0: a, x1: x - 1, side });
        a = null;
      }
    }
  }
  const curbZ = (x: number, side: number) => {
    const s = curbSpan(gi, x);
    return s ? (side === 0 ? s[0] : s[1]) : null;
  };
  const dirOf = (side: number) => (side === 0 ? -1 : 1); // away from the road

  // ---- sidewalk shed: one 18 m shed on the south sidewalk across from the starting point (x ~ 24..42)
  {
    const want = 18;
    let placed = false;
    for (let x0 = 22; x0 < 140 && !placed; x0 += 2) {
      const sp = spans.find((s) => s.side === 1 && x0 > s.x0 + 2 && x0 + want < s.x1 - 2);
      if (!sp) continue;
      const posts: [number, number][] = [];
      let ok = true;
      for (let x = x0; x <= x0 + want + 1e-6; x += want / 7) {
        const zc = curbZ(x, 1);
        if (zc === null) {
          ok = false;
          break;
        }
        const pz = zc + 0.55;
        if (!gi.isRaised(x, pz) || !free(x, pz, 0.35)) {
          ok = false;
          break;
        }
        posts.push([x, pz]);
      }
      if (!ok) continue;
      const zb = Math.min(...posts.map(([x]) => buildingLine(gi, x, curbZ(x, 1)!, 1)));
      const zp = Math.max(...posts.map((p) => p[1]));
      if (zb - zp < 2.2) continue;
      sidewalkShed(shed, glow, x0, x0 + want, zp, zb, posts, lights);
      for (const [x, z] of posts) take(x, z, 0.12);
      stats.shedM = want;
      stats.at.shed = [x0, zp, zb];
      placed = true;
    }
  }

  // ---- cellar doors: a pair of steel leaves against the building line, about every 22 m, alternating sides
  for (const sp of spans) {
    for (let x = sp.x0 + 6 + (sp.side ? 9 : 0); x < sp.x1 - 4; x += 20 + rnd() * 8) {
      const zc = curbZ(x, sp.side);
      if (zc === null) continue;
      const d = dirOf(sp.side);
      const zb = buildingLine(gi, x, zc, d);
      if (Math.abs(zb - zc) < 3.5) continue; // narrow sidewalk: keep the walking path clear
      const zm = zb - d * 0.8;
      if (!gi.isRaised(x - 1, zm) || !gi.isRaised(x + 1, zm) || !free(x, zm, 1.0)) continue;
      cellarDoor(plate, metal, x, zm, d);
      take(x, zm, 0.9, false);
      stats.cellarDoors++;
    }
  }

  // ---- parking pay stations ("muni-meters"): one per block face, 0.7 m in from the curb
  for (const sp of spans) {
    const d = dirOf(sp.side);
    for (const x of [sp.x0 + (sp.x1 - sp.x0) * 0.35, sp.x0 + (sp.x1 - sp.x0) * 0.75]) {
      if (sp.x1 - sp.x0 < 60 && x > sp.x0 + (sp.x1 - sp.x0) * 0.5) continue;
      for (let dx = 0; dx < 12; dx += 1.5) {
        const px = x + dx;
        if (px > 0 && px < 18) continue; // keep the opening camera (players start at x = 14) unobstructed
        const zc = curbZ(px, sp.side);
        if (zc === null) continue;
        const pz = zc + d * 0.7;
        if (!gi.isRaised(px, pz) || !free(px, pz, 0.5)) continue;
        payStation(metal, signs, px, pz, -d);
        take(px, pz, 0.22);
        stats.meters++;
        if (!stats.at.meter && px > 20) stats.at.meter = [px, pz];
        break;
      }
    }
  }

  // ---- bus stop sign on the north curb, ahead of the starting point (eastbound buses stop on the south side,
  // westbound on the north side; one sign is built here as the hero piece)
  for (let px = 36; px < 120; px += 1) {
    const zc = curbZ(px, 0);
    if (zc === null || nearCrossing(px, 10)) continue;
    const pz = zc - 0.55;
    if (!gi.isRaised(px, pz) || !free(px, pz, 0.6)) continue;
    busSign(metal, signs, px, pz);
    take(px, pz, 0.12);
    stats.busStops++;
    stats.at.bus = [px, pz];
    break;
  }

  // ---- build
  const tex = furnitureAtlas();
  const mats: [MeshBuilder, T.Material, string, boolean][] = [
    [iron, new T.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.25, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'iron', true],
    [plate, new T.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.8, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'plate', true],
    [shed, plain(0.7, 0.05), 'shed', true],
    [metal, plain(0.45, 0.55), 'metal', true],
    [signs, new T.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.1, vertexColors: true }), 'signs', true],
    [glow, new T.MeshBasicMaterial({ vertexColors: true, toneMapped: true }), 'glow', false],
  ];
  for (const [b, m, name, cast] of mats) {
    if (!b.count) continue;
    const mesh = new T.Mesh(b.build(), m);
    mesh.name = 'furniture:' + name;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.userData.stats = stats;
  void CURB;
  void colliders;
  return group;
}

// ---------------------------------------------------------------- pieces
function manhole(m: MeshBuilder, x: number, z: number, r: number, rot: number) {
  // flat cast-iron disc on the road, textured from the atlas, with a thin raised rim
  const seg = 28,
    y = 0.012;
  const [u0, v0, u1, v1] = A_MANHOLE;
  const uc = (u0 + u1) / 2,
    vc = (v0 + v1) / 2,
    ur = ((u1 - u0) / 2) * 0.98,
    vr = ((v1 - v0) / 2) * 0.98;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2,
      a1 = ((i + 1) / seg) * Math.PI * 2;
    const P = (a: number): V3 => [x + Math.cos(a + rot) * r, y, z + Math.sin(a + rot) * r];
    m.tri([x, y, z], P(a1), P(a0), [0, 1, 0], [uc, vc, uc + Math.cos(a1) * ur, vc - Math.sin(a1) * vr, uc + Math.cos(a0) * ur, vc - Math.sin(a0) * vr], WHITE);
    // rim bevel
    const R = r + 0.05;
    const Q = (a: number, rr: number, yy: number): V3 => [x + Math.cos(a + rot) * rr, yy, z + Math.sin(a + rot) * rr];
    m.quad(Q(a1, R, 0.0), Q(a0, R, 0.0), Q(a0, r, y), Q(a1, r, y), [Math.cos((a0 + a1) / 2 + rot), 0.6, Math.sin((a0 + a1) / 2 + rot)], [u0, v0, u0, v0, u0, v0, u0, v0], scale3(IRON, 0.8));
  }
}

function cellarDoor(plate: MeshBuilder, frame: MeshBuilder, x: number, zm: number, d: number) {
  // two hinged steel leaves, 0.9 m x 1.4 m each, set flush in a steel angle frame (typical NYC sidewalk vault door)
  const y = CURB + 0.008,
    W = 0.9,
    D = 1.4;
  for (const s of [-1, 1]) {
    const xa = x + (s < 0 ? -W : 0) + 0.01,
      xb = xa + W - 0.02;
    const za = zm - D / 2,
      zb = zm + D / 2;
    const uv = quv(A_PLATE);
    plate.quad([xa, y, zb], [xb, y, zb], [xb, y, za], [xa, y, za], [0, 1, 0], uv, s < 0 ? WHITE : lin(0xe8e8e8));
    // hinge knuckles along the outer edges and a lifting handle
    for (const hz of [za + 0.25, zb - 0.25]) frame.box([s < 0 ? xa + 0.04 : xb - 0.04, y, hz], [0, 0, 1], [1, 0, 0], 0.16, 0.025, 0.05, IRON);
    frame.box([s < 0 ? xb - 0.12 : xa + 0.12, y, zm], [0, 0, 1], [1, 0, 0], 0.22, 0.02, 0.04, IRON);
  }
  // frame (angle iron) around the pair
  const t = 0.05;
  frame.box([x, y - 0.006, zm - D / 2 - t / 2], [1, 0, 0], [0, 0, 1], 2 * W + 2 * t, 0.012, t, IRON);
  frame.box([x, y - 0.006, zm + D / 2 + t / 2], [1, 0, 0], [0, 0, 1], 2 * W + 2 * t, 0.012, t, IRON);
  frame.box([x - W - t / 2, y - 0.006, zm], [0, 0, 1], [1, 0, 0], D, 0.012, t, IRON);
  frame.box([x + W + t / 2, y - 0.006, zm], [0, 0, 1], [1, 0, 0], D, 0.012, t, IRON);
  frame.box([x, y - 0.006, zm], [0, 0, 1], [1, 0, 0], D, 0.014, 0.025, IRON);
  void d;
}

function sidewalkShed(m: MeshBuilder, glow: MeshBuilder, x0: number, x1: number, zp: number, zb: number, posts: [number, number][], lights: Lights) {
  // NYC sidewalk shed: steel posts on the curb side, a plywood deck at about 3.3 m, a painted parapet, the wall side
  // resting on the facade, and the code-required lights under the deck about every 4.5 m
  const H = 3.25,
    deck = 0.28;
  const zc = (zp + zb) / 2,
    w = zb - zp + 0.25;
  for (const [x, z] of posts) {
    m.box([x, CURB, z], [1, 0, 0], [0, 0, 1], 0.1, H, 0.1, SHED_GREEN);
    m.box([x, CURB, z], [1, 0, 0], [0, 0, 1], 0.22, 0.04, 0.22, scale3(SHED_GREEN, 0.7)); // base plate
    // diagonal brace towards the deck
    m.bar([x, CURB + H - 0.9, z], [x, CURB + H, z + 0.7], 0.05, SHED_GREEN);
  }
  // header beam over the posts, deck, underside, parapet on the curb side and at both ends
  m.box([(x0 + x1) / 2, CURB + H - 0.25, zp], [1, 0, 0], [0, 0, 1], x1 - x0 + 0.3, 0.25, 0.16, SHED_GREEN);
  m.box([(x0 + x1) / 2, CURB + H, zc], [1, 0, 0], [0, 0, 1], x1 - x0 + 0.3, deck, w, PLY);
  m.box([(x0 + x1) / 2, CURB + H + deck, zp + 0.04], [1, 0, 0], [0, 0, 1], x1 - x0 + 0.3, 1.0, 0.06, SHED_GREEN);
  for (const xe of [x0 - 0.12, x1 + 0.12]) m.box([xe, CURB + H + deck, zc], [0, 0, 1], [1, 0, 0], w, 1.0, 0.06, SHED_GREEN);
  // underside joists
  for (let x = x0; x <= x1 + 1e-6; x += 0.6) m.box([x, CURB + H - 0.18, zc], [0, 0, 1], [1, 0, 0], w, 0.18, 0.05, PLY);
  // lights under the deck
  for (let x = x0 + 2.25; x < x1; x += 4.5) {
    const lz = zp + 1.0;
    glow.quad([x - 0.09, CURB + H - 0.2, lz + 0.09], [x + 0.09, CURB + H - 0.2, lz + 0.09], [x + 0.09, CURB + H - 0.2, lz - 0.09], [x - 0.09, CURB + H - 0.2, lz - 0.09], [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1], scale3(lin(0xfff0d0), 8));
    lights.push({ x, y: CURB + H - 0.3, z: lz, c: lin(0xffeed0), i: 0.45, r: 4.5, kind: 'shed' });
  }
}

function payStation(frame: MeshBuilder, signs: MeshBuilder, x: number, z: number, face: number) {
  // pay-and-display kiosk: pedestal, cabinet, sloped solar panel on top; the front faces the sidewalk (face = +-z)
  frame.box([x, CURB, z], [1, 0, 0], [0, 0, face], 0.22, 0.75, 0.2, METER_GREY);
  frame.box([x, CURB + 0.75, z], [1, 0, 0], [0, 0, face], 0.42, 0.78, 0.3, METER_GREY);
  frame.box([x, CURB + 1.53, z - face * 0.02], [1, 0, 0], [0, 0, face], 0.46, 0.05, 0.36, lin(0x1a2230));
  const fz = z + face * 0.152,
    [u0, v0, u1, v1] = A_METER;
  const xl = x - 0.19 * face,
    xr = x + 0.19 * face;
  signs.quad([xl, CURB + 0.8, fz], [xr, CURB + 0.8, fz], [xr, CURB + 1.48, fz], [xl, CURB + 1.48, fz], [0, 0, face], [u0, v0, u1, v0, u1, v1, u0, v1], WHITE);
}

function busSign(frame: MeshBuilder, signs: MeshBuilder, x: number, z: number) {
  // round pole with a two-sided route panel facing along the curb (seen by people walking either way)
  frame.box([x, CURB, z], [1, 0, 0], [0, 0, 1], 0.07, 3.0, 0.07, lin(0x8c9096));
  const [u0, v0, u1, v1] = A_BUS;
  const y0 = CURB + 2.0,
    y1 = CURB + 2.95,
    w = 0.6;
  // panel faces +x and -x (pedestrians walking along the street read it)
  signs.quad([x + 0.045, y0, z + w], [x + 0.045, y0, z - 0.02], [x + 0.045, y1, z - 0.02], [x + 0.045, y1, z + w], [1, 0, 0], [u0, v0, u1, v0, u1, v1, u0, v1], WHITE);
  signs.quad([x - 0.045, y0, z - 0.02], [x - 0.045, y0, z + w], [x - 0.045, y1, z + w], [x - 0.045, y1, z - 0.02], [-1, 0, 0], [u0, v0, u1, v0, u1, v1, u0, v1], WHITE);
  frame.box([x, y0, z + w / 2 - 0.01], [0, 0, 1], [1, 0, 0], w + 0.04, y1 - y0 + 0.04, 0.08, lin(0x8c9096));
}

// ---------------------------------------------------------------- artwork (original, canvas)
function furnitureAtlas() {
  return canvasTex(1024, 1024, (g) => {
    // manhole cover (top-left): cast iron, raised rings and a radial grid, "SEWER" cast in the middle
    g.fillStyle = '#4a4742';
    g.fillRect(0, 0, 512, 512);
    const cx = 256,
      cy = 256;
    for (let r = 250; r > 20; r -= 26) {
      g.strokeStyle = r % 52 === 16 ? '#77736c' : '#625e58';
      g.lineWidth = 7;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.strokeStyle = '#6c6861';
    g.lineWidth = 6;
    for (let a = 0; a < 24; a++) {
      const t = (a / 24) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx + Math.cos(t) * 90, cy + Math.sin(t) * 90);
      g.lineTo(cx + Math.cos(t) * 236, cy + Math.sin(t) * 236);
      g.stroke();
    }
    g.fillStyle = '#4a4742';
    g.beginPath();
    g.arc(cx, cy, 86, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#857f76';
    g.font = '700 46px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('SEWER', cx, cy);
    // pick holes
    g.fillStyle = '#0d0c0b';
    for (const t of [0.6, 3.75]) {
      g.beginPath();
      g.ellipse(cx + Math.cos(t) * 170, cy + Math.sin(t) * 170, 12, 6, t, 0, Math.PI * 2);
      g.fill();
    }
    // grime
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '20,18,16' : '90,80,66'},${0.05 + Math.random() * 0.12})`;
      const a = Math.random() * Math.PI * 2,
        rr = Math.sqrt(Math.random()) * 250;
      g.fillRect(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 3 + Math.random() * 6, 3 + Math.random() * 6);
    }

    // diamond plate (top-right): steel with raised lozenges in a herringbone layout, scuffed
    g.fillStyle = '#5e5f60';
    g.fillRect(512, 0, 512, 512);
    for (let j = 0; j < 22; j++)
      for (let i = 0; i < 14; i++) {
        const px = 512 + 18 + i * 36 + (j % 2) * 18,
          py = 12 + j * 23;
        const ang = (j + i) % 2 ? 0.75 : -0.75;
        g.save();
        g.translate(px, py);
        g.rotate(ang);
        g.fillStyle = '#8a8b8c';
        g.fillRect(-12, -2.5, 24, 5);
        g.fillStyle = '#3c3d3e';
        g.fillRect(-12, 2.5, 24, 2);
        g.restore();
      }
    for (let i = 0; i < 400; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.6 ? '40,32,24' : '150,150,150'},${0.05 + Math.random() * 0.1})`;
      g.fillRect(512 + Math.random() * 512, Math.random() * 512, 4 + Math.random() * 30, 2 + Math.random() * 10);
    }

    // bus stop panel (bottom-left): original layout, dark grey with white type, no MTA logo or colours
    g.fillStyle = '#1d2126';
    g.fillRect(0, 512, 512, 512);
    g.fillStyle = '#ffffff';
    g.fillRect(14, 526, 484, 6);
    g.fillRect(14, 1004, 484, 6);
    // original bus pictogram
    g.fillRect(60, 570, 150, 90);
    g.fillStyle = '#1d2126';
    g.fillRect(72, 582, 126, 38);
    g.beginPath();
    g.arc(90, 664, 14, 0, Math.PI * 2);
    g.arc(180, 664, 14, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = '800 74px "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('BUS', 240, 618);
    g.font = '600 34px "Helvetica Neue", Arial, sans-serif';
    g.fillText('W 125 St', 60, 732);
    g.font = '800 64px "Helvetica Neue", Arial, sans-serif';
    ['M60-SBS', 'Bx15', 'M100  M101'].forEach((t, i) => g.fillText(t, 60, 810 + i * 70));

    // pay station front (bottom-right): screen, keypad, card slot, instructions
    g.fillStyle = '#6c7177';
    g.fillRect(512, 512, 512, 512);
    g.fillStyle = '#20242a';
    g.fillRect(552, 560, 432, 170);
    g.fillStyle = '#7fd0a8';
    g.font = '600 34px monospace';
    g.textAlign = 'left';
    g.fillText('PAY AT METER', 580, 610);
    g.fillText('1 HR MAX  8AM-7PM', 580, 660);
    g.fillStyle = '#2a2e34';
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) g.fillRect(600 + c * 70, 770 + r * 52, 54, 40);
    g.fillStyle = '#111';
    g.fillRect(850, 780, 100, 16);
    g.fillRect(850, 850, 100, 16);
    g.fillStyle = '#e9ecf0';
    g.font = '700 30px Arial, sans-serif';
    g.fillText('CARD', 852, 830);
    g.fillText('COINS', 846, 900);
  });
}
