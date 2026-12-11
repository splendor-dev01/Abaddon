// Vehicles on W 125th St: cars parked along both curbs (not within 15 ft of a hydrant, not in crosswalks) and moving
// traffic in the travel lanes and bus lanes, driving on the right at up to 25 mph (the NYC default limit). Vehicle
// bodies are procedural (profile extrusions with a narrower glasshouse, wheels, lights): generic shapes, no makes,
// badges or real fleet liveries. Taxis are plain yellow with a roof light.
import * as T from 'three';
import { GroundIndex } from './ground';
import { HERO, Lights } from './facades';
import { MeshBuilder, V3, lin, scale3 } from './mesh';
import { curbSpan } from './props';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Kind = 'sedan' | 'suv' | 'taxi' | 'bus' | 'van';
type Car = { mesh: T.Group; x: number; z: number; dir: number; v: number; vmax: number; len: number; lane: number; kind: Kind; brake: T.Mesh | null };

const PAINTS = [0x1c1d20, 0xd8d8d6, 0x6f7377, 0x2a3a5c, 0x5c1a1a, 0x9da3a8, 0x2a2f3a, 0x101010, 0xe6e6e3, 0x3c3f44];

export class Traffic {
  cars: Car[] = [];
  parked = new T.Group();
  mats = {
    paint: new T.MeshPhysicalMaterial({ roughness: 0.32, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.08, vertexColors: true }),
    glass: new T.MeshPhysicalMaterial({ color: 0x0a0c0f, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.4 }),
    rubber: new T.MeshStandardMaterial({ color: 0x0e0e0f, roughness: 0.85, vertexColors: true }),
    trim: new T.MeshStandardMaterial({ color: 0x222325, roughness: 0.5, metalness: 0.6, vertexColors: true }),
    light: new T.MeshBasicMaterial({ vertexColors: true }),
    trimDark: new T.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.7, metalness: 0.2 }),
  };
  paints: Record<string, T.MeshPhysicalMaterial> = {};
  paintMat(c: V3) {
    const k = c.map((v) => v.toFixed(3)).join();
    if (!this.paints[k]) {
      const m = new T.MeshPhysicalMaterial({ roughness: 0.3, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06 });
      m.color.setRGB(c[0], c[1], c[2]);
      this.paints[k] = m;
    }
    return this.paints[k];
  }
  geoCache: Record<string, T.BufferGeometry[]> = {};
  spans: Map<number, [number, number]> = new Map();
  constructor(public scene: T.Scene, public gi: GroundIndex, lights: Lights, public hydrants: [number, number][]) {
    scene.add(this.parked);
    void lights;
    // curb spans every metre along the hero stretch
    for (let x = HERO.x0 - 60; x < HERO.x1 + 80; x++) {
      const s = curbSpan(gi, x);
      if (s) this.spans.set(x, s);
    }
    // parked cars along both curbs
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const side of [0, 1]) {
      let x = HERO.x0 - 40;
      while (x < HERO.x1 + 60) {
        const kind: Kind = r() < 0.12 ? 'taxi' : r() < 0.3 ? 'suv' : r() < 0.08 ? 'van' : 'sedan';
        const len = kind === 'suv' ? 4.9 : kind === 'van' ? 5.4 : 4.7;
        const ok = [0, len / 2, len].every((d) => this.spans.has(Math.floor(x + d))) && !nearHydrant(x + len / 2, len, side, this.hydrants);
        if (ok && r() < 0.82) {
          const s = this.spans.get(Math.floor(x + len / 2))!;
          const z = side === 0 ? s[0] + 1.25 : s[1] - 1.25;
          const g = this.vehicle(kind, PAINTS[Math.floor(r() * PAINTS.length)], false);
          g.position.set(x + len / 2, 0, z);
          g.rotation.y = side === 0 ? -Math.PI / 2 : Math.PI / 2;
          this.parked.add(g);
          x += len + 1.2 + r() * 1.6;
        } else x += 2;
      }
    }
    // parked cars never move: merge them into one mesh per material (about 1,000 draw calls per pass down to ~20)
    if (!new URLSearchParams(location.search).has('nobake')) this.bakeParked();
    // moving traffic: eastbound on the south half (z > 0), westbound on the north half
    for (let i = 0; i < 16; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const busLane = i % 7 === 3;
      const kind: Kind = busLane ? 'bus' : r() < 0.3 ? 'taxi' : r() < 0.3 ? 'suv' : 'sedan';
      const g = this.vehicle(kind, PAINTS[Math.floor(r() * PAINTS.length)], true);
      this.scene.add(g);
      const len = kind === 'bus' ? 12.2 : 4.8;
      const cx = HERO.x0 - 60 + r() * (HERO.x1 - HERO.x0 + 140);
      this.cars.push({ mesh: g, x: cx, z: this.laneZ(cx, dir, busLane ? 1 : 0), dir, v: 8, vmax: busLane ? 8 : 9.5 + r() * 2, len, lane: busLane ? 1 : 0, kind, brake: g.userData.brake });
    }
  }
  /** Replace the parked cars' meshes (about 10 per car) with one merged mesh per material. */
  bakeParked() {
    this.parked.updateMatrixWorld(true);
    const buckets = new Map<T.Material, { geos: T.BufferGeometry[]; shadow: boolean }>();
    let before = 0;
    this.parked.traverse((o) => {
      const m = o as T.Mesh;
      if (!m.isMesh) return;
      before++;
      if (!m.visible) return; // parked brake lights are never shown
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const src = m.geometry;
      const total = src.index ? src.index.count : src.attributes.position.count;
      const groups = Array.isArray(m.material) && src.groups.length ? src.groups : [{ start: 0, count: total, materialIndex: 0 }];
      for (const gr of groups) {
        const mat = mats[gr.materialIndex ?? 0];
        const g = subGeometry(src, gr.start, Math.min(gr.count, total - gr.start)).applyMatrix4(m.matrixWorld);
        let b = buckets.get(mat);
        if (!b) buckets.set(mat, (b = { geos: [], shadow: false }));
        b.geos.push(g);
        b.shadow ||= m.castShadow;
      }
    });
    this.parked.clear();
    for (const [mat, b] of buckets) {
      const g = mergeGeometries(b.geos, false);
      if (!g) continue;
      g.computeBoundingSphere();
      const mesh = new T.Mesh(g, mat);
      mesh.name = 'parked:' + (mat.type || 'mat');
      mesh.castShadow = b.shadow;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.parked.add(mesh);
    }
    this.parked.userData.stats = { meshesBefore: before, meshesAfter: this.parked.children.length };
  }
  laneZ(x: number, dir: number, lane: number) {
    const s = this.spans.get(Math.floor(x)) || [-9.3, 8.4];
    const zc = (s[0] + s[1]) / 2;
    if (lane === 1) return dir > 0 ? s[1] - 2.6 - 1.65 : s[0] + 2.6 + 1.65;
    return dir > 0 ? zc + 0.3 + 1.55 : zc - 0.3 - 1.55;
  }
  update(dt: number, t: number) {
    const x0 = HERO.x0 - 80,
      x1 = HERO.x1 + 80;
    for (const c of this.cars) {
      // follow the vehicle ahead in the same lane
      let gap = Infinity;
      for (const o of this.cars) {
        if (o === c || o.dir !== c.dir || o.lane !== c.lane) continue;
        const d = (o.x - c.x) * c.dir;
        if (d > 0 && d < gap) gap = d - (o.len + c.len) / 2;
      }
      const target = gap < 4 ? 0 : gap < 14 ? (c.vmax * (gap - 4)) / 10 : c.vmax;
      const acc = target > c.v ? 2.2 : 6;
      c.v += Math.sign(target - c.v) * Math.min(Math.abs(target - c.v), acc * dt);
      c.x += c.v * c.dir * dt;
      if (c.x > x1) c.x = x0;
      if (c.x < x0) c.x = x1;
      const z = this.laneZ(c.x, c.dir, c.lane);
      c.z += (z - c.z) * Math.min(1, dt * 2);
      if (Math.abs(c.z - z) > 3) c.z = z;
      c.mesh.position.set(c.x, 0, c.z);
      c.mesh.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      if (c.brake) c.brake.visible = target < c.v - 0.5 || c.v < 0.5;
      for (const w of c.mesh.userData.wheels as T.Object3D[]) w.rotation.x += (c.v * dt) / 0.33;
    }
    void t;
  }

  // ---------------------------------------------------------------- vehicle geometry (local: +z forward, +x left)
  vehicle(kind: Kind, paint: number, moving: boolean) {
    const g = new T.Group();
    const glass = new MeshBuilder(),
      trim = new MeshBuilder(),
      light = new MeshBuilder(),
      brake = new MeshBuilder();
    const col = kind === 'taxi' ? lin(0xf2b705) : kind === 'bus' ? lin(0xe8e9ea) : lin(paint);
    const sp = SPECS[kind];
    const { W, L, H, clear } = sp;
    // lofted body (smooth, with glasshouse, pillars, wheel arches and a dark underside), shared per kind
    const lofted = new T.Mesh(bodyGeometry(kind), [this.paintMat(col), this.mats.glass, this.mats.trimDark]);
    lofted.castShadow = true;
    lofted.receiveShadow = true;
    g.add(lofted);
    const deckF = pl(sp.deck, 1);
    // bumpers, grille, mirrors
    trim.box([0, clear + 0.06, L / 2 - 0.02], [1, 0, 0], [0, 0, 1], W * 0.92, 0.24, 0.14, lin(0x1a1a1b));
    trim.box([0, clear + 0.06, -L / 2 + 0.02], [1, 0, 0], [0, 0, 1], W * 0.92, 0.24, 0.14, lin(0x1a1a1b));
    if (kind !== 'bus') {
      trim.box([0, clear + 0.32, L / 2 + 0.01], [1, 0, 0], [0, 0, 1], W * 0.42, Math.max(0.12, deckF - clear - 0.42), 0.05, lin(0x0d0d0e));
      const zMirror = -L / 2 + sp.wsBase * L - 0.12;
      for (const s of [-1, 1]) trim.box([s * (W / 2 + 0.07), pl(sp.belt, sp.wsBase) + 0.05, zMirror], [1, 0, 0], [0, 0, 1], 0.12, 0.1, 0.16, col);
    } else {
      // generic two-tone city bus (no fleet livery): dark skirt, windscreen on the flat front
      trim.box([0, clear + 0.25, 0], [1, 0, 0], [0, 0, 1], W + 0.01, 0.45, L - 0.4, lin(0x2b2d31));
      glass.box([0, 1.95, L / 2 + 0.005], [1, 0, 0], [0, 0, 1], W - 0.25, 1.75, 0.04, [1, 1, 1]);
      light.box([0, H - 0.25, L / 2 + 0.03], [1, 0, 0], [0, 0, 1], W - 0.5, 0.25, 0.03, scale3(lin(0xffb84a), moving ? 2.5 : 0.2));
    }
    if (kind === 'taxi') {
      trim.box([0, H, -0.1], [1, 0, 0], [0, 0, 1], 0.7, 0.28, 0.32, lin(0xf2f2ee));
      light.box([0, H + 0.04, -0.1], [1, 0, 0], [0, 0, 1], 0.6, 0.18, 0.34, scale3(lin(0xfff3c0), moving ? 3 : 0.4));
    }
    // lights: head (white), tail (dim red), brake (bright red, shown when slowing)
    const yl = kind === 'bus' ? 0.75 : Math.max(clear + 0.4, pl(SPECS[kind].deck, 1) - 0.1);
    for (const s of [-1, 1]) {
      const xl = s * (W / 2 - 0.32);
      light.box([xl, yl, L / 2 + 0.01], [1, 0, 0], [0, 0, 1], 0.38, 0.14, 0.04, scale3(lin(0xfff1dc), moving ? 9 : 0.3));
      light.box([xl, yl + 0.05, -L / 2 - 0.01], [1, 0, 0], [0, 0, 1], 0.32, 0.12, 0.04, scale3(lin(0xff1a12), moving ? 2.2 : 0.25));
      brake.box([xl, yl + 0.05, -L / 2 - 0.02], [1, 0, 0], [0, 0, 1], 0.33, 0.13, 0.04, scale3(lin(0xff1a12), 8));
    }
    const add = (b: MeshBuilder, m: T.Material, shadow = true) => {
      if (!b.count) return null;
      const me = new T.Mesh(b.build(), m);
      me.castShadow = shadow;
      me.receiveShadow = true;
      g.add(me);
      return me;
    };
    add(glass, this.mats.glass);
    add(trim, this.mats.trim);
    add(light, this.mats.light, false);
    const bm = add(brake, this.mats.light, false);
    if (bm) bm.visible = false;
    g.userData.brake = bm;
    // wheels
    const wheels: T.Object3D[] = [];
    const wr = kind === 'bus' ? 0.5 : 0.34;
    const wgeo = wheelGeo(wr, kind === 'bus' ? 0.3 : 0.23);
    const axles = kind === 'bus' ? [L / 2 - 2.4, -L / 2 + 3.2] : [L / 2 - 0.95, -L / 2 + 1.0];
    for (const az of axles)
      for (const s of [-1, 1]) {
        const w = new T.Mesh(wgeo, this.mats.rubber);
        w.position.set(s * (W / 2 - 0.12), wr, az);
        w.castShadow = true;
        g.add(w);
        wheels.push(w);
      }
    g.userData.wheels = wheels;
    return g;
  }
}

/** Indexed copy of a range of a geometry's triangles with a fixed attribute set (position, normal, uv, color). */
function subGeometry(src: T.BufferGeometry, start: number, count: number) {
  const P = src.attributes.position,
    N = src.attributes.normal,
    U = src.attributes.uv,
    C = src.attributes.color;
  const idx = src.index;
  const remap = new Map<number, number>();
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    col: number[] = [],
    out: number[] = [];
  for (let i = start; i < start + count; i++) {
    const v = idx ? idx.getX(i) : i;
    let k = remap.get(v);
    if (k === undefined) {
      k = remap.size;
      remap.set(v, k);
      pos.push(P.getX(v), P.getY(v), P.getZ(v));
      if (N) nor.push(N.getX(v), N.getY(v), N.getZ(v));
      else nor.push(0, 1, 0);
      if (U) uv.push(U.getX(v), U.getY(v));
      else uv.push(0, 0);
      if (C) col.push(C.getX(v), C.getY(v), C.getZ(v));
      else col.push(1, 1, 1);
    }
    out.push(k);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.setIndex(out);
  return g;
}

/** NYC rule: no parking within 15 ft (4.6 m) of a hydrant on the same curb. */
function nearHydrant(x: number, len: number, side: number, hyd: [number, number][]) {
  return hyd.some((h) => Math.abs(h[0] - x) < 4.6 + len / 2 && Math.abs(h[1]) > 6 && Math.abs(h[1]) < 20 && Math.sign(h[1]) === (side === 0 ? -1 : 1));
}

function sideBand(s: number, W: number, z0: number, z1: number, y0: number, y1: number): Parameters<MeshBuilder['quad']> {
  const x = s * (W / 2 + 0.01);
  const P = (z: number, y: number): V3 => [x, y, z];
  return s > 0
    ? [P(z0, y0), P(z1, y0), P(z1, y1), P(z0, y1), [1, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]]
    : [P(z1, y0), P(z0, y0), P(z0, y1), P(z1, y1), [-1, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]];
}

/** Side profile (z forward, y up) extruded across width W, with the top edge slightly rounded in. */
function extrude(m: MeshBuilder, prof: [number, number][], W: number, c: V3) {
  const n = prof.length;
  const hw = W / 2;
  // sides
  for (const s of [-1, 1]) {
    const cx = s * hw;
    for (let i = 1; i < n - 1; i++) {
      const a = prof[0],
        b = prof[i],
        d = prof[i + 1];
      const A: V3 = [cx, a[1], a[0]],
        Bv: V3 = [cx, b[1], b[0]],
        D: V3 = [cx, d[1], d[0]];
      // fan triangulation (profiles are convex)
      if (s > 0) m.tri(A, D, Bv, [1, 0, 0], [a[0], a[1], d[0], d[1], b[0], b[1]], c);
      else m.tri(A, Bv, D, [-1, 0, 0], [a[0], a[1], b[0], b[1], d[0], d[1]], c);
    }
  }
  // skin around the profile
  for (let i = 0; i < n; i++) {
    const a = prof[i],
      b = prof[(i + 1) % n];
    const dz = b[0] - a[0],
      dy = b[1] - a[1];
    const l = Math.hypot(dz, dy) || 1;
    // outward normal of a counter-clockwise profile in (z, y)
    const nrm: V3 = [0, -dz / l, dy / l];
    m.quad([-hw, a[1], a[0]], [hw, a[1], a[0]], [hw, b[1], b[0]], [-hw, b[1], b[0]], nrm, [0, 0, W, 0, W, l, 0, l], c);
  }
}

const _wheels: Record<string, T.BufferGeometry> = {};
function wheelGeo(r: number, w: number) {
  const k = r + ':' + w;
  if (_wheels[k]) return _wheels[k];
  const g = new T.CylinderGeometry(r, r, w, 22, 1);
  g.rotateZ(Math.PI / 2);
  const c = new Float32Array(g.attributes.position.count * 3).fill(1);
  // rim: lighter disc on the outer faces
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const rr = Math.hypot(p.getY(i), p.getZ(i));
    const v = rr < r * 0.62 ? 4.5 : 1;
    c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v;
  }
  g.setAttribute('color', new T.BufferAttribute(c, 3));
  return (_wheels[k] = g);
}

// ---------------------------------------------------------------- lofted bodies
// Each kind is a side profile sampled at stations s (0 = rear, 1 = front): belt line height, deck (hood / trunk) height,
// and how much of the glasshouse stands at that station (hc: 0 none, 1 full roof; the ramps are the windshield and
// the rear window). Generic proportions of a mid-size sedan, a compact SUV, a minivan-height van and a 40-ft bus.
type PL = [number, number][];
type Spec = { W: number; L: number; H: number; clear: number; wr: number; axles: number[]; belt: PL; deck: PL; hc: PL; wsBase: number; pillars: number[]; tumble: number; sideGlass: [number, number] };
const SEDAN: Spec = {
  W: 1.82, L: 4.75, H: 1.44, clear: 0.16, wr: 0.33, axles: [-1.38, 1.42],
  belt: [[0, 0.9], [1, 0.86]],
  deck: [[0, 0.72], [0.025, 0.9], [0.2, 0.93], [0.72, 0.9], [0.95, 0.8], [1, 0.68]],
  hc: [[0, 0], [0.19, 0], [0.35, 1], [0.6, 1], [0.745, 0], [1, 0]], wsBase: 0.745,
  pillars: [0.475], tumble: 0.2, sideGlass: [0.2, 0.75],
};
const SPECS: Record<Kind, Spec> = {
  sedan: SEDAN,
  taxi: { ...SEDAN, H: 1.5, W: 1.85 },
  suv: {
    W: 1.95, L: 4.9, H: 1.78, clear: 0.22, wr: 0.37, axles: [-1.45, 1.42],
    belt: [[0, 1.08], [1, 1.04]],
    deck: [[0, 0.95], [0.02, 1.08], [0.06, 1.1], [0.76, 1.08], [0.96, 0.98], [1, 0.84]],
    hc: [[0, 0], [0.03, 0], [0.09, 1], [0.62, 1], [0.775, 0], [1, 0]], wsBase: 0.775,
    pillars: [0.27, 0.5], tumble: 0.16, sideGlass: [0.06, 0.78],
  },
  van: {
    W: 2.0, L: 5.4, H: 2.1, clear: 0.2, wr: 0.36, axles: [-1.7, 1.7],
    belt: [[0, 1.1], [1, 1.05]],
    deck: [[0, 1.0], [0.02, 1.08], [0.84, 1.08], [0.97, 0.96], [1, 0.82]],
    hc: [[0, 1], [0.7, 1], [0.86, 0], [1, 0]], wsBase: 0.86,
    pillars: [], tumble: 0.08, sideGlass: [0.6, 0.86],
  },
  bus: {
    W: 2.59, L: 12.2, H: 3.1, clear: 0.32, wr: 0.5, axles: [-3.7, 3.7],
    belt: [[0, 1.25], [1, 1.25]],
    deck: [[0, 1.25], [1, 1.25]],
    hc: [[0, 1], [1, 1]], wsBase: 0.99,
    pillars: [0.12, 0.22, 0.32, 0.42, 0.52, 0.62, 0.72, 0.82, 0.92], tumble: 0.06, sideGlass: [0.02, 0.98],
  },
};

function pl(p: PL, s: number) {
  if (s <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++)
    if (s <= p[i][0]) {
      const t = (s - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
      return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t;
    }
  return p[p.length - 1][1];
}

const _bodies: Partial<Record<Kind, T.BufferGeometry>> = {};
/** Lofted body: groups 0 paint, 1 glass, 2 dark trim (underside, pillars). Local +z forward, y up. */
function bodyGeometry(kind: Kind) {
  if (_bodies[kind]) return _bodies[kind]!;
  const sp = SPECS[kind];
  const { W, L, H, clear, wr } = sp;
  const NS = kind === 'bus' ? 64 : 48;
  const pos: number[] = [];
  const idx: number[][] = [[], [], []];
  const ring: number[][] = [];
  const hcs: number[] = [];
  const RP = 11; // points per side, centre to centre
  for (let j = 0; j <= NS; j++) {
    const s = j / NS;
    const z = -L / 2 + s * L;
    const e = Math.abs(2 * s - 1);
    const end = kind === 'bus' ? 0.985 : 0.9;
    const f = e > end ? Math.sqrt(Math.max(0, 1 - ((e - end) / (1 - end)) ** 2 * 0.3)) : 1; // rounded corners in plan
    const hw = (W / 2) * f;
    const h = pl(sp.hc, s);
    const belt = pl(sp.belt, s);
    const deck = pl(sp.deck, s);
    let y6 = h > 0.001 ? belt : Math.min(belt, deck);
    // wheel arches: the side panel's lower edge follows a circle around each wheel
    let yb = clear + (e > 0.95 ? 0.08 : 0);
    for (const a of sp.axles) {
      const dz = z - a,
        R = wr + 0.1;
      if (Math.abs(dz) < R) yb = Math.max(yb, Math.min(y6 - 0.16, wr + Math.sqrt(R * R - dz * dz) - 0.02));
    }
    y6 = Math.max(y6, yb + 0.16);
    const y4 = (yb + y6) / 2;
    const deckP: [number, number][] = [
      [hw - 0.05, Math.max(deck, y6)],
      [hw - 0.16, Math.max(deck, y6) + 0.015],
      [hw * 0.45, Math.max(deck, y6) + 0.03],
      [0, Math.max(deck, y6) + 0.035],
    ];
    const cabP: [number, number][] = [
      [hw - 0.07, belt + 0.03],
      [hw - sp.tumble, H - 0.07],
      [hw - sp.tumble - 0.1, H - 0.01],
      [0, H],
    ];
    const pts: [number, number][] = [
      [0, yb],
      [hw - 0.1, yb],
      [hw - 0.03, yb + 0.03],
      [hw, Math.min(yb + 0.1, y4 - 0.02)],
      [hw + 0.012, y4],
      [hw, y6 - 0.04],
      [hw - 0.02, y6],
      ...deckP.map((d, i) => [d[0] + (cabP[i][0] - d[0]) * h, d[1] + (cabP[i][1] - d[1]) * h] as [number, number]),
    ];
    const r: number[] = [];
    const push = (x: number, y: number) => {
      pos.push(x, y, z);
      return pos.length / 3 - 1;
    };
    for (let i = 0; i < RP; i++) r.push(push(pts[i][0], pts[i][1]));
    for (let i = RP - 2; i >= 1; i--) r.push(push(-pts[i][0], pts[i][1]));
    ring.push(r);
    hcs.push(h);
  }
  const n = ring[0].length;
  for (let j = 0; j < NS; j++) {
    const s = (j + 0.5) / NS;
    const h = (hcs[j] + hcs[j + 1]) / 2;
    const pillar = sp.pillars.some((p) => Math.abs(s - p) < (kind === 'bus' ? 0.006 : 0.012));
    const sideOk = s > sp.sideGlass[0] && s < sp.sideGlass[1];
    for (let k = 0; k < n; k++) {
      // right side segments are k = 0..9 (point k to k+1); the left mirrors them
      const kk = k < RP - 1 ? k : n - 1 - k;
      let g = 0;
      if (kk === 0) g = 2;
      else if (kk === 7) g = h > 0.98 ? (pillar || !sideOk ? (kind === 'van' || kind === 'bus' ? 0 : 2) : 1) : h > 0.02 ? 2 : 0;
      else if (kk >= 8) g = h > 0.02 && h < 0.98 ? 1 : 0;
      const a = ring[j][k],
        b = ring[j][(k + 1) % n],
        c = ring[j + 1][(k + 1) % n],
        d = ring[j + 1][k];
      idx[g].push(a, b, c, a, c, d);
    }
  }
  // end caps (bumper faces)
  for (const j of [0, NS]) {
    const r = ring[j];
    let cy = 0;
    for (const v of r) cy += pos[v * 3 + 1];
    pos.push(0, cy / r.length, pos[r[0] * 3 + 2]);
    const c = pos.length / 3 - 1;
    for (let k = 0; k < n; k++) {
      const a = r[k],
        b = r[(k + 1) % n];
      if (j === 0) idx[0].push(c, b, a);
      else idx[0].push(c, a, b);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  const all = [...idx[0], ...idx[1], ...idx[2]];
  geo.setIndex(all);
  geo.addGroup(0, idx[0].length, 0);
  geo.addGroup(idx[0].length, idx[1].length, 1);
  geo.addGroup(idx[0].length + idx[1].length, idx[2].length, 2);
  geo.computeVertexNormals();
  return (_bodies[kind] = geo);
}

// ---------------------------------------------------------------- templates for instanced traffic (the game's cars)
export type VehicleKind = Kind;
export type VehicleTemplate = { paint: T.BufferGeometry; glass: T.BufferGeometry; trim: T.BufferGeometry; rubber: T.BufferGeometry; head: T.BufferGeometry; tail: T.BufferGeometry; L: number; W: number };
const _templates: Partial<Record<Kind, VehicleTemplate>> = {};
/**
 * One vehicle of a kind, merged per material for instancing: paint (white; the instance colour paints it), glass,
 * trim (bumpers, grille, pillars, underside: colours baked in), rubber (tyres and rims), head and tail lights.
 */
export function vehicleTemplate(kind: Kind): VehicleTemplate {
  if (_templates[kind]) return _templates[kind]!;
  const fake = Object.create(Traffic.prototype) as Traffic;
  fake.mats = {
    paint: null as any,
    glass: new T.MeshStandardMaterial() as any,
    rubber: new T.MeshStandardMaterial({ color: 0x0e0e0f, vertexColors: true }),
    trim: new T.MeshStandardMaterial({ color: 0x222325, vertexColors: true }),
    light: new T.MeshBasicMaterial({ vertexColors: true }),
    trimDark: new T.MeshStandardMaterial({ color: 0x0c0c0d }),
  };
  const paintM = new T.MeshStandardMaterial();
  fake.paintMat = () => paintM as any;
  const g = fake.vehicle(kind, 0xffffff, true);
  g.updateMatrixWorld(true);
  const buckets: Record<string, T.BufferGeometry[]> = { paint: [], glass: [], trim: [], rubber: [], head: [], tail: [] };
  const brake = g.userData.brake as T.Mesh | null;
  g.traverse((o: any) => {
    if (!o.isMesh || o === brake) return;
    const mats: T.Material[] = Array.isArray(o.material) ? o.material : [o.material];
    const groups = Array.isArray(o.material) ? o.geometry.groups : [{ start: 0, count: o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count, materialIndex: 0 }];
    for (const gr of groups) {
      const m = mats[gr.materialIndex] as any;
      let sub = subGeometry(o.geometry, gr.start, gr.count);
      sub.applyMatrix4(o.matrixWorld);
      sub.deleteAttribute('uv');
      const c = sub.attributes.color as T.BufferAttribute;
      const tint = (k: T.Color, useVc: boolean) => {
        for (let i = 0; i < c.count; i++) c.setXYZ(i, (useVc ? c.getX(i) : 1) * k.r, (useVc ? c.getY(i) : 1) * k.g, (useVc ? c.getZ(i) : 1) * k.b);
      };
      if (m === paintM) {
        tint(new T.Color(1, 1, 1), false);
        buckets.paint.push(sub);
      } else if (m === fake.mats.glass) {
        tint(new T.Color(1, 1, 1), false);
        buckets.glass.push(sub);
      } else if (m === fake.mats.trim || m === fake.mats.trimDark) {
        tint(m.color, m.vertexColors);
        buckets.trim.push(sub);
      } else if (m === fake.mats.rubber) {
        tint(m.color, true);
        buckets.rubber.push(sub);
      } else if (m === fake.mats.light) {
        // split head (white, front) from tail (red, rear) by colour
        const pos = sub.attributes.position as T.BufferAttribute;
        const head: number[] = [],
          tail: number[] = [];
        const ix = sub.index!;
        for (let t = 0; t < ix.count; t += 3) {
          const v = ix.getX(t);
          (c.getZ(v) > c.getX(v) * 0.5 ? head : tail).push(ix.getX(t), ix.getX(t + 1), ix.getX(t + 2));
        }
        void pos;
        for (const [list, key] of [
          [head, 'head'],
          [tail, 'tail'],
        ] as const) {
          if (!list.length) continue;
          const h = sub.clone();
          h.setIndex(list);
          buckets[key].push(h);
        }
      }
    }
  });
  const merge = (l: T.BufferGeometry[]) => {
    if (!l.length) {
      const e = new T.BufferGeometry();
      e.setAttribute('position', new T.Float32BufferAttribute([], 3));
      return e;
    }
    const m = mergeGeometries(l, false)!;
    m.computeBoundingSphere();
    return m;
  };
  const sp = SPECS[kind];
  return (_templates[kind] = {
    paint: merge(buckets.paint),
    glass: merge(buckets.glass),
    trim: merge(buckets.trim),
    rubber: merge(buckets.rubber),
    head: merge(buckets.head),
    tail: merge(buckets.tail),
    L: sp.L,
    W: sp.W,
  });
}
export const VEHICLE_PAINTS = PAINTS;
