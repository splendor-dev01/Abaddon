// The Midtown Detention Center: the prison where arrested Destroyers serve their sentence. A real place in the game
// world (built far outside the city at PRISON_O so it never shows from the streets): cell block with six cells,
// guard office and back door with a service corridor, a walled yard with a weight bench and a loose drain.
// Layout and rules come from PRISON in rules.ts (local coordinates); this file draws it and keeps people inside walls.
import * as T from 'three';
import { CFG, GUARD_PATHS, PRISON, guardAt } from './rules';
import { YARD } from './yard';

export const PRISON_O = { x: 12000, z: 12000 };
export const inPrisonArea = (x: number, z: number) => Math.abs(x - PRISON_O.x) < 200 && Math.abs(z - PRISON_O.z) < 200;

/** Axis-aligned wall boxes in local coordinates: [x0, x1, z0, z1]. */
const WALLS: number[][] = [];
/** The office's back door: closed unless a bribe opened it for this viewer. */
const BACKDOOR = [-15.8, -15.2, -1.8, 1.8];
export const PRISON_STATE = { backdoorOpen: false, tunnelOpen: false };

const tl = new T.TextureLoader();
function tex(name: string, rx: number, ry: number, color = true) {
  const t = tl.load(import.meta.env.BASE_URL + 'assets/street/tex/' + name);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(rx, ry);
  if (color) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function mat(base: string, rx: number, ry: number, tint = '#ffffff', rough = 0.9) {
  return new T.MeshStandardMaterial({
    map: tex(base + '_d.jpg', rx, ry),
    normalMap: tex(base + '_n.jpg', rx, ry, false),
    roughness: rough,
    color: tint,
  });
}

let group: T.Group | null = null;
let backdoorMesh: T.Mesh, tunnelMesh: T.Mesh, grateMesh: T.Mesh;
const cones: T.Mesh[] = [];

/**
 * The prison's lamps. They are switched on only while the player is inside: three lights every pixel with every
 * light in the scene, wherever it is, so out in the city they would cost a lot and light nothing (see
 * setPrisonLighting).
 */
export const PRISON_LIGHTS: T.Light[] = [];
let prisonLit: boolean | null = null;
/** Inside: prison lamps on, the city's street-lamp rig off; outside: the reverse. Both setups are compiled at load. */
export function setPrisonLighting(inside: boolean, cityLights: T.Light[]) {
  if (inside === prisonLit) return;
  prisonLit = inside;
  for (const l of PRISON_LIGHTS) l.visible = inside;
  for (const l of cityLights) l.visible = !inside;
}
export function buildPrison(scene: T.Scene) {
  if (group) return group;
  const g = new T.Group();
  g.position.set(PRISON_O.x, 0, PRISON_O.z);
  g.name = 'prison';
  const wallM = mat('concrete_wall_003', 1, 1, '#c9c6bd');
  const yardWallM = mat('concrete_wall_003', 1, 1, '#a9a59c');
  const floorM = mat('dirty_concrete', 6, 6, '#8d8a84', 0.75);
  const yardM = mat('asphalt_02', 6, 6, '#77746f');
  const doorM = mat('painted_metal_shutter', 1, 1, '#5d6a72', 0.6);
  const barM = new T.MeshStandardMaterial({ color: '#3b4046', metalness: 0.85, roughness: 0.35 });
  const bedM = new T.MeshStandardMaterial({ color: '#6b7280', roughness: 0.8 });
  const mattressM = new T.MeshStandardMaterial({ color: '#a8a296', roughness: 0.95 });
  const steelM = new T.MeshStandardMaterial({ color: '#b5b9bd', metalness: 0.9, roughness: 0.25 });
  const lampM = new T.MeshBasicMaterial({ color: '#f4f7ff', toneMapped: false });

  // a wall box with its UVs scaled to metres (repeat per 3 m)
  const box = (x0: number, x1: number, z0: number, z1: number, h: number, m: T.Material, collide = true, y0 = 0) => {
    const w = x1 - x0,
      d = z1 - z0;
    const geo = new T.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv as T.BufferAttribute;
    const nrm = geo.attributes.normal as T.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      const ax = Math.abs(nrm.getX(i)),
        ay = Math.abs(nrm.getY(i));
      const su = ax > 0.5 ? d : w,
        sv = ay > 0.5 ? d : h;
      uv.setXY(i, (uv.getX(i) * su) / 3, (uv.getY(i) * sv) / 3);
    }
    const mesh = new T.Mesh(geo, m);
    mesh.position.set((x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    if (collide) WALLS.push([x0, x1, z0, z1]);
    return mesh;
  };
  // floors
  const floor = (x0: number, x1: number, z0: number, z1: number, m: T.Material) => {
    const geo = new T.PlaneGeometry(x1 - x0, z1 - z0);
    const mesh = new T.Mesh(geo, m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((x0 + x1) / 2, 0.02, (z0 + z1) / 2);
    mesh.receiveShadow = true;
    g.add(mesh);
  };
  floor(-15.5, 15.5, -6, 10.5, floorM);
  floor(-15.5, 45.5, -30, -6, yardM);
  floor(16, 45.5, -6, 10.5, floorM);
  floor(-27.5, -15.5, -2, 2, floorM);
  // a big ground slab around everything so nothing of the outside shows at the wall tops
  const outside = new T.Mesh(new T.PlaneGeometry(400, 400), new T.MeshStandardMaterial({ color: '#3d4a3a', roughness: 1 }));
  outside.rotation.x = -Math.PI / 2;
  outside.position.y = -0.02;
  g.add(outside);

  const H = 4.2,
    YH = 7;
  // cell block: outer walls and ceiling
  box(-16, 16, 10.5, 11, H, wallM); // north
  box(15.5, 16, -6, -1.6, H, wallM); // east, south of the mess-hall door
  box(15.5, 16, 1.6, 10.5, H, wallM); // east, north of it
  box(15.5, 16, -1.6, 1.6, H - 2.4, wallM, false, 2.4); // lintel
  box(-16, -15.5, 1.8, 10.5, H, wallM); // west (north of the back door)
  box(-16, -15.5, -6, -1.8, H, wallM); // west (south of it)
  box(-16, -2, -6.5, -6, H, wallM); // south, west part
  box(2, 16, -6.5, -6, H, wallM); // south, east part (the yard door is between)
  box(-2, 2, -6.5, -6, H - 2.4, wallM, false, 2.4); // lintel over the yard door
  const ceil = new T.Mesh(new T.PlaneGeometry(32, 17.5), new T.MeshStandardMaterial({ color: '#d8d6cf', roughness: 0.9 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, H, 2.25);
  g.add(ceil);
  // cells: dividing walls, bars with an open door, bunk, steel toilet
  for (let k = 0; k <= 6; k++) {
    const x = -15 + k * 5;
    if (k > 0 && k < 6) box(x - 0.15, x + 0.15, 6, 10.5, H, wallM);
  }
  for (const c of PRISON.cells) {
    // bars on the cell front (z = 6) with a 1.2 m open doorway
    for (let bx = c.x - 2.35; bx <= c.x + 2.36; bx += 0.18) {
      if (bx > c.x - 0.6 && bx < c.x + 0.6) continue;
      const bar = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, H, 6), barM);
      bar.position.set(bx, H / 2, 6);
      g.add(bar);
    }
    WALLS.push([c.x - 2.4, c.x - 0.6, 5.95, 6.05], [c.x + 0.6, c.x + 2.4, 5.95, 6.05]);
    // the open cell door, swung against the bars
    const door = new T.Mesh(new T.BoxGeometry(1.2, 2.3, 0.06), barM);
    door.position.set(c.x - 1.2, 1.15, 5.88);
    g.add(door);
    const bed = new T.Mesh(new T.BoxGeometry(0.9, 0.45, 2), bedM);
    bed.position.set(c.x + 1.6, 0.25, 9.2);
    g.add(bed);
    const mat2 = new T.Mesh(new T.BoxGeometry(0.85, 0.12, 1.9), mattressM);
    mat2.position.set(c.x + 1.6, 0.53, 9.2);
    g.add(mat2);
    WALLS.push([c.x + 1.15, c.x + 2.05, 8.2, 10.2]);
    const wc = new T.Mesh(new T.CylinderGeometry(0.22, 0.18, 0.45, 12), steelM);
    wc.position.set(c.x - 1.8, 0.23, 9.9);
    g.add(wc);
    // ceiling lamp
    const lamp = new T.Mesh(new T.BoxGeometry(1.2, 0.05, 0.25), lampM);
    lamp.position.set(c.x, H - 0.04, 8.3);
    g.add(lamp);
  }
  // hall lighting: long fluorescent strips and three lights
  for (const x of [-10, 0, 10]) {
    const strip = new T.Mesh(new T.BoxGeometry(3.4, 0.06, 0.3), lampM);
    strip.position.set(x, H - 0.04, 0);
    g.add(strip);
    const l = new T.PointLight('#eef3ff', 30, 16, 1.6);
    PRISON_LIGHTS.push(l);
    l.position.set(x, H - 0.4, 0);
    g.add(l);
  }
  // guard office: desk, chair, monitor glow
  const desk = new T.Mesh(new T.BoxGeometry(1.6, 0.8, 0.8), mat('painted_metal_shutter', 0.5, 0.5, '#4b5563', 0.5));
  desk.position.set(-14.2, 0.4, -2.6);
  desk.castShadow = true;
  g.add(desk);
  WALLS.push([-15, -13.4, -3, -2.2]);
  const screen = new T.Mesh(new T.PlaneGeometry(0.5, 0.32), new T.MeshBasicMaterial({ color: '#5fb3ff', toneMapped: false }));
  screen.position.set(-14.2, 1.05, -2.35);
  g.add(screen);
  // the back door (opens after a successful bribe) and the service corridor behind it
  backdoorMesh = new T.Mesh(new T.BoxGeometry(0.12, 2.4, 3.6), doorM);
  backdoorMesh.position.set(-15.5, 1.2, 0);
  g.add(backdoorMesh);
  box(-27.5, -15.5, 2, 2.4, 3, wallM);
  box(-27.5, -15.5, -2.4, -2, 3, wallM);
  box(-28, -27.5, -2.4, 2.4, 3, wallM);
  const cc = new T.Mesh(new T.PlaneGeometry(12, 4), new T.MeshStandardMaterial({ color: '#cfcac0' }));
  cc.rotation.x = Math.PI / 2;
  cc.position.set(-21.5, 3, 0);
  g.add(cc);
  const exitSign = new T.Mesh(new T.PlaneGeometry(1.2, 0.35), new T.MeshBasicMaterial({ map: signTex('SERVICE EXIT', '#22c55e'), toneMapped: false }));
  exitSign.position.set(-27.4, 2.5, 0);
  exitSign.rotation.y = Math.PI / 2;
  g.add(exitSign);
  const cl = new T.PointLight('#ffe7c2', 10, 10, 1.8);
  PRISON_LIGHTS.push(cl);
  cl.position.set(-21, 2.6, 0);
  g.add(cl);
  // the yard: high walls with wire on top, floodlights, a weight bench, a dumpster by the loose drain
  box(-16, 46, -30.5, -30, YH, yardWallM);
  box(45.5, 46, -30, -6, YH, yardWallM);
  box(-16, -15.5, -30, -6, YH, yardWallM);
  const wire = new T.MeshStandardMaterial({ color: '#8b9096', metalness: 0.8, roughness: 0.4 });
  for (const [x0, z0, x1, z1] of [
    [-16, -30.25, 46, -30.25],
    [45.75, -30, 45.75, -6],
    [-15.75, -30, -15.75, -6],
  ]) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const coil = new T.Mesh(new T.TorusGeometry(0.28, 0.02, 4, 8), wire);
    const n = Math.floor(len / 0.35);
    const inst = new T.InstancedMesh(coil.geometry, wire, n);
    const o = new T.Object3D();
    for (let k = 0; k < n; k++) {
      const f = k / n;
      o.position.set(x0 + (x1 - x0) * f, YH + 0.3, z0 + (z1 - z0) * f);
      o.rotation.set(0, Math.atan2(x1 - x0, z1 - z0), 0);
      o.updateMatrix();
      inst.setMatrixAt(k, o.matrix);
    }
    g.add(inst);
  }
  for (const [x, z] of [
    [-14, -29],
    [14, -29],
    [0, -6.8],
    [30, -29],
    [44, -8],
  ]) {
    const head = new T.Mesh(new T.BoxGeometry(0.6, 0.25, 0.3), lampM);
    head.position.set(x, YH - 0.5, z);
    g.add(head);
    const l = new T.SpotLight('#fff3dc', 200, 40, 0.9, 0.5, 1.4);
    PRISON_LIGHTS.push(l);
    l.position.set(x, YH - 0.6, z);
    l.target.position.set(x > 20 ? 34 : x * 0.3, 0, -18);
    g.add(l, l.target);
  }
  const bench = new T.Group();
  const benchPad = new T.Mesh(new T.BoxGeometry(0.4, 0.12, 1.4), mattressM);
  benchPad.position.y = 0.5;
  const rack = new T.Mesh(new T.BoxGeometry(1.6, 0.05, 0.05), steelM);
  rack.position.set(0, 1.1, -0.5);
  const plates = new T.Mesh(new T.CylinderGeometry(0.22, 0.22, 0.08, 16), barM);
  plates.rotation.z = Math.PI / 2;
  plates.position.set(0.75, 1.1, -0.5);
  const plates2 = plates.clone();
  plates2.position.x = -0.75;
  bench.add(benchPad, rack, plates, plates2);
  bench.position.set(PRISON.distract.x, 0, PRISON.distract.z);
  g.add(bench);
  WALLS.push([PRISON.distract.x - 0.3, PRISON.distract.x + 0.3, PRISON.distract.z - 0.8, PRISON.distract.z + 0.8]);
  const dump = new T.Mesh(new T.BoxGeometry(1.9, 1.3, 1.1), new T.MeshStandardMaterial({ color: '#2f5d3a', roughness: 0.6, metalness: 0.4 }));
  dump.position.set(PRISON.tunnel.x + 0.4, 0.65, PRISON.tunnel.z - 1.3);
  dump.castShadow = true;
  g.add(dump);
  WALLS.push([PRISON.tunnel.x - 0.55, PRISON.tunnel.x + 1.35, PRISON.tunnel.z - 1.85, PRISON.tunnel.z - 0.75]);
  grateMesh = new T.Mesh(new T.CircleGeometry(0.55, 16), new T.MeshStandardMaterial({ color: '#2a2d31', metalness: 0.7, roughness: 0.5 }));
  grateMesh.rotation.x = -Math.PI / 2;
  grateMesh.position.set(PRISON.tunnel.x, 0.04, PRISON.tunnel.z);
  g.add(grateMesh);
  tunnelMesh = new T.Mesh(new T.CircleGeometry(0.62, 20), new T.MeshBasicMaterial({ color: '#000000' }));
  tunnelMesh.rotation.x = -Math.PI / 2;
  tunnelMesh.position.set(PRISON.tunnel.x, 0.045, PRISON.tunnel.z);
  tunnelMesh.visible = false;
  g.add(tunnelMesh);
  // a basketball hoop on the yard wall
  const pole = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 3.2, 8), barM);
  pole.position.set(0, 1.6, -29.6);
  const board = new T.Mesh(new T.BoxGeometry(1.4, 0.9, 0.05), new T.MeshStandardMaterial({ color: '#e5e7eb' }));
  board.position.set(0, 3.3, -29.5);
  const hoop = new T.Mesh(new T.TorusGeometry(0.23, 0.02, 6, 16), new T.MeshStandardMaterial({ color: '#ea580c' }));
  hoop.rotation.x = Math.PI / 2;
  hoop.position.set(0, 3.0, -29.2);
  g.add(pole, board, hoop);
  buildMessAndYard(g, box, wallM, floorM, barM, steelM, mattressM, lampM, H);
  // signs
  const s1 = new T.Mesh(new T.PlaneGeometry(4.2, 0.6), new T.MeshBasicMaterial({ map: signTex('MIDTOWN DETENTION CENTER · BLOCK C', '#e5e7eb'), toneMapped: false }));
  s1.position.set(0, 3.5, 10.45);
  s1.rotation.y = Math.PI;
  g.add(s1);
  // guards' sight: a faint wedge on the floor in front of each guard
  for (let i = 0; i < GUARD_PATHS.length; i++) {
    const half = Math.acos(CFG.guardFov);
    const cone = new T.Mesh(
      new T.CircleGeometry(CFG.guardSight, 20, -half, half * 2),
      new T.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.08, depthWrite: false }),
    );
    cone.rotation.x = -Math.PI / 2;
    cone.position.y = 0.05;
    g.add(cone);
    cones.push(cone);
  }
  scene.add(g);
  group = g;
  return g;
}
function signTex(text: string, color: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 80;
  const x = c.getContext('2d');
  x.fillStyle = '#111317';
  x.fillRect(0, 0, 512, 80);
  x.font = '700 34px "Instrument Sans",system-ui,sans-serif';
  x.fillStyle = color;
  x.textAlign = 'center';
  x.fillText(text, 256, 52);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
/** Per frame: doors, tunnel, guard sight wedges. */
export function updPrison(now: number, distractUntil: number, distractStart: number) {
  if (!group) return;
  backdoorMesh.position.z = PRISON_STATE.backdoorOpen ? 3.2 : 0;
  tunnelMesh.visible = PRISON_STATE.tunnelOpen;
  grateMesh.visible = !PRISON_STATE.tunnelOpen;
  for (let i = 0; i < cones.length; i++) {
    const p = guardAt(i, now, distractUntil, distractStart);
    cones[i].position.set(p.x, 0.05, p.z);
    // CircleGeometry's wedge is centred on +x of its plane; after the -90 degree tilt that is world +x
    cones[i].rotation.z = Math.atan2(-p.dz, p.dx);
  }
}
/** Keep a character (radius r) out of the walls; local positions relative to PRISON_O. */
export function prisonSlide(f: { x: number; z: number }, dx: number, dz: number, r = 0.4) {
  let x = f.x - PRISON_O.x + dx,
    z = f.z - PRISON_O.z + dz;
  const boxes = PRISON_STATE.backdoorOpen ? WALLS : [...WALLS, BACKDOOR];
  for (let it = 0; it < 2; it++)
    for (const [x0, x1, z0, z1] of boxes) {
      const cx = Math.max(x0, Math.min(x1, x)),
        cz = Math.max(z0, Math.min(z1, z));
      const ddx = x - cx,
        ddz = z - cz,
        d = Math.hypot(ddx, ddz);
      if (d < r) {
        if (d > 1e-4) {
          x = cx + (ddx / d) * r;
          z = cz + (ddz / d) * r;
        } else {
          // centre inside the box: push out along the shortest side
          const pushes = [x - x0, x1 - x, z - z0, z1 - z];
          const m = Math.min(...pushes);
          if (m === pushes[0]) x = x0 - r;
          else if (m === pushes[1]) x = x1 + r;
          else if (m === pushes[2]) z = z0 - r;
          else z = z1 + r;
        }
      }
    }
  // outer bounds (the corridor only reaches west of the hall through the door)
  x = Math.max(-27.2, Math.min(YARD.bounds.x1 - 0.4, x));
  z = Math.max(-29.6, Math.min(10.2, z));
  f.x = x + PRISON_O.x;
  f.z = z + PRISON_O.z;
}

/* ------------------------------------------------------------------ Block D: mess hall, dayroom, the big yard */
type BoxFn = (x0: number, x1: number, z0: number, z1: number, h: number, m: T.Material, collide?: boolean, y0?: number) => T.Mesh;
let tvScreen: T.MeshBasicMaterial | null = null;
let tvCanvas: HTMLCanvasElement | null = null;
/** Where the yard's basketball is drawn (set by the inmates' code each frame). */
export const BALL = { mesh: null as T.Mesh | null };
function buildMessAndYard(
  g: T.Group,
  box: BoxFn,
  wallM: T.Material,
  floorM: T.Material,
  barM: T.Material,
  steelM: T.Material,
  padM: T.Material,
  lampM: T.Material,
  H: number,
) {
  // the hall: north and east walls, the south wall with the door out to the yard
  const D = YARD.doors.my;
  box(16, 46, 10.5, 11, H, wallM);
  box(45.5, 46, -6, 10.5, H, wallM);
  box(16, D.x - 1.5, -6.5, -6, H, wallM);
  box(D.x + 1.5, 46, -6.5, -6, H, wallM);
  box(D.x - 1.5, D.x + 1.5, -6.5, -6, H - 2.4, wallM, false, 2.4);
  const ceil = new T.Mesh(new T.PlaneGeometry(30, 17), new T.MeshStandardMaterial({ color: '#d8d6cf', roughness: 0.9 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(31, H, 2.25);
  g.add(ceil);
  // a low half-wall between mess and dayroom, open in the middle
  const half = new T.MeshStandardMaterial({ color: '#7c8a96', roughness: 0.7 });
  box(32.8, 33.1, -6, -2.4, 1.1, half);
  box(32.8, 33.1, 6.4, 10.5, 1.1, half);
  for (const x of [20, 26, 32, 39]) {
    const strip = new T.Mesh(new T.BoxGeometry(3.4, 0.06, 0.3), lampM);
    strip.position.set(x, H - 0.04, 2);
    g.add(strip);
  }
  for (const x of [23, 39]) {
    const l = new T.PointLight('#eef3ff', 34, 18, 1.6);
    PRISON_LIGHTS.push(l);
    l.position.set(x, H - 0.4, 2);
    g.add(l);
  }
  const tableM = new T.MeshStandardMaterial({ color: '#9aa3ab', metalness: 0.6, roughness: 0.35 });
  const trayM = new T.MeshStandardMaterial({ color: '#c46a2b', roughness: 0.6 });
  const foodM = new T.MeshStandardMaterial({ color: '#d9c7a0', roughness: 0.9 });
  const cupM = new T.MeshStandardMaterial({ color: '#f1f1ee', roughness: 0.5 });
  const legG = new T.CylinderGeometry(0.04, 0.04, 0.74, 6);
  // mess tables: steel tops on a pedestal, a bench each side, trays laid where people sit
  for (const t of YARD.messTables) {
    const top = new T.Mesh(new T.BoxGeometry(3, 0.05, 0.9), tableM);
    top.position.set(t.x, 0.76, t.z);
    top.castShadow = top.receiveShadow = true;
    g.add(top);
    for (const lx of [-1.2, 1.2]) {
      const leg = new T.Mesh(legG, barM);
      leg.position.set(t.x + lx, 0.37, t.z);
      g.add(leg);
    }
    for (const sz of [-0.78, 0.78]) {
      const bench = new T.Mesh(new T.BoxGeometry(3, 0.06, 0.32), tableM);
      bench.position.set(t.x, 0.45, t.z + sz);
      bench.castShadow = true;
      g.add(bench);
      for (const lx of [-1.2, 1.2]) {
        const leg = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.45, 6), barM);
        leg.position.set(t.x + lx, 0.225, t.z + sz);
        g.add(leg);
      }
      for (const n of [-1, 0, 1]) {
        const tray = new T.Mesh(new T.BoxGeometry(0.42, 0.025, 0.3), trayM);
        tray.position.set(t.x + n, 0.795, t.z + sz * 0.42);
        const food = new T.Mesh(new T.CylinderGeometry(0.08, 0.09, 0.04, 10), foodM);
        food.position.set(t.x + n - 0.08, 0.82, t.z + sz * 0.42);
        const cup = new T.Mesh(new T.CylinderGeometry(0.04, 0.035, 0.11, 10), cupM);
        cup.position.set(t.x + n + 0.13, 0.86, t.z + sz * 0.42);
        g.add(tray, food, cup);
      }
    }
    WALLS.push([t.x - 1.5, t.x + 1.5, t.z - 0.45, t.z + 0.45]);
  }
  // the serving counter: steel top, hot pans under a sneeze guard
  const C = YARD.counter;
  box(C.x0, C.x1, C.z0, C.z1, 0.9, new T.MeshStandardMaterial({ color: '#6b7178', metalness: 0.5, roughness: 0.45 }));
  const ctop = new T.Mesh(new T.BoxGeometry(C.x1 - C.x0, 0.04, C.z1 - C.z0 + 0.1), steelM);
  ctop.position.set((C.x0 + C.x1) / 2, 0.92, (C.z0 + C.z1) / 2);
  g.add(ctop);
  const panM = [
    new T.MeshStandardMaterial({ color: '#c9a35a', roughness: 0.8 }),
    new T.MeshStandardMaterial({ color: '#7a3d22', roughness: 0.8 }),
    new T.MeshStandardMaterial({ color: '#5f7d3a', roughness: 0.8 }),
    new T.MeshStandardMaterial({ color: '#e8e0c8', roughness: 0.8 }),
  ];
  for (let k = 0; k < 8; k++) {
    const pan = new T.Mesh(new T.BoxGeometry(0.9, 0.06, 0.5), panM[k % 4]);
    pan.position.set(C.x0 + 1.2 + k * 1.35, 0.95, (C.z0 + C.z1) / 2);
    g.add(pan);
  }
  const guard = new T.Mesh(new T.BoxGeometry(C.x1 - C.x0, 0.5, 0.02), new T.MeshStandardMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.25, roughness: 0.05 }));
  guard.position.set((C.x0 + C.x1) / 2, 1.3, C.z0 + 0.05);
  g.add(guard);
  const trays = new T.Mesh(new T.BoxGeometry(0.44, 0.35, 0.32), trayM);
  trays.position.set(C.x0 - 0.5, 1.07, (C.z0 + C.z1) / 2);
  g.add(trays);
  // dayroom: two round card tables with stools and cards, a TV on the wall with chairs, payphones
  for (const t of YARD.cardTables) {
    const top = new T.Mesh(new T.CylinderGeometry(0.6, 0.6, 0.05, 20), tableM);
    top.position.set(t.x, 0.74, t.z);
    top.castShadow = true;
    const ped = new T.Mesh(new T.CylinderGeometry(0.07, 0.25, 0.72, 10), barM);
    ped.position.set(t.x, 0.36, t.z);
    g.add(top, ped);
    for (let n = 0; n < 4; n++) {
      const a = (n / 4) * Math.PI * 2 + 0.4;
      const stool = new T.Mesh(new T.CylinderGeometry(0.19, 0.19, 0.05, 12), tableM);
      stool.position.set(t.x + Math.sin(a) * 0.95, 0.45, t.z + Math.cos(a) * 0.95);
      const sp = new T.Mesh(new T.CylinderGeometry(0.04, 0.04, 0.45, 6), barM);
      sp.position.set(stool.position.x, 0.225, stool.position.z);
      g.add(stool, sp);
      const card = new T.Mesh(new T.BoxGeometry(0.06, 0.004, 0.09), cupM);
      card.position.set(t.x + Math.sin(a) * 0.4, 0.77, t.z + Math.cos(a) * 0.4);
      card.rotation.y = a;
      g.add(card);
    }
    WALLS.push([t.x - 0.55, t.x + 0.55, t.z - 0.55, t.z + 0.55]);
  }
  tvCanvas = document.createElement('canvas');
  tvCanvas.width = 128;
  tvCanvas.height = 72;
  const tvTex = new T.CanvasTexture(tvCanvas);
  tvTex.colorSpace = T.SRGBColorSpace;
  tvScreen = new T.MeshBasicMaterial({ map: tvTex, toneMapped: false });
  const tvBody = new T.Mesh(new T.BoxGeometry(0.12, 0.8, 1.35), new T.MeshStandardMaterial({ color: '#111', roughness: 0.4 }));
  tvBody.position.set(YARD.tv.x - 0.06, 2.3, YARD.tv.z);
  const tvGlass = new T.Mesh(new T.PlaneGeometry(1.24, 0.7), tvScreen);
  tvGlass.position.set(YARD.tv.x - 0.13, 2.3, YARD.tv.z);
  tvGlass.rotation.y = -Math.PI / 2;
  const cage = new T.Mesh(new T.BoxGeometry(0.3, 0.95, 1.5), new T.MeshStandardMaterial({ color: '#333', wireframe: true }));
  cage.position.set(YARD.tv.x - 0.15, 2.3, YARD.tv.z);
  g.add(tvBody, tvGlass, cage);
  const chairM = new T.MeshStandardMaterial({ color: '#2f4a6b', roughness: 0.6 });
  for (const [cx, cz] of [
    [41, 0.6],
    [41, 2.4],
    [42.6, 1.5],
    [39.4, 1.5],
  ]) {
    const seat = new T.Mesh(new T.BoxGeometry(0.45, 0.05, 0.45), chairM);
    seat.position.set(cx, 0.45, cz);
    const back = new T.Mesh(new T.BoxGeometry(0.05, 0.45, 0.45), chairM);
    back.position.set(cx - 0.22, 0.7, cz);
    g.add(seat, back);
    for (const [lx, lz] of [
      [-0.19, -0.19],
      [0.19, -0.19],
      [-0.19, 0.19],
      [0.19, 0.19],
    ]) {
      const leg = new T.Mesh(new T.CylinderGeometry(0.015, 0.015, 0.45, 5), barM);
      leg.position.set(cx + lx, 0.225, cz + lz);
      g.add(leg);
    }
  }
  for (const ph of YARD.phones) {
    const body = new T.Mesh(new T.BoxGeometry(0.32, 0.5, 0.14), new T.MeshStandardMaterial({ color: '#9aa0a6', metalness: 0.7, roughness: 0.35 }));
    body.position.set(ph.x, 1.45, 10.42);
    const hand = new T.Mesh(new T.BoxGeometry(0.06, 0.22, 0.06), new T.MeshStandardMaterial({ color: '#111' }));
    hand.position.set(ph.x - 0.2, 1.48, 10.36);
    const hood = new T.Mesh(new T.BoxGeometry(0.7, 0.04, 0.4), barM);
    hood.position.set(ph.x, 1.95, 10.3);
    g.add(body, hand, hood);
  }
  for (const [t, x, z, r] of [
    ['MESS HALL', 24, 10.45, Math.PI],
    ['DAYROOM · LIGHTS OUT 22:00', 39.5, 10.45, Math.PI],
  ] as [string, number, number, number][]) {
    const sg = new T.Mesh(new T.PlaneGeometry(3.2, 0.5), new T.MeshBasicMaterial({ map: signTex(t, '#e5e7eb'), toneMapped: false }));
    sg.position.set(x, 3.4, z);
    sg.rotation.y = r;
    g.add(sg);
  }
  // the yard's basketball court, painted on the asphalt, with a hoop on the east wall
  const Ct = YARD.court;
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  const x = cv.getContext('2d')!;
  x.fillStyle = '#5a6d82';
  x.fillRect(0, 0, 512, 512);
  x.strokeStyle = '#f3f1e8';
  x.lineWidth = 6;
  x.strokeRect(8, 8, 496, 496);
  // the key and three-point arc at the east end (canvas +x maps to world +x)
  x.strokeRect(512 - 8 - 150, 256 - 70, 150, 140);
  x.beginPath();
  x.arc(512 - 8 - 150, 256, 70, Math.PI / 2, (3 * Math.PI) / 2);
  x.stroke();
  x.beginPath();
  x.arc(512 - 8 - 20, 256, 230, Math.PI / 2, (3 * Math.PI) / 2);
  x.stroke();
  x.beginPath();
  x.moveTo(8, 8);
  x.lineTo(8, 504);
  x.stroke();
  const courtT = new T.CanvasTexture(cv);
  courtT.colorSpace = T.SRGBColorSpace;
  const court = new T.Mesh(new T.PlaneGeometry(Ct.x1 - Ct.x0, Ct.z1 - Ct.z0), new T.MeshStandardMaterial({ map: courtT, roughness: 0.85 }));
  court.rotation.x = -Math.PI / 2;
  court.position.set((Ct.x0 + Ct.x1) / 2, 0.03, (Ct.z0 + Ct.z1) / 2);
  court.receiveShadow = true;
  g.add(court);
  const hoopPole = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 3.3, 8), barM);
  hoopPole.position.set(YARD.hoop.x, 1.65, YARD.hoop.z);
  const board = new T.Mesh(new T.BoxGeometry(0.05, 1.05, 1.8), new T.MeshStandardMaterial({ color: '#eef0f2' }));
  board.position.set(YARD.hoop.x - 0.25, 3.35, YARD.hoop.z);
  const rim = new T.Mesh(new T.TorusGeometry(0.23, 0.02, 6, 18), new T.MeshStandardMaterial({ color: '#ea580c', metalness: 0.4 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.set(YARD.hoop.x - 0.55, 3.05, YARD.hoop.z);
  const net = new T.Mesh(new T.CylinderGeometry(0.22, 0.14, 0.4, 12, 1, true), new T.MeshStandardMaterial({ color: '#ffffff', wireframe: true }));
  net.position.set(YARD.hoop.x - 0.55, 2.83, YARD.hoop.z);
  g.add(hoopPole, board, rim, net);
  WALLS.push([YARD.hoop.x - 0.1, YARD.hoop.x + 0.1, YARD.hoop.z - 0.1, YARD.hoop.z + 0.1]);
  const ball = new T.Mesh(new T.SphereGeometry(0.12, 14, 10), new T.MeshStandardMaterial({ color: '#c2561a', roughness: 0.7 }));
  ball.castShadow = true;
  ball.position.set(36, 0.12, -18);
  g.add(ball);
  BALL.mesh = ball;
  // bleachers along the south wall: three aluminium tiers on a frame
  const B = YARD.bleachers;
  const alu = new T.MeshStandardMaterial({ color: '#b9bec4', metalness: 0.75, roughness: 0.35 });
  for (let k = 0; k < 3; k++) {
    const plank = new T.Mesh(new T.BoxGeometry(B.x1 - B.x0, 0.05, 0.32), alu);
    plank.position.set((B.x0 + B.x1) / 2, 0.42 + k * 0.42, B.z - 0.15 - k * 0.48);
    plank.castShadow = true;
    g.add(plank);
  }
  for (let bx = B.x0 + 0.2; bx <= B.x1; bx += 2.4) {
    const fr = new T.Mesh(new T.BoxGeometry(0.06, 1.3, 1.4), barM);
    fr.position.set(bx, 0.65, B.z - 0.65);
    g.add(fr);
  }
  WALLS.push([B.x0, B.x1, B.z - 1.4, B.z]);
  // pull-up bar
  const P = YARD.pullup;
  for (const dx of [-0.65, 0.65]) {
    const post = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 2.4, 8), barM);
    post.position.set(P.x + dx, 1.2, P.z);
    g.add(post);
  }
  const pbar = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, 1.4, 8), steelM);
  pbar.rotation.z = Math.PI / 2;
  pbar.position.set(P.x, 2.35, P.z);
  g.add(pbar);
  WALLS.push([P.x - 0.7, P.x - 0.6, P.z - 0.05, P.z + 0.05], [P.x + 0.6, P.x + 0.7, P.z - 0.05, P.z + 0.05]);
  // a few yard benches and a water fountain
  for (const [bx, bz] of [
    [-4, -29.4],
    [8, -29.4],
  ]) {
    const seat = new T.Mesh(new T.BoxGeometry(2, 0.06, 0.4), padM);
    seat.position.set(bx, 0.45, bz);
    g.add(seat);
    WALLS.push([bx - 1, bx + 1, bz - 0.2, bz + 0.2]);
  }
  const fountain = new T.Mesh(new T.BoxGeometry(0.5, 0.95, 0.4), steelM);
  fountain.position.set(17, 0.48, -6.8);
  g.add(fountain);
  WALLS.push([16.75, 17.25, -7, -6.5]);
}
let tvT = 0;
/** The dayroom TV: a game on, the picture cutting every few seconds. */
export function updPrisonTv(now: number) {
  if (!tvCanvas || !tvScreen || now - tvT < 0.25) return;
  tvT = now;
  const x = tvCanvas.getContext('2d')!;
  const shot = Math.floor(now / 4) % 3;
  if (shot === 0) {
    x.fillStyle = '#2f7a3a';
    x.fillRect(0, 0, 128, 72);
    x.strokeStyle = '#e8f5e9';
    x.lineWidth = 1;
    x.strokeRect(6, 6, 116, 60);
    x.beginPath();
    x.moveTo(64, 6);
    x.lineTo(64, 66);
    x.stroke();
    for (let k = 0; k < 10; k++) {
      x.fillStyle = k < 5 ? '#1d4ed8' : '#dc2626';
      const px = 20 + ((k * 37 + now * (k % 2 ? 9 : -7)) % 90 + 90) % 90,
        py = 12 + ((k * 23 + now * 4) % 48);
      x.fillRect(px, py, 3, 5);
    }
  } else if (shot === 1) {
    x.fillStyle = '#1e293b';
    x.fillRect(0, 0, 128, 72);
    x.fillStyle = '#e2e8f0';
    x.font = '700 13px system-ui';
    x.fillText('LIVE  2 - 1', 22, 40);
  } else {
    x.fillStyle = '#4b5563';
    x.fillRect(0, 0, 128, 72);
    x.fillStyle = '#f59e0b';
    x.fillRect(48 + Math.sin(now * 3) * 10, 22, 30, 36);
  }
  x.fillStyle = '#0f172a';
  x.fillRect(0, 62, 128, 10);
  x.fillStyle = '#fbbf24';
  x.font = '8px system-ui';
  x.fillText('CITY SPORTS · HIGHLIGHTS', 4 - (now * 12) % 60, 70);
  (tvScreen.map as T.CanvasTexture).needsUpdate = true;
}
