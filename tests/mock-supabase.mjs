// Test helper, not Supabase: a stand-in for the Supabase calls the City War server makes, so tests run offline.
//   GET  /rest/v1/<table>?<col>=eq.<value>&select=a,b        rows matching one column
//   POST /rest/v1/<table>?on_conflict=<col>                  upsert one row or an array (Prefer: resolution=merge-duplicates)
//   GET  /auth/v1/.well-known/jwks.json                      the signing keys from the file named by $JWKS_FILE
//   GET  /_rows/<table>                                       (tests only) every row of a table; DELETE empties it
// It checks the key the way the worker sends a new-style secret key (apikey header only) and keeps rows in a JSON
// file so they survive a worker restart. Usage: node tests/mock-supabase.mjs <port> <file>
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const [port, file] = process.argv.slice(2);
const PK = { citywar_state: 'id', player_progress: 'user_id', profiles: 'id' };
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
  const m = u.pathname.match(/^\/rest\/v1\/(\w+)$/);
  if (!m || !PK[m[1]]) return (res.writeHead(404), res.end('{"message":"no such table"}'));
  if (!String(req.headers.apikey || '').startsWith('sb_secret_') || req.headers.authorization)
    return (res.writeHead(401), res.end('{"message":"Invalid API key"}'));
  const table = (db[m[1]] ||= {});
  if (req.method === 'GET') {
    let rows = Object.values(table);
    for (const [k, v] of u.searchParams)
      if (k !== 'select' && v.startsWith('eq.')) rows = rows.filter((r) => String(r[k]) === v.slice(3));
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
