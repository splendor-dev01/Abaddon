import { gameAudioOutput } from '../share/audio-bus';
// Driving in the game (docs/vehicles/VEHICLE_SYSTEM_DESIGN.md, stage V1): get into a parked sedan or taxi, drive it
// with the physics in sim.ts (keyboard, gamepad or the touch controls in ui/controls.ts), crash into the city
// (collide.ts), and get out again; the car then stays where it was left, solid and enterable.
//
// The model is public/assets/vehicles/sedan.glb (tools/vehicles/build_car.py): body, glass, interior, steering wheel,
// four steering/spinning wheels, lamp materials. One clone per car in the street, its own paint and lamps.
import * as T from 'three';
import { applyLook } from './look';
import type { Look } from '../conflict/rules';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { camera, scene } from '../core/renderer';
import { warmLate } from '../core/warmup';
import { S, cam, input, player } from '../core/state';
import { clamp, isTouch } from '../core/util';
import { ENV, envHooks } from '../environment/env';
import { keys } from '../combat/player';
import { GUN_IN } from '../combat/gunInput';
import { FIGHTERS } from '../combat/fighters';
import { PEDS } from '../crowds/peds';
import { PUSHERS, buildingAt } from '../world/collision';
import { AO_MAT, Slot, aoGeometry, hideSlot, slotsNear } from '../world/parked';
import { AW, inDist } from '../data/nyc';
import { onLand } from '../world/land';
import { sfxCtx } from '../combat/guns';
import { Input, VehicleState, advance, forwardSpeed, newState } from './sim';
import { Box, Impact, collide } from './collide';
import { burningCar, startBurn } from './burn';
import { BREAKIN, CLASSES, DriveSpec, JACKABLE, classForSlot, slotKey, tierForSlot } from './specs';
import { CARS as TRAFFIC, setHornCtx, simClock } from '../traffic/traffic';
import { NODES } from '../world/streets';
import { sigPhase } from '../world/furniture';
import { DANGER, PED_HOLD } from '../crowds/peds';
import { KEY, LAYER } from '../environment/shadows';
import { SIG, indicate, updVehicleFx } from './fx';
import { initGarages } from './garages';
import { CFG, GARAGES } from '../conflict/rules';

type Wheel = { node: T.Object3D; spin: T.Object3D; sign: number; front: boolean; idx: number; base: T.Quaternion };
export type Car = {
  spec: DriveSpec;
  kind: string;
  color: number;
  st: VehicleState;
  acc: { t: number };
  root: T.Group;
  chassis: T.Group;
  wheels: Wheel[];
  steerWheel: T.Object3D | null;
  steerBase: T.Quaternion;
  mats: Record<string, T.MeshStandardMaterial>;
  doors: T.Object3D[];
  box: Box;
  good: { x: number; z: number; yaw: number };
  left: number; // time it was left in the street
  /** Condition 0..100 (the authority's figure once it has answered; a local estimate until then). */
  cond: number;
  /** The authority's record of this car (rules.ts state.cars), once it has one. */
  vid?: string;
  /** V3 identity from the authority: plate, reported stolen, alarm sounding until (game time). */
  plate?: string;
  stolen?: boolean;
  alarmUntil?: number;
  /** Lamps broken in a crash (head, tail). */
  broken?: Record<string, boolean>;
  /** Which way a bent steering arm pulls (V2 damage). */
  pull: number;
  /** Showroom look (finish, rims, calipers, tint), for cars that have one. */
  look?: Look;
};

/** Driving state for the rest of the game (controls, HUD, City War, camera). */
export const DRIVE = {
  phase: 'foot' as 'foot' | 'enter' | 'drive' | 'exit',
  seat: 'driver' as 'driver' | 'passenger',
  car: null as Car | null,
  t: 0,
  /** What the player could get into right now (shown as a prompt / touch button). */
  near: null as null | { label: string; slot?: Slot; car?: Car; jack?: any; tier?: number },
  camMode: 0,
  lights: 0, // 0 automatic, 1 on, 2 off
  msg: '',
  msgT: 0,
  /** Police attention 0..5 and the parked cars taken from their spots, from the authority (citywar.ts). */
  heat: 0,
  taken: [] as string[],
  /** V4: what the police have on file about the player (the authority's description), for the HUD. */
  desc: null as null | {
    cls: string;
    color: number;
    plate: string;
    where?: string;
    dir?: string;
    t: number;
    foot?: boolean;
  },
  seenAt: -1e9,
  /** a police unit can see the player right now (the authority's call) */
  inSight: false,
  /** A garage the car is stopped at, and what the repair would cost (the authority decides the real price). */
  garage: null as null | { name: string; price: number },
  /** City War sets these: send a command to the authority, and whether its own F action takes precedence. */
  send: null as null | ((c: any) => void),
  busy: () => false,
};
/** Touch input for driving (ui/controls.ts writes it). */
export const VIN = { throttle: 0, brake: 0, steer: 0, handbrake: false, active: false };
/** Cars left in the street after the player got out. */
export const FREE: Car[] = [];
/** Solid boxes of cars this module does not drive (police units, roadblocks, other players' cars: puppets.ts). */
export const EXTRA: Box[] = [];
/** Parked cars nearest the player drawn with their real model (each class looks like itself before you get in);
 * their slot stays solid and enterable, only its simple stand-in is not drawn. */
const SHOW: { slot: Slot; car: Car }[] = [];
let showT = 0;
/** Parked cars someone has taken (the authority's list) are gone from their spots for every player. */
let takenT = 0;
const hiddenTaken = new Set<Slot>();
function applyTaken(dt: number) {
  if ((takenT -= dt) > 0 || !player) return;
  takenT = 1;
  const keys = new Set(DRIVE.taken);
  for (const sl of hiddenTaken)
    if (!keys.has(slotKey(sl.x, sl.z))) {
      hiddenTaken.delete(sl);
      hideSlot(sl, false);
    }
  if (!keys.size) return;
  slotsNear(player.x, player.z, 250, (sl) => {
    if (
      keys.has(slotKey(sl.x, sl.z)) &&
      !(DRIVE.car && DRIVE.car.box && Math.hypot(DRIVE.car.box.x - sl.x, DRIVE.car.box.z - sl.z) < 0.5)
    ) {
      hideSlot(sl, true);
      hiddenTaken.add(sl);
      const k = SHOW.findIndex((q) => q.slot === sl);
      if (k >= 0) {
        sl.shown = false;
        disposeCar(SHOW.splice(k, 1)[0].car);
      }
    }
  });
}
function updShow(dt: number) {
  if ((showT -= dt) > 0 || !player) return;
  showT = 0.4;
  const max = isTouch ? 1 : ENV.quality === 'low' ? 1 : 3;
  const R = isTouch ? 18 : 30;
  const near: [number, Slot][] = [];
  slotsNear(player.x, player.z, R, (sl) => {
    const d = Math.hypot(sl.x - player.x, sl.z - player.z);
    if (d < R && classForSlot(sl.kind, sl.x, sl.z)) near.push([d, sl]);
  });
  near.sort((a, b) => a[0] - b[0]);
  const want = near.slice(0, max).map((q) => q[1]);
  for (let i = SHOW.length - 1; i >= 0; i--) {
    if (want.includes(SHOW[i].slot)) continue;
    SHOW[i].slot.shown = false;
    disposeCar(SHOW.splice(i, 1)[0].car);
  }
  for (const sl of want) {
    if (SHOW.some((q) => q.slot === sl)) continue;
    const spec = classForSlot(sl.kind, sl.x, sl.z)!;
    if (!protos[spec.model]) {
      loadCarModel(spec.model);
      continue;
    }
    const car = makeCar(spec, spec.id, sl.color, sl.x, sl.z, sl.yaw);
    sl.shown = true;
    SHOW.push({ slot: sl, car });
  }
}

/* ---------------------------------------------------------------- model */
// one model per class, loaded the first time a car of that class is near (about 340 KB each)
export const protos: Record<string, T.Object3D> = {};
const loading: Record<string, Promise<T.Object3D>> = {};
let loader: GLTFLoader | null = null;
export function loadCarModel(file = 'sedan.glb') {
  if (!loading[file]) {
    loader = loader || new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loading[file] = loader
      .loadAsync(import.meta.env.BASE_URL + 'assets/vehicles/' + file)
      .then((g) => {
        // compile its paint and glass now, in the background, not on the frame the first car appears
        warmLate(g.scene, scene, camera);
        return (protos[file] = g.scene);
      });
    loading[file].catch((e) => {
      console.warn('vehicle model', file, e);
      delete loading[file]; // try again next time
    });
  }
  return loading[file];
}
const proto = () => protos['sedan.glb'];
const LAMPS = ['head', 'tail', 'brake', 'reverse', 'ind_L', 'ind_R'];
export function makeCar(
  spec: DriveSpec,
  kind: string,
  color: number,
  x: number,
  z: number,
  yaw: number,
  look?: Look,
): Car {
  const root = new T.Group();
  root.name = 'car:' + kind;
  const m = protos[spec.model]!.clone(true);
  const chassis = new T.Group();
  // the body, glass, interior and steering wheel lean and pitch on the springs; the wheels stay on the road
  const keep: T.Object3D[] = [];
  const sedan = m.getObjectByName(spec.model.replace('.glb', '')) || m;
  for (const c of [...sedan.children]) if (!/^wheel_/.test(c.name)) keep.push(c);
  const mats: Record<string, T.MeshStandardMaterial> = {};
  m.traverse((o: any) => {
    if (!o.isMesh) return;
    o.castShadow = true; // the car is a 'car' caster on every shadow profile (environment/shadows.ts)
    o.layers.enable(LAYER.car);
    o.receiveShadow = true;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const out = list.map((mt: T.MeshStandardMaterial) => {
      if (!mats[mt.name]) {
        const c = mt.clone();
        if (c.name === 'paint') c.color.setHex(spec.id === 'police' ? 0xe9ecef : color);
        if (c.name === 'glass') {
          c.transparent = true;
          c.depthWrite = false;
          c.opacity = 0.62;
          c.envMapIntensity = 1.6;
        }
        if (LAMPS.includes(c.name)) c.emissiveIntensity = 0;
        mats[mt.name] = c;
      }
      return mats[mt.name];
    });
    o.material = Array.isArray(o.material) ? out : out[0];
    if (mats.glass && o.material === mats.glass) o.renderOrder = 2;
  });
  if (look) applyLook(mats, look, null, spec.id === 'police');
  root.add(m);
  // move the leaning parts into the chassis group (same transforms: the parent 'sedan' node's turn is kept)
  sedan.add(chassis);
  for (const c of keep) chassis.add(c);
  const wheels: Wheel[] = [];
  for (const n of ['FL', 'FR', 'RL', 'RR']) {
    const node = sedan.getObjectByName('wheel_' + n);
    const spin = node && node.getObjectByName('spin_' + n);
    if (!node || !spin) continue;
    const front = n[0] === 'F',
      left = n[1] === 'L';
    // sim wheel order: 0 front on the car's -S side (its right), 1 front left, 2 rear right, 3 rear left
    wheels.push({
      node,
      spin,
      front,
      sign: left ? 1 : -1,
      idx: (front ? 0 : 2) + (left ? 1 : 0),
      base: node.quaternion.clone(),
    });
  }
  const ao = new T.Mesh(aoGeometry(spec.L, spec.W), AO_MAT);
  ao.renderOrder = 1;
  root.add(ao);
  scene.add(root);
  const off = spec.axleF - spec.cgFront;
  const st = newState(spec, x + Math.sin(yaw) * off, z + Math.cos(yaw) * off, yaw);
  const car: Car = {
    spec,
    kind,
    color,
    st,
    acc: { t: 0 },
    root,
    chassis,
    wheels,
    steerWheel: m.getObjectByName('steer_wheel') || null,
    steerBase: (m.getObjectByName('steer_wheel') || m).quaternion.clone(),
    mats,
    doors: ['door_L', 'door_R'].map((d) => m.getObjectByName(d)!).filter(Boolean),
    box: { x, z, yaw, hl: spec.L / 2, hw: spec.W / 2 },
    good: { x: st.x, z: st.z, yaw },
    left: 0,
    cond: 100,
    pull: Math.random() < 0.5 ? -1 : 1,
  };
  place(car);
  return car;
}
export function disposeCar(c: Car) {
  scene.remove(c.root);
  for (const k in c.mats) c.mats[k].dispose();
}
const _q = new T.Quaternion(),
  _e = new T.Euler(),
  _Y = new T.Vector3(0, 1, 0);
/** Body centre (the model's origin) from the centre of mass. */
function centre(c: Car) {
  const off = c.spec.axleF - c.spec.cgFront;
  return { x: c.st.x - Math.sin(c.st.yaw) * off, z: c.st.z - Math.cos(c.st.yaw) * off };
}
export function place(c: Car) {
  const s = c.st;
  const p = centre(c);
  c.root.position.set(p.x, 0.02, p.z);
  c.root.rotation.set(0, s.yaw, 0);
  // the body: nose dips under braking (pitch > 0 is nose down), leans out of the turn
  // (the chassis sits in the model's root frame, which is turned half round: its x and z point the other way)
  _e.set(-s.pitch, 0, -s.roll, 'YXZ');
  c.chassis.quaternion.setFromEuler(_e);
  c.chassis.position.y = -Math.abs(s.pitch) * 0.4;
  for (const w of c.wheels) {
    w.node.quaternion.copy(w.base);
    if (w.front) w.node.quaternion.multiply(_q.setFromAxisAngle(_Y, s.steer));
    w.spin.rotation.x = w.sign * s.spin[w.idx];
  }
  // the steering wheel turns about its column (the node's local Y after the glTF axis change)
  if (c.steerWheel) c.steerWheel.quaternion.copy(c.steerBase).multiply(_q.setFromAxisAngle(_Y, s.steer * 3.2));
  c.box.x = p.x;
  c.box.z = p.z;
  c.box.yaw = s.yaw;
}

/* ---------------------------------------------------------------- lamps */
let dusk = 0;
envHooks.push((day: number) => {
  dusk = Math.min(1, Math.max(0, (1 - day - 0.25) / 0.35));
});
/** Dark enough for headlights (dusk to dawn). */
export const isDark = () => dusk > 0.3;
function lamps(c: Car, braking: boolean, dt: number) {
  const M = c.mats;
  const on = DRIVE.lights === 1 || (DRIVE.lights === 0 && dusk > 0.3);
  const br = c.broken || {};
  if (M.head) M.head.emissiveIntensity = br.head ? 0 : on ? 3.2 : 0.35; // daytime running glow
  if (M.tail) M.tail.emissiveIntensity = br.tail ? 0 : on ? 1.4 : 0;
  if (M.brake) M.brake.emissiveIntensity = braking ? 5 : on ? 1.4 : 0;
  if (M.reverse) M.reverse.emissiveIntensity = c.st.gear < 0 && forwardSpeed(c.st) < -0.1 ? 3 : 0;
  void dt;
}
function lampsOff(c: Car) {
  for (const k of LAMPS) if (c.mats[k]) c.mats[k].emissiveIntensity = 0;
}

/* ---------------------------------------------------------------- input */
const inp: Input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
let steerKey = 0;
function readInput(dt: number) {
  const up = keys.KeyW || keys.ArrowUp,
    dn = keys.KeyS || keys.ArrowDown;
  const lt = keys.KeyA || keys.ArrowLeft,
    rt = keys.KeyD || keys.ArrowRight;
  // keyboard steering eases in (a key is all or nothing; a wheel is not)
  const want = (lt ? 1 : 0) - (rt ? 1 : 0);
  steerKey += clamp(want - steerKey, -dt * (want === 0 ? 6 : 3.2), dt * (want === 0 ? 6 : 3.2));
  let thr = up ? 1 : 0,
    brk = dn ? 1 : 0,
    str = steerKey,
    hb = !!keys.Space;
  // gamepad: right trigger throttle, left trigger brake, left stick steers, A handbrake
  const gp = navigator.getGamepads ? navigator.getGamepads()[0] : null;
  if (gp && gp.connected) {
    const ax = gp.axes[0] || 0;
    if (Math.abs(ax) > 0.12) str = -Math.sign(ax) * ((Math.abs(ax) - 0.12) / 0.88);
    if (gp.buttons[7]) thr = Math.max(thr, gp.buttons[7].value);
    if (gp.buttons[6]) brk = Math.max(brk, gp.buttons[6].value);
    if (gp.buttons[0] && gp.buttons[0].pressed) hb = true;
  }
  // touch (ui/controls.ts): steer +1 is the screen's right, which turns the car to its right (sim -S). The touch
  // layer keeps every value at 0 while no finger is down (and on release, blur and mode change), so it is always read:
  // it used to wait for VIN.active, which nothing ever set, and the touch pedals and wheel did nothing.
  thr = Math.max(thr, VIN.throttle);
  brk = Math.max(brk, VIN.brake);
  if (Math.abs(VIN.steer) > 0.01) str = -VIN.steer;
  hb = hb || VIN.handbrake;
  VIN.active = VIN.throttle > 0 || VIN.brake > 0 || Math.abs(VIN.steer) > 0.01 || VIN.handbrake;
  inp.throttle = thr;
  inp.brake = brk;
  inp.steer = str;
  inp.handbrake = hb;
}
let gpPrev: boolean[] = [];
function gamepadPressed(i: number) {
  const gp = navigator.getGamepads ? navigator.getGamepads()[0] : null;
  const now = !!(gp && gp.buttons[i] && gp.buttons[i].pressed);
  const was = !!gpPrev[i];
  gpPrev[i] = now;
  return now && !was;
}

/* ---------------------------------------------------------------- getting in and out */
const REACH = 1.7; // from the car's side to where a person stands to open the door
function distToBox(x: number, z: number, cx: number, cz: number, yaw: number, hl: number, hw: number) {
  const fx = Math.sin(yaw),
    fz = Math.cos(yaw);
  const dx = x - cx,
    dz = z - cz;
  const a = Math.abs(dx * fx + dz * fz) - hl,
    b = Math.abs(dx * fz - dz * fx) - hw;
  return Math.hypot(Math.max(0, a), Math.max(0, b));
}
function findNear() {
  if (!player) return null;
  let best: any = null,
    bd = REACH;
  for (const c of FREE) {
    const d = distToBox(player.x, player.z, c.box.x, c.box.z, c.box.yaw, c.box.hl, c.box.hw);
    if (d < bd) {
      bd = d;
      best = { label: 'Get in the ' + c.spec.name, car: c };
    }
  }
  slotsNear(player.x, player.z, 4, (sl) => {
    const spec = classForSlot(sl.kind, sl.x, sl.z);
    if (!spec) return;
    if (!protos[spec.model]) {
      loadCarModel(spec.model); // offered once its model is in
      return;
    }
    const d = distToBox(player.x, player.z, sl.x, sl.z, sl.yaw, sl.L / 2, sl.W / 2);
    if (d < bd) {
      bd = d;
      const tier = tierForSlot(sl.kind, sl.x, sl.z);
      const label = tier === 0 ? 'Get in the ' + spec.name : 'Locked · ' + spec.name;
      best = { label, slot: sl, tier };
    }
  });
  // a car in traffic, stopped or crawling: the driver can be pulled out (from its driver door, the car's left)
  if (!best)
    for (const tc of TRAFFIC as any[]) {
      if (tc.gone || !JACKABLE[tc.vk] || tc.v > 2.5) continue;
      if (Math.abs(tc.x - player.x) > 6 || Math.abs(tc.z - player.z) > 6) continue;
      const sx = Math.cos(tc.yaw),
        sz = -Math.sin(tc.yaw);
      const dx = tc.x + sx * 1.3 + Math.sin(tc.yaw) * 0.4,
        dz = tc.z + sz * 1.3 + Math.cos(tc.yaw) * 0.4;
      const d = Math.hypot(player.x - dx, player.z - dz);
      if (d < 1.9) {
        const spec = jackSpec(tc);
        if (!spec || !protos[spec.model]) {
          if (spec) loadCarModel(spec.model);
          continue;
        }
        best = { label: 'Pull the driver out of the ' + spec.name, jack: tc };
        break;
      }
    }
  return best;
}
const TIER_NAME = ['', 'locked', 'locked, alarm', 'immobiliser, loud alarm'];
function jackSpec(tc: any): DriveSpec | null {
  const k = JACKABLE[tc.vk];
  return k ? classForSlot(k, tc.x, tc.z) : null;
}
/* ---------------------------------------------------------------- V3: breaking in (a timing game, nothing more) */
/** The break-in in progress: hit the marker inside the zone (F, gamepad Y, or the touch button) as many times as the
 * lock's tier asks; a miss makes noise (an alarm becomes more likely). The authority keeps its own time: the car can
 * be taken only once its time for that tier has passed, whatever the client says. */
export const BRK = {
  slot: null as Slot | null,
  spec: null as DriveSpec | null,
  tier: 0,
  hits: 0,
  need: 1,
  noise: 0,
  t: 0,
  wait: 0, // the authority's time for this lock (s)
  x: 0.5, // marker 0..1
  dir: 1,
  speed: 1,
  zone: [0.4, 0.6] as [number, number],
  flash: 0,
  done: false,
};
function newZone() {
  const w = [0.3, 0.22, 0.16, 0.12][BRK.tier] || 0.2;
  const a = 0.1 + Math.random() * (0.8 - w);
  BRK.zone = [a, a + w];
}
function startBreakin(sl: Slot, spec: DriveSpec, tier: number) {
  Object.assign(BRK, {
    slot: sl,
    spec,
    tier,
    hits: 0,
    need: tier + 1,
    noise: 0,
    t: 0,
    wait: BREAKIN.time[tier],
    x: 0,
    dir: 1,
    speed: 0.8 + tier * 0.3,
    flash: 0,
    done: false,
  });
  newZone();
  if (DRIVE.send) DRIVE.send({ t: 'breakin', x: sl.x, z: sl.z, k: sl.kind });
}
function stopBreakin() {
  BRK.slot = null;
  BRK.spec = null;
}
/** A press while breaking in. */
function pick() {
  if (!BRK.slot || BRK.done) return;
  if (BRK.x >= BRK.zone[0] && BRK.x <= BRK.zone[1]) {
    BRK.hits++;
    BRK.flash = 0.25;
    lockClick(true);
    if (BRK.hits >= BRK.need) BRK.done = true;
    else newZone();
  } else {
    BRK.noise++;
    BRK.flash = -0.25;
    lockClick(false);
    if (DRIVE.send) DRIVE.send({ t: 'breakin', x: BRK.slot.x, z: BRK.slot.z, k: BRK.slot.kind, noise: BRK.noise });
  }
}
function updBreakin(dt: number) {
  if (!BRK.slot) return;
  const sl = BRK.slot;
  if (!player || DRIVE.phase !== 'foot' || Math.hypot(player.x - sl.x, player.z - sl.z) > BREAKIN.range + 0.5) {
    stopBreakin();
    say('You walked away from the car.');
    return;
  }
  BRK.t += dt;
  if (BRK.flash > 0) BRK.flash = Math.max(0, BRK.flash - dt);
  else if (BRK.flash < 0) BRK.flash = Math.min(0, BRK.flash + dt);
  BRK.x += BRK.dir * BRK.speed * dt;
  if (BRK.x > 1) ((BRK.x = 1), (BRK.dir = -1));
  if (BRK.x < 0) ((BRK.x = 0), (BRK.dir = 1));
  // open once the pins are done and the lock's time has passed
  if (BRK.done && BRK.t >= BRK.wait + 0.25) {
    const spec = BRK.spec!;
    stopBreakin();
    takeSlot(sl, spec);
  }
}
let lockCtx = 0;
function lockClick(good: boolean) {
  const ctx = sfxCtx();
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(),
    g = ctx.createGain();
  o.type = good ? 'triangle' : 'square';
  o.frequency.value = good ? 2400 : 180;
  g.gain.setValueAtTime(good ? 0.05 : 0.04, t);
  g.gain.exponentialRampToValueAtTime(0.0005, t + (good ? 0.05 : 0.12));
  o.connect(g).connect(gameAudioOutput(ctx));
  o.start(t);
  o.stop(t + 0.15);
  lockCtx++;
}
/** Into a parked car (unlocked, or broken into): the authority checks it and may set off the alarm. */
function takeSlot(sl: Slot, spec: DriveSpec) {
  const k = SHOW.findIndex((q) => q.slot === sl);
  const car = k >= 0 ? SHOW.splice(k, 1)[0].car : makeCar(spec, spec.id, sl.color, sl.x, sl.z, sl.yaw);
  sl.shown = false;
  hideSlot(sl, true);
  board(car, { slot: { x: sl.x, z: sl.z, k: sl.kind }, color: car.color });
}
/** Pulling a driver out of a car in traffic: the car leaves the traffic, its driver gets out and runs (or, now and
 * then, squares up to the player). The authority makes it a loud, witnessed crime. */
function jackCar(tc: any) {
  const spec = jackSpec(tc);
  if (!spec || !protos[spec.model]) return false;
  const col = typeof tc.color === 'string' ? parseInt(tc.color.slice(1), 16) : 0x2a3a5c;
  tc.gone = true;
  tc.goneT = 30;
  const car = makeCar(spec, spec.id, col, tc.x, tc.z, tc.yaw);
  // the driver: the nearest passer-by stands in (out at the driver's door), then reacts
  let best: any = null,
    bd = 60;
  for (const p of PEDS as any[]) {
    if (p.hid || p.deadT > 0) continue;
    const d = Math.hypot(p.x - tc.x, p.z - tc.z);
    if (d < bd) ((bd = d), (best = p));
  }
  const sx = Math.cos(tc.yaw),
    sz = -Math.sin(tc.yaw);
  if (best) {
    best.x = tc.x + sx * 2.1;
    best.z = tc.z + sz * 2.1;
    best.free = true;
    best.kbx = sx * 3;
    best.kbz = sz * 3;
    if (Math.random() < 0.25) best.fight = player;
    else {
      best.fleeT = 8;
      best.fx = player.x;
      best.fz = player.z;
    }
  }
  DANGER.push({ x: tc.x, z: tc.z, r: 22, until: S.time + 12 });
  board(car, { jack: { x: tc.x, z: tc.z, k: tc.vk }, color: col });
  return true;
}
/** Get into a car and tell the authority how (a known record, a parked car, or a carjacking). */
function board(car: Car, how: any) {
  const i = FREE.indexOf(car);
  if (i >= 0) FREE.splice(i, 1);
  DRIVE.car = car;
  DRIVE.phase = 'enter';
  DRIVE.t = 0;
  DRIVE.near = null;
  releaseCombat();
  if (DRIVE.send) DRIVE.send({ t: 'veh', on: true, kind: car.kind, vid: car.vid, ...how });
  SIG.ind = 0;
  SIG.siren = false;
}
/* ---------------------------------------------------------------- V3: car alarms */
const ALARMS: { x: number; z: number; until: number; g: GainNode | null }[] = [];
/** A car alarm going off at (x, z): a pulsing horn, louder nearer the player; people nearby react. */
export function alarmAt(x: number, z: number, secs = 20) {
  DANGER.push({ x, z, r: 18, until: S.time + secs });
  const ctx = sfxCtx();
  const a = { x, z, until: S.time + secs, g: null as GainNode | null };
  if (ctx) {
    const o = ctx.createOscillator(),
      lfo = ctx.createOscillator(),
      lg = ctx.createGain(),
      g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = 520;
    lfo.type = 'square';
    lfo.frequency.value = 2.2;
    lg.gain.value = 120;
    lfo.connect(lg).connect(o.frequency);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    g.gain.value = 0;
    o.connect(lp).connect(g).connect(gameAudioOutput(ctx));
    o.start();
    lfo.start();
    o.stop(ctx.currentTime + secs);
    lfo.stop(ctx.currentTime + secs);
    a.g = g;
  }
  ALARMS.push(a);
}
function updAlarms() {
  for (let i = ALARMS.length - 1; i >= 0; i--) {
    const a = ALARMS[i];
    if (S.time > a.until) {
      ALARMS.splice(i, 1);
      continue;
    }
    // the alarm car is the one being driven if it was stolen with the alarm on: it goes where the car goes
    if (DRIVE.car && DRIVE.car.alarmUntil && DRIVE.car.alarmUntil > S.time && i === ALARMS.length - 1) {
      a.x = DRIVE.car.box.x;
      a.z = DRIVE.car.box.z;
    }
    if (a.g && player) {
      const d = Math.hypot(a.x - player.x, a.z - player.z);
      a.g.gain.setTargetAtTime(Math.min(0.06, 0.06 * (12 / Math.max(12, d))), a.g.context.currentTime, 0.1);
    }
  }
}
function canAct() {
  return !!player && S.mode === 'play' && player.dead <= 0 && !player.inPrison && player.active;
}
/** Get into what is near (F, gamepad Y, the touch car button). */
export function enterVehicle() {
  if (DRIVE.phase !== 'foot' || !canAct()) return false;
  const n = DRIVE.near || findNear();
  if (!n) return false;
  if (n.jack) return jackCar(n.jack);
  if (n.slot) {
    const sl = n.slot;
    const spec = classForSlot(sl.kind, sl.x, sl.z);
    if (!spec || !protos[spec.model]) return false;
    // unlocked: straight in. Locked: it stays shut (the authority refuses it too: rules.ts takeParked)
    if (tierForSlot(sl.kind, sl.x, sl.z) !== 0) {
      say('Locked. Try another car.');
      return true;
    }
    takeSlot(sl, spec);
    return true;
  }
  const car = n.car as Car | undefined;
  if (!car) return false;
  board(car, {});
  return true;
}
/** Get out (F, gamepad Y, the touch exit button). Only at walking pace. */
export function exitVehicle(force = false) {
  const c = DRIVE.car;
  if (!c || DRIVE.phase !== 'drive') return false;
  const v = Math.hypot(c.st.vx, c.st.vz);
  if (!force && v > 4 && !burningCar(c)) {
    say('Slow down to get out');
    return false;
  }
  DRIVE.phase = 'exit';
  DRIVE.t = 0;
  return true;
}
function say(m: string) {
  DRIVE.msg = m;
  DRIVE.msgT = 2;
}
function releaseCombat() {
  input.aim = null;
  GUN_IN.fire = GUN_IN.tap = false;
  GUN_IN.ads = false;
  if (player) {
    player.vx = player.vz = 0;
    player.atk = null;
  }
}
/** Where the player stands after getting out: the driver's side, else the other side, else behind. */
function exitSpot(c: Car) {
  const fx = Math.sin(c.st.yaw),
    fz = Math.cos(c.st.yaw);
  const p = centre(c);
  const side = c.spec.W / 2 + 0.55;
  // the driver sits on the car's left, the +x side of the model (its +S axis in the sim)
  const sx = Math.cos(c.st.yaw),
    sz = -Math.sin(c.st.yaw);
  const tries = [
    [0.35, side],
    [0.35, -side],
    [-(c.spec.L / 2 + 0.6), 0],
    [c.spec.L / 2 + 0.6, 0],
  ];
  for (const [a, b] of tries) {
    const x = p.x + fx * a + sx * b,
      z = p.z + fz * a + sz * b;
    if (!buildingAt(x, z, 0.5) && inDist(x, z, 50) && !inOtherCar(x, z)) return { x, z };
  }
  return { x: p.x + sx * side, z: p.z + sz * side };
}
function inOtherCar(x: number, z: number) {
  let hit = false;
  slotsNear(x, z, 3, (sl) => {
    if (distToBox(x, z, sl.x, sl.z, sl.yaw, sl.L / 2, sl.W / 2) < 0.3) hit = true;
  });
  for (const c of FREE) if (distToBox(x, z, c.box.x, c.box.z, c.box.yaw, c.box.hl, c.box.hw) < 0.3) hit = true;
  return hit;
}
function finishExit(c: Car) {
  const p = exitSpot(c);
  player.x = p.x;
  player.z = p.z;
  player.yaw = c.st.yaw;
  player.vx = player.vz = 0;
  DRIVE.car = null;
  DRIVE.phase = 'foot';
  c.left = S.time;
  lamps(c, false, 0);
  if (c.mats.brake) c.mats.brake.emissiveIntensity = 0;
  if (c.mats.reverse) c.mats.reverse.emissiveIntensity = 0;
  FREE.push(c);
  engine(0, '', 0, false);
  if (DRIVE.send) DRIVE.send({ t: 'veh', on: false });
  // the follow camera picks up where the chase camera was
  cam.yaw = camYaw + Math.PI + look;
  camera.fov = baseFov || camera.fov;
  camera.updateProjectionMatrix();
  // keep a few cars in the street; the oldest far from the player goes
  while (FREE.length > 4) {
    const k = FREE.findIndex((q) => Math.hypot(q.box.x - player.x, q.box.z - player.z) > 40);
    if (k < 0) break;
    disposeCar(FREE.splice(k, 1)[0]);
  }
}

/* ---------------------------------------------------------------- per frame */
const _imp: Impact = { speed: 0, x: 0, z: 0, what: '' };
const _others: Box[] = [];
let hitCd = 0;
let fPrev = false;
/** Called every frame from the main loop, after the fighters have moved. */
export function updDriving(dt: number) {
  if (!proto() && S.mode === 'play') loadCarModel();
  if (S.mode === 'play') initGarages();
  if (DRIVE.msgT > 0) DRIVE.msgT -= dt;
  KEY.car.on = false; // the headlight key light (environment/shadows.ts) follows only a car being driven
  // F / gamepad Y: in or out (City War's own F actions come first)
  const f = !!keys.KeyF;
  const fDown = f && !fPrev;
  fPrev = f;
  const gpY = gamepadPressed(3);
  if (DRIVE.phase === 'foot') {
    DRIVE.near = canAct() ? findNear() : null;
    if ((fDown && !DRIVE.busy()) || gpY) enterVehicle();
  } else if (DRIVE.phase === 'drive' && (fDown || gpY)) exitVehicle();
  // freed cars: they roll to a stop and stay solid; very far ones are removed
  for (let i = FREE.length - 1; i >= 0; i--) {
    const c = FREE[i];
    if (player && Math.hypot(c.box.x - player.x, c.box.z - player.z) > 400) {
      disposeCar(FREE.splice(i, 1)[0]);
      continue;
    }
    if (Math.hypot(c.st.vx, c.st.vz) > 0.02 || Math.abs(c.st.r) > 0.01) {
      simulate(c, { throttle: 0, brake: 0.3, steer: 0, handbrake: true }, dt);
      place(c);
    }
  }
  updShow(dt);
  updBreakin(dt);
  updAlarms();
  applyTaken(dt);
  const c = DRIVE.car;
  if (!c || DRIVE.phase !== 'drive') updVehicleFx(null, dt, false);
  if (!c) return;
  // the driver cannot stay at the wheel if they go down, are taken away, or the round ends
  if (!canAct() && DRIVE.phase !== 'foot') {
    if (DRIVE.phase === 'drive' || DRIVE.phase === 'enter') {
      DRIVE.phase = 'exit';
      DRIVE.t = 1;
    }
  }
  releaseCombat();
  hitCd -= dt;
  if (DRIVE.phase === 'enter') {
    // walk to the driver's door, then in
    DRIVE.t += dt;
    const d = exitSpot(c);
    player.x += (d.x - player.x) * Math.min(1, dt * 10);
    player.z += (d.z - player.z) * Math.min(1, dt * 10);
    player.yaw = Math.atan2(centre(c).x - player.x, centre(c).z - player.z);
    if (DRIVE.t > 0.45) {
      DRIVE.phase = 'drive';
      DRIVE.t = 0;
      camYaw = c.st.yaw;
      look = 0;
      baseFov = camera.fov;
    }
    lamps(c, false, dt);
    return;
  }
  if (DRIVE.phase === 'exit') {
    DRIVE.t += dt;
    const stopped = Math.hypot(c.st.vx, c.st.vz) < 0.5;
    simulate(c, { throttle: 0, brake: 1, steer: 0, handbrake: true }, dt);
    place(c);
    syncPlayer(c);
    if (DRIVE.t > 0.35 && (stopped || DRIVE.t > 1)) finishExit(c);
    return;
  }
  // driving
  readInput(dt);
  if (keys.KeyL && !lPrev) DRIVE.lights = (DRIVE.lights + 1) % 3;
  lPrev = !!keys.KeyL;
  if ((keys.KeyV && !vPrev) || gamepadPressed(11)) cycleCamera();
  vPrev = !!keys.KeyV;
  if ((keys.KeyQ && !qPrev) || gamepadPressed(14)) indicate(1);
  if ((keys.KeyE && !ePrev) || gamepadPressed(15)) indicate(2);
  if (keys.KeyX && !xPrev) indicate(3);
  if (((keys.KeyG && !gPrev) || gamepadPressed(12)) && c.spec.id === 'police') SIG.siren = !SIG.siren;
  qPrev = !!keys.KeyQ;
  ePrev = !!keys.KeyE;
  xPrev = !!keys.KeyX;
  gPrev = !!keys.KeyG;
  // damage (V2): the engine loses power below 60, dies at 0; below 40 the steering loses lock and pulls to one side
  applyCondition(c);
  if (c.cond <= 0 && Math.abs(inp.throttle) > 0.1 && DRIVE.msgT <= 0)
    say('The engine is dead. Get out, or have it towed to a garage.');
  c.st.grip = ENV.rain ? 0.72 : 1;
  const imp = simulate(c, inp, dt);
  place(c);
  syncPlayer(c);
  pushPeople(c);
  lamps(c, inp.brake > 0.1 && c.st.gear > 0 && forwardSpeed(c.st) > 0.3, dt);
  {
    const on = DRIVE.lights === 1 || (DRIVE.lights === 0 && dusk > 0.3);
    const fx = Math.sin(c.st.yaw),
      fz = Math.cos(c.st.yaw),
      p = centre(c),
      ahead = c.spec.L / 2 - 0.15;
    Object.assign(KEY.car, { on, x: p.x + fx * ahead, y: 0.72, z: p.z + fz * ahead, fx, fz });
  }
  engine(c.st.rpm, c.spec.id, inp.throttle, true, c.cond);
  horn(!!keys.KeyH || HORN.on);
  let crashed = false;
  if (imp && imp.speed > 2.5 && hitCd <= 0) {
    hitCd = 0.25;
    S.shake = Math.max(S.shake, Math.min(0.5, imp.speed * 0.03));
    crash(imp.speed);
    crashed = imp.speed > CFG.crashMin;
    // the same sum the authority does (rules.ts vdmg); its answer replaces this estimate
    c.cond = Math.max(0, c.cond - Math.min(CFG.crashMax, Math.max(0, imp.speed - CFG.crashMin) * CFG.crashK));
    if (crashed && DRIVE.send) DRIVE.send({ t: 'vdmg', s: Math.round(imp.speed * 10) / 10 });
    // rammed a police cruiser: the authority decides what that did to it (cops.ts)
    if (crashed && DRIVE.send && imp.what && imp.what.startsWith('u:')) DRIVE.send({ t: 'ram', u: imp.what.slice(2), s: Math.round(imp.speed * 10) / 10 });
    if (crashed) dent(c, imp);
    // UI3: wrecked: smoke, then fire, then it blows (the authority's 'burn' event takes over the clock; without one,
    // the local clock runs it)
    if (crashed && c.cond <= 0 && !burningCar(c)) {
      startBurn(c.st.x, c.st.z, c, 5, c.vid, !DRIVE.send);
      say('It is on fire! Get out before it blows!');
      DRIVE.msgT = 5;
    }
  }
  updVehicleFx(c, dt, crashed);
  watchOffences(c, crashed ? imp : null, dt);
  // a garage: stopped in front of one, in a damaged car
  DRIVE.garage = null;
  if (Math.hypot(c.st.vx, c.st.vz) < 2.5) {
    const g = GARAGES.find((q) => Math.hypot(q.x - player.x, q.z - player.z) < CFG.repairRange);
    if (g)
      DRIVE.garage = {
        name: g.name,
        price: c.cond < 99.5 ? Math.max(CFG.repairMin, Math.ceil((100 - c.cond) * CFG.repairPerPt)) : 0,
      };
  }
  if (keys.KeyR && !rPrev && DRIVE.garage && DRIVE.garage.price) requestRepair();
  rPrev = !!keys.KeyR;
  if (keys.KeyP && !pPrev && DRIVE.garage) requestRespray();
  pPrev = !!keys.KeyP;
}
let qPrev = false,
  ePrev = false,
  xPrev = false,
  gPrev = false,
  rPrev = false,
  pPrev = false;
setHornCtx(sfxCtx);
/* ---------------------------------------------------------------- V4: what the player's own game sees
 * Red lights, hitting someone, driving off after a crash: only this game knows. It reports them to the authority,
 * which can only add heat for them (rules.ts reportOffence), and only when police or a pedestrian were there to see. */
let sigNodes: any[] | null = null;
let inNode: any = null;
const CRASH = { t: -1e9, x: 0, z: 0, stopped: 0, told: false };
function report(k: string) {
  if (DRIVE.send) DRIVE.send({ t: 'offence', k });
}
function watchOffences(c: Car, imp: Impact | null, dt: number) {
  const v = Math.hypot(c.st.vx, c.st.vz);
  // 1. through a red light: entering a signalled intersection on the axis that has a red (yellow still counts as go)
  if (!sigNodes) sigNodes = NODES.filter((n: any) => n.sig && n.inD);
  const p = c.box;
  let at: any = null;
  for (const n of sigNodes)
    if (Math.abs(n.x - p.x) < 14 && Math.abs(n.z - p.z) < 14 && Math.hypot(n.x - p.x, n.z - p.z) < n.maxW / 2) at = n;
  if (at && at !== inNode && v > 4) {
    const axis = Math.abs((c.st.vx * AW.x + c.st.vz * AW.z) / v) > 0.7 ? 0 : 1;
    const ph = sigPhase(simClock);
    // The Strip is a closed course while a race is on: its lights are not enforced there
    if (ph[0] !== axis && !(PED_HOLD.inside && PED_HOLD.inside(p.x, p.z))) {
      report('red');
      say('You ran a red light.');
    }
  }
  inNode = at;
  // 2. a pedestrian hit at speed
  if (v > 6) {
    const fx = Math.sin(c.st.yaw),
      fz = Math.cos(c.st.yaw);
    for (const q of PEDS as any[]) {
      if (q.hid || Math.abs(q.x - p.x) > 4 || Math.abs(q.z - p.z) > 4) continue;
      const dx = q.x - p.x,
        dz = q.z - p.z;
      const a = dx * fx + dz * fz,
        b = dx * fz - dz * fx;
      if (a > c.spec.L / 2 - 0.4 && a < c.spec.L / 2 + 0.9 && Math.abs(b) < c.spec.W / 2 + 0.2 && !q.hitByCar) {
        q.hitByCar = true;
        setTimeout(() => (q.hitByCar = false), 8000);
        report('ped');
        say('You hit someone. People saw that.');
        DANGER.push({ x: p.x, z: p.z, r: 25, until: S.time + 15 });
        break;
      }
    }
  }
  // 3. a crash into another car: the other driver stops; drive off without stopping and it is hit-and-run
  if (imp && imp.what === 'car') {
    let tc: any = null,
      bd = 6;
    for (const o of TRAFFIC as any[]) {
      if (o.gone) continue;
      const d = Math.hypot(o.x - imp.x, o.z - imp.z);
      if (d < bd) ((bd = d), (tc = o));
    }
    if (tc) {
      tc.stopT = 12; // traffic.ts: the other car stops, hazards on, its driver annoyed
      tc.honk = 2;
      CRASH.t = S.time;
      CRASH.x = p.x;
      CRASH.z = p.z;
      CRASH.stopped = 0;
      CRASH.told = false;
      report('crash');
    }
  }
  if (S.time - CRASH.t < 20 && !CRASH.told) {
    if (v < 1) CRASH.stopped += dt;
    if (CRASH.stopped >= 2)
      CRASH.told = true; // stopped at the scene: fine
    else if (Math.hypot(p.x - CRASH.x, p.z - CRASH.z) > 60) {
      CRASH.told = true;
      report('hitrun');
      say('You drove off after a crash.');
    }
  }
}
/** A new colour at a garage (P): the police description on file no longer fits. The authority takes the credits. */
const RESPRAY = [0x141414, 0xeeeeee, 0xb8bcc2, 0x1d2a4a, 0xb01818, 0x1d4d2b, 0x5a3d26, 0x2a5bd7];
export function requestRespray() {
  if (!DRIVE.garage || !DRIVE.car) return;
  if (!DRIVE.send) return say('A respray needs the City War link (solo or online).');
  const c = DRIVE.car;
  const opts = RESPRAY.filter((k) => k !== c.color);
  DRIVE.send({ t: 'respray', color: opts[Math.floor(Math.random() * opts.length)] });
}
/** A car the authority put somewhere for this player (bought, fetched, released from the impound, a job's car):
 * a real car in the street with the authority's id, so getting in is checked against that record. */
export async function placeCar(
  cls: string,
  x: number,
  z: number,
  yaw: number,
  color: number,
  vid: string,
  plate = '',
  look?: Look,
) {
  const sp = CLASSES[cls];
  if (!sp) return null;
  for (const c of FREE) if (c.vid === vid) return c; // already there
  if (DRIVE.car && DRIVE.car.vid === vid) return DRIVE.car;
  await loadCarModel(sp.model);
  const c = makeCar(sp, sp.id, color >= 0 ? color : 0x2a3a5c, x, z, yaw, look);
  c.vid = vid;
  c.plate = plate;
  c.look = look;
  FREE.push(c);
  return c;
}
/** Forget a car the authority removed (sold, broken up, returned): out of it and gone from the street. */
export function dropCar(vid: string) {
  if (DRIVE.car && DRIVE.car.vid === vid) {
    const c = DRIVE.car;
    finishExit(c);
    const i = FREE.indexOf(c);
    if (i >= 0) FREE.splice(i, 1);
    disposeCar(c);
    return;
  }
  const i = FREE.findIndex((q) => q.vid === vid);
  if (i >= 0) disposeCar(FREE.splice(i, 1)[0]);
}
/** Upgrades (V5) change the car's own copy of its class: engine torque +8% a level, tyre grip +5% a level. */
export function applyMods(c: Car, mods: { eng?: number; tyre?: number } | undefined) {
  const base = CLASSES[c.spec.id];
  if (!base) return;
  const e = (mods && mods.eng) || 0,
    t = (mods && mods.tyre) || 0;
  const key = e + ':' + t;
  if ((c as any).modKey === key) return;
  (c as any).modKey = key;
  c.spec = {
    ...base,
    torque: base.torque * (1 + 0.08 * e),
    mu: base.mu * (1 + 0.05 * t),
    vmax: base.vmax * (1 + 0.05 * e),
  };
}
/** Ask the authority for a repair (R, or the touch button at a garage); it checks the place, the car and the credits. */
export function requestRepair() {
  if (!DRIVE.garage || !DRIVE.car) return;
  if (!DRIVE.send) return say('Repairs need the City War link (solo or online).');
  DRIVE.send({ t: 'repair' });
}
/** The authority's answers about the car (citywar.ts): its record, its condition after a crash, a repair. */
export function carResult(c: any, r: any) {
  const car = DRIVE.car;
  if (!car || !r || !r.a) return;
  if (c.t === 'veh' && c.on && typeof r.a.vid === 'string') {
    car.vid = r.a.vid;
    car.plate = r.a.plate || '';
    car.stolen = !!r.a.stolen;
    if (r.a.alarm && !car.alarmUntil) {
      car.alarmUntil = S.time + 25;
      alarmAt(car.box.x, car.box.z, 25);
      say('The alarm is going off! Get moving.');
    } else if (r.a.how === 'jacked') say('You pulled the driver out. People saw that.');
  }
  if (c.t === 'respray' && typeof r.a.color === 'number') {
    car.color = r.a.color;
    if (car.mats.paint && car.spec.id !== 'police') car.mats.paint.color.setHex(r.a.color);
  }
  if (typeof r.a.cond === 'number') {
    const was = car.cond;
    car.cond = Math.max(0, Math.min(100, r.a.cond));
    if (c.t === 'repair' && car.cond >= 100 && was < 100) undent(car);
  }
}
function applyCondition(c: Car) {
  const k = c.cond / 100;
  c.st.engine = c.cond <= 0 ? 0 : k >= 0.6 ? 1 : 0.3 + 0.7 * (k / 0.6);
  c.st.steering = k >= 0.4 ? 1 : 0.72 + 0.28 * (k / 0.4);
  if (k < 0.4 && Math.abs(forwardSpeed(c.st)) > 2) inp.steer = clamp(inp.steer + c.pull * (0.4 - k) * 0.22, -1, 1);
}
/** Visible damage: the body is pushed in where it was hit (a few vertices near the impact, in the car's own frame),
 * and a hard hit breaks the lamp on that corner. Undone by a repair. */
const DENT_R = 0.55;
function dent(c: Car, imp: Impact) {
  const depth = Math.min(0.09, (imp.speed - CFG.crashMin) * 0.006);
  if (depth <= 0.005) return;
  c.root.updateMatrixWorld(true);
  const wp = new T.Vector3(imp.x, 0.55, imp.z);
  c.chassis.traverse((o: any) => {
    if (!o.isMesh || !o.geometry || o.material?.name === 'glass') return;
    const g = o.geometry as T.BufferGeometry;
    const p = g.attributes.position as T.BufferAttribute;
    if (!p || p.count > 120000) return;
    if (!o.userData.orig) {
      o.geometry = g.clone();
      o.userData.orig = (g.attributes.position.array as Float32Array).slice();
      const n0 = g.attributes.normal as T.BufferAttribute | undefined;
      if (n0 && n0.array instanceof Float32Array) o.userData.origN = n0.array.slice();
      if ((o.geometry.attributes.position as any).isInterleavedBufferAttribute) return;
    }
    const pos = o.geometry.attributes.position as T.BufferAttribute;
    if ((pos as any).isInterleavedBufferAttribute || !(pos.array instanceof Float32Array)) return;
    const inv = new T.Matrix4().copy(o.matrixWorld).invert();
    const lp = wp.clone().applyMatrix4(inv);
    // the push goes toward the body's centre (local origin), along the ground
    const sc = o.matrixWorld.getMaxScaleOnAxis() || 1;
    const r = DENT_R / sc,
      d = depth / sc;
    const a = pos.array as Float32Array;
    let moved = false;
    for (let i = 0; i < a.length; i += 3) {
      const dx = a[i] - lp.x,
        dy = a[i + 1] - lp.y,
        dz = a[i + 2] - lp.z;
      const q = dx * dx + dy * dy * 0.5 + dz * dz;
      if (q > r * r) continue;
      const w = 1 - Math.sqrt(q) / r;
      const cx = -a[i],
        cz = -a[i + 2];
      const n = Math.hypot(cx, cz) || 1;
      a[i] += (cx / n) * d * w * w;
      a[i + 2] += (cz / n) * d * w * w;
      a[i + 1] += (Math.random() - 0.5) * d * 0.15 * w;
      moved = true;
    }
    if (moved) {
      pos.needsUpdate = true;
      relight(o);
    }
  });
  // a lamp on the side that was hit goes out
  if (imp.speed > 9) {
    const fx = Math.sin(c.st.yaw),
      fz = Math.cos(c.st.yaw);
    const along = (imp.x - c.box.x) * fx + (imp.z - c.box.z) * fz;
    const lamp = along > 0 ? 'head' : 'tail';
    c.broken = c.broken || {};
    c.broken[lamp] = true;
  }
}
/** New normals for a dented panel. A glTF primitive can share its vertex buffer with others, so vertices this one
 * does not use come out of computeVertexNormals as zero: those keep the model's own normal (a zero normal shades as
 * NaN, and the bloom spreads it over the whole frame). */
function relight(o: any) {
  const g = o.geometry as T.BufferGeometry;
  g.computeVertexNormals();
  const n = g.attributes.normal as T.BufferAttribute,
    n0: Float32Array | undefined = o.userData.origN;
  const a = n.array as Float32Array;
  for (let i = 0; i < a.length; i += 3) {
    if (a[i] * a[i] + a[i + 1] * a[i + 1] + a[i + 2] * a[i + 2] > 0.25) continue;
    if (n0) ((a[i] = n0[i]), (a[i + 1] = n0[i + 1]), (a[i + 2] = n0[i + 2]));
    else ((a[i] = 0), (a[i + 1] = 1), (a[i + 2] = 0));
  }
  n.needsUpdate = true;
}
function undent(c: Car) {
  c.chassis.traverse((o: any) => {
    if (!o.isMesh || !o.userData.orig) return;
    const g = o.geometry as T.BufferGeometry;
    const pos = g.attributes.position as T.BufferAttribute;
    (pos.array as Float32Array).set(o.userData.orig);
    pos.needsUpdate = true;
    // the model's own normals back, exactly (recomputing them would also lose its hard edges)
    const n = g.attributes.normal as T.BufferAttribute | undefined;
    if (n && o.userData.origN) {
      (n.array as Float32Array).set(o.userData.origN);
      n.needsUpdate = true;
    } else relight(o);
  });
  c.broken = {};
}
let lPrev = false,
  vPrev = false;
export const HORN = { on: false };
export function cycleCamera() {
  DRIVE.camMode = (DRIVE.camMode + 1) % 3;
}
export function toggleLights() {
  DRIVE.lights = (DRIVE.lights + 1) % 3;
}
function syncPlayer(c: Car) {
  // the driver goes where the car goes (the server checks the speed against the vehicle's, rules.ts veh)
  const p = centre(c);
  player.x = p.x;
  player.z = p.z;
  player.yaw = c.st.yaw;
  player.vx = c.st.vx;
  player.vz = c.st.vz;
  player.y = 0;
  player.vy = 0;
}
/** Run the physics for dt, with collisions after every fixed step and the district's edge as a wall. */
function simulate(c: Car, i: Input, dt: number) {
  _others.length = 0;
  for (const o of FREE) if (o !== c) _others.push(o.box);
  if (DRIVE.car && DRIVE.car !== c) _others.push(DRIVE.car.box);
  for (const b of EXTRA) _others.push(b);
  let worst: Impact | null = null;
  const off = c.spec.axleF - c.spec.cgFront;
  advance(c.spec, c.st, i, dt, c.acc, () => {
    const h = collide(c.spec, c.st, -off, _others, _imp);
    if (h && (!worst || h.speed > worst.speed)) worst = { ...h };
  });
  // off the map (the river, the district's edge): back to the last good spot, stopped
  if (!inDist(c.st.x, c.st.z, 40) || !onLand(c.st.x, c.st.z)) {
    c.st.x = c.good.x;
    c.st.z = c.good.z;
    c.st.vx *= -0.2;
    c.st.vz *= -0.2;
    c.st.r = 0;
  } else {
    c.good.x = c.st.x;
    c.good.z = c.st.z;
    c.good.yaw = c.st.yaw;
  }
  return worst as Impact | null;
}
/** People in the way are shoved aside (running them over comes with the pursuit work, V4). */
function pushPeople(c: Car) {
  const v = Math.hypot(c.st.vx, c.st.vz);
  const fx = Math.sin(c.st.yaw),
    fz = Math.cos(c.st.yaw);
  const hl = c.spec.L / 2 + 0.4,
    hw = c.spec.W / 2 + 0.4;
  const shove = (p: any) => {
    const dx = p.x - c.box.x,
      dz = p.z - c.box.z;
    const a = dx * fx + dz * fz,
      b = dx * fz - dz * fx;
    if (Math.abs(a) >= hl || Math.abs(b) >= hw) return;
    const nb = (b >= 0 ? 1 : -1) * hw;
    p.x = c.box.x + fx * a + fz * nb;
    p.z = c.box.z + fz * a - fx * nb;
    if (v > 3 && p.fleeT !== undefined && !(p.deadT > 0)) {
      p.fleeT = 5;
      p.free = true;
      p.fx = c.box.x;
      p.fz = c.box.z;
    }
  };
  for (const p of PEDS as any[]) if (!p.hid && Math.abs(p.x - c.box.x) < 6 && Math.abs(p.z - c.box.z) < 6) shove(p);
  for (const g of FIGHTERS as any[])
    if (g !== player && g.type !== 'remote' && Math.abs(g.x - c.box.x) < 6 && Math.abs(g.z - c.box.z) < 6) shove(g);
}
// fighters and passers-by are kept out of cars left in the street, like parked ones
PUSHERS.push((f: { x: number; z: number }, r: number) => {
  for (const c of FREE) {
    const b = c.box;
    if (Math.abs(f.x - b.x) > 5 || Math.abs(f.z - b.z) > 5) continue;
    const fx = Math.sin(b.yaw),
      fz = Math.cos(b.yaw);
    const dx = f.x - b.x,
      dz = f.z - b.z;
    const a = dx * fx + dz * fz,
      s = dx * fz - dz * fx;
    const ha = b.hl + r,
      hb = b.hw + r;
    if (Math.abs(a) >= ha || Math.abs(s) >= hb) continue;
    if (ha - Math.abs(a) < hb - Math.abs(s)) {
      const na = Math.sign(a || 1) * ha;
      f.x = b.x + fx * na + fz * s;
      f.z = b.z + fz * na - fx * s;
    } else {
      const ns = Math.sign(s || 1) * hb;
      f.x = b.x + fx * a + fz * ns;
      f.z = b.z + fz * a - fx * ns;
    }
  }
});

/* ---------------------------------------------------------------- camera */
let camYaw = 0,
  look = 0,
  lookIdle = 0,
  lastCamYaw = 0,
  baseFov = 0;
const _tgt = new T.Vector3();
/** The chase camera (and the driver's-eye view): called by camera.ts while driving. */
export function driveCamera(dt: number) {
  const c = DRIVE.car!;
  if (camera.view && camera.view.enabled) camera.clearViewOffset();
  const s = c.st;
  const v = Math.hypot(s.vx, s.vz);
  // the camera swings round behind the direction of travel (into a slide, toward where the car is going)
  let head = s.yaw;
  if (v > 4 && forwardSpeed(s) > 0) {
    const vh = Math.atan2(s.vx, s.vz);
    let d = vh - s.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    head += d * 0.35;
  }
  let dy = head - camYaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  camYaw += dy * Math.min(1, dt * (2.5 + v * 0.08));
  // look around by dragging (mouse or the right of the screen): eases back behind the car after a moment
  const moved = cam.yaw - lastCamYaw;
  if (Math.abs(moved) > 1e-4) {
    look += moved;
    lookIdle = 0;
  } else if ((lookIdle += dt) > 1.4) look *= Math.pow(0.08, dt);
  lastCamYaw = cam.yaw;
  const yaw = camYaw + look;
  const p = centre(c);
  if (!baseFov) baseFov = camera.fov;
  if (DRIVE.camMode === 2) {
    // driver's eye: in the seat, looking out of the windshield
    const fx = Math.sin(s.yaw),
      fz = Math.cos(s.yaw);
    const sx = Math.cos(s.yaw),
      sz = -Math.sin(s.yaw);
    camera.position.set(p.x + fx * -0.25 + sx * 0.37, 1.18, p.z + fz * -0.25 + sz * 0.37);
    _tgt.set(camera.position.x + Math.sin(yaw) * 10, 1.0, camera.position.z + Math.cos(yaw) * 10);
    camera.lookAt(_tgt);
  } else {
    const far = DRIVE.camMode === 1;
    let dist = (far ? 9.2 : 6.4) + Math.min(1.6, v * 0.03);
    const h = far ? 3.0 : 2.05;
    for (let k = 0; k < 10; k++) {
      const x = p.x - Math.sin(yaw) * dist,
        z = p.z - Math.cos(yaw) * dist;
      if (!buildingAt(x, z, h)) break;
      dist -= 0.6;
      if (dist < 2.5) break;
    }
    camera.position.set(
      p.x - Math.sin(yaw) * dist,
      h + (S.shake > 0 ? (Math.random() - 0.5) * S.shake : 0),
      p.z - Math.cos(yaw) * dist,
    );
    _tgt.set(p.x + Math.sin(yaw) * 3, 0.95, p.z + Math.cos(yaw) * 3);
    camera.lookAt(_tgt);
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 1.6);
  }
  const fov = baseFov + Math.min(9, v * 0.16);
  if (Math.abs(camera.fov - fov) > 0.05) {
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();
  }
}
/** The authority refused a move: put the car (and its driver) back where it has them, stopped. */
export function snapCar(x: number, z: number) {
  const c = DRIVE.car;
  if (!c) return;
  const off = c.spec.axleF - c.spec.cgFront;
  c.st.x = x + Math.sin(c.st.yaw) * off;
  c.st.z = z + Math.cos(c.st.yaw) * off;
  c.st.vx = c.st.vz = c.st.r = 0;
  c.good.x = c.st.x;
  c.good.z = c.st.z;
  place(c);
  syncPlayer(c);
}
export function driving() {
  return !!DRIVE.car && (DRIVE.phase === 'drive' || DRIVE.phase === 'exit' || DRIVE.phase === 'enter');
}

/* ---------------------------------------------------------------- sound (synthesized, WebAudio) */
let eng: null | { o1: OscillatorNode; o2: OscillatorNode; g: GainNode; lp: BiquadFilterNode } = null;
/** Cylinders per class: the firing frequency (rpm / 60 x cylinders / 2) gives each its own note. */
const CYL: Record<string, number> = { compact: 4, sedan: 4, taxi: 4, suv: 6, van: 6, sports: 6, police: 6, muscle: 8 };
function engine(rpm: number, cls: string, thr: number, on: boolean, cond = 100) {
  const ctx = on ? sfxCtx() : null;
  if (!on) {
    if (eng) {
      const t = eng.g.context.currentTime;
      eng.g.gain.setTargetAtTime(0, t, 0.08);
    }
    return;
  }
  if (!ctx) return;
  if (!eng) {
    const o1 = ctx.createOscillator(),
      o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'square';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2;
    const g = ctx.createGain();
    g.gain.value = 0;
    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    o1.connect(lp);
    o2.connect(mix).connect(lp);
    lp.connect(g).connect(gameAudioOutput(ctx));
    o1.start();
    o2.start();
    eng = { o1, o2, g, lp };
  }
  const t = ctx.currentTime;
  const cyl = CYL[cls] || 4;
  const f = (rpm / 60) * (cyl / 2);
  const load = Math.min(1, rpm / 7000);
  eng.o1.frequency.setTargetAtTime(f, t, 0.05);
  // a V8 has a deeper sub-harmonic burble; small engines a thinner one
  eng.o2.frequency.setTargetAtTime(f * (cyl >= 8 ? 0.25 : 0.5), t, 0.05);
  eng.lp.frequency.setTargetAtTime((cyl >= 8 ? 260 : 380) + thr * 1400 + load * 900, t, 0.06);
  // a damaged engine misfires: the level drops out now and then
  const miss = cond <= 0 ? 0 : cond < 30 && Math.random() < 0.18 ? 0.25 : 1;
  eng.g.gain.setTargetAtTime(
    (cond <= 0 ? 0 : 0.035 + thr * 0.05) * miss * (cyl >= 8 ? 1.25 : 1),
    t,
    cond < 30 ? 0.02 : 0.08,
  );
}
let hornNode: null | { g: GainNode } = null;
function horn(on: boolean) {
  if (!on && !hornNode) return;
  const ctx = sfxCtx();
  if (!ctx) return;
  if (!hornNode) {
    const g = ctx.createGain();
    g.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    for (const fr of [415, 494]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = fr;
      o.connect(lp);
      o.start();
    }
    lp.connect(g).connect(gameAudioOutput(ctx));
    hornNode = { g };
  }
  hornNode.g.gain.setTargetAtTime(on ? 0.06 : 0, ctx.currentTime, 0.015);
}
function crash(speed: number) {
  const ctx = sfxCtx();
  if (!ctx) return;
  const t = ctx.currentTime;
  const len = 0.35;
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 3);
  const s = ctx.createBufferSource();
  s.buffer = buf;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900 + speed * 120;
  const g = ctx.createGain();
  g.gain.setValueAtTime(Math.min(0.5, 0.06 + speed * 0.025), t);
  s.connect(lp).connect(g).connect(gameAudioOutput(ctx));
  s.start(t);
}
/** For checks in the browser (window.__fl.DRIVE). */
export const DRIVE_DEBUG = {
  FREE,
  VIN,
  inp,
  snap: snapCar,
  /** body damage and its repair, as a crash and a garage do them */
  dent,
  undent,
  /** the nearest parked sedan or taxi within r of (x, z); with open, the nearest unlocked one */
  slot(x: number, z: number, r = 80, open = false) {
    let best: Slot | null = null,
      bd = 1e9;
    slotsNear(x, z, r, (s) => {
      const d = Math.hypot(s.x - x, s.z - z);
      if (classForSlot(s.kind, s.x, s.z) && (!open || tierForSlot(s.kind, s.x, s.z) === 0) && d < bd) {
        bd = d;
        best = s;
      }
    });
    return best;
  },
  get model() {
    return !!proto();
  },
  protos,
  classForSlot,
  SHOW,
  BRK,
  /** put a car of a class in the street at (x, z) facing yaw (for checks; it is a normal car left in the street) */
  spawn(id: string, x: number, z: number, yaw: number, color = 0x2a3a5c) {
    const sp = CLASSES[id];
    if (!sp || !protos[sp.model]) return null;
    const c = makeCar(sp, sp.id, color, x, z, yaw);
    FREE.push(c);
    return c;
  },
  /** load every class (for checks) */
  loadAll: () => Promise.all(Object.values(CLASSES).map((c) => loadCarModel(c.model))),
};
