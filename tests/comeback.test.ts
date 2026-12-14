import { Authority } from '../src/conflict/rules.ts';
import { cleanComeback, activityStars, dailyFeatured, dailySeed, grantUnlocks, nextUnlock } from '../src/conflict/comeback.ts';

let passed = 0, failed = 0;
const assert = (condition: unknown, label: string) => { if (condition) passed++; else { failed++; console.error('FAIL', label); } };
const BASES = { h: { x: -982, z: 3081 }, v: { x: -406, z: 2046 } };
const A = new Authority(BASES, null, 1_800_000_000, () => 0.25);
assert(A.cmd('p1', { t: 'join', name: 'Runner', side: 'h' }).ok, 'join a player');
const p = A.s.players.p1;

assert(activityStars(180, 4) === 3, '3 stars for fast clean completion');
assert(activityStars(270, 15) === 2, '2 stars for solid completion');
assert(activityStars(390, 30) === 1, '1 star for completion outside higher thresholds');
assert(activityStars(0, 0) === 0 && activityStars(Number.NaN, 0) === 0, 'invalid result cannot score');

assert(dailySeed(20_000) === dailySeed(20_000), 'daily seed stable within a day');
assert(dailySeed(20_000) !== dailySeed(20_001), 'daily seed changes on the next day');
const todayA = dailyFeatured(20_000), todayB = dailyFeatured(20_000), tomorrow = dailyFeatured(20_001);
assert(JSON.stringify(todayA) === JSON.stringify(todayB), 'shared daily event selection is deterministic');
assert(todayA.events.length === 3 && todayA.events.every((e) => e.activity === 'landmark'), 'three shared seeded existing landmark events are offered');
assert(todayA.seed !== tomorrow.seed, 'daily event seed advances next day');

const record = cleanComeback({ totalStars: 3, best: {}, unlocks: [] });
assert(grantUnlocks(record).includes('graphite'), 'star threshold grants Graphite unlock');
assert(!grantUnlocks(record).length && record.unlocks.filter((x) => x === 'graphite').length === 1, 'unlock cannot be granted twice');
assert(nextUnlock(record)?.id === 'home-discount', 'next-unlock progress is available');
assert(cleanComeback({ totalStars: 99, unlocks: ['fake'], session: { activity: 'forged', started: 5 } }).unlocks.length === 0, 'persisted rewards and sessions are cleaned');

const before = p.stats.comeback?.totalStars || 0;
const forged = A.cmd('p1', { t: 'comeback', k: 'result', stars: 3, result: { time: 1, damage: 0 } } as any);
assert(!forged.ok && (p.stats.comeback?.totalStars || 0) === before, 'client-forged result action is refused without awarding stars');
const started = A.cmd('p1', { t: 'comeback', k: 'play', stars: 3, result: { time: 1, damage: 0 } } as any);
assert(started.ok && started.a?.target && (p.stats.comeback?.totalStars || 0) === 0, 'one-tap starts an existing landmark activity and pins its objective without trusting result fields');
p.stats.comeback = cleanComeback({ totalStars: 0, best: {}, unlocks: [], session: { activity: 'landmark', started: A.s.now - 180, baselineHp: 100, minHp: 100, baselineEarned: 0, target: started.a.id, targetKnown: true, eventId: started.a.id, day: Math.floor(A.s.now / 86400), bonus: started.a.bonus } });
A.settleComeback(p, 4);
assert(p.stats.comeback.totalStars === 3 && p.stats.comeback.unlocks.includes('graphite'), 'authority settlement measures and awards stars');
assert(p.stats.comeback.lastSummary?.earned >= 100 && p.stats.comeback.best.landmark?.seconds === 180, 'personal best and session summary persist');
const repeated = A.cmd('p1', { t: 'comeback', k: 'play', id: started.a.id });
assert(!repeated.ok, 'a daily featured event cannot be claimed twice');

// End-to-end authority movement: a fresh player starts a seeded landmark route, walks there, and receives the result
// only after tickSolo records the landmark at the server-measured position.
const B = new Authority(BASES, null, 1_800_000_000, () => 0.25);
B.cmd('p2', { t: 'join', name: 'Walker', side: 'h' });
const launch = B.cmd('p2', { t: 'comeback', k: 'play' });
assert(launch.ok && launch.a?.target, 'new account gets a one-tap route without needing a vehicle');
if (launch.ok && launch.a?.target) {
  const goal = launch.a.target;
  for (let i = 0; i < 4000; i++) {
    const q = B.s.players.p2;
    const dx = goal.x - q.x, dz = goal.z - q.z, distance = Math.hypot(dx, dz);
    if (distance <= 25) break;
    const step = Math.min(0.55, distance - 20);
    B.cmd('p2', { t: 'pos', x: q.x + dx / distance * step, z: q.z + dz / distance * step });
    B.tick(B.s.now + 0.1);
  }
  B.tick(B.s.now + 0.1);
  const result = B.s.players.p2.stats.comeback;
  assert((result?.totalStars || 0) > 0, 'server tick grants stars after reaching the chosen landmark');
  assert(result?.lastSummary?.activity === 'landmark' && result.claimed.includes(`${Math.floor(B.s.now / 86400)}:${launch.a.id}`), 'server records personal result and daily claim');
}
const C = new Authority(BASES, null, 1_800_000_000, () => 0.25);
C.cmd('p3', { t: 'join', name: 'Returning', side: 'h' });
C.cmd('p3', { t: 'comeback', k: 'play' });
const leaving = C.s.players.p3;
leaving.econ.earned += 45; // a server-side earned amount during the session
C.cmd('p3', { t: 'leave' });
assert(leaving.stats.comeback?.lastSummary?.partial === true && leaving.stats.comeback.lastSummary.earned === 45, 'leaving stores an honest partial session summary');
assert(leaving.stats.comeback?.totalStars === 0 && leaving.stats.comeback.claimed.length === 0, 'leaving without finishing gives no stars and consumes no daily route');
console.log(`Come-back loop: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
