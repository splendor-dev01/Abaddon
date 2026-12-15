// Admin dashboard test: the eight statistics (incl. traffic and players), live presence, administrator
// authorization and failure handling.
//
// Runs the real stack offline: tests/mock-supabase.mjs stands in for Supabase (tables, the admin_statistics,
// presence_sync and game_visit_* SQL functions mirrored in-process, signing keys, and the token endpoint the
// page signs in through), server/citywar-server.ts is the real game server, and headless Chromium drives the
// real built dashboard page from dist/. Every scenario the test report lists
// (docs/testing/ABADDON_ADMIN_DASHBOARD_TEST_REPORT.md) is executed here:
//   1  no registered players (nobody but the administrator's own account, nobody online)
//   2  one registered Hero         3  one registered Villain        4  multiple registered players
//   5  multiple simultaneous Heroes   6  multiple simultaneous Villains   7  online + offline mixture
//   8  a player reconnecting       9  a player disconnecting        10 a stale presence session
//   11 a player switching factions 12 a disabled-style (banned) account  13 a deleted account
//   14 an unauthorized visitor on the dashboard      15 an unauthorized API call
//   16 an administrator using the dashboard          17 a database failure
//   18 a network failure           19 multiple game instances in one global count
//   20 traffic vs players (every open counts, only real play counts, one row per device)
//
// Run: npm run test:admin   (builds first: the dashboard page is served from dist/)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir, hostname } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import WebSocket from 'ws';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8900 + Math.floor(Math.random() * 40); // game server 1; server 2 is PORT+1; the stand-in is PORT+60
const PORT2 = PORT + 1;
const MP = PORT + 60;
const MOCK = 'http://127.0.0.1:' + MP;
const DIR = mkdtempSync(join(tmpdir(), 'admtest-'));
const JWKS_FILE = join(DIR, 'jwks.json');
const KEY_FILE = join(DIR, 'token-key.json');
const SHOTS = join(ROOT, 'docs/testing/admin-screens');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0,
  failed = 0;
function ok(c, msg) {
  if (c) {
    passed++;
    console.log('  ok   ' + msg);
  } else {
    failed++;
    console.log('  FAIL ' + msg);
  }
}
const section = (s) => console.log('\n' + s);

if (!existsSync(join(ROOT, 'dist/admin.html'))) {
  console.error('dist/admin.html is missing: run `npm run build` first (npm run test:admin does that for you).');
  process.exit(1);
}

/* ---------------------------------------------------------------- Supabase stand-in and tokens */
const KEYS = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
writeFileSync(JWKS_FILE, JSON.stringify({ keys: [{ ...(await crypto.subtle.exportKey('jwk', KEYS.publicKey)), kid: 'test1', alg: 'ES256' }] }));
writeFileSync(KEY_FILE, JSON.stringify(await crypto.subtle.exportKey('jwk', KEYS.privateKey)));
const b64u = (x) => Buffer.from(x).toString('base64url');
/** A Supabase-style access token, signed with the stand-in's key (the server verifies it against its JWKS). */
async function accessToken(sub, extra = {}) {
  const h = b64u(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: 'test1' }));
  const t = Math.floor(Date.now() / 1000);
  const p = b64u(JSON.stringify({ iss: MOCK + '/auth/v1', aud: 'authenticated', role: 'authenticated', sub, exp: t + 3600, iat: t, ...extra }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, KEYS.privateKey, new TextEncoder().encode(h + '.' + p));
  return h + '.' + p + '.' + b64u(new Uint8Array(sig));
}

let mock = null;
async function startMock() {
  if (mock && mock.exitCode === null) return;
  mock = spawn(process.execPath, [join(ROOT, 'tests/mock-supabase.mjs'), String(MP), join(DIR, 'mock-db.json')], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, JWKS_FILE, TOKEN_KEY_FILE: KEY_FILE },
  });
  mock.stdout.on('data', () => {});
  for (let i = 0; i < 40; i++) {
    await sleep(100);
    try {
      if ((await fetch(MOCK + '/_rows/admin_users')).ok) return;
    } catch (e) {}
  }
  throw new Error('the Supabase stand-in did not start');
}
async function stopMock() {
  if (!mock) return;
  mock.kill('SIGKILL');
  mock = null;
  await sleep(300);
}
const SECRET = { apikey: 'sb_secret_test', 'content-type': 'application/json' };
async function seed(table, rows) {
  for (const r of [].concat(rows)) {
    const res = await fetch(`${MOCK}/rest/v1/${table}`, {
      method: 'POST',
      headers: { ...SECRET, prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(r),
    });
    if (!res.ok) throw new Error(`seeding ${table} failed: ${res.status} ${await res.text()}`);
  }
}
const getRows = async (table) => (await fetch(`${MOCK}/_rows/${table}`)).json();

/* ---------------------------------------------------------------- the game servers */
const srv = [];
async function startServer(port, data) {
  const p = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', 'server/citywar-server.ts'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      CITYWAR_DATA: data,
      SUPABASE_URL: MOCK,
      SUPABASE_SERVICE_KEY: 'sb_secret_test',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      PRESENCE_INTERVAL: '1', // a heartbeat a second keeps the test quick; production default is 15 s
      ADMIN_CACHE_MS: '0', // every statistics request really runs, so assertions see fresh numbers
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  p.stderr.on('data', (d) => process.stderr.write(`[server:${port}] ${d}`));
  srv.push(p);
  await new Promise((res, rej) => {
    const to = setTimeout(() => rej(new Error('server ' + port + ' did not start')), 20000);
    p.stdout.on('data', (d) => {
      // surface background failures (presence/play reports log to stdout); the start line resolves below
      if (String(d).includes('failed')) process.stderr.write(`[server:${port}] ${d}`);
      if (String(d).includes('City War server on')) {
        clearTimeout(to);
        res();
      }
    });
    p.on('exit', (c) => c && rej(new Error('server ' + port + ' exited ' + c)));
  });
  return p;
}
function stopServers() {
  return Promise.all(
    srv.splice(0).map(
      (p) =>
        new Promise((res) => {
          p.once('exit', () => res());
          p.kill('SIGTERM');
          setTimeout(() => {
            if (p.exitCode === null) p.kill('SIGKILL');
            res();
          }, 8000);
        }),
    ),
  );
}

/* ---------------------------------------------------------------- statistics helpers */
const statsUrl = (port = PORT) => `http://localhost:${port}/admin/api/statistics`;
async function getStats(token, port = PORT) {
  const r = await fetch(statsUrl(port), { headers: token ? { authorization: 'Bearer ' + token } : {} });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
/** The eight metrics computed independently from the stand-in's rows, the way the SQL function defines them. */
async function expectedStats(presenceSeconds = 120) {
  const [users, prog, pres, visits] = await Promise.all([
    getRows('auth_users'),
    getRows('player_progress'),
    getRows('player_presence'),
    getRows('game_visits'),
  ]);
  const cutoff = Date.now() - presenceSeconds * 1000;
  const fresh = pres.filter((r) => Date.parse(r.last_seen) > cutoff);
  const one = new Map();
  for (const r of fresh) {
    const k = r.user_id || r.instance_id + ':' + r.player_id;
    const prev = one.get(k);
    if (!prev || String(r.last_seen) > String(prev.last_seen) || (r.last_seen === prev.last_seen && r.side < prev.side)) one.set(k, r);
  }
  const rows = [...one.values()];
  const registered = (u) => !u.is_anonymous; // unconverted anonymous sign-ins are guests, not accounts
  const eligible = (u) =>
    registered(u) &&
    !u.deleted_at &&
    (!u.banned_until || Date.parse(u.banned_until) <= Date.now()) &&
    (!!u.email_confirmed_at || (!u.confirmation_sent_at && !u.invited_at));
  const anonIds = new Set(users.filter((u) => !registered(u)).map((u) => u.id));
  const factioned = prog.filter((p) => !anonIds.has(p.user_id));
  return {
    active_players: rows.length,
    // device metrics: every device that played (regardless of accounts) and every device that opened the game
    all_time_players: visits.filter((v) => v.played_at).length,
    all_time_villains: factioned.filter((p) => p.side === 'v').length,
    active_villains: rows.filter((r) => r.side === 'v').length,
    all_time_heroes: factioned.filter((p) => p.side === 'h').length,
    active_heroes: rows.filter((r) => r.side === 'h').length,
    active_accounts: users.filter(eligible).length,
    all_time_traffic: visits.length,
  };
}
function checkMetrics(body, exp, label) {
  for (const k of Object.keys(exp)) ok(body[k] === exp[k], `${label}: ${k} = ${body[k]} (expected ${exp[k]})`);
}
const FLUSH = 1500; // presence debounce + interval are 1 s in this test

/* ---------------------------------------------------------------- WebSocket players */
function connectPlayer({ name, side, token, jwt, port = PORT }) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}`);
    const st = { name, side, token, jwt, id: '', sideGot: '', closed: null, ws, pinger: null };
    const to = setTimeout(() => reject(new Error('no welcome for ' + name)), 8000);
    // like the game page: the hello carries the traffic beacon's device id, so the server reports the play
    // (one device per token here — a reconnect is the same browser and must not add a player). 35 chars:
    // 'td-' + the 32-char guest token, within the 16–40 the SQL accepts.
    const device = 'td-' + token;
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', token, name, side, device, ...(jwt ? { jwt } : {}) })));
    ws.on('message', (m) => {
      const d = JSON.parse(String(m));
      if (d.t === 'welcome') {
        st.id = d.id;
        st.sideGot = d.side;
        st.pinger = setInterval(() => ws.readyState === 1 && ws.send('{"t":"ping"}'), 10000); // like the game
        clearTimeout(to);
        resolve(st);
      }
    });
    ws.on('error', (e) => {
      clearTimeout(to);
      reject(e);
    });
    ws.on('close', (code) => {
      st.closed = code;
      clearInterval(st.pinger);
    });
    st.close = () =>
      new Promise((res) => {
        if (ws.readyState === WebSocket.CLOSED) return res();
        ws.once('close', () => res());
        ws.close();
      });
  });
}
const guestToken = () => randomBytes(16).toString('hex');

/* ================================================================ the test */
mkdirSync(SHOTS, { recursive: true });
const ADMIN_SUB = 'aaaaaaaa-1111-4a11-9a11-aaaaaaaaaaaa';
const PLAYER_SUB = 'bbbbbbbb-2222-4b22-8b22-bbbbbbbbbbbb';
const BANNED_SUB = 'cccccccc-3333-4c33-9c33-cccccccccccc';
const DELETED_SUB = 'dddddddd-4444-4d33-8d44-dddddddddddd';
const PENDING_SUB = 'eeeeeeee-5555-4e55-8e55-eeeeeeeeeeee'; // signed up, confirmation sent, never confirmed
const NOW = new Date().toISOString();

let adminTok, playerTok;

async function main() {
  await startMock();

  /* ---------------- scenario 1 + 16 (API): an administrator, an otherwise empty game ---------------- */
  section('authorization: who may read the statistics (scenarios 14, 15, 16 at the API level)');
  await seed('auth_users', { id: ADMIN_SUB, email: 'admin@abaddon.test', password: 'correct-horse-battery', email_confirmed_at: NOW });
  await seed('admin_users', { user_id: ADMIN_SUB });
  await startServer(PORT, join(DIR, 'city1.json'));
  adminTok = await accessToken(ADMIN_SUB);
  playerTok = await accessToken(PLAYER_SUB);

  ok((await getStats(null)).status === 401, 'without a token the endpoint answers 401');
  ok((await getStats('not-a-jwt')).status === 401, 'a garbage token answers 401');
  ok((await getStats(playerTok)).status === 403, 'a signed-in player who is not an administrator answers 403');

  let r = await getStats(adminTok);
  ok(r.status === 200, 'the administrator gets 200');
  const KEYS8 = ['active_players', 'all_time_players', 'all_time_villains', 'active_villains', 'all_time_heroes', 'active_heroes', 'active_accounts', 'all_time_traffic'];
  ok(
    r.body && KEYS8.every((k) => Number.isInteger(r.body[k]) && r.body[k] >= 0) && typeof r.body.updated_at === 'string' && !isNaN(Date.parse(r.body.updated_at)),
    'the answer is exactly the eight metrics plus an ISO-8601 updated_at',
  );
  ok(Object.keys(r.body).length === 9, 'no extra fields leak into the response (aggregate counts only, no player records)');
  // scenario 1: nobody online, nobody ever opened the game, the administrator's account exists but has not played
  checkMetrics(
    r.body,
    { active_players: 0, all_time_players: 0, all_time_traffic: 0, all_time_villains: 0, active_villains: 0, all_time_heroes: 0, active_heroes: 0, active_accounts: 1 },
    'scenario 1 (empty game: no traffic, no players, only the administrator exists)',
  );

  /* ---------------- scenarios 2, 3, 4, 12, 13: the registered population ---------------- */
  section('registered accounts: factions and account status (scenarios 2, 3, 4, 12, 13)');
  await seed('auth_users', [
    { id: PLAYER_SUB, email: 'player@abaddon.test', password: 'player-pass-1', email_confirmed_at: NOW },
    { id: BANNED_SUB, email: 'banned@abaddon.test', password: 'banned-pass-1', email_confirmed_at: NOW, banned_until: new Date(Date.now() + 86400000).toISOString() },
    { id: DELETED_SUB, email: 'gone@abaddon.test', password: 'gone-pass-1', email_confirmed_at: NOW, deleted_at: new Date(Date.now() - 86400000).toISOString() },
    { id: PENDING_SUB, email: 'pending@abaddon.test', password: 'pending-pass-1', confirmation_sent_at: NOW }, // never confirmed: cannot sign in
  ]);
  await seed('player_progress', [
    { user_id: PLAYER_SUB, name: 'Nova', side: 'h', cash: 100, stats: {} }, // scenario 2: one registered Hero
    { user_id: BANNED_SUB, name: 'Banned', side: 'v', cash: 0, stats: {} }, // scenario 3: one registered Villain (banned)
    { user_id: DELETED_SUB, name: 'Gone', side: 'h', cash: 0, stats: {} }, // a deleted account's faction still counts until the account goes
  ]);
  r = await getStats(adminTok);
  // scenario 4: five accounts created, two Heroes, one Villain; banned, deleted and never-confirmed accounts
  // exist but are not eligible to access the game (ban and deletion are Supabase Auth's only "disabled" states;
  // a confirmation that was sent but not completed means the account cannot sign in). The device counters stay
  // at zero here: creating an account is not opening or playing the game.
  checkMetrics(
    r.body,
    { active_players: 0, all_time_players: 0, all_time_traffic: 0, all_time_heroes: 2, all_time_villains: 1, active_accounts: 2, active_heroes: 0, active_villains: 0 },
    'scenario 4 + 12 + 13 (accounts, ban, deletion, unconfirmed; no device has opened or played yet)',
  );

  /* ---------------- scenario 20: traffic vs players, one row per device ---------------- */
  section('traffic and players (scenario 20)');
  const openedOnly = 'splashvisitor0001';
  const playedGuest = 'playedvisitor0001';
  const playedAccount = 'playedaccountdev01';
  const openedAt = new Date(Date.now() - 60000).toISOString();
  await seed('game_visits', [
    { device_id: openedOnly, opened_at: openedAt, last_seen: openedAt, played_at: null, user_id: null },
    { device_id: playedGuest, opened_at: openedAt, last_seen: openedAt, played_at: openedAt, user_id: null },
    { device_id: playedAccount, opened_at: openedAt, last_seen: openedAt, played_at: openedAt, user_id: PLAYER_SUB },
  ]);
  r = await getStats(adminTok);
  // traffic = every device that opened the game (splash included); players = every device that actually
  // played — including the one that played with an account (the accounts number is NOT subtracted from players)
  checkMetrics(r.body, { all_time_traffic: 3, all_time_players: 2 }, 'scenario 20 (3 opened, 2 played — the account device counts as a player)');
  ok(r.body.all_time_players <= r.body.all_time_traffic, 'players can never exceed traffic (a player is a device that opened first)');

  // the public page-open beacon: same-device dedupe, splash-only rows never become players, bad ids refused
  const beacon = (device_id) =>
    fetch(`http://localhost:${PORT}/api/track`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device_id }) }).then((x) => x.status);
  ok((await beacon('beacontestdevice01')) === 204, 'the traffic beacon answers 204 for a well-formed device id');
  ok((await beacon('beacontestdevice01')) === 204, 'a repeat open answers 204 as well');
  let gv = await getRows('game_visits');
  ok(gv.filter((v) => v.device_id === 'beacontestdevice01').length === 1, 'one row per device: a repeat open never adds a count');
  ok(!gv.find((v) => v.device_id === 'beacontestdevice01').played_at, 'an open alone never makes the device a player');
  ok((await beacon('short')) === 400, 'a malformed device id is refused');
  r = await getStats(adminTok);
  checkMetrics(r.body, { all_time_traffic: 4, all_time_players: 2 }, 'the beacon added exactly one device to traffic and none to players');

  /* ---------------- scenarios 5, 6, 7, 8, 9, 10: live presence ---------------- */
  section('live presence through real WebSocket players (scenarios 5, 6, 7, 8, 9, 10)');
  const A = await connectPlayer({ name: 'Astra', side: 'h', token: guestToken() });
  const B = await connectPlayer({ name: 'Nova', side: 'h', token: guestToken(), jwt: playerTok }); // the registered Hero, online
  const C = await connectPlayer({ name: 'Vex', side: 'v', token: guestToken() });
  await sleep(FLUSH);
  r = await getStats(adminTok);
  checkMetrics(r.body, { active_players: 3, active_heroes: 2, active_villains: 1, all_time_heroes: 2, all_time_villains: 1 }, 'scenarios 5 + 6 (two Heroes and a Villain online)');
  // the three hello handshakes carried their devices, so the server reported all three as having played
  checkMetrics(r.body, { all_time_traffic: 7, all_time_players: 5 }, 'the connected devices were reported as played through the hello handshake (4 + 3 opened, 2 + 3 played)');
  let pres = await getRows('player_presence');
  const inst1 = 'node:' + hostname() + ':' + PORT;
  const mine = pres.filter((x) => x.instance_id === inst1);
  ok(mine.length === 3, `one heartbeat row per connected player (${mine.length})`);
  ok(mine.find((x) => x.player_id === B.id)?.user_id === PLAYER_SUB, 'the signed-in player’s row carries their account id');
  ok(mine.find((x) => x.player_id === A.id)?.user_id === null, 'a guest’s row carries no account id (guest rule: active, but never an account)');

  // scenario 7 + 10: an offline player's row that stopped refreshing must not count, even though it exists
  await seed('player_presence', { instance_id: 'node:ghost', player_id: 'p404', user_id: null, side: 'v', last_seen: new Date(Date.now() - 600000).toISOString() });
  await sleep(FLUSH);
  r = await getStats(adminTok);
  checkMetrics(r.body, { active_players: 3, active_heroes: 2, active_villains: 1 }, 'scenario 7 + 10 (offline and stale rows do not count)');
  pres = await getRows('player_presence');
  ok(!!pres.find((x) => x.player_id === 'p404'), 'the stale row exists in the table — the timeout, not its absence, keeps it out');

  // scenario 8 + 9: a second tab takes over (still one player), a disconnect drops the count, a reconnect returns
  const A2 = await connectPlayer({ name: 'Astra', side: 'h', token: A.token });
  await sleep(FLUSH);
  r = await getStats(adminTok);
  ok(r.body.active_players === 3, `a second connection from the same player does not add a player (${r.body.active_players})`);
  pres = await getRows('player_presence');
  ok(pres.filter((x) => x.instance_id === inst1 && x.player_id === A.id).length === 1, 'one row per player even with two connections');
  await A.close(); // replaced by A2
  await sleep(FLUSH);
  r = await getStats(adminTok);
  ok(r.body.active_players === 3, 'when the old connection closes, the player (on the new one) is still counted once');
  await A2.close(); // scenario 9: the player leaves
  await sleep(FLUSH);
  r = await getStats(adminTok);
  checkMetrics(r.body, { active_players: 2, active_heroes: 1, active_villains: 1 }, 'scenario 9 (a disconnect removes the player)');
  const A3 = await connectPlayer({ name: 'Astra', side: 'h', token: A.token }); // scenario 8: same token, same player
  ok(A3.id === A.id, 'reconnecting with the same token returns the same player id');
  await sleep(FLUSH);
  r = await getStats(adminTok);
  checkMetrics(r.body, { active_players: 3, active_heroes: 2, active_villains: 1 }, 'scenario 8 (a reconnect is the same player, counted once)');
  // scenario 9 for the Villain as well, so the counts below are unambiguous
  await C.close();
  await sleep(FLUSH);
  r = await getStats(adminTok);
  ok(r.body.active_players === 2 && r.body.active_villains === 0, 'the Villain’s disconnect drops the Villain count to zero');
  const C2 = await connectPlayer({ name: 'Vex', side: 'v', token: C.token });
  await sleep(FLUSH);
  r = await getStats(adminTok);
  ok(r.body.active_players === 3 && r.body.active_villains === 1, 'the Villain is back and the counts return');

  /* ---------------- scenario 11: a faction switch ---------------- */
  section('a player switching factions (scenario 11)');
  await B.close();
  const B2 = await connectPlayer({ name: 'Nova', side: 'v', token: B.token, jwt: playerTok }); // first switch: no cooldown yet
  ok(B2.sideGot === 'v', `the authority accepted the switch to the Villains (${B2.sideGot})`);
  await sleep(FLUSH);
  r = await getStats(adminTok);
  checkMetrics(r.body, { active_players: 3, active_heroes: 1, active_villains: 2 }, 'scenario 11 (the active counts follow the authoritative side, sum preserved)');

  /* ---------------- scenario 19: several game instances, one global count ---------------- */
  section('multiple game instances contributing to one global presence (scenario 19)');
  await startServer(PORT2, join(DIR, 'city2.json'));
  const D = await connectPlayer({ name: 'Rogue', side: 'v', token: guestToken(), port: PORT2 }); // a player on the second server
  const E = await connectPlayer({ name: 'Nova2', side: 'v', token: guestToken(), jwt: playerTok, port: PORT2 }); // the same account, second server
  // the same account must count once even under two instances; and a key seen twice takes its freshest side
  const now = Date.now();
  await seed('player_presence', [
    { instance_id: 'cf:stale', player_id: 'p1', user_id: PLAYER_SUB, side: 'h', last_seen: new Date(now - 30000).toISOString() },
    { instance_id: 'cf:stale2', player_id: 'p9', user_id: PLAYER_SUB, side: 'v', last_seen: new Date(now).toISOString() },
  ]);
  await sleep(FLUSH);
  r = await getStats(adminTok);
  // keys online: A (guest hero), PLAYER (both servers + the two test rows), C2 (guest villain), D (guest villain)
  checkMetrics(r.body, { active_players: 4, active_heroes: 1, active_villains: 3 }, 'scenario 19 (both instances aggregate; one account counts once; freshest side wins)');
  const r2 = await getStats(adminTok, PORT2);
  ok(r2.status === 200 && r2.body.active_players === 4, 'the second server answers the same global count from the same database');
  const exp = await expectedStats();
  checkMetrics(r.body, exp, 'the endpoint matches an independent count of the database and presence rows');

  /* ---------------- scenarios 17 + 18 at the page level, plus 14, 15, 16 in a real browser ---------------- */
  section('the dashboard in a real browser (scenarios 14, 15, 16, 17, 18)');
  const browser = await launchBrowser();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 840 } })).newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  try {
    await page.goto(`http://localhost:${PORT}/admin`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#signin:not([hidden])', { timeout: 10000 });
    // scenario 14: an unauthorized visitor gets the sign-in form and no numbers at all
    const before = await page.$$eval('.card .value', (els) => els.map((e) => e.textContent.trim()));
    ok(before.length === 8 && before.every((t) => t === '—'), 'an unauthorized visitor sees the sign-in form and eight empty slots, no numbers');
    ok(await page.locator('#cards').isHidden(), 'the statistics cards are not shown before sign-in');
    await page.screenshot({ path: join(SHOTS, '01-signin.png') });

    // an account that was asked to confirm its email but has not cannot sign in — not eligible to access the game
    await page.fill('#email', 'pending@abaddon.test');
    await page.fill('#password', 'pending-pass-1');
    await page.click('#signin-submit');
    await page.waitForFunction(() => (document.getElementById('signin-msg').textContent || '').includes('Email not confirmed'), null, { timeout: 10000 });
    ok(true, 'an unconfirmed account cannot sign in (the stand-in answers like GoTrue: Email not confirmed)');

    // a wrong password is refused with the provider's own message
    await page.fill('#email', 'player@abaddon.test');
    await page.fill('#password', 'wrong-password');
    await page.click('#signin-submit');
    await page.waitForFunction(() => (document.getElementById('signin-msg').textContent || '').includes('Invalid login'), null, { timeout: 10000 });
    ok(true, 'a wrong password is refused (the stand-in answers like GoTrue)');

    // scenario 15 (UI): a real player, signed in, is still not an administrator
    await page.fill('#password', 'player-pass-1');
    await page.click('#signin-submit');
    await page.waitForFunction(() => (document.getElementById('signin-msg').textContent || '').includes('not an administrator'), null, { timeout: 10000 });
    ok(await page.locator('#cards').isHidden(), 'a signed-in non-administrator sees the refusal and no statistics');
    // scenario 15 (direct): the page's own origin calling the API with no token
    const direct = await page.evaluate(() => fetch('/admin/api/statistics').then((x) => x.status));
    ok(direct === 401, 'calling the API directly without a token from the browser answers 401');

    // scenario 16: the administrator signs in and sees the eight real numbers
    await page.fill('#email', 'admin@abaddon.test');
    await page.fill('#password', 'correct-horse-battery');
    await page.click('#signin-submit');
    await page.waitForSelector('#cards:not([hidden])', { timeout: 15000 });
    const expPage = await expectedStats();
    const shown = await page.$$eval('.card .value', (els) => els.map((e) => ({ k: e.dataset.key, v: e.textContent.trim() })));
    ok(shown.length === 8, 'eight cards are shown');
    let allMatch = true;
    for (const s of shown) {
      const want = Number(expPage[s.k]).toLocaleString('en-US');
      if (s.v !== want) {
        allMatch = false;
        console.log(`        ${s.k}: page "${s.v}" vs database "${want}"`);
      }
    }
    ok(allMatch, 'all eight displayed values match the underlying database, presence and visit rows');
    const titles = await page.$$eval('.card h2', (els) => els.map((e) => e.textContent.trim()));
    ok(
      JSON.stringify(titles) ===
        JSON.stringify([
          'Active Players',
          'All-Time Players',
          'All-Time Villains',
          'Active Villains',
          'All-Time Heroes',
          'Active Heroes',
          'Active Accounts',
          'All-Time Traffic',
        ]),
      'the cards are the eight required metrics, in order',
    );
    ok((await page.textContent('#updated')).includes('Last updated'), 'the last-updated time is shown');
    await page.screenshot({ path: join(SHOTS, '02-dashboard.png') });

    // automatic updates: the page refreshes itself without a reload (20 s poll)
    const t1 = (await page.textContent('#updated')).trim();
    await page.waitForFunction((prev) => document.getElementById('updated').textContent.trim() !== prev, t1, { timeout: 30000 });
    ok(true, 'the dashboard updates itself without a page reload (20 s poll)');

    // scenario 18: a network failure keeps the last real numbers and shows a discreet warning
    await page.route('**/admin/api/statistics', (route) => route.abort());
    await page.click('#refresh');
    await page.waitForSelector('#stale:not([hidden])', { timeout: 10000 });
    const kept = await page.$$eval('.card .value', (els) => els.map((e) => e.textContent.trim()));
    ok(kept.every((v, i) => v === shown[i].v), 'a network failure keeps the previous values on screen (no zeroes)');
    ok((await page.textContent('#stale')).includes('showing data from'), 'the warning says which data is being shown');
    await page.screenshot({ path: join(SHOTS, '03-stale-network.png') });
    await page.unroute('**/admin/api/statistics');
    await page.click('#refresh');
    await page.waitForSelector('#stale', { state: 'hidden', timeout: 10000 });
    ok(true, 'the warning clears as soon as a request succeeds again');

    // scenario 17: a database failure answers 503 and the page again keeps its numbers
    await stopMock();
    const dead = await getStats(adminTok);
    ok(dead.status === 503 && !Number.isInteger(dead.body.active_players), 'with the database down the endpoint answers 503 with an error, never fake zeroes');
    await page.click('#refresh');
    await page.waitForSelector('#stale:not([hidden])', { timeout: 10000 });
    const kept2 = await page.$$eval('.card .value', (els) => els.map((e) => e.textContent.trim()));
    ok(kept2.every((v, i) => v === shown[i].v), 'a database failure also keeps the previous values on screen');
    await page.screenshot({ path: join(SHOTS, '04-stale-database.png') });
    await startMock();
    await page.click('#refresh');
    await page.waitForSelector('#stale', { state: 'hidden', timeout: 10000 });
    ok(true, 'the dashboard recovers on its own once the database is back');

    // signing out returns to the sign-in form
    await page.click('#signout');
    await page.waitForSelector('#signin:not([hidden])', { timeout: 5000 });
    ok(true, 'sign out returns to the sign-in form');
    ok(pageErrors.length === 0, `no uncaught page errors (${pageErrors[0] || 'clean'})`);
  } finally {
    await browser.close();
  }

  /* ---------------- rate limiting (last: it spends the per-minute budgets) ---------------- */
  section('abuse resistance');
  const burst = await Promise.all(Array.from({ length: 130 }, () => fetch(statsUrl(), { headers: { authorization: 'Bearer ' + adminTok } }).then((x) => x.status)));
  ok(burst.includes(429), 'a burst of requests is cut off with 429 (the database is not a public faucet)');
  const trackBurst = await Promise.all(
    Array.from({ length: 70 }, () =>
      fetch(`http://localhost:${PORT}/api/track`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ device_id: 'burstdevice00000001' }),
      }).then((x) => x.status),
    ),
  );
  ok(trackBurst.includes(429), 'the public traffic beacon is rate-limited too (429 under a burst)');
}

/* ---------------------------------------------------------------- headless Chromium */
async function launchBrowser() {
  const { chromium } = createRequire(import.meta.url)('playwright');
  let executablePath, env = process.env;
  try {
    const p = chromium.executablePath();
    if (p && existsSync(p)) executablePath = p;
  } catch (e) {}
  if (!executablePath) {
    const m = await import('@sparticuz/chromium');
    const sp = m.default;
    await m.inflate(join(ROOT, 'node_modules/@sparticuz/chromium/bin/al2023.tar.br')).catch(() => {});
    executablePath = await sp.executablePath();
    const libDir = '/tmp/al2023/lib';
    env = {
      ...process.env,
      LD_LIBRARY_PATH: existsSync(libDir) ? `${libDir}:${process.env.LD_LIBRARY_PATH ?? ''}` : process.env.LD_LIBRARY_PATH,
    };
  }
  return chromium.launch({ executablePath, env, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
}

main()
  .catch((e) => {
    failed++;
    console.log('  FAIL ' + (e && e.stack));
  })
  .finally(async () => {
    await stopServers();
    await stopMock();
    if (process.env.ADMIN_KEEP) console.log('kept the test files in ' + DIR);
    else rmSync(DIR, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
