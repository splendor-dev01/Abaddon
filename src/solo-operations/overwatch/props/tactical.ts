import * as THREE from 'three';
import {
  AABBCollider,
  ExportableAssetEntry,
  IntelItemRef,
  MaterialLibrary,
} from '../types';

export interface TacticalBuildResult {
  group: THREE.Group;
  terminalPosition: THREE.Vector3;
  terminalBeaconMat: THREE.MeshStandardMaterial;
  terminalBeaconSprite: THREE.Sprite;
  terminalLight: THREE.PointLight;
  terminalWhip: THREE.Object3D;
  extractionPosition: THREE.Vector3;
  extractionRadius: number;
  lzBeacons: Array<{ mat: THREE.MeshStandardMaterial; sprite: THREE.Sprite }>;
  lzLight: THREE.PointLight;
  windsockPivot: THREE.Object3D;
  worklightPosition: THREE.Vector3;
  generatorExhaustOrigin: THREE.Vector3;
  intelItems: IntelItemRef[];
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
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

/**
 * Builds a rugged mil-spec ribbed equipment case (Pelican-style).
 */
function buildPelicanCase(
  w: number,
  h: number,
  d: number,
  bodyMat: THREE.Material,
  mats: MaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  addBox(g, w, h * 0.72, d, bodyMat, 0, h * 0.36, 0, true, true);
  // Overhanging gasketed lid
  addBox(g, w + 0.025, h * 0.24, d + 0.025, bodyMat, 0, h * 0.86, 0, true, true);
  // Rubber seal line
  addBox(g, w + 0.03, 0.022, d + 0.03, mats.rubberBlack, 0, h * 0.73, 0, false, false);
  // Reinforcing lid ribs
  for (const rx of [-w * 0.28, 0, w * 0.28]) {
    addBox(g, 0.05, 0.02, d + 0.01, bodyMat, rx, h * 0.99, 0, false, true);
  }
  // Front compression latches
  for (const lx of [-w * 0.32, w * 0.32]) {
    addBox(g, 0.055, 0.09, 0.03, mats.rubberBlack, lx, h * 0.72, d / 2 + 0.02, false, false);
  }
  // Side carry handles
  addBox(g, 0.04, 0.08, d * 0.34, mats.rubberBlack, -w / 2 - 0.02, h * 0.45, 0, false, false);
  addBox(g, 0.04, 0.08, d * 0.34, mats.rubberBlack, w / 2 + 0.02, h * 0.45, 0, false, false);
  return g;
}

/**
 * Builds the interactive ruggedized SATCOM Signal Terminal.
 */
function buildSignalTerminal(mats: MaterialLibrary) {
  const g = new THREE.Group();
  g.name = 'PROP_SignalTerminal';

  // Heavy steel diamond-plate base skid with hazard corner trim
  addBox(g, 1.85, 0.09, 1.32, mats.diamondPlate, 0, 0.045, 0, true, true);
  addBox(g, 1.88, 0.06, 0.08, mats.hazardStripe, 0, 0.03, 0.66, false, false);
  addBox(g, 1.88, 0.06, 0.08, mats.hazardStripe, 0, 0.03, -0.66, false, false);

  // Main armored pedestal rack cabinet
  addBox(g, 1.18, 1.02, 0.76, mats.steelDark, -0.05, 0.58, -0.08, true, true);
  // Protective olive side armor panels
  addBox(g, 0.06, 0.88, 0.64, mats.steelPaintedOlive, -0.66, 0.58, -0.08, false, true);
  addBox(g, 0.06, 0.88, 0.64, mats.steelPaintedOlive, 0.56, 0.58, -0.08, false, true);
  // Lower front vent louver on cabinet
  addBox(g, 0.86, 0.48, 0.04, mats.louver, -0.05, 0.46, 0.31, false, true);

  // Side rugged Li-ion battery pack module
  const bat = buildPelicanCase(0.42, 0.62, 0.54, mats.steelPaintedOlive, mats);
  bat.position.set(0.74, 0.09, -0.08);
  g.add(bat);

  // Angled upper console desk housing
  const consolePivot = new THREE.Group();
  consolePivot.position.set(-0.05, 1.14, 0.06);
  addBox(consolePivot, 1.14, 0.14, 0.58, mats.steelDark, 0, 0, 0.12, true, true);
  // Recessed mechanical keyboard deck (facing +Z south)
  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.025, 0.24), mats.rubberBlack);
  kb.position.set(-0.1, 0.075, 0.2);
  kb.rotation.x = 0.22;
  consolePivot.add(kb);
  // Trackball / thumb module
  const tb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), mats.galvanizedDuct);
  tb.position.set(0.36, 0.09, 0.2);
  consolePivot.add(tb);

  // Sloped live LCD screen hood (tilted cleanly toward player eye height)
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(-0.02, 0.36, -0.1);
  hoodPivot.rotation.x = -0.26;
  // Back armored screen shell
  addBox(hoodPivot, 0.98, 0.68, 0.12, mats.steelDark, 0, 0, -0.04, true, true);
  // Sun glare hood flanges (top & sides)
  addBox(hoodPivot, 1.02, 0.04, 0.28, mats.rubberBlack, 0, 0.34, 0.1, false, false);
  addBox(hoodPivot, 0.04, 0.66, 0.24, mats.rubberBlack, -0.49, 0, 0.08, false, false);
  addBox(hoodPivot, 0.04, 0.66, 0.24, mats.rubberBlack, 0.49, 0, 0.08, false, false);
  // Glowing live animated canvas screen
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.56), mats.terminalScreen);
  screen.name = 'PROP_SignalTerminal_Screen';
  screen.position.set(0, 0.01, 0.028);
  hoodPivot.add(screen);
  // Small glowing LED status strip under screen
  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.02), mats.emissiveCyanLed);
  ledStrip.position.set(-0.32, -0.29, 0.03);
  hoodPivot.add(ledStrip);
  consolePivot.add(hoodPivot);
  g.add(consolePivot);

  // Telescoping rear telemetry antenna mast
  const mastBase = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.9, 10), mats.galvanizedDark);
  mastBase.position.set(-0.56, 1.95, -0.42);
  mastBase.castShadow = true;
  g.add(mastBase);

  const whip = new THREE.Group();
  whip.name = 'PROP_SignalTerminal_Antenna';
  whip.position.set(-0.56, 2.9, -0.42);
  const upperRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.026, 1.35, 8), mats.pipeAluminum);
  upperRod.position.y = 0.67;
  whip.add(upperRod);
  // Compact crossed Yagi/GPS telemetry collar
  addBox(whip, 0.44, 0.025, 0.025, mats.steelDark, 0, 0.85, 0, false, false);
  addBox(whip, 0.025, 0.025, 0.44, mats.steelDark, 0, 0.85, 0, false, false);

  const beaconMat = new THREE.MeshStandardMaterial({
    name: 'MAT_SignalTerminal_Beacon',
    color: '#67e8f9',
    emissive: new THREE.Color('#22d3ee'),
    emissiveIntensity: 3.4,
    roughness: 0.2,
  });
  const beaconBulb = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), beaconMat);
  beaconBulb.position.y = 1.38;
  whip.add(beaconBulb);

  const beaconSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: mats.softGlowTexture,
      color: '#22d3ee',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  beaconSprite.scale.set(1.3, 1.3, 1);
  beaconSprite.position.y = 1.38;
  beaconSprite.userData = { excludeFromExport: true };
  whip.add(beaconSprite);

  g.add(whip);

  // Soft cyan glow light cast by the terminal screen onto nearby wet concrete
  const light = new THREE.PointLight('#2dd4bf', 4.6, 8.0, 1.7);
  light.position.set(0, 1.55, 0.72);
  g.add(light);

  return { group: g, beaconMat, beaconSprite, light, whip };
}

/**
 * Builds a compact silenced industrial backup diesel generator.
 */
function buildDieselGenerator(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'PROP_DieselGenerator';

  // Heavy skid base frame with forklift pockets
  addBox(g, 2.08, 0.16, 1.12, mats.steelDark, 0, 0.08, 0, true, true);
  // Main sound-attenuated canopy
  addBox(g, 1.94, 1.14, 0.98, mats.steelPaintedSlate, 0, 0.72, 0, true, true);
  // Hazard yellow roof bezel strip
  addBox(g, 1.98, 0.1, 1.02, mats.hazardYellow, 0, 1.32, 0, true, true);
  // Sloped rain cap
  addBox(g, 1.92, 0.06, 0.96, mats.steelDark, 0, 1.39, 0, true, true);

  // Recessed louvered cooling panels
  addBox(g, 0.72, 0.72, 0.03, mats.louver, -0.45, 0.74, 0.5, false, true);
  addBox(g, 0.72, 0.72, 0.03, mats.louver, -0.45, 0.74, -0.5, false, true);
  addBox(g, 0.03, 0.76, 0.7, mats.louver, -0.98, 0.74, 0, false, true);

  // Control bezel window & gauges on South-East side
  addBox(g, 0.42, 0.36, 0.04, mats.rubberBlack, 0.56, 0.88, 0.5, false, false);
  addBox(g, 0.24, 0.14, 0.015, mats.emissiveGreenLed, 0.56, 0.92, 0.525, false, false);
  const hv = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.2), mats.signHighVoltage);
  hv.position.set(0.56, 0.5, 0.51);
  g.add(hv);

  // Vertical insulated exhaust muffler stack
  const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.55, 10), mats.galvanizedDark);
  muffler.position.set(-0.62, 1.66, 0.12);
  muffler.castShadow = true;
  g.add(muffler);
  const rainFlap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.02, 10), mats.steelDark);
  rainFlap.position.set(-0.62, 1.95, 0.14);
  rainFlap.rotation.x = 0.35;
  g.add(rainFlap);

  return g;
}

/**
 * Builds the Extraction LZ-04 helipad with 4 corner perimeter beacons and windsock mast.
 */
function buildExtractionPad(mats: MaterialLibrary) {
  const g = new THREE.Group();
  g.name = 'PROP_ExtractionPad_LZ04';

  // High-res weathered painted "H" helipad decal
  const decal = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 6.8), mats.helipadDecal);
  decal.rotation.x = -Math.PI / 2;
  decal.position.y = 0.014;
  decal.receiveShadow = true;
  g.add(decal);

  // 4 rugged portable perimeter strobe beacons
  const beacons: Array<{ mat: THREE.MeshStandardMaterial; sprite: THREE.Sprite }> = [];
  const off = 2.95;
  const corners: Array<[number, number]> = [
    [-off, -off],
    [off, -off],
    [off, off],
    [-off, off],
  ];
  for (let i = 0; i < corners.length; i++) {
    const [cx, cz] = corners[i];
    const unit = new THREE.Group();
    unit.position.set(cx, 0, cz);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.09, 12), mats.steelDark);
    base.position.y = 0.045;
    base.castShadow = true;
    unit.add(base);

    const mat = new THREE.MeshStandardMaterial({
      name: `MAT_LZ_Beacon_0${i + 1}`,
      color: '#fcd34d',
      emissive: new THREE.Color('#d97706'),
      emissiveIntensity: 0.7,
      roughness: 0.2,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65), mat);
    dome.position.y = 0.09;
    unit.add(dome);

    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: mats.softGlowTexture,
        color: '#f59e0b',
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sprite.scale.set(1.2, 1.2, 1);
    sprite.position.y = 0.22;
    sprite.userData = { excludeFromExport: true };
    unit.add(sprite);

    g.add(unit);
    beacons.push({ mat, sprite });
  }

  // Windsock mast mounted on SE outer edge of LZ pad
  const wsMast = new THREE.Group();
  wsMast.name = 'PROP_LZ_WindsockMast';
  wsMast.position.set(3.75, 0, 3.85);
  addBox(wsMast, 0.34, 0.08, 0.34, mats.concreteDark, 0, 0.04, 0, true, true);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 3.2, 8), mats.galvanizedDark);
  pole.position.y = 1.6;
  pole.castShadow = true;
  wsMast.add(pole);

  const windsockPivot = new THREE.Group();
  windsockPivot.name = 'PROP_LZ_Windsock_Cloth';
  windsockPivot.position.set(0, 3.12, 0);
  // Orient roughly downwind ENE
  windsockPivot.rotation.y = -0.35;
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.014, 6, 14), mats.steelDark);
  hoop.rotation.y = Math.PI / 2;
  hoop.position.x = 0.14;
  windsockPivot.add(hoop);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.2, 1.15, 14, 1, true), mats.windsock);
  cone.rotation.z = -Math.PI / 2 - 0.18;
  cone.position.set(0.7, -0.1, 0);
  windsockPivot.add(cone);
  wsMast.add(windsockPivot);
  g.add(wsMast);

  // Dynamic emerald extraction illumination light (activates when extraction unlocks)
  const lzLight = new THREE.PointLight('#10b981', 0.0, 15, 1.6);
  lzLight.position.set(0, 2.1, 0);
  g.add(lzLight);

  return { group: g, beacons, windsockPivot, lzLight };
}

/**
 * Builds a compact portable LED tactical tripod worklight.
 */
function buildTripodWorklight(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'PROP_Tripod_Worklight';
  const legGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.92, 6);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(legGeo, mats.steelDark);
    leg.position.set(Math.cos(a) * 0.26, 0.38, Math.sin(a) * 0.26);
    leg.rotation.z = Math.cos(a) * 0.56;
    leg.rotation.x = -Math.sin(a) * 0.56;
    leg.castShadow = true;
    g.add(leg);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.48, 8), mats.hazardYellow);
  stem.position.y = 0.84;
  stem.castShadow = true;
  g.add(stem);

  // Dual LED lamp head tilted slightly down & toward overlook/terminal
  const head = new THREE.Group();
  head.position.set(0, 1.62, 0);
  head.rotation.x = 0.36;
  addBox(head, 0.44, 0.19, 0.1, mats.steelDark, 0, 0, 0, true, false);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.14), mats.emissiveCoolBulb);
  face.position.z = 0.052;
  head.add(face);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: mats.softGlowTexture,
      color: '#cfe4ff',
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  halo.scale.set(1.25, 1.25, 1);
  halo.position.z = 0.14;
  halo.userData = { excludeFromExport: true };
  head.add(halo);

  // Ultra-subtle volumetric dust cone (excluded from GLB export)
  const coneGeo = new THREE.ConeGeometry(1.45, 3.8, 16, 1, true);
  coneGeo.translate(0, -1.9, 0);
  coneGeo.rotateX(-Math.PI / 2);
  const coneMat = new THREE.MeshBasicMaterial({
    color: '#c8e0ff',
    transparent: true,
    opacity: 0.038,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.z = 0.08;
  cone.userData = { excludeFromExport: true };
  head.add(cone);

  g.add(head);
  return g;
}

/**
 * Builds a discoverable bonus tactical intel item resting on a low crate/case.
 */
function buildIntelPickup(
  id: string,
  title: string,
  note: string,
  x: number,
  z: number,
  variant: 'tablet' | 'module' | 'radio',
  mats: MaterialLibrary,
): { pedestal: THREE.Group; ref: IntelItemRef } {
  const pedestal = new THREE.Group();
  pedestal.name = `PROP_IntelPedestal_${id}`;
  pedestal.position.set(x, 0, z);

  // Small Pelican crate underneath so item sits naturally at comfortable waist/knee height
  const crate = buildPelicanCase(0.68, 0.42, 0.48, mats.steelPaintedOlive, mats);
  crate.rotation.y = variant === 'tablet' ? 0.35 : variant === 'module' ? -0.45 : 0.15;
  pedestal.add(crate);

  const pickup = new THREE.Group();
  pickup.name = `PROP_Intel_${id}`;
  pickup.position.set(0, 0.43, 0);

  const ledMat = new THREE.MeshStandardMaterial({
    name: `MAT_IntelLED_${id}`,
    color: '#67e8f9',
    emissive: new THREE.Color('#38bdf8'),
    emissiveIntensity: 3.0,
    roughness: 0.2,
  });

  if (variant === 'tablet') {
    addBox(pickup, 0.34, 0.032, 0.24, mats.rubberBlack, 0, 0.016, 0, true, false);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.18), ledMat);
    scr.rotation.x = -Math.PI / 2;
    scr.position.y = 0.034;
    pickup.add(scr);
  } else if (variant === 'module') {
    addBox(pickup, 0.26, 0.09, 0.18, mats.steelDark, 0, 0.045, 0, true, false);
    addBox(pickup, 0.2, 0.02, 0.04, ledMat, 0, 0.095, 0.04, false, false);
    addBox(pickup, 0.12, 0.015, 0.04, mats.hazardYellow, -0.04, 0.092, -0.04, false, false);
  } else {
    addBox(pickup, 0.14, 0.08, 0.26, mats.rubberBlack, 0, 0.04, 0, true, false);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.28, 6), mats.steelDark);
    ant.position.set(-0.04, 0.19, -0.08);
    pickup.add(ant);
    addBox(pickup, 0.09, 0.015, 0.06, ledMat, 0.01, 0.085, 0.03, false, false);
  }

  // Subtle soft glint sprite so attentive explorers notice it from a few meters away
  const glint = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: mats.softGlowTexture,
      color: '#67e8f9',
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  glint.scale.set(0.75, 0.75, 1);
  glint.position.y = 0.22;
  glint.userData = { excludeFromExport: true };
  pickup.add(glint);

  pedestal.add(pickup);

  return {
    pedestal,
    ref: {
      id,
      title,
      note,
      position: new THREE.Vector3(x, 0.45, z),
      group: pickup,
      ledMat,
      collected: false,
    },
  };
}

/**
 * Builds a sleek, restrained first-person recon carbine/optic rig hint for Walk mode.
 */
export function buildFirstPersonRig(mats: MaterialLibrary): THREE.Group {
  const rig = new THREE.Group();
  rig.name = 'VIEW_TacticalReconRig';
  rig.userData = { excludeFromExport: true };

  // Matte black receiver & fluted M-LOK handguard
  addBox(rig, 0.056, 0.072, 0.52, mats.rubberBlack, 0, 0, -0.22, false, false);
  addBox(rig, 0.048, 0.054, 0.42, mats.steelDark, 0, 0.008, -0.62, false, false);
  // Top Picatinny rail
  addBox(rig, 0.026, 0.012, 0.78, mats.steelDark, 0, 0.042, -0.44, false, false);
  // Suppressor cylinder
  const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 12), mats.rubberBlack);
  sup.rotation.x = Math.PI / 2;
  sup.position.set(0, 0.008, -0.94);
  rig.add(sup);
  // Low-profile LPVO variable optic tube
  const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.28, 12), mats.steelDark);
  scope.rotation.x = Math.PI / 2;
  scope.position.set(0, 0.078, -0.24);
  rig.add(scope);
  addBox(rig, 0.032, 0.032, 0.025, mats.rubberBlack, 0, 0.058, -0.18, false, false);
  addBox(rig, 0.032, 0.032, 0.025, mats.rubberBlack, 0, 0.058, -0.32, false, false);

  // Tucked cleanly into bottom-right viewport edge
  rig.position.set(0.27, -0.26, -0.24);
  rig.rotation.set(0.02, 0.06, -0.02);
  return rig;
}

/**
 * Assembles all tactical props, interactive terminal, generator, extraction pad, and intel items.
 */
export function buildTacticalProps(mats: MaterialLibrary): TacticalBuildResult {
  const group = new THREE.Group();
  group.name = 'ENV_Tactical_Props';

  const colliders: AABBCollider[] = [];
  const exportables: ExportableAssetEntry[] = [];
  const intelItems: IntelItemRef[] = [];

  // 1. Interactive Signal Terminal at (0.45, 0, -6.2) facing South (+Z)
  const term = buildSignalTerminal(mats);
  const terminalPosition = new THREE.Vector3(0.45, 0, -6.2);
  term.group.position.copy(terminalPosition);
  group.add(term.group);
  exportables.push({
    id: 'prop-signal-terminal',
    name: 'SATCOM Signal Terminal',
    category: 'Tactical',
    description: 'Interactive ruggedized relay console with animated LCD screen, battery module & telemetry antenna.',
    sourceFile: 'src/scene/props/tactical.ts',
    node: term.group,
  });
  colliders.push({
    id: 'col-signal-terminal',
    label: 'Signal Terminal',
    minX: -0.58,
    maxX: 1.48,
    minZ: -6.96,
    maxZ: -5.44,
    maxY: 1.9,
    category: 'prop',
  });

  // 2. Silenced Backup Diesel Generator at (-3.55, 0, -8.1)
  const gen = buildDieselGenerator(mats);
  gen.position.set(-3.55, 0, -8.1);
  group.add(gen);
  exportables.push({
    id: 'prop-generator',
    name: 'Silenced Diesel Generator',
    category: 'Tactical',
    description: 'Sound-attenuated backup power unit with louvers, control bezel, hazard trim & exhaust stack.',
    sourceFile: 'src/scene/props/tactical.ts',
    node: gen,
  });
  colliders.push({
    id: 'col-generator',
    label: 'Diesel Generator',
    minX: -4.65,
    maxX: -2.45,
    minZ: -8.72,
    maxZ: -7.48,
    maxY: 1.5,
    category: 'prop',
  });

  // 3. Extraction LZ-04 Pad at (8.8, 0, -1.2)
  const extractionPosition = new THREE.Vector3(8.8, 0, -1.2);
  const lz = buildExtractionPad(mats);
  lz.group.position.copy(extractionPosition);
  group.add(lz.group);
  exportables.push({
    id: 'prop-extraction-pad',
    name: 'Extraction LZ-04 Pad',
    category: 'Tactical',
    description: 'Weathered painted helipad decal, 4 addressable corner strobe beacons & articulated windsock mast.',
    sourceFile: 'src/scene/props/tactical.ts',
    node: lz.group,
  });
  colliders.push({
    id: 'col-windsock-mast',
    label: 'Windsock Mast',
    minX: 12.3,
    maxX: 12.85,
    minZ: 2.38,
    maxZ: 2.95,
    maxY: 3.2,
    category: 'prop',
  });

  // 4. NE Overwatch Spotter Nest (portable tripod worklight + folded tarp + case)
  const overwatch = new THREE.Group();
  overwatch.name = 'PROP_Overwatch_Nest';
  const tarp = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.025, 0.92), mats.tarpMatte);
  tarp.position.set(6.4, 0.015, -9.65);
  tarp.rotation.y = 0.08;
  tarp.receiveShadow = true;
  overwatch.add(tarp);

  const spotCase = buildPelicanCase(0.86, 0.36, 0.44, mats.rubberBlack, mats);
  spotCase.position.set(4.55, 0, -9.45);
  spotCase.rotation.y = -0.22;
  overwatch.add(spotCase);

  const worklight = buildTripodWorklight(mats);
  worklight.position.set(3.25, 0, -9.2);
  worklight.rotation.y = 2.45; // aimed gently back toward terminal & overlook
  overwatch.add(worklight);
  group.add(overwatch);
  colliders.push({
    id: 'col-overwatch-gear',
    label: 'Overwatch Spotter Gear',
    minX: 2.9,
    maxX: 5.05,
    minZ: -9.85,
    maxZ: -8.9,
    maxY: 1.6,
    category: 'prop',
  });

  // 5. Tactical Cover Case Clusters (clean lane framing)
  const coverGroup = new THREE.Group();
  coverGroup.name = 'PROP_Tactical_CoverCases';

  // Cluster A: Near central skylight SE flank (low waist cover)
  const ca1 = buildPelicanCase(1.12, 0.62, 0.64, mats.steelPaintedOlive, mats);
  ca1.position.set(1.25, 0, 1.9);
  ca1.rotation.y = 0.14;
  coverGroup.add(ca1);
  const ca2 = buildPelicanCase(0.76, 0.44, 0.5, mats.rubberBlack, mats);
  ca2.position.set(1.18, 0.62, 1.92);
  ca2.rotation.y = -0.24;
  coverGroup.add(ca2);
  colliders.push({
    id: 'col-cover-a',
    label: 'Equipment Case Stack',
    minX: 0.62,
    maxX: 1.9,
    minZ: 1.48,
    maxZ: 2.34,
    maxY: 1.1,
    category: 'prop',
  });

  // Cluster B: Heavy wooden cable spool + crate near south parapet alcove (frames Intel #3)
  const spool = new THREE.Group();
  spool.position.set(-4.5, 0, 8.95);
  const flangeGeo = new THREE.CylinderGeometry(0.64, 0.64, 0.07, 18);
  const fBot = new THREE.Mesh(flangeGeo, mats.woodSpool);
  fBot.position.y = 0.035;
  fBot.castShadow = true;
  fBot.receiveShadow = true;
  spool.add(fBot);
  const fTop = new THREE.Mesh(flangeGeo, mats.woodSpool);
  fTop.position.y = 0.86;
  fTop.castShadow = true;
  fTop.receiveShadow = true;
  spool.add(fTop);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.78, 16), mats.rubberBlack);
  core.position.y = 0.45;
  core.castShadow = true;
  spool.add(core);
  coverGroup.add(spool);
  colliders.push({
    id: 'col-cable-spool',
    label: 'Cable Spool',
    minX: -5.18,
    maxX: -3.82,
    minZ: 8.28,
    maxZ: 9.62,
    maxY: 0.92,
    category: 'prop',
  });

  // Cluster C: Safety cones (small visual detail near skylight & SW door)
  const addCone = (x: number, z: number) => {
    const cg = new THREE.Group();
    cg.position.set(x, 0, z);
    addBox(cg, 0.34, 0.04, 0.34, mats.rubberBlack, 0, 0.02, 0, false, true);
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.56, 12), mats.coneOrange);
    body.position.y = 0.32;
    body.castShadow = true;
    cg.add(body);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.095, 0.11, 12), mats.targetDishWhite);
    band.position.y = 0.4;
    cg.add(band);
    coverGroup.add(cg);
  };
  addCone(-5.0, 4.9);
  addCone(5.3, 4.65);
  addCone(-5.2, -5.0);

  group.add(coverGroup);
  exportables.push({
    id: 'prop-tactical-cases',
    name: 'Tactical Cases & Cable Spool',
    category: 'Tactical',
    description: 'Ribbed mil-spec Pelican cases, wooden utility cable drum & reflective safety cones.',
    sourceFile: 'src/scene/props/tactical.ts',
    node: coverGroup,
  });

  // 6. Three Discoverable Bonus Intel Items (each tucked in a distinct rooftop quadrant)
  const i1 = buildIntelPickup(
    'intel-01',
    'Encrypted Field Tablet',
    'AHU-01 maintenance log & relay frequency key.',
    -11.88,
    -7.4,
    'tablet',
    mats,
  );
  const i2 = buildIntelPickup(
    'intel-02',
    'Cipher Cartridge',
    'Recovered from SE riser pipe maintenance nook.',
    11.4,
    8.55,
    'module',
    mats,
  );
  const i3 = buildIntelPickup(
    'intel-03',
    'Recon Burst Radio',
    'Intercepted dispatch confirming Relay Alpha coordinates.',
    -3.1,
    8.95,
    'radio',
    mats,
  );
  group.add(i1.pedestal, i2.pedestal, i3.pedestal);
  intelItems.push(i1.ref, i2.ref, i3.ref);
  colliders.push(
    { id: 'col-intel-01', label: 'Intel Case NW', minX: -12.26, maxX: -11.5, minZ: -7.74, maxZ: -7.06, maxY: 0.55, category: 'prop' },
    { id: 'col-intel-02', label: 'Intel Case SE', minX: 10.98, maxX: 11.82, minZ: 8.2, maxZ: 8.9, maxY: 0.55, category: 'prop' },
    { id: 'col-intel-03', label: 'Intel Case S', minX: -3.52, maxX: -2.68, minZ: 8.6, maxZ: 9.3, maxY: 0.55, category: 'prop' },
  );

  return {
    group,
    terminalPosition,
    terminalBeaconMat: term.beaconMat,
    terminalBeaconSprite: term.beaconSprite,
    terminalLight: term.light,
    terminalWhip: term.whip,
    extractionPosition,
    extractionRadius: 3.1,
    lzBeacons: lz.beacons,
    lzLight: lz.lzLight,
    windsockPivot: lz.windsockPivot,
    worklightPosition: new THREE.Vector3(2.9, 1.85, -8.7),
    generatorExhaustOrigin: new THREE.Vector3(-4.17, 2.02, -7.98),
    intelItems,
    colliders,
    exportables,
  };
}
