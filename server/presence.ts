// Live player presence for the admin dashboard.
//
// The game server is the authority that owns every session: it verifies each sign-in, knows each connection, and
// sees each disconnect. Every PRESENCE_INTERVAL seconds (and shortly after a player joins or leaves) it pushes the
// set of players it currently has to Supabase table player_presence through the presence_sync() function — one
// heartbeat row per connected player, with the side the authority has for them. The statistics endpoint then
// counts only rows fresher than the presence timeout (default 120 s), so:
//   - a reconnect or a second tab keeps one row (rows are keyed by player id; accounts by user id in the query);
//   - a disconnect disappears with the next sync instead of lingering;
//   - a server that crashes or sleeps leaves rows that simply age out after the timeout;
//   - several instances (several workers or Node servers) each write their own rows and the counts aggregate
//     across all of them — never just one game instance.
// Hosts: server/citywar-server.ts (Node) and cloudflare/worker.ts (the Durable Object).
import type { Hub } from './hub.ts';
import type { Db } from './admin.ts';

export type PresenceRow = { player_id: string; user_id: string; side: string };

/** Every unique player connected to this hub right now, with the authoritative side from the game state. */
export function presenceRows(hub: Hub): PresenceRow[] {
  const by = new Map<string, PresenceRow>();
  for (const c of hub.clients) {
    const p = hub.A.s.players[c.id];
    if (!p) continue; // a connection whose player has not joined yet (cannot happen after hello, but never guess)
    by.set(c.id, { player_id: c.id, user_id: c.sub || '', side: p.side });
  }
  return [...by.values()];
}

export function makePresenceSync(o: {
  db: Db;
  /** Stable id of this server instance (host:port on Node, the Durable Object id on Cloudflare), max 64 chars. */
  instance: string;
  /** Seconds between heartbeats while players are connected. Default 15. */
  intervalS?: number;
  /** How long a join/leave waits before refreshing (coalescing a burst of connects). Default 1 s. */
  debounceMs?: number;
  log?: (s: string) => void;
}) {
  const intervalMs = Math.max(1000, Math.round((o.intervalS ?? 15) * 1000));
  const debounceMs = Math.max(100, o.debounceMs ?? 1000);
  let interval: any = null;
  let deb: any = null;

  async function push(rows: PresenceRow[]): Promise<boolean> {
    try {
      const res = await o.db('rpc/presence_sync', {
        method: 'POST',
        body: JSON.stringify({ p_instance: o.instance, p_rows: rows }),
        signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(8000) : undefined,
      });
      if (!res || !res.ok) throw new Error('presence_sync answered ' + (res && res.status));
      return true;
    } catch (e) {
      o.log && o.log('presence sync failed: ' + ((e as Error).message || e));
      return false;
    }
  }

  /** Push this hub's current players now (the heartbeat). */
  function sync(hub: Hub) {
    return push(presenceRows(hub));
  }

  /** A player connected or disconnected: refresh soon instead of waiting for the next interval. */
  function changed(hub: Hub) {
    if (deb) return;
    deb = setTimeout(() => {
      deb = null;
      void sync(hub);
    }, debounceMs);
  }

  /** Start the heartbeat (call once, after the hub exists). */
  function start(hub: Hub) {
    if (interval) return;
    interval = setInterval(() => void sync(hub), intervalMs);
  }

  /**
   * Stop the heartbeat. With a hub, push its current players one last time (a Durable Object stopping while a
   * player just joined keeps that player's row); with null, push an empty set (a Node server shutting down
   * leaves no rows behind — its players are gone the moment the process exits).
   */
  function stop(hub: Hub | null): Promise<boolean> {
    if (interval) clearInterval(interval);
    interval = null;
    if (deb) clearTimeout(deb);
    deb = null;
    return push(hub ? presenceRows(hub) : []);
  }

  return { sync, changed, start, stop };
}
