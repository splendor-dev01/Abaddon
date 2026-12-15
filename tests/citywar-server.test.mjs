// Network test for the City War server: real WebSocket clients against server/citywar-server.ts.
// It plays the core loop with scripted players (two Destroyers, two Heroes) and checks that the server decides:
// incidents, police, hits, arrests, prison, bribe, escape failure, serving a sentence, a Destroyer victory, two
// concurrent incidents, a disconnect/reconnect and a server restart that keep the world.
// Run: npm run test:server   (the server runs fast-forwarded, CITYWAR_TIME_SCALE=10, so the test takes a few minutes)
//      npm run test:cloudflare   the same test against the Cloudflare Worker (cloudflare/worker.ts) in wrangler's local
//      runtime, saving to a stand-in for Supabase's REST API (tests/mock-supabase.mjs). Needs `npm run build:cloudflare`.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import WebSocket from 'ws';
import { readFileSync } from 'node:fs';
import { makeWalls } from '../src/conflict/walls.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8800 + Math.floor(Math.random() * 100);
const DIR = mkdtempSync(join(tmpdir(), 'cwtest-'));
const DATA = join(DIR, 'state.json');
const CF = process.env.CITYWAR_TEST_TARGET === 'cloudflare';
const URL = `ws://localhost:${PORT}` + (CF ? '/ws' : '');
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
/** The global war over HTTP, as the game's war screen reads it (server/citywar-server.ts and cloudflare/worker.ts /war). */
async function getWar() {
  // the Worker answers from the object's memory; give the hub a moment to score what just happened
  await sleep(300);
  return (await fetch(`http://localhost:${PORT}/war`)).json();
}

/* ---------------------------------------------------------------- streets */
// The server refuses movement through buildings, so scripted players walk the streets like real ones: a path on a
// 1 m grid over the same footprints (src/conflict/walls.ts), keeping 0.6 m from walls, shortened to straight runs.
const WALLS = makeWalls(JSON.parse(readFileSync(join(ROOT, 'public/data/nyc-midtown.json'), 'utf8')));
const freeAt = (x, z) => WALLS.depth(x, z) === 0 && [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([a, b]) => WALLS.depth(x + a, z + b) === 0);
function route(x0, z0, x1, z1) {
  if (WALLS.clear(x0, z0, x1, z1, 0)) return [[x1, z1]];
  const minx = Math.min(x0, x1) - 120,
    minz = Math.min(z0, z1) - 120;
  const W = Math.ceil(Math.max(x0, x1) + 120 - minx),
    Hh = Math.ceil(Math.max(z0, z1) + 120 - minz);
  const idx = (i, j) => j * W + i;
  const cell = (x, z) => [Math.round(x - minx), Math.round(z - minz)];
  const free = new Int8Array(W * Hh).fill(-1);
  const isFree = (i, j) => {
    if (i < 0 || j < 0 || i >= W || j >= Hh) return false;
    const k = idx(i, j);
    if (free[k] < 0) free[k] = freeAt(minx + i, minz + j) ? 1 : 0;
    return free[k] === 1;
  };
  const [si, sj] = cell(x0, z0);
  let [ti, tj] = cell(x1, z1);
  // breadth-first search (8 neighbours) from the start; the goal may be next to a wall: nearest free cell counts
  const prev = new Int32Array(W * Hh).fill(-2);
  const q = [idx(si, sj)];
  prev[q[0]] = -1;
  let best = q[0],
    bestD = Infinity;
  for (let h = 0; h < q.length; h++) {
    const k = q[h],
      i = k % W,
      j = (k / W) | 0;
    const d = Math.hypot(i - ti, j - tj);
    if (d < bestD) (bestD = d), (best = k);
    if (d < 1) break;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const n = idx(i + a, j + b);
      if (prev[n] !== -2 || !isFree(i + a, j + b)) continue;
      prev[n] = k;
      q.push(n);
    }
  }
  const pts = [];
  for (let k = best; k !== -1; k = prev[k]) pts.push([minx + (k % W), minz + ((k / W) | 0)]);
  pts.reverse();
  if (bestD < 2) pts.push([x1, z1]);
  // string-pulling: keep only the corners
  const out = [];
  let cx = x0,
    cz = z0,
    i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !WALLS.clear(cx, cz, pts[j][0], pts[j][1], 0)) j--;
    out.push(pts[j]);
    [cx, cz] = pts[j];
    i = j + 1;
  }
  return out;
}
/** Facing (yaw) from a to b: forward is (sin, cos), as in the game. */
const yawTo = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az);

/* ---------------------------------------------------------------- server */
let srv = null;
let mock = null;
// Supabase stand-in (both modes): signing keys for test accounts; in Cloudflare mode also the saved city and progress
const MP = PORT + 100;
const MOCK = 'http://127.0.0.1:' + MP;
const JWKS_FILE = join(DIR, 'jwks.json');
const KEYS = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
writeFileSync(JWKS_FILE, JSON.stringify({ keys: [{ ...(await crypto.subtle.exportKey('jwk', KEYS.publicKey)), kid: 'test1', alg: 'ES256' }] }));
const b64u = (x) => Buffer.from(x).toString('base64url');
/** A Supabase-style access token for a test account, signed with the stand-in's key. */
async function accessToken(sub, extra = {}) {
  const h = b64u(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: 'test1' }));
  const t = Math.floor(Date.now() / 1000);
  const p = b64u(JSON.stringify({ iss: MOCK + '/auth/v1', aud: 'authenticated', role: 'authenticated', sub, exp: t + 3600, iat: t, ...extra }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, KEYS.privateKey, new TextEncoder().encode(h + '.' + p));
  return h + '.' + p + '.' + b64u(new Uint8Array(sig));
}
async function startMock() {
  if (mock) return;
  mock = spawn(process.execPath, [join(ROOT, 'tests/mock-supabase.mjs'), String(MP), join(DIR, 'mock-db.json')], {
    stdio: 'inherit',
    env: { ...process.env, JWKS_FILE },
  });
  await sleep(300);
}
async function startServer() {
  await startMock();
  if (CF) return startWorker();
  return new Promise((res, rej) => {
    srv = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', 'server/citywar-server.ts'], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(PORT), CITYWAR_DATA: DATA, CITYWAR_TIME_SCALE: '10', SUPABASE_URL: MOCK, SUPABASE_SERVICE_KEY: 'sb_secret_test' },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    srv.stdout.on('data', (d) => {
      if (String(d).includes('City War server on')) res();
    });
    srv.on('exit', (c) => c && rej(new Error('server exited ' + c)));
  });
}
async function startWorker() {
  const vars = ['SUPABASE_URL:' + MOCK, 'SUPABASE_SERVICE_KEY:sb_secret_test', 'CITYWAR_TIME_SCALE:10'];
  srv = spawn(join(ROOT, 'node_modules/.bin/wrangler'), ['dev', '--port', String(PORT), '--ip', '127.0.0.1', ...vars.flatMap((v) => ['--var', v])], {
    cwd: ROOT,
    detached: true,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  for (let i = 0; i < 120; i++) {
    await sleep(500);
    try {
      const s = await (await fetch(`http://localhost:${PORT}/status`)).json();
      if (s.saving !== 'supabase') throw new Error('the worker is not saving: ' + s.saving);
      return;
    } catch (e) {
      if (/not saving/.test(e.message)) throw e;
    }
  }
  throw new Error('wrangler dev did not start');
}
function stopServer() {
  return new Promise(async (res) => {
    srv.once('exit', () => res());
    if (CF) {
      await sleep(1500); // the worker saves when the last player leaves
      process.kill(-srv.pid, 'SIGTERM');
    } else srv.kill('SIGTERM');
  });
}

/* ---------------------------------------------------------------- client */
class Client {
  constructor(name, side) {
    this.name = name;
    this.side = side;
    this.token = randomBytes(16).toString('hex');
    this.n = 0;
    this.wait = new Map();
    this.v = null;
    this.me = '';
    this.chats = [];
    this.war = null; // the global war as the server sent it (server/war.ts)
    this.hist = [];
    this.warp = [];
  }
  connect() {
    return new Promise((res, rej) => {
      this.ws = new WebSocket(URL);
      this.ws.on('open', () =>
        this.ws.send(JSON.stringify({ t: 'hello', token: this.token, name: this.name, side: this.side, ...(this.jwt ? { jwt: this.jwt } : {}) })),
      );
      this.ws.on('error', rej);
      // like the game (src/conflict/link.ts): a ping when quiet, or the server closes the connection after 30 s
      clearInterval(this.pinger);
      this.pinger = setInterval(() => this.ws.readyState === 1 && this.ws.send('{"t":"ping"}'), 10000);
      this.ws.on('close', (code) => {
        clearInterval(this.pinger);
        this.closedWith = code;
        if (this.ready && code === 4001) console.log('        ' + this.name + ' was closed as idle');
        if (!this.ready) rej(new Error('closed ' + code));
      });
      this.ws.on('message', (m) => {
        const d = JSON.parse(String(m));
        if (d.t === 'welcome') {
          this.me = d.id;
          this.account = d.account;
          this.n = 0;
        } else if (d.t === 'state') {
          // merged the way the game does (src/conflict/link.ts): in-between states carry only nearby players and
          // only what moves; everyone else keeps their last state
          const v = d.v;
          if (v.lite && this.v) {
            const prev = this.v.players || {};
            const all = Object.assign({}, prev);
            for (const id in v.players) all[id] = Object.assign({}, prev[id], v.players[id]);
            v.players = all;
            for (const k in this.v) if (!(k in v)) v[k] = this.v[k];
          }
          this.v = v;
          if (this.me && d.v.players[this.me] && !this.ready) {
            this.ready = true;
            res();
          }
        } else if (d.t === 'res') {
          const w = this.wait.get(d.n);
          this.wait.delete(d.n);
          if (w) w(d.r);
        } else if (d.t === 'chat') this.chats.push(d);
        else if (d.t === 'war') this.war = d.war;
        else if (d.t === 'hist') this.hist.push(d.r);
        else if (d.t === 'warp') this.warp.push(d);
      });
    });
  }
  close() {
    this.ready = false;
    return new Promise((res) => {
      this.ws.once('close', res);
      this.ws.close();
    });
  }
  send(c) {
    c.n = ++this.n;
    return new Promise((res) => {
      this.wait.set(c.n, res);
      this.ws.send(JSON.stringify({ t: 'cmd', c }));
      setTimeout(() => this.wait.has(c.n) && (this.wait.delete(c.n), res({ ok: false, why: 'timeout' })), 3000);
    });
  }
  get p() {
    return this.v.players[this.me];
  }
  /** Walk to a point at a legal speed (3 m per message, never more than the server allows between its ticks). */
  async walk(x, z, prison = false, step = prison ? 1.4 : 3) {
    // in the city: along the streets, one straight run at a time (the prison yard has no buildings in it)
    if (!prison) {
      // if a step is refused (our view of our own position lags the server's a little), plan again from where the
      // server says we are
      let fx = this.p.x,
        fz = this.p.z,
        r = { ok: true };
      for (let plan = 0; plan < 6; plan++) {
        r = { ok: true };
        for (const [wx, wz] of route(fx, fz, x, z)) {
          r = await this.walkStraight(wx, wz, false, step, fx, fz);
          if (!r.ok) break;
          [fx, fz] = [wx, wz];
        }
        if (r.ok || r.why !== 'blocked' || !r.a) return r;
        // a storefront's own point can sit on the building's edge: stopped by the wall within a step or so of it is
        // there (the server checks the distance itself when the player acts)
        if (Math.hypot(r.a.x - x, r.a.z - z) < 3) return { ok: true };
        [fx, fz] = [r.a.x, r.a.z];
      }
      return r;
    }
    return this.walkStraight(x, z, prison, step);
  }
  async walkStraight(x, z, prison = false, step = prison ? 1.4 : 3, fx = undefined, fz = undefined) {
    let cx = fx ?? (prison ? this.p.px : this.p.x),
      cz = fz ?? (prison ? this.p.pz : this.p.z);
    for (let i = 0; i < 3000; i++) {
      const st = this.p.st;
      if (prison ? st !== 'IMPRISONED' : st !== 'ACTIVE') return { ok: false, why: 'state ' + st };
      const d = Math.hypot(x - cx, z - cz);
      if (d < 0.4) return { ok: true };
      const k = Math.min(1, step / d);
      const nx = cx + (x - cx) * k,
        nz = cz + (z - cz) * k;
      const r = await this.send({ t: 'pos', x: nx, z: nz, ry: yawTo(cx, cz, x, z) });
      if (r.ok) {
        cx = nx;
        cz = nz;
      } else if (r.why !== 'rejected') {
        if (process.env.WALK_DEBUG) console.log('        refused', r.why, [cx, cz, nx, nz, x, z].map((q) => +q.toFixed(2)).join(' '));
        return r;
      }
      else if (r.a) {
        cx = r.a.x;
        cz = r.a.z;
      }
      await sleep(25);
    }
    return { ok: false, why: 'gave up' };
  }
}
async function until(fn, ms, label) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    try {
      if (fn()) return true;
    } catch (e) {}
    await sleep(50);
  }
  console.log('  (timed out waiting for ' + label + ')');
  return false;
}
/** A Hero takes a Destroyer down and arrests them; police may get there first, which is also a capture. */
async function capture(h, v) {
  for (let i = 0; i < 400; i++) {
    const t = h.v.players[v.me];
    if (t.st !== 'ACTIVE') break;
    await h.walk(t.x + 1, t.z, false);
    const r = await h.send({ t: 'hit', to: v.me, dmg: 30, k: 'p1', ry: yawTo(h.p.x, h.p.z, t.x, t.z) });
    if (!r.ok && i % 20 === 0) console.log('        hit:', r.why);
    await sleep(40);
  }
  let byHero = false;
  for (let i = 0; i < 200; i++) {
    const t = h.v.players[v.me];
    if (t.st === 'ARRESTED' || t.st === 'IMPRISONED') break;
    if (t.st === 'DOWNED') {
      await h.walk(t.x + 0.8, t.z, false);
      const r = await h.send({ t: 'arrest', to: v.me });
      if (r.ok) byHero = true;
      else if (i % 20 === 0) console.log('        arrest:', r.why);
    }
    await sleep(60);
  }
  const done = await until(() => h.v.players[v.me].st === 'IMPRISONED', 15000, v.name + ' in prison');
  if (!done) console.log('       ', v.name, JSON.stringify(h.v.players[v.me]).slice(0, 300));
  return byHero;
}
const SITE = { bodega44: { x: -1232.4, z: 2418.5 }, gems47: { x: -391, z: 2594 } };
const VAN_X1 = { x: -1694, z: 2626.7 };
const PRISON = { guardPost: { x: -13, z: 0 }, exit: { x: -26, z: 0 } };

/* ---------------------------------------------------------------- scenario */
async function main() {
  await startServer();
  // the admin dashboard's statistics endpoint: same handler on the Node server and on the Worker (docs/ADMIN_DASHBOARD.md)
  section('admin statistics endpoint');
  const ADMIN_SUB = 'aaaaaaaa-1111-4a11-9a11-aaaaaaaaaaaa';
  for (const [table, row] of [
    ['auth_users', { id: ADMIN_SUB, email: 'admin@test.dev' }],
    ['admin_users', { user_id: ADMIN_SUB }],
  ]) {
    const s = await fetch(MOCK + '/rest/v1/' + table, {
      method: 'POST',
      headers: { apikey: 'sb_secret_test', 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(row),
    });
    if (!s.ok) throw new Error('seeding ' + table + ' failed: ' + s.status);
  }
  const getStats = async (tok) => {
    const r = await fetch(`http://localhost:${PORT}/admin/api/statistics`, { headers: tok ? { authorization: 'Bearer ' + tok } : {} });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  ok((await getStats(null)).status === 401, 'the statistics answer 401 without a token');
  ok((await getStats(await accessToken('0b6a1c2e-1111-4a5b-9c8d-0123456789ab'))).status === 403, 'a signed-in non-administrator gets 403');
  const st = await getStats(await accessToken(ADMIN_SUB));
  ok(
    st.status === 200 &&
      ['active_players', 'all_time_players', 'all_time_villains', 'active_villains', 'all_time_heroes', 'active_heroes', 'active_accounts', 'all_time_traffic'].every(
        (k) => Number.isInteger(st.body[k]),
      ) &&
      typeof st.body.updated_at === 'string',
    'the administrator gets the eight metrics as aggregate counts',
  );
  section('joining, sides and validation');
  const V1 = new Client('Vex', 'v'),
    V2 = new Client('Rook', 'v'),
    H1 = new Client('Nova', 'h'),
    H2 = new Client('Iris', 'h');
  await Promise.all([V1, V2, H1, H2].map((c) => c.connect()));
  ok(V1.p.side === 'v' && H1.p.side === 'h', 'players join their sides');
  ok(await until(() => Object.keys(H1.v.players).length === 4, 2000, 'players'), 'four players on the server');
  ok(H1.v.players[V1.me].cash === undefined && H1.p.cash !== undefined, "other players' money and sentence are private");
  let r = await V1.send({ t: 'join', name: 'Vex', side: 'v', bot: true });
  await sleep(150);
  ok(!H1.v.players[V1.me].bot, 'a client cannot register itself as a bot');
  r = await V1.send({ t: 'pos', x: V1.p.x + 300, z: V1.p.z });
  ok(!r.ok && r.a, 'teleporting is refused and the server says where you are');
  const dupN = V1.n;
  const dup = new Promise((res) => V1.wait.set(dupN, res));
  V1.ws.send(JSON.stringify({ t: 'cmd', c: { t: 'pos', x: V1.p.x, z: V1.p.z, n: dupN } }));
  r = await dup;
  ok(!r.ok && r.why === 'duplicate', 'a replayed command is refused as a duplicate');
  r = await V1.send({ t: 'bribe' });
  ok(r.why === 'You are not in prison.', 'commands are checked against the player state');
  r = await H1.send({ t: 'start', site: 'bodega44' });
  ok(!r.ok, 'Heroes cannot start incidents');
  r = await V1.send({ t: 'start', site: 'bodega44' });
  ok(!r.ok, 'Destroyers must be at the site to start an incident');
  r = await H1.send({ t: 'hit', to: V1.me, dmg: 30 });
  ok(!r.ok && r.why === 'out of range', 'hits from across the city are refused');
  H1.ws.send(JSON.stringify({ t: 'chat', ch: 'world', text: 'Heroes on patrol <script>' }));
  H2.ws.send(JSON.stringify({ t: 'chat', ch: 'crew', text: 'crew only' }));
  await sleep(300);
  ok(V1.chats.some((c) => c.text === 'Heroes on patrol script') && !V1.chats.some((c) => c.text === 'crew only'), 'world chat reaches everyone, crew chat only the side, markup stripped');

  // W3: the server accepts the health commands and decides them (full health: no sale, no money taken)
  {
    const before = H2.p.cash;
    const rr = await H2.send({ t: 'life', k: 'refill' });
    ok(!rr.ok && /full/.test(rr.why || '') && H2.p.cash === before, 'a refill at full health is refused by the server and costs nothing');
    const rl = await H2.send({ t: 'life', k: 'buy' });
    ok(rl.ok ? rl.a.lives === 1 && rl.a.cash === before - 650 : /spare life is \$650/.test(rl.why || ''), 'a spare life is sold by the server at its price, or refused for want of money');
  }

  // W4: the server takes the shield commands (none owned: nothing raised, nothing taken)
  {
    const before = H2.p.cash;
    const ru = await H2.send({ t: 'shield', k: 'up', w: 'g' });
    ok(!ru.ok && /do not have/.test(ru.why || '') && H2.p.cash === before, 'a shield not bought cannot be raised on the server');
    const rb = await H2.send({ t: 'shield', k: 'buy', w: 'x' });
    ok(!rb.ok, 'only the two shields exist');
  }

  // W5: the server takes grenade throws, and counts them (none carried: refused, nothing in the air)
  {
    const rt = await H2.send({ t: 'throw', x: H2.p.x + 10, z: H2.p.z, ry: 0 });
    ok(!rt.ok && /No grenades/.test(rt.why || ''), 'a grenade not bought cannot be thrown on the server');
  }

  // W6: arson goes through the server's rules (a Hero is refused; the devastation is in every update)
  {
    const rb = await H2.send({ t: 'havoc', k: 'burn', id: 'tw6_47' });
    ok(!rb.ok && /Heroes do not burn/.test(rb.why || ''), 'a Hero cannot set the city on fire on the server');
  }

  section('incident 1: bodega robbery, Heroes respond and capture both Destroyers');
  const walked = await Promise.all([V1.walk(SITE.bodega44.x, SITE.bodega44.z), V2.walk(SITE.bodega44.x + 3, SITE.bodega44.z)]);
  if (!walked.every((w) => w.ok)) console.log('        walk:', JSON.stringify(walked));
  r = await V1.send({ t: 'start', site: 'bodega44' });
  ok(r.ok, 'Destroyer starts a robbery at the bodega' + (r.ok ? '' : ' (' + r.why + ')'));
  r = await V2.send({ t: 'start', site: 'bodega44' });
  ok(r.ok, 'a second Destroyer joins the operation');
  await sleep(300);
  const inc1 = Object.values(H1.v.incidents).find((i) => i.site === 'bodega44' && !i.ended);
  ok(inc1 && inc1.by.length === 2, 'the server lists the incident with both Destroyers');
  ok(await until(() => H1.v.incidents[inc1.id].prog >= 0.5, 15000, 'validated operation progress'), 'the server records robbery progress');
  ok(!H1.v.incidents[inc1.id].called && !Object.values(H1.v.officers).some((o) => o.inc === inc1.id), 'a minor store operation does not dispatch armed incident officers');
  ok(!Object.values(H1.v.units || {}).some((u) => u.st === 'pursuit' && (u.tgt === V1.me || u.tgt === V2.me)), 'minor store operation does not force a pursuit');
  await Promise.all([H1.walk(SITE.bodega44.x + 5, SITE.bodega44.z), H2.walk(SITE.bodega44.x + 6, SITE.bodega44.z)]);
  const [b1, b2] = await Promise.all([capture(H1, V1), capture(H2, V2)]);
  ok(V1.p.st === 'IMPRISONED' && V2.p.st === 'IMPRISONED', 'both Destroyers end up in prison');
  console.log(`       (arrested by: ${b1 ? 'Nova' : 'police'}, ${b2 ? 'Iris' : 'police'})`);
  ok(H1.p.stats.captures + H2.p.stats.captures + 0 >= (b1 ? 1 : 0) + (b2 ? 1 : 0), 'hero captures are counted by the server');
  ok(await until(() => H1.v.incidents[inc1.id].winner === 'h', 20000, 'hero win'), 'Heroes win incident 1: ' + H1.v.incidents[inc1.id].reason);
  const control1 = H1.v.city.control;
  ok(H1.v.city.totals.heroWins === 1 && H1.v.city.history.length === 1, 'the city records the Hero victory');
  ok(V1.p.sentenceEnd > V1.v.now, 'Destroyer has a sentence: ' + Math.round(V1.p.sentenceEnd - V1.v.now) + ' s left');

  section('the global war: points from decided outcomes only');
  ok(H1.war && H1.war.h === 0 && H1.war.v === 0, 'a fresh war starts at 0 - 0 and every player is told on joining');
  const war1 = await getWar();
  ok(war1.war.h > 0 && war1.war.v === 0, `the Heroes' win and arrests scored for the Heroes only (${war1.war.h} - ${war1.war.v})`);
  ok(war1.war.ops.h === 1, 'the war counts the operation the Heroes stopped');
  const opRow = war1.history.find((r) => r.kind === 'operation');
  ok(opRow && opRow.side === 'h' && opRow.points > 0 && /bodega|9th Ave/i.test(opRow.title), 'the operation is written into world history: ' + (opRow && opRow.title));
  ok(H1.hist.some((r) => r.kind === 'operation') && V1.hist.some((r) => r.kind === 'operation'), 'every connected player is sent the new history');
  const credH = [...H1.warp, ...H2.warp].reduce((a, w) => a + w.pts, 0);
  ok(credH > 0 && [...H1.warp, ...H2.warp].every((w) => w.side === 'h'), `the Heroes who played are told what they brought (${credH} points)`);
  ok(V1.warp.length === 0 && V2.warp.length === 0, 'the losing Destroyers get no war points');
  // nothing a client sends turns into points: repeated or forged commands do nothing to the score
  for (const c of [{ t: 'start', site: 'bank42' }, { t: 'arrest', to: V1.me }, { t: 'hit', to: V2.me, dmg: 999 }, { t: 'war', h: 9999 }, { t: 'pts', side: 'h', n: 50 }])
    await Promise.race([H1.send(c), sleep(400)]);
  H1.ws.send(JSON.stringify({ t: 'warp', pts: 9999, side: 'h' }));
  H1.ws.send(JSON.stringify({ t: 'hist', r: { title: 'forged' } }));
  await sleep(1200);
  const war1b = await getWar();
  ok(war1b.war.h === war1.war.h && war1b.war.v === war1.war.v && !war1b.history.some((r) => r.title === 'forged'), 'forged war messages and pointless commands change nothing');

  section('disconnect and reconnect');
  const sent1 = V1.p.sentenceEnd,
    id1 = V1.me;
  await V1.close();
  // Players far from the viewer (a prisoner seen from the city) only arrive with the full state, once a second.
  ok(
    (await until(() => H1.v.players[id1].online === false, 3000, 'offline')) && H1.v.players[id1].st === 'IMPRISONED',
    'a disconnected prisoner stays in prison on the server',
  );
  await V1.connect();
  ok(V1.me === id1 && V1.p.st === 'IMPRISONED' && V1.p.sentenceEnd === sent1, 'reconnecting returns the same player with the same sentence');
  r = await V1.send({ t: 'join', name: 'Vex', side: 'h' });
  ok(!r.ok && V1.p.side === 'v', 'switching sides cannot get a prisoner out');

  section('server restart');
  const before = { control: H1.v.city.control, hist: H1.v.city.history.length, seq: H1.v.seq };
  await Promise.all([V1, V2, H1, H2].map((c) => c.close()));
  await stopServer();
  await startServer();
  await Promise.all([V1, V2, H1, H2].map((c) => c.connect()));
  ok(V1.me === id1 && V1.p.st === 'IMPRISONED' && V1.p.sentenceEnd === sent1, 'after a restart the prisoner is still in prison with the same sentence');
  ok(H1.v.city.control === before.control && H1.v.city.history.length === before.hist, 'city control and history survive the restart');
  const war2 = await getWar();
  ok(war2.war.h === war1.war.h && war2.war.v === war1.war.v && war2.history.length >= war1.history.length, `the global war survives the restart (${war2.war.h} - ${war2.war.v})`);

  section('prison: locked back door, bribe, escape or failure, serving time');
  r = await V2.walk(-20, 0, true);
  ok(!r.ok && /locked/.test(r.why), 'the back door is locked without a bribe (escape attempt fails)');
  await V1.walk(PRISON.guardPost.x + 1, PRISON.guardPost.z, true);
  ok(await until(() => V1.p.cash >= V1.p.bribePrice, 30000, 'affordable bribe'), `bribe affordable (${V1.p.bribePrice} credits, has ${V1.p.cash})`);
  const cashBefore = V1.p.cash,
    sentBefore = V1.p.sentenceEnd;
  r = await V1.send({ t: 'bribe' });
  ok(r.ok, 'the guard takes the bribe offer (outcome decided by the server)');
  await sleep(200);
  if (r.a && r.a.success) {
    ok(V1.p.cash < cashBefore && V1.p.backdoorUntil > V1.v.now, `bribe worked: ${cashBefore - V1.p.cash} credits paid, back door open`);
    r = await V1.walk(PRISON.exit.x, PRISON.exit.z, true);
    ok(await until(() => V1.p.st === 'ACTIVE' && !V1.p.wanted, 3000, 'escape'), 'bribed release clears wanted status');
    ok(!Object.values(V1.v.units || {}).some((u) => u.st === 'pursuit' && u.tgt === V1.me), 'bribed release leaves no pursuit assignment');
  } else {
    ok(V1.p.sentenceEnd === sentBefore + 60 && V1.p.cash < cashBefore, 'bribe failed: credits lost, sentence +60 s');
    r = await V1.send({ t: 'bribe' });
    ok(!r.ok && /won't talk/.test(r.why), 'the guard refuses another bribe for a while');
    r = await V1.walk(-20, 0, true);
    ok(!r.ok, 'the back door stays locked after a failed bribe');
  }
  ok(await until(() => V2.p.st === 'ACTIVE', 40000, 'V2 release'), 'Rook serves the sentence and is released');
  ok(await until(() => V1.p.st === 'ACTIVE', 40000, 'V1 out'), 'Vex is out of prison');

  section('incident 2 and 3 at the same time: Destroyers win one, Heroes the other');
  await until(() => (V1.v.siteCool.bodega44 || 0) < V1.v.now, 20000, 'bodega cooldown');
  // Release teleports the player: wait for a fresh full state before planning a
  // collision-aware walking route, then retry a failed route from its actual end.
  await sleep(1200);
  const walkTo = async (client, x, z) => {
    let result;
    for (let attempt = 0; attempt < 3; attempt++) {
      result = await client.walk(x, z);
      if (result.ok) return result;
      await sleep(1100);
    }
    return result;
  };
  const routes = await Promise.all([walkTo(V1, SITE.bodega44.x, SITE.bodega44.z), walkTo(V2, SITE.gems47.x, SITE.gems47.z)]);
  ok(routes.every(route => route.ok), `both players reach their sites (${routes.map(route => route.why || 'ok').join(', ')})`);
  r = await V1.send({ t: 'start', site: 'bodega44' });
  ok(r.ok, 'Vex starts a second bodega robbery' + (r.ok ? '' : ' (' + r.why + ')'));
  r = await V2.send({ t: 'start', site: 'gems47' });
  ok(r.ok, 'Rook starts a gem theft at the same time' + (r.ok ? '' : ' (' + r.why + ')'));
  const live = () => Object.values(H1.v.incidents).filter((i) => !i.ended);
  ok(await until(() => live().length === 2, 3000, 'two incidents'), 'two incidents run at once');
  const inc2 = live().find((i) => i.site === 'bodega44'),
    inc3 = live().find((i) => i.site === 'gems47');
  if (!inc2 || !inc3) throw new Error('Expected both live incidents before continuing the concurrent-operation test');
  // Heroes go after the gem thief; the bodega robber works alone
  const heroes = (async () => {
    await Promise.all([H1.walk(SITE.gems47.x + 4, SITE.gems47.z), H2.walk(SITE.gems47.x + 5, SITE.gems47.z)]);
    await capture(H1, V2);
  })();
  ok(await until(() => V1.p.carrying, 60000, 'loot'), 'Vex cracks the register and carries the loot');
  r = await V1.walk(VAN_X1.x, VAN_X1.z);
  ok(r.ok, 'Vex reaches the getaway van');
  ok(await until(() => H1.v.incidents[inc2.id].winner === 'v', 20000, 'destroyer win'), 'Destroyers win incident 2: ' + H1.v.incidents[inc2.id].reason);
  await heroes;
  ok(await until(() => H1.v.incidents[inc3.id].winner === 'h', 30000, 'hero win 3'), 'Heroes win incident 3: ' + H1.v.incidents[inc3.id].reason);
  const c = H1.v.city;
  ok(c.totals.heroWins === 2 && c.totals.destroyerWins === 1 && c.history.length === 3, 'the city history has all three outcomes');
  ok(c.control !== control1, `city control moved with the outcomes (${control1} -> ${c.control}, ${c.status})`);
  ok(V1.p.stats.won >= 1 && V1.p.cash > 0, 'the Destroyer who got away is rewarded by the server');
  const war3 = await getWar();
  ok(war3.war.v > 0 && war3.war.ops.v === 1, `the Destroyers' getaway scored for the Destroyers (${war3.war.h} - ${war3.war.v})`);
  ok(war3.war.h >= war2.war.h && war3.war.v >= war2.war.v, 'war totals only ever go up');
  ok(V1.warp.some((w) => w.side === 'v' && w.pts > 0), 'the Destroyer who got away is told the points they brought');
  const hrow = war3.history.find((r) => r.kind === 'operation' && r.side === 'v');
  // contested means a Hero took part (was within 80 m during the operation, or arrested someone in it)
  const contested2 = (H1.v.incidents[inc2.id].heroes || []).length > 0;
  ok(
    hrow && hrow.points > 0 && /uncontested/.test(hrow.detail) === !contested2 && hrow.points === (contested2 ? 10 : 5),
    `the getaway is history at ${contested2 ? 'full points (Heroes were there)' : 'half points (nobody contested it)'}: ${hrow && hrow.points}`,
  );

  section('W8: the Dawnstone is sold and raised only as the server allows');
  {
    const cash0 = V1.p.cash;
    let q = await V1.send({ t: 'shop', k: 'relic', id: 'rel8_40' });
    ok(!q.ok, 'a Destroyer cannot buy the Dawnstone on the server' + (q.ok ? '' : ' (' + q.why + ')'));
    q = await V1.send({ t: 'relic', k: 'raise' });
    ok(!q.ok, 'a Destroyer cannot raise it (' + q.why + ')');
    q = await H1.send({ t: 'relic', k: 'raise' });
    ok(!q.ok && /no Dawnstone/.test(q.why), 'a Hero with no stone cannot raise one (' + q.why + ')');
    await sleep(300);
    ok(V1.p.cash === cash0 && !(H1.p.stats || {}).relic, 'nothing was charged and no stone appeared');
  }

  section('W9: help from the street is given only as the server allows');
  {
    let q = await V1.send({ t: 'donate', k: 'ask' });
    ok(!q.ok, 'a Destroyer is not given money (' + q.why + ')');
    q = await H1.send({ t: 'donate', k: 'ask' });
    ok(!q.ok || H1.p.cash + 0 < 300, 'a Hero who is not broke is refused (' + (q.why || 'broke') + ')');
  }

  section('accounts (Supabase sign-in) and saved progress');
  const U1 = '0b6a1c2e-1111-4a5b-9c8d-0123456789ab';
  const vexId = V1.me,
    vexCash = V1.p.cash,
    vexWon = V1.p.stats.won;
  await V1.close();
  V1.jwt = await accessToken(U1);
  await V1.connect();
  ok(V1.account === true && V1.me === vexId, "signing in in the same browser turns the guest's player into the account's player");
  const phone = new Client('Vex', 'v');
  phone.jwt = await accessToken(U1);
  await V1.close();
  await phone.connect();
  ok(phone.me === vexId && phone.p.cash === vexCash, 'the same account on another device is the same player, with the same credits');
  const forger = new Client('Mallory', 'h');
  forger.jwt = (await accessToken(U1)).replace(/\.[^.]+$/, '.' + b64u('not a signature'));
  await forger.connect().catch(() => {});
  ok(forger.closedWith === 4401 && !forger.me, 'a token with a bad signature is refused (4401)');
  const expired = new Client('Late', 'h');
  expired.jwt = await accessToken(U1, { exp: Math.floor(Date.now() / 1000) - 600 });
  await expired.connect().catch(() => {});
  ok(expired.closedWith === 4401, 'an expired token is refused (4401)');
  if (CF) {
    // everyone leaves: the worker saves the city and the account's progress to Supabase
    await Promise.all([phone, V2, H1, H2].map((c) => c.close()));
    await sleep(2500);
    const rows = await (await fetch(MOCK + '/_rows/player_progress')).json();
    const row = rows.find((r) => r.user_id === U1);
    ok(row && row.cash === vexCash && row.stats.won === vexWon, `the account's progress is saved to Supabase (cash ${row && row.cash}, won ${row && row.stats.won})`);
    ok(rows.length === 1, 'only accounts are saved as progress (guests are not)');
    // a brand-new city (the saved city is gone): the account starts from its saved progress
    await stopServer();
    await fetch(MOCK + '/_rows/citywar_state', { method: 'DELETE' });
    await startServer();
    const again = new Client('Vex', 'v');
    again.jwt = await accessToken(U1);
    await again.connect();
    ok(again.p.cash === vexCash && again.p.stats.won === vexWon, 'in a new city the account gets its credits and stats back from Supabase');
    await again.close();
  } else await Promise.all([phone, V2, H1, H2].map((c) => c.close()));
  await stopServer();
}
main()
  .catch((e) => {
    failed++;
    console.log('  FAIL ' + (e && e.stack));
  })
  .finally(() => {
    if (srv && srv.exitCode === null) CF ? process.kill(-srv.pid, 'SIGKILL') : srv.kill('SIGKILL');
    if (mock) mock.kill();
    // CITYWAR_KEEP=1 keeps the server's files (city state, war.json) to look at or to start a server from
    if (process.env.CITYWAR_KEEP) console.log('kept the server data in ' + DIR);
    else rmSync(DIR, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
