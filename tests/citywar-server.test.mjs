// Network test for the City War server: real WebSocket clients against server/citywar-server.ts.
// It plays the core loop with scripted players (two Destroyers, two Heroes) and checks that the server decides:
// incidents, police, hits, arrests, prison, bribe, escape failure, serving a sentence, a Destroyer victory, two
// concurrent incidents, a disconnect/reconnect and a server restart that keep the world.
// Run: npm run test:server   (the server runs fast-forwarded, CITYWAR_TIME_SCALE=10, so the test takes a few minutes)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import WebSocket from 'ws';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8800 + Math.floor(Math.random() * 100);
const DIR = mkdtempSync(join(tmpdir(), 'cwtest-'));
const DATA = join(DIR, 'state.json');
const URL = `ws://localhost:${PORT}`;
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

/* ---------------------------------------------------------------- server */
let srv = null;
function startServer() {
  return new Promise((res, rej) => {
    srv = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', 'server/citywar-server.ts'], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(PORT), CITYWAR_DATA: DATA, CITYWAR_TIME_SCALE: '10' },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    srv.stdout.on('data', (d) => {
      if (String(d).includes('City War server on')) res();
    });
    srv.on('exit', (c) => c && rej(new Error('server exited ' + c)));
  });
}
function stopServer() {
  return new Promise((res) => {
    srv.once('exit', () => res());
    srv.kill('SIGTERM');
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
  }
  connect() {
    return new Promise((res, rej) => {
      this.ws = new WebSocket(URL);
      this.ws.on('open', () => this.ws.send(JSON.stringify({ t: 'hello', token: this.token, name: this.name, side: this.side })));
      this.ws.on('error', rej);
      this.ws.on('message', (m) => {
        const d = JSON.parse(String(m));
        if (d.t === 'welcome') {
          this.me = d.id;
          this.n = 0;
        } else if (d.t === 'state') {
          this.v = d.v;
          if (this.me && d.v.players[this.me] && !this.ready) {
            this.ready = true;
            res();
          }
        } else if (d.t === 'res') {
          const w = this.wait.get(d.n);
          this.wait.delete(d.n);
          if (w) w(d.r);
        } else if (d.t === 'chat') this.chats.push(d);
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
    let cx = prison ? this.p.px : this.p.x,
      cz = prison ? this.p.pz : this.p.z;
    for (let i = 0; i < 3000; i++) {
      const st = this.p.st;
      if (prison ? st !== 'IMPRISONED' : st !== 'ACTIVE') return { ok: false, why: 'state ' + st };
      const d = Math.hypot(x - cx, z - cz);
      if (d < 0.4) return { ok: true };
      const k = Math.min(1, step / d);
      const nx = cx + (x - cx) * k,
        nz = cz + (z - cz) * k;
      const r = await this.send({ t: 'pos', x: nx, z: nz });
      if (r.ok) {
        cx = nx;
        cz = nz;
      } else if (r.why !== 'rejected') return r;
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
    const r = await h.send({ t: 'hit', to: v.me, dmg: 30 });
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

  section('incident 1: bodega robbery, Heroes respond and capture both Destroyers');
  await Promise.all([V1.walk(SITE.bodega44.x, SITE.bodega44.z), V2.walk(SITE.bodega44.x + 3, SITE.bodega44.z)]);
  r = await V1.send({ t: 'start', site: 'bodega44' });
  ok(r.ok, 'Destroyer starts a robbery at the bodega');
  r = await V2.send({ t: 'start', site: 'bodega44' });
  ok(r.ok, 'a second Destroyer joins the operation');
  await sleep(300);
  const inc1 = Object.values(H1.v.incidents).find((i) => i.site === 'bodega44' && !i.ended);
  ok(inc1 && inc1.by.length === 2, 'the server lists the incident with both Destroyers');
  ok(await until(() => H1.v.incidents[inc1.id].called > 0, 15000, '911 call'), 'a civilian calls 911');
  ok(await until(() => Object.values(H1.v.officers).some((o) => o.inc === inc1.id), 15000, 'officers'), 'police are dispatched');
  await Promise.all([H1.walk(SITE.bodega44.x + 5, SITE.bodega44.z), H2.walk(SITE.bodega44.x + 6, SITE.bodega44.z)]);
  const [b1, b2] = await Promise.all([capture(H1, V1), capture(H2, V2)]);
  ok(V1.p.st === 'IMPRISONED' && V2.p.st === 'IMPRISONED', 'both Destroyers end up in prison');
  console.log(`       (arrested by: ${b1 ? 'Nova' : 'police'}, ${b2 ? 'Iris' : 'police'})`);
  ok(H1.p.stats.captures + H2.p.stats.captures + 0 >= (b1 ? 1 : 0) + (b2 ? 1 : 0), 'hero captures are counted by the server');
  ok(await until(() => H1.v.incidents[inc1.id].winner === 'h', 20000, 'hero win'), 'Heroes win incident 1: ' + H1.v.incidents[inc1.id].reason);
  const control1 = H1.v.city.control;
  ok(H1.v.city.totals.heroWins === 1 && H1.v.city.history.length === 1, 'the city records the Hero victory');
  ok(V1.p.sentenceEnd > V1.v.now, 'Destroyer has a sentence: ' + Math.round(V1.p.sentenceEnd - V1.v.now) + ' s left');

  section('disconnect and reconnect');
  const sent1 = V1.p.sentenceEnd,
    id1 = V1.me;
  await V1.close();
  await sleep(400);
  ok(H1.v.players[id1].online === false && H1.v.players[id1].st === 'IMPRISONED', 'a disconnected prisoner stays in prison on the server');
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
    ok(await until(() => V1.p.st === 'ACTIVE' && V1.p.wanted, 3000, 'escape'), 'escaped through the back door, now wanted');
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
  await Promise.all([V1.walk(SITE.bodega44.x, SITE.bodega44.z), V2.walk(SITE.gems47.x, SITE.gems47.z)]);
  r = await V1.send({ t: 'start', site: 'bodega44' });
  ok(r.ok, 'Vex starts a second bodega robbery');
  r = await V2.send({ t: 'start', site: 'gems47' });
  ok(r.ok, 'Rook starts a gem theft at the same time');
  const live = () => Object.values(H1.v.incidents).filter((i) => !i.ended);
  ok(await until(() => live().length === 2, 3000, 'two incidents'), 'two incidents run at once');
  const inc2 = live().find((i) => i.site === 'bodega44'),
    inc3 = live().find((i) => i.site === 'gems47');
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

  await Promise.all([V1, V2, H1, H2].map((c) => c.close()));
  await stopServer();
}
main()
  .catch((e) => {
    failed++;
    console.log('  FAIL ' + (e && e.stack));
  })
  .finally(() => {
    if (srv && srv.exitCode === null) srv.kill('SIGKILL');
    rmSync(DIR, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
