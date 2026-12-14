// The admin dashboard's statistics endpoint: GET /admin/api/statistics, handled by server/citywar-server.ts on
// Node and cloudflare/worker.ts on Cloudflare. Both hosts build one handler with this module so the endpoint has
// exactly one implementation.
//
// The request must carry the administrator's Supabase access token (Authorization: Bearer …). The token is
// verified against the project's public signing keys (server/auth.ts — signature, issuer, audience, expiry, role),
// then the account is checked against the admin_users table with the server's secret key, on every request. A
// client-supplied claim is never trusted. The answer is seven aggregate counts from the admin_statistics SQL
// function (one round trip, database-side aggregation) — never individual player records, never the service key.
//
// Loose types on purpose: this file is typechecked with both Node's and Cloudflare's type definitions.
import type { Account } from './hub.ts';

/** The Supabase REST call both hosts already use: path under /rest/v1/, init passed to fetch. */
export type Db = (path: string, init?: any) => Promise<any>;
export type Verify = (jwt: string) => Promise<Account | null>;

/** The seven metrics, in the order the dashboard shows them. */
export const STATS_KEYS = [
  'active_players',
  'all_time_players',
  'all_time_villains',
  'active_villains',
  'all_time_heroes',
  'active_heroes',
  'active_accounts',
] as const;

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

      // the seven counts: one aggregate call, briefly cached so several dashboards or a burst share one query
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
