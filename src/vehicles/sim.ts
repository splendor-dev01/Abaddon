// Vehicle dynamics for ABADDON (docs/vehicles/VEHICLE_SYSTEM_DESIGN.md §3). Pure TypeScript: no three.js, no DOM,
// so the same model can run in the browser and on the server.
//
// The world is flat (y = 0) with extruded building footprints, so a car is a planar rigid body (position, heading,
// velocity, yaw rate) on four tyres. Each tyre's load comes from the static weight plus longitudinal and lateral
// load transfer; its side force grows with slip angle and saturates at mu * load; a friction circle shares the grip
// between side force and drive/brake force. That one rule makes the handling: a spinning or locked wheel loses its
// side grip (power oversteer, handbrake turns), a front-heavy car pushes wide when it runs out of front grip, a heavy
// SUV leans and takes longer to stop. Pitch and roll are spring-damper states driven by the accelerations (they feed
// the drawn body and the load transfer). Stepped at a fixed 120 Hz whatever the frame rate.
//
// Axes: heading yaw psi; forward F = (sin psi, cos psi) in world x/z, side S = (cos psi, -sin psi) (the car's +x).
// A positive yaw rate turns F toward S. Steering input +1 turns toward S.

export type Drive = 'fwd' | 'rwd' | 'awd';
export type VehicleSpec = {
  id: string;
  name: string;
  cls: string;
  mass: number; // kg
  L: number; // body length (m)
  W: number; // body width (m)
  H: number; // roof height (m)
  wheelbase: number;
  track: number;
  cgFront: number; // centre of mass to front axle (m)
  cgH: number; // centre of mass height (m)
  wheelR: number; // tyre radius (m)
  drive: Drive;
  torque: number; // peak engine torque (N m)
  peakRpm: number;
  redline: number;
  idle: number;
  gears: number[];
  final: number;
  reverse: number;
  mu: number; // peak tyre friction
  muSlide: number; // sliding friction as a share of the peak
  stiff: number; // cornering stiffness per unit load (1/rad)
  brake: number; // full braking as a share of g
  brakeFront: number; // share of braking on the front axle
  maxSteer: number; // rad
  steerRate: number; // rad/s at the wheels
  dragK: number; // 0.5 rho Cd A
  roll: number; // rolling resistance coefficient
  rollK: number; // body roll per m/s^2 lateral (rad)
  pitchK: number; // body pitch per m/s^2 longitudinal (rad)
  ride: number; // suspension natural frequency (Hz)
  /** Top speed used by the server's plausibility check (m/s), with margin. */
  vmax: number;
};

export type Input = { throttle: number; brake: number; steer: number; handbrake: boolean };

export type VehicleState = {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  r: number; // yaw rate (rad/s)
  steer: number; // road-wheel angle (rad)
  gear: number; // 1.., or -1 reverse
  rpm: number;
  pitch: number;
  roll: number;
  pv: number; // pitch rate
  rv: number; // roll rate
  ax: number; // last longitudinal acceleration (m/s^2)
  ay: number; // last lateral acceleration
  spin: number[]; // wheel angle (rad) FL FR RL RR, for drawing
  slip: number[]; // 0..1 how much each tyre is sliding (smoke, skid marks, sound)
  load: number[]; // normal load per wheel (N)
  shiftT: number; // time left in a gear change (no drive)
  odo: number; // metres driven
  /** Grip multiplier for the surface (rain, damage); 1 = dry asphalt. */
  grip: number;
  /** Engine and handling health 0..1 (damage), applied to torque and steering. */
  engine: number;
  steering: number;
};

export const G = 9.81;
export const STEP = 1 / 120;

export function newState(spec: VehicleSpec, x: number, z: number, yaw: number): VehicleState {
  return {
    x,
    z,
    yaw,
    vx: 0,
    vz: 0,
    r: 0,
    steer: 0,
    gear: 1,
    rpm: spec.idle,
    pitch: 0,
    roll: 0,
    pv: 0,
    rv: 0,
    ax: 0,
    ay: 0,
    spin: [0, 0, 0, 0],
    slip: [0, 0, 0, 0],
    load: [0, 0, 0, 0],
    shiftT: 0,
    odo: 0,
    grip: 1,
    engine: 1,
    steering: 1,
  };
}

/** Forward speed (m/s, negative when reversing). */
export function forwardSpeed(s: VehicleState) {
  return s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
}
export function sideSpeed(s: VehicleState) {
  return s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);
}

/** Engine torque at rpm: a broad curve that peaks at peakRpm and falls towards the redline. */
function engineTorque(spec: VehicleSpec, rpm: number) {
  const x = rpm / spec.peakRpm;
  const t = x < 1 ? 0.62 + 0.38 * Math.sin((x * Math.PI) / 2) : 1 - 0.55 * ((rpm - spec.peakRpm) / Math.max(1, spec.redline - spec.peakRpm)) ** 2;
  return spec.torque * Math.max(0, t);
}

const WHEEL = [
  [-1, 1], // FL: side -1 (left of the car), front
  [1, 1], // FR
  [-1, -1], // RL
  [1, -1], // RR
];

/** Advance one fixed step. */
export function step(spec: VehicleSpec, s: VehicleState, inp: Input, dt = STEP) {
  const sy = Math.sin(s.yaw),
    cy = Math.cos(s.yaw);
  let u = s.vx * sy + s.vz * cy; // forward
  let w = s.vx * cy - s.vz * sy; // sideways (+S)
  const speed = Math.hypot(u, w);
  const a = spec.cgFront,
    b = spec.wheelbase - spec.cgFront,
    L = spec.wheelbase,
    m = spec.mass;
  const Iz = (m * (spec.L * spec.L + spec.W * spec.W)) / 12;

  // ---- steering: slower and less lock at speed (what a driver does with a real wheel), rate limited
  const lockAtSpeed = spec.maxSteer / (1 + (speed / 22) ** 2 * 1.6);
  const target = Math.max(-1, Math.min(1, inp.steer)) * lockAtSpeed * s.steering;
  const ds = target - s.steer;
  const maxD = spec.steerRate * dt;
  s.steer += Math.max(-maxD, Math.min(maxD, ds));

  // ---- gearbox: automatic; reverse when stopped and braking
  const throttleIn = Math.max(0, Math.min(1, inp.throttle));
  const brakeIn = Math.max(0, Math.min(1, inp.brake));
  let throttle = throttleIn,
    brake = brakeIn;
  if (s.gear > 0 && brakeIn > 0.1 && throttleIn < 0.05 && u < 0.6) s.gear = -1;
  else if (s.gear < 0 && throttleIn > 0.1 && u > -0.6) s.gear = 1;
  if (s.gear < 0) {
    // in reverse the brake pedal drives backwards and the throttle brakes
    throttle = brakeIn;
    brake = throttleIn;
  }
  const ratio = s.gear < 0 ? spec.reverse : spec.gears[s.gear - 1];
  const wheelRpm = (Math.abs(u) / spec.wheelR) * (60 / (2 * Math.PI));
  let rpm = Math.max(spec.idle, wheelRpm * ratio * spec.final);
  if (s.shiftT > 0) s.shiftT -= dt;
  else if (s.gear > 0) {
    if (rpm > spec.redline * 0.92 && s.gear < spec.gears.length) {
      s.gear++;
      s.shiftT = 0.18;
    } else if (s.gear > 1 && rpm < spec.peakRpm * 0.45) {
      s.gear--;
      s.shiftT = 0.12;
    }
  }
  // with the wheels spinning the engine revs past road speed
  rpm = Math.min(spec.redline, rpm);
  const engineForce =
    s.shiftT > 0 || rpm >= spec.redline ? 0 : (engineTorque(spec, rpm) * ratio * spec.final * 0.88 * throttle * s.engine) / spec.wheelR;

  // ---- loads (static + transfer from last step's accelerations)
  const h = spec.cgH;
  const fzF = (m * G * b) / L - (m * s.ax * h) / L;
  const fzR = (m * G * a) / L + (m * s.ax * h) / L;
  const latT = (m * s.ay * h) / spec.track; // total lateral transfer, shared front/rear by axle load
  const shF = b / L;
  // cornering toward +S (ay > 0) leans the car onto its outside wheels, the -S side (wheels 0 and 2)
  const loads = [
    fzF / 2 + latT * shF * 0.5,
    fzF / 2 - latT * shF * 0.5,
    fzR / 2 + latT * (1 - shF) * 0.5,
    fzR / 2 - latT * (1 - shF) * 0.5,
  ].map((v) => Math.max(0, v));

  // ---- drive and brake force per wheel (along the wheel)
  const dir = s.gear < 0 ? -1 : 1;
  const driven = spec.drive === 'fwd' ? [1, 1, 0, 0] : spec.drive === 'rwd' ? [0, 0, 1, 1] : [0.8, 0.8, 1.2, 1.2];
  const nDriven = driven.reduce((p, q) => p + q, 0);
  const brakeTotal = brake * spec.brake * m * G;
  let Ff = 0,
    Fs = 0,
    tau = 0;
  const muBase = spec.mu * s.grip;
  for (let i = 0; i < 4; i++) {
    const sx = (WHEEL[i][0] * spec.track) / 2;
    const fz = WHEEL[i][1] > 0 ? a : -b;
    const front = WHEEL[i][1] > 0;
    const delta = front ? s.steer : 0;
    const cd = Math.cos(delta),
      sd = Math.sin(delta);
    // velocity of the contact patch in the car frame, then in the wheel frame
    const uw = u - s.r * sx,
      ww = w + s.r * fz;
    const ul = uw * cd + ww * sd,
      wl = -uw * sd + ww * cd;
    const Fz = loads[i];
    const muMax = muBase * Fz;
    // longitudinal: drive, brakes, handbrake, rolling resistance
    let fx = (engineForce * driven[i]) / nDriven * dir;
    const brk = (brakeTotal * (front ? spec.brakeFront : 1 - spec.brakeFront)) / 2;
    const locked = !front && inp.handbrake;
    const sgn = Math.abs(ul) > 0.05 ? Math.sign(ul) : 0;
    if (brk > 0) fx -= sgn * Math.min(brk, Math.abs(ul) * m * 4); // a stopped car does not roll backwards on brakes
    fx -= sgn * spec.roll * Fz;
    let slide = 0;
    let latCap: number;
    if (locked && Math.abs(ul) > 0.3) {
      // the locked rear wheel skids: kinetic friction against the direction of travel, little side grip left
      fx = -sgn * muMax * spec.muSlide;
      latCap = muMax * 0.35;
      slide = 1;
    } else if (Math.abs(fx) > muMax) {
      // wheelspin or lock-up: the tyre is at its limit along its length and has little side grip left
      slide = Math.min(1, (Math.abs(fx) - muMax) / (muMax * 0.5 + 1));
      fx = Math.sign(fx) * muMax * (1 - 0.15 * slide);
      latCap = muMax * (0.5 - 0.25 * slide);
    } else {
      latCap = Math.sqrt(Math.max(0, muMax * muMax - fx * fx));
    }
    // lateral: linear in slip angle, saturating at the grip left (sliding friction past the peak)
    const alpha = Math.atan2(wl, Math.max(Math.abs(ul), 1.2));
    let fy = -spec.stiff * Fz * alpha;
    if (Math.abs(fy) > latCap) {
      const over = Math.abs(fy) / Math.max(latCap, 1) - 1;
      slide = Math.max(slide, Math.min(1, over * 0.6));
      fy = Math.sign(fy) * latCap * (1 - (1 - spec.muSlide) * Math.min(1, over));
    }
    // at a crawl, side forces simply cancel the sideways creep (no slip-angle jitter when parking)
    if (Math.abs(ul) < 1.2) fy = Math.max(-latCap, Math.min(latCap, fy - wl * (Fz / G) * 6 * (1 - Math.abs(ul) / 1.2)));
    // wheel frame -> car frame
    const fF = fx * cd - fy * sd,
      fS = fx * sd + fy * cd;
    Ff += fF;
    Fs += fS;
    tau += fz * fS - sx * fF;
    s.slip[i] = slide;
    s.load[i] = Fz;
    // drawn wheel rotation: road speed, or faster when spinning
    const roll = ul / spec.wheelR + (slide > 0 && driven[i] && !locked ? dir * slide * 40 : 0);
    s.spin[i] = (s.spin[i] + (locked ? 0 : roll) * dt) % (Math.PI * 2);
  }
  // aerodynamic drag
  Ff -= spec.dragK * u * speed;
  Fs -= spec.dragK * w * speed;

  // ---- integrate (car frame accelerations, then world velocity)
  const axl = Ff / m,
    ayl = Fs / m;
  s.vx += (axl * sy + ayl * cy) * dt;
  s.vz += (axl * cy - ayl * sy) * dt;
  s.r += (tau / Iz) * dt;
  // low speed: blend towards the rolling (kinematic) yaw rate, so the car turns on the spot as a car does
  u = s.vx * sy + s.vz * cy;
  w = s.vx * cy - s.vz * sy;
  const kin = (u * Math.tan(s.steer)) / L;
  const blend = Math.max(0, 1 - Math.abs(u) / 4);
  s.r += (kin - s.r) * Math.min(1, blend * dt * 20);
  if (Math.abs(u) < 0.05 && throttle < 0.01) s.r *= 0.9;
  s.yaw += s.r * dt;
  s.x += s.vx * dt;
  s.z += s.vz * dt;
  s.odo += Math.hypot(s.vx, s.vz) * dt;
  // felt accelerations (car frame), smoothed: they drive load transfer and the drawn pitch and roll
  const k = Math.min(1, dt * 12);
  s.ax += (axl - s.ax) * k;
  s.ay += (ayl - s.ay) * k; // the tyres' side force is the whole lateral (centripetal) acceleration
  s.rpm += (rpm + (throttle > 0.1 && s.slip.some((v) => v > 0.3) ? 1500 : 0) - s.rpm) * Math.min(1, dt * 10);
  // pitch and roll: springs with damping at the ride frequency
  const wn = 2 * Math.PI * spec.ride,
    z = 0.55;
  const pt = -s.ax * spec.pitchK,
    rt = s.ay * spec.rollK;
  s.pv += (wn * wn * (pt - s.pitch) - 2 * z * wn * s.pv) * dt;
  s.rv += (wn * wn * (rt - s.roll) - 2 * z * wn * s.rv) * dt;
  s.pitch += s.pv * dt;
  s.roll += s.rv * dt;
}

/**
 * Advance by dt seconds of game time in fixed steps; returns the number of steps (the caller keeps the remainder
 * in acc so motion stays smooth at any frame rate).
 */
export function advance(spec: VehicleSpec, s: VehicleState, inp: Input, dt: number, acc: { t: number }, each?: () => void) {
  acc.t = Math.min(acc.t + dt, 0.1);
  let n = 0;
  while (acc.t >= STEP) {
    step(spec, s, inp, STEP);
    each && each();
    acc.t -= STEP;
    n++;
  }
  return n;
}
