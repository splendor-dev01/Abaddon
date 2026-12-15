// ABADDON on Cloudflare (Worker "abaddon-api"): serves the built game (static assets: free and unlimited) and runs
// the City War authority in one Durable Object. The authority is the same code as the Node server (server/hub.ts on
// top of src/conflict/rules.ts); the city and players' progress are saved to Supabase Postgres
// (supabase/migrations), nowhere else.
//
//   /                the game (dist/)
//   /ws              WebSocket: online City War (the game built with VITE_CITYWAR_SERVER=same-origin connects here)
//   /status          status JSON (city control, players online, the global war, whether saving works)
//   /war             the global war: faction totals since the war began and the latest history (public, read-only)
//   /config          public settings the game needs for sign-in (Supabase URL and publishable key; both public)
//   /admin           the private admin dashboard page (dist/admin.html; the statistics themselves need a
//                    signed-in administrator account that has a row in the admin_users table)
//   /admin/api/statistics   the seven player statistics as JSON (verified Supabase token + admin check, no CORS)
//   /health          liveness (kept from the first abaddon-api Worker)
//   /supabase-check  can the Worker reach Supabase Auth (kept from the first abaddon-api Worker)
//
// Variables (wrangler.jsonc, public): SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY.
// Secret (Cloudflare dashboard or `wrangler secret put`, never in the repository): SUPABASE_SERVICE_KEY, the project's
// secret key (sb_secret_...). Without it the game still runs online, but nothing is saved.
import { DurableObject } from 'cloudflare:workers';
import { Hub, basesFromGrid } from '../server/hub.ts';
import type { Saved, Progress } from '../server/hub.ts';
import type { HistoryRow, WarTotals } from '../server/war.ts';
import { makeVerifier } from '../server/auth.ts';
import { makeSupabaseDb, makeStatisticsHandler, makeTrackHandler, makePlayReporter, makePerfHandler } from '../server/admin.ts';
import { makePresenceSync } from '../server/presence.ts';
import { makeWalls } from '../src/conflict/walls.ts';
import { CFG } from '../src/conflict/rules.ts';
// Faction bases and building footprints, bundled into the Worker so the server's walls always match the code that
// enforces them, and so the server works even where the game files are not deployed (see the fallback below).
import MD from '../public/data/nyc-midtown.json';

export interface Env {
  CITY: DurableObjectNamespace<CityWar>;
  /** the built game (dist/); absent if the Worker was deployed without its static files */
  ASSETS?: Fetcher;
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SERVICE_KEY?: string;
  CITYWAR_SENTENCE?: string;
  /** testing only (tests/citywar-server.test.mjs): game seconds per real second */
  CITYWAR_TIME_SCALE?: string;
  CITYWAR_MAX_PLAYERS?: string;
  /** admin dashboard: seconds a presence heartbeat stays valid (default 120) */
  PRESENCE_TIMEOUT?: string;
  /** admin dashboard: seconds between presence heartbeats (default 15) */
  PRESENCE_INTERVAL?: string;
  /** admin dashboard: ms one statistics answer may be reused (default 5000) */
  ADMIN_CACHE_MS?: string;
}

/** Client error reports (src/net/report.ts): logged with console.log so they show in Workers Logs; nothing is
 * stored. Size-capped and rate-limited per client address within this isolate. */
const RL = new Map<string, { n: number; t: number }>();
async function report(req: Request): Promise<Response> {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  const ip = req.headers.get('cf-connecting-ip') || 'x', now = Date.now();
  let r = RL.get(ip);
  if (!r || now - r.t > 60_000) RL.set(ip, (r = { n: 0, t: now }));
  if (++r.n > 5) return new Response(null, { status: 429 });
  if (RL.size > 5000) RL.clear();
  const text = (await req.text()).slice(0, 4000);
  let d: any;
  try { d = JSON.parse(text); } catch { return new Response(null, { status: 400 }); }
  const s = (v: unknown, n: number) => String(v ?? '').slice(0, n);
  console.log(JSON.stringify({ kind: 'client-error', msg: s(d.msg, 300), src: s(d.src, 200), stack: s(d.stack, 1500), ua: s(req.headers.get('user-agent'), 200), v: s(d.v, 40) }));
  return new Response(null, { status: 204 });
}

const JSONH = { 'content-type': 'application/json', 'cache-control': 'no-store' };
const num = (v: string | undefined, d: number, min = 0) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min ? n : d;
};

/* ---------------------------------------------------------------- admin dashboard */
// GET /admin/api/statistics: the seven metrics, for a signed-in administrator only. The handler is built once per
// Supabase configuration so its short aggregate cache survives between requests (the isolate lives as long as it
// is active); the administrator check itself runs on every request (server/admin.ts).
const verifiers = new Map<string, ReturnType<typeof makeVerifier>>();
let statsKey = '';
let statsHandler: ReturnType<typeof makeStatisticsHandler> | null = null;
function statistics(env: Env) {
  const k = (env.SUPABASE_URL || '') + '|' + (env.SUPABASE_SERVICE_KEY || '');
  if (k !== statsKey || !statsHandler) {
    statsKey = k;
    const url = env.SUPABASE_URL || '';
    let verify = url ? verifiers.get(url) : undefined;
    if (url && !verify) verifiers.set(url, (verify = makeVerifier(url)));
    statsHandler = makeStatisticsHandler({
      db: url && env.SUPABASE_SERVICE_KEY ? makeSupabaseDb(url, env.SUPABASE_SERVICE_KEY) : null,
      verify: verify || null,
      presenceTimeout: num(env.PRESENCE_TIMEOUT, 120, 10),
      cacheMs: num(env.ADMIN_CACHE_MS, 5000),
      log: (s) => console.log('[abaddon] ' + s),
    });
  }
  return statsHandler;
}

// POST /api/track: the traffic beacon from the game page (one device id per browser, posted the moment the
// page opens — splash screen included). Built once per Supabase configuration, like the statistics handler.
let trackKey = '';
let trackHandler: ReturnType<typeof makeTrackHandler> | null = null;
function track(env: Env) {
  const k = (env.SUPABASE_URL || '') + '|' + (env.SUPABASE_SERVICE_KEY || '');
  if (k !== trackKey || !trackHandler) {
    trackKey = k;
    trackHandler = makeTrackHandler({
      db: env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY ? makeSupabaseDb(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY) : null,
      log: (s) => console.log('[abaddon] ' + s),
    });
  }
  return trackHandler;
}

let perfKey = '';
let perfHandler: ReturnType<typeof makePerfHandler> | null = null;
function perf(env: Env) {
  const k = (env.SUPABASE_URL || '') + '|' + (env.SUPABASE_SERVICE_KEY || '');
  if (k !== perfKey || !perfHandler) {
    perfKey = k;
    perfHandler = makePerfHandler({
      db: env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY ? makeSupabaseDb(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY) : null,
      log: (s) => console.log('[abaddon] ' + s),
    });
  }
  return perfHandler;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const path = new URL(req.url).pathname;
    // the traffic beacon: public, rate-limited, accepts nothing but a device id (server/admin.ts)
    if (path === '/api/track') {
      if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'POST only' }), { status: 405, headers: JSONH });
      const body = await req.text().catch(() => '');
      const r = await track(env).handle(body.length > 1024 ? null : body, req.headers.get('cf-connecting-ip') || 'x');
      if (r.status === 204) return new Response(null, { status: 204 });
      return new Response(JSON.stringify(r.body || {}), { status: r.status, headers: JSONH });
    }
    // a minute of frame times from a player's device (server/admin.ts makePerfHandler)
    if (path === '/api/perf') {
      if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'POST only' }), { status: 405, headers: JSONH });
      const body = await req.text().catch(() => '');
      const r = await perf(env).handle(body.length > 1024 ? null : body, req.headers.get('cf-connecting-ip') || 'x');
      if (r.status === 204) return new Response(null, { status: 204 });
      return new Response(JSON.stringify(r.body || {}), { status: r.status, headers: JSONH });
    }
    // the admin dashboard: statistics (JSON, authorized administrators only) and its page (static, from dist/)
    if (path === '/admin/api/statistics') {
      const r = await statistics(env).handle(
        req.headers.get('authorization'),
        req.headers.get('cf-connecting-ip') || 'x',
      );
      return new Response(JSON.stringify(r.body), { status: r.status, headers: JSONH });
    }
    if (path === '/admin') {
      if (env.ASSETS) return env.ASSETS.fetch(new Request(new URL('/admin.html', req.url), req));
      return new Response('the admin dashboard is not built into this Worker', { status: 404 });
    }
    // one city: every player joins the same object
    if (path === '/ws' || path === '/status' || path === '/war') return env.CITY.get(env.CITY.idFromName('city')).fetch(req);
    if (path === '/config')
      return Response.json(
        { supabaseUrl: env.SUPABASE_URL || '', publishableKey: env.SUPABASE_PUBLISHABLE_KEY || '' },
        { headers: { 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*' } },
      );
    if (path === '/report') return report(req);
    if (path === '/health')
      return Response.json({ status: 'online', service: 'ABADDON API', timestamp: new Date().toISOString() });
    if (path === '/supabase-check') {
      try {
        const r = await fetch(`${env.SUPABASE_URL}/auth/v1/health`, {
          headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY || '', accept: 'application/json' },
        });
        return Response.json(
          { worker: 'online', supabase: r.ok ? 'connected' : 'connection_error', supabase_status: r.status },
          { status: r.ok ? 200 : 502 },
        );
      } catch (e) {
        return Response.json(
          { worker: 'online', supabase: 'unreachable', error: 'Connection request failed' },
          { status: 502 },
        );
      }
    }
    if (env.ASSETS) return env.ASSETS.fetch(req);
    // deployed without the game files: answer like the first abaddon-api Worker did
    return Response.json({ service: 'ABADDON API', message: 'Welcome to ABADDON.' }, { status: path === '/' ? 200 : 404 });
  },
} satisfies ExportedHandler<Env>;

const ROW = 'city';
const SAVE_CITY = 10_000; // ms between city saves while anyone is connected (and when the last player leaves)
const SAVE_PROGRESS = 30_000;
const SAVE_WAR = 10_000; // ms between commits of new war points and history (only when something happened) // ms between saves of changed account progress (and when the last player leaves)

export class CityWar extends DurableObject<Env> {
  hub!: Hub;
  /** 'supabase' when loading worked, otherwise why the city is not being saved */
  saving = 'off';
  /** the admin dashboard's presence heartbeat (null when the Worker has no Supabase secret) */
  presence: ReturnType<typeof makePresenceSync> | null = null;
  socks = 0;
  loop: ReturnType<typeof setInterval> | null = null;
  lastCity = 0;
  lastProg = 0;
  lastWar = 0;
  /** 'supabase' once the war totals loaded; points are only committed then (never over a war we could not read) */
  warSaving = 'off';
  busy = false;
  again = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(() => this.load());
  }

  key() {
    return this.env.SUPABASE_SERVICE_KEY || '';
  }
  db(path: string, init: RequestInit = {}) {
    const key = this.key();
    const h: Record<string, string> = { apikey: key, 'content-type': 'application/json', ...(init.headers as any) };
    // legacy keys are JWTs and also go in Authorization; the new sb_secret_ keys go in apikey only
    if (!key.startsWith('sb_')) h.authorization = 'Bearer ' + key;
    return fetch(this.env.SUPABASE_URL!.replace(/\/+$/, '') + '/rest/v1/' + path, { ...init, headers: h });
  }

  async load() {
    if (this.env.CITYWAR_SENTENCE) CFG.sentence = Math.max(30, Number(this.env.CITYWAR_SENTENCE) || CFG.sentence);
    const md: any = MD;
    let saved: Saved | null = null;
    if (!this.env.SUPABASE_URL || !this.key()) this.saving = 'off: SUPABASE_URL / SUPABASE_SERVICE_KEY not set';
    else {
      try {
        const r = await this.db(`citywar_state?id=eq.${ROW}&select=data`);
        if (!r.ok) throw new Error(`Supabase answered ${r.status}`);
        const rows: any[] = await r.json();
        saved = rows[0] ? rows[0].data : null;
        this.saving = 'supabase';
      } catch (e) {
        // never start an empty city over a saved one: run, but do not save, until loading works again
        this.saving = 'off: could not load from Supabase (' + String((e as Error).message || e) + ')';
        console.error('[citywar]', this.saving);
      }
    }
    let war: { totals?: Partial<WarTotals>; history?: HistoryRow[] } | undefined;
    if (this.saving === 'supabase') {
      try {
        const [a, b] = await Promise.all([
          this.db('world_war?id=eq.world&select=*'),
          this.db('world_history?select=at,kind,side,title,detail,district,points&order=at.desc&limit=30'),
        ]);
        if (!a.ok || !b.ok) throw new Error(`Supabase answered ${a.status}/${b.status}`);
        const w = ((await a.json()) as any[])[0];
        war = { totals: w ? rowTotals(w) : {}, history: (await b.json()) as HistoryRow[] };
        this.warSaving = 'supabase';
      } catch (e) {
        this.warSaving = 'off: could not load the war (' + String((e as Error).message || e) + ')';
        console.error('[citywar]', this.warSaving);
      }
    }
    const url = this.env.SUPABASE_URL || '';
    const verify = url ? makeVerifier(url) : undefined;
    // presence heartbeats for the admin dashboard: only with a working Supabase connection (the same condition
    // as saving). The instance id is the Durable Object's own id, so it stays stable across restarts and this
    // object's rows replace themselves instead of piling up.
    this.presence =
      url && this.key()
        ? makePresenceSync({
            db: (p, i) => this.db(p, i),
            instance: ('cf:' + this.ctx.id.toString()).slice(0, 64),
            intervalS: num(this.env.PRESENCE_INTERVAL, 15, 1),
            log: (s) => console.log('[citywar] ' + s),
          })
        : null;
    // "this device actually played" for the dashboard's player counter — same Supabase condition as presence
    const play = url && this.key() ? makePlayReporter({ db: (p, i) => this.db(p, i), log: (s) => console.log('[citywar] ' + s) }) : null;
    this.hub = new Hub(basesFromGrid(md.grid), saved, {
      scale: Number(this.env.CITYWAR_TIME_SCALE) || 1,
      maxPlayers: Number(this.env.CITYWAR_MAX_PLAYERS) || undefined,
      walls: makeWalls(md),
      verify,
      loadProgress: this.saving === 'supabase' ? (sub) => this.loadProgress(sub) : undefined,
      war,
      onClientsChange: this.presence ? () => this.presence!.changed(this.hub) : undefined,
      onPlayed: play || undefined,
    });
    console.log(`[citywar] started; ${saved ? 'loaded the saved city' : 'new city'}; saving: ${this.saving}`);
  }

  async loadProgress(sub: string) {
    const r = await this.db(`player_progress?user_id=eq.${encodeURIComponent(sub)}&select=cash,stats`);
    if (!r.ok) throw new Error('progress ' + r.status);
    const rows: any[] = await r.json();
    return rows[0] || null;
  }

  async save(force = false) {
    if (this.saving !== 'supabase') return;
    if (this.busy) return void (this.again = true); // save again when this one is done
    this.busy = true;
    const t = Date.now();
    try {
      // progress first: cleanup only removes players whose progress is saved
      if (force || t - this.lastProg >= SAVE_PROGRESS) {
        this.lastProg = t;
        const rows: Progress[] = this.hub.progress();
        if (rows.length) {
          const r = await this.db('player_progress?on_conflict=user_id', {
            method: 'POST',
            headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
            body: JSON.stringify(rows.map((x) => ({ ...x, updated_at: new Date().toISOString() }))),
          });
          if (r.ok) this.hub.markSaved(rows);
          else console.error('[citywar] progress save failed', r.status, (await r.text()).slice(0, 200));
        }
      }
      if (this.warSaving === 'supabase' && this.hub.war.dirty && (force || t - this.lastWar >= SAVE_WAR)) {
        this.lastWar = t;
        const p = this.hub.war.pending();
        const d = p.delta;
        const r = await this.db('rpc/war_commit', {
          method: 'POST',
          body: JSON.stringify({
            d: { h: d.h, v: d.v, ops_h: d.ops.h, ops_v: d.ops.v, arrests: d.arrests, escapes: d.escapes, flips_h: d.flips.h, flips_v: d.flips.v },
            rows: p.rows,
          }),
        });
        if (r.ok) this.hub.war.committed(p, rowTotals(await r.json()));
        else console.error('[citywar] war commit failed', r.status, (await r.text()).slice(0, 200));
      }
      if ((force || t - this.lastCity >= SAVE_CITY) && this.hub.dirty) {
        this.lastCity = t;
        const r = await this.db('citywar_state?on_conflict=id', {
          method: 'POST',
          headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ id: ROW, data: this.hub.snapshot(), updated_at: new Date().toISOString() }),
        });
        if (!r.ok) console.error('[citywar] city save failed', r.status, (await r.text()).slice(0, 200));
      }
    } catch (e) {
      console.error('[citywar] save failed', e);
    } finally {
      this.busy = false;
      if (this.again) {
        this.again = false;
        await this.save(true);
      }
    }
  }

  async fetch(req: Request): Promise<Response> {
    if (new URL(req.url).pathname === '/war')
      return new Response(JSON.stringify({ war: this.hub.war.summary(), history: this.hub.war.history }), {
        headers: { ...JSONH, 'access-control-allow-origin': '*' },
      });
    if (new URL(req.url).pathname === '/status') {
      const s = JSON.parse(this.hub.status());
      s.saving = this.saving;
      s.warSaving = this.warSaving;
      return new Response(JSON.stringify(s), { headers: { ...JSONH, 'access-control-allow-origin': '*' } });
    }
    if (req.headers.get('upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
    const pair = new WebSocketPair();
    const [client, ws] = [pair[0], pair[1]];
    ws.accept();
    this.socks++;
    const conn = this.hub.connect({
      send: (d) => ws.send(d),
      close: (code, why) => {
        try {
          ws.close(code, why);
        } catch (e) {}
      },
      isOpen: () => ws.readyState === 1,
    });
    let gone = false;
    const end = () => {
      if (gone) return;
      gone = true;
      conn.close();
      this.socks--;
      if (this.socks <= 0) this.stop();
    };
    ws.addEventListener('message', (e) => {
      if (typeof e.data === 'string') conn.message(e.data);
    });
    ws.addEventListener('close', end);
    ws.addEventListener('error', end);
    this.start();
    return new Response(null, { status: 101, webSocket: client });
  }

  start() {
    if (this.loop) return;
    // the world only runs while someone is connected; with nobody online the object can sleep (no duration used)
    this.loop = setInterval(() => {
      this.hub.tick();
      const t = Date.now();
      if (t - this.lastCity >= SAVE_CITY || t - this.lastProg >= SAVE_PROGRESS || (this.hub.war.dirty && t - this.lastWar >= SAVE_WAR))
        this.ctx.waitUntil(this.save());
    }, 100);
    // the admin dashboard's presence heartbeat; joins and drops schedule their own refresh through the hub
    this.presence && this.presence.start(this.hub);
  }
  stop() {
    if (this.loop) clearInterval(this.loop);
    this.loop = null;
    this.socks = 0;
    this.ctx.waitUntil(this.save(true));
    // nobody is connected: push the (empty) current set once so no row of this object outlives its players —
    // a row written by a player who joined during this stop keeps its row instead of being wiped
    if (this.presence) this.ctx.waitUntil(this.presence.stop(this.hub));
  }
}

/** A world_war row (or war_commit's answer) as the ledger's totals. */
function rowTotals(w: any): Partial<WarTotals> | null {
  if (!w || typeof w !== 'object') return null;
  const n = (x: any) => Number(x) || 0;
  return {
    h: n(w.h),
    v: n(w.v),
    ops: { h: n(w.ops_h), v: n(w.ops_v) },
    arrests: n(w.arrests),
    escapes: n(w.escapes),
    flips: { h: n(w.flips_h), v: n(w.flips_v) },
  };
}
