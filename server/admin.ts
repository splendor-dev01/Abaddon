// The admin dashboard's statistics endpoint: GET /admin/api/statistics, handled by server/citywar-server.ts on
// Node and cloudflare/worker.ts on Cloudflare. Both hosts build one handler with this module so the endpoint has
// exactly one implementation.
//
// The request must carry the administrator's Supabase access token (Authorization: Bearer …). The token is
// verified against the project's public signing keys (server/auth.ts — signature, issuer, audience, expiry, role),
// then the account is checked against the admin_users table with the server's secret key, on every request. A
// client-supplied claim is never trusted. The answer is eight aggregate counts from the admin_statistics SQL
// function (one round trip, database-side aggregation) — never individual player records, never the service key.
// This module also owns the two traffic counters: makeTrackHandler (the public page-open beacon, POST
// /api/track) and makePlayReporter (the game server reporting that a device actually played).
//
// Loose types on purpose: this file is typechecked with both Node's and Cloudflare's type definitions.
import type { Account } from './hub.ts';

/** The Supabase REST call both hosts already use: path under /rest/v1/, init passed to fetch. */
export type Db = (path: string, init?: any) => Promise<any>;
export type Verify = (jwt: string) => Promise<Account | null>;

/** The eight metrics, in the order the dashboard shows them. */
export const STATS_KEYS = [
  'active_players',
  'all_time_players',
  'all_time_villains',
  'active_villains',
  'all_time_heroes',
  'active_heroes',
  'active_accounts',
  'all_time_traffic',
] as const;

/** A device id exactly as the SQL checks it: 16–40 chars of [A-Za-z0-9_-] (see game_visits). */
const DEVICE_RE = /^[A-Za-z0-9_-]{16,40}$/;

/** A Supabase REST helper with the secret key, the same way the Durable Object sends it. */
export function makeSupabaseDb(url: string, key: string): Db {
  const base = url.replace(/\/+$/, '') + '/rest/v1/';
  return (path: string, init: any = {}) => {
    const h: Record<string, string> = { apikey: key, 'content-type': 'application/json', ...(init.headers || {}) };
    // legacy keys are JWTs and also go in Authorization; the new sb_secret_ keys go in apikey only
    if (!key.startsWith('sb_')) h.authorization = 'Bearer ' + key;
    return fetch(base + path, { ...init, headers: h });
  };
}

export type StatsResult = { status: number; body: any };

export function makeStatisticsHandler(o: {
  /** Supabase REST with the secret key; null when the server is not connected to Supabase. */
  db: Db | null;
  /** The project's access-token verifier; null when SUPABASE_URL is not set. */
  verify: Verify | null;
  /** Presence timeout in seconds (the same value the heartbeats are read with). Default 120. */
  presenceTimeout?: number;
  /** How long one computed answer may be reused (a lightweight aggregate cache). Default 5000 ms; 0 disables. */
  cacheMs?: number;
  /** Requests per minute per client address before 429. Default 120. */
  ratePerMin?: number;
  log?: (s: string) => void;
}) {
  const cacheMs = Number.isFinite(o.cacheMs as number) ? Math.max(0, o.cacheMs as number) : 5000;
  const timeout = Math.min(3600, Math.max(10, o.presenceTimeout || 120));
  const rate = o.ratePerMin || 120;
  let cacheAt = 0;
  let cacheBody: any = null;
  const rl = new Map<string, { n: number; t: number }>();
  const now = () => Date.now();
  const fail = (status: number, error: string): StatsResult => ({ status, body: { error } });

  return {
    async handle(auth: string | null | undefined, ip: string): Promise<StatsResult> {
      // cheap per-address rate limit: an unauthorized caller cannot hammer the database
      const t = now();
      let r = rl.get(ip);
      if (!r || t - r.t > 60_000) rl.set(ip, (r = { n: 0, t }));
      if (++r.n > rate) return fail(429, 'Too many requests.');
      if (rl.size > 5000) rl.clear();

      if (!o.db || !o.verify)
        return fail(503, 'Statistics are not configured on this server (SUPABASE_URL / SUPABASE_SERVICE_KEY missing).');

      const m = /^Bearer\s+(.+)$/i.exec(String(auth || '').trim());
      if (!m) return fail(401, 'Sign in required.');
      let acct: Account | null = null;
      try {
        acct = await o.verify(m[1]);
      } catch (e) {
        acct = null;
      }
      if (!acct) return fail(401, 'Your session is invalid or expired.');

      // administrator check, server side, on every request
      let admin = false;
      try {
        const res = await o.db(
          `admin_users?user_id=eq.${encodeURIComponent(acct.sub)}&select=user_id&limit=1`,
        );
        if (!res || !res.ok) throw new Error('admin_users answered ' + (res && res.status));
        const rows = await res.json();
        admin = Array.isArray(rows) && rows.length > 0;
      } catch (e) {
        o.log && o.log('admin check failed: ' + ((e as Error).message || e));
        return fail(503, 'Could not verify administrator access right now.');
      }
      if (!admin) return fail(403, 'This account is not an administrator.');

      // the eight counts: one aggregate call, briefly cached so several dashboards or a burst share one query
      if (cacheBody && t - cacheAt < cacheMs) return { status: 200, body: cacheBody };
      try {
        const res = await o.db('rpc/admin_statistics', {
          method: 'POST',
          body: JSON.stringify({ p_presence_seconds: timeout }),
          signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(8000) : undefined,
        });
        if (!res || !res.ok) throw new Error('admin_statistics answered ' + (res && res.status));
        const raw = await res.json();
        const body: any = {};
        for (const k of STATS_KEYS) {
          const n = Number(raw && raw[k]);
          if (!Number.isFinite(n) || n < 0 || Math.floor(n) !== n) throw new Error('bad value for ' + k);
          body[k] = n;
        }
        body.updated_at = raw && typeof raw.updated_at === 'string' ? raw.updated_at : new Date().toISOString();
        cacheAt = now();
        cacheBody = body;
        return { status: 200, body };
      } catch (e) {
        o.log && o.log('statistics failed: ' + ((e as Error).message || e));
        return fail(503, 'Statistics are temporarily unavailable.');
      }
    },
  };
}

/**
 * The traffic beacon: POST /api/track with {"device_id": …}, sent by the game page the moment it opens —
 * splash screen included — so All-Time Traffic counts every device that ever opened the game. One row per
 * device (the SQL upserts), so reloads never inflate the number. This endpoint is deliberately public and
 * deliberately boring: it accepts nothing but a well-formed device id, is rate-limited per address, and
 * returns 204 with no body. The play half of the pipeline (game_visit_play) is server-reported instead —
 * a page cannot claim it played without actually completing the handshake.
 */
export function makeTrackHandler(o: {
  /** Supabase REST with the secret key; null when the server is not connected to Supabase. */
  db: Db | null;
  /** Beacons per minute per client address before 429. Default 60. */
  ratePerMin?: number;
  log?: (s: string) => void;
}) {
  const rate = o.ratePerMin || 60;
  const rl = new Map<string, { n: number; t: number }>();
  const now = () => Date.now();

  return {
    async handle(body: string | null, ip: string): Promise<{ status: number; body?: any }> {
      const t = now();
      let r = rl.get(ip);
      if (!r || t - r.t > 60_000) rl.set(ip, (r = { n: 0, t }));
      if (++r.n > rate) return { status: 429, body: { error: 'Too many requests.' } };
      if (rl.size > 5000) rl.clear();

      let device = '';
      try {
        const parsed = JSON.parse(String(body || ''));
        device = parsed && typeof parsed.device_id === 'string' ? parsed.device_id : '';
      } catch (e) {
        device = '';
      }
      if (!DEVICE_RE.test(device)) return { status: 400, body: { error: 'bad device id' } };

      if (!o.db) return { status: 503, body: { error: 'Traffic counting is not configured on this server.' } };
      try {
        const res = await o.db('rpc/game_visit_open', {
          method: 'POST',
          body: JSON.stringify({ p_device: device }),
          signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(8000) : undefined,
        });
        if (!res || !res.ok) throw new Error('game_visit_open answered ' + (res && res.status));
        return { status: 204 };
      } catch (e) {
        o.log && o.log('track failed: ' + ((e as Error).message || e));
        return { status: 503, body: { error: 'Traffic counting is temporarily unavailable.' } };
      }
    },
  };
}

/**
 * POST /api/perf: a minute of frame times from a player's device (core/perfmon.ts), for checking the game's real
 * smoothness on real phones and PCs. Public and rate-limited; only numbers, the GPU's name and the random device id are
 * kept (public.perf_add clamps every field; rows older than 30 days are removed).
 */
export function makePerfHandler(o: { db: Db | null; ratePerMin?: number; log?: (s: string) => void }) {
  const rate = o.ratePerMin || 6;
  const rl = new Map<string, { n: number; t: number }>();
  const NUM = ['w', 'h', 'dpr', 'scale', 'secs', 'frames', 'fps', 'p50', 'p95', 'p99', 'hitch', 'stall', 'worst'];
  return {
    async handle(body: string | null, ip: string): Promise<{ status: number; body?: any }> {
      const t = Date.now();
      let r = rl.get(ip);
      if (!r || t - r.t > 60_000) rl.set(ip, (r = { n: 0, t }));
      if (++r.n > rate) return { status: 429, body: { error: 'Too many requests.' } };
      if (rl.size > 5000) rl.clear();
      let p: any = null;
      try {
        p = JSON.parse(String(body || ''));
      } catch (e) {}
      if (!p || typeof p !== 'object' || !DEVICE_RE.test(String(p.device || ''))) return { status: 400, body: { error: 'bad report' } };
      const out: any = { device: p.device, gpu: String(p.gpu || '').slice(0, 120), touch: !!p.touch, q: String(p.q || '').slice(0, 12), build: String(p.build || '').slice(0, 40) };
      for (const k of NUM) {
        const v = Number(p[k]);
        if (!Number.isFinite(v) || v < 0) return { status: 400, body: { error: 'bad ' + k } };
        out[k] = v;
      }
      if (out.secs < 5 || out.frames < 30) return { status: 400, body: { error: 'too short' } };
      if (!o.db) return { status: 503, body: { error: 'Not configured.' } };
      try {
        const res = await o.db('rpc/perf_add', { method: 'POST', body: JSON.stringify({ p: out }) });
        if (!res || !res.ok) throw new Error('perf_add answered ' + (res && res.status));
        return { status: 204 };
      } catch (e) {
        o.log && o.log('perf failed: ' + ((e as Error).message || e));
        return { status: 503, body: { error: 'unavailable' } };
      }
    },
  };
}

/**
 * The server-side half of the traffic pipeline: after the game server accepts a hello that carried a device
 * id, it reports (device, account-or-blank) exactly once per connection. Fire-and-forget — a failed report
 * never touches gameplay; the next reconnect reports again and the SQL upsert is idempotent.
 */
export function makePlayReporter(o: { db: Db; log?: (s: string) => void }) {
  return (device: string, sub: string) => {
    if (!DEVICE_RE.test(device)) return;
    try {
      void o
        .db('rpc/game_visit_play', {
          method: 'POST',
          body: JSON.stringify({ p_device: device, p_user: sub || null }),
          signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(8000) : undefined,
        })
        .then((res) => {
          if (!res || !res.ok) throw new Error('game_visit_play answered ' + (res && res.status));
        })
        .catch((e) => o.log && o.log('play report failed: ' + ((e && e.message) || e)));
    } catch (e) {
      o.log && o.log('play report failed: ' + ((e as Error).message || e));
    }
  };
}
