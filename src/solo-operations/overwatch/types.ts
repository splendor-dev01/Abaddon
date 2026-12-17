import * as THREE from 'three';

export type CameraMode = 'orbit' | 'walk';

export type MissionStage =
  | 'terminal'
  | 'acquire'
  | 'extract'
  | 'complete';

export interface AABBCollider {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  category: 'architecture' | 'hvac' | 'pipe' | 'prop' | 'boundary';
}

export interface WalkableRamp {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  surface: 'concrete' | 'metal';
  getHeight: (x: number, z: number) => number;
}

export interface InteractableMarker {
  id: string;
  type: 'terminal' | 'intel' | 'extraction' | 'target';
  label: string;
  position: [number, number, number];
  radius: number;
  collected?: boolean;
}

export interface IntelItemRef {
  id: string;
  title: string;
  note: string;
  position: THREE.Vector3;
  group: THREE.Group;
  ledMat: THREE.MeshStandardMaterial;
  collected: boolean;
}

export interface ExportableAssetEntry {
  id: string;
  name: string;
  category: 'Architecture' | 'HVAC' | 'Piping' | 'Tactical' | 'Environment';
  description: string;
  sourceFile: string;
  node: THREE.Object3D;
}

export interface AssetCreditEntry {
  name: string;
  type: '3D Geometry' | 'PBR Texture Set' | 'GLSL Shader' | 'Procedural Audio' | 'Library';
  source: string;
  license: string;
  notes: string;
}

export interface SceneStats {
  fps: number;
  triangles: number;
  calls: number;
  geometries: number;
  textures: number;
  colliders: number;
  waypoints: number;
}

export interface InteractPrompt {
  id: string;
  type: 'terminal' | 'intel';
  title: string;
  action: string;
  progress: number; // 0..1 while interacting
}

export interface HudSnapshot {
  ready: boolean;
  mode: CameraMode;
  stage: MissionStage;
  objectiveTitle: string;
  objectiveDetail: string;
  intelFound: number;
  intelTotal: number;
  toast: { id: number; text: string; tone: 'info' | 'success' | 'amber' } | null;
  prompt: InteractPrompt | null;
  aiming: boolean;
  zoomLevel: 4 | 8;
  rangeMeters: number;
  bearingDeg: number;
  targetBearingDeg: number | null;
  targetInReticle: boolean;
  targetLockProgress: number; // 0..1
  extractProgress: number; // 0..1
  crouching: boolean;
  pointerLocked: boolean;
  muted: boolean;
  elapsedSeconds: number;
  isTouch: boolean;
  showDebug: boolean;
  stats: SceneStats;
}

export interface SceneManifest {
  name: string;
  version: string;
  coordinateSystem: 'Right-Handed Y-Up';
  units: 'meters (1 unit = 1m)';
  license: 'MIT / CC0-1.0 Dual (Original Procedural Assets)';
  generatedAt: string;
  bounds: {
    deckMin: [number, number, number];
    deckMax: [number, number, number];
    walkableMin: [number, number, number];
    walkableMax: [number, number, number];
  };
  spawn: {
    position: [number, number, number];
    yawRad: number;
    eyeHeightStand: number;
    eyeHeightCrouch: number;
  };
  markers: InteractableMarker[];
  navWaypoints: Array<{ id: string; position: [number, number, number]; connectsTo: string[] }>;
  colliders: AABBCollider[];
  lighting: {
    toneMapping: 'ACESFilmicToneMapping';
    exposure: number;
    sunDirection: [number, number, number];
    sunColor: string;
    sunIntensity: number;
    hemiSky: string;
    hemiGround: string;
    hemiIntensity: number;
    fogColor: string;
    fogDensity: number;
  };
  animatedNodeNames: string[];
}

export interface MaterialLibrary {
  roofDeck: THREE.MeshStandardMaterial;
  roofDeckDark: THREE.MeshStandardMaterial;
  puddle: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  concreteDark: THREE.MeshStandardMaterial;
  concreteCurb: THREE.MeshStandardMaterial;
  galvanized: THREE.MeshStandardMaterial;
  galvanizedDark: THREE.MeshStandardMaterial;
  galvanizedDuct: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  steelPaintedOlive: THREE.MeshStandardMaterial;
  steelPaintedSlate: THREE.MeshStandardMaterial;
  steelDoor: THREE.MeshStandardMaterial;
  hazardYellow: THREE.MeshStandardMaterial;
  hazardStripe: THREE.MeshStandardMaterial;
  pipeAluminum: THREE.MeshStandardMaterial;
  pipeYellow: THREE.MeshStandardMaterial;
  pipeRed: THREE.MeshStandardMaterial;
  pipeBlue: THREE.MeshStandardMaterial;
  rubberBlack: THREE.MeshStandardMaterial;
  louver: THREE.MeshStandardMaterial;
  grate: THREE.MeshStandardMaterial;
  diamondPlate: THREE.MeshStandardMaterial;
  skylightGlass: THREE.MeshStandardMaterial;
  doorVisionGlass: THREE.MeshStandardMaterial;
  copingMetal: THREE.MeshStandardMaterial;
  woodSpool: THREE.MeshStandardMaterial;
  coneOrange: THREE.MeshStandardMaterial;
  tarpMatte: THREE.MeshStandardMaterial;
  helipadDecal: THREE.MeshStandardMaterial;
  walkwayLine: THREE.MeshStandardMaterial;
  signRoofAccess: THREE.MeshStandardMaterial;
  signHighVoltage: THREE.MeshStandardMaterial;
  signCaution: THREE.MeshStandardMaterial;
  fanBlade: THREE.MeshStandardMaterial;
  fanGrille: THREE.MeshStandardMaterial;
  copper: THREE.MeshStandardMaterial;
  emissiveWarmBulb: THREE.MeshStandardMaterial;
  emissiveCoolBulb: THREE.MeshStandardMaterial;
  emissiveRedBeacon: THREE.MeshStandardMaterial;
  emissiveGreenLed: THREE.MeshStandardMaterial;
  emissiveAmberLed: THREE.MeshStandardMaterial;
  emissiveCyanLed: THREE.MeshStandardMaterial;
  windsock: THREE.MeshStandardMaterial;
  softGlowTexture: THREE.CanvasTexture;
  smokePuffTexture: THREE.CanvasTexture;
  terminalScreen: THREE.MeshStandardMaterial;
  terminalScreenCanvas: HTMLCanvasElement;
  terminalScreenTexture: THREE.CanvasTexture;
  cityFacades: THREE.MeshStandardMaterial[];
  cityGlassDark: THREE.MeshStandardMaterial;
  cityConcrete: THREE.MeshStandardMaterial;
  targetDishWhite: THREE.MeshStandardMaterial;
  dispose: () => void;
}
