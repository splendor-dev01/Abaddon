import * as THREE from 'three';
import { AABBCollider, ExportableAssetEntry, MaterialLibrary } from '../types';

export interface ArchitectureBuildResult {
  group: THREE.Group;
  buildingSkirt: THREE.Group;
  beacons: Array<{ mat: THREE.MeshStandardMaterial; sprite: THREE.Sprite; phase: number }>;
  swayNodes: Array<{ node: THREE.Object3D; phase: number; amp: number }>;
  warmLightPositions: THREE.Vector3[];
  colliders: AABBCollider[];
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
  name?: string,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  if (name) m.name = name;
  parent.add(m);
  return m;
}

/**
 * Builds a realistic tubular galvanized steel guardrail between two horizontal points.
 */
function buildGuardrailRun(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  baseY: number,
  height: number,
  mats: MaterialLibrary,
  withToeBoard = true,
  postSpacing = 1.65,
): THREE.Group {
  const g = new THREE.Group();
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);

  g.position.set(x1, baseY, z1);
  g.rotation.y = angle;

  const railMat = mats.galvanizedDark;
  const railRadius = 0.024;
  const topY = height;
  const midY = height * 0.54;

  // Top & mid cylindrical rails
  const railGeo = new THREE.CylinderGeometry(railRadius, railRadius, len, 8);
  railGeo.rotateX(Math.PI / 2);

  const topRail = new THREE.Mesh(railGeo, railMat);
  topRail.position.set(0, topY, len / 2);
  topRail.castShadow = true;
  g.add(topRail);

  const midRail = new THREE.Mesh(railGeo, railMat);
  midRail.position.set(0, midY, len / 2);
  g.add(midRail);

  if (withToeBoard) {
    addBox(g, 0.022, 0.11, len, mats.steelDark, 0, 0.06, len / 2, false, true);
  }

  // Vertical stanchion posts with bolted steel baseplates
  const posts = Math.max(2, Math.round(len / postSpacing) + 1);
  const postGeo = new THREE.CylinderGeometry(0.022, 0.022, height, 8);
  const plateGeo = new THREE.BoxGeometry(0.11, 0.018, 0.11);
  for (let i = 0; i < posts; i++) {
    const pz = (i / (posts - 1)) * len;
    const post = new THREE.Mesh(postGeo, railMat);
    post.position.set(0, height / 2, pz);
    post.castShadow = true;
    g.add(post);

    const plate = new THREE.Mesh(plateGeo, mats.steelDark);
    plate.position.set(0, 0.009, pz);
    g.add(plate);
  }
  return g;
}

/**
 * Builds a concrete parapet segment with sloped galvanized coping cap & seam clips.
 */
function buildParapetSegment(
  w: number,
  h: number,
  d: number,
  x: number,
  z: number,
  mats: MaterialLibrary,
  alongAxis: 'x' | 'z',
  withLightningRods = true,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const wall = addBox(g, w, h, d, mats.concrete, 0, h / 2, 0, true, true);
  // Scale UVs proportionally to world length so concrete formwork never stretches on long parapets
  const uv = wall.geometry.getAttribute('uv') as THREE.BufferAttribute;
  const segLen = alongAxis === 'x' ? w : d;
  const uScale = Math.max(0.5, segLen / 5.2);
  const vScale = Math.max(0.25, h / 2.6);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
  }
  uv.needsUpdate = true;
  // Metal flashing base strip along inner/outer bottom
  addBox(g, w + 0.04, 0.07, d + 0.04, mats.galvanizedDark, 0, 0.035, 0, false, true);
  // Overhanging galvanized coping cap
  addBox(g, w + 0.09, 0.065, d + 0.09, mats.copingMetal, 0, h + 0.032, 0, true, true);

  // Coping expansion seam clips
  const len = alongAxis === 'x' ? w : d;
  const count = Math.max(2, Math.floor(len / 2.8));
  for (let i = 1; i < count; i++) {
    const offset = -len / 2 + (i / count) * len;
    if (alongAxis === 'x') {
      addBox(g, 0.055, 0.078, d + 0.105, mats.steelDark, offset, h + 0.035, 0, false, false);
    } else {
      addBox(g, w + 0.105, 0.078, 0.055, mats.steelDark, 0, h + 0.035, offset, false, false);
    }
  }

  // Copper lightning-rod air terminals (subtle architectural realism)
  if (withLightningRods && len >= 4.0) {
    const rods = Math.max(1, Math.floor(len / 7.5));
    const rodGeo = new THREE.CylinderGeometry(0.008, 0.012, 0.42, 6);
    for (let i = 0; i < rods; i++) {
      const offset = -len / 2 + ((i + 0.5) / rods) * len;
      const rod = new THREE.Mesh(rodGeo, mats.copper);
      if (alongAxis === 'x') rod.position.set(offset, h + 0.27, 0);
      else rod.position.set(0, h + 0.27, offset);
      g.add(rod);
    }
  }
  return g;
}

/**
 * Builds a caged industrial vertical wall sconce lamp.
 */
function buildBulkheadLamp(
  mats: MaterialLibrary,
  warm = true,
): { group: THREE.Group; halo: THREE.Sprite } {
  const g = new THREE.Group();
  addBox(g, 0.24, 0.14, 0.06, mats.steelDark, 0, 0, 0, false, true);
  const lens = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.08, 0.08),
    warm ? mats.emissiveWarmBulb : mats.emissiveCoolBulb,
  );
  lens.position.set(0, 0, 0.045);
  g.add(lens);
  // Protective top hood & cage bars
  addBox(g, 0.26, 0.025, 0.14, mats.steelDark, 0, 0.07, 0.05, false, false);
  for (const bx of [-0.06, 0, 0.06]) {
    addBox(g, 0.012, 0.12, 0.012, mats.steelDark, bx, 0, 0.095, false, false);
  }
  const haloMat = new THREE.SpriteMaterial({
    map: mats.softGlowTexture,
    color: warm ? '#ffaa55' : '#cce4ff',
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(1.15, 0.85, 1);
  halo.position.set(0, 0, 0.12);
  halo.userData = { excludeFromExport: true };
  g.add(halo);
  return { group: g, halo };
}

/**
 * Builds a realistic fire-rated steel access door assembly (single or double leaf).
 */
function buildAccessDoor(mats: MaterialLibrary, doubleLeaf: boolean): THREE.Group {
  const g = new THREE.Group();
  const doorW = doubleLeaf ? 1.84 : 1.02;
  const doorH = 2.14;
  const frameT = 0.08;

  // Recessed hollow-metal door frame
  addBox(g, frameT, doorH + frameT, 0.22, mats.steelDark, -doorW / 2 - frameT / 2, (doorH + frameT) / 2, 0.04, true, true);
  addBox(g, frameT, doorH + frameT, 0.22, mats.steelDark, doorW / 2 + frameT / 2, (doorH + frameT) / 2, 0.04, true, true);
  addBox(g, doorW + frameT * 2, frameT, 0.22, mats.steelDark, 0, doorH + frameT / 2, 0.04, true, true);
  // Aluminum threshold plate
  addBox(g, doorW + 0.12, 0.03, 0.28, mats.galvanizedDuct, 0, 0.015, 0.06, false, true);

  const leaves = doubleLeaf ? 2 : 1;
  const leafW = doubleLeaf ? doorW / 2 - 0.015 : doorW;

  for (let i = 0; i < leaves; i++) {
    const lx = doubleLeaf ? (i === 0 ? -leafW / 2 - 0.01 : leafW / 2 + 0.01) : 0;
    // Steel slab leaf
    addBox(g, leafW, doorH - 0.02, 0.07, mats.steelDoor, lx, doorH / 2 + 0.01, 0.03, true, true);
    // Stainless steel kickplate along bottom
    addBox(g, leafW - 0.06, 0.26, 0.015, mats.galvanizedDuct, lx, 0.16, 0.07, false, true);
    // Narrow wired-glass vision lite with warm stairwell glow
    const vx = doubleLeaf ? lx + (i === 0 ? 0.2 : -0.2) : lx + 0.22;
    addBox(g, 0.19, 0.56, 0.03, mats.steelDark, vx, 1.56, 0.062, false, false);
    addBox(g, 0.14, 0.5, 0.018, mats.doorVisionGlass, vx, 1.56, 0.072, false, false);
    // Horizontal panic crash bar
    addBox(g, leafW * 0.68, 0.055, 0.075, mats.galvanizedDuct, lx, 0.98, 0.095, false, true);
    addBox(g, 0.05, 0.09, 0.06, mats.steelDark, lx - leafW * 0.32, 0.98, 0.075, false, false);
    addBox(g, 0.05, 0.09, 0.06, mats.steelDark, lx + leafW * 0.32, 0.98, 0.075, false, false);
    // Exterior heavy hinges
    const hx = doubleLeaf ? (i === 0 ? -doorW / 2 : doorW / 2) : -doorW / 2;
    for (const hy of [0.35, 1.1, 1.85]) {
      addBox(g, 0.045, 0.11, 0.045, mats.steelDark, hx, hy, 0.08, false, false);
    }
  }

  // Center mullion astragal on double door
  if (doubleLeaf) {
    addBox(g, 0.035, doorH, 0.04, mats.steelDark, 0, doorH / 2, 0.07, false, true);
  }

  // Sloped steel rain hood canopy above door
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(doorW + 0.56, 0.06, 0.68),
    mats.steelDark,
  );
  canopy.position.set(0, doorH + 0.24, 0.34);
  canopy.rotation.x = 0.16;
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  g.add(canopy);
  // Diagonal canopy support tie rods
  const tieGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.72, 6);
  for (const sx of [-doorW / 2 - 0.16, doorW / 2 + 0.16]) {
    const tie = new THREE.Mesh(tieGeo, mats.steelDark);
    tie.position.set(sx, doorH + 0.45, 0.28);
    tie.rotation.x = -0.82;
    g.add(tie);
  }

  // Electronic RFID keypad reader beside door
  addBox(g, 0.09, 0.14, 0.04, mats.rubberBlack, doorW / 2 + 0.22, 1.24, 0.02, false, false);
  const led = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.012, 0.01),
    doubleLeaf ? mats.emissiveGreenLed : mats.emissiveAmberLed,
  );
  led.position.set(doorW / 2 + 0.22, 1.29, 0.042);
  g.add(led);

  return g;
}

/**
 * Builds a vertical caged industrial access ladder.
 */
function buildCagedLadder(height: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const railW = 0.42;
  // Side rails
  addBox(g, 0.04, height + 0.9, 0.05, mats.galvanizedDark, -railW / 2, (height + 0.9) / 2, 0, true, true);
  addBox(g, 0.04, height + 0.9, 0.05, mats.galvanizedDark, railW / 2, (height + 0.9) / 2, 0, true, true);
  // Horizontal rungs
  const rungGeo = new THREE.CylinderGeometry(0.014, 0.014, railW, 8);
  rungGeo.rotateZ(Math.PI / 2);
  const count = Math.floor(height / 0.3);
  for (let i = 1; i <= count; i++) {
    const r = new THREE.Mesh(rungGeo, mats.steelDark);
    r.position.set(0, i * 0.3, 0);
    g.add(r);
  }
  // Wall standoff brackets
  for (const by of [0.5, 1.7, 2.9]) {
    addBox(g, 0.035, 0.04, 0.22, mats.steelDark, -railW / 2, by, -0.11, false, false);
    addBox(g, 0.035, 0.04, 0.22, mats.steelDark, railW / 2, by, -0.11, false, false);
  }
  // Safety hoops above 2.1m
  const hoopGeo = new THREE.TorusGeometry(0.38, 0.015, 6, 16, Math.PI);
  for (const hy of [2.15, 2.95, 3.75]) {
    const hoop = new THREE.Mesh(hoopGeo, mats.galvanizedDark);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.set(0, hy, 0.02);
    g.add(hoop);
  }
  return g;
}

/**
 * Builds the tall communications lattice mast & microwave relay dish on Bulkhead A.
 */
function buildCommsMast(mats: MaterialLibrary) {
  const g = new THREE.Group();
  g.name = 'PROP_Comms_MastTower';

  // Concrete pedestal & steel base flange
  addBox(g, 0.95, 0.22, 0.95, mats.concreteDark, 0, 0.11, 0, true, true);
  addBox(g, 0.56, 0.06, 0.56, mats.steelDark, 0, 0.25, 0, false, true);

  // Triangular steel truss mast (3 vertical tubular legs + horizontal rings)
  const mastH = 6.2;
  const r = 0.22;
  const legGeo = new THREE.CylinderGeometry(0.024, 0.03, mastH, 8);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(legGeo, mats.galvanizedDark);
    leg.position.set(Math.cos(a) * r, mastH / 2 + 0.25, Math.sin(a) * r);
    leg.castShadow = true;
    g.add(leg);
  }
  const ringGeo = new THREE.TorusGeometry(r, 0.014, 6, 12);
  ringGeo.rotateX(Math.PI / 2);
  for (let y = 0.85; y <= mastH; y += 0.9) {
    const ring = new THREE.Mesh(ringGeo, mats.steelDark);
    ring.position.y = y;
    g.add(ring);
  }

  // Cellular sector panel antennas (3 around mast)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.35, 0.1), mats.targetDishWhite);
    panel.position.set(Math.cos(a) * 0.42, 4.9, Math.sin(a) * 0.42);
    panel.rotation.y = -a + Math.PI / 2;
    panel.castShadow = true;
    g.add(panel);
    addBox(g, 0.34, 0.04, 0.04, mats.steelDark, Math.cos(a) * 0.26, 4.5, Math.sin(a) * 0.26, false, false);
  }

  // Microwave drum dish aimed NNE
  const dishDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 20), mats.targetDishWhite);
  dishDrum.rotation.z = Math.PI / 2;
  dishDrum.rotation.y = -1.2;
  dishDrum.position.set(0.38, 3.2, -0.22);
  dishDrum.castShadow = true;
  g.add(dishDrum);

  // Flexible top whip spire (gently sways in wind)
  const spire = new THREE.Group();
  spire.name = 'PROP_Comms_MastSpire';
  spire.position.set(0, mastH + 0.25, 0);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.022, 1.65, 8), mats.pipeAluminum);
  rod.position.y = 0.82;
  spire.add(rod);

  // Red FAA aviation obstruction beacon at tip
  const beaconMat = mats.emissiveRedBeacon.clone();
  beaconMat.name = 'MAT_Beacon_MainMast';
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), beaconMat);
  bulb.position.y = 1.68;
  spire.add(bulb);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: mats.softGlowTexture,
      color: '#ff2e2e',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  halo.scale.set(1.6, 1.6, 1);
  halo.position.y = 1.68;
  halo.userData = { excludeFromExport: true };
  spire.add(halo);

  g.add(spire);

  // 3 taut steel guy wires anchored to bulkhead roof corners
  const wireMat = mats.steelDark;
  const anchors = [
    new THREE.Vector3(1.5, 0.1, -1.6),
    new THREE.Vector3(-1.3, 0.1, -1.6),
    new THREE.Vector3(1.4, 0.1, 1.4),
  ];
  const topAnchor = new THREE.Vector3(0, 4.4, 0);
  for (const a of anchors) {
    const dir = new THREE.Vector3().subVectors(topAnchor, a);
    const len = dir.length();
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, len, 4), wireMat);
    wire.position.copy(a).addScaledVector(dir, 0.5);
    wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.add(wire);
  }

  return { group: g, spire, beaconMat, halo };
}

/**
 * Assembles the complete rooftop architecture.
 */
export function buildArchitecture(mats: MaterialLibrary): ArchitectureBuildResult {
  const group = new THREE.Group();
  group.name = 'ENV_Architecture';

  const beacons: Array<{ mat: THREE.MeshStandardMaterial; sprite: THREE.Sprite; phase: number }> = [];
  const swayNodes: Array<{ node: THREE.Object3D; phase: number; amp: number }> = [];
  const warmLightPositions: THREE.Vector3[] = [];
  const colliders: AABBCollider[] = [];
  const exportables: ExportableAssetEntry[] = [];

  // 1. Main weathered roof deck slab (28m x 22m, top surface at Y = 0)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(28.0, 0.5, 22.0), mats.roofDeck);
  deck.name = 'ARCH_RoofDeck_Main';
  deck.position.set(0, -0.25, 0);
  deck.receiveShadow = true;
  group.add(deck);

  // Subtle weathered painted walkway lane markings (guiding natural tactical flow)
  const walkwayGroup = new THREE.Group();
  walkwayGroup.name = 'ARCH_Walkway_Markings';
  const addStripe = (x: number, z: number, w: number, d: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mats.walkwayLine);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.008, z);
    m.receiveShadow = true;
    walkwayGroup.add(m);
  };
  // Spawn plaza exit guide -> east-north spine
  addStripe(-6.2, 6.2, 2.2, 0.09);
  addStripe(-6.2, 7.6, 2.2, 0.09);
  // Central-west corridor border heading north toward signal terminal
  addStripe(-6.6, -0.5, 0.09, 10.5);
  addStripe(-5.1, -0.5, 0.09, 10.5);
  // Cross-lane heading north of skylight toward terminal & LZ-04
  addStripe(0.4, -3.5, 11.2, 0.09);
  addStripe(0.4, -2.2, 11.2, 0.09);
  group.add(walkwayGroup);

  // Organic reflective rain puddles placed in low spots & near drains
  const puddleGroup = new THREE.Group();
  puddleGroup.name = 'ARCH_RainPuddles';
  const puddleSpecs: Array<[number, number, number, number, number]> = [
    [-5.8, 3.8, 3.4, 2.4, 0.4],
    [-2.2, 5.4, 3.8, 2.6, -0.35],
    [2.6, -1.8, 4.1, 2.8, 0.25],
    [-5.6, -3.6, 2.9, 2.1, 1.1],
    [6.2, 2.4, 3.2, 2.2, -0.6],
    [1.8, -8.2, 3.0, 2.0, 0.7],
    [10.2, -6.2, 3.6, 2.5, -0.2],
    [-12.2, 1.6, 2.2, 2.8, 0.15],
  ];
  const puddleGeo = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < puddleSpecs.length; i++) {
    const [px, pz, sx, sz, rot] = puddleSpecs[i];
    const p = new THREE.Mesh(puddleGeo, mats.puddle);
    p.name = `ARCH_Puddle_0${i + 1}`;
    p.rotation.x = -Math.PI / 2;
    p.rotation.z = rot;
    p.scale.set(sx, sz, 1);
    p.position.set(px, 0.011, pz);
    p.receiveShadow = true;
    puddleGroup.add(p);
  }
  group.add(puddleGroup);

  // 2. Host tower lower facade skirt (drops 62m down into city canyon)
  const buildingSkirt = new THREE.Group();
  buildingSkirt.name = 'ENV_HostTower_Skirt';
  const towerFacadeMat = mats.cityFacades[1].clone();
  towerFacadeMat.map = mats.cityFacades[1].map?.clone() ?? null;
  if (towerFacadeMat.map) {
    towerFacadeMat.map.repeat.set(2.4, 3.8);
    towerFacadeMat.map.needsUpdate = true;
  }
  if (mats.cityFacades[1].emissiveMap) {
    towerFacadeMat.emissiveMap = mats.cityFacades[1].emissiveMap.clone();
    towerFacadeMat.emissiveMap.repeat.set(2.4, 3.8);
    towerFacadeMat.emissiveMap.needsUpdate = true;
  }
  if (mats.cityFacades[1].roughnessMap) {
    towerFacadeMat.roughnessMap = mats.cityFacades[1].roughnessMap.clone();
    towerFacadeMat.roughnessMap.repeat.set(2.4, 3.8);
    towerFacadeMat.roughnessMap.needsUpdate = true;
  }
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(27.8, 62.0, 21.8), towerFacadeMat);
  skirt.position.set(0, -31.5, 0);
  skirt.receiveShadow = true;
  buildingSkirt.add(skirt);
  // Top concrete cornice belt wrapping below roof deck
  addBox(buildingSkirt, 28.4, 0.85, 22.4, mats.concreteDark, 0, -0.7, 0, false, true);
  group.add(buildingSkirt);

  // 3. Perimeter Parapet Walls (height 1.02m, thickness 0.44m)
  const parapetGroup = new THREE.Group();
  parapetGroup.name = 'ARCH_Parapet_Walls';
  const pt = 0.44;
  const ph = 1.02;

  // South parapet (full length)
  parapetGroup.add(buildParapetSegment(28.0, ph, pt, 0, 10.78, mats, 'x'));
  // West parapet (full length)
  parapetGroup.add(buildParapetSegment(pt, ph, 21.12, -13.78, 0, mats, 'z'));
  // North parapet — West section (X: -14 -> 1.4, len 15.4)
  parapetGroup.add(buildParapetSegment(15.4, ph, pt, -6.3, -10.78, mats, 'x'));
  // North parapet — NE Tactical Overlook cutout (X: 1.4 -> 9.8, low curb + steel guardrail!)
  parapetGroup.add(buildParapetSegment(8.4, 0.36, pt, 5.6, -10.78, mats, 'x', false));
  parapetGroup.add(buildGuardrailRun(1.4, -10.78, 9.8, -10.78, 0.42, 0.72, mats, false, 1.4));
  // North parapet — East corner (X: 9.8 -> 14.0, len 4.2)
  parapetGroup.add(buildParapetSegment(4.2, ph, pt, 11.9, -10.78, mats, 'x'));

  // East parapet — North stub (Z: -10.56 -> -5.4, len 5.16)
  parapetGroup.add(buildParapetSegment(pt, ph, 5.16, 13.78, -7.98, mats, 'z'));
  // East parapet — LZ Open Rail section (Z: -5.4 -> 4.2, low curb + sleek safety guardrail)
  parapetGroup.add(buildParapetSegment(pt, 0.28, 9.6, 13.78, -0.6, mats, 'z', false));
  parapetGroup.add(buildGuardrailRun(13.78, -5.4, 13.78, 4.2, 0.34, 0.78, mats, false, 1.6));
  // East parapet — South stub (Z: 4.2 -> 10.56, len 6.36)
  parapetGroup.add(buildParapetSegment(pt, ph, 6.36, 13.78, 7.38, mats, 'z'));

  // Caution fall hazard sign near NE overlook
  const fallSign = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.23), mats.signCaution);
  fallSign.position.set(0.85, 0.72, -10.54);
  parapetGroup.add(fallSign);

  group.add(parapetGroup);
  exportables.push({
    id: 'arch-parapets',
    name: 'Perimeter Parapets & Railings',
    category: 'Architecture',
    description: 'Concrete parapets with galvanized coping caps, lightning rods & tubular steel guardrails.',
    sourceFile: 'src/scene/props/architecture.ts',
    node: parapetGroup,
  });

  // 4. SW Stairwell Access Bulkhead A (X: -12.6..-7.8, Z: 4.2..9.6, H: 3.25)
  const bulkA = new THREE.Group();
  bulkA.name = 'ARCH_StairwellBulkhead_SW';
  bulkA.position.set(-10.2, 0, 6.9);

  addBox(bulkA, 4.8, 3.25, 5.4, mats.concrete, 0, 1.625, 0, true, true, 'BulkheadA_Body');
  // Dark concrete base plinth / waterproofing skirt
  addBox(bulkA, 4.88, 0.22, 5.48, mats.concreteDark, 0, 0.11, 0, false, true);
  // Top low parapet lip & metal coping around bulkhead roof
  addBox(bulkA, 4.96, 0.14, 5.56, mats.copingMetal, 0, 3.3, 0, true, true);
  // Dark gravel/tar inner roof insert
  addBox(bulkA, 4.5, 0.04, 5.1, mats.roofDeckDark, 0, 3.36, 0, false, true);

  // Double fire-rated steel access door on East face (+X)
  const doorA = buildAccessDoor(mats, true);
  doorA.name = 'PROP_AccessDoor_DoubleSW';
  doorA.position.set(2.4, 0, -0.1);
  doorA.rotation.y = Math.PI / 2;
  bulkA.add(doorA);

  // Roof Access sign next to door
  const signA = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.27), mats.signRoofAccess);
  signA.position.set(2.42, 1.66, -1.62);
  signA.rotation.y = Math.PI / 2;
  bulkA.add(signA);

  // Warm caged bulkhead wall sconce above East door canopy
  const lampA = buildBulkheadLamp(mats, true);
  lampA.group.position.set(2.42, 2.86, -0.1);
  lampA.group.rotation.y = Math.PI / 2;
  bulkA.add(lampA.group);
  warmLightPositions.push(new THREE.Vector3(-7.05, 2.75, 6.8));

  // Wall-mounted tactical CCTV dome/bullet camera on NE corner
  const camMount = new THREE.Group();
  camMount.position.set(2.42, 2.95, -2.35);
  addBox(camMount, 0.34, 0.05, 0.05, mats.steelDark, 0.16, 0, 0, false, false);
  const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.11), mats.targetDishWhite);
  camBody.position.set(0.32, -0.06, -0.05);
  camBody.rotation.y = 0.72;
  camBody.rotation.z = -0.32;
  camMount.add(camBody);
  bulkA.add(camMount);

  // Caged vertical access ladder on North face (-Z), offset West of overhead duct!
  const ladder = buildCagedLadder(3.3, mats);
  ladder.name = 'PROP_CagedLadder_BulkheadA';
  ladder.position.set(-1.35, 0, -2.92);
  ladder.rotation.y = Math.PI;
  bulkA.add(ladder);

  // Secondary louver vent on East-South wall
  addBox(bulkA, 0.06, 0.85, 0.95, mats.steelDark, 2.41, 1.75, 1.78, false, true);
  addBox(bulkA, 0.03, 0.75, 0.85, mats.louver, 2.435, 1.75, 1.78, false, true);

  // Rooftop perimeter guardrail atop Bulkhead A
  bulkA.add(buildGuardrailRun(-2.22, -2.52, -1.72, -2.52, 3.36, 1.0, mats, true));
  bulkA.add(buildGuardrailRun(-0.98, -2.52, 2.22, -2.52, 3.36, 1.0, mats, true));
  bulkA.add(buildGuardrailRun(2.22, -2.52, 2.22, 2.52, 3.36, 1.0, mats, true));
  bulkA.add(buildGuardrailRun(2.22, 2.52, -2.22, 2.52, 3.36, 1.0, mats, true));
  bulkA.add(buildGuardrailRun(-2.22, 2.52, -2.22, -2.52, 3.36, 1.0, mats, true));

  // Tall Comms Mast mounted on SW corner of Bulkhead A roof
  const mast = buildCommsMast(mats);
  mast.group.position.set(-0.55, 3.36, 0.65);
  bulkA.add(mast.group);
  beacons.push({ mat: mast.beaconMat, sprite: mast.halo, phase: 0.2 });
  swayNodes.push({ node: mast.spire, phase: 0, amp: 0.014 });

  group.add(bulkA);
  exportables.push({
    id: 'arch-bulkhead-sw',
    name: 'Stairwell Bulkhead & Fire Door',
    category: 'Architecture',
    description: 'Poured concrete roof access penthouse with double steel fire door, canopy, lamp, ladder & guardrails.',
    sourceFile: 'src/scene/props/architecture.ts',
    node: bulkA,
  });
  exportables.push({
    id: 'prop-comms-mast',
    name: 'Communications Mast Tower',
    category: 'Tactical',
    description: 'Triangular truss mast with cellular sector panels, microwave dish, guy wires & FAA red beacon.',
    sourceFile: 'src/scene/props/architecture.ts',
    node: mast.group,
  });
  colliders.push({
    id: 'col-bulkhead-a',
    label: 'Stairwell Bulkhead A',
    minX: -12.68,
    maxX: -7.72,
    minZ: 4.02,
    maxZ: 9.68,
    maxY: 3.4,
    category: 'architecture',
  });

  // 5. South Mechanical Utility Bulkhead B (X: 0.8..4.4, Z: 5.4..9.6, H: 2.85)
  const bulkB = new THREE.Group();
  bulkB.name = 'ARCH_MechanicalBulkhead_S';
  bulkB.position.set(2.6, 0, 7.5);

  addBox(bulkB, 3.6, 2.85, 4.2, mats.concrete, 0, 1.425, 0, true, true);
  addBox(bulkB, 3.68, 0.18, 4.28, mats.concreteDark, 0, 0.09, 0, false, true);
  addBox(bulkB, 3.74, 0.12, 4.34, mats.copingMetal, 0, 2.89, 0, true, true);

  // Single fire-rated steel utility door on West face (-X)
  const doorB = buildAccessDoor(mats, false);
  doorB.name = 'PROP_AccessDoor_SingleS';
  doorB.position.set(-1.8, 0, -0.2);
  doorB.rotation.y = -Math.PI / 2;
  bulkB.add(doorB);

  const signB = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.23), mats.signHighVoltage);
  signB.position.set(-1.82, 1.56, 0.96);
  signB.rotation.y = -Math.PI / 2;
  bulkB.add(signB);

  const lampB = buildBulkheadLamp(mats, true);
  lampB.group.position.set(-1.82, 2.62, -0.2);
  lampB.group.rotation.y = -Math.PI / 2;
  bulkB.add(lampB.group);
  warmLightPositions.push(new THREE.Vector3(0.25, 2.5, 7.3));

  // Large recessed louver exhaust intake on North face (-Z)
  addBox(bulkB, 2.45, 1.48, 0.1, mats.steelDark, 0, 1.62, -2.11, false, true);
  addBox(bulkB, 2.28, 1.32, 0.04, mats.louver, 0, 1.62, -2.15, false, true);
  const bHood = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.05, 0.34), mats.galvanizedDark);
  bHood.position.set(0, 2.38, -2.26);
  bHood.rotation.x = -0.25;
  bulkB.add(bHood);

  // Electrical breaker cabinets mounted on East face (+X)
  addBox(bulkB, 0.28, 1.15, 0.78, mats.steelPaintedSlate, 1.94, 1.35, -0.45, true, true);
  addBox(bulkB, 0.24, 0.72, 0.56, mats.steelPaintedSlate, 1.92, 1.5, 0.58, true, true);
  const hv2 = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.21), mats.signHighVoltage);
  hv2.position.set(2.09, 1.52, -0.45);
  hv2.rotation.y = Math.PI / 2;
  bulkB.add(hv2);

  group.add(bulkB);
  colliders.push({
    id: 'col-bulkhead-b',
    label: 'Mechanical Bulkhead B',
    minX: 0.72,
    maxX: 4.62,
    minZ: 5.32,
    maxZ: 9.68,
    maxY: 2.95,
    category: 'architecture',
  });

  // 6. Central Raised Architectural Skylight (X: -4.2..-0.2, Z: -1.2..2.6)
  const skylight = new THREE.Group();
  skylight.name = 'ARCH_Skylight_Central';
  skylight.position.set(-2.2, 0, 0.7);

  // Concrete curb (4.0 x 3.8 x 0.44)
  addBox(skylight, 3.8, 0.44, 3.6, mats.concreteDark, 0, 0.22, 0, true, true);
  addBox(skylight, 3.92, 0.08, 3.72, mats.copingMetal, 0, 0.46, 0, true, true);

  // Low pitched double-slope glass skylight canopy
  const paneW = 1.88;
  const paneD = 3.48;
  const slope = 0.24;
  for (const side of [-1, 1]) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(paneW, 0.06, paneD), mats.skylightGlass);
    pane.position.set(side * 0.89, 0.7, 0);
    pane.rotation.z = -side * slope;
    pane.receiveShadow = true;
    skylight.add(pane);

    // Aluminum structural mullions along slope
    for (const mz of [-1.7, -0.85, 0, 0.85, 1.7]) {
      const mul = new THREE.Mesh(new THREE.BoxGeometry(paneW + 0.04, 0.09, 0.07), mats.steelDark);
      mul.position.set(side * 0.89, 0.72, mz);
      mul.rotation.z = -side * slope;
      skylight.add(mul);
    }
  }
  // Center ridge beam
  addBox(skylight, 0.14, 0.12, 3.58, mats.steelDark, 0, 0.94, 0, true, true);
  // Dark triangular gable end caps (approximated cleanly with stepped box trim)
  addBox(skylight, 3.56, 0.36, 0.08, mats.steelDark, 0, 0.64, 1.72, false, true);
  addBox(skylight, 3.56, 0.36, 0.08, mats.steelDark, 0, 0.64, -1.72, false, true);

  // Perimeter OSHA galvanized safety rail around skylight
  const rx = 2.08;
  const rz = 1.98;
  skylight.add(buildGuardrailRun(-rx, -rz, rx, -rz, 0, 1.06, mats, true, 1.4));
  skylight.add(buildGuardrailRun(rx, -rz, rx, rz, 0, 1.06, mats, true, 1.4));
  skylight.add(buildGuardrailRun(rx, rz, -rx, rz, 0, 1.06, mats, true, 1.4));
  skylight.add(buildGuardrailRun(-rx, rz, -rx, -rz, 0, 1.06, mats, true, 1.4));

  group.add(skylight);
  exportables.push({
    id: 'arch-skylight',
    name: 'Skylight & Safety Rail',
    category: 'Architecture',
    description: 'Concrete-curbed mullioned wired-glass skylight with warm interior glow and bolted OSHA guardrail.',
    sourceFile: 'src/scene/props/architecture.ts',
    node: skylight,
  });
  colliders.push({
    id: 'col-skylight',
    label: 'Central Skylight',
    minX: -4.35,
    maxX: -0.05,
    minZ: -1.35,
    maxZ: 2.75,
    maxY: 1.15,
    category: 'architecture',
  });

  // 7. Rooftop perimeter safety boundary colliders (keeps player strictly inside deck)
  colliders.push(
    { id: 'bound-w', label: 'West Parapet', minX: -15, maxX: -13.45, minZ: -12, maxZ: 12, maxY: 3, category: 'boundary' },
    { id: 'bound-e', label: 'East Parapet', minX: 13.45, maxX: 15, minZ: -12, maxZ: 12, maxY: 3, category: 'boundary' },
    { id: 'bound-n', label: 'North Parapet', minX: -15, maxX: 15, minZ: -12, maxZ: -10.45, maxY: 3, category: 'boundary' },
    { id: 'bound-s', label: 'South Parapet', minX: -15, maxX: 15, minZ: 10.45, maxZ: 12, maxY: 3, category: 'boundary' },
  );

  return { group, buildingSkirt, beacons, swayNodes, warmLightPositions, colliders, exportables };
}
