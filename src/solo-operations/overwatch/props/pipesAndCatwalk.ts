import * as THREE from 'three';
import { clamp } from '../prng';
import { AABBCollider, ExportableAssetEntry, MaterialLibrary, WalkableRamp } from '../types';

export interface PipesBuildResult {
  group: THREE.Group;
  colliders: AABBCollider[];
  ramps: WalkableRamp[];
  exportables: ExportableAssetEntry[];
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = true,
  receive = true,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

/**
 * Adds a horizontal straight pipe with periodic bolted flange collars and strut supports.
 */
function addStraightPipe(
  parent: THREE.Object3D,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  y: number,
  radius: number,
  mat: THREE.Material,
  mats: MaterialLibrary,
  withSupports = true,
  flangeSpacing = 2.6,
) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return;

  const angle = Math.atan2(dx, dz);
  const geo = new THREE.CylinderGeometry(radius, radius, len, 12);
  geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
  mesh.rotation.y = angle;
  mesh.castShadow = radius >= 0.05;
  mesh.receiveShadow = true;
  parent.add(mesh);

  // Bolted flange rings
  const count = Math.floor(len / flangeSpacing);
  const flangeGeo = new THREE.CylinderGeometry(radius * 1.38, radius * 1.38, 0.045, 12);
  flangeGeo.rotateX(Math.PI / 2);
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1);
    const f = new THREE.Mesh(flangeGeo, mats.steelDark);
    f.position.set(x1 + dx * t, y, z1 + dz * t);
    f.rotation.y = angle;
    parent.add(f);
  }

  // Rubber/steel rooftop pillow-block supports
  if (withSupports && y < 0.9) {
    const supCount = Math.max(2, Math.floor(len / 2.2) + 1);
    for (let i = 0; i < supCount; i++) {
      const t = i / (supCount - 1);
      const sx = x1 + dx * t;
      const sz = z1 + dz * t;
      addBox(parent, radius * 2.1, y - radius * 0.6, 0.12, mats.rubberBlack, sx, (y - radius * 0.6) / 2, sz, false, true);
    }
  }
}

/**
 * Adds a vertical pipe riser segment.
 */
function addVerticalPipe(
  parent: THREE.Object3D,
  x: number,
  z: number,
  yBottom: number,
  yTop: number,
  radius: number,
  mat: THREE.Material,
  mats: MaterialLibrary,
) {
  const h = yTop - yBottom;
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, h, 12), mat);
  mesh.position.set(x, (yBottom + yTop) / 2, z);
  mesh.castShadow = radius >= 0.045;
  mesh.receiveShadow = true;
  parent.add(mesh);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.5, radius * 1.6, 0.08, 12), mats.steelDark);
  collar.position.set(x, yBottom + 0.04, z);
  parent.add(collar);
}

/**
 * Adds a realistic red industrial gate valve with spoked handwheel.
 */
function addGateValve(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  mats: MaterialLibrary,
  scale = 1,
) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  // Valve bonnet body & stem
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 10), mats.steelDark);
  g.add(body);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8), mats.galvanizedDuct);
  stem.position.y = 0.2;
  g.add(stem);

  // Red spoked wheel
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 8, 16), mats.pipeRed);
  wheel.rotation.x = Math.PI / 2;
  wheel.position.y = 0.32;
  wheel.castShadow = true;
  g.add(wheel);

  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.26, 6), mats.pipeRed);
    spoke.rotation.z = Math.PI / 2;
    spoke.rotation.y = (i * Math.PI) / 3;
    spoke.position.y = 0.32;
    g.add(spoke);
  }
  parent.add(g);
}

/**
 * Builds a walkable galvanized diamond-plate steel crossover catwalk over the SE pipe chase.
 * Oriented along the Z axis (ramps rise from Z = 4.25 -> 5.2, flat bridge 5.2 -> 6.4, ramp down 6.4 -> 7.35).
 */
function buildCrossoverCatwalk(
  centerX: number,
  centerZ: number,
  mats: MaterialLibrary,
): { group: THREE.Group; ramp: WalkableRamp } {
  const g = new THREE.Group();
  g.name = 'PROP_Catwalk_CrossoverBridge';
  g.position.set(centerX, 0, centerZ);

  const width = 1.9;
  const deckH = 0.52;
  const flatLen = 1.24;
  const rampLen = 1.05;
  const rampAngle = Math.atan2(deckH, rampLen);
  const rampHyp = Math.hypot(deckH, rampLen);

  // Flat top diamond-plate platform
  addBox(g, width, 0.06, flatLen, mats.diamondPlate, 0, deckH - 0.03, 0, true, true);
  // Side steel stringer skirts with subtle hazard edge stripe
  addBox(g, 0.06, 0.14, flatLen, mats.steelDark, -width / 2, deckH - 0.05, 0, true, true);
  addBox(g, 0.06, 0.14, flatLen, mats.steelDark, width / 2, deckH - 0.05, 0, true, true);
  addBox(g, 0.015, 0.08, flatLen, mats.hazardStripe, -width / 2 - 0.032, deckH - 0.05, 0, false, false);
  addBox(g, 0.015, 0.08, flatLen, mats.hazardStripe, width / 2 + 0.032, deckH - 0.05, 0, false, false);

  // 4 vertical steel support legs flanking the pipe chase
  for (const lx of [-width / 2 + 0.05, width / 2 - 0.05]) {
    for (const lz of [-flatLen / 2 + 0.06, flatLen / 2 - 0.06]) {
      addBox(g, 0.075, deckH, 0.075, mats.steelDark, lx, deckH / 2, lz, true, true);
      addBox(g, 0.16, 0.025, 0.16, mats.galvanizedDark, lx, 0.012, lz, false, true);
    }
  }

  // North (-Z) and South (+Z) sloped diamond-plate ramps with stepped tread bars
  for (const dir of [-1, 1]) {
    const rPivot = new THREE.Group();
    rPivot.position.set(0, deckH / 2, dir * (flatLen / 2 + rampLen / 2));
    rPivot.rotation.x = dir * rampAngle;
    addBox(rPivot, width, 0.055, rampHyp, mats.diamondPlate, 0, -0.02, 0, true, true);
    // Side stringers
    addBox(rPivot, 0.05, 0.12, rampHyp, mats.steelDark, -width / 2, 0, 0, true, true);
    addBox(rPivot, 0.05, 0.12, rampHyp, mats.steelDark, width / 2, 0, 0, true, true);
    // Anti-slip traction ribs
    for (let s = -2; s <= 2; s++) {
      addBox(rPivot, width - 0.12, 0.016, 0.035, mats.hazardYellow, 0, 0.015, s * 0.2, false, false);
    }
    g.add(rPivot);
  }

  // Safety yellow tubular handrails along both sides (following ramp slope!)
  const railH = 0.96;
  const railR = 0.022;
  for (const side of [-1, 1]) {
    const rx = side * (width / 2 + 0.02);
    // Posts on deck corners & ramp bases
    const postCoords: Array<[number, number]> = [
      [-flatLen / 2 - rampLen + 0.06, 0],
      [-flatLen / 2, deckH],
      [flatLen / 2, deckH],
      [flatLen / 2 + rampLen - 0.06, 0],
    ];
    for (const [pz, py] of postCoords) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(railR, railR, railH, 8), mats.hazardYellow);
      post.position.set(rx, py + railH / 2, pz);
      post.castShadow = true;
      g.add(post);
    }
    // Connect consecutive post tops and mid-rails
    for (let i = 0; i < postCoords.length - 1; i++) {
      const [z0, y0] = postCoords[i];
      const [z1, y1] = postCoords[i + 1];
      for (const hOff of [railH, railH * 0.52]) {
        const p0 = new THREE.Vector3(rx, y0 + hOff, z0);
        const p1 = new THREE.Vector3(rx, y1 + hOff, z1);
        const d = new THREE.Vector3().subVectors(p1, p0);
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(railR, railR, d.length(), 8), mats.hazardYellow);
        seg.position.copy(p0).addScaledVector(d, 0.5);
        seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
        seg.castShadow = true;
        g.add(seg);
      }
    }
  }

  const zStart = centerZ - flatLen / 2 - rampLen;
  const zFlat0 = centerZ - flatLen / 2;
  const zFlat1 = centerZ + flatLen / 2;
  const zEnd = centerZ + flatLen / 2 + rampLen;

  const ramp: WalkableRamp = {
    id: 'ramp-catwalk-se',
    minX: centerX - width / 2 + 0.05,
    maxX: centerX + width / 2 - 0.05,
    minZ: zStart - 0.12,
    maxZ: zEnd + 0.12,
    surface: 'metal',
    getHeight(_x: number, z: number) {
      if (z <= zFlat0) {
        return clamp((z - zStart) / rampLen, 0, 1) * deckH;
      }
      if (z >= zFlat1) {
        return clamp((zEnd - z) / rampLen, 0, 1) * deckH;
      }
      return deckH;
    },
  };

  return { group: g, ramp };
}

/**
 * Adds a smooth flexible black rubber cable along 3D control points.
 */
function addFlexibleCable(
  parent: THREE.Object3D,
  points: Array<[number, number, number]>,
  radius: number,
  mat: THREE.Material,
  segments = 28,
) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const geo = new THREE.TubeGeometry(curve, segments, radius, 6, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

/**
 * Builds all rooftop piping, conduits, booster pumps, roof drains, cables, and crossover catwalk.
 */
export function buildPipesAndCatwalk(mats: MaterialLibrary): PipesBuildResult {
  const group = new THREE.Group();
  group.name = 'ENV_Piping_And_Catwalk';

  const colliders: AABBCollider[] = [];
  const ramps: WalkableRamp[] = [];
  const exportables: ExportableAssetEntry[] = [];

  // 1. Perimeter Chilled-Water & Gas Pipe Run along South & West parapets (tucked tightly against parapet)
  const pipeRack = new THREE.Group();
  pipeRack.name = 'PROP_PipeRack_Main';

  // South parapet run between Bulkhead A (-7.8) and Bulkhead B (0.8) and east to SE corner
  addStraightPipe(pipeRack, -7.8, 10.18, 0.8, 10.18, 0.34, 0.085, mats.pipeAluminum, mats);
  addStraightPipe(pipeRack, -7.8, 10.18, 0.8, 10.18, 0.58, 0.075, mats.pipeAluminum, mats, false);
  addStraightPipe(pipeRack, -7.8, 10.22, 0.8, 10.22, 0.8, 0.038, mats.pipeYellow, mats, false);
  addGateValve(pipeRack, -5.2, 0.58, 10.18, mats, 0.85);
  addGateValve(pipeRack, -0.6, 0.34, 10.18, mats, 0.85);

  // SE parapet run (behind Bulkhead B east to SE corner)
  addStraightPipe(pipeRack, 4.4, 10.18, 13.25, 10.18, 0.36, 0.085, mats.pipeAluminum, mats);
  addStraightPipe(pipeRack, 4.4, 10.18, 13.25, 10.18, 0.62, 0.04, mats.pipeYellow, mats, false);
  // Vertical risers in SE corner with red valves
  addVerticalPipe(pipeRack, 13.15, 9.95, 0, 1.35, 0.09, mats.pipeAluminum, mats);
  addVerticalPipe(pipeRack, 12.82, 9.95, 0, 1.15, 0.075, mats.pipeBlue, mats);
  addGateValve(pipeRack, 13.15, 0.85, 9.76, mats, 0.9);

  // West parapet chilled-water run connecting AHU-01 south toward Bulkhead A
  addStraightPipe(pipeRack, -13.28, -9.2, -13.28, 4.2, 0.32, 0.075, mats.pipeAluminum, mats);
  addStraightPipe(pipeRack, -13.28, -9.2, -13.28, 4.2, 0.56, 0.04, mats.pipeYellow, mats, false);
  addStraightPipe(pipeRack, -13.28, -9.2, -13.28, 4.2, 0.74, 0.022, mats.galvanizedDark, mats, false);
  // Route neatly high overhead / tight against NW parapet into AHU-01 north-west corner (keeps 1.7m floor lane clear!)
  addStraightPipe(pipeRack, -13.28, -10.16, -10.4, -10.16, 0.34, 0.075, mats.pipeAluminum, mats);
  addVerticalPipe(pipeRack, -10.4, -10.16, 0.34, 2.38, 0.075, mats.pipeAluminum, mats);
  addStraightPipe(pipeRack, -10.4, -10.16, -10.4, -8.3, 2.38, 0.075, mats.pipeAluminum, mats, false);

  // North parapet EMT electrical conduit bundle (West of NE overlook)
  addStraightPipe(pipeRack, -13.28, -10.28, 1.1, -10.28, 0.42, 0.026, mats.galvanizedDark, mats, false);
  addStraightPipe(pipeRack, -13.28, -10.28, 1.1, -10.28, 0.56, 0.022, mats.galvanizedDark, mats, false);
  addStraightPipe(pipeRack, -13.28, -10.28, 1.1, -10.28, 0.7, 0.036, mats.pipeYellow, mats, false);

  // 2. Low SE Surface Pipe Chase crossing from Bulkhead B (X = 4.4) to East Parapet (X = 13.35) at Z = 5.8
  addStraightPipe(pipeRack, 4.4, 5.62, 13.3, 5.62, 0.24, 0.095, mats.pipeAluminum, mats);
  addStraightPipe(pipeRack, 4.4, 5.86, 13.3, 5.86, 0.24, 0.095, mats.pipeAluminum, mats);
  addStraightPipe(pipeRack, 4.4, 6.08, 13.3, 6.08, 0.22, 0.048, mats.pipeYellow, mats);
  addGateValve(pipeRack, 5.4, 0.28, 5.62, mats, 0.95);
  addGateValve(pipeRack, 11.4, 0.28, 5.86, mats, 0.95);
  // Subtle hazard warning cross-sleepers under pipe chase
  for (const sx of [5.2, 6.4, 10.1, 11.8, 12.9]) {
    addBox(pipeRack, 0.16, 0.1, 0.78, mats.steelDark, sx, 0.05, 5.84, false, true);
  }
  // Vertical manifold risers entering East parapet side
  addVerticalPipe(pipeRack, 13.28, 5.62, 0, 0.95, 0.095, mats.pipeAluminum, mats);
  addVerticalPipe(pipeRack, 13.28, 5.86, 0, 0.95, 0.095, mats.pipeAluminum, mats);

  // 3. Compact Twin Chiller Booster Pumps tucked inside SE Maintenance Nook
  const buildPump = (px: number, pz: number) => {
    addBox(pipeRack, 0.95, 0.14, 0.62, mats.concreteDark, px, 0.07, pz, true, true);
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.56, 14), mats.pipeBlue);
    motor.rotation.z = Math.PI / 2;
    motor.position.set(px - 0.1, 0.34, pz);
    motor.castShadow = true;
    pipeRack.add(motor);
    const volute = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.18, 14), mats.steelDark);
    volute.rotation.x = Math.PI / 2;
    volute.position.set(px + 0.26, 0.34, pz);
    volute.castShadow = true;
    pipeRack.add(volute);
    addVerticalPipe(pipeRack, px + 0.26, pz, 0.48, 0.95, 0.05, mats.pipeAluminum, mats);
  };
  buildPump(5.9, 8.6);
  buildPump(7.1, 8.6);

  // Yellow-striped protective safety bollards beside Bulkhead B corner & catwalk approach
  for (const [bx, bz] of [
    [4.95, 5.1],
    [6.85, 4.15],
    [9.55, 4.15],
  ]) {
    const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.88, 10), mats.hazardYellow);
    bol.position.set(bx, 0.44, bz);
    bol.castShadow = true;
    bol.receiveShadow = true;
    pipeRack.add(bol);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.071, 0.071, 0.14, 10), mats.rubberBlack);
    band.position.set(bx, 0.72, bz);
    pipeRack.add(band);
    addBox(pipeRack, 0.22, 0.03, 0.22, mats.steelDark, bx, 0.015, bz, false, true);
  }

  group.add(pipeRack);
  exportables.push({
    id: 'prop-pipe-rack',
    name: 'Piping & Valve Assembly',
    category: 'Piping',
    description: 'Insulated aluminum chilled-water pipes, yellow gas lines, bolted flanges, red gate valves & booster pumps.',
    sourceFile: 'src/scene/props/pipesAndCatwalk.ts',
    node: pipeRack,
  });

  // Pipe chase colliders leaving clean 2.0m gap for the crossover catwalk at X ∈ [7.2, 9.2]
  colliders.push(
    { id: 'col-pipechase-w', label: 'SE Pipe Chase West', minX: 4.4, maxX: 7.12, minZ: 5.38, maxZ: 6.26, maxY: 0.7, category: 'pipe' },
    { id: 'col-pipechase-e', label: 'SE Pipe Chase East', minX: 9.28, maxX: 13.45, minZ: 5.38, maxZ: 6.26, maxY: 0.7, category: 'pipe' },
    { id: 'col-pumps-se', label: 'Booster Pumps SE', minX: 5.35, maxX: 7.65, minZ: 8.2, maxZ: 9.0, maxY: 0.95, category: 'pipe' },
    { id: 'col-south-pipes', label: 'South Parapet Pipe Run', minX: -7.8, maxX: 13.4, minZ: 9.92, maxZ: 10.45, maxY: 0.95, category: 'pipe' },
  );

  // 4. Walkable Diamond-Plate Crossover Catwalk at (8.2, 0, 5.8)
  const catwalk = buildCrossoverCatwalk(8.2, 5.8, mats);
  group.add(catwalk.group);
  ramps.push(catwalk.ramp);
  exportables.push({
    id: 'prop-catwalk',
    name: 'Crossover Catwalk Bridge',
    category: 'Piping',
    description: 'Walkable diamond-plate steel ramp bridge with traction ribs, hazard skirt & safety-yellow handrails.',
    sourceFile: 'src/scene/props/pipesAndCatwalk.ts',
    node: catwalk.group,
  });

  // Thin catwalk side-rail colliders so player stays on the bridge width while walking over
  colliders.push(
    { id: 'col-catwalk-rail-l', label: 'Catwalk Rail West', minX: 7.1, maxX: 7.26, minZ: 4.18, maxZ: 7.42, maxY: 1.4, category: 'pipe' },
    { id: 'col-catwalk-rail-r', label: 'Catwalk Rail East', minX: 9.14, maxX: 9.3, minZ: 4.18, maxZ: 7.42, maxY: 1.4, category: 'pipe' },
  );

  // 5. Cast-iron roof drain strainers sitting in damp low spots
  const drainCoords: Array<[number, number]> = [
    [-5.9, 3.6],
    [2.7, -1.7],
    [10.1, -6.1],
    [-2.0, 5.3],
  ];
  for (const [dx, dz] of drainCoords) {
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.025, 14), mats.steelDark);
    rim.position.set(dx, 0.014, dz);
    group.add(rim);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      mats.grate,
    );
    dome.position.set(dx, 0.02, dz);
    group.add(dome);
  }

  // 6. Flexible rubber umbilical power cables (Generator -> Signal Terminal -> North Parapet)
  addFlexibleCable(
    group,
    [
      [-2.5, 0.22, -7.8],
      [-1.95, 0.03, -7.4],
      [-1.4, 0.025, -6.7],
      [-0.75, 0.03, -6.35],
      [-0.35, 0.18, -6.25],
    ],
    0.028,
    mats.rubberBlack,
  );
  addFlexibleCable(
    group,
    [
      [-2.5, 0.22, -7.55],
      [-1.85, 0.028, -7.15],
      [-1.15, 0.025, -6.9],
      [-0.45, 0.15, -6.5],
    ],
    0.02,
    mats.hazardYellow,
  );
  addFlexibleCable(
    group,
    [
      [0.85, 0.18, -6.75],
      [0.92, 0.025, -8.1],
      [0.55, 0.025, -9.6],
      [0.2, 0.45, -10.3],
    ],
    0.022,
    mats.rubberBlack,
  );

  return { group, colliders, ramps, exportables };
}
