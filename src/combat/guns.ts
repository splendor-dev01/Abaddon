// Weapons in the characters' hands: the models (public/assets/weapons/weapons.glb, tools/weapons/build_weapons.py),
// how each class is held (two-bone arm IK onto the grip and the support hand onto the handguard, on top of the
// motion-captured body), aim and low-ready poses, recoil, slide/bolt/pump cycling, reloads (magazine out and in, shell
// by shell for the shotgun), muzzle flash, tracers, ejected casings, and synthesized fire/reload sounds.
// Only what is drawn and heard lives here: every shot, hit, round and reload is decided by the authority (rules.ts).
import { initGunSound, playAt } from './gunsound';
import { bulletImpact } from './impacts';
import { ricochetAt } from './shields-fx';
import { emit } from '../vehicles/fx';
import { buildingAt } from '../world/collision';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { meshoptDecoder } from '../characters/humans';
import { camera, scene } from '../core/renderer';
import { WARM } from '../core/warmup';
import { clamp } from '../core/util';
import { groundAt } from '../world/district';
import { WEAPONS } from '../conflict/arms';

/* ---------------------------------------------------------------- models */
let lib: T.Object3D | null = null;
let loading: Promise<void> | null = null;
export function loadWeapons(): Promise<void> {
  if (!loading)
    loading = (async () => {
      const loader = new GLTFLoader().setMeshoptDecoder(await meshoptDecoder());
      const g = await loader.loadAsync(import.meta.env.BASE_URL + 'assets/weapons/weapons.glb');
      lib = g.scene;
      lib.traverse((o: any) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.frustumCulled = true;
        }
      });
      casingGeo.s = findMesh('casing_s');
      casingGeo.r = findMesh('casing_r');
      casingGeo.m = findMesh('casing_m');
      casingGeo.sh = findMesh('shell_12');
    })().catch((e) => {
      console.warn('weapons failed to load', e);
      loading = null;
    });
  return loading;
}
export const weaponsReady = () => !!lib;
function findMesh(name: string): T.Mesh | null {
  const o = lib && lib.getObjectByName(name);
  let m: T.Mesh | null = null;
  if (o)
    o.traverse((c: any) => {
      if (!m && c.isMesh) m = c;
    });
  return m;
}
/** A weapon as held: the model and its moving parts and sockets (glTF frame: barrel -Z, up +Y, origin at the grip). */
export type Held = {
  id: string;
  root: T.Group;
  mag?: T.Object3D;
  slide?: T.Object3D; // pistol slide, SMG/rifle/sniper bolt, shotgun pump
  shell?: T.Object3D; // the shotgun shell the support hand loads
  war?: T.Object3D; // W5: the RK-9's warhead in the muzzle
  muzzle: T.Object3D;
  fore: T.Object3D;
  eject: T.Object3D;
  port?: T.Object3D;
  rest: Map<T.Object3D, T.Vector3>;
};
const SLIDE_OF: Record<string, string> = { pistol: 'pistol_slide', smg: 'smg_bolt', rifle: 'rifle_bolt', sniper: 'sniper_bolt', shotgun: 'shotgun_pump' };
function byPrefix(root: T.Object3D, p: string): T.Object3D | undefined {
  let r: T.Object3D | undefined;
  root.traverse((o) => {
    // three.js drops the '.' of Blender's '.001' suffixes from node names (PropertyBinding.sanitizeNodeName)
    if (!r && (o.name === p || new RegExp('^' + p + '\\.?\\d+$').test(o.name))) r = o;
  });
  return r;
}
/**
 * N7: the GL-40, built here from primitives (the other weapons come from tools/weapons/build_weapons.py): a 40 mm
 * single-shot launcher with a polymer receiver and pistol grip, a steel barrel that breaks open to load, a ribbed
 * foregrip, a leaf sight and a collapsible tube stock. Same frame as the others: barrel -Z, up +Y, origin at the grip.
 */
const GL_MAT = {
  poly: new T.MeshStandardMaterial({ color: 0x3f4434, roughness: 0.72, metalness: 0.05 }),
  steel: new T.MeshStandardMaterial({ color: 0x2a2c2f, roughness: 0.38, metalness: 0.8 }),
  rubber: new T.MeshStandardMaterial({ color: 0x151515, roughness: 0.9, metalness: 0 }),
  sight: new T.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.5, metalness: 0.6 }),
};
function makeLauncher(): Held {
  const c = new T.Group();
  c.name = 'gl';
  const add = (geo: T.BufferGeometry, m: T.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const o = new T.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.castShadow = true;
    c.add(o);
    return o;
  };
  const tube = (r0: number, r1: number, len: number, seg = 20, open = false) => new T.CylinderGeometry(r0, r1, len, seg, 1, open).rotateX(Math.PI / 2);
  // barrel: 40 mm bore in a steel tube, muzzle ring, the bore's dark inside
  add(tube(0.029, 0.029, 0.34), GL_MAT.steel, 0, 0.072, -0.28);
  add(tube(0.032, 0.032, 0.03), GL_MAT.steel, 0, 0.072, -0.445);
  add(tube(0.02, 0.02, 0.02, 16), GL_MAT.rubber, 0, 0.072, -0.458);
  // receiver and the hinge block the barrel breaks on
  add(new T.BoxGeometry(0.058, 0.07, 0.17), GL_MAT.poly, 0, 0.058, -0.02);
  add(tube(0.012, 0.012, 0.064, 12).rotateY(Math.PI / 2), GL_MAT.steel, 0, 0.03, -0.11);
  // pistol grip with a raked back and finger grooves (three ridges), trigger guard and trigger
  add(new T.BoxGeometry(0.032, 0.105, 0.046), GL_MAT.poly, 0, -0.03, 0.012, 0.28);
  for (let i = 0; i < 3; i++) add(new T.BoxGeometry(0.034, 0.008, 0.01), GL_MAT.poly, 0, -0.005 - i * 0.026, -0.016, 0.28);
  add(new T.TorusGeometry(0.026, 0.004, 6, 16, Math.PI).rotateY(Math.PI / 2), GL_MAT.poly, 0, 0.022, -0.04, Math.PI);
  add(new T.BoxGeometry(0.006, 0.026, 0.006), GL_MAT.steel, 0, 0.012, -0.035, 0.3);
  // ribbed foregrip under the barrel
  add(new T.BoxGeometry(0.05, 0.046, 0.13), GL_MAT.poly, 0, 0.028, -0.29);
  for (let i = 0; i < 5; i++) add(new T.BoxGeometry(0.052, 0.006, 0.008), GL_MAT.rubber, 0, 0.006, -0.24 - i * 0.024);
  // leaf sight (folded up) on top of the receiver
  add(new T.BoxGeometry(0.03, 0.006, 0.04), GL_MAT.sight, 0, 0.096, -0.07);
  add(new T.BoxGeometry(0.026, 0.05, 0.004), GL_MAT.sight, 0, 0.12, -0.085, -0.15);
  add(new T.BoxGeometry(0.006, 0.02, 0.006), GL_MAT.sight, 0, 0.11, -0.43);
  // collapsible tube stock and a rubber butt pad
  add(tube(0.011, 0.011, 0.24, 10), GL_MAT.steel, 0.016, 0.055, 0.17);
  add(tube(0.011, 0.011, 0.24, 10), GL_MAT.steel, -0.016, 0.055, 0.17);
  add(new T.BoxGeometry(0.045, 0.1, 0.03), GL_MAT.rubber, 0, 0.04, 0.3);
  add(new T.BoxGeometry(0.04, 0.03, 0.06), GL_MAT.poly, 0, 0.06, 0.08);
  const sock = (name: string, x: number, y: number, z: number) => {
    const o = new T.Object3D();
    o.name = name;
    o.position.set(x, y, z);
    c.add(o);
    return o;
  };
  const root = new T.Group();
  root.add(c);
  return {
    id: 'gl',
    root,
    muzzle: sock('muzzle', 0, 0.072, -0.47),
    fore: sock('fore', 0, 0.026, -0.29),
    eject: sock('eject', 0, 0.08, -0.1),
    rest: new Map(),
  };
}
/* W5: two more weapons built from primitives in the same frame (barrel -Z, up +Y, origin at the grip). */
function kit(name: string) {
  const c = new T.Group();
  c.name = name;
  const add = (geo: T.BufferGeometry, m: T.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const o = new T.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.castShadow = true;
    c.add(o);
    return o;
  };
  const sock = (n: string, x: number, y: number, z: number) => {
    const o = new T.Object3D();
    o.name = n;
    o.position.set(x, y, z);
    c.add(o);
    return o;
  };
  const tube = (r0: number, r1: number, len: number, seg = 20, open = false) => new T.CylinderGeometry(r0, r1, len, seg, 1, open).rotateX(Math.PI / 2);
  return { c, add, sock, tube };
}
const W5_MAT = {
  olive: new T.MeshStandardMaterial({ color: 0x4a5330, roughness: 0.78, metalness: 0.05 }),
  head: new T.MeshStandardMaterial({ color: 0x353a26, roughness: 0.55, metalness: 0.35 }),
  tip: new T.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.4, metalness: 0.7 }),
  parked: new T.MeshStandardMaterial({ color: 0x23262a, roughness: 0.45, metalness: 0.75 }),
};
/** RK-9: a reusable shoulder tube with a flared back-blast cone, pistol grip, fore grip, optic and the warhead in the muzzle. */
function makeRocket(): Held {
  const { c, add, sock, tube } = kit('rpg');
  add(tube(0.042, 0.042, 1.0, 24), W5_MAT.olive, 0, 0.09, -0.08);
  add(tube(0.06, 0.044, 0.16, 24, true), GL_MAT.steel, 0, 0.09, 0.48);
  add(tube(0.047, 0.047, 0.04, 24), GL_MAT.rubber, 0, 0.09, -0.56);
  add(tube(0.047, 0.047, 0.05, 24), GL_MAT.rubber, 0, 0.09, 0.08);
  // the warhead: a finned body in the tube, an olive cone and a copper fuse tip out of the front
  const war = new T.Group();
  const wo = (geo: T.BufferGeometry, m: T.Material, z: number) => {
    const o = new T.Mesh(geo, m);
    o.position.set(0, 0.09, z);
    o.castShadow = true;
    war.add(o);
  };
  wo(tube(0.04, 0.071, 0.2, 18), W5_MAT.head, -0.68);
  wo(tube(0.071, 0.071, 0.07, 18), W5_MAT.head, -0.6);
  wo(tube(0.012, 0.04, 0.12, 12), W5_MAT.tip, -0.84);
  c.add(war);
  // pistol grip, trigger guard; fore grip under the tube; a reflex optic on the left of the tube
  add(new T.BoxGeometry(0.032, 0.11, 0.046), GL_MAT.poly, 0, -0.01, 0.0, 0.25);
  add(new T.TorusGeometry(0.024, 0.004, 6, 16, Math.PI).rotateY(Math.PI / 2), GL_MAT.poly, 0, 0.04, -0.05, Math.PI);
  add(new T.BoxGeometry(0.03, 0.1, 0.042), GL_MAT.poly, 0, 0.0, -0.33, -0.1);
  add(new T.BoxGeometry(0.02, 0.05, 0.08), GL_MAT.sight, -0.05, 0.14, -0.12);
  add(new T.BoxGeometry(0.034, 0.034, 0.012), GL_MAT.rubber, -0.05, 0.17, -0.07);
  add(new T.BoxGeometry(0.012, 0.04, 0.12), GL_MAT.poly, 0.0, 0.14, 0.22);
  const root = new T.Group();
  root.add(c);
  return { id: 'rpg', root, war, muzzle: sock('muzzle', 0, 0.09, -0.6), fore: sock('fore', 0, -0.02, -0.33), eject: sock('eject', 0, 0.09, 0.56), rest: new Map() };
}
/** HX-60: a belt-fed machine gun: receiver with a feed cover, a ventilated barrel shroud, carry handle, a 100-round box,
 *  the belt into the feed tray, folded bipod, pistol grip and a fixed stock. */
function makeMg(): Held {
  const { c, add, sock, tube } = kit('lmg');
  add(new T.BoxGeometry(0.066, 0.1, 0.34), W5_MAT.parked, 0, 0.06, -0.06);
  add(new T.BoxGeometry(0.07, 0.022, 0.2), GL_MAT.steel, 0, 0.118, -0.08);
  add(tube(0.03, 0.03, 0.32, 16), GL_MAT.steel, 0, 0.07, -0.38);
  for (let i = 0; i < 6; i++) add(new T.BoxGeometry(0.062, 0.012, 0.022), GL_MAT.rubber, 0, 0.07, -0.26 - i * 0.045);
  add(tube(0.012, 0.012, 0.3, 12), GL_MAT.steel, 0, 0.07, -0.66);
  add(tube(0.02, 0.016, 0.07, 12), GL_MAT.sight, 0, 0.07, -0.83);
  add(new T.BoxGeometry(0.014, 0.05, 0.016), GL_MAT.sight, 0, 0.11, -0.8);
  add(new T.TorusGeometry(0.04, 0.008, 6, 14, Math.PI).rotateY(Math.PI / 2), GL_MAT.poly, 0, 0.13, -0.24);
  const box = add(new T.BoxGeometry(0.1, 0.11, 0.12), W5_MAT.olive, -0.07, -0.0, -0.1);
  add(new T.BoxGeometry(0.03, 0.03, 0.05), GL_MAT.steel, -0.03, 0.08, -0.1, 0, 0, 0.5);
  for (const s of [-1, 1]) add(new T.BoxGeometry(0.008, 0.008, 0.36), GL_MAT.steel, s * 0.018, 0.035, -0.6, 0.03);
  add(new T.BoxGeometry(0.032, 0.105, 0.046), GL_MAT.poly, 0, -0.03, 0.012, 0.28);
  add(new T.TorusGeometry(0.026, 0.004, 6, 16, Math.PI).rotateY(Math.PI / 2), GL_MAT.poly, 0, 0.022, -0.04, Math.PI);
  add(new T.BoxGeometry(0.05, 0.08, 0.26), GL_MAT.poly, 0, 0.04, 0.24);
  add(new T.BoxGeometry(0.05, 0.12, 0.03), GL_MAT.rubber, 0, 0.03, 0.38);
  const root = new T.Group();
  root.add(c);
  return { id: 'lmg', root, mag: box, muzzle: sock('muzzle', 0, 0.07, -0.87), fore: sock('fore', 0, 0.035, -0.32), eject: sock('eject', 0.04, 0.06, -0.06), rest: new Map([[box, box.position.clone()]]) };
}
const PROC: Record<string, () => Held> = { gl: makeLauncher, rpg: makeRocket, lmg: makeMg };
export function makeHeld(id: string): Held | null {
  if (PROC[id]) return PROC[id]();
  const src = lib && lib.getObjectByName(id);
  if (!src) return null;
  const c = src.clone(true);
  c.position.set(0, 0, 0);
  c.rotation.set(0, 0, 0);
  const root = new T.Group();
  root.add(c);
  const h: Held = {
    id,
    root,
    mag: byPrefix(c, id + '_mag'),
    slide: SLIDE_OF[id] ? byPrefix(c, SLIDE_OF[id]) : undefined,
    shell: id === 'shotgun' ? byPrefix(c, 'shotgun_shell') : undefined,
    muzzle: byPrefix(c, 'muzzle') || c,
    fore: byPrefix(c, 'fore') || c,
    eject: byPrefix(c, 'eject') || c,
    port: byPrefix(c, 'port'),
    rest: new Map(),
  };
  for (const o of [h.mag, h.slide, h.shell]) if (o) h.rest.set(o, o.position.clone());
  if (h.shell) h.shell.visible = false;
  return h;
}

/* ---------------------------------------------------------------- per-class holding */
// The hand bones (MPFB CMU rig, measured in tools/weapons/hold.html): +Y runs wrist -> knuckles, +Z is the thumb side;
// the right hand's palm faces its -X, the left hand's its +X.
// Right hand on the grip: knuckles along the barrel, thumb side up, palm against the grip's right side.
const G_ROT = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(1, 0, 0), new T.Vector3(0, 0, 1), new T.Vector3(0, -1, 0)));
const G_POS = new T.Vector3(-0.03, 0.075, 0.0); // the grip's centre, in the hand bone's frame
// Support hand under the handguard: palm up, fingers across to the right, thumb along the barrel. (bone axes in the
// weapon's frame)
const L_ROT = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(0, 1, 0), new T.Vector3(1, 0, 0), new T.Vector3(0, 0, -1)));
const L_POS = new T.Vector3(0.035, 0.07, 0.0); // palm centre, in the hand bone's frame
// melee: the blade or baton comes out of the fist on the thumb side (bone +Z), the edge forward
const M_ROT = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(1, 0, 0), new T.Vector3(0, -1, 0), new T.Vector3(0, 0, -1)));
const M_POS = new T.Vector3(-0.025, 0.075, 0.0);
export const HOLD_TUNE = { G_ROT, G_POS, L_ROT, L_POS, M_ROT, M_POS };
type Stance = {
  /** grip position from the right shoulder joint when aimed: forward, left, up (m) */
  aim: [number, number, number];
  /** low ready: the same, and how far the muzzle drops and turns in (rad) */
  low: [number, number, number];
  lowPitch: number;
  lowYaw: number;
  /** recoil: push back (m) and muzzle climb (rad) per shot */
  kick: number;
  climb: number;
  oneHand?: boolean;
};
const STANCE: Record<string, Stance> = {
  pistol: { aim: [0.48, 0.17, 0.03], low: [0.34, 0.07, -0.28], lowPitch: 0.62, lowYaw: 0.06, kick: 0.03, climb: 0.16 },
  smg: { aim: [0.3, 0.05, 0.0], low: [0.26, 0.06, -0.2], lowPitch: 0.6, lowYaw: 0.35, kick: 0.012, climb: 0.035 },
  rifle: { aim: [0.27, 0.05, 0.01], low: [0.24, 0.06, -0.2], lowPitch: 0.65, lowYaw: 0.4, kick: 0.018, climb: 0.05 },
  shotgun: { aim: [0.26, 0.05, 0.0], low: [0.24, 0.06, -0.2], lowPitch: 0.65, lowYaw: 0.4, kick: 0.06, climb: 0.2 },
  sniper: { aim: [0.24, 0.05, 0.0], low: [0.22, 0.06, -0.22], lowPitch: 0.7, lowYaw: 0.4, kick: 0.05, climb: 0.14 },
  gl: { aim: [0.26, 0.06, 0.0], low: [0.24, 0.06, -0.2], lowPitch: 0.65, lowYaw: 0.4, kick: 0.07, climb: 0.22 },
  rpg: { aim: [0.24, 0.08, 0.07], low: [0.2, 0.06, -0.12], lowPitch: 0.5, lowYaw: 0.3, kick: 0.09, climb: 0.16 },
  lmg: { aim: [0.27, 0.05, 0.0], low: [0.24, 0.07, -0.24], lowPitch: 0.6, lowYaw: 0.4, kick: 0.016, climb: 0.035 },
};

/* ---------------------------------------------------------------- IK */
const _a = new T.Vector3(),
  _b = new T.Vector3(),
  _c = new T.Vector3(),
  _d = new T.Vector3(),
  _e = new T.Vector3(),
  _p = new T.Vector3(),
  _t = new T.Vector3(),
  _q1 = new T.Quaternion(),
  _q2 = new T.Quaternion(),
  _q3 = new T.Quaternion();
/** Turn `bone` so the direction from it to `child` becomes `dir` (world space). */
function aimBone(bone: T.Bone, child: T.Object3D, dir: T.Vector3) {
  bone.getWorldPosition(_a);
  child.getWorldPosition(_b);
  _c.subVectors(_b, _a).normalize();
  _q1.setFromUnitVectors(_c, _d.copy(dir).normalize());
  bone.getWorldQuaternion(_q2).premultiply(_q1);
  bone.parent!.getWorldQuaternion(_q3);
  bone.quaternion.copy(_q3.invert().multiply(_q2));
  bone.updateMatrixWorld(true);
}
/** Two-bone IK: upper -> lower -> end reaches `target`, bending towards `pole`; w blends from the animated pose. */
function reach(upper: T.Bone, lower: T.Bone, end: T.Bone, target: T.Vector3, pole: T.Vector3, w: number) {
  if (w <= 0.001) return;
  upper.getWorldPosition(_a);
  lower.getWorldPosition(_b);
  end.getWorldPosition(_c);
  const la = _a.distanceTo(_b),
    lb = _b.distanceTo(_c);
  _t.copy(_c).lerp(target, w);
  _d.subVectors(_t, _a);
  const dist = clamp(_d.length(), Math.abs(la - lb) + 1e-3, la + lb - 1e-3);
  _d.normalize();
  const cosA = clamp((la * la + dist * dist - lb * lb) / (2 * la * dist), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_p.lengthSq() < 1e-6) _p.set(0, -1, 0);
  _p.normalize();
  _e.copy(_a).addScaledVector(_d, la * cosA).addScaledVector(_p, la * sinA); // the elbow
  const tgt = _t.copy(_a).addScaledVector(_d, dist);
  const elbowDir = new T.Vector3().subVectors(_e, _a);
  const handDir = new T.Vector3().subVectors(tgt, _e);
  aimBone(upper, lower, elbowDir);
  aimBone(lower, end, handDir);
}
function setWorldQuat(bone: T.Object3D, q: T.Quaternion, w = 1) {
  bone.parent!.getWorldQuaternion(_q3);
  _q2.copy(_q3).invert().multiply(q);
  if (w >= 1) bone.quaternion.copy(_q2);
  else bone.quaternion.slerp(_q2, w);
  bone.updateMatrixWorld(true);
}

/* ---------------------------------------------------------------- the state a fighter carries */
export type GunState = {
  id: string; // in hand ('' = fists)
  held: Held | null;
  ik: number; // 0..1 arms on the weapon
  up: number; // 0 low ready .. 1 aimed
  lastShot: number;
  kick: number; // recoil spring
  rel: null | { t: number; dur: number; shells: number };
  cyc: number; // bolt or pump cycle after a shot (s left)
  slideBack: number; // slide/bolt travel after a shot (s left)
  draw: number; // drawing (s left)
  aimDir: T.Vector3;
  ads: boolean; // aiming down the sights (the player's aim button)
  /** a shot to draw after the next pose (gunFiredSoon) */
  q?: { to: T.Vector3 | null; hit: boolean; rico?: boolean } | null;
  hidden: boolean;
  /** the animated rotations of the bones this module moved, put back before the next animation update */
  saved: { b: T.Object3D; q: T.Quaternion }[];
  nSaved: number;
};
export function gunState(f): GunState {
  if (!f.gs)
    f.gs = { id: '', held: null, ik: 0, up: 0, lastShot: -99, kick: 0, rel: null, cyc: 0, slideBack: 0, draw: 0, aimDir: new T.Vector3(0, 0, 1), ads: false, hidden: false, saved: [], nSaved: 0 } as GunState;
  return f.gs;
}
/** Put `id` in the fighter's hand ('' = fists). */
export function holdWeapon(f, id: string) {
  const g = gunState(f);
  if (g.id === id && (g.held || !id || !lib)) return;
  if (g.held) {
    scene.remove(g.held.root);
    g.held = null;
  }
  g.id = id;
  g.rel = null;
  g.cyc = 0;
  if (!id || !WEAPONS[id]) return;
  if (!lib && !PROC[id]) {
    loadWeapons();
    return;
  }
  g.held = makeHeld(id);
  if (g.held) {
    scene.add(g.held.root);
    g.draw = WEAPONS[id].draw;
    if (f.isLocal) sfx('switch', f);
  }
}
export function dropHeld(f) {
  const g = f.gs as GunState | undefined;
  if (g && g.held) scene.remove(g.held.root);
  if (g) g.held = null;
}

/* ---------------------------------------------------------------- pose (after the mocap) */
// three.js's AnimationMixer only writes a bone when the clip's value changed since its last write: a pose held still
// (idle at a fixed time, a held clip) would keep this frame's IK and add the next frame's to it. So the animated
// rotations are saved before the IK and put back before the next mixer update (restoreGunPose, from pose()).
const MOVED = ['Spine', 'Spine1', 'Neck', 'RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightFingerBase', 'RightHandFinger1', 'LeftFingerBase', 'LeftHandFinger1'];
function savePose(g: GunState, B: Record<string, T.Object3D>) {
  g.nSaved = 0;
  for (const n of MOVED) {
    const b = B[n];
    if (!b) continue;
    let e = g.saved[g.nSaved];
    if (!e) e = g.saved[g.nSaved] = { b, q: new T.Quaternion() };
    e.b = b;
    e.q.copy(b.quaternion);
    g.nSaved++;
  }
}
export function restoreGunPose(f) {
  const g = f.gs as GunState | undefined;
  if (!g || !g.nSaved) return;
  for (let i = 0; i < g.nSaved; i++) g.saved[i].b.quaternion.copy(g.saved[i].q);
  g.nSaved = 0;
}
const _sh = new T.Vector3(),
  _fw = new T.Vector3(),
  _lf = new T.Vector3(),
  _up = new T.Vector3(0, 1, 0),
  _rt = new T.Vector3(),
  _wp = new T.Vector3(),
  _wq = new T.Quaternion(),
  _hp = new T.Vector3(),
  _hq = new T.Quaternion(),
  _m = new T.Matrix4(),
  _pole = new T.Vector3(),
  _lt = new T.Vector3(),
  _qq = new T.Quaternion(),
  _ax = new T.Vector3();
const easeIO = (t: number) => t * t * (3 - 2 * t);
const seg = (u: number, a: number, b: number) => clamp((u - a) / (b - a), 0, 1);
/**
 * Called each frame after pose(): moves the arms onto the weapon and the weapon into the hands. `raise` asks for the
 * aimed stance (firing, aiming, in a fight); otherwise the weapon sits at low ready.
 */
export function poseGun(f, dt: number, raise: boolean) {
  poseGunNow(f, dt, raise);
  // a shot asked for this frame is drawn from where the muzzle is now, after the weapon came up
  const g = f.gs as GunState | undefined;
  if (g && g.q) {
    const q = g.q;
    g.q = null;
    gunFired(f, q.to, q.hit, q.rico);
  }
}
/**
 * The player's own shot: the weapon snaps up into the aim and the flash and tracer are drawn after this frame's
 * pose, so a shot fired from low ready never comes out of a barrel pointing at the ground or the player's own legs.
 */
export function gunFiredSoon(f, to: T.Vector3 | null, hit: boolean, rico = false) {
  const g = f.gs as GunState | undefined;
  if (!g || !g.held) return;
  if (g.q) gunFired(f, g.q.to, g.q.hit, g.q.rico);
  g.up = Math.max(g.up, 0.92);
  g.q = { to: to ? to.clone() : null, hit, rico };
}
function poseGunNow(f, dt: number, raise: boolean) {
  const g = f.gs as GunState | undefined;
  if (!g || !g.held || !f.rig) return;
  const h = f.rig.human;
  const B = h.bones;
  const held = g.held;
  const vis = f.rig.root.visible && h.model.visible !== false && f.dead <= 0 && !f.hideArrest;
  held.root.visible = vis && !g.hidden;
  if (!held.root.visible) return;
  const w = WEAPONS[g.id];
  const st = STANCE[g.id];
  const melee = !st;
  // arms on the weapon unless a strike, a roll, a fall or the air needs the motion-captured arms
  const free = !melee && !f.atk && f.dodge <= 0 && f.y < 0.3 && f.hurt <= 0.15;
  g.ik += ((free ? 1 : 0) - g.ik) * Math.min(1, dt * 12);
  const sprint = f.speed > 6.2;
  const wantUp = raise && !sprint && !g.rel && g.draw <= 0 ? 1 : 0;
  g.up += (wantUp - g.up) * Math.min(1, dt * (wantUp ? 14 : 5));
  g.kick *= Math.pow(0.0008, dt);
  if (g.draw > 0) g.draw -= dt;
  if (g.slideBack > 0) g.slideBack -= dt;
  if (g.cyc > 0) g.cyc -= dt;
  const rh = B.RightHand as T.Bone,
    ra = B.RightArm as T.Bone,
    rf = B.RightForeArm as T.Bone,
    lh = B.LeftHand as T.Bone,
    la = B.LeftArm as T.Bone,
    lfa = B.LeftForeArm as T.Bone;
  if (!rh || !ra || !rf) return;
  // the character's frame
  f.rig.root.getWorldQuaternion(_qq);
  _fw.set(0, 0, 1).applyQuaternion(_qq);
  _lf.set(1, 0, 0).applyQuaternion(_qq);
  if (!melee && g.ik >= 0.02) savePose(g, B);
  if (melee || g.ik < 0.02) {
    // the weapon follows the hand (melee, and firearms during strikes)
    if (melee) {
      savePose(g, B);
      curl(B, 'Right', 1, 1);
    }
    placeFromHand(held, rh, melee);
    animParts(g, held, dt);
    return;
  }
  // aim direction: the requested one (camera or target), limited to the body's front half
  const ad = g.aimDir;
  _d.copy(ad);
  if (_d.lengthSq() < 0.5 || _d.dot(_fw) < 0.2) _d.copy(_fw);
  _d.normalize();
  // a rifleman's stance: the upper body turns to the right so the support arm reaches the handguard
  const twist = (g.id === 'pistol' ? 0.08 : 0.38) * g.ik * (0.5 + 0.5 * g.up);
  if (twist > 0.01) {
    h.addWorldRot('Spine', _up, -twist * 0.45);
    h.addWorldRot('Spine1', _up, -twist * 0.55);
    h.addWorldRot('Neck', _up, twist * 0.8); // the head stays on the target
  }
  // cheek on the stock: the head tips down and right behind the sights
  if (g.id !== 'pistol' && g.up > 0.05) {
    _fw.set(0, 0, 1).applyQuaternion(_qq);
    h.addWorldRot('Neck', _lf, 0.22 * g.up * g.ik);
    h.addWorldRot('Neck', _fw, 0.12 * g.up * g.ik);
  }
  ra.getWorldPosition(_sh);
  // grip position and weapon orientation: aimed vs low ready
  const u = easeIO(g.up);
  const reloadTilt = reloadEnv(g);
  const pitchDown = (1 - u) * st.lowPitch + reloadTilt * 0.25;
  const yawIn = (1 - u) * st.lowYaw + reloadTilt * 0.25;
  // forward: the aim, dropped by pitchDown and turned towards the body's centre by yawIn
  _rt.crossVectors(_d, _up).normalize();
  const F = _ax.copy(_d).applyAxisAngle(_up, yawIn).applyAxisAngle(_rt, -pitchDown).normalize();
  // muzzle climb from recoil
  F.applyAxisAngle(_rt, g.kick * st.climb * 6).normalize();
  _rt.crossVectors(F, _up).normalize();
  const U = _b.crossVectors(_rt, F).normalize();
  // cant the weapon to the right during reloads (to see into the magazine well)
  if (reloadTilt > 0) {
    _rt.applyAxisAngle(F, -0.45 * reloadTilt);
    U.applyAxisAngle(F, -0.45 * reloadTilt);
  }
  _m.makeBasis(_rt, U, _c.copy(F).negate());
  _wq.setFromRotationMatrix(_m);
  const a = st.aim,
    l = st.low;
  const fwd = a[0] * u + l[0] * (1 - u),
    lft = a[1] * u + l[1] * (1 - u),
    upz = a[2] * u + l[2] * (1 - u);
  _wp.copy(_sh).addScaledVector(_d, fwd).addScaledVector(_lf, lft).addScaledVector(_up, upz);
  _wp.addScaledVector(F, -g.kick * st.kick * 6);
  _wp.addScaledVector(_up, reloadTilt * 0.06);
  // right hand: where the grip has to be
  _hq.copy(_wq).multiply(_qq.copy(G_ROT).invert());
  _hp.copy(G_POS).applyQuaternion(_hq);
  _hp.subVectors(_wp, _hp);
  _pole.copy(_up).multiplyScalar(-1).addScaledVector(_lf, -0.7).addScaledVector(_fw, -0.3);
  reach(ra, rf, rh, _hp, _pole, g.ik);
  setWorldQuat(rh, _hq, g.ik);
  curl(B, 'Right', 1, g.ik);
  placeFromHand(held, rh, false);
  animParts(g, held, dt);
  // support hand: on the handguard (the pump on a shotgun), or the reload's own path
  if (lh && la && lfa && !st.oneHand) {
    held.root.updateMatrixWorld(true);
    const tgt = supportTarget(f, g, held, _lt);
    _pole.copy(_up).multiplyScalar(-1).addScaledVector(_lf, 0.6).addScaledVector(_fw, -0.2);
    // palm under the handguard (weapon frame, see L_ROT); the wrist sits a palm's length back from the contact point
    _lq.copy(held.root.quaternion).multiply(L_ROT);
    tgt.sub(_c.copy(L_POS).applyQuaternion(_lq));
    reach(la, lfa, lh, tgt, _pole, g.ik);
    setWorldQuat(lh, _lq, g.ik * 0.9);
    curl(B, 'Left', -1, g.ik);
  }
}
const _lq = new T.Quaternion(),
  _cz = new T.Vector3(0, 0, 1),
  _cq = new T.Quaternion();
/** Close the fingers round the grip (the rig has two finger joints; they bend about the hand's thumb axis). */
function curl(B: Record<string, T.Object3D>, s: 'Left' | 'Right', sign: number, w: number) {
  const a = B[s + 'FingerBase'],
    b = B[s + 'HandFinger1'];
  if (a) a.quaternion.multiply(_cq.setFromAxisAngle(_cz, sign * 0.55 * w));
  if (b) b.quaternion.multiply(_cq.setFromAxisAngle(_cz, sign * 1.25 * w));
  (a || b) && (a || b)!.updateMatrixWorld(true);
}
function placeFromHand(held: Held, hand: T.Object3D, melee: boolean) {
  hand.getWorldPosition(_hp);
  hand.getWorldQuaternion(_hq);
  const R = melee ? M_ROT : G_ROT,
    P = melee ? M_POS : G_POS;
  held.root.quaternion.copy(_hq).multiply(R);
  held.root.position.copy(P).applyQuaternion(_hq).add(_hp);
  held.root.updateMatrixWorld(true);
}
/** 0..1: how far into a reload's "tilted" phase the weapon is. */
function reloadEnv(g: GunState) {
  if (!g.rel) return 0;
  const u = g.rel.t / g.rel.dur;
  return Math.min(seg(u, 0, 0.12), 1 - seg(u, 0.88, 1));
}
const _belt = new T.Vector3();
/** Where the support hand goes: the handguard, or (reloading) the belt pouch, the magazine well, the bolt. */
function supportTarget(f, g: GunState, held: Held, out: T.Vector3) {
  const fore = g.id === 'shotgun' && held.slide ? held.slide : held.fore;
  fore.getWorldPosition(out);
  if (!g.rel) return out;
  const B = f.rig.human.bones;
  (B.Hips || B.Spine).getWorldPosition(_belt);
  _belt.addScaledVector(_lf, 0.16).addScaledVector(_fw, 0.06).addScaledVector(_up, -0.02);
  const well = _e;
  if (held.mag) {
    held.mag.parent!.localToWorld(well.copy(held.rest.get(held.mag)!));
  } else if (held.port) held.port.getWorldPosition(well);
  else well.copy(out);
  if (g.id === 'shotgun') {
    // shell by shell: belt -> loading port, repeated; then back on the pump
    const per = g.rel.dur / Math.max(1, g.rel.shells);
    const k = (g.rel.t % per) / per;
    if (g.rel.t > g.rel.dur - 0.05) return out;
    const toPort = easeIO(seg(k, 0.15, 0.6)),
      back = easeIO(seg(k, 0.75, 1));
    return out.copy(_belt).lerp(well, toPort * (1 - back));
  }
  const u = g.rel.t / g.rel.dur;
  // 0.25-0.5 to the belt; 0.5-0.78 back up with the new magazine; 0.8-0.9 bolt or slide; 0.9-1 the handguard
  const toBelt = easeIO(seg(u, 0.22, 0.48)),
    up = easeIO(seg(u, 0.52, 0.78)),
    toFore = easeIO(seg(u, 0.88, 1));
  const p = _c.copy(out).lerp(_belt, toBelt);
  p.lerp(well, up);
  if (u > 0.78 && held.slide) {
    held.slide.getWorldPosition(_a);
    p.lerp(_a, easeIO(seg(u, 0.78, 0.84)) * (1 - toFore));
  }
  return out.copy(p.lerp(out, toFore));
}
/** Moving parts: slide/bolt after a shot, the pump cycle, the magazine during a reload. */
function animParts(g: GunState, held: Held, dt: number) {
  const s = held.slide;
  if (s) {
    const r = held.rest.get(s)!;
    let back = 0;
    if (g.id === 'shotgun') back = g.cyc > 0 ? Math.sin(Math.PI * clamp(1 - g.cyc / 0.45, 0, 1)) * 0.075 : 0;
    else if (g.id === 'sniper') back = g.cyc > 0 ? Math.sin(Math.PI * clamp(1 - g.cyc / 0.9, 0, 1)) * 0.07 : 0;
    else back = g.slideBack > 0 ? (g.slideBack / 0.07) * (g.id === 'pistol' ? 0.03 : 0.022) : 0;
    if (g.rel && g.id !== 'shotgun') {
      const u = g.rel.t / g.rel.dur;
      back = Math.max(back, Math.sin(Math.PI * seg(u, 0.8, 0.9)) * (g.id === 'pistol' ? 0.035 : 0.06));
    }
    s.position.copy(r).z += back; // +Z is towards the shooter
    if (g.id === 'sniper') s.rotation.z = g.cyc > 0 ? -Math.sin(Math.PI * clamp(1 - g.cyc / 0.9, 0, 1)) * 1.2 : 0;
  }
  const m = held.mag;
  if (m) {
    const r = held.rest.get(m)!;
    m.visible = true;
    m.position.copy(r);
    if (g.rel) {
      const u = g.rel.t / g.rel.dur;
      if (u > 0.12 && u < 0.5) {
        const k = seg(u, 0.12, 0.3);
        m.position.y -= k * k * 0.5;
        m.visible = k < 0.95;
      } else if (u >= 0.5 && u < 0.78) {
        // the new one rides up in the support hand
        const k = easeIO(seg(u, 0.5, 0.78));
        m.position.y -= (1 - k) * 0.35;
        m.position.x -= (1 - k) * 0.08;
      }
    }
  }
  if (held.shell) {
    held.shell.visible = !!(g.rel && g.id === 'shotgun');
    if (held.shell.visible && held.port) {
      held.shell.position.copy(held.port.position);
    }
  }
  if (g.rel) {
    g.rel.t += dt;
    if (g.rel.t >= g.rel.dur) g.rel = null;
  }
}

/* ---------------------------------------------------------------- events: a shot, a reload */
const _mz = new T.Vector3(),
  _to = new T.Vector3();
/** A shot to draw: flash, tracer towards `to` (or straight ahead), a casing, the sound, recoil and cycling. */
export function gunFired(f, to: T.Vector3 | null, hit: boolean, rico = false) {
  const g = f.gs as GunState | undefined;
  if (!g || !g.held) return;
  const w = WEAPONS[g.id];
  if (!w || !w.mag) return;
  g.lastShot = performance.now() / 1000;
  g.kick = Math.min(1.6, g.kick + 1);
  g.slideBack = 0.07;
  if (g.id === 'shotgun') g.cyc = 0.45;
  if (g.id === 'sniper') g.cyc = 0.9;
  g.held.root.updateMatrixWorld(true);
  g.held.muzzle.getWorldPosition(_mz);
  const vis = g.held.root.visible;
  if (vis) {
    flash(_mz, g.id);
    if (g.id === 'gl' || g.id === 'rpg') {
      shotSound(g.id, f);
      // W5: the warhead leaves the tube; a fresh one is in by the end of the reload
      if (g.id === 'rpg' && g.held.war) {
        const war = g.held.war;
        war.visible = false;
        backBlast(g.held);
        setTimeout(() => (war.visible = true), w.reload * 1000);
      }
      return;
    }
    if (to) _to.copy(to);
    else _to.copy(_mz).addScaledVector(_c.set(0, 0, -1).applyQuaternion(g.held.root.quaternion), w.range);
    const n = g.id === 'shotgun' ? 4 : 1;
    // W4: stopped by a gun shield: the rounds end on its face and glance off
    if (rico && to) {
      for (let i = 0; i < n; i++) {
        _a.copy(_to);
        if (i) _a.add(_b.set((Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.35));
        tracer(_mz, _a);
        ricochetAt(_a, _c.subVectors(_a, _mz).normalize());
      }
    } else
    for (let i = 0; i < n; i++) {
      const sp = g.id === 'shotgun' ? 0.9 : hit ? 0 : 0.6;
      tracer(_mz, _a.copy(_to).add(_b.set((Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp)));
      // W1: where it stopped: glass, a wall, the street, or a person
      if (to || i > 0 || !hit) bulletImpact(_mz, hit && i === 0 ? _to : extendToSurface(_mz, _a), hit && i === 0);
    }
    // the shotgun's hull comes out on the pump stroke
    const ej = g.held.eject;
    ej.getWorldPosition(_e);
    _rt.set(1, 0, 0).applyQuaternion(g.held.root.quaternion);
    casing(_e, _rt, g.id === 'shotgun' ? 'sh' : g.id === 'pistol' ? 's' : g.id === 'smg' ? 's' : g.id === 'sniper' ? 'm' : 'r', g.id === 'shotgun' ? 0.25 : 0);
  }
  shotSound(g.id, f);
}
export function gunReload(f, dur: number, shells = 1) {
  const g = f.gs as GunState | undefined;
  if (!g || !g.held || !WEAPONS[g.id] || !WEAPONS[g.id].mag) return;
  g.rel = { t: 0, dur: Math.max(0.3, dur), shells: Math.max(1, shells) };
  reloadSounds(g.id, f, g.rel.dur, g.rel.shells);
}
export function gunDry(f) {
  sfx('dry', f);
}

/* ---------------------------------------------------------------- effects (pooled) */
function flashTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,250,225,1)');
  gr.addColorStop(0.25, 'rgba(255,205,110,0.9)');
  gr.addColorStop(1, 'rgba(255,140,40,0)');
  x.fillStyle = gr;
  x.translate(32, 32);
  for (let i = 0; i < 6; i++) {
    x.rotate(Math.PI / 3);
    x.beginPath();
    x.moveTo(-4, 0);
    x.lineTo(0, -30);
    x.lineTo(4, 0);
    x.fill();
  }
  x.beginPath();
  x.arc(0, 0, 14, 0, Math.PI * 2);
  x.fill();
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
let flashMat: T.SpriteMaterial | null = null;
const flashes: { s: T.Sprite; life: number }[] = [];
const mkFlashMat = () => (flashMat = flashMat || new T.SpriteMaterial({ map: flashTex(), blending: T.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
WARM.push(() => [new T.Sprite(mkFlashMat())]);
function flash(p: T.Vector3, id: string) {
  mkFlashMat();
  let f = flashes.find((x) => x.life <= 0);
  if (!f) {
    if (flashes.length > 16) return;
    f = { s: new T.Sprite(flashMat), life: 0 };
    flashes.push(f);
    scene.add(f.s);
  }
  const sz = id === 'shotgun' || id === 'sniper' ? 0.42 : id === 'pistol' ? 0.22 : 0.3;
  f.s.scale.setScalar(sz * (0.85 + Math.random() * 0.3));
  f.s.material.rotation = Math.random() * 6;
  f.s.position.copy(p);
  f.s.visible = true;
  f.life = 0.05;
}
const trMat = new T.MeshBasicMaterial({ color: '#ffe2a0', transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
const trGeo = new T.BoxGeometry(0.018, 0.018, 1).translate(0, 0, 0.5);
const tracers: { m: T.Mesh; life: number; a: T.Vector3; b: T.Vector3; len: number }[] = [];
function tracer(a: T.Vector3, b: T.Vector3) {
  let t = tracers.find((x) => x.life <= 0);
  if (!t) {
    if (tracers.length > 24) return;
    t = { m: new T.Mesh(trGeo, trMat), life: 0, a: new T.Vector3(), b: new T.Vector3(), len: 0 };
    t.m.frustumCulled = false;
    tracers.push(t);
    scene.add(t.m);
  }
  t.a.copy(a);
  t.b.copy(b);
  t.len = a.distanceTo(b);
  t.life = Math.min(0.12, 0.03 + t.len / 900);
  t.m.position.copy(a);
  t.m.lookAt(b);
  t.m.visible = true;
}
const casingGeo: Record<string, T.Mesh | null> = { s: null, r: null, m: null, sh: null };
const casings: { m: T.Mesh; v: T.Vector3; spin: T.Vector3; life: number; k: string }[] = [];
function casing(p: T.Vector3, right: T.Vector3, k: string, delay: number) {
  const src = casingGeo[k];
  if (!src) return;
  let c = casings.find((x) => x.life <= 0 && x.k === k);
  if (!c) {
    if (casings.length > 30) return;
    c = { m: new T.Mesh(src.geometry, src.material), v: new T.Vector3(), spin: new T.Vector3(), life: 0, k };
    // the compressed file stores positions quantized, with the scale on the node: keep it
    src.updateWorldMatrix(true, false);
    src.getWorldScale(c.m.scale);
    c.m.castShadow = false;
    casings.push(c);
    scene.add(c.m);
  }
  c.m.position.copy(p);
  c.v.copy(right).multiplyScalar(1.8 + Math.random()).add(_up.clone().multiplyScalar(1.6 + Math.random()));
  c.spin.set(Math.random() * 20, Math.random() * 20, Math.random() * 20);
  c.life = 1.4 + delay;
  c.m.visible = delay <= 0;
  (c as any).delay = delay;
}
/** Advance the pooled effects (call once a frame). */
export function updGunFx(dt: number) {
  for (const f of flashes)
    if (f.life > 0) {
      f.life -= dt;
      if (f.life <= 0) f.s.visible = false;
    }
  for (const t of tracers)
    if (t.life > 0) {
      t.life -= dt;
      // a short bright streak that runs from the muzzle to the end in its lifetime
      const k = 1 - Math.max(0, t.life) / Math.min(0.12, 0.03 + t.len / 900);
      const segL = Math.min(t.len, Math.max(1.5, t.len * 0.35));
      t.m.position.copy(t.a).lerp(t.b, Math.min(1, k) * (1 - segL / Math.max(segL, t.len)));
      t.m.scale.set(1, 1, segL);
      if (t.life <= 0) t.m.visible = false;
    }
  for (const c of casings) {
    if (c.life <= 0) continue;
    c.life -= dt;
    const dl = (c as any).delay;
    if (dl > 0) {
      (c as any).delay = dl - dt;
      if (dl - dt <= 0) c.m.visible = true;
      continue;
    }
    c.v.y -= 9.8 * dt;
    c.m.position.addScaledVector(c.v, dt);
    const gy = groundAt(c.m.position.x, c.m.position.z) + 0.01;
    if (c.m.position.y < gy) {
      c.m.position.y = gy;
      c.v.y = Math.abs(c.v.y) * 0.3;
      c.v.x *= 0.5;
      c.v.z *= 0.5;
      c.spin.multiplyScalar(0.5);
      if (Math.abs(c.v.y) > 0.4 && c.m.position.distanceTo(camera.position) < 12) tink();
    }
    c.m.rotation.x += c.spin.x * dt;
    c.m.rotation.y += c.spin.y * dt;
    c.m.rotation.z += c.spin.z * dt;
    if (c.life <= 0) c.m.visible = false;
  }
}

/* ---------------------------------------------------------------- sound (synthesized, WebAudio) */
let actx: AudioContext | null = null;
/** The game's one audio context (created on first use; resumed after a gesture). */
export function sfxCtx(): AudioContext | null {
  if (!actx) {
    try {
      actx = new AudioContext();
    } catch (e) {
      return null;
    }
  }
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  return actx;
}
let noise: AudioBuffer | null = null;
function noiseBuf(c: AudioContext) {
  if (!noise) {
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const ch = noise.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  return noise;
}
/** Distance from the listener (the camera) and a matching loudness and muffling. */
function where(f) {
  const d = f ? Math.hypot(f.x - camera.position.x, f.z - camera.position.z) : 0;
  return { d, g: 1 / (1 + d / 9), lp: 16000 / (1 + d / 25) };
}
type Burst = { dur: number; hp: number; lp: number; gain: number; decay: number; at?: number; q?: number };
function burst(c: AudioContext, out: AudioNode, b: Burst) {
  const t = c.currentTime + (b.at || 0);
  const s = c.createBufferSource();
  s.buffer = noiseBuf(c);
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = b.hp;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = b.lp;
  if (b.q) lp.Q.value = b.q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(b.gain, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + b.decay);
  s.connect(hp).connect(lp).connect(g).connect(out);
  s.start(t, Math.random() * 0.5, b.dur);
}
function thump(c: AudioContext, out: AudioNode, f0: number, f1: number, gain: number, decay: number, at = 0) {
  const t = c.currentTime + at;
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + decay);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + decay + 0.02);
}
// per weapon: the crack (noise band), the body (low thump) and the tail (echo off the street walls)
const VOICE: Record<string, { crack: Burst; body: [number, number, number, number]; tail: number }> = {
  pistol: { crack: { dur: 0.12, hp: 700, lp: 7000, gain: 0.55, decay: 0.12 }, body: [160, 55, 0.5, 0.12], tail: 0.5 },
  smg: { crack: { dur: 0.08, hp: 900, lp: 6500, gain: 0.45, decay: 0.08 }, body: [180, 70, 0.35, 0.08], tail: 0.35 },
  rifle: { crack: { dur: 0.12, hp: 1200, lp: 9000, gain: 0.6, decay: 0.11 }, body: [130, 45, 0.55, 0.14], tail: 0.7 },
  shotgun: { crack: { dur: 0.22, hp: 250, lp: 4200, gain: 0.8, decay: 0.24 }, body: [95, 32, 0.9, 0.25], tail: 0.9 },
  sniper: { crack: { dur: 0.2, hp: 600, lp: 10000, gain: 0.9, decay: 0.2 }, body: [85, 28, 1, 0.3], tail: 1.3 },
  // a 40 mm launcher: a deep hollow "thunk", little crack
  gl: { crack: { dur: 0.1, hp: 180, lp: 1800, gain: 0.5, decay: 0.12 }, body: [70, 30, 1.1, 0.22], tail: 0.6 },
  // W5: the rocket's roar off the shoulder; the machine gun is a rifle round, heavier
  lmg: { crack: { dur: 0.12, hp: 1200, lp: 9000, gain: 0.6, decay: 0.11 }, body: [130, 45, 0.55, 0.14], tail: 0.7 },
  rpg: { crack: { dur: 0.5, hp: 90, lp: 2200, gain: 0.7, decay: 0.45 }, body: [55, 25, 1.2, 0.4], tail: 1.1 },
};
/** W5: the RK-9's back-blast: a cone of grey smoke and dust out of the back of the tube. */
function backBlast(h: Held) {
  h.eject.getWorldPosition(_e);
  _rt.set(0, 0, 1).applyQuaternion(h.root.quaternion);
  for (let i = 0; i < 26; i++) {
    const sp = 4 + Math.random() * 7;
    emit(_e.x, _e.y, _e.z, _rt.x * sp + (Math.random() - 0.5) * 2.5, _rt.y * sp + Math.random() * 1.2, _rt.z * sp + (Math.random() - 0.5) * 2.5, 0.25, 1.6, 1.4 + Math.random(), 0.5, 0.75);
  }
}
let lastShotAt = 0;
function shotSound(id: string, f) {
  const c = sfxCtx();
  const v = VOICE[id];
  if (!c || !v) return;
  // W1: the physically modelled shot (gunsound.ts) with the street's echo; the older synthesis stays as the fallback
  initGunSound(c);
  if (playAt(id, f ? f.x : undefined, f ? f.z : undefined, 1)) {
    if (id === 'shotgun') sfxAt('pump', f, 0.3);
    if (id === 'sniper') sfxAt('bolt', f, 0.35);
    return;
  }
  const w = where(f);
  if (w.d > 260) return;
  // many guns at once: no more than one start every 12 ms
  if (c.currentTime - lastShotAt < 0.012) return;
  lastShotAt = c.currentTime;
  const out = c.createGain();
  out.gain.value = Math.min(0.9, w.g * 1.4);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = w.lp;
  out.connect(lp).connect(c.destination);
  burst(c, out, { ...v.crack, lp: Math.min(v.crack.lp, w.lp) });
  thump(c, out, v.body[0], v.body[1], v.body[2], v.body[3]);
  // the street answers: two late, darker reflections
  burst(c, out, { dur: v.tail, hp: 150, lp: 1400, gain: 0.12 * (1 + w.d / 60), decay: v.tail, at: 0.05 + Math.min(0.2, w.d / 400) });
  burst(c, out, { dur: v.tail, hp: 120, lp: 900, gain: 0.07, decay: v.tail * 1.3, at: 0.16 });
  if (id === 'shotgun') sfxAt('pump', f, 0.3);
  if (id === 'sniper') sfxAt('bolt', f, 0.35);
}
function click(c: AudioContext, out: AudioNode, at: number, hp: number, gain: number, decay = 0.03) {
  burst(c, out, { dur: decay + 0.02, hp, lp: 12000, gain, decay, at });
}
/** Short mechanical sounds: 'magout', 'magin', 'slide', 'bolt', 'pump', 'shell', 'dry', 'switch', 'tink'. */
function sfxAt(k: string, f, at = 0) {
  const c = sfxCtx();
  if (!c) return;
  const w = where(f);
  if (w.d > 40) return;
  const out = c.createGain();
  out.gain.value = w.g;
  out.connect(c.destination);
  if (k === 'magout') {
    click(c, out, at, 2500, 0.25);
    burst(c, out, { dur: 0.12, hp: 1500, lp: 5000, gain: 0.08, decay: 0.12, at: at + 0.02 });
  } else if (k === 'magin') {
    burst(c, out, { dur: 0.06, hp: 1200, lp: 4000, gain: 0.1, decay: 0.06, at });
    click(c, out, at + 0.07, 2000, 0.35);
  } else if (k === 'slide' || k === 'bolt') {
    burst(c, out, { dur: 0.1, hp: 1800, lp: 6000, gain: 0.15, decay: 0.08, at });
    click(c, out, at + 0.1, 2600, 0.3);
    burst(c, out, { dur: 0.08, hp: 1800, lp: 6000, gain: 0.12, decay: 0.07, at: at + 0.18 });
    click(c, out, at + 0.26, 3000, 0.35);
  } else if (k === 'pump') {
    burst(c, out, { dur: 0.1, hp: 700, lp: 3500, gain: 0.25, decay: 0.09, at });
    click(c, out, at + 0.09, 1500, 0.35);
    burst(c, out, { dur: 0.1, hp: 700, lp: 3500, gain: 0.22, decay: 0.09, at: at + 0.2 });
    click(c, out, at + 0.29, 1700, 0.4);
  } else if (k === 'shell') {
    burst(c, out, { dur: 0.05, hp: 1500, lp: 5000, gain: 0.12, decay: 0.05, at });
    click(c, out, at + 0.05, 2200, 0.25);
  } else if (k === 'dry') click(c, out, at, 3500, 0.3, 0.02);
  else if (k === 'switch') {
    burst(c, out, { dur: 0.18, hp: 400, lp: 2000, gain: 0.07, decay: 0.16, at });
    click(c, out, at + 0.15, 2400, 0.18);
  } else if (k === 'tink') {
    const t = c.currentTime;
    const o = c.createOscillator();
    o.frequency.value = 3200 + Math.random() * 1800;
    const g = c.createGain();
    g.gain.setValueAtTime(0.04 * w.g, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + 0.14);
  }
}
export function sfx(k: string, f) {
  sfxAt(k, f, 0);
}
let tinkT = 0;
function tink() {
  const t = performance.now();
  if (t - tinkT < 60) return;
  tinkT = t;
  sfxAt('tink', null, 0);
}
function reloadSounds(id: string, f, dur: number, shells: number) {
  if (id === 'shotgun') {
    const per = dur / shells;
    for (let i = 0; i < shells; i++) sfxAt('shell', f, i * per + per * 0.55);
    sfxAt('pump', f, dur - 0.05);
    return;
  }
  sfxAt('magout', f, dur * 0.14);
  sfxAt('magin', f, dur * 0.74);
  sfxAt(id === 'sniper' || id === 'rifle' || id === 'smg' ? 'bolt' : 'slide', f, dur * 0.8);
}

const _xs = new T.Vector3();
/** A miss carries on past its aim point: follow it (up to 30 m more) to the wall or the street it really hits. */
function extendToSurface(a: T.Vector3, b: T.Vector3) {
  _xs.subVectors(b, a);
  const L = _xs.length();
  if (L < 0.01) return b;
  _xs.divideScalar(L);
  const p = new T.Vector3().copy(b);
  for (let t = 0; t < 30; t += 0.4) {
    if (p.y < groundAt(p.x, p.z) || buildingAt(p.x, p.z, p.y)) return p;
    p.addScaledVector(_xs, 0.4);
  }
  return b;
}
