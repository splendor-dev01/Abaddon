import * as THREE from 'three';
import { createRng } from './prng';
import { ExportableAssetEntry, MaterialLibrary } from './types';

export interface CityBuildResult {
  group: THREE.Group;
  targetTower: THREE.Group;
  targetHitMesh: THREE.Mesh;
  targetWorldPos: THREE.Vector3;
  targetBeaconMat: THREE.MeshStandardMaterial;
  targetBeaconSprite: THREE.Sprite;
  targetDishPivot: THREE.Object3D;
  faaBeacons: Array<{ mat: THREE.MeshStandardMaterial; sprite: THREE.Sprite; phase: number }>;
  trafficSystem: {
    update: (elapsed: number) => void;
  };
  helicopter: {
    root: THREE.Group;
    mainRotor: THREE.Object3D;
    tailRotor: THREE.Object3D;
    searchlight: THREE.Mesh;
  };
  exportables: ExportableAssetEntry[];
}

function pointToSegmentDist2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const apx = px - ax;
  const apz = pz - az;
  const abLenSq = abx * abx + abz * abz;
  const t = Math.max(0, Math.min(1, (apx * abx + apz * abz) / abLenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

/**
 * Builds the detailed Distant Target Rooftop Tower ("Relay Alpha") at (28, -86), roof Y = +11m.
 */
function buildTargetTower(mats: MaterialLibrary) {
  const tower = new THREE.Group();
  tower.name = 'ENV_TargetTower_NE';
  const streetY = -62;
  const roofY = 11.0;
  const h = roofY - streetY; // 73m
  const w = 24;
  const d = 19;
  tower.position.set(28, 0, -86);

  // Clone facade material with crisp repeat scaling matched to tower dimensions
  const facMat = mats.cityFacades[0].clone();
  facMat.name = 'MAT_TargetTower_Facade';
  if (mats.cityFacades[0].map) {
    facMat.map = mats.cityFacades[0].map.clone();
    facMat.map.repeat.set(2.0, 4.4);
    facMat.map.needsUpdate = true;
  }
  if (mats.cityFacades[0].emissiveMap) {
    facMat.emissiveMap = mats.cityFacades[0].emissiveMap.clone();
    facMat.emissiveMap.repeat.set(2.0, 4.4);
    facMat.emissiveMap.needsUpdate = true;
  }
  if (mats.cityFacades[0].roughnessMap) {
    facMat.roughnessMap = mats.cityFacades[0].roughnessMap.clone();
    facMat.roughnessMap.repeat.set(2.0, 4.4);
    facMat.roughnessMap.needsUpdate = true;
  }
  facMat.emissiveIntensity = 1.05;

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facMat);
  body.position.y = (streetY + roofY) / 2;
  tower.add(body);

  // Architectural roof cornice & parapet rim
  const crown = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 1.3, d + 0.8), mats.concreteDark);
  crown.position.y = roofY + 0.25;
  tower.add(crown);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(w - 0.6, 0.2, d - 0.6), mats.roofDeckDark);
  deck.position.y = roofY + 0.05;
  tower.add(deck);

  // Mechanical penthouse set slightly back on target rooftop
  const pent = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.2, 8.2), mats.concrete);
  pent.position.set(-2.5, roofY + 2.1, -3.5);
  tower.add(pent);

  // Glowing amber rooftop floodlight strip washing the penthouse facade (reads cleanly through 4x-8x optic!)
  const floodStrip = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.25, 0.2), mats.emissiveWarmBulb);
  floodStrip.position.set(-2.5, roofY + 4.05, 0.72);
  tower.add(floodStrip);
  const floodGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: mats.softGlowTexture,
      color: '#ff9e44',
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  floodGlow.scale.set(14, 7, 1);
  floodGlow.position.set(-2.0, roofY + 3.1, 1.6);
  floodGlow.userData = { excludeFromExport: true };
  tower.add(floodGlow);

  // Secondary HVAC units & crates on target roof
  const hvac1 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.0, 2.8), mats.galvanizedDark);
  hvac1.position.set(-7.5, roofY + 1.0, 3.8);
  tower.add(hvac1);
  const hvac2 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 2.4), mats.galvanizedDark);
  hvac2.position.set(7.6, roofY + 0.8, -1.5);
  tower.add(hvac2);

  // PRIMARY TARGET: Relay Alpha Parabolic Satellite Dish & Comms Spire on south-front edge
  const relay = new THREE.Group();
  relay.name = 'TARGET_RelayAlpha_Assembly';
  relay.position.set(1.5, roofY, 3.2);

  const ped = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 3.2), mats.steelDark);
  ped.position.y = 0.9;
  relay.add(ped);

  const dishPivot = new THREE.Group();
  dishPivot.name = 'TARGET_RelayAlpha_Dish';
  dishPivot.position.set(0, 3.3, 0.2);
  // Concave parabolic reflector built from LatheGeometry
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const r = (i / 10) * 2.15;
    pts.push(new THREE.Vector2(r, r * r * 0.19));
  }
  const dishGeo = new THREE.LatheGeometry(pts, 20);
  dishGeo.rotateX(Math.PI / 2 - 0.25); // tilted gently skyward facing south toward player
  const dish = new THREE.Mesh(dishGeo, mats.targetDishWhite);
  dishPivot.add(dish);
  // Feed horn spire jutting out of dish center
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.8, 8), mats.steelDark);
  horn.rotation.x = Math.PI / 2 - 0.25;
  horn.position.set(0, 0.26, 0.95);
  dishPivot.add(horn);
  relay.add(dishPivot);

  // Vertical antenna mast rising behind dish
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.18, 9.2, 8), mats.galvanizedDark);
  spire.position.set(0, 4.6, -1.1);
  relay.add(spire);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 0.14), mats.steelDark);
  cross.position.set(0, 7.2, -1.1);
  relay.add(cross);

  // Pulsing crimson-amber target beacon at spire top (turns bright emerald once designated!)
  const beaconMat = new THREE.MeshStandardMaterial({
    name: 'MAT_Target_RelayBeacon',
    color: '#ff6b57',
    emissive: new THREE.Color('#ff3b2f'),
    emissiveIntensity: 5.5,
    roughness: 0.15,
  });
  const beaconBulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), beaconMat);
  beaconBulb.position.set(0, 9.35, -1.1);
  relay.add(beaconBulb);

  const beaconSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: mats.softGlowTexture,
      color: '#ff4233',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  beaconSprite.scale.set(5.2, 5.2, 1);
  beaconSprite.position.set(0, 9.35, -1.1);
  beaconSprite.userData = { excludeFromExport: true };
  relay.add(beaconSprite);

  tower.add(relay);

  // Invisible generous raycast lock sphere for smooth aiming & target designation
  const targetHitMesh = new THREE.Mesh(
    new THREE.SphereGeometry(4.8, 10, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
  );
  targetHitMesh.name = 'MARKER_TargetRelay_HitVolume';
  targetHitMesh.position.set(29.5, roofY + 4.4, -82.6);
  targetHitMesh.userData = { excludeFromExport: true, isTargetRelay: true };

  return {
    tower,
    targetHitMesh,
    targetWorldPos: targetHitMesh.position.clone(),
    beaconMat,
    beaconSprite,
    dishPivot,
  };
}

/**
 * Builds a sleek tactical utility helicopter silhouette for circling/extraction hover.
 */
function buildExtractionHelicopter(mats: MaterialLibrary) {
  const root = new THREE.Group();
  root.name = 'PROP_Extraction_Helicopter';

  // Matte tactical charcoal fuselage
  const fuseMat = mats.steelDark;
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.85, 6.4), fuseMat);
  root.add(hull);
  // Angled cockpit nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.38, 2.2, 6), mats.cityGlassDark);
  nose.rotation.x = Math.PI / 2;
  nose.scale.set(1.0, 1.0, 0.85);
  nose.position.set(0, -0.1, 4.1);
  root.add(nose);
  // Upper turbine nacelle
  const nac = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.72, 3.2), mats.rubberBlack);
  nac.position.set(0, 1.18, 0.2);
  root.add(nac);
  // Tail boom
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.56, 6.8, 8), fuseMat);
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 0.45, -6.2);
  root.add(boom);
  // Vertical tail fin
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.9, 1.1), fuseMat);
  fin.position.set(0, 1.15, -9.5);
  fin.rotation.x = -0.22;
  root.add(fin);
  // Horizontal stabilizer
  const stab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.72), fuseMat);
  stab.position.set(0, 0.42, -8.8);
  root.add(stab);
  // Landing skids
  for (const sx of [-1.05, 1.05]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.4, 6), mats.steelDark);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(sx, -1.25, 0.4);
    root.add(skid);
  }

  // Spinning 4-blade main rotor
  const mainRotor = new THREE.Group();
  mainRotor.name = 'PROP_Helicopter_MainRotor';
  mainRotor.position.set(0, 1.78, 0.35);
  const bGeo = new THREE.BoxGeometry(0.32, 0.04, 11.4);
  const b1 = new THREE.Mesh(bGeo, mats.rubberBlack);
  const b2 = new THREE.Mesh(bGeo, mats.rubberBlack);
  b2.rotation.y = Math.PI / 2;
  mainRotor.add(b1, b2);
  root.add(mainRotor);

  // Spinning tail rotor
  const tailRotor = new THREE.Group();
  tailRotor.name = 'PROP_Helicopter_TailRotor';
  tailRotor.position.set(0.28, 1.35, -9.55);
  const tbGeo = new THREE.BoxGeometry(0.04, 2.2, 0.18);
  const tb1 = new THREE.Mesh(tbGeo, mats.rubberBlack);
  const tb2 = new THREE.Mesh(tbGeo, mats.rubberBlack);
  tb2.rotation.x = Math.PI / 2;
  tailRotor.add(tb1, tb2);
  root.add(tailRotor);

  // Subtle red/green wingtip nav lights
  const addNav = (x: number, y: number, z: number, color: string, scale = 1.4) => {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: mats.softGlowTexture,
        color,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sp.scale.set(scale, scale, 1);
    sp.position.set(x, y, z);
    sp.userData = { excludeFromExport: true };
    root.add(sp);
  };
  addNav(1.25, 0.1, 1.0, '#ff3333', 1.3);
  addNav(-1.25, 0.1, 1.0, '#22c55e', 1.3);
  addNav(0, 2.2, -9.5, '#ffffff', 1.1);

  // Soft downward searchlight cone (fades brighter when approaching LZ)
  const coneGeo = new THREE.ConeGeometry(4.8, 22, 18, 1, true);
  coneGeo.translate(0, -11, 0);
  const coneMat = new THREE.MeshBasicMaterial({
    color: '#dceeff',
    transparent: true,
    opacity: 0.055,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const searchlight = new THREE.Mesh(coneGeo, coneMat);
  searchlight.position.set(0, -0.75, 3.6);
  searchlight.rotation.x = -0.52;
  searchlight.userData = { excludeFromExport: true };
  root.add(searchlight);

  return { root, mainRotor, tailRotor, searchlight };
}

/**
 * Builds the 360-degree surrounding dusk metropolitan skyline, target tower, and deep street canyon.
 */
export function buildCityEnvironment(mats: MaterialLibrary): CityBuildResult {
  const group = new THREE.Group();
  group.name = 'ENV_CitySkyline';

  const faaBeacons: Array<{ mat: THREE.MeshStandardMaterial; sprite: THREE.Sprite; phase: number }> = [];
  const exportables: ExportableAssetEntry[] = [];
  const streetY = -62;

  // 1. Deep shadowed downtown ground plane
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(760, 760),
    new THREE.MeshStandardMaterial({
      name: 'MAT_City_StreetGround',
      color: '#11151d',
      roughness: 0.72,
      metalness: 0.25,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = streetY;
  group.add(ground);

  // 2. Distant Target Rooftop Tower (Relay Alpha)
  const tgt = buildTargetTower(mats);
  group.add(tgt.tower);
  group.add(tgt.targetHitMesh);
  exportables.push({
    id: 'env-target-tower',
    name: 'Target Rooftop Tower (Relay Alpha)',
    category: 'Environment',
    description: 'Distant skyscraper objective tower with penthouse, floodlight glow, parabolic dish & beacon spire.',
    sourceFile: 'src/scene/city.ts',
    node: tgt.tower,
  });

  // 3. Curated Ring-1 Hero Flanking Towers (frames skyline dramatically while leaving sightline & sunset open!)
  const placed: Array<{ x: number; z: number; r: number }> = [
    { x: 0, z: 0, r: 22 }, // host building + avenue clearance
    { x: 28, z: -86, r: 21 }, // target tower clearance
  ];

  const heroSpecs: Array<[number, number, number, number, number, number, boolean]> = [
    // [x, z, w, d, topY, facadeIdx, hasBeacon]
    [-22, -72, 26, 22, 46, 1, true],   // tall sleek tower left of target sightline
    [72, -76, 28, 24, 58, 3, true],    // tall glass tower right of target sightline
    [66, -12, 26, 30, 32, 0, false],   // east avenue mid-high tower
    [62, 42, 24, 24, 52, 2, true],     // SE tall precast tower
    [-58, -18, 24, 26, 18, 3, false],  // west tower (kept moderate so dusk sun glows above!)
    [-64, 34, 26, 24, 14, 0, false],   // WSW sunset notch (low!)
    [-14, 62, 28, 22, 38, 1, true],    // south tall tower
    [24, 68, 24, 24, 22, 2, false],    // SSE tower
    [-56, -68, 24, 26, 34, 2, false],  // NW tower
    [98, -36, 30, 28, 84, 1, true],    // iconic far-east supertall
    [-4, -138, 32, 28, 92, 3, true],   // iconic far-north supertall behind gap
    [68, -142, 30, 28, 76, 0, true],   // far NNE supertall
  ];

  const addSkyscraper = (
    x: number,
    z: number,
    w: number,
    d: number,
    topY: number,
    facadeIdx: number,
    hasBeacon: boolean,
    rng: () => number,
    detailed: boolean,
  ) => {
    const h = Math.max(24, topY - streetY);
    const mat = mats.cityFacades[facadeIdx % mats.cityFacades.length];
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    b.position.set(x, streetY + h / 2, z);
    group.add(b);

    // Architectural roof parapet rim / setback mechanical crown
    if (detailed || rng() > 0.45) {
      const capH = 1.4 + rng() * 2.2;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, capH, d + 0.5), mats.cityConcrete);
      cap.position.set(x, topY + capH / 2 - 0.3, z);
      group.add(cap);

      if (rng() > 0.35) {
        const sw = w * (0.45 + rng() * 0.25);
        const sd = d * (0.45 + rng() * 0.25);
        const sh = 4 + rng() * 10;
        const setback = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sd), mat);
        setback.position.set(x, topY + sh / 2, z);
        group.add(setback);
      }
    }

    // Subtle blinking FAA aviation red beacon on tall towers
    if (hasBeacon) {
      const spireH = 8 + rng() * 12;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.24, spireH, 6), mats.steelDark);
      spire.position.set(x, topY + spireH / 2, z);
      group.add(spire);

      const bMat = mats.emissiveRedBeacon.clone();
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), bMat);
      bulb.position.set(x, topY + spireH, z);
      group.add(bulb);

      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: mats.softGlowTexture,
          color: '#ff2b2b',
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      sp.scale.set(4.5, 4.5, 1);
      sp.position.set(x, topY + spireH, z);
      sp.userData = { excludeFromExport: true };
      group.add(sp);
      faaBeacons.push({ mat: bMat, sprite: sp, phase: rng() * Math.PI * 2 });
    }
  };

  const rng = createRng(40491);
  for (const [x, z, w, d, topY, fIdx, beacon] of heroSpecs) {
    addSkyscraper(x, z, w, d, topY, fIdx, beacon, rng, true);
    placed.push({ x, z, r: Math.hypot(w, d) * 0.56 });
  }

  // 4. Procedural Ring-2 Dense Metropolitan Horizon (36 additional varied towers)
  let added = 0;
  let attempts = 0;
  while (added < 38 && attempts < 500) {
    attempts++;
    const angle = rng() * Math.PI * 2;
    const dist = 92 + rng() * 165;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const w = 18 + rng() * 24;
    const d = 18 + rng() * 24;
    const r = Math.hypot(w, d) * 0.56;

    // Preserve target sightline corridor from NE overlook (5.6, -10.5) to (28, -86)
    if (pointToSegmentDist2D(x, z, 5.6, -10.5, 29, -86) < r + 9) continue;

    // Reject overlaps with existing towers
    let overlaps = false;
    for (const p of placed) {
      if (Math.hypot(x - p.x, z - p.z) < r + p.r + 6) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    // Keep WSW sunset azimuth slightly lower so the warm amber sky glows through dramatically
    const sunDot = (x * -0.84 + z * 0.51) / dist;
    let topY = -8 + rng() * 92;
    if (sunDot > 0.72) {
      topY = Math.min(topY, 16 + rng() * 14);
    }

    const fIdx = Math.floor(rng() * mats.cityFacades.length);
    const hasBeacon = topY > 56 && rng() > 0.4;
    addSkyscraper(x, z, w, d, topY, fIdx, hasBeacon, rng, dist < 130);
    placed.push({ x, z, r });
    added++;
  }

  // 5. Deep Street Canyon Ambient Warm Streetlamp Glows + Moving Traffic Dots (Instanced Points!)
  const lampCount = 70;
  const lampPositions = new Float32Array(lampCount * 3);
  for (let i = 0; i < lampCount; i++) {
    const alongNorth = i < 35;
    if (alongNorth) {
      lampPositions[i * 3] = -140 + (i / 35) * 290;
      lampPositions[i * 3 + 1] = streetY + 4.5;
      lampPositions[i * 3 + 2] = -36 + (i % 2 === 0 ? -5.5 : 5.5);
    } else {
      const k = i - 35;
      lampPositions[i * 3] = 36 + (k % 2 === 0 ? -5.5 : 5.5);
      lampPositions[i * 3 + 1] = streetY + 4.5;
      lampPositions[i * 3 + 2] = -140 + (k / 35) * 280;
    }
  }
  const lampGeo = new THREE.BufferGeometry();
  lampGeo.setAttribute('position', new THREE.BufferAttribute(lampPositions, 3));
  const lampPoints = new THREE.Points(
    lampGeo,
    new THREE.PointsMaterial({
      color: '#ffaa52',
      size: 2.6,
      map: mats.softGlowTexture,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  lampPoints.userData = { excludeFromExport: true };
  group.add(lampPoints);

  // Moving tiny car headlights/taillights along North & East avenues
  const carCount = 44;
  const carPos = new Float32Array(carCount * 3);
  const carCol = new Float32Array(carCount * 3);
  const carMeta: Array<{ axis: 'x' | 'z'; lane: number; speed: number; offset: number }> = [];
  for (let i = 0; i < carCount; i++) {
    const axis = i % 2 === 0 ? 'x' : 'z';
    const dir = i % 4 < 2 ? 1 : -1;
    const lane = axis === 'x' ? -36 + dir * 2.2 : 36 + dir * 2.2;
    carMeta.push({ axis, lane, speed: dir * (10 + rng() * 9), offset: rng() * 320 });
    // Red taillights vs warm-white headlights
    if (dir > 0) {
      carCol[i * 3] = 1.0;
      carCol[i * 3 + 1] = 0.22;
      carCol[i * 3 + 2] = 0.16;
    } else {
      carCol[i * 3] = 1.0;
      carCol[i * 3 + 1] = 0.92;
      carCol[i * 3 + 2] = 0.78;
    }
  }
  const carGeo = new THREE.BufferGeometry();
  carGeo.setAttribute('position', new THREE.BufferAttribute(carPos, 3));
  carGeo.setAttribute('color', new THREE.BufferAttribute(carCol, 3));
  const carPoints = new THREE.Points(
    carGeo,
    new THREE.PointsMaterial({
      size: 2.2,
      vertexColors: true,
      map: mats.softGlowTexture,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  carPoints.userData = { excludeFromExport: true };
  group.add(carPoints);

  const trafficSystem = {
    update(elapsed: number) {
      const attr = carGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < carCount; i++) {
        const m = carMeta[i];
        const raw = ((m.offset + elapsed * m.speed) % 320 + 320) % 320 - 160;
        if (m.axis === 'x') {
          attr.setXYZ(i, raw, streetY + 1.2, m.lane);
        } else {
          attr.setXYZ(i, m.lane, streetY + 1.2, raw);
        }
      }
      attr.needsUpdate = true;
    },
  };
  trafficSystem.update(0);

  // 6. Distant circling / approaching Extraction Helicopter
  const helicopter = buildExtractionHelicopter(mats);
  helicopter.root.position.set(110, 48, -110);
  group.add(helicopter.root);

  return {
    group,
    targetTower: tgt.tower,
    targetHitMesh: tgt.targetHitMesh,
    targetWorldPos: tgt.targetWorldPos,
    targetBeaconMat: tgt.beaconMat,
    targetBeaconSprite: tgt.beaconSprite,
    targetDishPivot: tgt.dishPivot,
    faaBeacons,
    trafficSystem,
    helicopter,
    exportables,
  };
}
