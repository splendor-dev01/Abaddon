import * as THREE from 'three';
import { AABBCollider, ExportableAssetEntry, MaterialLibrary } from '../types';

export interface HvacBuildResult {
  group: THREE.Group;
  spinningFans: Array<{ node: THREE.Object3D; speed: number; axis: 'y' | 'z' }>;
  steamOrigins: THREE.Vector3[];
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
 * Builds a realistic flanged rectangular sheet-metal duct segment with standing seam collars.
 */
function buildDuctSegment(
  length: number,
  w: number,
  h: number,
  mats: MaterialLibrary,
  axis: 'x' | 'y' | 'z',
  collarSpacing = 1.45,
): THREE.Group {
  const g = new THREE.Group();
  const sx = axis === 'x' ? length : w;
  const sy = axis === 'y' ? length : h;
  const sz = axis === 'z' ? length : w;
  addBox(g, sx, sy, sz, mats.galvanizedDuct, 0, 0, 0, true, true);

  const count = Math.max(2, Math.floor(length / collarSpacing) + 1);
  for (let i = 0; i < count; i++) {
    const t = -length / 2 + (i / (count - 1)) * length;
    const fw = 0.055;
    if (axis === 'x') {
      addBox(g, fw, h + 0.07, w + 0.07, mats.galvanizedDark, t, 0, 0, false, true);
    } else if (axis === 'y') {
      addBox(g, w + 0.07, fw, w + 0.07, mats.galvanizedDark, 0, t, 0, false, true);
    } else {
      addBox(g, w + 0.07, h + 0.07, fw, mats.galvanizedDark, 0, 0, t, false, true);
    }
  }
  return g;
}

/**
 * Builds a realistic 5-blade pitched axial condenser fan rotor.
 */
function buildFanRotor(radius: number, mats: MaterialLibrary, name: string): THREE.Group {
  const rotor = new THREE.Group();
  rotor.name = name;

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.24, 0.08, 12), mats.steelDark);
  rotor.add(hub);

  const bladeGeo = new THREE.BoxGeometry(radius * 0.78, 0.014, radius * 0.26);
  const blades = 5;
  for (let i = 0; i < blades; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / blades) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, mats.fanBlade);
    blade.position.x = radius * 0.52;
    blade.rotation.x = 0.36; // aerodynamic pitch
    pivot.add(blade);
    rotor.add(pivot);
  }
  return rotor;
}

/**
 * Builds a commercial rooftop Air Handling Unit (AHU).
 */
function buildLargeAHU(mats: MaterialLibrary): THREE.Group {
  const ahu = new THREE.Group();
  ahu.name = 'PROP_HVAC_AHU_Large';

  // Concrete equipment curb
  addBox(ahu, 4.7, 0.18, 3.5, mats.concreteDark, 0, 0.09, 0, true, true, 'AHU_Curb');
  // Steel vibration-isolator base rails
  addBox(ahu, 4.55, 0.12, 0.14, mats.steelDark, 0, 0.24, -1.52, true, true);
  addBox(ahu, 4.55, 0.12, 0.14, mats.steelDark, 0, 0.24, 1.52, true, true);
  addBox(ahu, 4.55, 0.12, 0.14, mats.steelDark, 0, 0.24, 0, false, true);

  // Main insulated galvanized cabinet (divided into 3 bolted modules for crisp silhouette)
  const bodyY = 1.24;
  addBox(ahu, 4.42, 1.88, 3.16, mats.galvanized, 0, bodyY, 0, true, true, 'AHU_Cabinet');

  // Slight overhanging pitched roof cap with standing seam drip edge
  addBox(ahu, 4.56, 0.1, 3.3, mats.galvanizedDark, 0, 2.22, 0, true, true, 'AHU_RoofCap');
  for (const sx of [-1.45, 0, 1.45]) {
    addBox(ahu, 0.06, 0.05, 3.32, mats.steelDark, sx, 2.29, 0, false, true);
  }

  // Vertical structural corner & module seam mullions
  for (const sx of [-2.22, -0.74, 0.74, 2.22]) {
    addBox(ahu, 0.065, 1.92, 0.065, mats.steelDark, sx, bodyY, 1.59, false, true);
    addBox(ahu, 0.065, 1.92, 0.065, mats.steelDark, sx, bodyY, -1.59, false, true);
  }
  for (const sz of [-0.52, 0.52]) {
    addBox(ahu, 0.065, 1.92, 0.065, mats.steelDark, 2.22, bodyY, sz, false, true);
    addBox(ahu, 0.065, 1.92, 0.065, mats.steelDark, -2.22, bodyY, sz, false, true);
  }

  // Large recessed intake louver hood on West/North/East sides
  const addLouverBay = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY: number,
    withHood = true,
  ) => {
    const bay = new THREE.Group();
    bay.position.set(x, y, z);
    bay.rotation.y = rotY;
    // Outer frame
    addBox(bay, w + 0.12, h + 0.12, 0.07, mats.steelDark, 0, 0, 0, false, true);
    // Louver plane
    addBox(bay, w, h, 0.04, mats.louver, 0, 0, 0.025, false, true);
    if (withHood) {
      // Sloped galvanized weather rain hood
      const hood = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.05, 0.42), mats.galvanizedDark);
      hood.position.set(0, h / 2 + 0.08, 0.2);
      hood.rotation.x = 0.28;
      hood.castShadow = true;
      bay.add(hood);
      addBox(bay, 0.04, 0.26, 0.34, mats.galvanizedDark, -w / 2 - 0.04, h / 2 - 0.05, 0.17, false, true);
      addBox(bay, 0.04, 0.26, 0.34, mats.galvanizedDark, w / 2 + 0.04, h / 2 - 0.05, 0.17, false, true);
    }
    ahu.add(bay);
  };

  addLouverBay(0, 1.28, -1.6, 1.22, 1.18, Math.PI, true);
  addLouverBay(1.48, 1.28, -1.6, 1.12, 1.18, Math.PI, true);
  addLouverBay(-2.22, 1.28, 0, 1.95, 1.24, -Math.PI / 2, true);
  addLouverBay(1.48, 1.25, 1.6, 1.08, 1.05, 0, false);

  // Service access door on South face (hinges, latch handle, high-voltage decal)
  addBox(ahu, 0.94, 1.48, 0.05, mats.steelDark, -1.48, 1.12, 1.59, false, true);
  addBox(ahu, 0.84, 1.38, 0.04, mats.galvanizedDark, -1.48, 1.12, 1.615, false, true);
  for (const hy of [0.68, 1.12, 1.56]) {
    addBox(ahu, 0.06, 0.1, 0.04, mats.steelDark, -1.89, hy, 1.64, false, true);
  }
  addBox(ahu, 0.05, 0.22, 0.07, mats.rubberBlack, -1.14, 1.12, 1.65, false, true);

  // Electrical disconnect box & caution sign on South-mid panel
  addBox(ahu, 0.42, 0.56, 0.2, mats.steelPaintedSlate, -0.05, 1.32, 1.68, true, true);
  addBox(ahu, 0.04, 0.18, 0.06, mats.pipeRed, 0.18, 1.36, 1.72, false, false);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.23), mats.signHighVoltage);
  sign.position.set(-1.48, 1.42, 1.64);
  ahu.add(sign);

  // Small lifting lugs on top corners
  for (const sx of [-2.12, 2.12]) {
    for (const sz of [-1.42, 1.42]) {
      addBox(ahu, 0.06, 0.14, 0.14, mats.hazardYellow, sx, 2.34, sz, false, true);
    }
  }

  // East face supply plenum elbow & duct transition
  addBox(ahu, 0.45, 0.92, 1.05, mats.galvanizedDuct, 2.42, 1.35, -0.1, true, true);
  addBox(ahu, 0.06, 1.02, 1.14, mats.galvanizedDark, 2.64, 1.35, -0.1, false, true);
  const riser = buildDuctSegment(1.6, 0.88, 0.88, mats, 'y', 0.9);
  riser.position.set(2.8, 0.82, -0.1);
  ahu.add(riser);
  addBox(ahu, 1.08, 0.16, 1.08, mats.concreteCurb, 2.8, 0.08, -0.1, true, true);

  return ahu;
}

/**
 * Builds a realistic dual-fan commercial rooftop condenser unit.
 */
function buildCondenserUnit(
  mats: MaterialLibrary,
  name: string,
): { group: THREE.Group; fan: THREE.Object3D } {
  const g = new THREE.Group();
  g.name = name;

  // Rubber vibration feet & concrete pad
  addBox(g, 1.56, 0.12, 1.36, mats.concreteDark, 0, 0.06, 0, true, true);
  for (const sx of [-0.62, 0.62]) {
    for (const sz of [-0.52, 0.52]) {
      addBox(g, 0.14, 0.08, 0.14, mats.rubberBlack, sx, 0.16, sz, false, true);
    }
  }

  // Main body
  addBox(g, 1.38, 1.06, 1.18, mats.steelPaintedSlate, 0, 0.72, 0, true, true);
  // Top galvanized collar frame
  addBox(g, 1.44, 0.08, 1.24, mats.galvanizedDark, 0, 1.28, 0, true, true);

  // Louvered coil intake wraps around all 4 sides
  addBox(g, 1.12, 0.78, 0.03, mats.louver, 0, 0.72, 0.6, false, true);
  addBox(g, 1.12, 0.78, 0.03, mats.louver, 0, 0.72, -0.6, false, true);
  addBox(g, 0.03, 0.78, 0.92, mats.louver, 0.7, 0.72, 0, false, true);
  addBox(g, 0.03, 0.78, 0.92, mats.louver, -0.7, 0.72, 0, false, true);

  // Recessed dark fan shroud well on top
  const well = new THREE.Mesh(
    new THREE.CylinderGeometry(0.49, 0.49, 0.06, 20),
    mats.rubberBlack,
  );
  well.position.set(0, 1.305, 0);
  g.add(well);

  const shroudRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.5, 0.035, 8, 24),
    mats.steelDark,
  );
  shroudRing.rotation.x = Math.PI / 2;
  shroudRing.position.set(0, 1.34, 0);
  g.add(shroudRing);

  // Spinning fan rotor inside well
  const fan = buildFanRotor(0.44, mats, `${name}_FanRotor`);
  fan.position.set(0, 1.345, 0);
  g.add(fan);

  // Protective wire grille disc above fan
  const grille = new THREE.Mesh(new THREE.CircleGeometry(0.51, 24), mats.fanGrille);
  grille.rotation.x = -Math.PI / 2;
  grille.position.set(0, 1.385, 0);
  g.add(grille);

  // Side copper refrigerant line stubs
  const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.48, 8), mats.copper);
  stub.rotation.z = Math.PI / 2;
  stub.position.set(0.86, 0.36, -0.3);
  g.add(stub);

  return { group: g, fan };
}

/**
 * Builds a spun-aluminum rooftop mushroom exhaust hood.
 */
export function buildMushroomVent(mats: MaterialLibrary, scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.name = 'PROP_Exhaust_MushroomVent';
  addBox(g, 0.68 * scale, 0.38 * scale, 0.68 * scale, mats.galvanizedDark, 0, 0.19 * scale, 0, true, true);
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24 * scale, 0.28 * scale, 0.24 * scale, 16),
    mats.steelDark,
  );
  neck.position.y = 0.48 * scale;
  g.add(neck);
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32 * scale, 0.56 * scale, 0.28 * scale, 20),
    mats.pipeAluminum,
  );
  cap.position.y = 0.68 * scale;
  cap.castShadow = true;
  cap.receiveShadow = true;
  g.add(cap);
  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18 * scale, 0.33 * scale, 0.09 * scale, 20),
    mats.galvanizedDuct,
  );
  lid.position.y = 0.85 * scale;
  g.add(lid);
  return g;
}

/**
 * Builds a classic whirlybird wind-driven aluminum turbine ventilator.
 */
export function buildTurbineVent(mats: MaterialLibrary): { group: THREE.Group; rotor: THREE.Object3D } {
  const g = new THREE.Group();
  g.name = 'PROP_Exhaust_TurbineVent';
  addBox(g, 0.52, 0.08, 0.52, mats.galvanizedDark, 0, 0.04, 0, true, true);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.28, 16), mats.galvanizedDuct);
  collar.position.y = 0.2;
  collar.castShadow = true;
  g.add(collar);

  const rotor = new THREE.Group();
  rotor.name = 'PROP_TurbineVent_Rotor';
  rotor.position.y = 0.48;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.23, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.72), mats.pipeAluminum);
  dome.scale.set(1, 0.85, 1);
  rotor.add(dome);
  // Radial curved vane ribs
  const ribGeo = new THREE.BoxGeometry(0.018, 0.28, 0.045);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rib = new THREE.Mesh(ribGeo, mats.galvanizedDark);
    rib.position.set(Math.cos(a) * 0.22, -0.02, Math.sin(a) * 0.22);
    rib.rotation.y = -a + 0.35;
    rib.rotation.z = 0.24;
    rotor.add(rib);
  }
  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 0.05, 12), mats.steelDark);
  topCap.position.y = 0.19;
  rotor.add(topCap);
  g.add(rotor);
  return { group: g, rotor };
}

/**
 * Assembles all rooftop HVAC systems, ductwork, and overhead duct bridge.
 */
export function buildHvacSystems(mats: MaterialLibrary): HvacBuildResult {
  const group = new THREE.Group();
  group.name = 'ENV_HVAC_Systems';

  const spinningFans: Array<{ node: THREE.Object3D; speed: number; axis: 'y' | 'z' }> = [];
  const steamOrigins: THREE.Vector3[] = [];
  const colliders: AABBCollider[] = [];
  const exportables: ExportableAssetEntry[] = [];

  // 1. Primary NW Air Handling Unit at (-9.0, 0, -6.7)
  // Footprint leaves 2.0m clear lane on West (-13.45..-11.45) and 2.6m lane East to generator
  const ahu = buildLargeAHU(mats);
  ahu.position.set(-9.1, 0, -6.7);
  group.add(ahu);
  exportables.push({
    id: 'hvac-ahu-large',
    name: 'Commercial HVAC AHU-01',
    category: 'HVAC',
    description: 'Bolted galvanized air handling unit with recessed louver hoods, curb, access door & disconnect switch.',
    sourceFile: 'src/scene/props/hvac.ts',
    node: ahu,
  });
  colliders.push({
    id: 'col-ahu-01',
    label: 'HVAC AHU-01',
    minX: -11.45,
    maxX: -5.8, // covers east supply duct riser
    minZ: -8.5,
    maxZ: -4.9,
    maxY: 2.35,
    category: 'hvac',
  });

  // Elevated overhead duct bridge running South from AHU-01 to Bulkhead A at Y = 3.05 (clear headroom!)
  const bridge = new THREE.Group();
  bridge.name = 'PROP_HVAC_OverheadDuctBridge';

  // Vertical riser out of AHU-01 top
  const ahuTopRiser = buildDuctSegment(0.95, 0.72, 0.72, mats, 'y', 0.6);
  ahuTopRiser.position.set(-9.8, 2.65, -5.6);
  bridge.add(ahuTopRiser);

  // Horizontal twin elevated duct runs (Z = -5.6 -> Z = 4.3, length = 9.9m)
  const mainDuct = buildDuctSegment(10.0, 0.72, 0.56, mats, 'z', 1.5);
  mainDuct.position.set(-9.8, 3.12, -0.6);
  bridge.add(mainDuct);

  const sideDuct = buildDuctSegment(10.0, 0.44, 0.42, mats, 'z', 1.5);
  sideDuct.position.set(-9.05, 3.05, -0.6);
  bridge.add(sideDuct);

  // Entry collar into Bulkhead A North face
  addBox(bridge, 1.48, 0.86, 0.16, mats.steelDark, -9.45, 3.05, 4.22, false, true);

  // Cross-brace galvanized H-frame steel stanchion anchored cleanly inside the condenser pad (no blocked lanes!)
  const addStanchion = (z: number) => {
    const legH = 2.86;
    for (const lx of [-10.42, -8.58]) {
      addBox(bridge, 0.09, legH, 0.09, mats.galvanizedDark, lx, legH / 2, z, true, true);
      addBox(bridge, 0.24, 0.04, 0.24, mats.steelDark, lx, 0.02, z, false, true);
    }
    addBox(bridge, 2.02, 0.09, 0.1, mats.galvanizedDark, -9.5, 2.76, z, true, true);
    // Subtle diagonal knee braces
    const braceGeo = new THREE.BoxGeometry(0.05, 0.42, 0.05);
    const b1 = new THREE.Mesh(braceGeo, mats.steelDark);
    b1.position.set(-10.28, 2.58, z);
    b1.rotation.z = -0.68;
    bridge.add(b1);
    const b2 = new THREE.Mesh(braceGeo, mats.steelDark);
    b2.position.set(-8.72, 2.58, z);
    b2.rotation.z = 0.68;
    bridge.add(b2);
  };
  addStanchion(-1.05);
  group.add(bridge);

  // 2. West-Mid Dual Condenser Fan Bank at (-10.0, 0, -1.0) & (-8.15, 0, -1.0)
  const condGroup = new THREE.Group();
  condGroup.name = 'PROP_HVAC_CondenserBank';
  const c1 = buildCondenserUnit(mats, 'PROP_HVAC_Condenser_01');
  c1.group.position.set(-10.35, 0, -1.05);
  const c2 = buildCondenserUnit(mats, 'PROP_HVAC_Condenser_02');
  c2.group.position.set(-8.55, 0, -1.05);
  condGroup.add(c1.group, c2.group);
  group.add(condGroup);

  spinningFans.push({ node: c1.fan, speed: 6.4, axis: 'y' });
  spinningFans.push({ node: c2.fan, speed: 4.9, axis: 'y' });

  exportables.push({
    id: 'hvac-condenser',
    name: 'Condenser Fan Unit',
    category: 'HVAC',
    description: 'Rooftop AC condenser with louvered coils, rubber vibration feet, wire grille & animated 5-blade rotor.',
    sourceFile: 'src/scene/props/hvac.ts',
    node: c1.group,
  });

  colliders.push({
    id: 'col-condenser-bank',
    label: 'Condenser Fan Bank',
    minX: -11.2,
    maxX: -7.7,
    minZ: -1.8,
    maxZ: -0.3,
    maxY: 1.4,
    category: 'hvac',
  });

  // 3. Secondary small exhaust mushroom vent tucked against NW corner of Bulkhead A (keeps west flank wide open!)
  const mv1 = buildMushroomVent(mats, 1.02);
  mv1.position.set(-12.55, 0, 3.15);
  group.add(mv1);
  steamOrigins.push(new THREE.Vector3(-12.55, 0.9, 3.15));
  colliders.push({
    id: 'col-mvent-1',
    label: 'Exhaust Vent W',
    minX: -12.98,
    maxX: -12.12,
    minZ: 2.72,
    maxZ: 3.58,
    maxY: 1.0,
    category: 'hvac',
  });

  // Exhaust vent on Bulkhead A roof
  const mv2 = buildMushroomVent(mats, 0.85);
  mv2.position.set(-8.8, 3.25, 5.4);
  group.add(mv2);
  steamOrigins.push(new THREE.Vector3(-8.8, 4.05, 5.4));

  // Turbine vent & mushroom vent on Bulkhead B roof (Y = 2.85)
  const turb = buildTurbineVent(mats);
  turb.group.position.set(3.2, 2.85, 6.8);
  group.add(turb.group);
  spinningFans.push({ node: turb.rotor, speed: 3.1, axis: 'y' });

  const mv3 = buildMushroomVent(mats, 0.78);
  mv3.position.set(1.9, 2.85, 8.2);
  group.add(mv3);
  steamOrigins.push(new THREE.Vector3(1.9, 3.55, 8.2));

  // Exhaust vent tucked in SE corner
  const mv4 = buildMushroomVent(mats, 0.92);
  mv4.position.set(12.2, 0, 7.1);
  group.add(mv4);
  colliders.push({
    id: 'col-mvent-4',
    label: 'Exhaust Vent SE',
    minX: 11.75,
    maxX: 12.65,
    minZ: 6.65,
    maxZ: 7.55,
    maxY: 0.95,
    category: 'hvac',
  });

  return { group, spinningFans, steamOrigins, colliders, exportables };
}
