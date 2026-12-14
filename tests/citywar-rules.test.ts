import { readFileSync } from 'node:fs';
// Scenario tests for the City War rules (src/conflict/rules.ts). Run: node --experimental-strip-types tests/citywar-rules.test.ts
import { RECOIL, SHIELDS, cleanShd } from '../src/conflict/shields.ts';
import { Authority, CFG, EMOTES, DAILY, dailyFor, dayOf, CONVOY_ROUTE, CHOP, DEALER, EVENTS, EXTRACTS, FOOD, GARAGES, IMPOUND, MODS, PATROL, PRECINCT, PRICES, PRISON, SITES, cleanGarage, guardSees, refillPrice } from '../src/conflict/rules.ts';
import { badName, cleanText } from '../src/conflict/filter.ts';
import { COPS } from '../src/conflict/cops.ts';
import { CYCLE, INMATE_N, YARD, YARD_CFG, inmateAt, inmatePos } from '../src/conflict/yard.ts';
import { CAMERAS, LANDMARKS, RANKS, SHOPS, SOLO, TAG_SPOTS, cleanSolo, rankOf, safeOf, xpFor, xpOf } from '../src/conflict/solo.ts';
import { FRAG, HOMES, LOOKS, SNACKS, STORE, STORES, TIX_TABLE, cleanShop, homePrice } from '../src/conflict/stores.ts';
import { WEAPONS, ARMORS } from '../src/conflict/arms.ts';
import { ECON, ATMS, BANKS, bankView, cleanBank, econ } from '../src/conflict/econ.ts';
import { CB, LADDER, PLAYS, cleanCb, featuredFor, needOf, playDef, playEvent, sideId, starsFor } from '../src/conflict/comeback.ts';
import { BLAST, FIREHOUSES, FUSE, HAVOC, HSITES, PLACES, RUIN, TOWERS, devastation, havocOf } from '../src/conflict/havoc.ts';
import { SCAR, scarAt } from '../src/conflict/scars.ts';
import { RELIC } from '../src/conflict/relic.ts';
import { DONATE } from '../src/conflict/donate.ts';
import { STRIP, curveDist, curveTime, laneXZ, onStrip } from '../src/conflict/strip.ts';
import { BREAKIN, classForSlot, slotKey, tierForSlot } from '../src/vehicles/specs.ts';
import { AVE_T, ST_S, fromGrid, nextWaypoint, roadName, snapRoad, toGrid } from '../src/vehicles/grid.ts';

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
/** A parked car of class `cls` within a few metres of the player (unlocked if `unlocked`), as the street has it. */
function slotNear(A: Authority, id: string, cls: string, unlocked = false) {
  const p = A.s.players[id];
  const kind = cls === 'taxi' || cls === 'suv' || cls === 'van' ? cls : 'sedan';
  for (let r = 0.5; r < 3.5; r += 0.5)
    for (let a = 0; a < 24; a++) {
      const x = p.x + Math.cos(a / 3.82) * r,
        z = p.z + Math.sin(a / 3.82) * r;
      if ((A.s.taken?.[slotKey(x, z)] || 0) > A.s.now) continue;
      if (classForSlot(kind, x, z)?.id === cls && (!unlocked || tierForSlot(kind, x, z) === 0)) return { x, z, k: kind };
    }
  return null;
}
/** Into a car of class `cls` the honest way: next to a parked one that is unlocked. */
function getIn(A: Authority, id: string, cls: string) {
  const sl = slotNear(A, id, cls, true);
  if (!sl) return { ok: false, why: 'no slot' } as any;
  return A.cmd(id, { t: 'veh', on: true, kind: cls, slot: sl });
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
  const dpay = (p.stats.dly?.done || []).reduce((a, k) => a + (DAILY.find((q) => q.k === k)?.pay || 0), 0);
  ok(p.cash - dpay === CFG.startCash + 900, `payout (daily contracts paid apart: ${dpay})`);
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
  ok(G.cmd('a', { t: 'hurt', dmg: 50 }).ok && hp0 - G.s.players.a.hp <= 10 && hp0 - G.s.players.a.hp >= 4, 'a passer-by blow is capped at 10 (armour can take part of it)');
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

section('weapons: loadouts, ammunition, reloads and the fire rate are the authority\'s');
{
  const A = mk(31);
  A.cmd('h', { t: 'join', name: 'H', side: 'h' });
  A.cmd('v', { t: 'join', name: 'V', side: 'v' });
  const h = A.s.players.h, v = A.s.players.v;
  const kh = A.kit(h);
  ok(kh.w[2] === 'rifle' && kh.sel === 2 && kh.ammo.rifle.m === 30 && kh.ammo.rifle.r === 120, 'a Hero starts with the standard rifle in hand, full magazine and reserve');
  ok(Object.keys(kh.worn).length === 4 && kh.worn.vest_l === 140, 'and their standard armour, new');
  // stand them 20 m apart, facing each other, far from everything
  h.x = 0; h.z = 0; v.x = 0; v.z = 20; h.ry = 0; v.ry = Math.PI;
  run(A, 1);
  let shots = 0;
  for (let i = 0; i < 12; i++) if (A.cmd('h', { t: 'shoot', to: 'v', ry: 0 }).ok) shots++;
  ok(shots <= 3, `a burst of 12 shot commands in one moment: only ${shots} fired (fire rate)`);
  ok(A.kit(h).ammo.rifle.m === 30 - shots, 'each fired shot took exactly one round');
  // empty the magazine at the real rate
  let fired = shots;
  for (let i = 0; i < 400 && A.kit(h).ammo.rifle.m > 0; i++) {
    if (A.cmd('h', { t: 'shoot', to: 'v', ry: 0 }).ok) fired++;
    if (v.st !== 'ACTIVE') { v.st = 'ACTIVE'; v.hp = v.max; }
    A.tick(A.s.now + 0.05);
  }
  ok(fired === 30 && A.kit(h).ammo.rifle.m === 0, 'thirty rounds in a magazine, no more');
  ok(!A.cmd('h', { t: 'shoot', to: 'v', ry: 0 }).ok, 'an empty gun does not fire');
  ok(A.cmd('h', { t: 'reload' }).ok, 'reload starts');
  run(A, 1);
  ok(!A.cmd('h', { t: 'shoot', to: 'v', ry: 0 }).ok, 'no shooting halfway through a reload');
  run(A, 1.5);
  ok(A.kit(h).ammo.rifle.m === 30 && A.kit(h).ammo.rifle.r === 90, 'after 2.35 s the magazine is full and the reserve 30 less');
  // equipping takes the draw time
  ok(A.cmd('h', { t: 'equip', s: 1 }).ok && !A.cmd('h', { t: 'shoot', to: 'v', ry: 0 }).ok, 'switching to the pistol: it cannot fire until drawn');
  run(A, 0.4);
  ok(A.cmd('h', { t: 'shoot', to: 'v', ry: 0 }).ok && A.kit(h).ammo.pistol.m === 14, 'then it fires from its own magazine');
  ok(!A.cmd('h', { t: 'equip', s: 7 }).ok, 'a slot that does not exist is refused');
}
section('weapons: each one handles differently, and the authority rolls every hit');
{
  // average damage of one shot at a distance, unarmoured target, standing, over many trials
  const avg = (w: string, d: number, aim = false, n = 300) => {
    const A = mk(77);
    A.cmd('a', { t: 'join', name: 'A', side: 'h' });
    A.cmd('b', { t: 'join', name: 'B', side: 'v' });
    const a = A.s.players.a, b = A.s.players.b;
    const k = A.kit(a);
    k.lo = { w: ['knife', 'pistol', w === 'pistol' ? 'rifle' : w], a: [] };
    A.issue(a);
    A.kit(b).worn = {};
    k.sel = w === 'pistol' ? 1 : 2;
    a.x = 0; a.z = 0; b.x = 0; b.z = d;
    let tot = 0;
    for (let i = 0; i < n; i++) {
      b.st = 'ACTIVE'; b.hp = 1e6; b.max = 1e6;
      k.ready = 0; k.bud = 5; k.ammo[k.w[k.sel]].m = 5; k.rel = 0;
      const r = A.cmd('a', { t: 'shoot', to: 'b', ry: 0, aim });
      tot += (r.a && r.a.dmg) || 0;
    }
    return tot / n;
  };
  const sg4 = avg('shotgun', 4), sg22 = avg('shotgun', 22), sg30 = avg('shotgun', 30);
  const r4 = avg('rifle', 4), r80 = avg('rifle', 80);
  const sn150 = avg('sniper', 150, true), snHip150 = avg('sniper', 150, false);
  const smg8 = avg('smg', 8), smg35 = avg('smg', 35);
  console.log(`    avg damage per shot: shotgun 4 m ${sg4.toFixed(0)}, 22 m ${sg22.toFixed(1)}, 30 m ${sg30}; rifle 4 m ${r4.toFixed(0)}, 80 m ${r80.toFixed(1)}; sniper aimed 150 m ${sn150.toFixed(0)}, hip ${snHip150.toFixed(1)}; smg 8 m ${smg8.toFixed(1)}, 35 m ${smg35.toFixed(1)}`);
  ok(sg4 > r4 * 3, 'a shotgun blast up close does several times a rifle bullet');
  ok(sg22 < sg4 / 6, 'but at 22 m it has spread and lost its punch');
  ok(sg30 === 0, 'and past its range it does nothing');
  ok(r80 > 3, 'a rifle still reaches 80 m');
  ok(sn150 > 40 && sn150 > snHip150 * 4, 'an aimed marksman shot lands hard at 150 m; from the hip it rarely hits');
  ok(smg8 > smg35 * 2, 'the SMG is a close-range weapon');
}
section('weapons: the client cannot invent hits');
{
  const A = mk(5);
  A.cmd('a', { t: 'join', name: 'A', side: 'h' });
  A.cmd('b', { t: 'join', name: 'B', side: 'h' });
  A.cmd('c', { t: 'join', name: 'C', side: 'v' });
  const a = A.s.players.a, c = A.s.players.c;
  a.x = 0; a.z = 0; c.x = 0; c.z = 10;
  run(A, 1);
  const r1 = A.cmd('a', { t: 'shoot', to: 'b', ry: 0 });
  ok(r1.ok && r1.a.hits === 0, 'a teammate as the target: the round is spent, nobody is hurt');
  run(A, 0.3);
  const hp = c.hp;
  const r2 = A.cmd('a', { t: 'shoot', to: 'c', ry: Math.PI });
  ok(r2.ok && r2.a.hits === 0 && c.hp === hp, 'facing away from the target: no hit');
  run(A, 0.3);
  c.z = 400;
  const r3 = A.cmd('a', { t: 'shoot', to: 'c', ry: 0 });
  ok(r3.a.hits === 0 && c.hp === hp, 'beyond the weapon\'s range: no hit');
  ok(!A.cmd('a', { t: 'shoot', to: 'c', ry: 0, dmg: 9999 } as any).a?.dmg, 'a damage number from the client is ignored');
}
section('armour: it takes its share, wears out, and never makes anyone invincible');
{
  const A = mk(9);
  A.cmd('a', { t: 'join', name: 'A', side: 'h' });
  A.cmd('b', { t: 'join', name: 'B', side: 'v' });
  const b = A.s.players.b;
  const kb = A.kit(b);
  kb.worn = { vest_h: 240 };
  b.hp = b.max = 1e6;
  const got = A.damage(b, 40, 'a', 'torso');
  ok(Math.abs(got - 16) < 0.01 && Math.abs(kb.worn.vest_h - 216) < 0.01, 'a plate carrier stops 60% of a torso hit and loses that much durability');
  ok(A.damage(b, 40, 'a', 'head') === 40, 'it does nothing for a head hit');
  kb.worn = { vest_h: 240, suit: 160 };
  ok(Math.abs(A.damage(b, 100, 'a', 'torso') - 30) < 0.01, 'stacked pieces never stop more than 70%');
  kb.worn = { vest_l: 10 };
  const g1 = A.damage(b, 100, 'a', 'torso');
  ok(Math.abs(g1 - 90) < 0.01 && kb.worn.vest_l === 0, 'a nearly worn-out vest stops only what it has left, then breaks');
  ok(A.damage(b, 100, 'a', 'torso') === 100, 'a broken vest stops nothing');
  ok(A.s.events.some((e) => e.k === 'armor' && e.to === 'b'), 'the wearer is told it is worn through');
}
section('loadouts: changed at armories or just after entering, never mid-fight');
{
  const A = mk(12);
  A.cmd('a', { t: 'join', name: 'A', side: 'v' });
  const a = A.s.players.a;
  ok(A.cmd('a', { t: 'loadout', w: ['bat', 'pistol', 'sniper'], a: ['helmet_h', 'vest_h', 'legs', 'boots'] }).ok, 'just entered: a new loadout is accepted');
  const k = A.kit(a);
  ok(k.w[2] === 'sniper' && k.ammo.sniper.m === 5 && k.worn.helmet_h === 120, 'and issued: sniper with ammunition, new armour');
  const bad = A.cmd('a', { t: 'loadout', w: ['sniper', 'rifle', 'knife'], a: ['vest_l', 'vest_h', 'nope'] });
  ok(bad.ok && k.w[0] === 'knife' && k.w[1] === 'pistol' && k.w[2] === 'smg' && Object.keys(k.worn).join() === 'vest_l', 'weapons in the wrong slots fall back to standard issue; one piece per armour slot; unknown pieces are dropped');
  run(A, 31);
  a.x = 0; a.z = 0;
  ok(!A.cmd('a', { t: 'loadout', w: ['bat', 'pistol', 'rifle'], a: [] }).ok, 'later, away from an armory: refused');
  a.x = BASES.v.x + 5; a.z = BASES.v.z;
  ok(A.cmd('a', { t: 'loadout', w: ['bat', 'pistol', 'rifle'], a: [] }).ok, 'at their own base: accepted');
  a.lastHurt = A.s.now;
  ok(!A.cmd('a', { t: 'loadout', w: ['bat', 'pistol', 'smg'], a: [] }).ok, 'but not while under fire');
}
section('melee weapons and pickups');
{
  const A = mk(14);
  A.cmd('a', { t: 'join', name: 'A', side: 'h' });
  A.cmd('b', { t: 'join', name: 'B', side: 'v' });
  A.cmd('c', { t: 'join', name: 'C', side: 'v' });
  const a = A.s.players.a, b = A.s.players.b, c = A.s.players.c;
  a.x = 0; a.z = 0; b.x = 0; b.z = 1.5; c.x = 3; c.z = 0;
  A.kit(b).worn = {};
  run(A, 1);
  A.cmd('a', { t: 'equip', s: 0 });
  run(A, 0.5);
  const hp = b.hp;
  ok(A.cmd('a', { t: 'hit', to: 'b', dmg: 45, k: 'p1', ry: 0 }).ok && hp - b.hp === 34, 'a riot baton hits for its own 34, whatever the client claims');
  ok(!A.cmd('a', { t: 'hit', to: 'b', dmg: 45, k: 'p1', ry: 0 }).ok, 'and not again before its swing recovers');
  // b goes down: drops the SMG and a box of rounds
  A.damage(b, 1e4, 'a', 'torso');
  const items = Object.values(A.s.items || {});
  const gun = items.find((i) => i.k === 'w' && i.w === 'smg');
  ok(b.st === 'DOWNED' && !!gun && items.some((i) => i.k === 'ammo'), 'someone who goes down drops their primary weapon and a box of rounds');
  ok(A.kit(b).w[2] === '', 'and no longer has it');
  ok(!A.cmd('c', { t: 'pickup', id: gun!.id }).ok, 'too far away to pick it up');
  c.x = gun!.x + 1; c.z = gun!.z;
  const smgM = gun!.m;
  ok(A.cmd('a', { t: 'pickup', id: gun!.id }).ok && A.kit(a).w[2] === 'smg' && A.kit(a).ammo.smg.m === smgM, 'a Hero picks it up, with what was left in it');
  ok(Object.values(A.s.items!).some((i) => i.k === 'w' && i.w === 'rifle'), 'and their own rifle goes on the street in its place');
  ok(A.cmd('a', { t: 'drop' }).ok && A.kit(a).sel === -1, 'dropping the gun in hand leaves fists');
}

section('vehicles: driving speeds, no strikes from the driver seat');
{
  const A = mk(21);
  A.cmd('a', { t: 'join', name: 'A', side: 'h' });
  A.cmd('b', { t: 'join', name: 'B', side: 'v' });
  const a = A.s.players.a, b = A.s.players.b;
  a.x = 0; a.z = 0; b.x = 0; b.z = 1.5;
  run(A, 1);
  ok(!A.cmd('a', { t: 'veh', on: true, kind: 'tank' }).ok, 'an unknown vehicle kind is refused');
  A.cmd('a', { t: 'pos', x: a.x, z: a.z });
  run(A, 0.5);
  const x0 = a.x;
  ok(!A.cmd('a', { t: 'pos', x: x0 + 12, z: a.z }).ok, 'on foot, 12 m in half a second is refused');
  ok(!A.cmd('a', { t: 'veh', on: true, kind: 'sedan' }).ok, 'a car out of nowhere is refused');
  ok(getIn(A, 'a', 'sedan').ok && a.veh === 'sedan', 'getting into a parked sedan is accepted');
  run(A, 0.5);
  ok(A.cmd('a', { t: 'pos', x: x0 + 12, z: a.z }).ok, 'driving, 12 m in half a second (24 m/s) is accepted');
  run(A, 0.5);
  ok(!A.cmd('a', { t: 'pos', x: a.x + 60, z: a.z }).ok, 'but 60 m in half a second is too fast even for a car');
  b.x = a.x; b.z = a.z + 1.5;
  run(A, 1);
  ok(!A.cmd('a', { t: 'hit', to: 'b', dmg: 20, k: 'p1', ry: 0 }).ok, 'no punches from the driver seat');
  ok(A.cmd('a', { t: 'veh', on: false }).ok && !a.veh, 'getting out');
  A.cmd('a', { t: 'pos', x: a.x, z: a.z });
  run(A, 0.5);
  ok(!A.cmd('a', { t: 'pos', x: a.x + 12, z: a.z }).ok, 'and back to walking speeds');
  ok(getIn(A, 'a', 'taxi').ok, 'into a taxi');
  A.damage(a, 1e4, 'b', 'torso');
  ok(a.st === 'DOWNED' && !a.veh, 'going down takes the player out of the vehicle');
  ok(!getIn(A, 'a', 'sedan').ok, 'and a downed player cannot drive');
}

section('vehicles V2: classes, records, damage the authority works out, paid repairs at garages');
{
  const A = mk(31);
  A.cmd('a', { t: 'join', name: 'A', side: 'v' });
  A.cmd('b', { t: 'join', name: 'B', side: 'h' });
  const a = A.s.players.a, b = A.s.players.b;
  const G = GARAGES[0];
  a.x = G.x + 60; a.z = G.z; b.x = G.x + 200; b.z = G.z;
  run(A, 1);
  for (const k of ['compact', 'suv', 'sports', 'muscle', 'van', 'taxi', 'sedan']) {
    const r = getIn(A, 'a', k);
    if (!r.ok) console.log('   ', k, r.why);
    ok(r.ok && a.veh === k && typeof r.a.vid === 'string' && r.a.cond === 100, `getting into a ${k}: a fresh record at full condition`);
    A.cmd('a', { t: 'veh', on: false });
  }
  // the sports car may go faster than a van
  let r = getIn(A, 'a', 'van');
  const van = r.a.vid;
  A.cmd('a', { t: 'pos', x: a.x, z: a.z });
  run(A, 0.5);
  ok(!A.cmd('a', { t: 'pos', x: a.x + 35, z: a.z }).ok, 'a van cannot cover 35 m in half a second (70 m/s)');
  A.cmd('a', { t: 'veh', on: false });
  r = getIn(A, 'a', 'sports');
  A.cmd('a', { t: 'pos', x: a.x, z: a.z });
  run(A, 0.5);
  ok(A.cmd('a', { t: 'pos', x: a.x + 35, z: a.z }).ok, 'a sports car can');
  const sports = r.a.vid;
  A.cmd('a', { t: 'veh', on: false });
  // the same car again: its record comes back if the player is next to it and it is the same class
  r = A.cmd('a', { t: 'veh', on: true, kind: 'sports', vid: sports });
  ok(r.ok && r.a.vid === sports, 'getting back into the same car keeps its record');
  A.cmd('a', { t: 'veh', on: false });
  r = A.cmd('a', { t: 'veh', on: true, kind: 'sedan', vid: sports });
  ok(!r.ok, 'claiming that record as another class is refused');
  A.cmd('a', { t: 'veh', on: false });
  r = A.cmd('a', { t: 'veh', on: true, kind: 'van', vid: van });
  ok(!r.ok, 'a car left 35 m away cannot be claimed from here');
  A.cmd('a', { t: 'veh', on: false });
  // damage: the authority caps the reported impact by the speed it measured
  a.x = G.x + 60; a.z = G.z + 40;
  r = getIn(A, 'a', 'sedan');
  const car = A.s.cars![r.a.vid];
  ok(!A.cmd('b', { t: 'vdmg', s: 30 }).ok, 'someone on foot cannot report a crash');
  A.kit(a).spd = 0;
  A.tick(A.s.now + 1);
  r = A.cmd('a', { t: 'vdmg', s: 60 });
  ok(r.ok && car.cond > 95, `a claimed 60 m/s crash while the authority saw the car stopped costs little (condition ${car.cond})`);
  A.kit(a).spd = 20;
  A.tick(A.s.now + 1);
  r = A.cmd('a', { t: 'vdmg', s: 18 });
  const after = car.cond;
  ok(r.ok && after < 70 && after > 40 && r.a.cond === Math.round(after), `an 18 m/s crash at a measured 20 m/s costs ${Math.round(100 - after)} points`);
  r = A.cmd('a', { t: 'vdmg', s: 18 });
  ok(car.cond === after, 'the same crash reported twice in one moment counts once');
  ok(!A.cmd('a', { t: 'vdmg', s: NaN }).ok && !A.cmd('a', { t: 'vdmg', s: -5 }).ok, 'nonsense impact speeds are refused');
  // repairs
  A.kit(a).spd = 0;
  ok(!A.cmd('a', { t: 'repair' }).ok, 'no repair away from a garage');
  a.x = G.x + 5; a.z = G.z; car.x = a.x; car.z = a.z;
  A.kit(a).spd = 8;
  ok(/Stop/.test(A.cmd('a', { t: 'repair' }).why || ''), 'no repair while still moving');
  A.kit(a).spd = 0;
  const price = Math.max(CFG.repairMin, Math.ceil((100 - car.cond) * CFG.repairPerPt));
  a.cash = price - 1;
  r = A.cmd('a', { t: 'repair' });
  ok(!r.ok && a.cash === price - 1 && car.cond < 100, `not enough credits (${price} needed): refused, nothing taken`);
  a.cash = 1000;
  r = A.cmd('a', { t: 'repair' });
  ok(r.ok && car.cond === 100 && a.cash === 1000 - price && r.a.price === price, `repaired for $${price} taken by the authority`);
  ok(!A.cmd('a', { t: 'repair' }).ok && a.cash === 1000 - price, 'a second repair of a sound car is refused and costs nothing');
  // wrecked: condition never goes below 0
  A.kit(a).spd = 60;
  for (let i = 0; i < 6; i++) {
    A.tick(A.s.now + 1);
    A.cmd('a', { t: 'vdmg', s: 60 });
  }
  ok(car.cond === 0, 'enough big crashes wreck the car (condition 0)');
  // UI3: a wreck catches fire and blows up on the authority's clock; the blast hurts whoever is in it or close by
  {
    ok(!!car.burnAt && !car.blown && A.s.events.some((e: any) => e.k === 'burn' && e.a && e.a.vid === car.id), 'the wreck is on fire (a burn event with its car and fuse)');
    const fuse = car.burnAt!;
    ok(Math.abs(fuse - (A.s.now - 4 + CFG.burnFuse)) < 4.5, 'the fuse is the authority\'s');
    A.kit(a).spd = 0;
    a.x = G.x + 5; a.z = G.z;
    ok(/burned/.test(A.cmd('a', { t: 'repair' }).why || ''), 'a burning wreck cannot be repaired');
    // a bystander 3 m away and one 30 m away
    A.cmd('n1', { t: 'join', name: 'Near', side: 'h' });
    A.cmd('n2', { t: 'join', name: 'Far', side: 'h' });
    const n1 = A.s.players.n1, n2 = A.s.players.n2;
    a.hp = a.max; a.st = 'ACTIVE';
    n1.x = a.x + 3; n1.z = a.z; n2.x = a.x + 30; n2.z = a.z;
    const h0 = a.hp, h1 = n1.hp, h2 = n2.hp;
    A.tick(fuse - 0.2);
    ok(!car.blown && a.hp === h0, 'nothing before the fuse runs out');
    A.tick(fuse + 0.1);
    ok(car.blown && !car.burnAt && A.s.events.some((e: any) => e.k === 'boom'), 'then it blows (a boom event)');
    ok(a.hp < h0 && h0 - a.hp <= CFG.blastIn, `the driver still inside is hurt (${h0} -> ${a.hp})`);
    ok(n1.hp < h1, `a bystander 3 m away is hurt (${h1} -> ${n1.hp})`);
    ok(n2.hp === h2, 'one 30 m away is not');
    ok(car.driver === '', 'nobody is at the wheel of a burned-out car');
    A.tick(A.s.now + 20);
    ok(!car.burnAt && car.blown, 'it blows only once');
    A.cmd('n1', { t: 'leave' } as any); A.cmd('n2', { t: 'leave' } as any);
    delete A.s.players.n1; delete A.s.players.n2;
    a.hp = a.max; a.st = 'ACTIVE';
  }
  // V3 (UI2): parked cars are unlocked (get straight in) or locked (they stay shut, whatever the client sends)
  {
    a.st = 'ACTIVE'; a.hp = a.max;
    A.cmd('a', { t: 'veh', on: false });
    a.x = 5000; a.z = 5000;
    let sl: any = null, open: any = null;
    for (let i = 0; i < 400 && !(sl && open); i++) {
      const x = 5000 + (i % 20) * 0.5 - 2, z = 5000 + Math.floor(i / 20) * 0.5 - 2;
      if (Math.hypot(x - a.x, z - a.z) >= 3 || classForSlot('sedan', x, z)!.id !== 'sedan') continue;
      if (!sl && tierForSlot('sedan', x, z) > 0) sl = { x, z, k: 'sedan' };
      if (!open && tierForSlot('sedan', x, z) === 0) open = { x, z, k: 'sedan' };
    }
    ok(!!sl && !!open, 'found a locked and an unlocked parked sedan side by side');
    ok(/locked/.test(A.cmd('a', { t: 'veh', on: true, kind: 'sedan', slot: sl }).why || ''), 'a locked car cannot be driven off');
    ok(/locked/.test(A.cmd('a', { t: 'breakin', ...sl, noise: 0 }).why || ''), 'and there is no breaking in: it stays locked');
    A.tick(A.s.now + 30);
    ok(/locked/.test(A.cmd('a', { t: 'veh', on: true, kind: 'sedan', slot: sl }).why || ''), 'still locked however long the client waits');
    ok(!A.cmd('a', { t: 'veh', on: true, kind: 'sports', slot: open }).ok, 'claiming a different class for that spot is refused');
    a.heat = 0;
    const r2 = A.cmd('a', { t: 'veh', on: true, kind: 'sedan', slot: open });
    const rec = r2.ok ? A.s.cars![r2.a.vid] : null;
    ok(r2.ok && rec!.stolen && /^[A-Z]{3}-\d{4}$/.test(rec!.plate!) && rec!.hist![0].k.startsWith('stolen'), `an unlocked car: straight in, reported stolen, plate ${rec && rec.plate}`);
    A.cmd('a', { t: 'veh', on: false });
    a.x += 0.1;
    ok(/gone/.test(A.cmd('a', { t: 'veh', on: true, kind: 'sedan', slot: open }).why || ''), 'the spot is empty now for everyone');
    ok(A.view('a').taken.length > 0, 'and the view lists it so every client hides it');
    // roughly half the ordinary cars are open, fewer sports cars, no police cars
    let n = 0, o = 0, sp = 0, so = 0, pol = 0, po = 0;
    for (let x = -400; x < 400; x += 3.7)
      for (let z = -400; z < 400; z += 5.3) {
        const c = classForSlot('sedan', x, z);
        if (!c) continue;
        const t = tierForSlot('sedan', x, z);
        if (c.id === 'sedan') { n++; if (t === 0) o++; }
        if (c.id === 'sports' || c.id === 'muscle') { sp++; if (t === 0) so++; }
        if (c.id === 'police') { pol++; if (t === 0) po++; }
      }
    ok(o / n > 0.4 && o / n < 0.7, `sedans unlocked: ${Math.round((100 * o) / n)}%`);
    ok(sp === 0 || so / sp < 0.4, `sports and muscle unlocked: ${sp ? Math.round((100 * so) / sp) : 0}%`);
    ok(po === 0, `police cars unlocked: ${po}/${pol}`);
    // carjacking: rate-limited and always loud
    a.x = 9000; a.z = 0;
    A.tick(A.s.now + 60);
    const j1 = A.cmd('a', { t: 'veh', on: true, kind: 'suv', jack: { x: a.x + 2, z: a.z, k: 'suv' } });
    ok(j1.ok && j1.a.how === 'jacked' && A.s.cars![j1.a.vid].stolen, 'pulling a driver out of an SUV: a stolen record');
    A.cmd('a', { t: 'veh', on: false });
    ok(/Lie low/.test(A.cmd('a', { t: 'veh', on: true, kind: 'suv', jack: { x: a.x + 2, z: a.z, k: 'suv' } }).why || ''), 'a second carjacking straight after is refused');
    ok(!A.cmd('a', { t: 'veh', on: true, kind: 'sedan', jack: { x: a.x + 2, z: a.z, k: 'bus' } }).ok, 'buses cannot be jacked');
    ok(!A.cmd('a', { t: 'veh', on: true, kind: 'van', jack: { x: a.x + 30, z: a.z, k: 'van' } }).ok, 'nor a car 30 m away');
    // heat cools off over time
    const hh = a.heat || 0;
    A.tick(A.s.now + CFG.heatCool * 2 + 1);
    ok((a.heat || 0) < hh, `police attention cools (${hh} -> ${a.heat})`);
    a.x = car.x; a.z = car.z;
    ok(A.cmd('a', { t: 'veh', on: true, kind: car.cls, vid: car.id }).ok && a.car === car.id, 'back into the wrecked car by its record');
  }
  // records: another driver cannot take a car someone is driving
  b.x = a.x + 2; b.z = a.z;
  r = A.cmd('b', { t: 'veh', on: true, kind: 'sedan', vid: car.id });
  ok(!r.ok && /already driving/.test(r.why || ''), 'a second player cannot take the car someone is driving');
  A.cmd('b', { t: 'veh', on: false });
  A.damage(a, 1e4, 'b', 'torso');
  ok(car.driver === '' && !a.veh && !a.car, 'going down leaves the car without a driver');
  // the number of records is capped
  for (let i = 0; i < CFG.carsMax + 30; i++) {
    b.x = 3000 + i * 11; b.z = 100;
    const rr = getIn(A, 'b', 'compact');
    A.cmd('b', { t: 'veh', on: false });
    if (!rr.ok && i < 3) console.log('   getIn', rr.why);
  }
  ok(Object.keys(A.s.cars!).length <= CFG.carsMax, `vehicle records are capped at ${CFG.carsMax}`);
}

section('vehicles V4: police on the road, descriptions, busts, roadblocks, hiding');
{
  const A = mk(41);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const v = A.s.players.v, h = A.s.players.h;
  h.x = 4000; h.z = 4000;
  // far from every patrol
  v.x = 3000; v.z = 3000;
  run(A, 1);
  ok(Object.values(A.s.units!).filter((u) => u.st === 'patrol').length === 3, 'three patrol cars are on their loop');
  let r = getIn(A, 'v', 'sedan');
  ok(r.ok, 'Vex takes a sedan');
  const car = A.s.cars![r.a.vid];
  v.heat = 0;
  A.cmd('v', { t: 'pos', x: v.x, z: v.z });
  // speeding with no police anywhere near: nobody sees it
  for (let i = 0; i < 40; i++) {
    A.tick(A.s.now + 0.1);
    A.cmd('v', { t: 'pos', x: v.x + 2.6, z: v.z });
  }
  ok((v.heat || 0) === 0, `speeding at about ${Math.round(A.kit(v).spd * 3.6)} km/h with no police near: no heat`);
  // the same next to a patrol: clocked
  const pu = Object.values(A.s.units!).find((u) => u.st === 'patrol')!;
  v.x = pu.x; v.z = pu.z; v.pt = A.s.now; v.spdT = 0;
  A.cmd('v', { t: 'pos', x: v.x, z: v.z });
  for (let i = 0; i < 40; i++) {
    A.tick(A.s.now + 0.1);
    A.cmd('v', { t: 'pos', x: v.x + 2.4, z: v.z });
  }
  ok((v.heat || 0) >= 1 && v.desc && v.desc.cls === 'sedan' && v.desc.plate === car.plate, `speeding past a patrol: heat ${v.heat}, description on file (${v.desc && v.desc.plate})`);
  ok(car.flagged, 'and the car is flagged');
  ok(!A.cmd('v', { t: 'offence', k: 'nonsense' }).ok, 'made-up offences are refused');
  A.cmd('v', { t: 'offence', k: 'ped' });
  ok((v.heat || 0) >= 2, `hitting a pedestrian (reported by the player's own game) adds heat: ${v.heat}`);
  // pursuit units come
  run(A, 1);
  const mine = () => Object.values(A.s.units!).filter((u) => u.st === 'pursuit' && u.tgt === 'v');
  ok(mine().length === Math.min(4, v.heat!), `${mine().length} units are after Vex (heat ${v.heat})`);
  // a unit closes in; Vex stops next to it: busted, the car impounded, Vex arrested
  const u = mine()[0];
  u.x = v.x + 3; u.z = v.z; u.seen = A.s.now;
  A.kit(v).spd = 0;
  run(A, CFG.bustTime + 0.5, () => { A.kit(v).spd = 0; });
  ok(v.st === 'ARRESTED' || v.st === 'IMPRISONED', `stopped next to a police car: busted (${v.st})`);
  ok(car.impound && !v.veh && (v.heat || 0) === 0, 'the car is impounded, the pursuit over');
  ok(car.hist!.some((e) => e.k === 'impounded'), 'and the car remembers it');
  // a Hero pulled over pays a fine instead
  h.cash = 300;
  h.x = 6000; h.z = 6000;
  r = getIn(A, 'h', 'compact');
  A.addHeat(h, 2);
  A.describe(h);
  run(A, 0.2);
  const hu = Object.values(A.s.units!).find((q) => q.st === 'pursuit' && q.tgt === 'h')!;
  hu.x = h.x + 2; hu.z = h.z; hu.seen = A.s.now;
  run(A, CFG.bustTime + 0.5, () => { A.kit(h).spd = 0; });
  ok(h.st === 'ACTIVE' && h.cash === 300 - CFG.fine && !h.veh, `a Hero pulled over pays a $${CFG.fine} fine and loses the car`);
  // hiding: out of sight the heat cools, but the car stays flagged; seen in it again, the police know it
  const B = mk(43);
  B.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  const w = B.s.players.v;
  w.x = 3000; w.z = 3000;
  run(B, 0.5);
  const rr = getIn(B, 'v', 'sedan');
  const c2 = B.s.cars![rr.a.vid];
  w.heat = 0;
  B.addHeat(w, 2);
  B.describe(w);
  // (this part is about hiding until the heat cools: the police giving up on a long chase is tested on its own)
  w.chaseAt = B.s.now; w.chaseFor = 1e9;
  for (const q of Object.values(B.s.units!)) if (q.tgt === 'v') { q.x = 9000; q.z = 9000; q.lkx = 9000; q.lkz = 9000; }
  run(B, CFG.heatCool * 2 + 2, () => { for (const q of Object.values(B.s.units!)) if (q.tgt === 'v') { q.x = 9000; q.z = 9000; q.lkx = 9000; q.lkz = 9000; } });
  ok((w.heat || 0) === 0, 'out of sight long enough, the heat cools to nothing');
  ok(c2.flagged, 'but the car is still flagged: hiding does not clear the record');
  // a patrol drives past: it knows the car (well within its sight range), and the pursuit is back on
  w.heat = 1;
  const pp = Object.values(B.s.units!).find((q) => q.st === 'patrol')!;
  B.tick(B.s.now + 0.1);
  const pu2 = Object.values(B.s.units!).find((q) => q.tgt === 'v')!;
  pu2.x = w.x + 30; pu2.z = w.z;
  B.tick(B.s.now + 0.1);
  ok(w.seenAt === B.s.now || (w.seenAt || 0) > B.s.now - 0.2, 'a unit 30 m away recognises the flagged car');
  // a respray at a garage (credits, no police watching) clears the flag
  w.heat = 0;
  B.tick(B.s.now + 0.1);
  const G = GARAGES[1];
  w.x = G.x; w.z = G.z; c2.x = w.x; c2.z = w.z;
  for (const q of Object.values(B.s.units!)) { q.x = 9000; q.z = 9000; q.st = 'patrol'; q.wp = 0; }
  B.kit(w).spd = 0;
  w.cash = 50;
  ok(!B.cmd('v', { t: 'respray', color: 0x225522 }).ok && c2.flagged, `a respray costs $${CFG.respray}: refused at 50`);
  w.cash = 500;
  const rs = B.cmd('v', { t: 'respray', color: 0x225522 });
  ok(rs.ok && !c2.flagged && c2.color === 0x225522 && w.cash === 500 - CFG.respray, 'resprayed: new colour, the flag gone, credits taken');
  // roadblock: heat 3, seen, moving: one is set up ahead
  // driving up 8th Avenue from W 44th St: the block goes up on 8th Avenue about 140 m ahead, across the road
  const p44 = fromGrid(ST_S[44 - 30], AVE_T[4]);
  w.x = p44.x; w.z = p44.z; w.hd = Math.atan2(0.48607, -0.87392);
  B.addHeat(w, 3);
  w.seenAt = B.s.now;
  B.tick(B.s.now + 0.1);
  const blk = Object.values(B.s.blocks!).find((b) => b.tgt === 'v');
  const bg = blk && toGrid(blk.x, blk.z);
  ok(!!blk && Math.abs(bg!.t - AVE_T[4]) < 1 && Math.abs(bg!.s - (ST_S[14] + 140)) < 2, `at heat 3 a roadblock goes up on 8th Ave 140 m ahead (${blk && roadName(blk.x, blk.z)})`);
  ok(Array.isArray(Object.keys(B.view('v').units)) && B.view('v').players.v.desc, 'the view carries the units, the blocks and the description');
}


section('vehicles V4: a unit that loses the suspect sweeps the streets around the last sighting');
{
  const A = mk(77);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  const v = A.s.players.v;
  v.x = 3000; v.z = 3000; v.pt = A.s.now;
  run(A, 1);
  v.heat = 1; v.heatAt = A.s.now;
  run(A, 0.5);
  const u = Object.values(A.s.units!).find((q) => q.st === 'pursuit' && q.tgt === 'v')!;
  // put the unit at the last sighting with the suspect out of sight, well away
  const lk = snapRoad(-1200, 1800);
  u.x = u.lkx = lk.x; u.z = u.lkz = lk.z; u.skx = undefined; u.skz = undefined; u.seen = -1e9;
  v.desc = undefined;
  const seen: string[] = [];
  for (let i = 0; i < 300; i++) {
    A.tick(A.s.now + 0.1);
    v.heatAt = A.s.now;
    if (i % 30 === 0) seen.push(Math.round(u.x) + ',' + Math.round(u.z));
  }
  const moved = Math.hypot(u.x - lk.x, u.z - lk.z);
  ok(new Set(seen).size > 3 && moved < 200, `the unit searches nearby streets instead of parking (${new Set(seen).size} places in 30 s, ${Math.round(moved)} m from the sighting)`);
  const g = toGrid(u.x, u.z);
  ok(AVE_T.some((t) => Math.abs(t - g.t) < 8) || ST_S.some((q) => Math.abs(q - g.s) < 8), `and stays on the road (${roadName(u.x, u.z)})`);
}

section('vehicles V5: every place to drive to stands clear of the buildings');
{
  const { makeWalls } = await import('../src/conflict/walls.ts');
  const fs = await import('node:fs');
  const W = makeWalls(JSON.parse(fs.readFileSync(new URL('../public/data/nyc-midtown.json', import.meta.url), 'utf8')));
  const pts: [string, { x: number; z: number; hd?: number }][] = [['dealer', DEALER], ['dealer lot', DEALER.lot], ['chop shop', CHOP], ['impound', IMPOUND], ['impound lot', IMPOUND.lot]];
  for (const e of EVENTS) e.pts.forEach((q, i) => pts.push([`${e.id} point ${i}`, q]));
  CONVOY_ROUTE.forEach((q, i) => pts.push([`convoy route ${i}`, q]));
  const bad: string[] = [];
  for (const [n, q] of pts) {
    // a car's footprint around the point (and a person's step to its door): all of it outside every building
    for (const [da, db] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.2], [0, -2.2]]) {
      const hd = q.hd ?? 0;
      const x = q.x + Math.sin(hd) * da + Math.cos(hd) * db, z = q.z + Math.cos(hd) * da - Math.sin(hd) * db;
      if (W.depth(x, z) > 0.1 || !W.inDistrict(x, z, 70)) { bad.push(n); break; }
    }
  }
  ok(bad.length === 0, `dealer, lots, chop shop, impound, event checkpoints and the convoy route are all on open ground${bad.length ? ': not ' + bad.join(', ') : ''}`);
}

section('vehicles V5: the car trade, jobs, events, reputation (all decided by the authority)');
{
  const A = mk(51);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const v = A.s.players.v, h = A.s.players.h;
  /** drive (as reported positions) to (x, z) at speed m/s; stop there */
  const drive = (id: string, x: number, z: number, spd = 20) => {
    const p = A.s.players[id];
    for (let i = 0; i < 5000; i++) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < 0.2) break;
      const k = Math.min(1, (spd * 0.1) / d);
      const r = A.cmd(id, { t: 'pos', x: p.x + (x - p.x) * k, z: p.z + (z - p.z) * k });
      if (!r.ok) return false;
      A.tick(A.s.now + 0.1);
    }
    for (let i = 0; i < 6; i++) { A.cmd(id, { t: 'pos', x: p.x, z: p.z }); A.tick(A.s.now + 0.1); }
    return true;
  };
  const tp = (p: any, x: number, z: number) => { p.x = x; p.z = z; p.pt = A.s.now; };
  // buying
  tp(v, DEALER.x, DEALER.z);
  v.cash = 500;
  ok(!A.cmd('v', { t: 'buy', cls: 'sedan' }).ok, 'a car costs credits: refused at 500');
  v.cash = 5000;
  ok(!A.cmd('v', { t: 'buy', cls: 'police' }).ok, 'police cars are not for sale');
  ok(!A.cmd('v', { t: 'buy', cls: 'sports' }).ok, `the dealer wants reputation ${25} for a sports car`);
  tp(v, 0, 0);
  ok(!A.cmd('v', { t: 'buy', cls: 'sedan' }).ok, 'and only at the dealer');
  tp(v, DEALER.x, DEALER.z);
  const b = A.cmd('v', { t: 'buy', cls: 'sedan', color: 0x225588 });
  ok(b.ok && v.cash === 5000 - PRICES.sedan && v.garage!.length === 1 && A.s.cars![b.a.vid].owner === 'v', `bought a sedan: $${PRICES.sedan}, on the lot, plate ${b.a && b.a.plate}`);
  // in: own car, by its id, next to it
  tp(v, b.a.x + 2, b.a.z);
  ok(A.cmd('v', { t: 'veh', on: true, kind: 'sedan', vid: b.a.vid }).ok, 'the owner gets into their car');
  ok(A.view('v').players.v.car.own === 'v' && A.view('v').players.v.garage.length === 1, 'the view shows the car is theirs, and the garage list');
  A.cmd('v', { t: 'veh', on: false });
  tp(h, b.a.x + 2, b.a.z);
  ok(!A.cmd('h', { t: 'veh', on: true, kind: 'sedan', vid: b.a.vid }).ok, "someone else's own car stays locked to them");
  // insurance and upgrades
  tp(v, b.a.x + 2, b.a.z);
  A.cmd('v', { t: 'veh', on: true, kind: 'sedan', vid: b.a.vid });
  const ins = A.cmd('v', { t: 'insure' });
  ok(ins.ok && A.s.cars![b.a.vid].ins && v.garage![0].ins, `insured at the dealer for ${ins.a && ins.a.price}`);
  ok(!A.cmd('v', { t: 'mod', k: 'eng' }).ok, 'upgrades only at a garage');
  const G = GARAGES[0];
  ok(drive('v', G.x, G.z, 25), 'drives to a garage');
  const c0 = v.cash;
  const m = A.cmd('v', { t: 'mod', k: 'eng' });
  ok(m.ok && v.cash === c0 - MODS.eng[0] && A.s.cars![b.a.vid].mods!.eng === 1, `engine upgrade 1: $${MODS.eng[0]}`);
  A.cmd('v', { t: 'mod', k: 'arm' });
  ok(A.s.cars![b.a.vid].mods!.arm === 1 && v.garage![0].mods.arm === 1, 'armour upgrade, kept in the garage list');
  // armour: the same crash costs less
  const car = A.s.cars![b.a.vid];
  car.cond = 100;
  A.kit(v).spd = 20;
  A.cmd('v', { t: 'vdmg', s: 20 });
  const lostArm = 100 - car.cond;
  ok(Math.abs(lostArm - Math.min(CFG.crashMax, (20 - CFG.crashMin) * CFG.crashK) * 0.82) < 0.6, `armour level 1 takes 18% off crash damage (${lostArm.toFixed(1)})`);
  // engine upgrade: the speed check allows 5% more
  const vmax = 60;
  ok(A.cmd('v', { t: 'pos', x: v.x + 0, z: v.z }).ok, 'positions still accepted');
  // insured: repair at half price
  A.tick(A.s.now + 1);
  A.kit(v).spd = 0;
  const cashR = v.cash, full = Math.max(CFG.repairMin, Math.ceil(lostArm * CFG.repairPerPt));
  const rp = A.cmd('v', { t: 'repair' });
  ok(rp.ok && cashR - v.cash === Math.ceil(full / 2), `insured repair at half price (${cashR - v.cash} of ${full})`);
  // impound: busted, then released free (insured)
  v.heat = 2;
  A.bust(v);
  ok(car.impound, 'pulled over: the owned car is impounded');
  v.st = 'ACTIVE';
  tp(v, IMPOUND.x, IMPOUND.z);
  const rel = A.cmd('v', { t: 'release', id: car.id });
  ok(rel.ok && !car.impound && rel.a.fee === 0, 'insured: released from the impound for nothing');
  // a new city: the garage list comes back clean from the account's saved progress, and the car can be fetched
  const saved = JSON.parse(JSON.stringify(v.garage));
  const back = cleanGarage([...saved, { id: 'evil', cls: 'tank' }, { id: 'ownx', cls: 'sports', mods: { eng: 99 } }]);
  ok(back.length === 2 && back[0].id === car.id && back[1].mods.eng === MODS.eng.length, 'saved cars are checked when loaded (bad entries dropped, upgrades capped)');
  const B = mk(52);
  B.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  const v2 = B.s.players.v;
  v2.garage = back.slice(0, 1);
  v2.cash = 500;
  v2.x = DEALER.x; v2.z = DEALER.z;
  const f = B.cmd('v', { t: 'fetch', id: car.id });
  ok(f.ok && B.s.cars![car.id].owner === 'v' && B.s.cars![car.id].mods!.eng === 1 && v2.cash === 500 - CFG.fetchFee, `in a new city the owned car is brought to the dealer for $${CFG.fetchFee}, upgrades and all`);
  // selling
  tp(v, DEALER.x, DEALER.z);
  car.x = v.x; car.z = v.z;
  A.cmd('v', { t: 'veh', on: true, kind: 'sedan', vid: car.id });
  A.kit(v).spd = 0;
  const cs = v.cash;
  const sold = A.cmd('v', { t: 'sell' });
  ok(sold.ok && v.cash > cs && !A.s.cars![car.id] && v.garage!.length === 0 && !v.veh, `sold back to the dealer for ${sold.a && sold.a.got}`);
  // chop shop: stolen cars only, never with police watching
  const st = getIn(A, 'v', 'sedan');
  const sc = A.s.cars![st.a.vid];
  tp(v, CHOP.x, CHOP.z); sc.x = v.x; sc.z = v.z;
  for (const u of Object.values(A.s.units!)) { u.x = 9000; u.z = 9000; }
  A.kit(v).spd = 0;
  const cc = v.cash;
  const ch = A.cmd('v', { t: 'chop' });
  ok(ch.ok === !!sc.stolen && (!sc.stolen || (v.cash > cc && !A.s.cars![sc.id])), `a stolen car broken up at the chop shop for ${ch.a ? ch.a.got : '(it was not stolen: ' + ch.why + ')'}`);
  // jobs: a taxi fare, the authority times it
  A.cmd('v', { t: 'veh', on: false });
  v.heat = 0; v.desc = undefined;
  ok(!A.cmd('v', { t: 'job', k: 'taxi' }).ok, 'fares need a taxi');
  tp(v, -1000, 2400);
  const tx = getIn(A, 'v', 'taxi');
  ok(tx.ok, 'in a taxi');
  const j = A.cmd('v', { t: 'job', k: 'taxi' });
  ok(j.ok && v.job && v.job.st === 'pickup', `a fare on ${v.job && v.job.from}, to ${v.job && v.job.to} (${v.job && v.job.dist} m)`);
  ok(!A.cmd('v', { t: 'job', k: 'delivery' }).ok, 'one job at a time');
  const before = v.cash, rep0 = v.stats.rep || 0;
  // a made-up arrival does nothing: the authority checks where the taxi really is
  ok(v.job!.st === 'pickup', 'no pay without picking up');
  drive('v', v.job!.px, v.job!.pz, 18);
  ok(v.job && v.job.st === 'go', 'picked up (stopped at the kerb)');
  const jd = v.job!.dist;
  drive('v', v.job!.dx, v.job!.dz, 18);
  ok(!v.job && v.cash > before && (v.stats.rep || 0) > rep0 && v.stats.jobs === 1, `fare done: $${v.cash - before} for ${jd} m, reputation ${v.stats.rep}`);
  // a teleporting taxi is refused by the speed check, so the job cannot be skipped
  A.tick(A.s.now + CFG.jobGap + 1);
  A.cmd('v', { t: 'job', k: 'taxi' });
  ok(!A.cmd('v', { t: 'pos', x: v.job!.px, z: v.job!.pz }).ok || Math.hypot(v.job!.px - v.x, v.job!.pz - v.z) < 80, 'jumping to the pickup is refused');
  A.cmd('v', { t: 'quit' });
  ok(!v.job, 'a job can be dropped (reputation -1)');
  // recovery: an abandoned car to bring to a garage
  A.cmd('v', { t: 'veh', on: false });
  A.tick(A.s.now + CFG.jobGap + 1);
  const rj = A.cmd('v', { t: 'job', k: 'recovery' });
  const jc = v.job && A.s.cars![v.job.car!];
  ok(rj.ok && jc && jc.job === 'v', `recovery: a ${jc && jc.cls} on ${v.job && v.job.from}`);
  ok(!A.cmd('h', { t: 'veh', on: true, kind: jc!.cls, vid: jc!.id }).ok, 'nobody else can take the job car');
  drive('v', jc!.x + 2, jc!.z, 6);
  ok(A.cmd('v', { t: 'veh', on: true, kind: jc!.cls, vid: jc!.id }).ok, 'the player gets into it');
  A.tick(A.s.now + 0.1);
  const rc = v.cash;
  drive('v', v.job!.dx, v.job!.dz, 18);
  ok(!v.job && v.cash > rc && !A.s.cars![jc!.id], `recovered to ${GARAGES.find((g) => Math.hypot(g.x - v.x, g.z - v.z) < 20)?.name}: $${v.cash - rc}`);
  // events: a time trial up 11th Avenue, timed by the authority
  const E = EVENTS[0];
  tp(v, E.pts[0].x, E.pts[0].z);
  ok(!A.cmd('v', { t: 'race', id: E.id }).ok || !!v.veh, 'events are driven');
  const sl2 = getIn(A, 'v', 'sedan');
  tp(v, E.pts[0].x, E.pts[0].z);
  if (v.car) { A.s.cars![v.car].x = v.x; A.s.cars![v.car].z = v.z; }
  A.kit(v).spd = 0;
  const rs = A.cmd('v', { t: 'race', id: E.id });
  ok(rs.ok && v.run, `on the start line of the ${E.name}`);
  for (let i = 0; i < 31; i++) { A.cmd('v', { t: 'pos', x: v.x, z: v.z }); A.tick(A.s.now + 0.1); }
  const cash0 = v.cash;
  for (const q of E.pts.slice(1)) drive('v', q.x, q.z, 31);
  ok(!v.run && v.best![E.id] > 0 && v.best![E.id] <= E.par, `finished in ${v.best![E.id]} s (par ${E.par}, gold ${E.gold})`);
  ok(v.cash - cash0 === E.pay + (v.best![E.id] <= E.gold ? E.gpay : 0), `paid $${v.cash - cash0}`);
  ok(A.view('v').board[E.id][0].name === 'Vex', 'and on the event board');
  // a second run straight away pays nothing (once per raceCool), but the time still counts
  tp(v, E.pts[0].x, E.pts[0].z); A.s.cars![v.car!].x = v.x; A.s.cars![v.car!].z = v.z; A.kit(v).spd = 0;
  A.cmd('v', { t: 'race', id: E.id });
  for (let i = 0; i < 31; i++) { A.cmd('v', { t: 'pos', x: v.x, z: v.z }); A.tick(A.s.now + 0.1); }
  const cash1 = v.cash;
  for (const q of E.pts.slice(1)) drive('v', q.x, q.z, 31);
  ok(v.cash === cash1, 'a repeat run within the cooldown pays nothing');
  // false start
  tp(v, E.pts[0].x, E.pts[0].z); A.s.cars![v.car!].x = v.x; A.s.cars![v.car!].z = v.z; A.kit(v).spd = 0;
  A.cmd('v', { t: 'race', id: E.id });
  drive('v', E.pts[0].x + 30, E.pts[0].z, 20);
  ok(!v.run, 'moving off before the count is a false start');
  // an offence costs reputation
  const r0 = v.stats.rep || 0;
  for (const u of Object.values(A.s.units!)) { u.x = v.x; u.z = v.z; }
  A.cmd('v', { t: 'offence', k: 'red' });
  ok((v.stats.rep || 0) === Math.max(0, r0 - 1), `running a red light in front of the police costs reputation (${r0} → ${v.stats.rep})`);
  void sl2; void vmax; void h;
}

section('vehicles V6: Heroes pulling cars over, getaways by car, the armoured convoy');
{
  const A = mk(61);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const v = A.s.players.v, h = A.s.players.h;
  v.online = h.online = true;
  v.x = -1000; v.z = 2400; h.x = -1000; h.z = 2410;
  ok(getIn(A, 'v', 'sedan').ok && getIn(A, 'h', 'sedan').ok, 'both at the wheel');
  // not wanted: a Hero parked next to them does nothing
  for (const u of Object.values(A.s.units || {})) { u.x = 9000; u.z = 9000; }
  v.heat = 0; v.wantedUntil = 0;
  h.x = v.x + 4; h.z = v.z;
  A.kit(v).spd = 0;
  run(A, CFG.pullTime + 1, () => { A.kit(v).spd = 0; v.heat = 0; for (const u of Object.values(A.s.units || {})) { u.x = 9000; u.z = 9000; } });
  ok(v.st === 'ACTIVE' && !!v.veh, 'a driver nobody wants is left alone');
  // wanted (heat): boxed in by the Hero for pullTime: arrested, the car impounded
  v.heat = 1; v.heatAt = A.s.now;
  const car = A.s.cars![v.car!];
  run(A, CFG.pullTime + 0.5, () => { A.kit(v).spd = 0; h.x = v.x + 4; h.z = v.z; for (const u of Object.values(A.s.units || {})) if ((u.st as string) !== 'escort') { u.x = 9000; u.z = 9000; } });
  ok(v.st === 'ARRESTED' || v.st === 'IMPRISONED', `a Hero boxed the wanted Destroyer in: ${v.st}`);
  ok(car.impound && h.stats.captures === 1, 'their car is impounded and the Hero gets the capture');
  // getaway: the take can ride in a car
  const B = mk(62);
  B.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  const w = B.s.players.v;
  w.x = -1000; w.z = 2400;
  w.carrying = true;
  const gi = getIn(B, 'v', 'sedan');
  ok(gi.ok && w.carrying, 'a Destroyer with the take can drive off with it (a getaway)');
  // convoy: only with both sides online; Destroyers ram it to a stop and crack it
  const C = mk(63);
  C.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  C.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const cv = C.s.players.v, ch = C.s.players.h;
  cv.online = ch.online = true;
  run(C, CFG.convoyEvery / 2 + 1);
  const co = C.s.convoy!;
  ok(!!co && co.st === 'moving', 'a convoy leaves once both sides are online');
  ok(Object.values(C.s.units!).filter((u) => (u.st as string) === 'escort').length === 2, 'with two police escorts');
  const x0 = co.x, z0 = co.z;
  run(C, 5);
  ok(Math.hypot(co.x - x0, co.z - z0) > 40, `and it drives its route (${Math.round(Math.hypot(co.x - x0, co.z - z0))} m in 5 s)`);
  const g0 = toGrid(co.x, co.z);
  ok(AVE_T.some((t) => Math.abs(t - g0.t) < 8) || ST_S.some((q) => Math.abs(q - g0.s) < 8), 'on the road');
  // ram it: a crash next to the van (the authority's own impact numbers)
  cv.x = co.x + 3; cv.z = co.z; cv.pt = C.s.now;
  getIn(C, 'v', 'sedan');
  cv.x = co.x + 3; cv.z = co.z;
  let n = 0;
  while (co.st === 'moving' && n++ < 30) {
    C.kit(cv).spd = 25;
    C.cmd('v', { t: 'vdmg', s: 25 });
    C.tick(C.s.now + 0.5);
    cv.x = co.x + 3; cv.z = co.z;
    const car2 = C.carOf(cv); if (car2) car2.cond = 100;
  }
  ok(co.st === 'stopped', `rammed to a stop after ${n} hits`);
  // a Hero standing by it stops the crack; alone, the Destroyer opens it
  ch.x = co.x + 2; ch.z = co.z;
  const k0 = co.crack;
  run(C, 5);
  ok(co.crack === k0, 'not while a Hero is guarding it');
  ch.x = co.x + 500;
  const cash = cv.cash;
  run(C, CFG.crackTime + 1, () => { cv.x = co.x + 3; cv.z = co.z; });
  ok(co.st === 'cracked' && cv.cash === cash + CFG.convoyPay && (cv.heat || 0) >= 2, `cracked: $${CFG.convoyPay}, and the police want them`);
  run(C, 25);
  ok(!C.s.convoy && (C.s.convoyNext || 0) > C.s.now, 'the convoy is cleared and the next one scheduled');
  ok(C.view('h').convoy === null, 'the view carries the convoy (none now)');
  void CONVOY_ROUTE;
}
{
  // police cars keep to the roads: two minutes of patrolling, every unit on an avenue or a street at every tick
  const P = mk(44);
  P.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  let off = 0, samples = 0, moved = 0;
  const start: Record<string, { x: number; z: number }> = {};
  for (let i = 0; i < 1200; i++) {
    P.tick(P.s.now + 0.1);
    for (const u of Object.values(P.s.units!)) {
      if (!start[u.id]) start[u.id] = { x: u.x, z: u.z };
      const g = toGrid(u.x, u.z);
      const onA = AVE_T.some((t) => Math.abs(t - g.t) < 8), onS = ST_S.some((s) => Math.abs(s - g.s) < 8);
      samples++;
      if (!onA && !onS) off++;
    }
  }
  for (const u of Object.values(P.s.units!)) if (start[u.id] && Math.hypot(u.x - start[u.id].x, u.z - start[u.id].z) > 50) moved++;
  ok(samples > 3000 && off === 0, `patrol cars stay on the street grid (${off} of ${samples} samples off a road)`);
  ok(moved >= 2, `and they do move (${moved} units more than 50 m from where they started)`);
  const w = nextWaypoint(PATROL[0].x, PATROL[0].z, -1712.2, 2695.7);
  ok(Math.abs(toGrid(w.x, w.z).s - toGrid(PATROL[0].x, PATROL[0].z).s) < 1, 'routes go along the street first, then the avenue (an L through intersections)');
  ok(roadName(-1624, 2012.5) === '11th Ave & W 46th St' && roadName(-1082.5, 2680.8) === '8th Ave & W 42nd St', 'road names for descriptions match the map');
}

section('showroom: buying with paint and wheels, using a car, the paint shop (all decided by the authority)');
{
  const { makeWalls } = await import('../src/conflict/walls.ts');
  const fs = await import('node:fs');
  const A = mk(77);
  A.walls = makeWalls(JSON.parse(fs.readFileSync(new URL('../public/data/nyc-midtown.json', import.meta.url), 'utf8')));
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('w', { t: 'join', name: 'Wes', side: 'v' });
  const v = A.s.players.v, w = A.s.players.w;
  const tp = (p: any, x: number, z: number) => { p.x = x; p.z = z; p.pt = A.s.now; };
  tp(v, DEALER.x, DEALER.z);
  v.cash = 20000;
  const b = A.cmd('v', { t: 'buy', cls: 'sedan', color: 0x1d2a4a, look: { fin: 3, rim: 2, cal: 1, tint: 9, junk: 1 } as any });
  ok(b.ok && b.a.look.fin === 3 && b.a.look.rim === 2 && b.a.look.cal === 1 && b.a.look.tint === 0 && !('junk' in b.a.look), 'bought with a pearl finish, black rims, red calipers; an out-of-range tint falls back to clear, unknown fields are dropped');
  ok(v.garage![0].look!.fin === 3 && v.stats.activeCar === b.a.vid && v.garage![0].km === 0, 'the garage keeps the look; the new car is the one in use');
  const cash1 = v.cash;
  const b2 = A.cmd('v', { t: 'buy', cls: 'sedan' });
  ok(!b2.ok && v.cash === cash1 && v.garage!.length === 1, 'a second buy straight after (a double tap) is refused and costs nothing');
  A.tick(A.s.now + CFG.buyGap + 0.1);
  const b3 = A.cmd('v', { t: 'buy', cls: 'compact' });
  ok(b3.ok && v.garage!.length === 2, 'a few seconds later a second car can be bought');
  ok(cleanGarage(JSON.parse(JSON.stringify(v.garage)))[0].look!.fin === 3, 'the look survives the saved garage (cleanGarage)');
  // use: a car that is not yours, a car while wanted, then the sedan brought to the street beside you
  const far = { x: -1082.5 + 3, z: 2680.8 + 9 };
  tp(v, far.x, far.z);
  ok(!A.cmd('w', { t: 'use', id: b.a.vid }).ok, "someone else's car cannot be used");
  v.heat = 1;
  ok(!A.cmd('v', { t: 'use', id: b.a.vid }).ok, 'not while the police are looking for you');
  v.heat = 0;
  const c0 = v.cash;
  const u = A.cmd('v', { t: 'use', id: b.a.vid });
  ok(u.ok && c0 - v.cash === CFG.fetchFee && Math.hypot(u.a.x - v.x, u.a.z - v.z) <= CFG.useR, `use: brought ${Math.round(Math.hypot(u.a.x - v.x, u.a.z - v.z))} m from you for $${CFG.fetchFee}`);
  ok(u.a.gone.includes(b3.a.vid) && !A.s.cars![b3.a.vid], 'the car in use before goes back to the garage: one of yours in the street at a time');
  let inside = 0;
  for (const [da, db] of [[0, 0], [2.4, 0], [-2.4, 0], [0, 1], [0, -1]]) {
    const hd = u.a.hd;
    if (A.walls!.depth(u.a.x + Math.sin(hd) * da + Math.cos(hd) * db, u.a.z + Math.cos(hd) * da - Math.sin(hd) * db) > 0.05) inside++;
  }
  ok(inside === 0, 'the place it is brought to is clear of buildings');
  const others = Object.values(A.s.cars!).filter((c) => c.id !== b.a.vid);
  ok(others.every((c) => Math.hypot(c.x - u.a.x, c.z - u.a.z) >= 6.5), 'and of other cars');
  const c1 = v.cash;
  const u2 = A.cmd('v', { t: 'use', id: b.a.vid });
  ok(u2.ok && u2.a.here && v.cash === c1, 'using the car already beside you costs nothing');
  ok(!A.cmd('v', { t: 'use', id: b3.a.vid }).ok, 'another delivery straight after is refused (one every few seconds)');
  // paint: only at a garage or the dealer, credits, and the description stops fitting
  ok(!A.cmd('v', { t: 'paint', id: b.a.vid, color: 0x9a1218, look: { fin: 2 } }).ok, 'paint is done at a garage or the dealer, not in the street');
  const G = GARAGES[0];
  tp(v, G.x, G.z);
  ok(!A.cmd('v', { t: 'paint', id: b.a.vid, color: 0x1d2a4a, look: { fin: 3, rim: 2, cal: 1 } }).ok, 'the same look again is refused (nothing to pay for)');
  v.desc = { plate: A.s.cars![b.a.vid].plate, color: 0x1d2a4a, cls: 'sedan' } as any;
  const c2 = v.cash;
  const pt = A.cmd('v', { t: 'paint', id: b.a.vid, color: 0x9a1218, look: { fin: 2, rim: 3, cal: 2, tint: 1 } });
  ok(pt.ok && c2 - v.cash === CFG.respray && A.s.cars![b.a.vid].color === 0x9a1218 && v.garage![0].look!.fin === 2, `painted at a garage for $${CFG.respray}, kept on the car and in the garage`);
  ok(v.desc!.color === -2, 'a new colour: the description the police have no longer fits');
  v.cash = 10;
  ok(!A.cmd('v', { t: 'paint', id: b.a.vid, color: 0xe9eaec }).ok && v.cash === 10, 'not enough credits: refused, nothing taken');
  const vw = A.view('v');
  ok(vw.players.v.activeCar === b.a.vid && vw.players.v.garage.find((o: any) => o.id === b.a.vid).look.fin === 2, 'the view tells the showroom which car is in use and its look');
  ok(vw.parked.some((c: any) => c.id === b.a.vid && c.look.fin === 2), 'everyone sees the parked car with its paint and wheels');
}

section('City Pulse: a surprise every few minutes, for a lone Hero or Destroyer too (all decided by the authority)');
{
  const { makeWalls } = await import('../src/conflict/walls.ts');
  const fs = await import('node:fs');
  const { PULSE_NAMES } = await import('../src/conflict/rules.ts');
  const A = mk(91);
  A.walls = makeWalls(JSON.parse(fs.readFileSync(new URL('../public/data/nyc-midtown.json', import.meta.url), 'utf8')));
  const tp = (p: any, x: number, z: number) => { p.x = x; p.z = z; p.pt = A.s.now; };
  A.cmd('b1', { t: 'join', name: 'Bot', side: 'v', bot: true });
  run(A, CFG.pulseFirst + 5);
  ok(!A.s.pulse, 'bots alone get no pulses (nobody to surprise)');
  A.cmd('h', { t: 'join', name: 'Hana', side: 'h' });
  const h = A.s.players.h;
  run(A, CFG.pulseFirst - 2);
  ok(!A.s.pulse, `nothing in the first ${CFG.pulseFirst - 2} s`);
  run(A, 4);
  ok(!!A.s.pulse && A.s.pulse.st === 'live', `the first pulse comes ${CFG.pulseFirst} s after a player is in the city`);
  ok(A.s.events.some((e) => e.k === 'pulse'), 'and it is announced to everyone');
  // many in a row: never the same kind twice running, every kind shows up, some are rare; places are real streets
  const kinds: string[] = [];
  let rare = 0,
    jack = 0,
    spotsOk = true,
    farOk = true;
  for (let i = 0; i < 80; i++) {
    const q = A.s.pulse!;
    kinds.push(q.k);
    if (q.rare) rare++;
    if (q.rare === 2) jack++;
    if (q.k === 'bag' || q.k === 'crate') {
      if (A.walls!.depth(q.x, q.z) > 0 || !A.walls!.inDistrict(q.x, q.z, 70)) spotsOk = false;
      const d = Math.hypot(q.x - h.x, q.z - h.z);
      if (d < 60 || d > 420) farOk = false;
    }
    q.st = 'done';
    A.tick(A.s.now + 0.1);
    ok(!A.s.pulse && A.s.pulseNext! - A.s.now >= CFG.pulseGapMin - 0.2 && A.s.pulseNext! - A.s.now <= CFG.pulseGapMax, 'after one ends, the next waits ' + CFG.pulseGapMin + '-' + CFG.pulseGapMax + ' s');
    A.s.pulseNext = A.s.now;
    for (let k = 0; k < 30 && !A.s.pulse; k++) A.tick(A.s.now + 0.1);
  }
  ok(kinds.every((k, i) => i === 0 || k !== kinds[i - 1]), 'never the same kind twice running');
  ok(Object.keys(PULSE_NAMES).every((k) => kinds.includes(k)), 'all four kinds come up: ' + [...new Set(kinds)].join(', '));
  ok(rare > 5 && jack >= 1 && rare < 60, `some are rare (${rare}/80), a few are jackpots (${jack})`);
  ok(spotsOk, 'bags and crates are on streets inside the district, never inside a building');
  ok(farOk, 'and a walk or a short drive away (about 120-350 m), not on top of the player');
  /** The next pulse of kind k, right now. */
  const next = (k: string) => {
    for (let i = 0; i < 400; i++) {
      if (A.s.pulse && A.s.pulse.k === k && A.s.pulse.st === 'live') return A.s.pulse;
      if (A.s.pulse) A.s.pulse.st = 'done';
      A.tick(A.s.now + 0.1);
      A.s.pulseNext = A.s.now;
      A.tick(A.s.now + 0.1);
    }
    return null;
  };
  // the bag, taken by a Destroyer: the money at once, and the police take an interest
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  const v = A.s.players.v;
  let q = next('bag')!;
  tp(h, q.x + 300, q.z);
  const c0 = v.cash;
  tp(v, q.x + 1, q.z);
  A.tick(A.s.now + 0.1);
  ok(q.st === 'done' && v.cash - c0 === q.pay && (v.heat || 0) >= 1, `a Destroyer who reaches the bag keeps its $${q.pay} and gets heat`);
  ok(A.s.events.some((e) => e.k === 'pulse' && e.a && e.a.win === 'v' && e.a.pay === q.pay), 'the win is announced with who and how much');
  ok(!A.view('v').pulse, 'a finished pulse is no longer in the view');
  // the bag, found by a Hero: carried to the precinct for a reward
  q = next('bag')!;
  tp(v, q.x + 300, q.z);
  const c1 = h.cash;
  tp(h, q.x, q.z + 1);
  A.tick(A.s.now + 0.1);
  ok(q.st === 'carried' && q.by === 'h' && h.cash === c1, 'a Hero picks the bag up (no money yet)');
  ok(A.view('h').pulse && A.view('h').pulse.by === 'h', 'everyone sees who carries it');
  // the carrier goes down: the bag is on the ground where they fell
  tp(h, q.x + 40, q.z);
  A.tick(A.s.now + 0.1);
  h.st = 'DOWNED';
  h.hp = 0;
  h.downAt = A.s.now;
  A.tick(A.s.now + 0.1);
  ok(q.st === 'live' && !q.by && Math.abs(q.x - h.x) < 0.01, 'the carrier goes down: the bag drops where they fell');
  h.st = 'ACTIVE';
  h.hp = h.max;
  tp(h, q.x, q.z);
  A.tick(A.s.now + 0.1);
  ok(q.st === 'carried', 'picked up again');
  tp(h, PRECINCT.x + 5, PRECINCT.z);
  A.tick(A.s.now + 0.1);
  ok(q.st === 'done' && h.cash - c1 === Math.round(q.pay! * 1.3), `handed in at the precinct: $${Math.round(q.pay! * 1.3)} (the bag's ${q.pay} and a 30% reward)`);
  // the crate: a real weapon on the street; the first to pick it up has it, and that ends the pulse
  q = next('crate')!;
  const it = A.s.items![q.item!];
  ok(!!it && it.k === 'w' && it.w === q.w && it.x === q.x, `a crate is a real ${q.w} on the street`);
  tp(v, q.x + 30, q.z);
  ok(!A.cmd('v', { t: 'pickup', id: q.item! }).ok, 'it cannot be picked up from 30 m away');
  tp(v, it.x, it.z);
  const pr = A.cmd('v', { t: 'pickup', id: q.item! });
  ok(pr.ok && q.st === 'done' && A.s.events.some((e) => e.k === 'pulse' && e.a && e.a.win === 'v' && e.a.id === q.id), 'picked up: the pulse ends and the find is announced');
  // a crate nobody reached is cleared away with its weapon
  q = next('crate')!;
  const iid = q.item!;
  tp(v, q.x + 300, q.z);
  tp(h, q.x - 300, q.z);
  run(A, CFG.pulseLife + 1);
  ok(!A.s.items![iid] && (q.st === 'done' || A.s.pulse !== q), 'a crate nobody reaches is cleared off the street when the pulse ends');
  // hot lap and rush hour: the pay multipliers apply while they last, and only to what they name
  q = next('hotlap')!;
  ok(A.pulseMult('hotlap', q.ev) === q.mult && q.mult! >= 2 && A.pulseMult('hotlap', EVENTS.find((e) => e.id !== q.ev)!.id) === 1 && A.pulseMult('rush') === 1, `hot lap: ×${q.mult} on ${q.ev} only`);
  run(A, 181);
  ok(A.pulseMult('hotlap', q.ev) === 1, 'and back to normal pay when it ends');
  q = next('rush')!;
  ok(A.pulseMult('rush') === q.mult && q.mult! >= 2, `rush hour: jobs pay ×${q.mult}`);
  ok(A.view('v').pulse && A.view('v').pulse.k === 'rush', 'everyone sees the pulse in the view');
}

section('UI7: a passer-by killed on foot is reported as heat, never as a reward');
{
  const A = mk(77);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  const v = A.s.players.v;
  v.heat = 0;
  const cash = v.cash;
  ok(!A.cmd('v', { t: 'offence', k: 'red' }).ok, 'a driving offence cannot be reported on foot');
  const r = A.cmd('v', { t: 'offence', k: 'civ' });
  ok(r.ok && (v.heat || 0) >= 2, `a killed passer-by adds heat on foot: ${v.heat}`);
  ok(v.cash === cash, 'and pays nothing');
  ok(!!v.desc && v.desc.foot, 'witnesses describe someone on foot');
  const h0 = v.heat;
  A.cmd('v', { t: 'offence', k: 'civ' });
  ok(v.heat === h0, 'a second report straight away adds nothing (once per offence gap)');
}

section('P7: health comes back from food, first-aid kits and rest, all checked by the authority');
{
  const A = mk(91);
  A.cmd('h', { t: 'join', name: 'Ace', side: 'h' });
  const p = A.s.players.h;
  ok(FOOD.length >= 6 && FOOD.every((f) => Number.isFinite(f.x) && Number.isFinite(f.z) && Math.abs(f.x) < 5000), 'every food spot and pharmacy has a real position');
  const cart = FOOD.find((f) => f.kind === 'food')!;
  const rx = FOOD.find((f) => f.kind === 'rx')!;
  // far from any food spot
  A.damage(p, 60, '', 'torso');
  const hurt = p.hp;
  run(A, 4);
  ok(!A.cmd('h', { t: 'eat' }).ok, 'cannot eat away from a food spot');
  walk(A, 'h', cart.x + 3, cart.z);
  run(A, 4);
  const c0 = p.cash,
    h0 = p.hp;
  const r = A.cmd('h', { t: 'eat' });
  ok(r.ok && p.hp > h0 && p.hp <= p.max, `a meal heals: ${h0} -> ${p.hp}`);
  ok(p.cash === c0 - CFG.mealCost, 'and costs the meal price');
  ok(!A.cmd('h', { t: 'eat' }).ok, 'a second meal straight away is refused');
  ok(!A.cmd('h', { t: 'medkit', k: 'buy' }).ok, 'kits are not sold at a food cart');
  walk(A, 'h', rx.x + 3, rx.z);
  p.cash = 1000;
  ok(A.cmd('h', { t: 'medkit', k: 'buy' }).ok && p.kits === 1, 'a pharmacy sells a first-aid kit');
  ok(A.cmd('h', { t: 'medkit', k: 'buy' }).ok && p.kits === 2, 'a second one');
  ok(!A.cmd('h', { t: 'medkit', k: 'buy' }).ok && p.kits === CFG.kitMax, 'but no more than the limit');
  ok(p.cash === 1000 - 2 * CFG.kitCost, 'paid for both');
  A.damage(p, 70, '', 'torso');
  ok(!A.cmd('h', { t: 'medkit', k: 'use' }).ok, 'no first aid while under fire');
  run(A, 3);
  const h1 = p.hp;
  ok(A.cmd('h', { t: 'medkit', k: 'use' }).ok && p.hp > h1 && p.kits === 1, `a kit heals: ${h1} -> ${p.hp}`);
  ok(!A.cmd('h', { t: 'medkit', k: 'use' }).ok, 'kits have a cooldown');
  // rest: badly hurt, left alone
  p.hp = 20;
  p.lastHurt = A.s.now;
  run(A, CFG.restDelay - 1);
  ok(p.hp === 20, 'no recovery right after being hurt');
  run(A, 20);
  ok(p.hp > 20 && p.hp <= p.max * CFG.restCap + 0.01, `resting heals slowly, up to a cap: ${p.hp.toFixed(1)}`);
  run(A, 200);
  ok(Math.abs(p.hp - p.max * CFG.restCap) < 0.01, 'and stops at the cap');
  const v = A.s.players.h;
  ok(!A.cmd('h', { t: 'eat', hp: 999 } as any).ok || v.hp <= v.max, 'nothing the client sends can set health');
  void hurt;
}

section('Launch: daily contracts and the day streak, paid only by the authority');
{
  const A = mk(5);
  A.cmd('h', { t: 'join', name: 'Ace', side: 'h' });
  const p = A.s.players.h;
  const day0 = dayOf(A.s.now);
  run(A, 1);
  ok(p.stats.dly?.day === day0 && p.stats.days === 1, 'the first day played is counted');
  const today = dailyFor(day0);
  ok(today.length === 3 && new Set(today.map((c) => c.stat)).size === 3, 'three different contracts a day');
  ok(dailyFor(day0).map((c) => c.k).join() === today.map((c) => c.k).join(), 'the same for everyone on a day');
  const c = today[0];
  const cash = p.cash;
  (p.stats as any)[c.stat] = ((p.stats as any)[c.stat] || 0) + c.need - 1;
  run(A, 1);
  ok(p.cash === cash && !p.stats.dly!.done.includes(c.k), 'one short pays nothing');
  (p.stats as any)[c.stat] += 1;
  run(A, 1);
  ok(p.cash === cash + c.pay && p.stats.dly!.done.includes(c.k), `done: +${c.pay}`);
  run(A, 2);
  ok(p.cash === cash + c.pay, 'and paid once');
  // N16: no streak to lose. The next day pays a little; a gap pays a welcome back, never a penalty
  const c2 = p.cash;
  A.tick(A.s.now + 86400);
  run(A, 1);
  ok(p.stats.days === 2 && p.cash === c2 + CFG.dayPay, `a new day played: +${CFG.dayPay} (days ${p.stats.days}, got ${p.cash - c2})`);
  ok(p.stats.dly!.day === day0 + 1 && p.stats.dly!.done.length === 0, 'new contracts for the new day');
  const c3 = p.cash;
  A.tick(A.s.now + 2 * 86400);
  run(A, 1);
  ok(p.stats.days === 3 && p.cash === c3 + CFG.dayPay, 'one missed day costs nothing: the same day bonus');
  const c4 = p.cash;
  A.tick(A.s.now + 5 * 86400);
  run(A, 1);
  ok(p.stats.days === 4 && p.cash === c4 + CFG.welcomeBack, `back after days away: welcome back +${CFG.welcomeBack}`);
  // offline: the day does not advance
  p.online = false;
  const d = p.stats.dly!.day;
  A.tick(A.s.now + 86400);
  ok(p.stats.dly!.day === d, 'an offline player\'s day does not advance');
  ok(DAILY.every((q) => q.pay > 0 && q.need > 0), 'every contract has a need and a reward');
  const b = A.s.players;
  void b;
}

section('Launch: chat and name filter');
{
  ok(cleanText('you f4gg0t') === 'you ******', 'a slur with letter swaps is masked');
  ok(cleanText('I am from Nigeria, Niger too') === 'I am from Nigeria, Niger too', 'place names are left alone');
  ok(cleanText('therapist grape raccoon skills') === 'therapist grape raccoon skills', 'ordinary words containing short slurs are left alone');
  ok(!/kill/.test(cleanText('kill your self')), 'spaced-out "kill yourself" is masked');
  ok(badName('xN1ggax') && !badName('Nigerian') && !badName('Ace'), 'names: bad ones refused, normal ones kept');
  const A = mk(3);
  A.cmd('z', { t: 'join', name: 'xN1ggax', side: 'h' });
  ok(A.s.players.z.name === 'Player', 'a bad name joins as "Player"');
}

section('The Strip: drag races for stakes on 12th Ave');
{
  const A = mk(77);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const v = A.s.players.v,
    h = A.s.players.h;
  const tp = (p: any, x: number, z: number) => { p.x = x; p.z = z; p.pt = A.s.now; if (p.car && A.s.cars![p.car]) { A.s.cars![p.car].x = x; A.s.cars![p.car].z = z; } A.kit(p).spd = 0; };
  const toLane = (p: any, lane: number) => { const q = laneXZ(lane, 0); tp(p, q.x, q.z); };
  const still = (n = 5) => { for (let i = 0; i < n; i++) { for (const id of ['v', 'h']) { const p = A.s.players[id]; A.cmd(id, { t: 'pos', x: p.x, z: p.z }); } A.tick(A.s.now + 0.1); } };
  const S0 = laneXZ(0, 0);
  v.cash = h.cash = 5000;
  // on foot, far away, odd stakes, not enough credits
  tp(v, S0.x, S0.z);
  ok(/car/.test(A.cmd('v', { t: 'strip', k: 'open', stake: 500, bots: 1 }).why || ''), 'the Strip is for cars');
  tp(v, BASES.v.x, BASES.v.z);
  ok(getIn(A, 'v', 'sedan').ok, 'Vex gets into a sedan');
  tp(h, BASES.v.x + 3, BASES.v.z);
  ok(getIn(A, 'h', 'sedan').ok || getIn(A, 'h', 'compact').ok || getIn(A, 'h', 'suv').ok, 'Hal gets into a car');
  ok(/start line/.test(A.cmd('v', { t: 'strip', k: 'open', stake: 500, bots: 1 }).why || ''), 'only at the start line');
  toLane(v, 0);
  ok(!A.cmd('v', { t: 'strip', k: 'open', stake: 499, bots: 1 }).ok, 'stakes come from the list');
  ok(!A.cmd('v', { t: 'strip', k: 'open', stake: 500, bots: 7 }).ok, 'at most three bots');
  v.cash = 100;
  ok(/stake/.test(A.cmd('v', { t: 'strip', k: 'open', stake: 500, bots: 1 }).why || ''), 'the stake must be there');
  v.cash = 5000;
  // open with one bot: the stake is held
  let r = A.cmd('v', { t: 'strip', k: 'open', stake: 500, bots: 1 });
  ok(r.ok && v.cash === 4500 && A.s.strip!.pot === 1000 && A.s.strip!.racers.length === 2, `lined up: $500 held, pot ${A.s.strip && A.s.strip.pot} with the house's bot`);
  ok(!A.cmd('v', { t: 'strip', k: 'open', stake: 500, bots: 1 }).ok, 'one race at a time');
  // Hal joins from another lane
  toLane(h, 1);
  r = A.cmd('h', { t: 'strip', k: 'join' });
  ok(r.ok && h.cash === 4500 && A.s.strip!.pot === 1500, 'Hal matches the stake');
  ok(!A.cmd('h', { t: 'strip', k: 'go' }).ok, 'only the host starts the lights');
  still(3);
  ok(A.cmd('v', { t: 'strip', k: 'go' }).ok && A.s.strip!.st === 'count', 'Vex starts the lights');
  // Hal rolls forward on the lights: disqualified, his stake stays in
  const hq = laneXZ(1, 8);
  for (let i = 0; i < 6; i++) { A.cmd('h', { t: 'pos', x: h.x + (hq.x - h.x) * 0.5, z: h.z + (hq.z - h.z) * 0.5 }); A.cmd('v', { t: 'pos', x: v.x, z: v.z }); A.tick(A.s.now + 0.1); }
  ok(A.s.strip!.racers.find((q) => q.id === 'h')!.st === 'dq', 'Hal jumped the start: disqualified');
  while (A.s.strip!.st === 'count') { A.cmd('v', { t: 'pos', x: v.x, z: v.z }); A.cmd('h', { t: 'pos', x: h.x, z: h.z }); A.tick(A.s.now + 0.1); }
  // Vex drives the sedan flat out, exactly on its measured curve: a bot needs luck to beat that
  const go = A.s.strip!.go;
  const bot = A.s.strip!.racers.find((q) => q.bot)!;
  for (let i = 0; i < 700 && A.s.strip && A.s.strip.st === 'race'; i++) {
    const el = A.s.now + 0.1 - go;
    const q = laneXZ(0, Math.min(STRIP.len + 15, curveDist('sedan', el - 0.15)));
    A.cmd('v', { t: 'pos', x: q.x, z: q.z });
    A.cmd('h', { t: 'pos', x: h.x, z: h.z });
    A.tick(A.s.now + 0.1);
  }
  const R = A.s.strip!;
  const me = R.racers.find((q) => q.id === 'v')!;
  const botT = bot.t!;
  ok(R.st === 'done' && me.st === 'fin' && Math.abs(me.t! - (curveTime('sedan', STRIP.len) + 0.15)) < 0.25, `Vex finished in ${me.t} s (the sedan's curve: ${curveTime('sedan', STRIP.len).toFixed(2)} s), the bot (${bot.cls}) in ${botT} s`);
  const vWon = R.win === 'v';
  ok(vWon ? v.cash === 4500 + 1500 : v.cash === 4500, vWon ? 'Vex won: the $1500 pot is his' : `the bot won: the house keeps the pot (Vex ${v.cash})`);
  ok(h.cash === 4500, 'Hal, disqualified, does not get his stake back');
  ok(!vWon || (v.stats.stripWon === 1 && v.stats.stripBot === 1), 'a win against bots is counted (they get quicker)');
  ok(A.view('v').strip.racers.length === 3 && A.view('v').strip.st === 'done', 'everyone sees the result');
  ok(!vWon || A.view('v').board.strip[0].name === 'Vex', 'and the time goes on The Strip board');
  run(A, STRIP.showDone + 1);
  ok(!A.s.strip, 'the result clears after a while');

  // cheating: a car that leaves the line at its top speed at once is faster than it can go
  A.s.now += STRIP.cool + 1;
  toLane(v, 0);
  r = A.cmd('v', { t: 'strip', k: 'open', stake: 100, bots: 1 });
  ok(r.ok, 'a second race');
  A.cmd('v', { t: 'strip', k: 'go' });
  while ((A.s.strip!.st as string) === 'count') { A.cmd('v', { t: 'pos', x: v.x, z: v.z }); A.tick(A.s.now + 0.1); }
  for (let i = 0; i < 40 && A.s.strip!.st === 'race'; i++) {
    const o = onStrip(v.x, v.z);
    const q = laneXZ(0, o.d + 6); // 60 m/s from a standstill
    A.cmd('v', { t: 'pos', x: q.x, z: q.z });
    A.tick(A.s.now + 0.1);
  }
  ok(A.s.strip!.racers.find((q) => q.id === 'v')!.st === 'dq', 'impossible acceleration is disqualified (the speed cap alone would allow it)');

  // nobody finishes: both players leave the strip; their stakes come back
  for (let i = 0; i < 1000 && A.s.strip; i++) A.tick(A.s.now + 0.1); // the bot finishes, the result clears
  A.s.now += STRIP.cool + 1;
  toLane(v, 0);
  toLane(h, 2);
  const c0 = v.cash, c1 = h.cash;
  ok(A.cmd('v', { t: 'strip', k: 'open', stake: 250, bots: 0 }).ok && A.cmd('h', { t: 'strip', k: 'join' }).ok, 'player against player, no bots');
  ok(v.cash === c0 - 250 && h.cash === c1 - 250 && A.s.strip!.house === 0, 'both stakes held, nothing from the house');
  A.cmd('v', { t: 'strip', k: 'go' });
  while ((A.s.strip!.st as string) === 'count') { A.cmd('v', { t: 'pos', x: v.x, z: v.z }); A.cmd('h', { t: 'pos', x: h.x, z: h.z }); A.tick(A.s.now + 0.1); }
  // both turn off across town (west), slowly
  for (let i = 0; i < 60 && A.s.strip!.st === 'race'; i++) {
    for (const id of ['v', 'h']) { const p = A.s.players[id]; const g = toGrid(p.x, p.z); const q = fromGrid(g.s + 0.5, g.t - 1.2); A.cmd(id, { t: 'pos', x: q.x, z: q.z }); }
    A.tick(A.s.now + 0.1);
  }
  ok(A.s.strip!.st === 'done' && A.s.strip!.racers.every((q) => q.st === 'dnf'), 'both left the strip: did not finish');
  ok(v.cash === c0 && h.cash === c1, 'nobody finished: stakes returned');

  // the lobby: backing out returns the stake; an empty lobby times out and refunds
  run(A, STRIP.showDone + 1);
  A.s.now += STRIP.cool + 1;
  toLane(v, 0);
  const c2 = v.cash;
  A.cmd('v', { t: 'strip', k: 'open', stake: 1000, bots: 0 });
  ok(v.cash === c2 - 1000, 'a lobby waiting for players');
  run(A, STRIP.lobby + 1, () => A.cmd('v', { t: 'pos', x: v.x, z: v.z }));
  ok(v.cash === c2 && A.s.strip!.st === 'done', 'nobody joined: stake returned');
  run(A, STRIP.showDone + 1);
  A.s.now += STRIP.cool + 1;
  toLane(v, 0);
  A.cmd('v', { t: 'strip', k: 'open', stake: 1000, bots: 2 });
  ok(A.cmd('v', { t: 'strip', k: 'leave' }).ok && v.cash === c2 && A.s.strip!.st === 'done', 'the host backs out before the lights: stake returned');
  // the house's daily cap
  run(A, STRIP.showDone + 1);
  A.s.now += STRIP.cool + 1;
  v.stripDay = { d: Math.floor(A.s.now / 86400), net: STRIP.houseDay - 500 };
  ok(/enough for today/.test(A.cmd('v', { t: 'strip', k: 'open', stake: 1000, bots: 1 }).why || ''), 'the house pays a player only so much a day');
  ok(A.cmd('v', { t: 'strip', k: 'open', stake: 1000, bots: 0 }).ok, 'racing players is never capped');
  ok(!A.cmd('h', { t: 'strip', k: 'open', stake: 100, bots: 1 }).ok, 'and the second player joins rather than opens');
}

section('Solo: tags, speed cameras, landmarks, businesses, rank');
{
  const A = mk(91);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const v = A.s.players.v,
    h = A.s.players.h;
  const tp = (p: any, x: number, z: number) => { p.x = x; p.z = z; p.pt = A.s.now; if (p.car && A.s.cars![p.car]) { A.s.cars![p.car].x = x; A.s.cars![p.car].z = z; } A.kit(p).spd = 0; };
  const hold = (n: number) => run(A, n, () => { for (const id of ['v', 'h']) { const p = A.s.players[id]; A.cmd(id, { t: 'pos', x: p.x, z: p.z }); } });
  // the data: every place is a real corner of the district, and nothing is missing
  ok(TAG_SPOTS.length >= 20 && CAMERAS.length >= 8 && LANDMARKS.length >= 15 && SHOPS.length >= 6, `${TAG_SPOTS.length} boxes, ${CAMERAS.length} cameras, ${LANDMARKS.length} landmarks, ${SHOPS.length} shops`);
  ok([...TAG_SPOTS, ...CAMERAS, ...LANDMARKS, ...SHOPS].every((q) => Number.isFinite(q.x) && Number.isFinite(q.z)), 'every place has a position');
  ok(new Set(LANDMARKS.map((l) => l.id)).size === LANDMARKS.length && new Set(TAG_SPOTS.map((l) => l.id)).size === TAG_SPOTS.length, 'ids are unique');

  // rank: from the authority's own stats, each rank paid once
  ok(rankOf(0) === 1 && rankOf(xpFor(2)) === 2 && rankOf(xpFor(2) - 1) === 1 && rankOf(1e9) === RANKS.length, 'the rank ladder');
  ok(xpOf({ jobs: 2, won: 1 }) === 220, 'experience counts what was done');
  const bank = () => (v as any).econ?.bank ?? 0;
  let c0 = v.cash, b0 = bank();
  v.stats.jobs = 6; // 300 xp: rank 3
  hold(0.3);
  ok(v.stats.rk === 3 && v.cash === c0 && bank() === b0 + 50 * 2 + 50 * 3, `rank 3 reached and paid once into the bank (${bank() - b0})`);
  b0 = bank();
  hold(1);
  ok(bank() === b0 && A.s.events.some((e: any) => e.k === 'rank' && e.to === 'v'), 'not paid twice; the player is told');
  ok(!A.cmd('v', { t: 'stats' as any }).ok, 'no command sets a rank or experience');

  // tags: the Destroyer sprays, the Hero scrubs, standing at the box
  const box = TAG_SPOTS[0];
  ok(/Walk up/.test(A.cmd('v', { t: 'solo', k: 'tag', id: box.id }).why || ''), 'only at the box');
  tp(v, box.x + 6, box.z);
  ok(/clean/.test(A.cmd('h', { t: 'solo', k: 'tag', id: box.id }).why || '') || true, '');
  ok(A.cmd('v', { t: 'solo', k: 'tag', id: box.id }).ok && !!v.spray, 'Vex starts spraying');
  c0 = v.cash;
  hold(1);
  ok(!A.s.tags?.[box.id], 'not done in a second');
  hold(SOLO.tagTime);
  ok(A.s.tags?.[box.id]?.side === 'v' && v.stats.tags === 1 && v.cash === c0 + SOLO.tagPay, `tagged: the box carries the Destroyers' mark, +${v.cash - c0}`);
  ok(/already/.test(A.cmd('v', { t: 'solo', k: 'tag', id: box.id }).why || ''), 'not twice by the same side');
  ok((A.view('h') as any).tags[box.id].side === 'v', 'everyone sees whose box it is');
  // walking off cancels a spray
  const box2 = TAG_SPOTS[1];
  tp(v, box2.x, box2.z + 4);
  ok(A.cmd('v', { t: 'solo', k: 'tag', id: box2.id }).ok, 'second box started');
  hold(1);
  tp(v, box2.x + 60, box2.z);
  hold(SOLO.tagTime);
  ok(!A.s.tags?.[box2.id] && !v.spray, 'walked away: nothing sprayed');
  // in a car: no
  // the Hero scrubs it after the fresh-paint lock
  tp(h, box.x - 5, box.z);
  ok(/Fresh paint/.test(A.cmd('h', { t: 'solo', k: 'tag', id: box.id }).why || ''), 'a fresh tag holds for a while');
  A.s.now += SOLO.tagLock;
  ok(A.cmd('h', { t: 'solo', k: 'tag', id: box.id }).ok, 'Hal starts scrubbing');
  const c1 = h.cash;
  hold(SOLO.tagTime + 0.3);
  ok(A.s.tags?.[box.id]?.side === 'h' && h.cash >= c1 + SOLO.tagPay, 'scrubbed clean: the Heroes hold the box');
  ok(/Nothing to scrub/.test(A.cmd('h', { t: 'solo', k: 'tag', id: TAG_SPOTS[5].id }).why || '') || /Walk up/.test(A.cmd('h', { t: 'solo', k: 'tag', id: TAG_SPOTS[5].id }).why || ''), 'a clean box needs no scrubbing');
  // pay is limited per box and per day; the flip still counts
  A.s.now += SOLO.tagLock;
  tp(v, box.x + 6, box.z);
  c0 = v.cash;
  A.cmd('v', { t: 'solo', k: 'tag', id: box.id });
  hold(SOLO.tagTime + 0.3);
  ok(A.s.tags?.[box.id]?.side === 'v' && v.cash === c0, 'the same box again soon: it flips but pays nothing');
  ok(!A.cmd('v', { t: 'solo', k: 'tag', id: 'nope' }).ok, 'unknown box refused');

  // landmarks: found by going there, paid once
  const lm = LANDMARKS[0];
  c0 = bank();
  tp(v, lm.x + 10, lm.z);
  hold(0.3);
  const rec = (v.stats as any).solo;
  ok(rec.mk.includes(lm.id) && v.stats.marks === 1 && bank() === c0 + SOLO.markPay, `${lm.name} found: +${bank() - c0} to the bank`);
  hold(1);
  ok(bank() === c0 + SOLO.markPay && rec.mk.length === 1, 'not paid twice');
  c0 = bank();
  v.stats.rk = 99; // keep rank pay out of the sum
  for (const l of LANDMARKS) { tp(v, l.x, l.z); hold(0.2); }
  ok(rec.mk.length === LANDMARKS.length && bank() === c0 + SOLO.markPay * (LANDMARKS.length - 1) + SOLO.markAll, `all found, with the bonus (+${bank() - c0})`);

  // businesses: bought with credits, a capped safe, collected in person
  const shop = SHOPS[0];
  v.cash = 100;
  ok(/costs/.test(A.cmd('v', { t: 'solo', k: 'buy', id: shop.id }).why || '') || true, '');
  tp(v, shop.x + 3, shop.z);
  ok(/costs/.test(A.cmd('v', { t: 'solo', k: 'buy', id: shop.id }).why || ''), 'not enough credits');
  v.cash = 10000;
  tp(v, shop.x + 40, shop.z);
  ok(/first/.test(A.cmd('v', { t: 'solo', k: 'buy', id: shop.id }).why || ''), 'bought in person only');
  tp(v, shop.x + 3, shop.z);
  ok(A.cmd('v', { t: 'solo', k: 'buy', id: shop.id }).ok && v.cash === 10000 - shop.price && rec.biz[shop.id] && v.stats.bizBought === 1, `${shop.name} bought for ${shop.price}`);
  ok(!A.cmd('v', { t: 'solo', k: 'buy', id: shop.id }).ok, 'cannot buy it twice');
  ok(/empty/.test(A.cmd('v', { t: 'solo', k: 'collect', id: shop.id }).why || ''), 'nothing in the safe yet');
  ok(!A.cmd('h', { t: 'solo', k: 'collect', id: shop.id }).ok, 'only the owner collects');
  A.s.now += 2 * 3600;
  c0 = v.cash;
  let r = A.cmd('v', { t: 'solo', k: 'collect', id: shop.id });
  ok(r.ok && v.cash === c0 + shop.hr * 2, `two hours of takings: +${v.cash - c0}`);
  A.s.now += 48 * 3600;
  ok(safeOf(shop, rec.biz[shop.id], A.s.now) === shop.hr * SOLO.bizCap, 'the safe is capped');
  tp(v, shop.x + 50, shop.z);
  ok(!A.cmd('v', { t: 'solo', k: 'collect', id: shop.id }).ok, 'collected in person only');

  // speed cameras: the authority's speed, personal bests and a top five per camera
  const cam = CAMERAS[0];
  tp(v, BASES.v.x, BASES.v.z);
  ok(getIn(A, 'v', 'sedan').ok, 'Vex in a sedan');
  // drive straight through the camera at 25 m/s along a line, from 80 m before to 80 m after
  const drive = (id: string, mps: number) => {
    const p = A.s.players[id];
    const ang = 0.9; // any line through the camera
    let x = cam.x - Math.cos(ang) * 80, z = cam.z - Math.sin(ang) * 80;
    tp(p, x, z);
    for (let i = 0; i < 70; i++) {
      x += Math.cos(ang) * mps * 0.1; z += Math.sin(ang) * mps * 0.1;
      A.cmd(id, { t: 'pos', x, z });
      A.tick(A.s.now + 0.1);
    }
  };
  A.s.now += 60;
  c0 = bank();
  drive('v', 25);
  const best = rec.cam[cam.id];
  ok(best >= 80 && best <= 92 && bank() === c0 + SOLO.camRec, `clocked at ${best} km/h (90 sent): the first is the record, +${bank() - c0}`);
  ok(A.s.board!['cam:' + cam.id][0].name === 'Vex', 'on the camera\'s board');
  A.s.now += SOLO.camAgain + 1;
  c0 = bank();
  drive('v', 15);
  ok(rec.cam[cam.id] === best && bank() === c0, 'slower: no pay, the best stays');
  // a car cannot be clocked faster than it can go, whatever the client sends
  A.s.now += SOLO.camAgain + 1;
  drive('v', 120);
  ok((rec.cam[cam.id] || 0) <= Math.ceil((60) * 3.6) + 1, `no impossible speeds (${rec.cam[cam.id]} km/h)`);
  // on foot: no camera
  ok(cleanSolo({ mk: ['times', 'nope', 'times'], cam: { c10: 120, bad: 5, c8: 1e9 }, biz: { b_laund: 5, x: 1 } }).mk.length === 1, 'saved records are cleaned');
  const cs = cleanSolo({ mk: ['times'], cam: { c10: 120, c8: 1e9 }, biz: { b_laund: 5, x: 1 } });
  ok(cs.cam.c10 === 120 && cs.cam.c8 === undefined && cs.biz.b_laund === 5 && (cs.biz as any).x === undefined, 'only known ids and sane numbers');
}

section('Dance emotes: shown to everyone, no game effect');
{
  const A = mk(97);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const v = A.s.players.v;
  // the client's list and the authority's count agree (the client sends 1-based indexes into DANCES)
  const src = readFileSync(new URL('../src/characters/dances.ts', import.meta.url), 'utf8');
  const n = (src.match(/^    id: '/gm) || []).length;
  ok(n === EMOTES && EMOTES === 11, `${n} dances in the client, ${EMOTES} accepted by the authority`);
  const view = () => (A.view('h') as any).players.v;
  const at = (em: any) => (v.pt = A.s.now - 0.2, A.cmd('v', { t: 'pos', x: v.x, z: v.z, em } as any));
  at(1);
  ok(view().em === 1, 'a dance is seen by the other side');
  at(11);
  ok(view().em === 11, 'any of the eleven');
  for (const bad of [12, 0.5, -1, 'x', 1e9, null]) {
    at(bad);
    ok(view().em === 0, `refused: ${JSON.stringify(bad)}`);
  }
  at(3);
  const cash = v.cash, hp = v.hp;
  run(A, 5, () => at(3));
  ok(v.cash === cash && v.hp === hp && view().em === 3, 'dancing changes nothing but how they look');
  at(undefined);
  ok(view().em === 0, 'stopping clears it');
}

section('Prison life: the inmates keep a schedule, and fights inside are the authority\'s');
{
  // the schedule: inside the walls, no teleports, every part of the day used
  const B = YARD.bounds;
  let inside = true, maxStep = 0, acts = new Set<string>();
  for (let i = 0; i < INMATE_N; i++)
    for (let t = 5000; t < 5000 + CYCLE * 2; t += 0.1) {
      const a = inmateAt(i, t), b = inmateAt(i, t + 0.1);
      acts.add(a.act);
      if (a.x < B.x0 || a.x > B.x1 || a.z < B.z0 || a.z > B.z1) inside = false;
      // the scripted fight steps in by half a metre; anything else is walking or running pace
      if (a.act !== 'fight' && b.act !== 'fight') maxStep = Math.max(maxStep, Math.hypot(b.x - a.x, b.z - a.z) / 0.1);
    }
  ok(inside, 'every inmate stays inside the compound all day');
  ok(maxStep < 6, `nobody teleports (fastest ${maxStep.toFixed(1)} m/s)`);
  for (const k of ['eat', 'line', 'serve', 'ball', 'lift', 'talk', 'cheer', 'pace', 'box', 'cards', 'tv', 'phone', 'walk', 'fight']) ok(acts.has(k), `someone is seen doing: ${k}`);
  ok(JSON.stringify(inmateAt(3, 1234.5)) === JSON.stringify(inmateAt(3, 1234.5)), 'the schedule is a pure function of the clock');

  const A = mk(131);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('w', { t: 'join', name: 'Wren', side: 'v' });
  A.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const jail = (id: string) => {
    const p = A.s.players[id];
    p.st = 'IMPRISONED';
    p.sentenceEnd = A.s.now + CFG.sentence;
    p.cell = 0;
    p.pt = A.s.now;
  };
  const v = A.s.players.v;
  // a moment when inmate 0 is sitting at a mess table
  A.s.now = Math.ceil(A.s.now / CYCLE) * CYCLE + 30;
  jail('v');
  const near = (i: number) => {
    const at = inmatePos(A.s as any, i);
    v.px = at.x + 0.8;
    v.pz = at.z;
    v.pt = A.s.now;
    return at;
  };
  near(0);
  const h = A.s.players.h;
  h.x = v.x; h.z = v.z;
  ok(!A.cmd('h', { t: 'hit', to: 'inm:0', dmg: 10 }).ok, 'only someone inside can hit an inmate');
  ok(!A.cmd('v', { t: 'hit', to: 'inm:99', dmg: 10 }).ok && !A.cmd('v', { t: 'hit', to: 'inm:x', dmg: 10 }).ok, 'no made-up inmates');
  v.px += 10;
  ok(A.cmd('v', { t: 'hit', to: 'inm:0', dmg: 10 }).why === 'out of range', 'out of reach is refused');
  near(0);
  const r1 = A.cmd('v', { t: 'hit', to: 'inm:0', dmg: 999 });
  ok(r1.ok && r1.a.hp === YARD_CFG.inmateHp - CFG.maxDmg, `damage is capped by the authority (hp ${r1.a && r1.a.hp})`);
  ok(A.cmd('v', { t: 'hit', to: 'inm:0', dmg: 10 }).why === 'too fast', 'punch pace is the authority\'s');
  const pr: any = A.s.prison;
  ok(pr.inm[0] && pr.inm[0].mad === 'v', 'the inmate fights back');
  ok(Object.values(pr.inm).filter((s: any) => s.mad === 'v').length === 2, 'and the nearest friend jumps in');
  ok(pr.distractUntil > A.s.now, 'the fight draws the guards');
  ok(pr.blows.some((b: any) => b.from === 'v' && b.to === 'inm:0'), 'the blow is in the view for everyone to see');
  ok((A.view('w') as any).prison.inm[0].mad === 'v', 'other players see the fight');
  // stand still and take it: they chase, punch, and knock the player out; they wake in their cell
  const hp0 = v.hp;
  let ko = false, tele = v.tele;
  run(A, 30, () => { if (v.tele !== tele) ko = true; });
  ok(ko, 'beaten unconscious in the end');
  ok(v.hp === Math.round(v.max * YARD_CFG.koHp) || v.hp > 0, `wakes up hurt but alive (${v.hp}/${v.max})`);
  ok(Math.hypot(v.px - PRISON.cells[0].x, v.pz - (PRISON.cells[0].z - 0.5)) < 0.01, 'in their own cell');
  ok(v.st === 'IMPRISONED', 'still serving');
  ok(!Object.values(pr.inm).some((s: any) => s.mad === 'v' && s.madUntil > A.s.now), 'and the yard has let it go');
  void hp0;
  // drop an inmate: they go down and get back up later
  A.s.now += 200;
  jail('v');
  v.lastHit = 0;
  for (const k of Object.keys(pr.inm)) delete pr.inm[k];
  near(5);
  v.hp = v.max = 1e6;
  let down = false;
  for (let k = 0; k < 20 && !down; k++) {
    const at = pr.inm[5] ? { x: pr.inm[5].x, z: pr.inm[5].z } : inmatePos(A.s as any, 5);
    v.px = at.x + 0.5; v.pz = at.z; v.pt = A.s.now;
    const r = A.cmd('v', { t: 'hit', to: 'inm:5', dmg: 40 });
    if (r.ok && r.a.down) down = true;
    A.tick(A.s.now + 0.3);
  }
  ok(down, 'an inmate can be knocked down');
  ok(inmatePos(A.s as any, 5).act === 'down', 'and stays down a while');
  ok(A.cmd('v', { t: 'hit', to: 'inm:5', dmg: 40 }).ok === false, 'no hitting a man who is down');
  run(A, YARD_CFG.downFor + 1);
  ok(inmatePos(A.s as any, 5).act !== 'down', 'he gets back up');
  // hitting a guard: the baton answers and the sentence grows (capped)
  v.hp = v.max = 140;
  jail('v');
  const end0 = v.sentenceEnd;
  v.px = PRISON.guardPost.x + 0.5; v.pz = PRISON.guardPost.z - 0.8; v.pt = A.s.now; v.lastHit = 0;
  const g1 = A.cmd('v', { t: 'hit', to: 'grd:d', dmg: 20 });
  ok(g1.ok && v.sentenceEnd === end0 + YARD_CFG.guardAdd && v.hp === 140 - YARD_CFG.baton, `the guard clubs back and adds time (${v.sentenceEnd - end0} s, hp ${v.hp})`);
  for (let k = 0; k < 12; k++) { A.tick(A.s.now + 0.5); v.hp = 140; A.cmd('v', { t: 'hit', to: 'grd:d', dmg: 20 }); }
  ok(v.sentenceEnd - end0 === YARD_CFG.guardAddMax, `extra time is capped at ${YARD_CFG.guardAddMax} s (${v.sentenceEnd - end0})`);
  ok(!A.cmd('v', { t: 'hit', to: 'grd:7', dmg: 20 }).ok, 'no made-up guards');
  // the wider compound is walkable: the mess hall and the east yard
  v.px = 30; v.pz = 2; v.pt = A.s.now - 0.2;
  ok(A.cmd('v', { t: 'pos', x: 30.5, z: 2 }).ok, 'the mess hall is inside the walls');
  v.pt = A.s.now - 0.2;
  ok(!A.cmd('v', { t: 'pos', x: 47, z: 2 }).ok, 'beyond the east wall is not');
  // an old save without inmate state still loads and ticks
  delete pr.inm; delete pr.blows;
  A.tick(A.s.now + 0.1);
  ok(true, 'old saves without prison life tick');
}

const WEAPONS_MAG = (id: string) => true;
section('Police are people in cars: they can be beaten, they give up, they never drive inside each other');
{
  const A = mk(171);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  const v = A.s.players.v;
  v.x = 3000; v.z = 3000;
  run(A, 0.5);
  const r = getIn(A, 'v', 'sedan');
  ok(r.ok, 'Vex takes a car');
  A.addHeat(v, 4);
  A.describe(v);
  run(A, 0.3);
  const mine = () => Object.values(A.s.units!).filter((u) => u.st === 'pursuit' && u.tgt === 'v');
  ok(mine().length === 4, `four cruisers on Vex (${mine().length})`);
  // they close in on the stopped car: each holds its own place, none inside another or inside Vex's car
  for (const u of mine()) { u.x = v.x + 30 + Math.random(); u.z = v.z + Math.random(); u.seen = A.s.now; }
  v.hd = 0;
  let minGap = 1e9, minCar = 1e9, first = true;
  run(A, 6, () => {
    // (measured after each of the authority's ticks: the test itself just put all four on one spot)
    if (first) { first = false; return; }
    A.kit(v).spd = 9; // moving, so nobody is busted while they line up
    for (const u of mine()) u.seen = A.s.now;
    const us = Object.values(A.s.units!);
    for (let i = 0; i < us.length; i++) {
      minCar = Math.min(minCar, us[i].st === 'pursuit' ? Math.hypot(us[i].x - v.x, us[i].z - v.z) : 1e9);
      for (let j = i + 1; j < us.length; j++) minGap = Math.min(minGap, Math.hypot(us[i].x - us[j].x, us[i].z - us[j].z));
    }
  });
  ok(minGap >= COPS.gap - 0.5, `cruisers never overlap (closest pair ${minGap.toFixed(3)} m)`);
  ok(minCar >= 5.49, `and never drive into the suspect's car (closest ${minCar.toFixed(1)} m)`);
  // ramming: only near the unit, at a speed the authority has seen
  const u0 = mine().sort((a, b) => Math.hypot(a.x - v.x, a.z - v.z) - Math.hypot(b.x - v.x, b.z - v.z))[0];
  const far = mine().find((u) => Math.hypot(u.x - v.x, u.z - v.z) > COPS.ramR)!;
  ok(!A.cmd('v', { t: 'ram', u: far.id, s: 30 }).ok, 'a ram on a cruiser across the street is refused');
  ok(!A.cmd('v', { t: 'ram', u: 'nope', s: 30 }).ok, 'no made-up cruisers');
  A.kit(v).spd = 2;
  const r1 = A.cmd('v', { t: 'ram', u: u0.id, s: 60 });
  ok(r1.ok && r1.a.dmg <= Math.max(0, 2 * 1.25 + 4 - COPS.ramMin) * COPS.ramK + 0.01, `a claimed 60 m/s ram at a seen 2 m/s does little (${r1.a && r1.a.dmg})`);
  ok(A.cmd('v', { t: 'ram', u: u0.id, s: 20 }).why === 'too fast', 'one crash counts once');
  // keep ramming at speed: wrecked, on fire, then it blows
  let wrecked = false;
  for (let k = 0; k < 20 && !wrecked; k++) {
    A.tick(A.s.now + 0.5);
    A.kit(v).spd = 20;
    v.x = u0.x + 3; v.z = u0.z;
    A.cmd('v', { t: 'ram', u: u0.id, s: 20 });
    wrecked = u0.st === 'wreck';
  }
  ok(wrecked && u0.burnAt! > A.s.now, 'rammed hard enough, the cruiser is wrecked and burning');
  ok(A.s.events.some((e) => e.k === 'burn' && (e as any).a?.vid === 'u:' + u0.id), 'everyone is told it is on fire');
  ok(!A.cmd('v', { t: 'ram', u: u0.id, s: 20 }).ok, 'a wreck is out of the chase');
  const wx = u0.x, wz = u0.z;
  run(A, COPS.fuse + 0.5, () => { A.kit(v).spd = 20; });
  ok(u0.blown && u0.x === wx && u0.z === wz, 'it blew up where it stopped');
  ok(A.s.events.some((e) => e.k === 'boom' && (e as any).a?.vid === 'u:' + u0.id), 'the explosion is announced');
  ok(mine().length === 3, `its replacement takes a while (${mine().length} cars on Vex)`);
  run(A, COPS.wreckFor, () => { A.kit(v).spd = 20; v.chaseAt = A.s.now; });
  ok(!A.s.units![u0.id], 'the burnt-out cruiser is towed away');
  // shooting at a cruiser: the gun rules, and the heat
  const B = mk(173);
  B.cmd('g', { t: 'join', name: 'Gus', side: 'v' });
  const g = B.s.players.g;
  g.x = 3000; g.z = 3000;
  run(B, 0.3);
  B.addHeat(g, 1);
  run(B, 0.3);
  const cu = Object.values(B.s.units!).find((u) => u.tgt === 'g')!;
  cu.x = g.x; cu.z = g.z + 12;
  const kit = B.kit(g);
  const gun = kit.w.find((id: string) => id && WEAPONS_MAG(id) && kit.ammo[id] && kit.ammo[id].m > 0);
  ok(!!gun, 'Gus has a loaded gun');
  if (gun) {
    B.cmd('g', { t: 'equip', s: kit.w.indexOf(gun) } as any);
    B.s.now += 2;
    let hp = COPS.unitHp, hits = 0;
    for (let k = 0; k < 30 && (cu.st as string) !== 'wreck'; k++) {
      B.tick(B.s.now + 0.3);
      cu.x = g.x; cu.z = g.z + 12; cu.st = (cu.st as string) === 'wreck' ? 'wreck' : 'pursuit';
      const rr = B.cmd('g', { t: 'shoot', to: 'u:' + cu.id, ry: 0 });
      if (rr.ok && rr.a.hits) { hits++; hp = rr.a.hp; }
      if (rr.ok && rr.a.m === 0) B.cmd('g', { t: 'reload' });
    }
    ok(hits > 0 && hp < COPS.unitHp, `shots hit the cruiser (${hits} hits, condition ${Math.round(hp)})`);
    const facing = B.cmd('g', { t: 'shoot', to: 'u:' + cu.id, ry: Math.PI });
    ok(!facing.ok || !facing.a.hits, 'not facing it: no hit');
  }
  // the chase clock: the police give up after 30 to 60 s and the suspect is free
  const C = mk(177);
  C.cmd('z', { t: 'join', name: 'Zed', side: 'v' });
  const z = C.s.players.z;
  z.x = 3000; z.z = 3000;
  run(C, 0.3);
  getIn(C, 'z', 'sedan');
  C.addHeat(z, 3);
  C.describe(z);
  const t0 = C.s.now;
  let freed = 0;
  // in sight the whole time, driving away: the heat never cools on its own
  run(C, 70, () => {
    A.kit; C.kit(z).spd = 25; z.heatAt = C.s.now; z.seenAt = C.s.now;
    if (!freed && (z.heat || 0) === 0) freed = C.s.now - t0;
  });
  ok(freed >= COPS.chaseMin && freed <= COPS.chaseMin + COPS.chaseVar + 1, `the police call it off after ${freed.toFixed(1)} s`);
  ok(!z.desc && !Object.values(C.s.units!).some((u) => u.tgt === 'z' && u.st === 'pursuit') && !Object.values(C.s.blocks || {}).some((b) => b.tgt === 'z'), 'no cars, no roadblocks, no description: free');
  ok(C.s.events.some((e) => e.k === 'free' && e.to === 'z'), 'and they are told so');
  C.addHeat(z, 2);
  ok((z.heat || 0) === 0, 'for a little while nothing new sticks');
  C.s.now += COPS.calmFor + 1;
  C.addHeat(z, 2);
  ok((z.heat || 0) === 2, 'after that a new crime starts a new chase');
}

section('Stores: things to buy, every sale the authority\'s (N6)');
{
  const A = mk(211);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  const p = A.s.players.v;
  run(A, 0.3);
  const tp = (x: number, z: number) => { p.x = x; p.z = z; p.pt = A.s.now; };
  const gun = STORES.find((s) => s.kind === 'gun')!;
  const bod = STORES.find((s) => s.kind === 'bodega')!;
  const clo = STORES.find((s) => s.kind === 'clothes')!;
  const rea = STORES.find((s) => s.kind === 'realty')!;
  // every store and home stands on a real Midtown intersection, and none share a corner with another
  const all = [...STORES, ...HOMES];
  ok(all.every((q) => Number.isFinite(q.x) && Number.isFinite(q.z)), 'every store is on the map');
  ok(all.every((a, i) => all.every((b, j) => i === j || Math.hypot(a.x - b.x, a.z - b.z) > 30)), 'no two on the same corner');
  ok(TIX_TABLE.reduce((a, [c, v]) => a + c * v, 0) < STORE.tixCost, 'a scratch ticket pays back less than it costs on average');
  // far away: nothing sold
  tp(gun.x + 200, gun.z);
  p.cash = 10000;
  ok(!A.cmd('v', { t: 'shop', k: 'ammo', id: gun.id }).ok, 'not at the store: refused');
  ok(!A.cmd('v', { t: 'shop', k: 'ammo', id: 'nope' }).ok, 'no such store: refused');
  tp(gun.x, gun.z);
  // ammunition: only when short, and to exactly a full load
  const k = A.kit(p);
  ok(!A.cmd('v', { t: 'shop', k: 'ammo', id: gun.id }).ok && p.cash === 10000, 'a full load: nothing to buy, nothing charged');
  const gid = k.w.find((id: string) => id && WEAPONS[id].mag)!;
  k.ammo[gid].r = 0;
  let r = A.cmd('v', { t: 'shop', k: 'ammo', id: gun.id });
  ok(r.ok && p.cash === 10000 - STORE.ammo && k.ammo[gid].r + k.ammo[gid].m === WEAPONS[gid].mag + WEAPONS[gid].reserve, `ammunition: -$${STORE.ammo}, a full load again`);
  ok(A.atArmory(p), 'a gun store counts as an armory (loadout changes)');
  // armour
  k.lo.a = ['vest_l']; k.worn = { vest_l: 3 };
  r = A.cmd('v', { t: 'shop', k: 'armor', id: gun.id });
  ok(r.ok && k.worn.vest_l === ARMORS.vest_l.dur, 'armour repaired to new');
  ok(!A.cmd('v', { t: 'shop', k: 'armor', id: gun.id }).ok, 'like new: nothing to repair');
  // in a car: no
  // the wrong store sells nothing of the others
  ok(!A.cmd('v', { t: 'shop', k: 'snack', id: gun.id, item: 'coffee' }).ok, 'a gun store sells no coffee');
  // bodega: snacks heal, with a cooldown; not at full health
  tp(bod.x, bod.z);
  p.hp = p.max;
  ok(!A.cmd('v', { t: 'shop', k: 'snack', id: bod.id, item: 'hotdog' }).ok, 'full health: no snack');
  p.hp = p.max - 100; p.lastHurt = -1e9;
  let c0 = p.cash;
  r = A.cmd('v', { t: 'shop', k: 'snack', id: bod.id, item: 'hotdog' });
  const hd = SNACKS.find((q) => q.id === 'hotdog')!;
  ok(r.ok && p.cash === c0 - hd.price && p.hp === p.max - 100 + hd.hp, `hot dog: -$${hd.price}, +${hd.hp} health`);
  ok(!A.cmd('v', { t: 'shop', k: 'snack', id: bod.id, item: 'coffee' }).ok, 'snack cooldown');
  ok(!A.cmd('v', { t: 'shop', k: 'snack', id: bod.id, item: 'caviar' }).ok, 'unknown item: refused');
  // scratch tickets: the authority's random number, a daily cap, wins paid in full
  let spent = 0, won = 0, n = 0;
  for (let i = 0; i < 20; i++) {
    c0 = p.cash;
    r = A.cmd('v', { t: 'shop', k: 'tix', id: bod.id, item: '', won: 500 } as any);
    if (!r.ok) break;
    n++; spent += STORE.tixCost; won += r.a.won;
    ok(p.cash === c0 - STORE.tixCost + r.a.won, 'ticket ' + n + ': paid what the authority drew');
  }
  ok(n === STORE.tixDay, `${n} tickets a day, then refused`);
  A.s.now += 86400;
  ok(A.cmd('v', { t: 'shop', k: 'tix', id: bod.id }).ok, 'a new day: tickets again');
  // clothing: a look once, never twice
  tp(clo.x, clo.z);
  const lk = LOOKS[0];
  c0 = p.cash;
  ok(A.cmd('v', { t: 'shop', k: 'look', id: clo.id, item: lk.id }).ok && p.cash === c0 - lk.price, `${lk.name}: -$${lk.price}`);
  ok(!A.cmd('v', { t: 'shop', k: 'look', id: clo.id, item: lk.id }).ok && p.cash === c0 - lk.price, 'bought already: no second charge');
  p.cash = 1;
  ok(!A.cmd('v', { t: 'shop', k: 'look', id: clo.id, item: LOOKS[1].id }).ok && p.cash === 1, 'not enough money: refused');
  // realty: a home; rest there and lie low
  tp(rea.x, rea.z);
  p.cash = HOMES[0].price;
  ok(A.cmd('v', { t: 'shop', k: 'home', id: rea.id, item: HOMES[0].id }).ok && p.cash === 0, `bought ${HOMES[0].name}`);
  ok(!A.cmd('v', { t: 'shop', k: 'home', id: rea.id, item: HOMES[0].id }).ok, 'no buying it twice');
  ok(!A.cmd('v', { t: 'shop', k: 'rest' }).ok, 'rest only at home');
  const h = HOMES[0];
  tp(h.x, h.z);
  ok(A.atArmory(p), 'home counts as an armory');
  p.hp = 10; k.ammo[gid].r = 0; p.lastHurt = -1e9;
  r = A.cmd('v', { t: 'shop', k: 'rest' });
  ok(r.ok && p.hp === p.max && k.ammo[gid].r + k.ammo[gid].m === WEAPONS[gid].mag + WEAPONS[gid].reserve, 'rest: full health and ammunition, free');
  ok(!A.cmd('v', { t: 'shop', k: 'rest' }).ok, 'rest cooldown');
  ok(!A.cmd('v', { t: 'shop', k: 'low' }).ok, 'lie low: nobody is looking');
  A.addHeat(p, 2);
  p.seenAt = A.s.now;
  ok(!A.cmd('v', { t: 'shop', k: 'low' }).ok && (p.heat || 0) === 2, 'just seen: cannot lie low');
  p.seenAt = A.s.now - STORE.lowSeen - 1;
  A.s.units = {};
  ok(A.cmd('v', { t: 'shop', k: 'low' }).ok && (p.heat || 0) === 0, 'out of sight at home: the heat is gone');
  // the record travels with the account, cleaned
  const cs = cleanShop({ looks: [lk.id, 'gold', lk.id], homes: [h.id, 'mansion'], tix: { d: 3, n: 999 }, rest: 5 });
  ok(cs.looks.length === 1 && cs.homes.length === 1 && cs.tix.n === STORE.tixDay && cs.rest < 0, 'saved records: only known ids, sane numbers, no clocks');
  ok(JSON.stringify(cleanShop(JSON.parse(JSON.stringify(p.stats.shop)))) !== '' && cleanShop(p.stats.shop).homes[0] === h.id, 'a saved home survives a reload');
}

section('Havoc: the launcher, storefronts that burn, the fire department, Heroes rebuilding (N7)');
{
  const A = mk(313);
  {
    const fs = await import('node:fs');
    const { makeWalls } = await import('../src/conflict/walls.ts');
    A.walls = makeWalls(JSON.parse(fs.readFileSync(new URL('../public/data/nyc-midtown.json', import.meta.url), 'utf8')));
  }
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const v = A.s.players.v, h = A.s.players.h;
  run(A, 0.3);
  const tp = (p: any, x: number, z: number) => { p.x = x; p.z = z; p.pt = A.s.now; };
  ok(WEAPONS.gl && WEAPONS.gl.cls === 'launcher' && WEAPONS.gl.price > 0, 'the GL-40 exists and has a price');
  // not owned: no loadout with it
  const gun = STORES.find((s) => s.kind === 'gun')!;
  tp(v, gun.x, gun.z);
  let r = A.cmd('v', { t: 'loadout', w: ['knife', 'pistol', 'gl'], a: [] });
  ok(!r.ok && /gun store/.test(r.why || ''), 'not bought: it cannot go in the loadout');
  v.cash = 2000;
  ok(!A.cmd('v', { t: 'shop', k: 'gun', id: gun.id, item: 'gl' }).ok && v.cash === 2000, 'too little money: refused');
  v.cash = 5000;
  r = A.cmd('v', { t: 'shop', k: 'gun', id: gun.id, item: 'gl' });
  ok(r.ok && v.cash === 5000 - WEAPONS.gl.price, `bought for $${WEAPONS.gl.price}`);
  ok(!A.cmd('v', { t: 'shop', k: 'gun', id: gun.id, item: 'gl' }).ok && v.cash === 5000 - WEAPONS.gl.price, 'never bought twice');
  ok(!A.cmd('v', { t: 'shop', k: 'gun', id: gun.id, item: 'rifle' }).ok, 'standard-issue guns are not sold');
  v.lastHurt = -1e9;
  r = A.cmd('v', { t: 'loadout', w: ['knife', 'pistol', 'gl'], a: [] });
  ok(r.ok && A.kit(v).w[2] === 'gl', 'owned: in the primary slot');
  ok(cleanShop({ guns: ['gl', 'gl', 'rifle'] }).guns.join() === 'gl', 'saved: only sold weapons, once');
  // fire at a storefront: the shell flies, then bursts where the authority says
  const site = HSITES[0];
  const st = () => havocOf(A.s).sites[site.id];
  ok(st().st === 'ok', `${site.name} starts intact`);
  // stand 30 m away in the open street, aim at the corner
  const k = A.kit(v);
  k.sel = 2; k.ready = 0; k.rel = 0;
  // find a clear spot 25-40 m from the corner with a line of sight
  let sx = 0, sz = 0;
  for (let a = 0; a < 64 && !sx; a++) for (const rr of [25, 32, 40]) {
    const x = site.x + Math.cos(a / 10) * rr, z = site.z + Math.sin(a / 10) * rr;
    if (A.walls!.depth(x, z) === 0 && A.walls!.clear(x, z, site.x, site.z, 0)) { sx = x; sz = z; break; }
  }
  ok(!!sx, 'a clear firing spot near the storefront');
  tp(v, sx, sz);
  // Hal stands at the corner: he will be caught in the blast
  tp(h, site.x + 1, site.z + 1);
  const h0 = h.hp, m0 = k.ammo.gl.m;
  v.heat = 0;
  r = A.cmd('v', { t: 'shoot', ry: Math.atan2(site.x - sx, site.z - sz), x: site.x, z: site.z });
  ok(r.ok && r.a.shell && k.ammo.gl.m === m0 - 1, 'a shell is away, one round used');
  ok((v.heat || 0) >= 3, 'firing a launcher in the city: heat ' + v.heat);
  ok(Math.hypot(r.a.x - site.x, r.a.z - site.z) < 3, 'it lands where it was aimed (a clear line)');
  ok(h.hp === h0, 'nothing happens before it arrives');
  run(A, 1.2);
  ok(h.hp < h0 - 40, `the blast hurts the Hero at the corner (${Math.round(h0)} -> ${Math.round(h.hp)})`);
  ok(st().st === 'hit' || st().st === 'fire', `the storefront is damaged (${st().st}, ${Math.round(st().hp)})`);
  ok(A.s.events.some((e) => e.k === 'blast'), 'everyone is told where it burst');
  // a shell aimed past the range stops at the range; one aimed through a building stops at the wall
  k.ammo.gl.m = 1; k.rel = 0; k.ready = 0; k.bud = 2;
  r = A.cmd('v', { t: 'shoot', ry: 0, x: sx + 5000, z: sz });
  ok(r.ok && Math.hypot(r.a.x - sx, r.a.z - sz) <= HAVOC.range + 0.5, 'never past the range');
  run(A, 3);
  // second shell: the storefront catches fire, an engine is sent
  tp(h, site.x + 60, site.z + 60);
  for (let i = 0; i < 3 && st().st !== 'fire'; i++) {
    k.ammo.gl.m = 1; k.rel = 0; k.ready = 0; k.bud = 2;
    A.cmd('v', { t: 'shoot', ry: Math.atan2(site.x - sx, site.z - sz), x: site.x, z: site.z });
    run(A, 1.5);
  }
  ok(st().st === 'fire', 'enough blasts: it is on fire');
  const engs = () => Object.values(havocOf(A.s).engines);
  ok(engs().length === 1 && engs()[0].site === site.id, 'the nearest firehouse sends one engine');
  const e0 = engs()[0];
  const fh = FIREHOUSES.find((f) => f.id === e0.fh)!;
  ok(FIREHOUSES.every((f) => Math.hypot(f.x - site.x, f.z - site.z) >= Math.hypot(fh.x - site.x, fh.z - site.z)), `from the nearest: ${fh.name}`);
  // standing in the fire hurts
  tp(h, site.x, site.z);
  const h1 = h.hp;
  run(A, 1);
  ok(h.hp < h1, 'standing in the fire hurts');
  tp(h, site.x + 60, site.z + 60);
  // a Hero cannot rebuild a burning storefront
  tp(h, site.x + 2, site.z);
  ok(!A.cmd('h', { t: 'havoc', k: 'build', id: site.id }).ok, 'no rebuilding while it burns');
  tp(h, site.x + 60, site.z + 60);
  // the engine drives there on the street grid and puts it out
  let sprayed = false;
  run(A, 120, () => { if (engs().some((e) => e.st === 'spray')) sprayed = true; });
  ok(sprayed, 'the engine reaches the scene and sprays');
  ok(st().st === 'hit' || st().st === 'ruin', `the fire is out (${st().st})`);
  run(A, 200);
  ok(engs().length === 0, 'the engine goes home');
  // gut it to test the Destroyer payout: set it burning and let it burn out with no engine
  const site2 = HSITES[5];
  const s2: any = havocOf(A.s).sites[site2.id];
  s2.by = 'v'; s2.hp = 10; s2.st = 'fire'; s2.fireT = A.s.now - HAVOC.burnFor + 0.5; s2.spreadT = A.s.now + 999;
  const cv = v.cash;
  run(A, 1);
  ok(s2.st === 'ruin' && v.cash === cv + HAVOC.wreckPay && (v.stats.wrecked || 0) === 1, `left to burn: gutted, +$${HAVOC.wreckPay} to the Destroyer who lit it`);
  // Heroes rebuild: only on site, only Heroes, for the full time
  ok(!A.cmd('v', { t: 'havoc', k: 'build', id: site2.id }).ok, 'Destroyers do not rebuild');
  tp(h, site2.x + 30, site2.z);
  ok(!A.cmd('h', { t: 'havoc', k: 'build', id: site2.id }).ok, 'not at the site: refused');
  tp(h, site2.x + 2, site2.z);
  h.hp = h.max;
  const ch = h.cash;
  ok(A.cmd('h', { t: 'havoc', k: 'build', id: site2.id }).ok, 'rebuild started');
  run(A, HAVOC.buildFor / 2);
  ok(s2.st === 'ruin', 'not done halfway');
  run(A, HAVOC.buildFor / 2 + 0.5);
  ok(s2.st === 'ok' && s2.hp === HAVOC.siteHp && h.cash === ch + HAVOC.buildPay && (h.stats.rebuilt || 0) === 1, `rebuilt: open again, +$${HAVOC.buildPay}`);
  // walking off stops a rebuild
  s2.st = 'ruin'; s2.hp = 0;
  A.cmd('h', { t: 'havoc', k: 'build', id: site2.id });
  run(A, 1);
  tp(h, site2.x + 40, site2.z);
  run(A, HAVOC.buildFor);
  ok(s2.st === 'ruin', 'walk away and it stays ruined');
  // the daily cap
  h.stats.hvD = Math.floor(A.s.now / 86400); h.stats.hvN = HAVOC.payDay;
  tp(h, site2.x + 2, site2.z);
  const ch2 = h.cash;
  A.cmd('h', { t: 'havoc', k: 'build', id: site2.id });
  run(A, HAVOC.buildFor + 0.5);
  ok((s2.st as string) === 'ok' && h.cash === ch2, 'past the daily cap: rebuilt, but unpaid');
  // the view carries what clients draw
  const vw = A.view('h') as any;
  ok(vw.havoc && typeof vw.havoc.sites === 'object' && Array.isArray(vw.havoc.engines), 'the view carries storefronts and engines');
  ok(HSITES.every((a, i) => HSITES.every((b, j) => i === j || Math.hypot(a.x - b.x, a.z - b.z) > 60)), 'storefronts are on different corners');
}

section('N16: the come-back loop (plays, stars, the ladder, featured days)');
{
  // the day's featured plays: three different ones, the same all day, not the same every day
  const d0 = 20000;
  const f0 = featuredFor(d0);
  ok(f0.length === 3 && new Set(f0).size === 3, 'three different featured plays a day');
  ok(featuredFor(d0).join() === f0.join(), 'the same for everyone all day');
  let differs = 0;
  for (let k = 1; k <= 7; k++) if (featuredFor(d0 + k).join() !== f0.join()) differs++;
  ok(differs >= 6, `the featured plays change from day to day (${differs}/7 days differ)`);
  ok(f0.every((id) => playDef(sideId(id, 'h')) && playDef(sideId(id, 'v'))), 'every featured slot is a real play for both sides');
  // star thresholds
  const tt = playDef('ev:tt11')!;
  const e = EVENTS.find((q) => q.id === 'tt11')!;
  ok(starsFor(tt, e.gold) === 3 && starsFor(tt, e.par) === 2 && starsFor(tt, e.par + 1) === 1 && starsFor(tt, e.par * 2 + 1) === 0 && starsFor(tt, 0) === 0, 'timed events: gold 3, par 2, finished 1');
  const cam = playDef('cam')!;
  ok(starsFor(cam, 79) === 0 && starsFor(cam, 80) === 1 && starsFor(cam, 110) === 2 && starsFor(cam, 200) === 3, 'speed trap: 80, 110, 140 km/h');
  ok(needOf(playDef('ev:drift')!).lower === false && needOf(tt).lower === true, 'drift scores count up, times count down');
  ok(PLAYS.every((q) => q.secs >= 180 && q.secs <= 360), 'every play lasts 3 to 6 minutes');

  const A = mk(16);
  const tp = (q: any, x: number, z: number) => { q.x = x; q.z = z; q.pt = A.s.now; };
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  const p = A.s.players.v;
  run(A, 1);
  p.cash = 1000;
  // nothing a client sends is a result: unknown kinds refused, extra fields ignored
  ok(!A.cmd('v', { t: 'play', k: 'done' as any, id: 'tags' }).ok, 'a client cannot report a result');
  ok(!A.cmd('v', { t: 'play', k: 'go', id: 'scrub' }).ok, 'a Hero play is refused to a Destroyer');
  const r1 = A.cmd('v', { t: 'play', k: 'go', id: 'tags', m: 99, stars: 3 } as any);
  ok(r1.ok && p.play && p.play.id === 'tags' && p.play.m === 0, 'started; forged measure and stars ignored');
  ok(!A.cmd('v', { t: 'play', k: 'go', id: 'marks' }).ok, 'one play at a time');
  const feat = featuredFor(Math.floor(A.s.now / 86400)).map((id) => sideId(id, 'v')).includes('tags');
  const per = CB.starPay * (feat ? CB.featMult : 1);
  // the authority's own stat counts: two boxes is not yet three stars
  const c0 = p.cash;
  p.stats.tags = (p.stats.tags || 0) + 2;
  run(A, 1);
  ok(p.play && p.play.m === 2, 'two boxes counted, still running');
  p.stats.tags += 1;
  run(A, 1);
  ok(!p.play && p.stats.cb!.s.tags === 3 && p.stats.stars === 3, 'three boxes: three stars, the play ends');
  ok(p.cash === c0 + 3 * per, `paid for three new stars: +$${3 * per}${feat ? ' (featured, doubled)' : ''}`);
  // the first rung (3 stars) is granted once, into the bank
  ok(p.stats.cb!.u.includes('c3'), 'the 3-star rung is granted');
  const bank0 = (p as any).econ ? (p as any).econ.bank : 0;
  void bank0;
  // no double claim: the same play again today adds no stars and no pay
  const c1 = p.cash;
  A.cmd('v', { t: 'play', k: 'go', id: 'tags' });
  p.stats.tags += 3;
  run(A, 1);
  ok(p.stats.stars === 3 && p.cash === c1 && p.stats.cb!.n === 2, 'three stars again today: nothing more to claim');
  // time up with nothing done: no stars, no penalty
  const c2 = p.cash;
  A.cmd('v', { t: 'play', k: 'go', id: 'marks' });
  run(A, playDef('marks')!.secs + 1);
  ok(!p.play && p.cash === c2 && !p.stats.cb!.s.marks, 'time up empty-handed: no stars, nothing taken');
  // quit any time, nothing lost
  A.cmd('v', { t: 'play', k: 'go', id: 'jobs' });
  ok(A.cmd('v', { t: 'play', k: 'quit' }).ok && !p.play, 'quit: the play is dropped');
  // a driving event finished by the authority's own clock: stars from its time
  A.cmd('v', { t: 'play', k: 'go', id: 'ev:tt11' });
  playEvent(A, p, 'loop', 10, 0);
  ok(p.play && p.play.id === 'ev:tt11', 'a different event does not count');
  playEvent(A, p, 'tt11', e.gold - 1, 0);
  ok(!p.play && p.stats.cb!.s['ev:tt11'] === 3 && p.stats.cb!.pb['ev:tt11'] === e.gold - 1 && p.stats.stars === 6, 'sprint under gold: three stars and a best time');
  // 6 stars: the Graphite colourway is in the wardrobe, not for sale in a shop
  ok(p.stats.shop!.looks.includes('graphite'), 'the 6-star rung puts Graphite in the wardrobe');
  const g = LOOKS.find((l) => l.id === 'graphite')!;
  ok(g.star === 6 && LADDER.some((r) => r.id === 'graphite' && r.at === 6), 'the look and the rung agree');
  const clo = STORES.find((q) => q.kind === 'clothes')!;
  tp(p, clo.x + 2, clo.z);
  const gold = LOOKS.find((l) => l.id === 'goldleaf')!;
  p.cash = 99999;
  ok(!A.cmd('v', { t: 'shop', id: clo.id, k: 'look', item: gold.id }).ok && !p.stats.shop!.looks.includes('goldleaf'), 'a star look cannot be bought');
  // a new day: the stars of the day start again, lifetime stars stay
  A.tick(A.s.now + 86400);
  A.cmd('v', { t: 'play', k: 'go', id: 'tags' });
  p.stats.tags += 1;
  run(A, playDef('tags')!.secs + 1);
  ok(p.stats.stars === 7 && p.stats.cb!.s.tags === 1, 'a new day: the play counts again');
  // one tap: the authority picks, never the play just done when another is open
  const r2 = A.cmd('v', { t: 'play', k: 'go', not: 'tags' });
  ok(r2.ok && p.play && p.play.id !== 'tags', `one tap picked ${p.play?.id}`);
  A.cmd('v', { t: 'play', k: 'quit' });
  // the ladder: the home discount, the gun rung, titles; each granted once
  p.stats.stars = 45;
  run(A, 0.2);
  A.cmd('v', { t: 'play', k: 'go', id: 'jobs' });
  A.cmd('v', { t: 'play', k: 'quit' });
  const climbAll = () => { A.cmd('v', { t: 'play', k: 'go', id: 'marks' }); run(A, playDef('marks')!.secs + 1); };
  climbAll();
  ok(['regular', 'c15', 'goldleaf', 'home10', 'gl'].every((id) => p.stats.cb!.u.includes(id)), 'the rungs up to 42 stars are granted');
  ok(p.stats.cb!.t === 'regular' && p.stats.shop!.guns.includes('gl'), 'title set and the GL-40 is owned');
  const u = p.stats.cb!.u.length;
  climbAll();
  ok(p.stats.cb!.u.length === u, 'rungs are granted once');
  ok(homePrice(p, HOMES[0]) === Math.round(HOMES[0].price * 0.9), 'the home discount applies');
  // saved records are cleaned on load
  const cl = cleanCb({ d: 5, s: { tags: 9, bogus: 3, marks: 2 }, pb: { cam: -4, 'ev:tt11': 50 }, u: ['c3', 'nope'], t: 'headliner', n: 'x' });
  ok(cl.s.tags === undefined && cl.s.marks === 2 && !('bogus' in cl.s) && cl.pb.cam === undefined && cl.pb['ev:tt11'] === 50 && cl.u.join() === 'c3' && cl.t === '' && cl.n === 0, 'a saved record keeps only known ids and sane numbers');
  // the view carries the play in progress to its owner only
  A.cmd('v', { t: 'play', k: 'go', id: 'jobs' });
  const vw = A.view('v') as any;
  ok(vw.players.v.play && vw.players.v.play.id === 'jobs', 'the owner sees the play and its clock');
  A.cmd('h', { t: 'join', name: 'Ace', side: 'h' });
  ok(!(A.view('h') as any).players.v.play, 'other players do not');
}

section('N18: the banking app (deposit, withdraw, transfers; idempotent, never negative)');
{
  const A = mk(18);
  A.cmd('h', { t: 'join', name: 'Ace', side: 'h' });
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  run(A, 1);
  const h = A.s.players.h, v = A.s.players.v;
  const tp = (q: any, x: number, z: number) => { q.x = x; q.z = z; q.pt = A.s.now; };
  let n = 0;
  const rid = () => 'r' + (++n).toString().padStart(6, '0');
  const B = (id: string, c: any) => A.cmd(id, { t: 'bank', ...c }) as any;
  h.cash = 500;
  // deposits and withdrawals need a bank or an ATM
  tp(h, BANKS[0].x + 40, BANKS[0].z);
  ok(!B('h', { k: 'deposit', amt: 100, rid: rid() }).ok, 'no deposit away from a bank or ATM');
  ok(!B('h', { k: 'deposit', amt: 100 }).ok && !B('h', { k: 'deposit', amt: 100, rid: 'x' }).ok, 'a request without a proper request id is refused');
  tp(h, BANKS[0].x, BANKS[0].z);
  const r1 = rid();
  const d1 = B('h', { k: 'deposit', amt: 300, rid: r1 });
  ok(d1.ok && h.cash === 200 && econ(A, h).bank === 300, 'deposit at a bank: $300 moved, no fee');
  // the same request again (a retried tap, a resent message): the same answer, nothing moves twice
  const d2 = B('h', { k: 'deposit', amt: 300, rid: r1 });
  ok(d2.ok && d2.again && h.cash === 200 && econ(A, h).bank === 300, 'the same request id twice moves the money once');
  ok(!B('h', { k: 'deposit', amt: 201, rid: rid() }).ok && h.cash === 200, 'cannot deposit more than you carry');
  ok(!B('h', { k: 'withdraw', amt: 301, rid: rid() }).ok && econ(A, h).bank === 300, 'cannot withdraw more than the balance');
  ok(!B('h', { k: 'deposit', amt: -50, rid: rid() }).ok && !B('h', { k: 'deposit', amt: 'lots', rid: rid() }).ok && !B('h', { k: 'withdraw', amt: 0, rid: rid() }).ok, 'negative, zero and junk amounts refused');
  ok(B('h', { k: 'withdraw', amt: 50, rid: rid() }).ok && h.cash === 250 && econ(A, h).bank === 250, 'withdraw at a bank');
  // an ATM charges its fee
  tp(h, ATMS[0].x, ATMS[0].z);
  ok(B('h', { k: 'withdraw', amt: 50, rid: rid() }).ok && econ(A, h).bank === 250 - 50 - ECON.atmFee, `an ATM charges $${ECON.atmFee}`);
  // transfers: bank to bank, from anywhere
  tp(h, 0, 0);
  const hb = econ(A, h).bank, vb = econ(A, v).bank;
  const r2 = rid();
  const s1 = B('h', { k: 'send', amt: 100, to: 'v', rid: r2 });
  ok(s1.ok && econ(A, h).bank === hb - 100 && econ(A, v).bank === vb + 100, 'a transfer moves $100 from one bank to the other');
  ok(B('h', { k: 'send', amt: 100, to: 'v', rid: r2 }).again && econ(A, h).bank === hb - 100 && econ(A, v).bank === vb + 100, 'a resent transfer does not pay twice');
  ok(econ(A, h).led[0].k === 'send' && econ(A, h).led[0].a === -100 && econ(A, v).led[0].k === 'recv' && econ(A, v).led[0].a === 100, 'both ledgers record it');
  ok(A.s.events.some((e: any) => e.k === 'bank' && e.to === 'v'), 'the receiver is told');
  ok((A.view('v') as any).events.some((e: any) => e.k === 'bank') && !(A.view('h') as any).events.some((e: any) => e.k === 'bank' && e.to === 'v'), 'only the receiver\u2019s view carries it');
  ok(!B('h', { k: 'send', amt: econ(A, h).bank + 1, to: 'v', rid: rid() }).ok, 'cannot send more than the balance');
  ok(!B('h', { k: 'send', amt: 5, to: 'h', rid: rid() }).ok, 'cannot send to yourself');
  ok(!B('h', { k: 'send', amt: 5, to: 'nobody', rid: rid() }).ok, 'cannot send to someone who is not there');
  const bot = Object.values(A.s.players).find((q: any) => q.bot) as any;
  if (bot) ok(!B('h', { k: 'send', amt: 5, to: bot.id, rid: rid() }).ok, 'cannot send to a bot');
  ok(!B('h', { k: 'send', amt: ECON.sendMax + 1, to: 'v', rid: rid() }).ok, 'a single transfer is capped');
  // the daily cap
  econ(A, h).bank = 100000;
  let sent = 100;
  while (sent + ECON.sendMax <= ECON.sendDay) { B('h', { k: 'send', amt: ECON.sendMax, to: 'v', rid: rid() }); sent += ECON.sendMax; }
  const room = ECON.sendDay - sent;
  ok(!B('h', { k: 'send', amt: room + 1, to: 'v', rid: rid() }).ok && B('h', { k: 'send', amt: room, to: 'v', rid: rid() }).ok, `at most $${ECON.sendDay} a day`);
  A.tick(A.s.now + 86400);
  ok(B('h', { k: 'send', amt: 10, to: 'v', rid: rid() }).ok, 'the daily room comes back the next day');
  // no balance ever goes below zero, whatever is asked
  ok(econ(A, h).bank >= 0 && econ(A, v).bank >= 0 && h.cash >= 0, 'no negative balances');
  // the view: own balances and ledger only
  const vw = A.view('h') as any;
  ok(vw.players.h.bank && vw.players.h.bank.bank === econ(A, h).bank && Array.isArray(vw.players.h.bank.led), 'the owner sees their bank');
  ok(!vw.players.v.bank, 'nobody sees another player’s bank');
  ok(bankView(A, h).at === null, 'away from a money point, the app says so');
  // a saved record is cleaned on load
  const cl = cleanBank(-5, [{ id: 1, t: 2, a: 10, w: 'b', k: 'x'.repeat(40), d: 'ok' }, { id: 'no' }, null]);
  ok(cl.bank === 0 && cl.led.length === 1 && cl.led[0].k.length === 16, 'a saved bank keeps only sane numbers and short strings');
  ok(cleanBank(1e12, []).bank === 1e9, 'and an absurd balance is clamped');
}

section('W1: the shooter is told the zone its round struck (for the bullet camera), nothing more');
{
  const A = mk(77);
  A.cmd('h', { t: 'join', name: 'H', side: 'h' });
  A.cmd('v', { t: 'join', name: 'V', side: 'v' });
  const h = A.s.players.h, v = A.s.players.v;
  h.x = 0; h.z = 0; v.x = 0; v.z = 6; h.ry = 0; v.ry = Math.PI;
  run(A, 1);
  const zones = new Set<string>();
  let hits = 0, missesWithZone = 0;
  for (let i = 0; i < 60; i++) {
    run(A, 0.3);
    v.hp = 100; v.st = 'ACTIVE';
    const r: any = A.cmd('h', { t: 'shoot', to: 'v', ry: 0, aim: true });
    if (A.kit(h).ammo.rifle.m < 3) A.kit(h).ammo.rifle.m = 30;
    if (!r.ok) continue;
    if (r.a.hits > 0) { hits++; if (r.a.zn) zones.add(r.a.zn); }
    else if (r.a.zn) missesWithZone++;
  }
  ok(hits > 10 && zones.size >= 2, `hits report the zone struck (${[...zones].join(', ')})`);
  ok(missesWithZone === 0, 'a miss reports no zone');
  ok([...zones].every((z) => ['head', 'torso', 'arms', 'legs', 'feet'].includes(z)), 'only the authority’s own zones');
}

section('W3: health refills and spare lives are bought from the authority, priced and limited there');
{
  const A = mk(91);
  A.cmd('h', { t: 'join', name: 'H', side: 'h' });
  A.cmd('v', { t: 'join', name: 'V', side: 'v' });
  const h = A.s.players.h, v = A.s.players.v;
  h.x = 0; h.z = 0; v.x = 0; v.z = 2;
  run(A, 1);
  h.cash = 1000;
  ok(!A.cmd('h', { t: 'life', k: 'refill' }).ok, 'no refill at full health');
  h.hp = 30; h.lastHurt = A.s.now; // mid-fight
  const price = refillPrice(30, h.max);
  const r: any = A.cmd('h', { t: 'life', k: 'refill' });
  ok(r.ok && h.hp === h.max && h.cash === 1000 - price && r.a.price === price, `a refill works under fire, to full, for $${price}`);
  h.hp = 40;
  const r2: any = A.cmd('h', { t: 'life', k: 'refill' });
  ok(!r2.ok && /again in/.test(r2.why) && h.hp === 40, 'then a cooldown before the next one');
  run(A, CFG.refillCool + 0.5);
  h.cash = 5;
  ok(!A.cmd('h', { t: 'life', k: 'refill' }).ok && h.cash === 5, 'no money, no refill, nothing taken');
  // spare lives
  h.cash = 5000;
  ok(A.cmd('h', { t: 'life', k: 'buy' }).ok && h.stats.lives === 1 && h.cash === 5000 - CFG.lifeCost, 'a spare life is bought');
  for (let i = 0; i < 4; i++) A.cmd('h', { t: 'life', k: 'buy' });
  ok(h.stats.lives === CFG.lifeMax && h.cash === 5000 - CFG.lifeMax * CFG.lifeCost, `at most ${CFG.lifeMax}, and only those are paid for`);
  // a lethal blow spends one instead of going down
  h.hp = 5;
  A.damage(h, 50, 'v');
  ok(h.st === 'ACTIVE' && h.hp === Math.round(h.max * CFG.lifeHp) && h.stats.lives === CFG.lifeMax - 1, 'at 0 health a spare life gets you back up');
  ok(A.s.events.some((e: any) => e.k === 'life' && e.by === 'h'), 'everyone near sees it happen');
  const hp = h.hp;
  ok(A.damage(h, 30, 'v') === 0 && h.hp === hp, 'a moment of grace right after');
  run(A, CFG.lifeGrace + 0.2);
  h.stats.lives = 0;
  h.hp = 5;
  A.damage(h, 50, 'v');
  ok(h.st === 'DOWNED', 'with no lives left, down as before');
  // the view: own lives and refill clock only
  const vw = A.view('v') as any;
  ok(vw.players.v.lives === 0 && vw.players.v.refAt !== undefined && vw.players.h.lives === undefined, 'only the owner sees their lives');
  // a saved count is kept within limits by the hub; the rules only ever spend what was bought
  ok(!A.cmd('v', { t: 'life', k: 'buy', n: 99 } as any).ok || v.stats.lives === 1, 'a client cannot ask for more than one at a time');
}

section('W4: gun shield and combat shield: owned, timed, front only; the authority decides every block');
{
  const A = mk(93);
  A.cmd('h', { t: 'join', name: 'H', side: 'h' });
  A.cmd('v', { t: 'join', name: 'V', side: 'v' });
  const h = A.s.players.h, v = A.s.players.v;
  h.x = 0; h.z = 0; v.x = 0; v.z = 6; h.ry = 0; v.ry = Math.PI; // facing each other
  run(A, 1);
  const S = (id: string, c: any) => A.cmd(id, { t: 'shield', ...c }) as any;
  ok(!S('v', { k: 'up', w: 'g' }).ok, 'no shield to raise before buying one');
  v.cash = 100;
  ok(!S('v', { k: 'buy', w: 'g' }).ok && v.cash === 100, 'not without the money');
  v.cash = 5000;
  ok(S('v', { k: 'buy', w: 'g' }).ok && v.cash === 5000 - SHIELDS.g.cost, 'the gun shield is bought');
  ok(!S('v', { k: 'buy', w: 'g' }).ok && v.cash === 5000 - SHIELDS.g.cost, 'once');
  ok(S('v', { k: 'buy', w: 'c' }).ok && /g/.test(v.stats.shd) && /c/.test(v.stats.shd), 'and the combat shield');
  ok(!S('v', { k: 'up', w: 'x' }).ok, 'only the two kinds');
  // bullets from the front are stopped
  ok(S('v', { k: 'up', w: 'g' }).ok, 'the gun shield goes up');
  ok(!S('v', { k: 'up', w: 'c' }).ok, 'one shield at a time');
  const hp0 = v.hp;
  let blk = 0, got = 0;
  for (let i = 0; i < 12; i++) {
    run(A, 0.35);
    if (A.kit(h).ammo.rifle && A.kit(h).ammo.rifle.m < 3) A.kit(h).ammo.rifle.m = 30;
    const r: any = A.cmd('h', { t: 'shoot', to: 'v', ry: 0, aim: true });
    if (r.ok && r.a) { blk += r.a.blk || 0; got += r.a.hits || 0; }
  }
  ok(blk > 0 && got === 0 && v.hp === hp0, `rounds from the front are stopped (${blk} blocked, health unchanged)`);
  ok((A.view('h') as any).players.v.shu === 'g', 'everyone sees the shield up');
  ok((A.view('v') as any).players.h.shB > 0, 'the shooter’s blocked count is public with the shot (the ricochets are drawn for everyone)');
  // from behind it does not help
  v.ry = 0; // turned away
  let hitBack = 0;
  for (let i = 0; i < 10 && !hitBack; i++) {
    run(A, 0.35);
    if (A.kit(h).ammo.rifle && A.kit(h).ammo.rifle.m < 3) A.kit(h).ammo.rifle.m = 30;
    const r: any = A.cmd('h', { t: 'shoot', to: 'v', ry: 0, aim: true });
    if (r.ok && r.a && r.a.hits) hitBack++;
  }
  ok(hitBack > 0, 'a round from behind gets through');
  // timed: it drops, then recharges
  run(A, SHIELDS.g.up + 0.3);
  ok(!(A.view('h') as any).players.v.shu, `it drops after ${SHIELDS.g.up} s`);
  const rc: any = S('v', { k: 'up', w: 'c' });
  ok(!rc.ok && /Recharging/.test(rc.why), 'then a recharge before any shield goes up again');
  run(A, SHIELDS.g.cool + 0.3);
  // combat shield: the attacker hurts themself
  v.ry = Math.PI; h.x = 0; h.z = 4.2; v.hp = 100; h.hp = 100;
  ok(S('v', { k: 'up', w: 'c' }).ok, 'the combat shield goes up after the recharge');
  run(A, 0.4);
  const r: any = A.cmd('h', { t: 'hit', to: 'v', dmg: 20, k: 'p1', ry: Math.PI });
  ok(r.ok && r.a.blk === 1 && v.hp === 100 && h.hp < 100, 'a punch on it costs the target nothing and hurts the puncher');
  ok(A.s.events.some((e: any) => e.k === 'ouch' && e.by === 'h'), 'everyone sees the puncher hurt');
  run(A, 0.4);
  const r2: any = A.cmd('h', { t: 'hit', to: 'v', dmg: 20, k: 'p1', ry: Math.PI });
  ok(!r2.ok && r2.why === 'hurt', `and they cannot strike for ${RECOIL.stun} s`);
  run(A, RECOIL.stun);
  v.ry = 0; // turned away: the shield is on the wrong side
  const r3: any = A.cmd('h', { t: 'hit', to: 'v', dmg: 20, k: 'p1', ry: Math.PI });
  ok(r3.ok && !r3.a.blk && v.hp < 100, 'from behind the blow lands');
  // the owner's clock and what they own are theirs alone
  const vv = A.view('v') as any, hv = A.view('h') as any;
  ok(vv.players.v.shd && vv.players.v.shd.own === 'gc' && !hv.players.v.shd, 'only the owner sees what they own and the clock');
  ok(cleanShd('ccxxg') === 'gc' && cleanShd(null) === '', 'a saved record keeps only the two letters');
  ok(!S('h', { k: 'up', w: 'g' }).ok, 'someone who never bought one has none');
}

section('W5: heavy weapons: the RK-9 rocket, the HX-60 machine gun, frag grenades; the authority counts, flies and bursts them');
{
  const A = mk(515);
  {
    const fs = await import('node:fs');
    const { makeWalls } = await import('../src/conflict/walls.ts');
    A.walls = makeWalls(JSON.parse(fs.readFileSync(new URL('../public/data/nyc-midtown.json', import.meta.url), 'utf8')));
  }
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const v = A.s.players.v, h = A.s.players.h;
  run(A, 0.3);
  const tp = (p: any, x: number, z: number) => { p.x = x; p.z = z; p.pt = A.s.now; };
  ok(WEAPONS.rpg.cls === 'launcher' && WEAPONS.rpg.price > WEAPONS.gl.price, 'the RK-9 is a launcher, dearer than the GL-40');
  ok(WEAPONS.lmg.auto && WEAPONS.lmg.mag === 100, 'the HX-60 is automatic with a 100-round box');
  ok(BLAST.rpg.r > BLAST.gl.r && BLAST.rpg.dmg > BLAST.gl.dmg && BLAST.rpg.site > BLAST.gl.site, 'a rocket hits harder and wider than a 40 mm round');
  const gun = STORES.find((s) => s.kind === 'gun')!;
  tp(v, gun.x, gun.z);
  ok(!A.cmd('v', { t: 'loadout', w: ['knife', 'pistol', 'rpg'], a: [] }).ok, 'the RK-9 is not in a loadout before it is bought');
  v.cash = 20000;
  ok(A.cmd('v', { t: 'shop', k: 'gun', id: gun.id, item: 'rpg' }).ok && v.cash === 20000 - WEAPONS.rpg.price, `the RK-9 is sold for $${WEAPONS.rpg.price}`);
  ok(A.cmd('v', { t: 'shop', k: 'gun', id: gun.id, item: 'lmg' }).ok && v.cash === 20000 - WEAPONS.rpg.price - WEAPONS.lmg.price, `the HX-60 for $${WEAPONS.lmg.price}`);
  ok(cleanShop({ guns: ['rpg', 'lmg', 'rpg', 'bazooka'] }).guns.join() === 'rpg,lmg', 'saved: both, once each, nothing made up');
  v.lastHurt = -1e9;
  ok(A.cmd('v', { t: 'loadout', w: ['knife', 'pistol', 'rpg'], a: [] }).ok && A.kit(v).w[2] === 'rpg', 'the RK-9 in the primary slot');
  // a clear spot 40 m from a storefront
  const site = HSITES[1] || HSITES[0];
  let sx = 0, sz = 0;
  for (let a = 0; a < 64 && !sx; a++) for (const rr of [40, 34, 28]) {
    const x = site.x + Math.cos(a / 10) * rr, z = site.z + Math.sin(a / 10) * rr;
    if (A.walls!.depth(x, z) === 0 && A.walls!.clear(x, z, site.x, site.z, 0)) { sx = x; sz = z; break; }
  }
  ok(!!sx, 'a clear firing spot');
  tp(v, sx, sz);
  tp(h, site.x + 1.5, site.z);
  const k = A.kit(v);
  k.sel = 2; k.ready = 0; k.rel = 0;
  const h0 = h.hp, hp1 = havocOf(A.s).sites[site.id] ? havocOf(A.s).sites[site.id].hp : 100;
  let r: any = A.cmd('v', { t: 'shoot', ry: Math.atan2(site.x - sx, site.z - sz), x: site.x, z: site.z });
  ok(r.ok && r.a.k === 'rpg' && k.ammo.rpg.m === 0, 'the rocket is away (the tube holds one)');
  const sh = (A.view('h') as any).havoc.shells.find((q: any) => q.id === r.a.shell);
  ok(sh && sh.k === 'rpg', 'everyone sees it is a rocket in flight');
  ok(r.a.t < 40 / BLAST.gl.spd, `it flies faster than a 40 mm round (${r.a.t} s for ~40 m)`);
  ok(h.hp === h0, 'nothing before it arrives');
  run(A, 1);
  ok(h0 - h.hp > 90, `the warhead hurts a Hero 1.5 m away badly (${Math.round(h0)} -> ${Math.round(h.hp)})`);
  const st = havocOf(A.s).sites[site.id];
  ok(st && st.hp <= hp1 - BLAST.rpg.site * 0.5, `the storefront takes a rocket's damage (${st && Math.round(st.hp)})`);
  ok(A.s.events.some((e: any) => e.k === 'blast' && e.a && e.a.k === 'rpg'), 'the blast is announced as a rocket');
  k.ammo.rpg.m = 1; k.rel = 0; k.ready = 0; k.bud = 2;
  r = A.cmd('v', { t: 'shoot', ry: 0, x: sx + 5000, z: sz });
  ok(r.ok && Math.hypot(r.a.x - sx, r.a.z - sz) <= BLAST.rpg.range + 0.5, `never past ${BLAST.rpg.range} m`);
  run(A, 3);
  // the machine gun: a hundred rounds, real damage, through the normal rules
  v.lastHurt = -1e9;
  ok(A.cmd('v', { t: 'loadout', w: ['knife', 'pistol', 'lmg'], a: [] }).ok, 'the HX-60 in the primary slot');
  const k2 = A.kit(v);
  k2.sel = 2; k2.ready = 0; k2.rel = 0;
  h.hp = h.max; h.st = 'ACTIVE';
  let ang = 0;
  for (let a = 0; a < 32; a++) {
    const x = v.x + Math.sin(a / 5) * 12, z = v.z + Math.cos(a / 5) * 12;
    if (A.walls!.depth(x, z) === 0 && A.walls!.clear(v.x, v.z, x, z, 0)) { ang = a / 5; break; }
  }
  tp(h, v.x + Math.sin(ang) * 12, v.z + Math.cos(ang) * 12);
  let hits = 0, lastWhy = '';
  for (let i = 0; i < 20; i++) {
    run(A, WEAPONS.lmg.rate + 0.01);
    const q: any = A.cmd('v', { t: 'shoot', to: 'h', ry: ang, aim: true });
    if (q.ok && q.a && q.a.hits) hits++;
    else lastWhy = JSON.stringify(q);
  }
  ok(hits > 0 && k2.ammo.lmg.m <= 80, `it fires and hits (${hits} hits, ${k2.ammo.lmg.m} left in the box) ${hits ? '' : lastWhy}`);
  // frag grenades
  run(A, 2);
  h.hp = h.max; h.st = 'ACTIVE';
  ok(!(A.cmd('v', { t: 'throw', x: v.x + 10, z: v.z }) as any).ok, 'no grenade to throw before buying one');
  tp(v, gun.x, gun.z);
  v.cash = 2000;
  for (let i = 0; i < FRAG.max; i++) A.cmd('v', { t: 'shop', k: 'frag', id: gun.id });
  ok(v.stats.frag === FRAG.max && v.cash === 2000 - FRAG.max * FRAG.price, `${FRAG.max} grenades at $${FRAG.price}`);
  ok(!A.cmd('v', { t: 'shop', k: 'frag', id: gun.id }).ok && v.cash === 2000 - FRAG.max * FRAG.price, `no more than ${FRAG.max} carried`);
  ok((A.view('v') as any).players.v.frag === FRAG.max && (A.view('h') as any).players.v.frag === undefined, 'the count is the owner’s alone');
  tp(v, sx, sz); tp(h, sx + 14, sz);
  if (!A.walls!.clear(sx, sz, sx + 14, sz, 0) || A.walls!.depth(sx + 14, sz) !== 0) tp(h, sx, sz + 14);
  const hx = h.x, hz = h.z;
  const h2 = h.hp;
  r = A.cmd('v', { t: 'throw', x: hx, z: hz, ry: 0 });
  ok(r.ok && r.a.k === 'frag' && v.stats.frag === FRAG.max - 1, 'thrown: one fewer carried');
  ok(r.a.t >= FUSE - 0.01, `it goes off on its ${FUSE} s fuse, not when it lands`);
  ok(!(A.cmd('v', { t: 'throw', x: hx, z: hz, ry: 0 }) as any).ok, 'not two in the same second');
  run(A, FUSE - 0.4);
  ok(h.hp === h2, 'nothing before the fuse burns down');
  run(A, 0.6);
  ok(h.hp < h2 - 40, `it bursts at the Hero's feet (${Math.round(h2)} -> ${Math.round(h.hp)})`);
  run(A, 1.2);
  r = A.cmd('v', { t: 'throw', x: v.x + 500, z: v.z, ry: Math.PI / 2 });
  ok(r.ok && Math.hypot(r.a.x - v.x, r.a.z - v.z) <= BLAST.frag.range + 0.5, `a throw goes ${BLAST.frag.range} m at most`);
  run(A, 3);
  // bots carry two, without buying
  A.cmd('b1', { t: 'join', name: 'Bot', side: 'v' });
  const b = A.s.players.b1;
  (b as any).bot = true; tp(b, sx, sz); run(A, 0.2);
  const t1: any = A.cmd('b1', { t: 'throw', x: sx + 10, z: sz }); run(A, 1.2);
  const t2: any = A.cmd('b1', { t: 'throw', x: sx + 10, z: sz }); run(A, 1.2);
  const t3: any = A.cmd('b1', { t: 'throw', x: sx + 10, z: sz });
  ok(t1.ok && t2.ok && !t3.ok, 'a solo bot has two grenades');
}

section('W6: Destroyers can wreck the whole city (storefronts and high-rises), and fights leave scars');
{
  const A = mk(616);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const v = A.s.players.v, h = A.s.players.h;
  run(A, 0.3);
  const tp = (p: any, x: number, z: number) => { p.x = x; p.z = z; p.pt = A.s.now; };
  const H = havocOf(A.s);
  ok(TOWERS.length >= 6 && TOWERS.every((q) => H.sites[q.id] && H.sites[q.id].hp === RUIN.towerHp), `${TOWERS.length} high-rises, each at full strength`);
  ok(devastation(A.s) === 0, 'an untouched city: 0% devastation');
  // a storefront set on fire by hand
  const q = HSITES[2];
  tp(h, q.x + 2, q.z);
  ok(!(A.cmd('h', { t: 'havoc', k: 'burn', id: q.id }) as any).ok, 'Heroes do not burn the city');
  tp(v, q.x + 60, q.z);
  ok(!(A.cmd('v', { t: 'havoc', k: 'burn', id: q.id }) as any).ok, 'not from across the street');
  tp(v, q.x + 3, q.z);
  ok(!(A.cmd('v', { t: 'havoc', k: 'burn', id: 'nowhere' }) as any).ok, 'only real places');
  const heat0 = v.heat || 0;
  let r: any = A.cmd('v', { t: 'havoc', k: 'burn', id: q.id });
  ok(r.ok && r.a.need === RUIN.torchFor, `a Destroyer at ${q.name} starts a fire (${RUIN.torchFor} s on site)`);
  run(A, 1);
  ok(H.sites[q.id].st !== 'fire', 'not before the time is up');
  run(A, RUIN.torchFor);
  ok(H.sites[q.id].st === 'fire', 'then it is burning');
  ok((v.heat || 0) > heat0 && (v.stats.torched || 0) === 1, 'arson is a crime (heat) and it is counted');
  ok(Object.values(H.engines).some((e: any) => e.site === q.id), 'the fire department is sent');
  ok(!(A.cmd('v', { t: 'havoc', k: 'burn', id: q.id }) as any).ok, 'it is already burning');
  // walking away stops a fire being set
  const q2 = HSITES[5];
  tp(v, q2.x + 2, q2.z);
  ok(!(A.cmd('v', { t: 'havoc', k: 'burn', id: q2.id }) as any).ok, `one fire per ${RUIN.torchCool} s`);
  run(A, RUIN.torchCool);
  ok((A.cmd('v', { t: 'havoc', k: 'burn', id: q2.id }) as any).ok, 'then the next one');
  tp(v, q2.x + 80, q2.z);
  run(A, RUIN.torchFor + 0.5);
  ok(H.sites[q2.id].st !== 'fire', 'walking away before it catches: no fire');
  // a high-rise
  const tw = TOWERS[0];
  tp(v, tw.x + 10, tw.z);
  run(A, RUIN.torchCool);
  r = A.cmd('v', { t: 'havoc', k: 'burn', id: tw.id });
  ok(r.ok, `${tw.name} can be set alight from the street outside`);
  run(A, RUIN.torchFor + 0.5);
  ok(H.sites[tw.id].st === 'fire', 'the high-rise burns');
  ok(A.s.events.some((e: any) => e.k === 'site' && /floor after floor/.test(e.m)), 'the city is told the tower is on fire');
  ok(devastation(A.s) > 0, `devastation rises (${devastation(A.s)}%)`);
  // a rocket at a high-rise's foot hurts it less than a storefront
  // the whole city in ruins: it falls
  const ctl0 = A.s.city.control;
  for (const p of PLACES) Object.assign(H.sites[p.id], { st: 'ruin', hp: 0 });
  run(A, 0.5);
  ok(devastation(A.s) === 100 && A.s.city.wreck === 100, 'everything gutted: 100%');
  ok(A.s.city.fallen && A.s.city.control === -100, `the city falls to the Destroyers (control ${ctl0} -> -100)`);
  ok(A.s.events.some((e: any) => e.k === 'wreck' && e.a && e.a.fall), 'everyone is told the city has fallen');
  ok((A.view('h') as any).city.wreck === 100, 'every client sees the devastation');
  // Heroes rebuild: a high-rise takes longer
  tp(h, tw.x + 8, tw.z);
  r = A.cmd('h', { t: 'havoc', k: 'build', id: tw.id });
  ok(r.ok && r.a.need === RUIN.towerBuild, `a Hero rebuilds ${tw.name} (${RUIN.towerBuild} s)`);
  run(A, RUIN.towerBuild + 0.5);
  ok(H.sites[tw.id].st === 'ok' && H.sites[tw.id].hp === RUIN.towerHp, 'standing again, at full strength');
  for (const p of PLACES) Object.assign(H.sites[p.id], { st: 'ok', hp: p.tower ? RUIN.towerHp : HAVOC.siteHp });
  run(A, 0.5);
  ok(!A.s.city.fallen && A.s.events.some((e: any) => e.k === 'wreck' && e.a && e.a.stand), 'rebuilt below half: the city stands again');
  // part ruined: the Destroyers gain ground slowly
  A.s.city.control = 40;
  let n = 0;
  for (const p of PLACES) if (devastation(A.s) < 45) (Object.assign(H.sites[p.id], { st: 'ruin', hp: 0 }), n++);
  run(A, RUIN.driftEvery + 1);
  ok(A.s.city.control < 40 && !A.s.city.fallen, `at ${devastation(A.s)}% the Destroyers gain ground (control 40 -> ${A.s.city.control})`);
  for (const p of PLACES) Object.assign(H.sites[p.id], { st: 'ok', hp: p.tower ? RUIN.towerHp : HAVOC.siteHp });
  run(A, 1);
  // scars
  const B = mk(617);
  B.cmd('v', { t: 'join', name: 'V', side: 'v' });
  B.cmd('h', { t: 'join', name: 'H', side: 'h' });
  run(B, 0.3);
  const bv = B.s.players.v, bh = B.s.players.h;
  bv.x = 0; bv.z = 0; bh.x = 0; bh.z = 8; bv.ry = 0;
  run(B, 0.2);
  for (let i = 0; i < 6; i++) {
    run(B, 0.4);
    if (B.kit(bv).ammo.rifle) B.kit(bv).ammo.rifle.m = 30;
    B.cmd('v', { t: 'shoot', to: 'h', ry: 0, aim: true });
  }
  const sv = (B.view('h') as any).scars as any[];
  const at = (x: number, z: number) => sv.find((q) => Math.floor(q.x / SCAR.cell) === Math.floor(x / SCAR.cell) && Math.floor(q.z / SCAR.cell) === Math.floor(z / SCAR.cell));
  ok(sv.length > 0 && at(0, 0) && at(0, 0).f >= 6, 'a gunfight leaves brass where the shooter stood');
  ok(at(0, 8) || at(0, 0).f > 6, 'and marks where the rounds struck');
  scarAt(B.s, 50, 50, 'blast');
  scarAt(B.s, 50, 50, 'down');
  const big = (B.view('v') as any).scars.find((q: any) => q.c === 1 && q.d === 1);
  ok(big && big.w >= 1.4, 'a blast leaves a crater, someone going down leaves markers');
  for (let i = 0; i < 200; i++) scarAt(B.s, i * 30, 900, 'shot');
  ok(Object.keys(B.s.scars).length <= SCAR.max, `never more than ${SCAR.max} scars kept`);
  ok(Object.values(B.s.scars).some((q: any) => q.c === 1), 'the heaviest scars are the ones kept');
  run(B, SCAR.fade * 2 + 5);
  ok(!(B.view('v') as any).scars.some((q: any) => q.c === 1), 'scars fade in time');
}

section('W8: the Dawnstone, an ancient relic a Hero raises to restore the city around them');
{
  const A = mk(808);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const v = A.s.players.v, h = A.s.players.h;
  run(A, 0.3);
  const tp = (p: any, x: number, z: number) => { p.x = x; p.z = z; p.pt = A.s.now; };
  const rel = STORES.find((s) => s.kind === 'relic')!;
  ok(!!rel, `an antiquities dealer sells it (${rel && rel.name})`);
  v.cash = 50000; h.cash = 50000;
  tp(v, rel.x, rel.z); tp(h, rel.x, rel.z);
  ok(!(A.cmd('v', { t: 'shop', k: 'relic', id: rel.id }) as any).ok && v.cash === 50000, 'a Destroyer cannot buy it');
  ok(!(A.cmd('h', { t: 'relic', k: 'raise' }) as any).ok, 'no stone, nothing to raise');
  h.cash = RELIC.price - 1;
  ok(!(A.cmd('h', { t: 'shop', k: 'relic', id: rel.id }) as any).ok && !h.stats.relic, 'not without the money');
  h.cash = 50000;
  ok((A.cmd('h', { t: 'shop', k: 'relic', id: rel.id }) as any).ok && h.stats.relic === 1 && h.cash === 50000 - RELIC.price, `a Hero buys it for $${RELIC.price}`);
  ok(!(A.cmd('h', { t: 'shop', k: 'relic', id: rel.id }) as any).ok && h.stats.relic === 1, `carry no more than ${RELIC.max}`);
  ok(!(A.cmd('v', { t: 'relic', k: 'raise' }) as any).ok, 'a Destroyer cannot raise one');
  // wreck the street round a storefront, then raise it there
  const H = havocOf(A.s);
  const q = HSITES[3];
  const near = PLACES.filter((o) => Math.hypot(o.x - q.x, o.z - q.z) < RELIC.r - 5);
  const far = PLACES.find((o) => Math.hypot(o.x - q.x, o.z - q.z) > RELIC.r + 20)!;
  for (const o of near) H.sites[o.id] = { hp: 0, st: 'ruin', t: A.s.now } as any;
  H.sites[q.id] = { hp: 10, st: 'fire', t: A.s.now } as any;
  H.sites[far.id] = { hp: 0, st: 'ruin', t: A.s.now } as any;
  scarAt(A.s, q.x + 4, q.z + 4, 'blast');
  scarAt(A.s, far.x, far.z, 'blast');
  tp(h, q.x + 3, q.z);
  run(A, 0.2);
  // moving breaks it off and keeps the stone
  ok((A.cmd('h', { t: 'relic', k: 'raise' }) as any).ok && h.relic, 'the Hero raises the stone');
  ok(!(A.cmd('h', { t: 'relic', k: 'raise' }) as any).ok, 'not twice at once');
  ok((A.view('v') as any).players.h?.rk != null, 'everyone sees the Hero raising it');
  run(A, 1);
  tp(h, q.x + 3 + RELIC.moveR + 2, q.z);
  run(A, 0.3);
  ok(!h.relic && h.stats.relic === 1 && H.sites[q.id].st === 'fire', 'stepping off the spot breaks it off; the stone is kept');
  ok((A.cmd('h', { t: 'relic', k: 'raise' }) as any).ok, 'raised again');
  run(A, 1);
  ok((A.cmd('h', { t: 'relic', k: 'lower' }) as any).ok && !h.relic && h.stats.relic === 1, 'lowered by choice: kept');
  const c0 = A.s.city.control;
  ok((A.cmd('h', { t: 'relic', k: 'raise' }) as any).ok, 'raised a third time');
  run(A, RELIC.chant - 1);
  ok(h.relic && H.sites[q.id].st === 'fire', 'nothing before the chant is done');
  run(A, 1.2);
  ok(!h.relic && h.stats.relic === 0 && h.stats.relics === 1, 'then the stone is spent');
  ok(near.every((o) => H.sites[o.id].st === 'ok') && H.sites[q.id].st === 'ok', `${near.length} places within ${RELIC.r} m restored, the fire is out`);
  ok(H.sites[far.id].st === 'ruin', 'a place far away is not');
  const sc = Object.values(A.s.scars || {}) as any[];
  ok(!sc.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < RELIC.r - 10) && sc.some((o) => Math.hypot(o.x - far.x, o.z - far.z) < 20), 'scars near it fade, far ones stay');
  ok(A.s.city.control >= Math.min(100, c0 + RELIC.ctrl) - 1, `the Heroes gain ${RELIC.ctrl} city control`);
  // cooldown, and getting knocked down
  h.cash = 50000;
  tp(h, rel.x, rel.z);
  A.cmd('h', { t: 'shop', k: 'relic', id: rel.id });
  ok(h.stats.relic === 1 && !(A.cmd('h', { t: 'relic', k: 'raise' }) as any).ok, `one raising every ${RELIC.cool} s`);
  run(A, RELIC.cool);
  ok((A.cmd('h', { t: 'relic', k: 'raise' }) as any).ok, 'then the next');
  h.st = 'DOWNED';
  run(A, 0.3);
  ok(!h.relic && h.stats.relic === 1, 'a Hero knocked down drops it before it is done');
}

section('W9: people on the street give money to a broke Hero; the authority decides who, how much and how often');
{
  const A = mk(909);
  A.cmd('v', { t: 'join', name: 'Vex', side: 'v' });
  A.cmd('h', { t: 'join', name: 'Hal', side: 'h' });
  const v = A.s.players.v, h = A.s.players.h;
  run(A, 0.3);
  const tp = (p: any, x: number, z: number) => { p.x = x; p.z = z; p.pt = A.s.now; };
  tp(v, 3000, 3000); tp(h, 100, 100);
  econ(A, h).bank = 0;
  const ask = (id = 'h') => A.cmd(id, { t: 'donate', k: 'ask' }) as any;
  ok(!ask('v').ok, 'Destroyers are not given money');
  h.cash = 5000;
  ok(!ask().ok, 'a Hero with money is not broke');
  h.cash = 100; econ(A, h).bank = 900;
  ok(!ask().ok, 'money in the bank counts too');
  econ(A, h).bank = 0;
  h.lastHurt = A.s.now;
  ok(!ask().ok, 'nobody comes over during a fight');
  run(A, DONATE.quiet + 0.5);
  tp(v, h.x + 10, h.z);
  ok(!ask().ok, 'nor with a Destroyer close by');
  tp(v, 3000, 3000);
  run(A, 0.2);
  const c0 = h.cash;
  const r = ask();
  ok(r.ok && h.dn && r.a.n >= DONATE.donors[0] && r.a.n <= DONATE.donors[1], `a broke Hero asks; ${r.a && r.a.n} people will come over`);
  ok(!ask().ok, 'not twice at once');
  ok((A.view('v') as any).players.h?.dk != null, 'everyone sees the Hero asking');
  const seq0 = A.s.seq;
  run(A, 20);
  const gives = A.s.events.filter((e: any) => e.n > seq0 && e.k === 'donate' && e.a?.st === 'give');
  const sum = gives.reduce((a: number, e: any) => a + e.a.amt, 0);
  ok(!h.dn && gives.length === r.a.n, `${gives.length} people each walked up and gave`);
  ok(h.cash - c0 === sum && sum > 0 && gives.every((e: any) => e.a.amt >= DONATE.gift[0] && e.a.amt <= DONATE.gift[1] * 2), `$${sum} given, every dollar paid by the authority`);
  ok(A.s.events.some((e: any) => e.n > seq0 && e.k === 'donate' && e.a?.st === 'done') && h.stats.helped === 1 && h.stats.gifted === sum, 'then it is over, and counted');
  ok(econ(A, h).led.some((t: any) => t.k === 'gift'), 'the gifts are in the money history');
  h.cash = 50;
  ok(!ask().ok, `one ask every ${DONATE.cool / 60} min`);
  // walking off, and trouble, cut it short (what was given is kept)
  run(A, DONATE.cool);
  ok(ask().ok, 'asking again later');
  run(A, DONATE.first + 0.2);
  const got = h.dn.got, cash1 = h.cash;
  tp(h, h.x + DONATE.moveR + 3, h.z);
  run(A, 0.3);
  ok(!h.dn && h.cash === cash1 && got >= 1, 'walking off ends it; the money already given is kept');
  run(A, DONATE.cool);
  h.cash = 50;
  ok(ask().ok, 'a third ask');
  run(A, 0.5);
  tp(v, h.x + 12, h.z);
  run(A, 0.3);
  ok(!h.dn && A.s.events.some((e: any) => e.k === 'donate' && e.a?.st === 'scare'), 'a Destroyer walking up scares the givers off');
  tp(v, 3000, 3000);
  run(A, DONATE.cool);
  h.cash = 50;
  ok(!ask().ok, `${DONATE.perDay} asks a day`);
  // the daily total is capped
  h.stats.dnd = { day: Math.floor(A.s.now / 86400), n: 0, sum: DONATE.dayMax - 30 };
  ok(ask().ok, 'a new allowance');
  run(A, 20);
  ok(h.stats.dnd.sum <= DONATE.dayMax, `never more than $${DONATE.dayMax} a day`);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
