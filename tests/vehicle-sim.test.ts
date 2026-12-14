// Vehicle dynamics checks (src/vehicles/sim.ts with the sedan's spec): the numbers a driver feels.
// Run: npm run test:vehicles
import { STEP, forwardSpeed, newState, sideSpeed, step } from '../src/vehicles/sim.ts';
import { CLASSES, SEDAN, classForSlot } from '../src/vehicles/specs.ts';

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
{
  // V2: every class drives, and they feel different in the ways their specs say
  const NONE2 = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  const R: Record<string, any> = {};
  for (const [id, sp] of Object.entries(CLASSES)) {
    const s = newState(sp, 0, 0, 0);
    let t = 0,
      t100 = 99;
    for (; t < 40; t += STEP) {
      step(sp, s, { ...NONE2, throttle: 1 }, STEP);
      if (t100 === 99 && forwardSpeed(s) * 3.6 >= 100) t100 = t;
    }
    const top = forwardSpeed(s);
    for (let i = 0; i < 60 / STEP; i++) step(sp, s, { ...NONE2, throttle: 1 }, STEP);
    const top2 = forwardSpeed(s);
    // braking from 100
    const b = newState(sp, 0, 0, 0);
    b.vz = 100 / 3.6;
    let d = 0;
    for (let i = 0; i < 10 / STEP && forwardSpeed(b) > 0.1; i++) {
      const z0 = b.z;
      step(sp, b, { ...NONE2, brake: 1 }, STEP);
      d += b.z - z0;
    }
    // steady half lock at 50 km/h: body roll and lateral grip
    const c = newState(sp, 0, 0, 0);
    c.vz = 50 / 3.6;
    for (let i = 0; i < 4 / STEP; i++) step(sp, c, { ...NONE2, throttle: 0.4, steer: 0.5 }, STEP);
    // full throttle + lock from 30 km/h: does the tail step out
    const o = newState(sp, 0, 0, 0);
    o.vz = 30 / 3.6;
    let rs = 0;
    for (let i = 0; i < 2 / STEP; i++) {
      step(sp, o, { ...NONE2, throttle: 1, steer: 0.7 }, STEP);
      rs = Math.max(rs, o.slip[2], o.slip[3]);
    }
    R[id] = { t100, top: Math.max(top, top2), d, roll: Math.abs(c.roll), rs };
    console.log(`      ${id.padEnd(8)} 0-100 ${t100.toFixed(1)} s  top ${(Math.max(top, top2) * 3.6).toFixed(0)} km/h  100-0 ${d.toFixed(1)} m  roll ${(Math.abs(c.roll) * 57.3).toFixed(1)} deg  rear slip on power ${rs.toFixed(2)}`);
    ok(Math.max(top, top2) < sp.vmax, `${id}: top speed under its server limit (${(sp.vmax * 3.6).toFixed(0)} km/h)`);
    ok(t100 < 20 && d > 25 && d < 60, `${id}: reaches 100 km/h and stops from it in a sane distance`);
  }
  ok(R.sports.t100 < R.sedan.t100 && R.muscle.t100 < R.sedan.t100, 'sports and muscle cars out-accelerate the sedan');
  ok(R.van.t100 > R.sedan.t100 && R.compact.t100 > R.sedan.t100, 'the van and the compact are slower off the line');
  ok(R.sports.top > R.sedan.top && R.van.top < R.sedan.top, 'top speeds: sports above the sedan, the van below');
  ok(R.sports.d < R.sedan.d && R.van.d > R.sedan.d, 'braking: sports shortest, the van longest');
  ok(R.suv.roll > R.sedan.roll && R.van.roll > R.sedan.roll && R.sports.roll < R.sedan.roll, 'body roll: van and SUV lean more, the sports car less');
  ok(R.muscle.rs > R.sedan.rs && R.muscle.rs > 0.3, 'the muscle car steps out under power; the front-drive sedan does not as much');
  ok(R.police.t100 < R.sedan.t100 && R.police.d < R.sedan.d, 'the police interceptor is quicker and stops shorter than the sedan');
  const seen: Record<string, number> = {};
  for (let i = 0; i < 2000; i++) {
    const c = classForSlot('sedan', i * 7.3, i * -3.1)!;
    seen[c.id] = (seen[c.id] || 0) + 1;
  }
  console.log('      parked sedan slots: ' + JSON.stringify(seen));
  ok(Object.keys(seen).length === 4 && seen.sedan > seen.compact && seen.compact > seen.sports, 'parked sedan-shaped slots are a mix of four classes');
  ok(classForSlot('sedan', 10, 20) === classForSlot('sedan', 10.1, 20.1), 'and the class of a slot is stable');
  ok(classForSlot('bus', 0, 0) === null && classForSlot('suv', 0, 0)!.id === 'suv' && classForSlot('taxi', 0, 0)!.id === 'taxi', 'buses are not drivable; SUVs and taxis are their own class');
}

{
  // the showroom's figures are measured in this simulation, never typed in: the stored file must match a fresh run
  const { measureAll } = await import('../src/vehicles/ratings-measure.ts');
  const fs = await import('node:fs');
  const saved = JSON.parse(fs.readFileSync(new URL('../src/vehicles/ratings.json', import.meta.url), 'utf8'));
  const now = measureAll(CLASSES);
  const off = Object.keys(CLASSES).filter((k) => JSON.stringify(saved[k]) !== JSON.stringify(now[k]));
  ok(off.length === 0, `showroom ratings (src/vehicles/ratings.json) match the physics${off.length ? ': stale for ' + off.join(', ') + ' (run npx tsx scripts/vehicles/rate.ts)' : ''}`);
  ok(now.sports.topKmh > now.sedan.topKmh && now.sports.t100 < now.van.t100 && now.van.topKmh < now.compact.topKmh, 'and they rank the way the specs say (sports fastest, van slowest)');
}

{
  // The Strip's bots are paced on drag times measured in this simulation: the stored table must match a fresh run
  const { measureStrip } = await import('../src/vehicles/strip-measure.ts');
  const { STRIP_TIMES } = await import('../src/vehicles/strip-times.ts');
  const now = measureStrip(CLASSES);
  const off = Object.keys(CLASSES).filter((k) => JSON.stringify(STRIP_TIMES[k]) !== JSON.stringify(now[k].t));
  ok(off.length === 0, `strip times (src/vehicles/strip-times.ts) match the physics${off.length ? ': stale for ' + off.join(', ') + ' (run node --experimental-strip-types scripts/vehicles/strip-times.ts)' : ''}`);
  const end = (k: string) => STRIP_TIMES[k][STRIP_TIMES[k].length - 1];
  ok(end('sports') < end('muscle') && end('muscle') < end('sedan') && end('sedan') < end('van'), `and rank the cars (650 m: sports ${end('sports')} s, sedan ${end('sedan')} s, van ${end('van')} s)`);
}
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
