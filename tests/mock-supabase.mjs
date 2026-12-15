// Test helper, not Supabase: a stand-in for the Supabase calls the City War server makes, so tests run offline.
//   GET  /rest/v1/<table>?<col>=eq.<value>&select=a,b        rows matching one column
//   POST /rest/v1/<table>?on_conflict=<col[,col...]>         upsert one row or an array (Prefer: resolution=merge-duplicates)
//   POST /rest/v1/rpc/war_commit                             adds to the global war like the SQL function (never lowers)
//   POST /rest/v1/rpc/presence_sync                          replaces one instance's presence rows (admin dashboard)
//   POST /rest/v1/rpc/game_visit_open                        one row per device that opened the game (traffic)
//   POST /rest/v1/rpc/game_visit_play                        marks a device as having actually played
//   POST /rest/v1/rpc/admin_statistics                       the eight admin metrics, like the SQL function
//   POST /auth/v1/token?grant_type=password|refresh_token    issues an access token (needs $TOKEN_KEY_FILE; the key
//                                                            that serves /auth/v1/.well-known/jwks.json's other half)
//   POST /auth/v1/logout                                    204, always
//   GET  /auth/v1/.well-known/jwks.json                      the signing keys from the file named by $JWKS_FILE
//   GET  /_rows/<table>                                       (tests only) every row of a table; DELETE empties it
// It checks the key the way the worker sends a new-style secret key (apikey header only) and keeps rows in a JSON
// file so they survive a worker restart. Usage: node tests/mock-supabase.mjs <port> <file>
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const [port, file] = process.argv.slice(2);
const PK = {
  citywar_state: 'id',
  player_progress: 'user_id',
  profiles: 'id',
  world_war: 'id',
  world_history: 'id',
  // admin dashboard
  auth_users: 'id',
  admin_users: 'user_id',
  player_presence: 'instance_id,player_id',
  game_visits: 'device_id',
};
const WAR_COLS = ['h', 'v', 'ops_h', 'ops_v', 'arrests', 'escapes', 'flips_h', 'flips_v'];
let db = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
const save = () => writeFileSync(file, JSON.stringify(db));
const b64u = (x) => Buffer.from(x).toString('base64url');
const secretOk = (req) => String(req.headers.apikey || '').startsWith('sb_secret_') && !req.headers.authorization;
const readBody = (req) =>
  new Promise((res) => {
    let b = '';
    req.on('data', (d) => (b += d));
    req.on('end', () => res(b));
  });
// the token endpoint signs with the private half of the JWKS the server verifies against
const TOKEN_KEY_FILE = process.env.TOKEN_KEY_FILE;
let tokenKey = null;
async function loadTokenKey() {
  if (tokenKey) return tokenKey;
  if (!TOKEN_KEY_FILE || !existsSync(TOKEN_KEY_FILE)) return null;
  tokenKey = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(readFileSync(TOKEN_KEY_FILE, 'utf8')),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  return tokenKey;
}
async function signToken(sub, email) {
  const k = await loadTokenKey();
  if (!k) return null;
  const h = b64u(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: 'test1' }));
  const t = Math.floor(Date.now() / 1000);
  const p = b64u(
    JSON.stringify({ iss: 'http://127.0.0.1:' + port + '/auth/v1', aud: 'authenticated', role: 'authenticated', sub, email, exp: t + 3600, iat: t }),
  );
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, new TextEncoder().encode(h + '.' + p));
  return h + '.' + p + '.' + b64u(new Uint8Array(sig));
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* The eight metrics, mirrored from public.admin_statistics (supabase/migrations/20261214140000_game_traffic.sql).
   auth_users stands in for auth.users; game_visits is the device table (opened = traffic, played = players);
   counts and the presence timeout behave the same way. */
function adminStatistics(presenceSeconds) {
  const timeout = Math.min(3600, Math.max(10, Number(presenceSeconds) || 120)) * 1000;
  const users = Object.values(db.auth_users || {});
  const progress = Object.values(db.player_progress || {});
  const cutoff = Date.now() - timeout;
  const fresh = Object.values(db.player_presence || {}).filter((r) => Date.parse(r.last_seen) > cutoff);
  const key = (r) => (r.user_id ? String(r.user_id) : r.instance_id + ':' + r.player_id);
  const one = new Map();
  for (const r of fresh) {
    // like `distinct on (k) … order by k, last_seen desc, side`: the freshest row decides a shared key's side
    const k = key(r);
    const prev = one.get(k);
    if (!prev || String(r.last_seen) > String(prev.last_seen) || (r.last_seen === prev.last_seen && r.side < prev.side))
      one.set(k, r);
  }
  const rows = [...one.values()];
  // mirrors the SQL's column-guarded rules: registered = not an unconverted anonymous sign-in; eligible =
  // created, not deleted, not banned, not anonymous, and confirmed or never asked to confirm
  const registered = (u) => !u.is_anonymous;
  const eligible = (u) =>
    registered(u) &&
    !u.deleted_at &&
    (!u.banned_until || Date.parse(u.banned_until) <= Date.now()) &&
    (!!u.email_confirmed_at || (!u.confirmation_sent_at && !u.invited_at));
  const anonIds = new Set(users.filter((u) => !registered(u)).map((u) => u.id));
  const factioned = progress.filter((p) => !anonIds.has(p.user_id));
  // the two device numbers: every device that opened the game (traffic) and every device that played
  const visits = Object.values(db.game_visits || {});
  return {
    active_players: rows.length,
    all_time_players: visits.filter((v) => v.played_at).length,
    all_time_villains: factioned.filter((p) => p.side === 'v').length,
    active_villains: rows.filter((r) => r.side === 'v').length,
    all_time_heroes: factioned.filter((p) => p.side === 'h').length,
    active_heroes: rows.filter((r) => r.side === 'h').length,
    active_accounts: users.filter(eligible).length,
    all_time_traffic: visits.length,
    updated_at: new Date().toISOString(),
  };
}

const handler = async (req, res) => {
  // like a real Supabase project: the auth endpoints are cross-origin from the dashboard (CORS + preflight)
  res.setHeader('access-control-allow-origin', '*');
  if (req.method === 'OPTIONS') {
    res.setHeader('access-control-allow-headers', 'authorization, apikey, content-type, accept');
    res.setHeader('access-control-allow-methods', 'GET, POST, DELETE, OPTIONS');
    res.writeHead(204);
    return res.end();
  }
  const u = new URL(req.url, 'http://local');
  if (u.pathname === '/auth/v1/.well-known/jwks.json') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(
      process.env.JWKS_FILE && existsSync(process.env.JWKS_FILE) ? readFileSync(process.env.JWKS_FILE) : '{"keys":[]}',
    );
  }
  if (u.pathname === '/auth/v1/token') {
    // sign-in for the admin dashboard's page, like GoTrue's password/refresh grants
    const body = JSON.parse((await readBody(req)) || '{}');
    const grant = u.searchParams.get('grant_type') || '';
    let sub = '';
    if (grant === 'password') {
      const user = Object.values(db.auth_users || {}).find((x) => x.email === body.email);
      if (!user || !body.password || user.password !== body.password) {
        res.writeHead(400, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ msg: 'Invalid login credentials' }));
      }
      // like GoTrue with "Confirm email" on: an account that was asked to confirm but has not cannot sign in
      if (user.confirmation_sent_at && !user.email_confirmed_at) {
        res.writeHead(400, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ msg: 'Email not confirmed' }));
      }
      sub = user.id;
    } else if (grant === 'refresh_token') {
      const m = /^rt:(.+)$/.exec(String(body.refresh_token || ''));
      const user = m && Object.values(db.auth_users || {}).find((x) => x.id === m[1]);
      if (!user) {
        res.writeHead(400, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ msg: 'Invalid refresh token' }));
      }
      sub = user.id;
    } else {
      res.writeHead(400, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ msg: 'unsupported grant' }));
    }
    const access_token = await signToken(sub, body.email);
    if (!access_token) return (res.writeHead(501, { 'content-type': 'application/json' }), res.end('{"msg":"no token key"}'));
    const user = db.auth_users[sub];
    const t = Math.floor(Date.now() / 1000);
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(
      JSON.stringify({
        access_token,
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: t + 3600,
        refresh_token: 'rt:' + sub,
        user: { id: sub, email: user && user.email },
      }),
    );
  }
  if (u.pathname === '/auth/v1/logout') {
    res.writeHead(204);
    return res.end();
  }
  if (u.pathname.startsWith('/_rows/')) {
    if (req.method === 'DELETE') return ((db[u.pathname.slice(7)] = {}), save(), res.writeHead(204), res.end());
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(Object.values(db[u.pathname.slice(7)] || {})));
  }
  if (u.pathname === '/rest/v1/rpc/war_commit' && req.method === 'POST') {
    if (!secretOk(req)) return (res.writeHead(401), res.end('{"message":"Invalid API key"}'));
    const { d = {}, rows = [] } = JSON.parse((await readBody(req)) || '{}');
    for (const k of WAR_COLS) if ((d[k] || 0) < 0) return (res.writeHead(400), res.end('{"message":"bad war delta"}'));
    const w = ((db.world_war ||= {}).world ||= { id: 'world', ...Object.fromEntries(WAR_COLS.map((k) => [k, 0])) });
    for (const k of WAR_COLS) w[k] += Number(d[k]) || 0;
    const h = (db.world_history ||= {});
    for (const r of rows) {
      const id = Object.keys(h).length + 1;
      h[id] = { id, ...r };
    }
    save();
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(w));
  }
  if (u.pathname === '/rest/v1/rpc/presence_sync' && req.method === 'POST') {
    if (!secretOk(req)) return (res.writeHead(401), res.end('{"message":"Invalid API key"}'));
    const { p_instance, p_rows } = JSON.parse((await readBody(req)) || '{}');
    if (typeof p_instance !== 'string' || !p_instance || p_instance.length > 64 || !Array.isArray(p_rows) || p_rows.length > 5000)
      return (res.writeHead(400), res.end('{"message":"bad presence"}'));
    const table = (db.player_presence ||= {});
    for (const k of Object.keys(table)) if (table[k].instance_id === p_instance) delete table[k];
    const now = new Date().toISOString();
    for (const r of p_rows) {
      const pid = String((r && r.player_id) || '').slice(0, 40);
      const side = r && r.side;
      if (!/^[A-Za-z0-9_-]+$/.test(pid) || (side !== 'h' && side !== 'v')) continue;
      let uid = null;
      if (r.user_id && UUID.test(String(r.user_id)) && db.auth_users && db.auth_users[String(r.user_id)])
        uid = String(r.user_id);
      table[p_instance + '|' + pid] = { instance_id: p_instance, player_id: pid, user_id: uid, side, last_seen: now };
    }
    save();
    res.writeHead(204);
    return res.end();
  }
  // the traffic pipeline: a page open (public beacon, rate-limited host-side) and the server's own "played"
  if (u.pathname === '/rest/v1/rpc/game_visit_open' && req.method === 'POST') {
    if (!secretOk(req)) return (res.writeHead(401), res.end('{"message":"Invalid API key"}'));
    const { p_device } = JSON.parse((await readBody(req)) || '{}');
    if (typeof p_device !== 'string' || !/^[A-Za-z0-9_-]{16,40}$/.test(p_device))
      return (res.writeHead(400), res.end('{"message":"bad device id"}'));
    const table = (db.game_visits ||= {});
    const now = new Date().toISOString();
    if (table[p_device]) table[p_device].last_seen = now;
    else table[p_device] = { device_id: p_device, opened_at: now, last_seen: now, played_at: null, user_id: null };
    save();
    res.writeHead(204);
    return res.end();
  }
  if (u.pathname === '/rest/v1/rpc/game_visit_play' && req.method === 'POST') {
    if (!secretOk(req)) return (res.writeHead(401), res.end('{"message":"Invalid API key"}'));
    const { p_device, p_user } = JSON.parse((await readBody(req)) || '{}');
    if (typeof p_device !== 'string' || !/^[A-Za-z0-9_-]{16,40}$/.test(p_device))
      return (res.writeHead(400), res.end('{"message":"bad device id"}'));
    const table = (db.game_visits ||= {});
    const now = new Date().toISOString();
    const row = table[p_device] || { device_id: p_device, opened_at: now, last_seen: now, played_at: null, user_id: null };
    if (!row.played_at) row.played_at = now; // first play wins, like coalesce(played_at, now())
    const uid = p_user && UUID.test(String(p_user)) && db.auth_users && db.auth_users[String(p_user)] ? String(p_user) : null;
    if (uid && !row.user_id) row.user_id = uid; // first account link wins
    row.last_seen = now;
    table[p_device] = row;
    save();
    res.writeHead(204);
    return res.end();
  }
  if (u.pathname === '/rest/v1/rpc/admin_statistics' && req.method === 'POST') {
    if (!secretOk(req)) return (res.writeHead(401), res.end('{"message":"Invalid API key"}'));
    const body = JSON.parse((await readBody(req)) || '{}');
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(adminStatistics(body.p_presence_seconds)));
  }
  const m = u.pathname.match(/^\/rest\/v1\/(\w+)$/);
  if (!m || !PK[m[1]]) return (res.writeHead(404), res.end('{"message":"no such table"}'));
  if (!secretOk(req)) return (res.writeHead(401), res.end('{"message":"Invalid API key"}'));
  const table = (db[m[1]] ||= {});
  if (req.method === 'GET') {
    let rows = Object.values(table);
    for (const [k, v] of u.searchParams)
      if (k !== 'select' && v.startsWith('eq.')) rows = rows.filter((r) => String(r[k]) === v.slice(3));
    if (/\.desc$/.test(u.searchParams.get('order') || '')) rows.reverse(); // rows are kept oldest first
    if (u.searchParams.get('limit')) rows = rows.slice(0, Number(u.searchParams.get('limit')));
    const sel = (u.searchParams.get('select') || '*').split(',');
    if (sel[0] !== '*') rows = rows.map((r) => Object.fromEntries(sel.map((c) => [c, r[c]])));
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(rows));
  }
  const body = JSON.parse((await readBody(req)) || 'null');
  const pks = (u.searchParams.get('on_conflict') || PK[m[1]]).split(',');
  const merge = /merge-duplicates/.test(String(req.headers.prefer));
  const keyOf = (r) => pks.map((k) => r[k]).join('|');
  const list = [].concat(body ?? []);
  for (const r of list) if (table[keyOf(r)] && !merge) return (res.writeHead(409), res.end());
  for (const r of list) table[keyOf(r)] = { ...(table[keyOf(r)] || {}), ...r };
  save();
  res.writeHead(201, { 'content-type': 'application/json' });
  return res.end('[]');
};
createServer((req, res) => {
  handler(req, res).catch(() => {
    // never take the whole stand-in down over one bad request (the tests restart nothing mid-flight)
    try {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end('{"message":"mock error"}');
    } catch (e) {}
  });
}).listen(Number(port), '127.0.0.1');
