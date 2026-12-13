// Test helper, not Supabase: a stand-in for the Supabase calls the City War server makes, so tests run offline.
//   GET  /rest/v1/<table>?<col>=eq.<value>&select=a,b        rows matching one column
//   POST /rest/v1/<table>?on_conflict=<col>                  upsert one row or an array (Prefer: resolution=merge-duplicates)
//   POST /rest/v1/rpc/war_commit                             adds to the global war like the SQL function (never lowers)
//   GET  /auth/v1/.well-known/jwks.json                      the signing keys from the file named by $JWKS_FILE
//   GET  /_rows/<table>                                       (tests only) every row of a table; DELETE empties it
// It checks the key the way the worker sends a new-style secret key (apikey header only) and keeps rows in a JSON
// file so they survive a worker restart. Usage: node tests/mock-supabase.mjs <port> <file>
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const [port, file] = process.argv.slice(2);
const PK = { citywar_state: 'id', player_progress: 'user_id', profiles: 'id', world_war: 'id', world_history: 'id' };
const WAR_COLS = ['h', 'v', 'ops_h', 'ops_v', 'arrests', 'escapes', 'flips_h', 'flips_v'];
let db = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
const save = () => writeFileSync(file, JSON.stringify(db));
createServer((req, res) => {
  const u = new URL(req.url, 'http://local');
  if (u.pathname === '/auth/v1/.well-known/jwks.json') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(
      process.env.JWKS_FILE && existsSync(process.env.JWKS_FILE) ? readFileSync(process.env.JWKS_FILE) : '{"keys":[]}',
    );
  }
  if (u.pathname.startsWith('/_rows/')) {
    if (req.method === 'DELETE') return ((db[u.pathname.slice(7)] = {}), save(), res.writeHead(204), res.end());
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(Object.values(db[u.pathname.slice(7)] || {})));
  }
  if (u.pathname === '/rest/v1/rpc/war_commit' && req.method === 'POST') {
    if (!String(req.headers.apikey || '').startsWith('sb_secret_') || req.headers.authorization)
      return (res.writeHead(401), res.end('{"message":"Invalid API key"}'));
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      const { d = {}, rows = [] } = JSON.parse(body || '{}');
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
      res.end(JSON.stringify(w));
    });
    return;
  }
  const m = u.pathname.match(/^\/rest\/v1\/(\w+)$/);
  if (!m || !PK[m[1]]) return (res.writeHead(404), res.end('{"message":"no such table"}'));
  if (!String(req.headers.apikey || '').startsWith('sb_secret_') || req.headers.authorization)
    return (res.writeHead(401), res.end('{"message":"Invalid API key"}'));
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
  let body = '';
  req.on('data', (d) => (body += d));
  req.on('end', () => {
    const pk = u.searchParams.get('on_conflict') || PK[m[1]];
    const merge = /merge-duplicates/.test(String(req.headers.prefer));
    const list = [].concat(JSON.parse(body));
    for (const r of list) if (table[r[pk]] && !merge) return (res.writeHead(409), res.end());
    for (const r of list) table[r[pk]] = { ...(table[r[pk]] || {}), ...r };
    save();
    (res.writeHead(201), res.end());
  });
}).listen(Number(port), '127.0.0.1');
