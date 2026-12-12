// Scenario tests for the City War rules (src/conflict/rules.ts). Run: node --experimental-strip-types tests/citywar-rules.test.ts
import { Authority, CFG, EXTRACTS, PRISON, SITES, guardSees } from '../src/conflict/rules.ts';

let failed = 0,
  passed = 0;
function ok(c: any, msg: string) {
  if (c) passed++;
  else {
    failed++;
    console.log('  FAIL ' + msg);
  }
}
const BASES = { h: { x: -982, z: 3081 }, v: { x: -406, z: 2046 } };
function mk(seed = 1) {
  let r = seed;
  const rng = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  return new Authority(BASES, null, 1000, rng);
}
/** Advance time in 0.1 s steps; `each` runs before every tick. */
function run(A: Authority, secs: number, each?: () => void) {
  for (let i = 0; i < secs * 10; i++) {
    each && each();
    A.tick(A.s.now + 0.1);
  }
}
/** Walk a player to a point at 6 m/s through accepted position updates. */
function walk(A: Authority, id: string, x: number, z: number, inPrison = false) {
  for (let i = 0; i < 2000; i++) {
    const p = A.s.players[id];
    if (inPrison && p.st !== 'IMPRISONED') return true; // released on the way out
    const cx = inPrison ? p.px : p.x,
      cz = inPrison ? p.pz : p.z;
    const d = Math.hypot(x - cx, z - cz);
    if (d < 0.3) return true;
    const k = Math.min(1, 0.6 / d);
    const r = A.cmd(id, { t: 'pos', x: cx + (x - cx) * k, z: cz + (z - cz) * k });
    if (!r.ok) return false;
    A.tick(A.s.now + 0.1);
  }
  return false;
}
function section(n: string) {
  console.log(n);
}

section('factions and balance');
{
  const A = mk();
  ok(A.cmd('a', { t: 'join', name: 'Ada', side: 'h' }).ok, 'join hero');
  ok(A.cmd('b', { t: 'join', name: 'Bo', side: 'h' }).ok, 'second hero');
  ok(A.cmd('c', { t: 'join', name: 'Cy', side: 'h' }).ok, 'third hero');
  ok(!A.cmd('d', { t: 'join', name: 'Di', side: 'h' }).ok, 'fourth hero refused (3 ahead)');
  ok(A.cmd('d', { t: 'join', name: 'Di', side: 'v' }).ok, 'fourth joins destroyers');
  ok(A.cmd('a', { t: 'join', name: 'Ada', side: 'v' }).ok, 'switch side allowed once');
  ok(!A.cmd('a', { t: 'join', name: 'Ada', side: 'h' }).ok, 'switch back refused (side lock)');
  ok(A.cmd('x', { t: 'join', name: '<b>x</b>', side: 'v', bot: true }).ok && A.s.players.x.name === 'bxb', 'names are sanitised');
}

section('movement validation');
{
  const A = mk();
  A.cmd('a', { t: 'join', name: 'Ada', side: 'h' });
  A.tick(A.s.now + 0.1);
  const p = A.s.players.a;
  ok(!A.cmd('a', { t: 'pos', x: p.x + 200, z: p.z }).ok, 'teleport refused');
  ok(A.cmd('a', { t: 'pos', x: p.x + 1, z: p.z }).ok, 'walking accepted');
  ok(!A.cmd('a', { t: 'pos', x: NaN, z: 0 }).ok, 'NaN refused');
}

section('robbery: incident, police, heroes, capture, outcome');
const A = mk(7);
{
  A.cmd('v1', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('v2', { t: 'join', name: 'Rook', side: 'v' });
  A.cmd('h1', { t: 'join', name: 'Nova', side: 'h' });
  const site = SITES.find((s) => s.id === 'bodega44');
  ok(!A.cmd('h1', { t: 'start', site: site.id }).ok, 'heroes cannot start incidents');
  ok(!A.cmd('v1', { t: 'start', site: site.id }).ok, 'must be at the site');
  ok(walk(A, 'v1', site.x, site.z), 'destroyer walks to the bodega');
  ok(walk(A, 'v2', site.x + 12, site.z), 'a second destroyer covers the robbery');
  const r = A.cmd('v1', { t: 'start', site: site.id });
  ok(r.ok, 'incident started');
  const inc = A.s.incidents[r.a.inc];
  ok(inc && inc.st === 'ACTIVE' && inc.stage === 'crime', 'incident active, stage crime');
  ok(A.s.city.status === 'UNDER_ATTACK', 'city under attack');
  run(A, CFG.call911 + 0.2);
  ok(inc.called > 0 && inc.stage === 'police', '911 call and dispatch');
  const cops = Object.values(A.s.officers).filter((o) => o.inc === inc.id);
  ok(cops.length === inc.units, 'officers dispatched: ' + cops.length);
  ok(inc.prog > 0, 'the robbery progresses while at the door');
  run(A, inc.eta - A.s.now + 0.5);
  ok(inc.arrived > 0 && ['standoff', 'heroes', 'escape'].includes(inc.stage), 'police arrive: ' + inc.stage);
  run(A, 6);
  const shots = A.s.events.filter((e) => e.k === 'shot' && e.inc === inc.id);
  ok(shots.length > 0, 'officers open fire: ' + shots.length + ' shots');
  // the robbery completes (the destroyer is hit by police, which pauses work, so give it time; keep hp up)
  run(A, 60, () => {
    A.s.players.v1.hp = 140;
    A.s.players.v2.hp = 140;
  });
  ok(inc.loot.state === 'carried' && inc.loot.carrier === 'v1', 'loot carried by v1');
  ok(inc.alerted > 0, 'heroes alerted');
  ok(inc.stage === 'escape' && inc.st === 'RESOLVING', 'stage escape');
  // hero intercepts (police marksmanship off so the officers do not down the carrier first)
  const hitRate = CFG.officerHit;
  CFG.officerHit = 0;
  const ex = EXTRACTS[site.extract];
  ok(walk(A, 'v1', site.x + (ex.x - site.x) * 0.15, site.z + (ex.z - site.z) * 0.15), 'carrier runs for the van');
  ok(walk(A, 'h1', A.s.players.v1.x + 1.5, A.s.players.v1.z), 'hero reaches the carrier');
  ok(!A.cmd('h1', { t: 'hit', to: 'v1', dmg: 999 }).ok || A.s.players.v1.hp >= 140 - CFG.maxDmg, 'damage is capped');
  let n = 0;
  while (A.s.players.v1.st === 'ACTIVE' && n++ < 200) {
    A.tick(A.s.now + 0.3);
    A.cmd('h1', { t: 'hit', to: 'v1', dmg: 30 });
  }
  ok(A.s.players.v1.st === 'DOWNED', 'carrier incapacitated');
  ok(inc.loot.state === 'dropped', 'loot dropped');
  ok(!A.cmd('h1', { t: 'hit', to: 'v1', dmg: 10 }).ok, 'no hitting a downed player');
  // arrest
  ok(A.cmd('h1', { t: 'arrest', to: 'v1' }).ok, 'arrest begins');
  // pressing again during the hold does not restart it
  run(A, CFG.arrestHold + 0.2, () => A.cmd('h1', { t: 'arrest', to: 'v1' }));
  ok(A.s.players.v1.st === 'ARRESTED', 'arrested after holding');
  ok(A.s.players.h1.stats.captures === 1 && A.s.players.h1.cash === CFG.startCash + CFG.arrestReward, 'arrest reward ' + A.s.players.h1.cash + ' ' + A.s.players.h1.stats.captures);
  run(A, CFG.transport + 0.2);
  const v1 = A.s.players.v1;
  ok(v1.st === 'IMPRISONED' && Math.abs(v1.sentenceEnd - A.s.now - CFG.sentence) < 1, 'imprisoned with sentence');
  // hero returns the loot
  const L = inc.loot;
  ok(walk(A, 'h1', L.x, L.z), 'hero walks to loot');
  A.tick(A.s.now + 0.1);
  ok(L.state === 'carried' && L.carrier === 'h1', 'hero carries the loot');
  ok(walk(A, 'h1', site.x, site.z), 'hero returns it');
  A.tick(A.s.now + 0.1);
  ok(inc.winner === 'h' && inc.st === 'FAILED', 'heroes win: ' + inc.reason);
  ok(A.s.city.control === 40 + 10, 'city control moves toward heroes: ' + A.s.city.control);
  ok(A.s.city.status === 'RECOVERING', 'city recovering');
  CFG.officerHit = hitRate;
  run(A, CFG.recovering + 1);
  ok(A.s.city.status === 'HERO_CONTROLLED', 'city hero controlled');
}

section('prison: tool, caught digging, bribe failure and success, tunnel break');
{
  const v1 = A.s.players.v1;
  ok(!A.cmd('v1', { t: 'join', name: 'Vex', side: 'h' }).ok, 'cannot switch sides in custody');
  ok(!A.cmd('v1', { t: 'pos', x: v1.px - 30, z: v1.pz }).ok, 'cannot teleport out of the cell');
  ok(!walk(A, 'v1', PRISON.exit.x, PRISON.exit.z, true), 'back door locked without a bribe');
  ok(walk(A, 'v1', -14, 0, true), 'walk to the guard post');
  v1.cash = 1000;
  const price = A.bribePrice(v1);
  // find an rng outcome: force failure then success by swapping rng
  A.rng = () => 0.99;
  let r = A.cmd('v1', { t: 'bribe' });
  ok(r.ok && r.a.success === false && v1.cash === 1000 - Math.round(price / 2), 'bribe fails: half kept');
  ok(!A.cmd('v1', { t: 'bribe' }).ok, 'bribe locked after failure');
  A.s.now = v1.bribeLock + 0.1;
  A.rng = () => 0.01;
  const cash = v1.cash;
  r = A.cmd('v1', { t: 'bribe' });
  ok(r.ok && r.a.success === true && v1.cash < cash, 'bribe succeeds');
  ok(walk(A, 'v1', PRISON.exit.x, PRISON.exit.z, true), 'walk out through the back door');
  A.tick(A.s.now + 0.1);
  ok(v1.st === 'ACTIVE' && v1.wantedUntil > A.s.now && v1.stats.escapes === 1, 'escaped and wanted');

  // second capture: tunnel break with a distraction
  v1.hp = 1;
  A.cmd('h1', { t: 'join', name: 'Nova', side: 'h' });
  A.s.players.h1.x = v1.x + 1;
  A.s.players.h1.z = v1.z;
  A.s.players.h1.lastHit = 0;
  A.cmd('h1', { t: 'hit', to: 'v1', dmg: 5 });
  A.cmd('h1', { t: 'arrest', to: 'v1' });
  run(A, CFG.arrestHold + CFG.transport + 0.5);
  ok(v1.st === 'IMPRISONED', 'jailed again');
  ok(!A.cmd('v1', { t: 'dig' }).ok, 'cannot dig without a tool');
  const tp = PRISON.tools[v1.tool];
  ok(walk(A, 'v1', tp.x, tp.z, true), 'walk to the tool');
  A.tick(A.s.now + 0.1);
  ok(v1.hasTool, 'tool found');
  ok(walk(A, 'v1', PRISON.tunnel.x, PRISON.tunnel.z, true), 'walk to the drain');
  // dig only when no guard sees; if seen, the penalty applies
  let caught = 0,
    dug = 0;
  for (let i = 0; i < 400 && !(A.s.prison.tunnelOpenUntil > A.s.now); i++) {
    const seen = [0, 1, 2].some((g) => guardSees(g, A.s.now, v1.px, v1.pz, A.s.prison.distractUntil, A.s.prison.distractStart));
    if (!seen && v1.hasTool && A.s.now >= v1.escapeLock) {
      const rr = A.cmd('v1', { t: 'dig' });
      if (rr.a && rr.a.caught) caught++;
      else dug++;
    }
    A.tick(A.s.now + 1);
  }
  ok(dug > 0 && caught === 0, `dug ${dug} times unseen`);
  ok(A.s.prison.tunnelOpenUntil > A.s.now, 'tunnel open');
  ok(walk(A, 'v1', PRISON.tunnelExit.x, PRISON.tunnelExit.z, true), 'crawl through the tunnel');
  A.tick(A.s.now + 0.1);
  ok(v1.st === 'ACTIVE' && v1.stats.escapes === 2, 'tunnel escape');
}

section('caught digging, and serving the sentence');
{
  const B = mk(3);
  B.cmd('v', { t: 'join', name: 'V', side: 'v' });
  B.cmd('h', { t: 'join', name: 'H', side: 'h' });
  const v = B.s.players.v;
  v.hp = 1;
  B.s.players.h.x = v.x + 1;
  B.s.players.h.z = v.z;
  B.cmd('h', { t: 'hit', to: 'v', dmg: 5 });
  B.cmd('h', { t: 'arrest', to: 'v' });
  run(B, CFG.arrestHold + CFG.transport + 0.5);
  v.hasTool = true;
  v.px = PRISON.tunnel.x;
  v.pz = PRISON.tunnel.z;
  // find a moment a guard sees the drain
  let t = B.s.now;
  for (let i = 0; i < 600 && ![0, 1, 2].some((g) => guardSees(g, t, v.px, v.pz)); i++) t += 0.5;
  B.tick(t);
  const before = v.sentenceEnd;
  const r = B.cmd('v', { t: 'dig' });
  ok(r.ok && r.a.caught && v.sentenceEnd === before + CFG.caughtPenalty && !v.hasTool, 'caught: penalty and tool taken');
  B.tick(v.sentenceEnd + 0.1);
  ok(v.st === 'ACTIVE' && v.stats.escapes === 0, 'released after serving');
}

section('police overwhelmed, backup, destroyer victory, city falls');
{
  const C = mk(11);
  C.s.city.control = -10;
  C.cmd('v', { t: 'join', name: 'V', side: 'v' });
  const site = SITES.find((s) => s.id === 'bank42');
  walk(C, 'v', site.x, site.z);
  const r = C.cmd('v', { t: 'start', site: site.id });
  ok(r.ok, 'bank robbery started');
  const inc = C.s.incidents[r.a.inc];
  run(C, inc.units ? 1 : 1);
  run(C, CFG.call911 + 0.5);
  run(C, inc.eta - C.s.now + 1, () => (C.s.players.v.hp = 140));
  ok(inc.alerted > 0, 'severity 3: heroes alerted on police arrival');
  // take the officers down one by one (teleporting the attacker next to each, bypassing pos for the test)
  let guard = 0;
  while (guard++ < 400) {
    const up = Object.values(C.s.officers).filter((o) => o.inc === inc.id && o.st !== 'down' && o.st !== 'gone' && C.s.now >= (o as any).eta);
    if (!up.length) {
      if (Object.values(C.s.officers).some((o) => o.inc === inc.id && o.st === 'enroute' && C.s.now < (o as any).eta)) {
        C.tick(C.s.now + 0.5);
        continue;
      }
      break;
    }
    const o = up[0];
    const p = C.s.players.v;
    p.x = o.x + 1;
    p.z = o.z;
    p.hp = 140;
    p.lastHit = 0;
    C.cmd('v', { t: 'hit', to: o.id, dmg: 40 });
    C.tick(C.s.now + 0.3);
  }
  ok(inc.backup, 'backup dispatched');
  ok(inc.st === 'ESCALATING' || inc.st === 'RESOLVING' || inc.st === 'COMPLETED', 'escalating: ' + inc.st);
  const p = C.s.players.v;
  p.x = site.x;
  p.z = site.z;
  p.pt = C.s.now;
  run(C, 40, () => (p.hp = 140));
  ok(inc.loot.state === 'carried', 'loot taken');
  const x = EXTRACTS[site.extract];
  p.x = x.x;
  p.z = x.z;
  run(C, CFG.extractHold + 0.5, () => (p.hp = 140));
  ok(inc.winner === 'v' && inc.st === 'COMPLETED', 'destroyers win');
  ok(p.cash === CFG.startCash + 900, 'payout');
  ok(C.s.city.control === -35, 'control ' + C.s.city.control);
  C.tick(C.s.now + CFG.recovering + 1);
  ok(C.s.city.status === 'DESTROYER_CONTROLLED', 'city controlled by destroyers');
}

section('persistence: save, reload, reconnect, sentence keeps running');
{
  const D = mk(5);
  D.cmd('v', { t: 'join', name: 'V', side: 'v' });
  D.cmd('h', { t: 'join', name: 'H', side: 'h' });
  const v = D.s.players.v;
  v.hp = 1;
  D.s.players.h.x = v.x + 1;
  D.s.players.h.z = v.z;
  D.cmd('h', { t: 'hit', to: 'v', dmg: 5, n: 1 });
  ok(!D.cmd('h', { t: 'hit', to: 'v', dmg: 5, n: 1 }).ok, 'duplicate command ignored');
  D.cmd('h', { t: 'arrest', to: 'v', n: 2 });
  run(D, CFG.arrestHold + CFG.transport + 0.5);
  const end = v.sentenceEnd;
  D.cmd('v', { t: 'leave' });
  const saved = JSON.parse(JSON.stringify(D.save()));
  // "server restart" 100 s later
  const E = new Authority(BASES, saved, D.s.now + 100);
  const v2 = E.s.players.v;
  ok(v2.st === 'IMPRISONED' && v2.sentenceEnd === end, 'still imprisoned after restart');
  ok(E.cmd('v', { t: 'join', name: 'V', side: 'v' }).ok && v2.online, 'reconnect');
  ok(!E.cmd('v', { t: 'join', name: 'V', side: 'h' }).ok, 'reconnecting cannot switch side to escape');
  E.tick(end + 0.5);
  ok(v2.st === 'ACTIVE', 'released at the original time');
}

section('concurrent incidents');
{
  const F = mk(9);
  F.cmd('a', { t: 'join', name: 'A', side: 'v' });
  F.cmd('b', { t: 'join', name: 'B', side: 'v' });
  F.cmd('c', { t: 'join', name: 'C', side: 'v' });
  const [s1, s2, s3] = SITES;
  for (const [id, s] of [['a', s1], ['b', s2], ['c', s3]] as const) {
    const p = F.s.players[id];
    p.x = s.x;
    p.z = s.z;
  }
  ok(F.cmd('a', { t: 'start', site: s1.id }).ok, 'first incident');
  ok(F.cmd('b', { t: 'start', site: s2.id }).ok, 'second incident');
  ok(!F.cmd('c', { t: 'start', site: s3.id }).ok, 'third refused (limit 2)');
  ok(Object.keys(F.s.incidents).length === 2, 'two incidents live');
}

section('street crowd: self-reported blows and attack sync');
{
  const G = mk(11);
  G.cmd('a', { t: 'join', name: 'A', side: 'v' });
  G.cmd('b', { t: 'join', name: 'B', side: 'h' });
  const hp0 = G.s.players.a.hp;
  ok(G.cmd('a', { t: 'hurt', dmg: 50 }).ok && G.s.players.a.hp === hp0 - 10, 'a passer-by blow is capped at 10');
  ok(!G.cmd('a', { t: 'hurt', dmg: 5 }).ok, 'a second blow within 0.5 s is refused');
  G.tick(G.s.now + 0.6);
  ok(!G.cmd('a', { t: 'hurt', dmg: -5 }).ok && !G.cmd('a', { t: 'hurt', dmg: NaN as any }).ok, 'bad damage refused');
  ok(G.s.players.b.hp === G.s.players.b.max, 'a player can only hurt themselves');
  const p = G.s.players.a;
  G.cmd('a', { t: 'pos', x: p.x, z: p.z, ry: 1, a: 41 });
  ok(G.view('b').players.a.atk === 41, 'the attack code reaches the other players');
}

section('one shared city: who every player sees');
{
  const H = mk(12);
  H.cmd('a', { t: 'join', name: 'Ana', side: 'h' });
  H.cmd('b', { t: 'join', name: 'Bo', side: 'v' });
  H.cmd('c', { t: 'join', name: 'Cy', side: 'h' });
  const va = H.view('a');
  ok(['a', 'b', 'c'].every((id) => va.players[id] && va.players[id].online), 'every online player is in every view, both teams');
  ok(va.players.b.name === 'Bo' && va.players.b.side === 'v', 'with their name and team');
  H.cmd('c', { t: 'leave' });
  ok(!H.view('a').players.c, 'a player who left is not sent to the others');
  ok(H.view('c').players.c, 'but is still in their own view');
}

section('spawning: spread out on the street, never on top of each other');
{
  const fs = await import('node:fs');
  const { makeWalls } = await import('../src/conflict/walls.ts');
  const K = mk(13);
  K.walls = makeWalls(JSON.parse(fs.readFileSync(new URL('../public/data/nyc-midtown.json', import.meta.url), 'utf8')));
  const pts: { x: number; z: number }[] = [];
  for (let i = 0; i < 12; i++) {
    K.cmd('h' + i, { t: 'join', name: 'H' + i, side: i % 2 ? 'h' : 'v' });
    pts.push(K.s.players['h' + i]);
  }
  ok(pts.every((p) => K.walls!.depth(p.x, p.z) === 0), 'every spawn is outside the buildings');
  let close = 0;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z) < 2) close++;
  ok(close === 0, 'no two players start within 2 m of each other');
  ok(Math.hypot(pts[0].x - BASES.v.x, pts[0].z - BASES.v.z) <= CFG.spawnR + 1, 'the first player, with no opponents yet, starts near their base');
  const [r0, r1] = CFG.spawnNear;
  const nearFoe = (i: number) =>
    pts.slice(0, i).filter((_, j) => (j % 2) !== (i % 2)).map((q) => Math.hypot(q.x - pts[i].x, q.z - pts[i].z));
  ok(pts.slice(1).every((_, k) => Math.min(...nearFoe(k + 1)) <= r1 + 1), `everyone after starts within ${r1} m (about a minute on foot) of an opponent`);
  ok(pts.slice(1).every((_, k) => Math.min(...nearFoe(k + 1)) >= r0 - 1), `and no closer than ${r0} m, so a fight does not start on arrival`);
  const far = Math.hypot(BASES.h.x - BASES.v.x, BASES.h.z - BASES.v.z);
  ok(far > r1 * 2, `(the two bases are ${Math.round(far)} m apart, so this is not just the bases being close)`);
}
section('spawning: a hero back on their feet comes back near the opponents too');
{
  const fs = await import('node:fs');
  const { makeWalls } = await import('../src/conflict/walls.ts');
  const K = mk(21);
  K.walls = makeWalls(JSON.parse(fs.readFileSync(new URL('../public/data/nyc-midtown.json', import.meta.url), 'utf8')));
  K.cmd('v1', { t: 'join', name: 'V', side: 'v' });
  const v = K.s.players.v1;
  const pt = K.spawnPoint('h', 'h9');
  const d = Math.hypot(pt.x - v.x, pt.z - v.z);
  ok(d >= CFG.spawnNear[0] - 1 && d <= CFG.spawnNear[1] + 1, `respawn ${Math.round(d)} m from the only opponent`);
  ok(K.walls!.depth(pt.x, pt.z) === 0, 'and outside the buildings');
}

section('body choice: each player picks a male or female figure, and everyone sees it');
{
  const K = mk(5);
  K.cmd('a', { t: 'join', name: 'A', side: 'h', gd: 1 });
  K.cmd('b', { t: 'join', name: 'B', side: 'v', gd: 7 as any });
  K.cmd('c', { t: 'join', name: 'C', side: 'v' });
  ok(K.s.players.a.gd === 1, 'a valid choice is kept');
  ok(K.s.players.b.gd === undefined, 'anything but 0 or 1 is ignored');
  K.cmd('a', { t: 'join', name: 'A', side: 'h', gd: 0 });
  ok(K.s.players.a.gd === 0, 'joining again can change it');
  const v = K.view('c').players;
  ok(v.a.gd === 0 && !('gd' in v.b), 'other players receive the choice, and nothing when none was made');
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
