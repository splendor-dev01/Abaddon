// Driving in the game (docs/vehicles/VEHICLE_SYSTEM_DESIGN.md, stage V1): get into a parked sedan or taxi, drive it
// with the physics in sim.ts (keyboard, gamepad or the touch controls in ui/controls.ts), crash into the city
// (collide.ts), and get out again; the car then stays where it was left, solid and enterable.
//
// The model is public/assets/vehicles/sedan.glb (tools/vehicles/build_car.py): body, glass, interior, steering wheel,
// four steering/spinning wheels, lamp materials. One clone per car in the street, its own paint and lamps.
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { camera, scene } from '../core/renderer';
import { S, cam, input, player } from '../core/state';
import { clamp, isTouch } from '../core/util';
import { ENV, envHooks } from '../environment/env';
import { keys } from '../combat/player';
import { GUN_IN } from '../combat/gunInput';
import { FIGHTERS } from '../combat/fighters';
import { PEDS } from '../crowds/peds';
import { PUSHERS, buildingAt } from '../world/collision';
import { AO_MAT, Slot, aoGeometry, hideSlot, slotsNear } from '../world/parked';
import { inDist } from '../data/nyc';
import { onLand } from '../world/land';
import { sfxCtx } from '../combat/guns';
import { Input, VehicleState, advance, forwardSpeed, newState } from './sim';
import { Box, Impact, collide } from './collide';
import { DRIVABLE, DriveSpec } from './specs';
import { KEY, LAYER } from '../environment/shadows';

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
};

/** Driving state for the rest of the game (controls, HUD, City War, camera). */
export const DRIVE = {
  phase: 'foot' as 'foot' | 'enter' | 'drive' | 'exit',
  seat: 'driver' as 'driver' | 'passenger',
  car: null as Car | null,
  t: 0,
  /** What the player could get into right now (shown as a prompt / touch button). */
  near: null as null | { label: string; slot?: Slot; car?: Car },
  camMode: 0,
  lights: 0, // 0 automatic, 1 on, 2 off
  msg: '',
  msgT: 0,
  /** City War sets these: send a command to the authority, and whether its own F action takes precedence. */
  send: null as null | ((c: any) => void),
  busy: () => false,
};
/** Touch input for driving (ui/controls.ts writes it). */
export const VIN = { throttle: 0, brake: 0, steer: 0, handbrake: false, active: false };
/** Cars left in the street after the player got out. */
export const FREE: Car[] = [];

/* ---------------------------------------------------------------- model */
let proto: T.Object3D | null = null;
let loading: Promise<T.Object3D> | null = null;
export function loadCarModel() {
  if (!loading) {
    const l = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loading = l.loadAsync(import.meta.env.BASE_URL + 'assets/vehicles/sedan.glb').then((g) => (proto = g.scene));
    loading.catch((e) => console.warn('vehicle model', e));
  }
  return loading;
}
const LAMPS = ['head', 'tail', 'brake', 'reverse', 'ind_L', 'ind_R'];
function makeCar(spec: DriveSpec, kind: string, color: number, x: number, z: number, yaw: number): Car {
  const root = new T.Group();
  root.name = 'car:' + kind;
  const m = proto!.clone(true);
  const chassis = new T.Group();
  // the body, glass, interior and steering wheel lean and pitch on the springs; the wheels stay on the road
  const keep: T.Object3D[] = [];
  const sedan = m.getObjectByName('sedan') || m;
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
        if (c.name === 'paint') c.color.setHex(color);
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
    wheels.push({ node, spin, front, sign: left ? 1 : -1, idx: (front ? 0 : 2) + (left ? 1 : 0), base: node.quaternion.clone() });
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
  };
  place(car);
  return car;
}
function disposeCar(c: Car) {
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
function place(c: Car) {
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
  if (M.head) M.head.emissiveIntensity = on ? 3.2 : 0.35; // daytime running glow
  if (M.tail) M.tail.emissiveIntensity = on ? 1.4 : 0;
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
  if (!player || !proto) return null;
  let best: any = null,
    bd = REACH;
  for (const c of FREE) {
    const d = distToBox(player.x, player.z, c.box.x, c.box.z, c.box.yaw, c.box.hl, c.box.hw);
    if (d < bd) {
      bd = d;
      best = { label: c.kind === 'taxi' ? 'Get in the taxi' : 'Get in the sedan', car: c };
    }
  }
  slotsNear(player.x, player.z, 4, (sl) => {
    if (!DRIVABLE[sl.kind]) return;
    const d = distToBox(player.x, player.z, sl.x, sl.z, sl.yaw, sl.L / 2, sl.W / 2);
    if (d < bd) {
      bd = d;
      best = { label: sl.kind === 'taxi' ? 'Get in the taxi' : 'Get in the sedan', slot: sl };
    }
  });
  return best;
}
function canAct() {
  return !!player && S.mode === 'play' && player.dead <= 0 && !player.inPrison && player.active;
}
/** Get into what is near (F, gamepad Y, the touch car button). */
export function enterVehicle() {
  if (DRIVE.phase !== 'foot' || !canAct()) return false;
  const n = DRIVE.near || findNear();
  if (!n) return false;
  let car = n.car as Car | undefined;
  if (!car && n.slot) {
    const sl = n.slot;
    const spec = DRIVABLE[sl.kind];
    car = makeCar(spec, sl.kind, sl.color, sl.x, sl.z, sl.yaw);
    hideSlot(sl, true);
  }
  if (!car) return false;
  const i = FREE.indexOf(car);
  if (i >= 0) FREE.splice(i, 1);
  DRIVE.car = car;
  DRIVE.phase = 'enter';
  DRIVE.t = 0;
  DRIVE.near = null;
  releaseCombat();
  if (DRIVE.send) DRIVE.send({ t: 'veh', on: true, kind: car.kind });
  return true;
}
/** Get out (F, gamepad Y, the touch exit button). Only at walking pace. */
export function exitVehicle(force = false) {
  const c = DRIVE.car;
  if (!c || DRIVE.phase !== 'drive') return false;
  const v = Math.hypot(c.st.vx, c.st.vz);
  if (!force && v > 4) {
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
  engine(0, 0, false);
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
  if (!proto && S.mode === 'play') loadCarModel();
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
  const c = DRIVE.car;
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
  engine(c.st.rpm / c.spec.redline, inp.throttle, true);
  horn(!!keys.KeyH || HORN.on);
  if (imp && imp.speed > 2.5 && hitCd <= 0) {
    hitCd = 0.25;
    S.shake = Math.max(S.shake, Math.min(0.5, imp.speed * 0.03));
    crash(imp.speed);
  }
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
  for (const g of FIGHTERS as any[]) if (g !== player && g.type !== 'remote' && Math.abs(g.x - c.box.x) < 6 && Math.abs(g.z - c.box.z) < 6) shove(g);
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
    camera.position.set(p.x - Math.sin(yaw) * dist, h + (S.shake > 0 ? (Math.random() - 0.5) * S.shake : 0), p.z - Math.cos(yaw) * dist);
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
function engine(load: number, thr: number, on: boolean) {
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
    lp.connect(g).connect(ctx.destination);
    o1.start();
    o2.start();
    eng = { o1, o2, g, lp };
  }
  const t = ctx.currentTime;
  // four-cylinder firing frequency: rpm / 60 * 2
  const f = 28 + load * 190;
  eng.o1.frequency.setTargetAtTime(f, t, 0.05);
  eng.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
  eng.lp.frequency.setTargetAtTime(380 + thr * 1400 + load * 900, t, 0.06);
  eng.g.gain.setTargetAtTime(0.035 + thr * 0.05, t, 0.08);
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
    lp.connect(g).connect(ctx.destination);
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
  s.connect(lp).connect(g).connect(ctx.destination);
  s.start(t);
}
/** For checks in the browser (window.__fl.DRIVE). */
export const DRIVE_DEBUG = {
  FREE,
  VIN,
  inp,
  snap: snapCar,
  /** the nearest parked sedan or taxi within r of (x, z) */
  slot(x: number, z: number, r = 80) {
    let best: Slot | null = null,
      bd = 1e9;
    slotsNear(x, z, r, (s) => {
      const d = Math.hypot(s.x - x, s.z - z);
      if (DRIVABLE[s.kind] && d < bd) {
        bd = d;
        best = s;
      }
    });
    return best;
  },
  get model() {
    return !!proto;
  },
};
