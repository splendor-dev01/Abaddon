// ABADDON City War server: the authority for online play.
//
// It runs the same rules as solo play (src/conflict/rules.ts) and is the only thing that decides captures,
// sentences, bribes, escapes, money, incidents and city control. Clients send intents ("I am here", "I hit X",
// "start a robbery here", "bribe the guard"); the server checks them against the rules (speed, range, rate,
// damage caps, state, duplicates) and sends every client its view of the world 10 times a second.
//
// Run:  node --experimental-strip-types server/citywar-server.ts
// Env:  PORT (default 8787), SUPABASE_URL (optional: accept signed-in players of that project), SUPABASE_SERVICE_KEY
//       (optional with SUPABASE_URL: run the admin dashboard — the /admin page, GET /admin/api/statistics, and the
//       presence heartbeats behind the active-player counts; see docs/ADMIN_DASHBOARD.md), CITYWAR_DATA (state file, default server/data/citywar-state.json),
//       CITYWAR_WAR (the global war: totals and history, default server/data/war.json; kept apart from the city so a
//       new or lost city never resets it), CITYWAR_SENTENCE (seconds, default 240), PRESENCE_TIMEOUT (seconds a
//       presence heartbeat stays valid, default 120), PRESENCE_INTERVAL (seconds between heartbeats, default 15),
//       ADMIN_CACHE_MS (how long one statistics answer may be reused, default 5000),
//       CITYWAR_TIME_SCALE (testing only: game seconds per real second, default 1; the network test runs at 10)
//       CITYWAR_STATIC (folder of the built game, default dist/ when it exists): the server then also serves the
//       game, and pages it serves connect back to it on their own (same origin), so one URL is the online game.
// The game connects with ?server=ws://host:port (or VITE_CITYWAR_SERVER at build time), or on its own when this
// server serves it. The status JSON is at /status (and at / when no game folder is served); the admin dashboard is
// at /admin (built from admin.html).
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, statSync, createReadStream } from 'node:fs';
import { hostname } from 'node:os';
import { dirname, resolve, extname, sep } from 'node:path';
import { createGzip } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { CFG } from '../src/conflict/rules.ts';
import { Hub, basesFromGrid, MAX_MESSAGE } from './hub.ts';
import type { Saved } from './hub.ts';
import { makeVerifier } from './auth.ts';
import { makeSupabaseDb, makeStatisticsHandler, makeTrackHandler, makePlayReporter } from './admin.ts';
import { makePresenceSync } from './presence.ts';
import { makeWalls } from '../src/conflict/walls.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const DATA = resolve(process.env.CITYWAR_DATA || resolve(HERE, 'data/citywar-state.json'));
const WARF = resolve(process.env.CITYWAR_WAR || resolve(dirname(DATA), 'war.json'));
if (process.env.CITYWAR_SENTENCE) CFG.sentence = Math.max(30, Number(process.env.CITYWAR_SENTENCE) || CFG.sentence);

// faction bases: the same points the game uses (src/data/nyc.ts), from the district's street grid
const MD = JSON.parse(readFileSync(resolve(HERE, '../public/data/nyc-midtown.json'), 'utf8'));
const BASES = basesFromGrid(MD.grid);

/* ---------------------------------------------------------------- persistence */
let saved: Saved | null = null;
try {
  if (existsSync(DATA)) saved = JSON.parse(readFileSync(DATA, 'utf8'));
} catch (e) {
  console.error('[citywar] could not read', DATA, e);
}
let warSaved: any = null;
try {
  if (existsSync(WARF)) warSaved = JSON.parse(readFileSync(WARF, 'utf8'));
} catch (e) {
  // never start the war from zero over a file that exists but cannot be read: stop instead
  console.error('[citywar] could not read', WARF, e);
  process.exit(1);
}
// the rules, tokens, handshake, limits and state messages live in the hub (shared with cloudflare/worker.ts)
// SUPABASE_URL (optional): accept players signed in with that Supabase project (their tokens are checked with its
// public keys); without it everyone plays as a guest
// SUPABASE_URL + SUPABASE_SERVICE_KEY: also run the admin dashboard's presence heartbeats and statistics endpoint
// (docs/ADMIN_DASHBOARD.md)
const SB_URL = process.env.SUPABASE_URL || '';
const SB_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const num = (v: string | undefined, d: number, min = 0) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min ? n : d;
};
/** How long a presence heartbeat stays valid (seconds); the same value is passed to admin_statistics(). */
const PRESENCE_TIMEOUT = num(process.env.PRESENCE_TIMEOUT, 120, 10);
const db = SB_URL && SB_KEY ? makeSupabaseDb(SB_URL, SB_KEY) : null;
const presence = db
  ? makePresenceSync({
      db,
      instance: ('node:' + hostname() + ':' + PORT).slice(0, 64),
      intervalS: num(process.env.PRESENCE_INTERVAL, 15, 1),
      log: (s) => console.log('[citywar] ' + s),
    })
  : null;
// one verifier for the game handshake and the statistics endpoint (its signing keys are cached)
const verify = SB_URL ? makeVerifier(SB_URL) : null;
const stats = makeStatisticsHandler({
  db,
  verify,
  presenceTimeout: PRESENCE_TIMEOUT,
  cacheMs: num(process.env.ADMIN_CACHE_MS, 5000),
  log: (s) => console.log('[citywar] ' + s),
});
// the traffic counters: the page-open beacon (POST /api/track) and the server-side "this device played" report
const track = makeTrackHandler({ db, log: (s) => console.log('[citywar] ' + s) });
const play = db ? makePlayReporter({ db, log: (s) => console.log('[citywar] ' + s) }) : null;
const hub = new Hub(BASES, saved, {
  scale: Number(process.env.CITYWAR_TIME_SCALE) || 1,
  maxPlayers: Number(process.env.CITYWAR_MAX_PLAYERS) || undefined,
  walls: makeWalls(MD),
  verify: verify || undefined,
  war: warSaved,
  onClientsChange: presence ? () => presence!.changed(hub) : undefined,
  onPlayed: play || undefined,
});
function write(file: string, data: string) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  writeFileSync(tmp, data);
  renameSync(tmp, file); // atomic: a crash never leaves half a file
}
function save() {
  try {
    write(DATA, JSON.stringify(hub.snapshot()));
  } catch (e) {
    console.error('[citywar] save failed', e);
  }
  // one server writes this file, so its totals are the truth; points only ever add up
  if (hub.war.dirty)
    try {
      const p = hub.war.pending();
      write(WARF, JSON.stringify({ totals: hub.war.t, history: hub.war.history }));
      hub.war.committed(p);
    } catch (e) {
      console.error('[citywar] war save failed', e);
    }
}
const status = () => hub.status();

/* ---------------------------------------------------------------- the built game, same origin */
const STATIC = resolve(process.env.CITYWAR_STATIC || resolve(HERE, '../dist'));
const SERVE = existsSync(resolve(STATIC, 'index.html'));
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ktx2': 'image/ktx2',
  '.hdr': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
};
const ZIP = new Set(['.html', '.js', '.css', '.json', '.gltf', '.svg', '.txt', '.hdr', '.bin']);
// pages served here connect back to this server for online play
const MARK = '<meta name="citywar-server" content="same-origin">';
let indexHtml = '';
function serveFile(req: any, res: any, path: string) {
  let file = resolve(STATIC, '.' + decodeURIComponent(path));
  if (file !== STATIC && !file.startsWith(STATIC + sep)) return false; // no leaving the game folder
  try {
    if (statSync(file).isDirectory()) file = resolve(file, 'index.html');
  } catch (e) {
    return false;
  }
  if (!existsSync(file)) return false;
  const ext = extname(file).toLowerCase();
  const head: Record<string, string> = { 'content-type': MIME[ext] || 'application/octet-stream' };
  // Vite puts a content hash in every built asset name under /assets/, so those never change
  head['cache-control'] = /\/assets\/[^/]*-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/.test(path)
    ? 'public, max-age=31536000, immutable'
    : ext === '.html'
      ? 'no-cache'
      : 'public, max-age=3600';
  const gz = ZIP.has(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  if (gz) {
    head['content-encoding'] = 'gzip';
    head['vary'] = 'accept-encoding';
  }
  if (file.endsWith(sep + 'index.html') && file === resolve(STATIC, 'index.html')) {
    if (!indexHtml) indexHtml = readFileSync(file, 'utf8').replace('<head>', '<head>' + MARK);
    res.writeHead(200, head);
    if (gz) {
      const z = createGzip();
      z.pipe(res);
      z.end(indexHtml);
    } else res.end(indexHtml);
    return true;
  }
  res.writeHead(200, head);
  if (req.method === 'HEAD') return (res.end(), true);
  const src = createReadStream(file);
  if (gz) src.pipe(createGzip({ level: 6 })).pipe(res);
  else src.pipe(res);
  return true;
}
const http = createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];
  if (path === '/status' || (!SERVE && path === '/')) {
    // a small status page for operators and health checks
    res.writeHead(200, {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'cache-control': 'no-store',
    });
    return res.end(status());
  }
  if (path === '/war') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' });
    return res.end(JSON.stringify({ war: hub.war.summary(), history: hub.war.history }));
  }
  if (path === '/config') {
    // public settings the game and the admin dashboard need for sign-in (Supabase URL and publishable key)
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' });
    return res.end(JSON.stringify({ supabaseUrl: SB_URL, publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || '' }));
  }
  if (path === '/api/track') {
    // the traffic beacon from the game page (one device id per browser, posted the moment the page opens)
    if (req.method !== 'POST') {
      res.writeHead(405, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end('{"error":"POST only"}');
    }
    const ip = req.socket.remoteAddress || 'x';
    let body = '';
    let over = false;
    req.on('data', (c) => {
      if (body.length > 1024) over = true;
      else body += c;
    });
    req.on('end', () => {
      const run = over
        ? Promise.resolve({ status: 413, body: { error: 'too large' } })
        : track.handle(body, ip);
      run
        .then((r) => {
          if (r.status === 204) {
            res.writeHead(204, { 'cache-control': 'no-store' });
            return res.end();
          }
          res.writeHead(r.status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
          res.end(JSON.stringify(r.body || {}));
        })
        .catch(() => {
          res.writeHead(500, { 'content-type': 'application/json', 'cache-control': 'no-store' });
          res.end('{"error":"server error"}');
        });
    });
    return;
  }
  if (path === '/admin/api/statistics') {
    // the admin dashboard's seven metrics: verified Supabase token + admin_users row required (server/admin.ts)
    const ip = req.socket.remoteAddress || 'x';
    stats
      .handle(req.headers.authorization || null, ip)
      .then((r) => {
        res.writeHead(r.status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end(JSON.stringify(r.body));
      })
      .catch(() => {
        res.writeHead(500, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end('{"error":"server error"}');
      });
    return;
  }
  if (path === '/admin' || path === '/admin/') {
    // the dashboard page itself (built from admin.html by `npm run build`)
    if (SERVE && serveFile(req, res, '/admin.html')) return;
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end(SERVE ? 'not found' : 'the admin dashboard is not built: run `npm run build` first');
  }
  if (path === '/favicon.ico') return (res.writeHead(204), res.end());
  if (SERVE && (req.method === 'GET' || req.method === 'HEAD')) {
    if (serveFile(req, res, path)) return;
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('not found');
});
// state messages are compressed (permessage-deflate, built into every browser): the full City War view is ~20 KB of
// JSON ten times a second per player, ~1.5 KB compressed. Uncompressed, 30 players would send ~10 GB an hour.
const wss = new WebSocketServer({
  server: http,
  maxPayload: MAX_MESSAGE,
  perMessageDeflate: { threshold: 256, zlibDeflateOptions: { level: 1 }, concurrencyLimit: 4 },
});

wss.on('connection', (ws) => {
  const conn = hub.connect({
    send: (d) => ws.send(d),
    close: (code, why) => ws.close(code, why),
    isOpen: () => ws.readyState === WebSocket.OPEN,
  });
  ws.on('message', (raw) => conn.message(String(raw)));
  ws.on('close', () => conn.close());
});

/* ---------------------------------------------------------------- loop */
setInterval(() => hub.tick(), 100);
setInterval(() => {
  // the world changes every tick (timers, officers): save every 2 s and on shutdown
  save();
}, 2000);
// the admin dashboard's presence heartbeat (joins/leaves already schedule a refresh through onClientsChange)
presence && presence.start(hub);
for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, () => {
    save();
    // leave no presence rows behind: the process is going away, so none of its players are active any more
    (presence ? presence.stop(null) : Promise.resolve(true))
      .catch(() => false)
      .finally(() => process.exit(0));
  });

http.listen(PORT, () =>
  console.log(
    `[citywar] ABADDON City War server on ws://localhost:${PORT}  state: ${DATA}` +
      (SERVE ? `  game: http://localhost:${PORT}/ (from ${STATIC})` : '  (no built game folder: status JSON at /)'),
  ),
);
