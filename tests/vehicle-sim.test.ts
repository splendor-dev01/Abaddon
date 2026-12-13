// Vehicle dynamics checks (src/vehicles/sim.ts with the sedan's spec): the numbers a driver feels.
// Run: npm run test:vehicles
import { STEP, forwardSpeed, newState, sideSpeed, step } from '../src/vehicles/sim.ts';
import { SEDAN } from '../src/vehicles/specs.ts';

let passed = 0,
  failed = 0;
function ok(c: any, msg: string) {
  if (c) passed++;
  else failed++;
  console.log((c ? '  ok   ' : '  FAIL ') + msg);
}
const run = (s, inp, secs, each?: (t: number) => boolean | void) => {
  for (let t = 0; t < secs; t += STEP) {
    step(SEDAN, s, inp, STEP);
    if (each && each(t)) return t;
  }
  return secs;
};
const kmh = (s) => forwardSpeed(s) * 3.6;
const NONE = { throttle: 0, brake: 0, steer: 0, handbrake: false };

{
  const s = newState(SEDAN, 0, 0, 0);
  run(s, NONE, 1);
  ok(Math.hypot(s.x, s.z) < 0.01 && Math.abs(s.r) < 1e-3, 'parked with no input, it stays put');
  const t100 = run(s, { ...NONE, throttle: 1 }, 30, () => kmh(s) >= 100);
  console.log(`      0-100 km/h: ${t100.toFixed(1)} s, gear ${s.gear}`);
  ok(t100 > 6 && t100 < 11, '0-100 km/h in 6-11 s (a family sedan)');
  ok(Math.abs(s.x) < 0.5 && Math.abs(s.yaw) < 0.01, 'and it runs straight');
  run(s, { ...NONE, throttle: 1 }, 60);
  const top = kmh(s);
  console.log(`      top speed: ${top.toFixed(0)} km/h`);
  ok(top > 170 && top < 230 && forwardSpeed(s) < SEDAN.vmax, 'top speed 170-230 km/h, under the server limit');
}
{
  const s = newState(SEDAN, 0, 0, 0);
  run(s, { ...NONE, throttle: 1 }, 30, () => kmh(s) >= 100);
  const z0 = s.z;
  const t = run(s, { ...NONE, brake: 1 }, 10, () => forwardSpeed(s) <= 0.1);
  const d = s.z - z0;
  console.log(`      100-0 km/h: ${d.toFixed(1)} m in ${t.toFixed(1)} s`);
  ok(d > 33 && d < 50, 'stops from 100 km/h in 33-50 m (dry asphalt)');
  run(s, { ...NONE, brake: 1 }, 3);
  ok(s.gear === -1 && forwardSpeed(s) < -1, 'holding the brake once stopped reverses');
  const back = forwardSpeed(s);
  run(s, { ...NONE, throttle: 1 }, 3, () => forwardSpeed(s) >= 0);
  ok(back < 0 && forwardSpeed(s) >= -0.2, 'throttle while reversing brakes to a stop first');
  run(s, { ...NONE, throttle: 1 }, 1);
  ok(s.gear >= 1 && forwardSpeed(s) > 1, 'then drives forward again');
}
{
  // steady cornering at 50 km/h, full lock: turns toward +S (positive yaw rate), grip holds
  const s = newState(SEDAN, 0, 0, 0);
  run(s, { ...NONE, throttle: 1 }, 20, () => kmh(s) >= 50);
  let maxSlip = 0;
  run(s, { ...NONE, throttle: 0.35, steer: 0.5 }, 4, () => {
    maxSlip = Math.max(maxSlip, ...s.slip);
  });
  ok(s.r > 0.2, `steering right-hand input (+1) turns the car (yaw rate ${s.r.toFixed(2)} rad/s)`);
  const latG = Math.abs(s.ay) / 9.81;
  console.log(`      half lock at ${kmh(s).toFixed(0)} km/h: ${latG.toFixed(2)} g, body roll ${(s.roll * 57.3).toFixed(1)} deg`);
  ok(latG > 0.3 && latG < 1.1, 'lateral acceleration within what the tyres can give');
  ok(Math.abs(s.load[0] - s.load[1]) > 500 && s.load[0] > s.load[1], 'weight moves onto the outside wheels');
}
{
  // handbrake at speed with some steering: the rear lets go and the car rotates more than it would on grip
  const a = newState(SEDAN, 0, 0, 0),
    b = newState(SEDAN, 0, 0, 0);
  for (const s of [a, b]) run(s, { ...NONE, throttle: 1 }, 20, () => kmh(s) >= 60);
  run(a, { ...NONE, steer: 0.6 }, 1);
  run(b, { ...NONE, steer: 0.6, handbrake: true }, 1);
  console.log(`      1 s at 60 km/h, 0.6 steer: yaw ${(a.yaw * 57.3).toFixed(0)} deg on grip, ${(b.yaw * 57.3).toFixed(0)} deg with the handbrake`);
  ok(b.yaw > a.yaw * 1.2, 'the handbrake swings the tail out (more rotation)');
  ok(Math.max(b.slip[2], b.slip[3]) > 0.5, 'the rear tyres slide');
  ok(Math.abs(sideSpeed(b)) > Math.abs(sideSpeed(a)), 'and the car moves sideways more');
}
{
  // at a crawl the car turns on its wheels, without sliding
  const s = newState(SEDAN, 0, 0, 0);
  run(s, { ...NONE, throttle: 0.15, steer: 1 }, 6);
  // the rear axle rolls along its own heading (the centre of mass moves sideways by yaw rate x its distance from it)
  const rear = sideSpeed(s) - s.r * (SEDAN.wheelbase - SEDAN.cgFront);
  ok(Math.abs(rear) < 0.1 && s.yaw > 0.3 && Math.max(...s.slip) === 0, `parking speeds: a tight turn on rolling tyres (rear axle drift ${rear.toFixed(3)} m/s)`);
}
{
  // in the wet the car stops later
  const dry = newState(SEDAN, 0, 0, 0),
    wet = newState(SEDAN, 0, 0, 0);
  wet.grip = 0.7;
  for (const s of [dry, wet]) {
    run(s, { ...NONE, throttle: 1 }, 30, () => kmh(s) >= 80);
    s.z = 0;
    run(s, { ...NONE, brake: 1 }, 10, () => forwardSpeed(s) <= 0.1);
  }
  ok(wet.z > dry.z * 1.2, `rain: stops in ${wet.z.toFixed(0)} m instead of ${dry.z.toFixed(0)} m`);
}
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
