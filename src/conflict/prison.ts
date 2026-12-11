// The Midtown Detention Center: the prison where arrested Destroyers serve their sentence. A real place in the game
// world (built far outside the city at PRISON_O so it never shows from the streets): cell block with six cells,
// guard office and back door with a service corridor, a walled yard with a weight bench and a loose drain.
// Layout and rules come from PRISON in rules.ts (local coordinates); this file draws it and keeps people inside walls.
import * as T from 'three';
import { CFG, GUARD_PATHS, PRISON, guardAt } from './rules';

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
  floor(-15.5, 15.5, -30, -6, yardM);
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
  box(15.5, 16, -6, 10.5, H, wallM); // east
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
  box(-16, 16, -30.5, -30, YH, yardWallM);
  box(15.5, 16, -30, -6, YH, yardWallM);
  box(-16, -15.5, -30, -6, YH, yardWallM);
  const wire = new T.MeshStandardMaterial({ color: '#8b9096', metalness: 0.8, roughness: 0.4 });
  for (const [x0, z0, x1, z1] of [
    [-16, -30.25, 16, -30.25],
    [15.75, -30, 15.75, -6],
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
  ]) {
    const head = new T.Mesh(new T.BoxGeometry(0.6, 0.25, 0.3), lampM);
    head.position.set(x, YH - 0.5, z);
    g.add(head);
    const l = new T.SpotLight('#fff3dc', 200, 40, 0.9, 0.5, 1.4);
    PRISON_LIGHTS.push(l);
    l.position.set(x, YH - 0.6, z);
    l.target.position.set(x * 0.3, 0, -18);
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
  x = Math.max(-27.2, Math.min(15.2, x));
  z = Math.max(-29.6, Math.min(10.2, z));
  f.x = x + PRISON_O.x;
  f.z = z + PRISON_O.z;
}
