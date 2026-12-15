import assert from 'node:assert/strict';
import { Authority } from '../src/conflict/rules.ts';
import { sniperConfig, sniperTargetAt, confirmSniper } from '../src/conflict/sniper-contracts.ts';
const A = new Authority({ h: { x: -982, z: 3081 }, v: { x: -406, z: 2046 } }, null, 1000, () => 0.5);
A.cmd('a', { t: 'join', name: 'A', side: 'h' }); A.cmd('b', { t: 'join', name: 'B', side: 'v' });
assert.equal(A.openSniper('c1', 'meridian'), false, 'production default is disabled until settlement exists');
assert.equal(A.cmd('a', {t:'sniper', k:'accept', id:'c1'}).ok, false);
A.sniperEnabled = true;
// This fixture deliberately models an unobstructed sightline; real city geometry is tested separately.
A.walls = { count: 0, depth: () => 0, clear: () => true, clear3D: () => true, inDistrict: () => true };
assert.ok(A.openSniper('c1', 'meridian'));
const cfg = sniperConfig('meridian')!;
assert.equal(A.view('a').sniper!.id, A.view('b').sniper!.id);
assert.equal(A.view('a').sniper!.reward, 250000);
assert.equal(A.cmd('a', {t:'sniper', k:'accept', id:'wrong'}).ok, false, 'stale contract ids are rejected');
assert.ok(A.cmd('a', {t:'sniper', k:'accept', id:'c1'}).ok);
assert.ok(A.cmd('b', {t:'sniper', k:'accept', id:'c1'}).ok);
A.s.players.a.x = cfg.arrival.x + cfg.arrival.radius + 100; A.s.players.a.z = cfg.arrival.z;
assert.equal(A.cmd('a', {t:'sniper', k:'arrive', id:'c1'}).ok, false, 'must travel to arrival');
assert.equal(A.cmd('a', {t:'sniper', k:'fire', id:'c1', yaw: 0, pitch: 0}).ok, false, 'cannot fire before arrival');
const a = A.s.players.a, b = A.s.players.b;
a.x = b.x = cfg.arrival.x; a.z = b.z = cfg.arrival.z;
assert.ok(A.cmd('a', {t:'sniper', k:'arrive', id:'c1'}).ok);
assert.ok(A.cmd('b', {t:'sniper', k:'arrive', id:'c1'}).ok);
assert.equal(A.cmd('a', {t:'sniper', k:'fire', id:'c1', yaw: NaN, pitch: 0}).ok, false);
assert.equal(A.cmd('a', {t:'sniper', k:'fire', id:'c1', yaw: 0, pitch: 0}).ok, false, 'setup delay enforced');
A.tick(A.s.now + 3.1);
const t = sniperTargetAt(cfg, A.s.now, A.s.sniper!.opened), o = cfg.vantage;
const yaw = Math.atan2(t.x-o.x, t.z-o.z), pitch = Math.atan2(t.y + 0.9 - o.y, Math.hypot(t.x-o.x,t.z-o.z));
const cash = a.cash;
const shot = A.cmd('a', {t:'sniper', k:'fire', id:'c1', yaw, pitch});
assert.ok(shot.ok && shot.a.hit);
assert.equal(A.s.sniper!.status, 'settling');
const reloaded = new Authority(A.bases, JSON.parse(JSON.stringify(A.save())), A.s.now);
assert.equal(reloaded.sniperEnabled, false, 'feature stays disabled after restart');
assert.equal(reloaded.s.sniper!.status, 'settling', 'reserved claim survives a world snapshot');
assert.equal(reloaded.s.sniper!.claim!.playerId, 'a');
assert.equal(A.cmd('b', {t:'sniper', k:'fire', id:'c1', yaw, pitch}).ok, false, 'only the first validated shot reserves the claim');
assert.equal(a.cash, cash, 'no unsafe reward before durable settlement');
assert.equal(confirmSniper(A.s.sniper!, 'b', 'B'), false);
assert.equal(confirmSniper(A.s.sniper!, 'a', 'A'), true);
assert.equal(confirmSniper(A.s.sniper!, 'a', 'A'), false, 'cannot confirm twice');
assert.equal(A.view('b').sniper!.winner!.name, 'A');
assert.ok(A.openSniper('c2', 'glass')); const c2 = A.s.sniper!;
assert.ok(A.cmd('a', {t:'sniper', k:'accept', id:'c2'}).ok);
A.cmd('a', {t:'leave'}); assert.equal(c2.participants.a, undefined, 'disconnect cleans participation');
A.tick(c2.deadline); assert.equal(c2.status, 'expired');
assert.equal(A.cmd('b', {t:'sniper', k:'accept', id:'c2'}).ok, false);
console.log('Live Sniper authority foundation: gated, single pending claim, validation, expiry and cleanup passed.');

// Height-aware visibility uses the real footprint encoding, including the building height.
const encodeBuilding = (height: number) => {
  const data = new Int16Array([height * 10, 1, 4, 0, 0, 10, 0, 10, -10, 0, -10]);
  return btoa(String.fromCharCode(...new Uint8Array(data.buffer)));
};
const { makeWalls } = await import('../src/conflict/walls.ts');
const geometry = makeWalls({ grid: { a: [1, 0], b: [0, 1] }, district: [-100, 100, -100, 100], bld: encodeBuilding(10) });
assert.equal(geometry.clear3D!(-5, 2, 5, 15, 2, 5), false, 'walls block the sightline');
assert.equal(geometry.clear3D!(-5, 11, 5, 15, 11, 5), true, 'sightline above the roof is clear');
assert.equal(geometry.clear3D!(-5, 11, 5, 15, 1, 5), false, 'descending sightline intersects the building');
assert.equal(geometry.clear3D!(NaN, 2, 5, 15, 2, 5), false, 'invalid coordinates fail closed');
assert.equal(geometry.roofAt!(5, 5), 10);
assert.equal(geometry.roofAt!(-1, 5), null);
assert.equal(geometry.clear3D!(-0.1, 2, 0.1, 0.1, 2, -0.1), false, 'a sub-sample corner touch is blocked');
assert.equal(geometry.clear3D!(2, 2, 2, 8, 2, 8), false, 'a segment wholly inside is blocked');
assert.equal(geometry.clear3D!(-5, 11, 0, 15, 11, 0), true, 'above a collinear wall is clear');
assert.equal(geometry.clear3D!(-5, 2, 0, 15, 2, 0), false, 'collinear wall is blocked');

// A valid direction alone must never reserve a claim without an authority-owned visibility check.
const { makeSniperContract, acceptSniper, arriveSniper, fireSniper } = await import('../src/conflict/sniper-contracts.ts');
for (const check of [undefined, () => false]) {
  const c = makeSniperContract('visibility', 'meridian', 0);
  const p = { id: 'p', name: 'Player', x: cfg.arrival.x, z: cfg.arrival.z, st: 'ACTIVE', online: true };
  assert.ok(acceptSniper(c, p, 0).ok && arriveSniper(c, p, 0).ok);
  const target = sniperTargetAt(cfg, 4, 0);
  const y = Math.atan2(target.x - cfg.vantage.x, target.z - cfg.vantage.z);
  const pitch2 = Math.atan2(target.y + 0.9 - cfg.vantage.y, Math.hypot(target.x - cfg.vantage.x, target.z - cfg.vantage.z));
  const result = fireSniper(c, p, 4, y, pitch2, check);
  assert.equal((result.a as {hit: boolean}).hit, false);
  assert.equal(c.status, 'available');
}
