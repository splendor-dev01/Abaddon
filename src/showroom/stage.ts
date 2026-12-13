// The showroom's 3D stage: a dark studio with a brushed-gold turntable, drawn with the game's one renderer (no second
// WebGL context) while the showroom is open. The cars are the game's own vehicle models (public/assets/vehicles/*.glb,
// the same files and materials as in the street: src/vehicles/drive.ts protos), with their own paint and look
// (src/vehicles/look.ts). Only the shown car and its neighbours are loaded; each shown car has its own copies of the
// materials (the geometry is shared with the street's cars) and gives them back when it leaves the stage.
import * as T from 'three';
import { renderer } from '../core/renderer';
import { isTouch } from '../core/util';
import { loadCarModel, protos } from '../vehicles/drive';
import { applyLook } from '../vehicles/look';
import type { Look } from '../conflict/rules';
import type { DriveSpec } from '../vehicles/specs';

const LITE = isTouch; // phones: no shadow map, cheaper floor
const TOP = 0.2; // turntable deck height (m)
const RAD = 3.3; // turntable radius (m): the van (5.25 m) fits with its nose just over the edge

export const STAGE = {
  scene: null as T.Scene | null,
  cam: null as T.PerspectiveCamera | null,
  /** the turntable: rotates with the car on it */
  table: null as T.Group | null,
  ring: null as T.Mesh | null,
  sweep: null as T.Mesh | null,
  key: null as T.SpotLight | null,
  rims: [] as T.DirectionalLight[],
  cove: null as T.Mesh | null,
  env: null as T.Texture | null,
  disposables: [] as { dispose(): void }[],
  /** camera orbit (around the car, relative to the turntable's yaw) */
  camYaw: 0.75, // three-quarter front
  camPitch: 0.2,
  camDist: 9.5,
  tYaw: 0.75,
  tPitch: 0.2,
  tDist: 9.5,
  focusY: 0.75,
  glow: 0, // reveal: the platform lights up
  dim: 0, // reveal: the room lights go down first
  t: 0,
};

/* ---------------------------------------------------------------- textures drawn once on a canvas */
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  STAGE.disposables.push(t);
  return t;
}
/** brushed metal: fine concentric grooves (the turned finish of a machined turntable) */
const grooves = () =>
  canvasTex(1024, 1024, (g) => {
    g.fillStyle = '#c8c8c8';
    g.fillRect(0, 0, 1024, 1024);
    for (let r = 4; r < 512; r += 2.2) {
      const v = 170 + Math.floor(Math.random() * 70);
      g.strokeStyle = `rgb(${v},${v},${v})`;
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(512, 512, r, 0, Math.PI * 2);
      g.stroke();
    }
  }, false);
/** a soft pool of light on the floor, darkest at the walls */
const floorTex = () =>
  canvasTex(512, 512, (g) => {
    const gr = g.createRadialGradient(256, 256, 0, 256, 256, 256);
    gr.addColorStop(0, '#242427');
    gr.addColorStop(0.18, '#151517');
    gr.addColorStop(0.55, '#0b0b0c');
    gr.addColorStop(1, '#060607');
    g.fillStyle = gr;
    g.fillRect(0, 0, 512, 512);
  });
/** the contact shadow under the car (soft ellipse) */
const blobTex = () =>
  canvasTex(256, 256, (g) => {
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(0,0,0,0.85)');
    gr.addColorStop(0.55, 'rgba(0,0,0,0.5)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
  });
/** the light sweep: a bright arc fading round the ring */
const sweepTex = () =>
  canvasTex(512, 512, (g) => {
    for (let a = 0; a < 360; a += 1) {
      const k = Math.max(0, 1 - a / 70) ** 2;
      g.strokeStyle = `rgba(255,214,140,${k * 0.9})`;
      g.lineWidth = 34;
      g.beginPath();
      g.arc(256, 256, 236, (a * Math.PI) / 180, ((a + 1.4) * Math.PI) / 180);
      g.stroke();
    }
  });
/** the studio walls: near black, a little lighter at eye height */
const wallTex = () =>
  canvasTex(16, 256, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#050506');
    gr.addColorStop(0.55, '#141518');
    gr.addColorStop(0.75, '#0d0e10');
    gr.addColorStop(1, '#070708');
    g.fillStyle = gr;
    g.fillRect(0, 0, 16, 256);
  });

/** The reflection scene: a near-black room, one long softbox overhead, a ring of cove light, two tall strips at the
 * sides and a faint warm floor bounce. Only used to make the environment map; disposed straight after. */
function studioEnv() {
  const sc = new T.Scene();
  const box = new T.Mesh(new T.BoxGeometry(40, 16, 40), new T.MeshBasicMaterial({ color: 0x0b0b0d, side: T.BackSide }));
  box.position.y = 6;
  sc.add(box);
  const lamp = (w: number, h: number, c: number, k: number, x: number, y: number, z: number, rx: number, ry = 0) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide }));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    sc.add(m);
  };
  lamp(9, 2.6, 0xfff3e2, 7, 0, 9, 1, Math.PI / 2); // overhead softbox
  lamp(1.2, 7, 0xffffff, 3.2, -13, 5, -4, 0, Math.PI / 2); // side strips
  lamp(1.2, 7, 0xffffff, 3.2, 13, 5, 3, 0, -Math.PI / 2);
  lamp(10, 1.4, 0xfff0dc, 1.6, 0, 3.5, -16, 0); // a long low strip behind
  const cove = new T.Mesh(new T.TorusGeometry(5.2, 0.18, 6, 48), new T.MeshBasicMaterial({ color: new T.Color(0xffe8c4).multiplyScalar(4) }));
  cove.rotation.x = Math.PI / 2;
  cove.position.y = 7.5;
  sc.add(cove);
  const bounce = new T.Mesh(new T.CircleGeometry(4, 32), new T.MeshBasicMaterial({ color: new T.Color(0xb08a4a).multiplyScalar(0.35) }));
  bounce.rotation.x = -Math.PI / 2;
  sc.add(bounce);
  return sc;
}

function std(o: T.MeshStandardMaterialParameters) {
  const m = new T.MeshStandardMaterial(o);
  STAGE.disposables.push(m);
  return m;
}
function geo<G extends T.BufferGeometry>(g: G) {
  STAGE.disposables.push(g);
  return g;
}

/** Build the studio (once per opening; everything is given back on close). */
export function buildStage() {
  if (STAGE.scene) return;
  const sc = new T.Scene();
  sc.background = new T.Color(0x060607);
  sc.fog = new T.Fog(0x060607, 22, 48);
  // reflections: a dark studio with a few softboxes (what a car under showroom lights reflects), prefiltered once
  const pm = new T.PMREMGenerator(renderer);
  const room = studioEnv();
  const env = pm.fromScene(room, 0.02).texture;
  room.traverse((o: any) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  pm.dispose();
  sc.environment = env;
  (sc as any).environmentIntensity = 1;
  STAGE.env = env;

  // floor and walls
  const floor = new T.Mesh(geo(new T.CircleGeometry(40, 64)), std({ map: floorTex(), roughness: 0.5, metalness: 0.1, envMapIntensity: 0.12 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = !LITE;
  sc.add(floor);
  const wall = new T.Mesh(geo(new T.CylinderGeometry(30, 30, 14, 64, 1, true)), new T.MeshBasicMaterial({ map: wallTex(), side: T.BackSide, fog: false }));
  STAGE.disposables.push(wall.material as T.Material);
  wall.position.y = 7;
  sc.add(wall);
  // a lit cove in the ceiling above the turntable, the kind showrooms hang over their best car
  const cove = new T.Mesh(geo(new T.TorusGeometry(5.2, 0.05, 8, 96)), new T.MeshBasicMaterial({ color: 0xfff1d6, fog: false }));
  STAGE.disposables.push(cove.material as T.Material);
  cove.rotation.x = Math.PI / 2;
  cove.position.y = 7.5;
  sc.add(cove);
  STAGE.cove = cove;
  // a row of soft light strips on the far wall (out of focus behind the car)
  const stripM = new T.MeshBasicMaterial({ color: 0x8c7a5a, fog: false, transparent: true, opacity: 0.35 });
  STAGE.disposables.push(stripM);
  const stripG = geo(new T.PlaneGeometry(0.12, 4.5));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const s = new T.Mesh(stripG, stripM);
    s.position.set(Math.sin(a) * 29.5, 4.2, Math.cos(a) * 29.5);
    s.lookAt(0, 4.2, 0);
    sc.add(s);
  }

  // the turntable: a dark plinth, a brushed-gold deck with an inner disc, a thin lit ring at the edge
  const table = new T.Group();
  sc.add(table);
  const gold = std({ color: 0xb08a4a, metalness: 1, roughness: 0.3, roughnessMap: grooves(), envMapIntensity: 1.1 });
  const champagne = std({ color: 0x8f7650, metalness: 1, roughness: 0.38, roughnessMap: (gold.roughnessMap as T.Texture), envMapIntensity: 1 });
  const plinth = std({ color: 0x141416, metalness: 0.7, roughness: 0.42, envMapIntensity: 0.45 });
  const base = new T.Mesh(geo(new T.CylinderGeometry(RAD + 0.45, RAD + 0.55, 0.08, 96)), plinth);
  base.position.y = 0.04;
  base.receiveShadow = !LITE;
  sc.add(base); // the outer step stays still
  const deck = new T.Mesh(geo(new T.CylinderGeometry(RAD, RAD + 0.04, TOP - 0.08, 96)), [plinth, gold, plinth]);
  deck.position.y = 0.08 + (TOP - 0.08) / 2;
  deck.receiveShadow = !LITE;
  table.add(deck);
  const inner = new T.Mesh(geo(new T.CircleGeometry(RAD - 0.55, 96)), champagne);
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = TOP + 0.002;
  inner.receiveShadow = !LITE;
  table.add(inner);
  // a fine bevel between the two golds
  const bevel = new T.Mesh(geo(new T.TorusGeometry(RAD - 0.55, 0.018, 6, 128)), gold);
  bevel.rotation.x = Math.PI / 2;
  bevel.position.y = TOP + 0.004;
  table.add(bevel);
  // the lit ring round the plinth (warm, restrained)
  const ringM = new T.MeshBasicMaterial({ color: 0xffcf8a, transparent: true, opacity: 0.75, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  STAGE.disposables.push(ringM);
  const ring = new T.Mesh(geo(new T.RingGeometry(RAD + 0.08, RAD + 0.14, 128)), ringM);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.085;
  sc.add(ring);
  STAGE.ring = ring;
  // the sweep: an arc of light going slowly round the deck's edge
  const swM = new T.MeshBasicMaterial({ map: sweepTex(), transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  STAGE.disposables.push(swM);
  const sweep = new T.Mesh(geo(new T.RingGeometry(RAD - 0.5, RAD - 0.02, 128)), swM);
  sweep.rotation.x = -Math.PI / 2;
  sweep.position.y = TOP + 0.006;
  sc.add(sweep);
  STAGE.sweep = sweep;

  // light: a key spot from above the front (the only shadow, on desktop), two rim lights that drift slowly
  const key = new T.SpotLight(0xfff4e6, 260, 30, 0.5, 0.7, 1.6);
  key.position.set(3.5, 10, 6);
  key.target.position.set(0, 0.4, 0);
  if (!LITE) {
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
  }
  sc.add(key, key.target);
  STAGE.key = key;
  const r1 = new T.DirectionalLight(0xffe2b8, 1.6);
  const r2 = new T.DirectionalLight(0xbcd2ff, 1.2);
  sc.add(r1, r2);
  STAGE.rims = [r1, r2];
  sc.add(new T.HemisphereLight(0x8a8f99, 0x1a1712, 0.35));

  const cam = new T.PerspectiveCamera(32, 1, 0.1, 120);
  STAGE.scene = sc;
  STAGE.cam = cam;
  STAGE.table = table;
}

/** Give back everything the stage made (the car models stay cached for the street). */
export function disposeStage() {
  if (!STAGE.scene) return;
  for (const d of STAGE.disposables) d.dispose();
  STAGE.disposables.length = 0;
  STAGE.env?.dispose();
  STAGE.env = null;
  if (STAGE.key) STAGE.key.shadow.map?.dispose();
  STAGE.scene = null;
  STAGE.cam = null;
  STAGE.table = null;
}

/* ---------------------------------------------------------------- cars on the stage */
export type ShowCar = { root: T.Group; mats: Record<string, T.MeshStandardMaterial>; blob: T.Mesh; spec: DriveSpec; len: number; h: number };
const LAMPS = ['head', 'tail', 'brake', 'reverse', 'ind_L', 'ind_R', 'beacon_R', 'beacon_B'];

export async function loadShowModel(spec: DriveSpec) {
  return loadCarModel(spec.model);
}
export const modelReady = (spec: DriveSpec) => !!protos[spec.model];

/** A copy of the game's car model, on the turntable, in its paint and look. */
export function showCar(spec: DriveSpec, color: number, look?: Look): ShowCar {
  const m = protos[spec.model]!.clone(true);
  const mats: Record<string, T.MeshStandardMaterial> = {};
  m.traverse((o: any) => {
    if (!o.isMesh) return;
    o.castShadow = !LITE;
    o.receiveShadow = !LITE;
    o.layers.set(0);
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const out = list.map((mt: T.MeshStandardMaterial) => {
      if (!mats[mt.name]) {
        const c = mt.clone();
        if (c.name === 'paint' && spec.id === 'police') c.color.setHex(0xe9ecef);
        if (c.name === 'glass') {
          c.transparent = true;
          c.depthWrite = false;
          c.opacity = 0.62;
          c.envMapIntensity = 1.6;
        }
        // lamps: daytime running lights on, tail lamps a faint glow
        if (LAMPS.includes(c.name)) c.emissiveIntensity = c.name === 'head' ? 1.2 : c.name === 'tail' ? 0.6 : 0;
        mats[mt.name] = c;
      }
      return mats[mt.name];
    });
    o.material = Array.isArray(o.material) ? out : out[0];
    if (mats.glass && o.material === mats.glass) o.renderOrder = 2;
  });
  applyLook(mats, look, color, spec.id === 'police');
  // sit it on the deck, centred
  const box = new T.Box3().setFromObject(m);
  const c = box.getCenter(new T.Vector3());
  m.position.set(-c.x, TOP - box.min.y, -c.z);
  const root = new T.Group();
  root.add(m);
  const len = box.max.z - box.min.z,
    wid = box.max.x - box.min.x;
  const blobM = new T.MeshBasicMaterial({ map: shared.blob(), transparent: true, depthWrite: false, opacity: 0.9 });
  const blob = new T.Mesh(shared.plane(), blobM);
  blob.rotation.x = -Math.PI / 2;
  blob.scale.set(wid * 1.25, len * 1.12, 1);
  blob.position.y = TOP + 0.008;
  blob.renderOrder = 1;
  root.add(blob);
  return { root, mats, blob, spec, len, h: box.max.y - box.min.y };
}
export function dropShowCar(c: ShowCar) {
  c.root.parent?.remove(c.root);
  for (const k in c.mats) c.mats[k].dispose();
  (c.blob.material as T.Material).dispose();
}
const shared = (() => {
  let b: T.Texture | null = null,
    p: T.PlaneGeometry | null = null;
  return {
    blob: () => {
      if (!b || !STAGE.disposables.includes(b)) b = blobTex();
      return b;
    },
    plane: () => {
      if (!p || !STAGE.disposables.includes(p)) p = geo(new T.PlaneGeometry(1, 1));
      return p;
    },
  };
})();

/* ---------------------------------------------------------------- per frame */
const _v = new T.Vector3();
export function tickStage(dt: number, spin: number) {
  const sc = STAGE.scene,
    cam = STAGE.cam;
  if (!sc || !cam) return;
  STAGE.t += dt;
  const t = STAGE.t;
  STAGE.table!.rotation.y = spin;
  // camera: eased towards its target orbit
  const k = 1 - Math.exp(-dt * 5);
  STAGE.camYaw += (STAGE.tYaw - STAGE.camYaw) * k;
  STAGE.camPitch += (STAGE.tPitch - STAGE.camPitch) * k;
  STAGE.camDist += (STAGE.tDist - STAGE.camDist) * k;
  const cp = Math.cos(STAGE.camPitch);
  // a narrow (portrait) screen: stand further back so the car's length still fits across it
  const half = Math.tan(T.MathUtils.degToRad(cam.fov / 2)) * cam.aspect;
  const D = STAGE.camDist * Math.min(2.2, Math.max(1, 0.34 / Math.max(0.05, half)));
  cam.position.set(Math.sin(STAGE.camYaw) * cp * D, STAGE.focusY + Math.sin(STAGE.camPitch) * D, Math.cos(STAGE.camYaw) * cp * D);
  cam.lookAt(_v.set(0, STAGE.focusY, 0));
  // the rim lights drift round behind the car; the sweep goes round once every 9 s; the ring breathes
  const a = t * 0.12;
  STAGE.rims[0].position.set(Math.sin(a + 2.4) * 10, 6, Math.cos(a + 2.4) * 10);
  STAGE.rims[1].position.set(Math.sin(a - 2.2) * 10, 4.5, Math.cos(a - 2.2) * 10);
  STAGE.sweep!.rotation.z = -t * ((Math.PI * 2) / 9);
  const g = STAGE.glow;
  (STAGE.ring!.material as T.MeshBasicMaterial).opacity = 0.55 + 0.12 * Math.sin(t * 1.3) + g * 0.45;
  (STAGE.sweep!.material as T.MeshBasicMaterial).opacity = 0.45 + g * 0.5;
  STAGE.key!.intensity = 190 * (1 - 0.55 * STAGE.dim);
  (STAGE.cove!.material as T.MeshBasicMaterial).color.setScalar(1 - 0.5 * STAGE.dim);
}
export function renderStage() {
  const sc = STAGE.scene,
    cam = STAGE.cam;
  if (!sc || !cam) return;
  const el = renderer.domElement;
  const w = el.clientWidth || innerWidth,
    h = el.clientHeight || innerHeight;
  if (Math.abs(cam.aspect - w / h) > 1e-3) {
    cam.aspect = w / h;
    // portrait: a wider lens so the whole car fits across the screen
    const tall = w / h < 0.9;
    cam.fov = tall ? 46 : 32;
    // portrait: the car sits a little above the middle (between the name and the figures), and the ceiling ring,
    // which a tall screen would show across the title, is left out
    if (tall) cam.setViewOffset(w, h, 0, h * 0.07, w, h);
    else cam.clearViewOffset();
    if (STAGE.cove) STAGE.cove.visible = !tall;
    cam.updateProjectionMatrix();
  }
  if (!LITE) renderer.shadowMap.needsUpdate = true;
  renderer.setRenderTarget(null);
  // the city's exposure is set for a dusk street; the studio is lit for a dark room
  // and Neutral tone mapping keeps the paint's hue (AgX, the city's, turns a deep red pink in a bright highlight)
  const ex = renderer.toneMappingExposure,
    tm = renderer.toneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.render(sc, cam);
  renderer.toneMappingExposure = ex;
  renderer.toneMapping = tm;
}
export const STAGE_TOP = TOP;
