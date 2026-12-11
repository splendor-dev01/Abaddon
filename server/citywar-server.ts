// ABADDON City War server: the authority for online play.
//
// It runs the same rules as solo play (src/conflict/rules.ts) and is the only thing that decides captures,
// sentences, bribes, escapes, money, incidents and city control. Clients send intents ("I am here", "I hit X",
// "start a robbery here", "bribe the guard"); the server checks them against the rules (speed, range, rate,
// damage caps, state, duplicates) and sends every client its view of the world 10 times a second.
//
// Run:  node --experimental-strip-types server/citywar-server.ts
// Env:  PORT (default 8787), CITYWAR_DATA (state file, default server/data/citywar-state.json),
//       CITYWAR_SENTENCE (seconds, default 240),
//       CITYWAR_TIME_SCALE (testing only: game seconds per real second, default 1; the network test runs at 10)
// The game connects with ?server=ws://host:port (or VITE_CITYWAR_SERVER at build time).
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { Authority, CFG } from '../src/conflict/rules.ts';
import type { Cmd, Side } from '../src/conflict/rules.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const DATA = resolve(process.env.CITYWAR_DATA || resolve(HERE, 'data/citywar-state.json'));
if (process.env.CITYWAR_SENTENCE) CFG.sentence = Math.max(30, Number(process.env.CITYWAR_SENTENCE) || CFG.sentence);

// faction bases: the same points the game uses (src/data/nyc.ts), from the district's street grid
const grid = JSON.parse(readFileSync(resolve(HERE, '../public/data/nyc-midtown.json'), 'utf8')).grid;
const fromUV = (u: number, v: number) => ({ x: u * grid.a[0] + v * grid.b[0], z: -(u * grid.a[1] + v * grid.b[1]) });
const BASES: Record<Side, { x: number; z: number }> = { h: fromUV(-3170, 640), v: fromUV(-1985, 640) };

/* ---------------------------------------------------------------- persistence */
type Saved = { state: any; tokens: Record<string, string>; nextP: number };
let saved: Saved | null = null;
try {
  if (existsSync(DATA)) saved = JSON.parse(readFileSync(DATA, 'utf8'));
} catch (e) {
  console.error('[citywar] could not read', DATA, e);
}
// the game clock: real time, optionally fast-forwarded for automated tests. It never goes back after a restart.
const SCALE = Math.max(1, Number(process.env.CITYWAR_TIME_SCALE) || 1);
const wall0 = Date.now() / 1000;
const t0 = Math.max(wall0, (saved && saved.state && saved.state.now) || 0);
const now = () => t0 + (Date.now() / 1000 - wall0) * SCALE;
const A = new Authority(BASES, saved && saved.state, now());
// nobody is connected yet
for (const p of Object.values(A.s.players)) p.online = false;
const tokens: Record<string, string> = (saved && saved.tokens) || {};
let nextP = (saved && saved.nextP) || 1;
function save() {
  try {
    mkdirSync(dirname(DATA), { recursive: true });
    const tmp = DATA + '.tmp';
    writeFileSync(tmp, JSON.stringify({ state: A.save(), tokens, nextP }));
    renameSync(tmp, DATA); // atomic: a crash never leaves half a file
  } catch (e) {
    console.error('[citywar] save failed', e);
  }
}

/* ---------------------------------------------------------------- connections */
type Client = { ws: WebSocket; id: string; chatAt: number };
const clients = new Set<Client>();
const COMMANDS = new Set(['pos', 'start', 'hit', 'arrest', 'bribe', 'dig', 'distract', 'join', 'leave']);

const http = createServer((req, res) => {
  // a small status page for operators and health checks
  res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
  const c = A.s.city;
  res.end(
    JSON.stringify({
      game: 'ABADDON City War',
      city: c.name,
      control: c.control,
      status: c.status,
      online: [...clients].length,
      incidents: Object.values(A.s.incidents).filter((i: any) => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(i.st)).length,
    }),
  );
});
const wss = new WebSocketServer({ server: http, maxPayload: 4096 });

wss.on('connection', (ws) => {
  let cl: Client | null = null;
  let msgs = 0,
    win = Date.now() / 1000;
  ws.on('message', (raw) => {
    // flood guard: about 60 messages a second is far above what the game sends (10 position reports + actions)
    const t = Date.now() / 1000; // real time, also under CITYWAR_TIME_SCALE
    if (t - win > 1) {
      win = t;
      msgs = 0;
    }
    if (++msgs > 60) return;
    let d: any;
    try {
      d = JSON.parse(String(raw));
    } catch (e) {
      return;
    }
    if (!d || typeof d !== 'object') return;
    if (d.t === 'hello') {
      if (cl) return;
      const token = String(d.token || '');
      if (!/^[0-9a-f]{16,64}$/i.test(token)) return ws.close(1008, 'bad token');
      let id = tokens[token];
      if (!id) id = tokens[token] = 'p' + nextP++;
      // one connection per player: a new tab takes over from the old one
      for (const o of clients) if (o.id === id) o.ws.close(4000, 'replaced');
      const side: Side = d.side === 'v' ? 'v' : 'h';
      let r = A.cmd(id, { t: 'join', name: String(d.name || 'Player'), side });
      if (!r.ok && !A.s.players[id]) r = A.cmd(id, { t: 'join', name: String(d.name || 'Player'), side: side === 'h' ? 'v' : 'h' });
      const p = A.s.players[id];
      if (!p) return ws.close(1013, r.why || 'cannot join');
      p.lastN = -1; // the client starts counting its commands again
      cl = { ws, id, chatAt: 0 };
      clients.add(cl);
      ws.send(JSON.stringify({ t: 'welcome', id, side: p.side, why: r.ok ? '' : r.why }));
      ws.send(JSON.stringify({ t: 'state', v: A.view(id) }));
      console.log(`[citywar] ${p.name} (${id}) joined as ${p.side}, ${p.st}`);
      return;
    }
    if (!cl) return;
    if (d.t === 'cmd' && d.c && typeof d.c === 'object' && COMMANDS.has(d.c.t)) {
      const c = d.c as Cmd;
      // clients cannot register bots or act for anyone else
      if (c.t === 'join') delete (c as any).bot;
      const r = A.cmd(cl.id, c);
      if (typeof c.n === 'number') ws.send(JSON.stringify({ t: 'res', n: c.n, r }));
      return;
    }
    if (d.t === 'chat') {
      if (t - cl.chatAt < 1.5) return;
      cl.chatAt = t;
      const p = A.s.players[cl.id];
      const text = String(d.text || '')
        .replace(/[\u0000-\u001f<>]/g, '')
        .trim()
        .slice(0, 140);
      if (!text || !p) return;
      const ch = d.ch === 'crew' ? 'crew' : 'world';
      const m = JSON.stringify({ t: 'chat', ch, from: p.name, side: p.side, text });
      for (const o of clients) if (ch === 'world' || A.s.players[o.id]?.side === p.side) o.ws.send(m);
    }
  });
  ws.on('close', () => {
    if (!cl) return;
    clients.delete(cl);
    // still connected in another tab?
    if ([...clients].some((o) => o.id === cl!.id)) return;
    A.cmd(cl.id, { t: 'leave' });
    console.log(`[citywar] ${cl.id} left`);
  });
});

/* ---------------------------------------------------------------- loop */
setInterval(() => {
  A.tick(now());
  for (const c of clients) if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify({ t: 'state', v: A.view(c.id) }));
}, 100);
setInterval(() => {
  // the world changes every tick (timers, officers): save every 2 s and on shutdown
  save();
}, 2000);
for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, () => {
    save();
    process.exit(0);
  });

http.listen(PORT, () => console.log(`[citywar] ABADDON City War server on ws://localhost:${PORT}  state: ${DATA}`));
