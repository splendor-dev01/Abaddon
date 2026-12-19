// ABADDON: reference-directed city art pass
//
// The approved reference is a visual target, not a texture to paste over the game. This module adds the pieces that
// make the existing data-driven Manhattan read like that target: a blue-hour waterfront axis, an original suspension
// bridge landmark, a layered far shore, and a restrained set of warm/cool architectural accents. The real roads,
// buildings, collision, traffic and living-world systems remain authoritative underneath it.
import * as T from 'three';
import { camera, scene } from '../core/renderer';
import { ENV, envHooks } from '../environment/env';
import { TS, AW, BW } from '../data/nyc';
import { buildBridge } from '../street/bridge';
import { isTouch } from '../core/util';

const root = new T.Group();
root.name = 'reference-directed-waterfront-axis';

const mats: Record<string, T.Material> = {};
function material(name: string, color: string | number, options: T.MeshStandardMaterialParameters = {}) {
  if (!mats[name]) mats[name] = new T.MeshStandardMaterial({ color, roughness: 0.82, ...options });
  return mats[name];
}

const shore = material('reference-shore', '#28363c', { roughness: 0.94 });
const tower = material('reference-tower', '#26333c', { roughness: 0.58, metalness: 0.18 });
const towerGlass = material('reference-tower-glass', '#173b4a', {
  roughness: 0.16,
  metalness: 0.28,
  transparent: true,
  opacity: 0.86,
});
const windowWarm = material('reference-window-warm', '#f1ad52', {
  emissive: '#c75d1c',
  emissiveIntensity: 1.5,
  roughness: 0.22,
});
const windowCool = material('reference-window-cool', '#7fc6d4', {
  emissive: '#2a8da8',
  emissiveIntensity: 1.0,
  roughness: 0.2,
});
const roofMetal = material('reference-roof-metal', '#131a20', { roughness: 0.62, metalness: 0.55 });
const brick = material('reference-brick', '#6f3433', { roughness: 0.91 });
const brickTrim = material('reference-brick-trim', '#bb7862', { roughness: 0.82 });
const neon = new T.MeshBasicMaterial({ color: '#d25cff', toneMapped: false });
const amber = new T.MeshBasicMaterial({ color: '#ffb65b', toneMapped: false });

const boxGeo = new Map<string, T.BoxGeometry>();
function box(
  parent: T.Object3D,
  size: [number, number, number],
  position: [number, number, number],
  mat: T.Material,
  name = '',
) {
  const key = size.join(',');
  let geo = boxGeo.get(key);
  if (!geo) {
    geo = new T.BoxGeometry(...size);
    boxGeo.set(key, geo);
  }
  const mesh = new T.Mesh(geo, mat);
  mesh.position.set(...position);
  mesh.name = name;
  mesh.castShadow = !isTouch;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function cylinder(parent: T.Object3D, radius: number, height: number, position: [number, number, number], mat: T.Material, radial = 10) {
  const mesh = new T.Mesh(new T.CylinderGeometry(radius, radius * 1.03, height, radial), mat);
  mesh.position.set(...position);
  mesh.castShadow = !isTouch;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function stripe(parent: T.Object3D, position: [number, number, number], size: [number, number, number], mat: T.Material) {
  return box(parent, size, position, mat, 'reference-window-band');
}

function addTower(parent: T.Group, x: number, z: number, width: number, depth: number, height: number, glassy: boolean, seed: number) {
  const g = new T.Group();
  g.position.set(x, 0, z);
  g.name = glassy ? 'reference-glass-tower' : 'reference-masonry-tower';
  parent.add(g);
  const body = glassy ? towerGlass : tower;
  box(g, [width, height, depth], [0, height / 2, 0], body, 'reference-tower-body');
  if (!glassy) {
    // Dark recessed bays and warm rooms break up the far masonry silhouette without a texture atlas.
    const cols = Math.max(3, Math.floor(width / 3.2));
    const rows = Math.max(4, Math.floor(height / 3.4));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r * 11 + c * 7 + seed) % 7 > 2) continue;
        const x0 = -width / 2 + (c + 0.5) * (width / cols);
        const y0 = 1.3 + (r + 0.5) * ((height - 1.6) / rows);
        box(g, [Math.max(0.42, width / cols - 0.5), 1.05, 0.035], [x0, y0, -depth / 2 - 0.025], windowWarm, 'reference-warm-window');
      }
    }
  } else {
    const bays = Math.max(4, Math.floor(width / 2.5));
    for (let c = 1; c < bays; c++) {
      const x0 = -width / 2 + (c * width) / bays;
      stripe(g, [x0, height / 2, -depth / 2 - 0.035], [0.045, height - 0.8, 0.05], roofMetal);
    }
    for (let r = 1; r < Math.floor(height / 3.2); r++) {
      const y0 = 0.8 + r * 3.2;
      stripe(g, [0, y0, -depth / 2 - 0.04], [width - 0.3, 0.08, 0.05], r % 3 === 0 ? windowWarm : windowCool);
    }
  }
  // Roof mechanicals give the skyline the same lived-in silhouette as the reference.
  if (height > 48) {
    box(g, [width * 0.34, 1.4, depth * 0.28], [width * 0.08, height + 0.7, 0], roofMetal, 'reference-roof-plant');
    cylinder(g, Math.max(0.45, width * 0.055), 2.3, [-width * 0.25, height + 1.8, depth * 0.12], roofMetal, 10);
  }
}

function addRowFront(parent: T.Group, x: number, z: number, width: number, height: number, side: number, seed: number) {
  const g = new T.Group();
  g.position.set(x, 0, z);
  g.rotation.y = side * Math.PI * 0.5;
  g.name = 'reference-brick-frontage';
  parent.add(g);
  box(g, [width, height, 0.8], [0, height / 2, 0], brick, 'reference-brick-building');
  const bays = Math.max(3, Math.floor(width / 2.3));
  const floors = Math.max(3, Math.floor(height / 3.3));
  for (let f = 0; f < floors; f++) {
    const y = 1.0 + f * 3.3;
    for (let c = 0; c < bays; c++) {
      if ((c * 3 + f * 5 + seed) % 8 > 5) continue;
      const px = -width / 2 + (c + 0.5) * (width / bays);
      const lit = (c + f + seed) % 4 !== 0;
      box(g, [Math.max(0.42, width / bays - 0.48), 1.35, 0.035], [px, y, -0.42], lit ? windowWarm : windowCool, 'reference-row-window');
    }
  }
  // A restrained fire escape and cornice read at street level; the detailed district still owns collision and entry.
  for (let f = 1; f < floors; f++) {
    const y = f * 3.3 + 1.9;
    box(g, [width * 0.62, 0.08, 1.05], [0, y, -0.7], roofMetal, 'reference-fire-escape-platform');
    box(g, [width * 0.62, 0.85, 0.045], [0, y + 0.42, -1.2], roofMetal, 'reference-fire-escape-rail');
  }
  box(g, [width + 0.16, 0.3, 1.0], [0, height - 0.15, 0], brickTrim, 'reference-cornice');
  // Water-tank silhouette, characteristic of the approved brick skyline.
  if (height > 13) {
    cylinder(g, 1.0, 2.1, [width * 0.2, height + 1.7, 0], roofMetal, 12);
    for (const xx of [-0.55, 0.55]) box(g, [0.09, 1.2, 0.09], [width * 0.2 + xx, height + 0.55, 0], roofMetal, 'reference-tank-leg');
    const roof = new T.Mesh(new T.ConeGeometry(1.06, 0.42, 12), roofMetal);
    roof.position.set(width * 0.2, height + 2.95, 0);
    g.add(roof);
  }
}

function addWaterfrontAxis() {
  // BW follows the game's diagonal street grid toward the river; AW is the perpendicular bridge deck direction.
  const viewAxis = new T.Vector3(BW.x, 0, BW.z).normalize();
  const deckAxis = new T.Vector3(AW.x, 0, AW.z).normalize();
  const axis = new T.Group();
  axis.name = 'reference-waterfront-composition';
  root.add(axis);

  const bridgeCentre = new T.Vector3(TS.x, 0, TS.z).addScaledVector(viewAxis, 820);
  const bridge = buildBridge(0, 0);
  bridge.rotation.y = Math.atan2(-deckAxis.z, deckAxis.x);
  // buildBridge's local deck centre is x=45; anchor its world centre at bridgeCentre.
  bridge.position.copy(bridgeCentre).addScaledVector(deckAxis, -45);
  bridge.name = 'reference-bridge-landmark';
  bridge.traverse((o: any) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  axis.add(bridge);

  // A thin far shore and a few original, low-detail towers frame the bridge instead of leaving a blank horizon.
  const shoreCentre = bridgeCentre.clone().addScaledVector(viewAxis, 68);
  const far = new T.Group();
  far.name = 'reference-far-shore';
  far.position.set(shoreCentre.x, -0.8, shoreCentre.z);
  far.rotation.y = Math.atan2(-deckAxis.z, deckAxis.x);
  axis.add(far);
  box(far, [420, 3.5, 24], [0, 1.7, 0], shore, 'reference-far-shore-wall');
  const silhouettes = [
    [-165, 28, 30, 48, false],
    [-112, 35, 34, 70, true],
    [-62, 26, 26, 42, false],
    [6, 48, 34, 96, true],
    [58, 31, 42, 58, false],
    [120, 42, 30, 82, true],
    [174, 24, 34, 42, false],
  ] as const;
  silhouettes.forEach(([x, w, d, h, glassy], i) => addTower(far, x, 0, w, d, h, glassy, i + 2));
  // Brick shoulders echo the reference frame's low-rise blocks and keep the bridge from reading as a disconnected
  // prop. They are far-horizon architecture; the real enterable blocks remain the authoritative city foreground.
  addRowFront(far, -205, -15, 42, 18, 1, 3);
  addRowFront(far, 205, -15, 46, 21, -1, 6);

  // A small line of waterfront lamps provides warm points that remain visible through blue-hour haze.
  for (let i = -8; i <= 8; i++) {
    const x = i * 23;
    cylinder(far, 0.07, 5.2, [x, 2.6, -13], roofMetal, 6);
    box(far, [0.5, 0.08, 0.22], [x, 5.25, -13.1], amber, 'reference-waterfront-lamp');
  }
}

let initialized = false;
export const REFERENCE_LOOK = {
  enabled: true,
  root,
  axis: 'waterfront',
  palette: 'wet blue hour / brick and glass / warm windows',
  built: false,
};

export function buildReferenceVisuals() {
  if (initialized) return;
  initialized = true;
  addWaterfrontAxis();
  scene.add(root);
  REFERENCE_LOOK.built = true;
}

// Keep the reference landmark legible as the clock changes, but do not turn the whole city into a static night set.
envHooks.push((day, night) => {
  if (!REFERENCE_LOOK.built) return;
  const warmth = 0.25 + night * 0.9;
  (windowWarm as T.MeshStandardMaterial).emissiveIntensity = 0.55 + warmth * 1.1;
  (windowCool as T.MeshStandardMaterial).emissiveIntensity = 0.35 + night * 0.7;
  (amber as T.MeshBasicMaterial).color.setRGB(1, 0.38 + 0.35 * day, 0.13);
  neon.opacity = 0.72 + night * 0.28;
  // The landmark is a long-view composition element. Avoid submitting it when the player is deep in another district.
  root.visible = Math.hypot(camera.position.x - TS.x, camera.position.z - TS.z) < 2600;
});

export function referenceVisualInfo() {
  return {
    enabled: REFERENCE_LOOK.enabled,
    built: REFERENCE_LOOK.built,
    axis: REFERENCE_LOOK.axis,
    target: REFERENCE_LOOK.palette,
  };
}