// Server-side security and persistence checks, in process (no network):
//   walls: movement through buildings and out of the district is refused, hits need line of sight and facing;
//   sign-in: Supabase access tokens are verified (signature, issuer, audience, expiry), bad ones are refused;
//   accounts: stable player per account, a guest player becomes the account's player, progress is reported for saving
//   and restored on another server; nearby-only updates, idle connections, long-offline players.
// Run: npm run test:security
import { readFileSync } from 'node:fs';
import { makeWalls } from '../src/conflict/walls.ts';
import { Authority, CFG } from '../src/conflict/rules.ts';
import { Hub, basesFromGrid, IDLE, NEAR, STALE_GUEST } from '../server/hub.ts';
import { makeVerifier } from '../server/auth.ts';

const md = JSON.parse(readFileSync(new URL('../public/data/nyc-midtown.json', import.meta.url), 'utf8'));
const walls = makeWalls(md);
const BASES = basesFromGrid(md.grid);
let passed = 0,
  failed = 0;
function ok(c: any, msg: string) {
  if (c) (passed++, console.log('  ok   ' + msg));
  else (failed++, console.log('  FAIL ' + msg));
}
const section = (s: string) => console.log('\n' + s);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------------------------------------- walls */
section('building collision (server side)');
const H = BASES.h; // the Heroes' base, on 8th Ave; a building starts ~10 m east of it
ok(walls.count > 7000, `building footprints decoded (${walls.count})`);
ok(walls.depth(H.x, H.z) === 0, 'the Heroes base is in the street');
ok(walls.depth(H.x + 14, H.z) > 1, 'a point 14 m east of it is inside a building');
ok(!walls.clear(H.x, H.z, H.x + 14, H.z, CFG.wallCut), 'the line into that building is not clear');
ok(walls.clear(H.x, H.z, H.x, H.z - 20, CFG.wallCut), 'the line down the avenue is clear');

function world(t0 = 1000) {
  const A = new Authority(BASES, null, t0, () => 0.5);
  A.walls = walls;
  A.cmd('h1', { t: 'join', name: 'Nova', side: 'h' });
  A.cmd('v1', { t: 'join', name: 'Vex', side: 'v' });
  return A;
}
let A = world();
let t = 1000;
const step = (s: number) => A.tick((t += s));
const put = (id: string, x: number, z: number) => Object.assign(A.s.players[id], { x, z, pt: A.s.now });
put('h1', H.x, H.z);
step(1);
let r = A.cmd('h1', { t: 'pos', x: H.x + 12, z: H.z });
ok(
  !r.ok && r.why === 'blocked' && A.s.players.h1.x === H.x,
  'walking into a building is refused and the server keeps the old position',
);
ok(r.a && r.a.x === H.x, 'the refusal tells the client where it is');
step(1);
r = A.cmd('h1', { t: 'pos', x: H.x, z: H.z - 8, ry: Math.PI });
ok(r.ok && A.s.players.h1.z === H.z - 8, 'walking along the avenue is accepted');
ok(A.s.players.h1.ry === Math.PI, 'the reported facing is kept');
put('h1', H.x, H.z);
step(1);
r = A.cmd('h1', { t: 'pos', x: H.x + 9.8, z: H.z });
ok(!r.ok, 'stepping right against the wall but inside it is refused');
step(400); // long enough that speed allows it: only the district bounds refuse it
r = A.cmd('h1', { t: 'pos', x: H.x, z: H.z + 3000 });
ok(!r.ok && r.why === 'out of bounds', 'leaving the district is refused');
const solo = new Authority(BASES, null, 1000, () => 0.5);
solo.cmd('h1', { t: 'join', name: 'Nova', side: 'h' });
Object.assign(solo.s.players.h1, { x: H.x, z: H.z, pt: 999 });
solo.tick(1001);
ok(solo.cmd('h1', { t: 'pos', x: H.x + 12, z: H.z }).ok, 'solo play (no walls set) is unchanged');

section('combat: line of sight and facing (server side)');
A = world();
t = 1000;
// two players 4 m apart in the avenue, Nova facing north (+z is "forward" when ry = 0)
put('h1', H.x, H.z - 20);
put('v1', H.x, H.z - 16);
step(1);
r = A.cmd('h1', { t: 'hit', to: 'v1', dmg: 12, k: 'p1', ry: 0 });
ok(r.ok && A.s.players.v1.hp < A.s.players.v1.max, 'a punch at a target in front lands');
step(1);
r = A.cmd('h1', { t: 'hit', to: 'v1', dmg: 12, k: 'p1', ry: Math.PI });
ok(!r.ok && r.why === 'not facing the target', 'a punch while facing away is refused');
step(1);
r = A.cmd('h1', { t: 'hit', to: 'v1', dmg: 18, k: 's', ry: Math.PI });
ok(r.ok, 'the spin attack hits all around');
step(1);
A.s.players.h1.ry = undefined;
r = A.cmd('h1', { t: 'hit', to: 'v1', dmg: 12, k: 'p1' });
ok(!r.ok && r.why === 'facing unknown', 'a melee hit without any known facing is refused');
// through a wall: the street on the far side of the building east of the base
let bx = H.x + 14;
while (walls.depth(bx, H.z) > 0 && bx < H.x + 400) bx += 0.5;
bx += 1;
ok(
  walls.depth(bx, H.z) === 0 && bx - H.x > 15,
  `the far side of that building is street (${(bx - H.x).toFixed(1)} m east)`,
);
put('h1', H.x, H.z);
ok(
  A.sightOk(A.s.players.h1, bx, H.z, 's', 0) === 'no line of sight',
  'a target behind a building is out of sight, even for the spin attack',
);
ok(
  A.sightOk(A.s.players.h1, H.x, H.z - 30, 'p1', Math.PI) === '',
  'a target down the open avenue, in front, is in sight',
);
// and through the full command: put the target just past a building corner within hit range
let blocked = false;
for (let gx = -150; gx <= 150 && !blocked; gx += 1)
  for (let gz = -150; gz <= 150 && !blocked; gz += 1) {
    // two street points 3 m apart diagonally (4.2 m: inside hit range) with a building corner between them
    const x0 = H.x + gx,
      z0 = H.z + gz;
    if (walls.depth(x0, z0) > 0 || walls.depth(x0 + 3, z0 + 3) > 0) continue;
    if (!walls.clear(x0, z0, x0 + 3, z0 + 3, CFG.wallSlack)) {
      put('h1', x0, z0);
      put('v1', x0 + 3, z0 + 3);
      Object.assign(A.s.players.v1, { st: 'ACTIVE', hp: A.s.players.v1.max });
      step(1);
      r = A.cmd('h1', { t: 'hit', to: 'v1', dmg: 12, k: 's', ry: 0 });
      ok(!r.ok && r.why === 'no line of sight', 'a hit command around a building corner is refused');
      blocked = true;
    }
  }
ok(blocked, 'found a building corner within hit range to test');
put('h1', H.x, H.z - 20);
put('v1', H.x + 5, H.z - 20);
step(1);
r = A.cmd('h1', { t: 'hit', to: 'v1', dmg: 12, k: 'p1', ry: Math.PI / 2 });
ok(!r.ok && r.why === 'out of range', 'range is still checked');
r = A.cmd('h1', { t: 'hit', to: 'v1', dmg: 999, k: 'p1', ry: Math.PI / 2 } as any);
ok(!r.ok, 'a huge damage claim from out of range does nothing');
put('v1', H.x + 3, H.z - 20);
A.s.players.v1.hp = A.s.players.v1.max;
step(1);
r = A.cmd('h1', { t: 'hit', to: 'v1', dmg: 999, k: 'p1', ry: Math.PI / 2 } as any);
// armour can take part of it: what lands is at most the cap, and never nothing
ok(r.ok && A.s.players.v1.max - A.s.players.v1.hp <= CFG.maxDmg && A.s.players.v1.max - A.s.players.v1.hp > CFG.maxDmg * 0.3, `damage is capped at ${CFG.maxDmg}`);

/* ---------------------------------------------------------------- sign-in */
section('sign-in: Supabase access tokens');
const PROJECT = 'https://test-project.supabase.co';
const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const other = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const jwk: any = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', alg: 'ES256', use: 'sig' };
let jwksCalls = 0;
const fakeFetch = (async (u: string) => {
  jwksCalls++;
  if (u !== PROJECT + '/auth/v1/.well-known/jwks.json') return new Response('nope', { status: 404 });
  return Response.json({ keys: [jwk] });
}) as any;
const b64u = (b: Uint8Array | string) =>
  Buffer.from(typeof b === 'string' ? b : b)
    .toString('base64')
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
async function sign(claims: any, key = kp.privateKey, kid = 'k1') {
  const h = b64u(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid }));
  const p = b64u(JSON.stringify(claims));
  const s = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(h + '.' + p)),
  );
  return h + '.' + p + '.' + b64u(s);
}
const now = () => Math.floor(Date.now() / 1000);
const U1 = '0b6a1c2e-1111-4a5b-9c8d-0123456789ab',
  U2 = '7f3e2d1c-2222-4b6a-8d9e-abcdef012345';
const claims = (sub: string, extra: any = {}) => ({
  iss: PROJECT + '/auth/v1',
  aud: 'authenticated',
  role: 'authenticated',
  sub,
  email: 'player@example.com',
  exp: now() + 3600,
  iat: now(),
  ...extra,
});
const verify = makeVerifier(PROJECT, fakeFetch);
ok((await verify(await sign(claims(U1))))?.sub === U1, 'a valid token gives the Supabase user id');
ok(!(await verify(await sign(claims(U1), other.privateKey))), 'a token signed with another key is refused');
ok(!(await verify(await sign(claims(U1, { exp: now() - 120 })))), 'an expired token is refused');
ok(
  !(await verify(await sign(claims(U1, { iss: 'https://evil.supabase.co/auth/v1' })))),
  'a token from another project is refused',
);
ok(
  !(await verify(await sign(claims(U1, { role: 'anon', aud: 'anon' })))),
  'an anonymous (publishable key) token is refused',
);
ok(!(await verify(await sign(claims('not-a-uuid')))), 'a token without a user id is refused');
const good = await sign(claims(U1));
const parts = good.split('.');
const forged = parts[0] + '.' + b64u(JSON.stringify(claims(U2))) + '.' + parts[2];
ok(!(await verify(forged)), 'changing the user id in a signed token breaks it');
const none = b64u(JSON.stringify({ alg: 'none', typ: 'JWT' })) + '.' + b64u(JSON.stringify(claims(U1))) + '.';
ok(!(await verify(none)), '"alg: none" tokens are refused');
ok(jwksCalls <= 3, `signing keys are cached (${jwksCalls} fetches for 8 checks)`);

/* ---------------------------------------------------------------- hub: accounts, progress, updates, cleanup */
type Msg = any;
function fakeSock() {
  const s = {
    open: true,
    got: [] as Msg[],
    closed: 0,
    why: '',
    send(d: string) {
      s.got.push(JSON.parse(d));
    },
    close(code: number, why: string) {
      s.open = false;
      s.closed = code;
      s.why = why;
    },
    isOpen: () => s.open,
    last(t: string) {
      return [...s.got].reverse().find((m) => m.t === t);
    },
  };
  return s;
}
const token = (n: number) => n.toString(16).padStart(32, 'a');
let progressStore: Record<string, any> = {};
function mkHub(saved: any = null) {
  return new Hub(BASES, saved, {
    walls,
    verify,
    log: () => {},
    loadProgress: async (sub) => progressStore[sub] || null,
  });
}
async function join(hub: Hub, hello: any) {
  const s = fakeSock();
  const c = hub.connect(s);
  c.message(JSON.stringify({ t: 'hello', ...hello }));
  for (let i = 0; i < 50 && !s.got.length && !s.closed; i++) await sleep(5);
  return { s, c };
}

section('accounts on the server');
let hub = mkHub();
let g = await join(hub, { token: token(1), name: 'Guesty', side: 'h' });
ok(g.s.last('welcome') && g.s.last('welcome').account === false, 'a guest joins without an account');
const guestId = g.s.last('welcome').id;
g.c.close();
let a1 = await join(hub, { token: token(1), jwt: await sign(claims(U1)), name: 'Nova', side: 'h' });
const w1 = a1.s.last('welcome');
ok(w1 && w1.account === true, 'a signed-in player joins with an account');
ok(w1.id === guestId, "the browser's guest player becomes the account's player on first sign-in");
a1.c.close();
let a2 = await join(hub, { token: token(2), jwt: await sign(claims(U1)), name: 'Nova', side: 'h' });
ok(a2.s.last('welcome').id === w1.id, 'the same account on another device is the same player');
let bad = await join(hub, { token: token(3), jwt: forged, name: 'Mallory', side: 'h' });
ok(
  bad.s.closed === 4401 && !bad.s.last('welcome'),
  'a forged token is refused with 4401 (the client refreshes or plays as a guest)',
);
let none2 = await join(hub, { token: token(4), jwt: await sign(claims(U2)), name: 'X', side: 'h' });
const noVerify = new Hub(BASES, null, { walls, log: () => {} });
let nv = await join(noVerify, { token: token(4), jwt: await sign(claims(U2)), name: 'X', side: 'h' });
ok(nv.s.closed === 4401, 'a server without sign-in configured refuses tokens instead of trusting them');
none2.c.close();

section('progress: saved for accounts, restored elsewhere');
const pid = w1.id;
hub.A.s.players[pid].cash = 777;
hub.A.s.players[pid].stats.captures = 5;
let rows = hub.progress();
const mine = rows.find((r) => r.user_id === U1);
ok(mine && mine.cash === 777 && mine.stats.captures === 5, 'changed credits and stats are reported for saving');
const guestHere = await join(hub, { token: token(5), name: 'Guest2', side: 'v' });
hub.A.s.players[guestHere.s.last('welcome').id].cash = 999;
ok(hub.progress().length === rows.length, 'guests are not reported (they have no account to save to)');
ok(
  rows.every((r) => /^[0-9a-f-]{36}$/.test(r.user_id)),
  'rows carry the Supabase user id, never a guest token',
);
hub.markSaved(rows);
ok(hub.progress().length === 0, 'nothing is reported again until something changes (no needless writes)');
hub.A.s.players[pid].cash = 800;
ok(hub.progress().length === 1, 'a new change is reported');
// N18: the bank balance and its history are saved with the account
hub.A.s.players[pid].econ = { ...(hub.A.s.players[pid].econ || {}), bank: 1234, led: [{ id: 1, t: 1, a: 1234, w: 'b', k: 'test', d: 'Saved' }] };
ok(hub.progress().length === 1 && hub.progress()[0].stats.bank === 1234 && hub.progress()[0].stats.led.length === 1, 'the bank balance and history go into the saved row');
for (const r of hub.progress()) progressStore[r.user_id] = { cash: r.cash, stats: r.stats };
// a different server (new city, or this one after cleanup) restores the account from saved progress
const hub2 = mkHub();
let b1 = await join(hub2, { token: token(9), jwt: await sign(claims(U1)), name: 'Nova', side: 'h' });
const p2 = hub2.A.s.players[b1.s.last('welcome').id];
ok(
  p2 && p2.cash === 800 && p2.stats.captures === 5,
  'a new city restores the account’s credits and stats from Supabase',
);
ok(p2.econ && p2.econ.bank === 1234 && p2.econ.led[0].d === 'Saved' && !('bank' in p2.stats), 'and its bank balance and history, kept out of the stats');
// a restart from the snapshot keeps accounts mapped to the same player
const snap = JSON.parse(JSON.stringify(hub.snapshot()));
const hub3 = mkHub(snap);
let c1 = await join(hub3, { token: token(7), jwt: await sign(claims(U1)), name: 'Nova', side: 'h' });
ok(c1.s.last('welcome').id === pid, 'after a restart the account is the same player');

section('nearby-only updates');
hub = mkHub();
const near = await join(hub, { token: token(11), name: 'Near', side: 'h' });
const far = await join(hub, { token: token(12), name: 'Far', side: 'v' });
const me = await join(hub, { token: token(13), name: 'Me', side: 'h' });
const id = (x: any) => x.s.last('welcome').id;
Object.assign(hub.A.s.players[id(me)], { x: H.x, z: H.z - 20 });
Object.assign(hub.A.s.players[id(near)], { x: H.x, z: H.z - 40 });
Object.assign(hub.A.s.players[id(far)], { x: H.x, z: H.z - 20 - NEAR - 200 });
for (let i = 0; i < 12; i++) hub.tick();
const states = me.s.got.filter((m) => m.t === 'state').slice(-11);
const fullS = states.filter((m) => m.v.full),
  liteS = states.filter((m) => m.v.lite);
ok(fullS.length >= 1 && fullS.every((m) => m.v.players[id(far)]), 'full states (once a second) list everyone');
ok(
  liteS.length >= 8 && liteS.every((m) => !m.v.players[id(far)] && m.v.players[id(near)]),
  `in-between states carry only players within ${NEAR} m`,
);
ok(
  liteS.every((m) => !('name' in m.v.players[id(near)])),
  'and only what moves for players already known',
);
const sizeFull = JSON.stringify(fullS[0]).length,
  sizeLite = JSON.stringify(liteS[0]).length;
ok(sizeLite < sizeFull, `in-between states are smaller (${sizeLite} vs ${sizeFull} bytes)`);

section('idle connections and long-offline players');
const last = (hub as any).clients;
for (const c of last) if (c.id === id(near)) c.last -= IDLE + 1;
hub.tick();
ok(near.s.closed === 4001, `a connection silent for over ${IDLE} s is closed`);
near.c.close();
ok(!hub.A.s.players[id(near)].online, 'its player goes offline');
hub.seen[id(near)] -= STALE_GUEST + 10;
hub.cleanup();
ok(!hub.A.s.players[id(near)], 'a guest offline for over a day is removed from the city');
ok(!Object.values(hub.tokens).includes(id(near)), 'and its token is forgotten');
far.c.close();
hub.seen[id(far)] -= STALE_GUEST + 10;
hub.A.s.players[id(far)].st = 'IMPRISONED';
hub.cleanup();
ok(!!hub.A.s.players[id(far)], 'a long-offline player in custody stays (the sentence still runs)');
// accounts are removed only once their progress is saved
const acctHub = mkHub();
const ac = await join(acctHub, { token: token(21), jwt: await sign(claims(U2)), name: 'Iris', side: 'v' });
const aid = ac.s.last('welcome').id;
acctHub.A.s.players[aid].cash = 42;
ac.c.close();
acctHub.seen[aid] -= 3 * 24 * 3600;
acctHub.cleanup();
ok(!!acctHub.A.s.players[aid], 'an account with unsaved progress is not removed');
acctHub.markSaved(acctHub.progress());
acctHub.cleanup();
ok(
  !acctHub.A.s.players[aid] && acctHub.accounts[U2] === aid,
  'once saved it is removed, and the account keeps its player id',
);

section('a full city turns new players away (they play solo instead), never a player already in it');
{
  const cap = new Hub(BASES, null, { walls, log: () => {}, maxPlayers: 2 });
  const p1 = await join(cap, { token: token(101), name: 'One', side: 'h' });
  const p2 = await join(cap, { token: token(102), name: 'Two', side: 'v' });
  ok(!!p1.s.last('welcome') && !!p2.s.last('welcome'), 'two players fill a city of two');
  const p3 = await join(cap, { token: token(103), name: 'Three', side: 'h' });
  ok(p3.s.closed === 4503 && !p3.s.last('welcome') && cap.online === 2, 'a third is closed with 4503 "city full" and is not added');
  ok(!Object.values(cap.A.s.players).some((p: any) => p.name === 'Three'), 'and never enters the world');
  const again = await join(cap, { token: token(101), name: 'One', side: 'h' });
  ok(!!again.s.last('welcome') && p1.s.closed === 4000, 'a player already in it can reconnect (a new tab takes over) while it is full');
  p2.c.close();
  const p4 = await join(cap, { token: token(103), name: 'Three', side: 'h' });
  ok(!!p4.s.last('welcome'), 'once someone leaves, the next player gets in');
}

section('City Pulse reaches every client and survives a restart');
{
  const ph = new Hub(BASES, null, { walls, log: () => {} });
  const c1 = await join(ph, { token: token(201), name: 'Ana', side: 'h' });
  ph.A.s.pulseNext = ph.A.s.now;
  for (let i = 0; i < 40 && !ph.A.s.pulse; i++) ph.tick();
  ok(!!ph.A.s.pulse, 'the hub runs the pulse director with a player in the city');
  for (let i = 0; i < 12; i++) ph.tick();
  // states carry only the keys that changed since the last send: the latest one that has the pulse
  const st = [...c1.s.got].reverse().find((m) => m.t === 'state' && m.v.pulse);
  ok(st && st.v.pulse && st.v.pulse.id === ph.A.s.pulse!.id, 'the state sent to the client carries the pulse');
  const snap = JSON.parse(JSON.stringify(ph.snapshot()));
  const back = new Hub(BASES, snap, { walls, log: () => {} });
  ok(back.A.s.pulse && back.A.s.pulse.id === ph.A.s.pulse!.id, 'a saved city keeps its pulse after a restart');
  c1.c.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
