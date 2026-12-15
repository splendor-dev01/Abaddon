# ABADDON Admin Dashboard

A private, production administration page that shows exactly eight player statistics, live, for use in public
announcements and launch updates. It is not part of the game: no game art, no charts, no player records — eight
numbers, refreshed automatically, readable only by explicitly authorized administrator accounts.

- **Page:** `/admin` (built from `admin.html` + `src/admin/`)
- **Endpoint:** `GET /admin/api/statistics` (server/admin.ts, served by both hosts)
- **Database:** `supabase/migrations/20261214120000_admin_dashboard.sql`
- **Tests:** `npm run test:admin` (report: `docs/testing/ABADDON_ADMIN_DASHBOARD_TEST_REPORT.md`)

## The eight statistics

| Card | Key | Definition (authoritative source) |
|---|---|---|
| Active Players | `active_players` | Unique players with a server-confirmed session in the last 120 s (`player_presence` heartbeats). Guests included. |
| All-Time Players | `all_time_players` | Every **device that actually played** — completed the hello handshake into the game world (`game_visits.played_at`, marked by the game server). Guests and signed-in players alike; accounts-created is *not* part of this number (metric definition, 14 Dec 2026). One row per device, so reloads and reconnects never add a count. |
| All-Time Villains | `all_time_villains` | Registered accounts whose current authoritative faction is `v` (`player_progress.side`). |
| Active Villains | `active_villains` | The same active players whose current in-game side is `v` (the authority's side at the last heartbeat). |
| All-Time Heroes | `all_time_heroes` | Registered accounts whose current authoritative faction is `h` (`player_progress.side`). |
| Active Heroes | `active_heroes` | The same active players whose current in-game side is `h`. |
| Active Accounts | `active_accounts` | Accounts eligible to access the game right now: created, not soft-deleted (`deleted_at`), not banned (`banned_until`), not an unconverted anonymous sign-in, and either email-confirmed or never asked to confirm (autoconfirm-style signups), and not a pending invitation. Every column is guarded by existence. Account status, **not** an online count. |
| All-Time Traffic | `all_time_traffic` | Every **device that opened the game** — any page of it, even just the splash screen (`game_visits` rows, one per device; the page posts a beacon the moment it loads). Reloads, repeats and closing back out never add a count. |

Response shape (aggregate counts only — never player records):

```json
{
  "active_players": 0,
  "all_time_players": 0,
  "all_time_villains": 0,
  "active_villains": 0,
  "all_time_heroes": 0,
  "active_heroes": 0,
  "active_accounts": 0,
  "all_time_traffic": 0,
  "updated_at": "2026-12-14T15:04:05.123+00:00"
}
```

### Rules the definitions follow

- **Two populations: devices and accounts.** Traffic and All-Time Players count **devices** (one row per device
  in `game_visits`); the faction cards, Active Accounts and Active Players' account side count **accounts**.
  The two populations are deliberately separate — an account that has never opened the game exists in the
  account numbers only, a guest device that played exists in the device numbers only.
- **Traffic = opened.** The game page (`index.html` and `street.html`) posts one beacon per page open, as
  early as the first inline script — a visitor who only ever sees the splash screen is still traffic. The
  beacon carries a device id the page keeps in `localStorage` (`abaddon.device`), so reloads and repeat visits
  from the same browser never add a count. This half is client-reported, like any web analytics: a beacon can
  be blocked, but nothing else in the pipeline can invent a visitor.
- **Players = actually played, confirmed by the server.** The same device id travels with the WebSocket hello;
  only after the game server accepts the handshake does it report the device as having played
  (`server/hub.ts` `onPlayed` → SQL `game_visit_play`). A page cannot claim it played. `played_at` is set once
  and never moves; the account link (`user_id`) fills in if the player signs in from that device. Signed-in
  players count as players like anyone else — accounts-created is **not** subtracted from All-Time Players
  (the user's metric definition, 14 Dec 2026).
- **Unique active players.** The active cards count stable ids: the server's player id for guests,
  `user_id` for accounts, deduplicated by `coalesce(user_id, instance || ':' || player_id)` in SQL. WebSocket
  connections, reconnects, second tabs and multiple devices never add a count; one account online under two
  instances counts once (the freshest heartbeat's side wins).
- **Guest rule.** Guests (browser-token players without an account) are counted in the three *active* cards and
  in both *device* cards (traffic and players) — they are real players and real visitors — and are **never**
  counted in the *faction* or *active accounts* cards. A guest heartbeat row carries `user_id = null`. When a
  guest's browser later signs in, the server converts the same player to the account (existing hub behaviour),
  so the player is not counted twice.
- **Active = server-confirmed.** The game server (the authority that verifies every sign-in and sees every
  disconnect) pushes a heartbeat for its connected players every `PRESENCE_INTERVAL` seconds (default 15) and
  immediately after joins/leaves. A row older than `PRESENCE_TIMEOUT` seconds (default **120**) stops counting, so
  crashed servers, lost sockets and abandoned sessions age out. Nothing client-supplied can keep a player active.
- **Faction attribution: current assignment everywhere.** Active counts use the side the authority has for the
  player at the heartbeat moment; all-time counts use `player_progress.side`, which the server writes from that
  same in-game side (at most `SAVE_PROGRESS` = 30 s behind on Cloudflare). A supported faction switch therefore
  moves the player between active cards on the next heartbeat and between all-time cards on the next progress
  save. Accounts that have never entered the city have no faction row and are counted in **neither** faction —
  never guessed into one.
- **Account status.** Supabase Auth has no separate "disabled" flag: bans (`banned_until`) and soft deletion
  (`deleted_at`) are its only status columns, and the SQL guards both by column existence. Hard-deleted accounts
  leave `auth.users` entirely (and cascade out of `player_progress`), so they leave every count. An account that
  was asked to confirm its email but has not (`confirmation_sent_at` set, `email_confirmed_at` null) cannot sign
  in, so it does **not** count in `active_accounts`. Unconverted anonymous sign-ins are excluded from
  `active_accounts` and from the faction counts (they are guests by another name; ABADDON's browser guests
  never reach `auth.users` at all, so the live project's `auth.users` is only real accounts).

### Invariants

- `active_players = active_heroes + active_villains` — always: every heartbeat row carries exactly one side, and
  shared keys (one account on two instances) are reduced to their single freshest side before counting.
- `all_time_players ≤ all_time_traffic` — always: a player is a device that opened the game first; both are
  counts over the same one-row-per-device table (`played_at` implies the row exists).
- `active_players ≤ all_time_players` — holds as long as clients send their device id with the hello (the game
  page always does: both numbers are written by the same handshake). The edge — a hand-built client that
  connects without a device — is documented in the limitations; it cannot arise from the shipped game.
- `all_time_heroes + all_time_villains ≤ all_time_players` — holds: entering the city is playing, so every
  account with a faction row has a device that completed the handshake. (Both sides of this inequality were
  re-based on 14 Dec 2026: factions are accounts, players are devices; the relationship survives because the
  action that creates a faction row is itself a play.)
- **Removed:** `active_accounts ≤ all_time_players` no longer applies — Active Accounts counts *accounts in
  good standing* (which may never have opened the game) while All-Time Players counts *devices that played*.
  These are different populations by the user's definition; the honest bound is
  `active_accounts ≤ accounts ever created`, which is internal to the account side.
- `active_heroes ≤ all_time_heroes` and `active_villains ≤ all_time_villains` — guaranteed for the registered
  population. Because active cards include guests (guest rule above) and all-time faction cards are
  registered-only, a session full of guest Heroes can make `active_heroes` exceed `all_time_heroes`. This is a
  definitional consequence of counting everyone actually playing as "active", not a data error; the test report
  shows the relationship verified for registered players and documents the edge.

## Architecture

```
index.html / street.html                POST /api/track                 Supabase (service key only)
  inline beacon on open (splash counts)   rate-limited, device id only     rpc game_visit_open()
admin.html / src/admin/main.ts          GET /admin/api/statistics          rpc admin_statistics()
  sign-in (Supabase Auth, publishable key)  1. verify the Bearer JWT (JWKS)      -> 8 counts, one round trip
  poll every 20 s, keep last values      2. check admin_users, every request    player_presence heartbeats
  stale banner on failures               3. rpc admin_statistics (5 s cache)   rpc presence_sync()
  hello carries the device id ─────────> 4. onPlayed: rpc game_visit_play      game_visits (traffic/players)
```

- **Presence pipeline** (`server/presence.ts`): the hub reports connects/disconnects through
  `onClientsChange`; the host debounces that into a `presence_sync()` call (replace this instance's rows in one
  transaction) plus a regular heartbeat interval. Instance ids: `node:<hostname>:<port>` on Node,
  `cf:<durable-object-id>` on Cloudflare (stable across restarts, so rows replace themselves). Several instances
  each keep their own rows; the statistics aggregate all of them — never one game session's count.
- **Traffic pipeline** (`server/admin.ts` `makeTrackHandler` + `makePlayReporter`): the page posts one beacon
  when it opens (`game_visit_open` — traffic), and the hub reports the same device after an accepted hello
  (`game_visit_play` — players). Both hosts serve `POST /api/track` with the same handler; both write through
  the service key only. One row per device (`game_visits`, primary key) makes every count idempotent.
- **One implementation, two hosts**: `server/admin.ts` is used by `server/citywar-server.ts` (Node) and by
  `cloudflare/worker.ts` (the Worker route, before the Durable Object — statistics come from the database, not
  from one object's memory).
- The Durable Object only runs while players are connected; when it stops, it pushes its current (empty) set. If
  a process dies without that, its rows simply age out after the presence timeout.

## Security model

- The page is static and holds **no secrets** — only the Supabase URL and publishable key, which the server
  already hands out at `/config` (public by design).
- Every statistics request must carry a Supabase access token. The server verifies it itself (signature,
  issuer, audience, expiry, role, UUID subject — `server/auth.ts`), then checks the `admin_users` table with the
  **secret key on every request**. A client-provided `isAdmin` claim is never read. Tokens that fail are 401;
  signed-in non-administrators are 403.
- `admin_users` and `player_presence` have Row Level Security enabled with **no policies**: the anon key and
  signed-in players can read and write nothing. Only the service key reaches them, and only through
  `presence_sync()` / `admin_statistics()` (EXECUTE revoked from public/anon/authenticated, granted to
  `service_role`).
- The endpoint returns eight fields of aggregate numbers. No player ids, names, emails or rows ever leave it.
- `POST /api/track` (the traffic beacon) is the only public writer in the system: it accepts nothing but a
  well-formed device id (16–40 chars of `[A-Za-z0-9_-]`, validated in the SQL function itself), is
  rate-limited per address (60/minute, 429 beyond), returns 204 with no body, and can only ever create or
  refresh one row per device — never read anything back. The `game_visits` table has RLS on with no policies;
  only the service key reaches it, through `game_visit_open()` / `game_visit_play()` (EXECUTE revoked from
  public/anon/authenticated).
- The service key lives only in the server's environment (Cloudflare secret / shell env) — never in the
  repository, the page, or a build artifact. Responses are `cache-control: no-store`, the endpoint sends no CORS
  headers (same-origin page only), and a per-address rate limit (120 requests/minute, 429 beyond) keeps an
  unauthorized caller from hammering the database.

## Setting it up

### 1. Apply the migrations

Run `supabase/migrations/20261214120000_admin_dashboard.sql` and then
`supabase/migrations/20261214140000_game_traffic.sql` on the project (SQL Editor, or `supabase db push`).
Both are safe to re-run; together they create the tables, the four functions and the eight-metric
`admin_statistics()`.

### 2. Authorize your administrator account

Create/sign in to the account in the game first, then (SQL Editor):

```sql
insert into public.admin_users (user_id)
select id from auth.users where email = 'you@example.com'
on conflict do nothing;
```

Revoke the same way with `delete from public.admin_users where user_id = (select id from auth.users where email = '…');`
There is deliberately no self-service grant: administrators are appointed in the database, one row at a time.

> **If you create accounts by inserting into `auth.users` yourself** (instead of through the Auth API or the
> dashboard), set `confirmation_token`, `email_change`, `email_change_token_new`, `email_change_token_current`,
> `recovery_token`, `phone_change`, `phone_change_token` and `reauthentication_token` to `''` — never NULL.
> GoTrue scans them into non-nullable strings and every sign-in then fails with `500 Database error querying
> schema` before the password is even checked ([supabase/auth#1940](https://github.com/supabase/auth/issues/1940)).
> Also write `auth.identities` with `provider_id = user_id`. The live project's administrator account was
> repaired this way on 14 Dec 2026; the fix is idempotent (`coalesce(col, '')`).

### 3. Give the server its environment

| Variable | Where | What |
|---|---|---|
| `SUPABASE_URL` | Worker variable / shell | `https://<ref>.supabase.co` (already set for sign-in) |
| `SUPABASE_SERVICE_KEY` | Worker **secret** / shell | the secret key (`sb_secret_…`) — enables presence + statistics |
| `SUPABASE_PUBLISHABLE_KEY` | Worker variable / shell | already public; the page uses it to sign in |
| `PRESENCE_TIMEOUT` | optional, both | seconds a heartbeat stays valid (default **120**) |
| `PRESENCE_INTERVAL` | optional, both | seconds between heartbeats (default **15**) |
| `ADMIN_CACHE_MS` | optional, both | ms one statistics answer may be reused (default **5000**) |

Without `SUPABASE_SERVICE_KEY` the game runs exactly as before; `/admin` still loads but reports that statistics
are not configured, and no presence rows are written.

### 4. Open the dashboard

- **Cloudflare (recommended, from `docs/CITY_WAR.md`):** `https://<worker>.workers.dev/admin` — the Worker serves
  `dist/admin.html` and handles `/admin/api/statistics`.
- **Node:** after `npm run build`, `http://localhost:8787/admin` (the server also answers `/config` now, like the
  Worker, so sign-in works on both hosts).
- **Development:** `npm run dev` serves the page at `http://localhost:5173/admin.html`; it proxies
  `/admin/api` to `http://localhost:8787`, so run `npm run citywar-server` alongside it with
  `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` and (optionally) `SUPABASE_PUBLISHABLE_KEY` in the environment or
  `.env.local`.

Deploying the dashboard is just merging to `main`: Cloudflare Builds runs `npm run build:cloudflare` and deploys
the page, the route and the server together.

## Automatic updates and failure behaviour

- All eight cards refresh every **20 seconds** (and immediately when the tab becomes visible again) without a
  page reload; a small **Refresh** button forces one. Polling pauses while the tab is hidden.
- The header shows the last successful update time (from the server's `updated_at`).
- A failed request (network error, 5xx, database down) **keeps the last real numbers on screen**, shows a
  discreet banner — "Connection problem — showing data from …" — and retries on the normal cadence. Values are
  never replaced with zeroes; before the first successful load the cards show "—", not 0.
- A 401 (expired session) refreshes the session once automatically; a 403 (access revoked) returns to the
  sign-in form with the server's reason.

## Performance

- One SQL function computes all eight metrics with database-side aggregation — no player records are ever
  fetched into the server or the browser. One round trip per refresh (plus one primary-key lookup for the
  admin check).
- Indexes: `player_presence (last_seen)` (the timeout filter), `player_progress (side)` (faction counts) and a
  partial index on `game_visits (played_at)`. `admin_users` is a primary key; `player_presence` is a composite
  primary key `(instance_id, player_id)`; `game_visits` is keyed by device id, so every traffic/play write is a
  single-row upsert.
- A 5-second aggregate cache (`ADMIN_CACHE_MS`) shares one computation between simultaneous dashboards and
  request bursts; administrator permission is still re-checked on every request.
- Presence costs one small upsert per instance per `PRESENCE_INTERVAL`, and one immediately after a join or
  leave (debounced to one per second). Traffic costs one beacon per page open and one upsert per handshake —
  both idempotent per device. No background jobs, no paid services — only the existing Cloudflare Worker
  and Supabase project.

## Limitations (honest)

- **The two populations are not comparable card to card.** Active Players counts *connections right now*,
  All-Time Players counts *devices that ever played*, All-Time Traffic counts *devices that ever opened*,
  Active Accounts counts *accounts in good standing*, the faction cards count *accounts' current faction*.
  Cross-card subtraction only works within one population (see the invariants for the pairs that do hold).
- **Counting is per device, not per person.** One browser profile = one device: a person on two phones counts
  twice (as they should, by the device rule), several people on one shared browser count once, clearing site
  storage creates a fresh device, and in-app browsers (Telegram/WhatsApp webviews) are separate devices.
  Nothing identifies a human behind a device — that is deliberate (no tracking, no cookies, no third parties).
- **The open half is client-reported.** The traffic beacon runs in the page: a beacon blocker or a browser
  that dies before the script runs means that visit is not counted. The play half cannot be faked — only the
  game server marks a device as having played, and only after the handshake succeeds.
- **Counting starts at the migration date (14 December 2026).** There is no historical backfill: visits and
  plays that happened before the beacon existed cannot be reconstructed, and no attempt is made to guess them.
- **Faction counts can lag** a supported faction switch by up to one progress save (~30 s on Cloudflare; the
  Node server keeps progress in its state file and does not write `player_progress`).
- **An account that was asked to confirm its email but has not** cannot sign in: it does not count in
  `active_accounts` (not eligible) and never appears in any active count while confirmation blocks sign-in.
  The project switched to autoconfirm (`mailer_autoconfirm = true`) on 14 December 2026, so every account
  created from then on is confirmed at signup and counts immediately; accounts created before the switch stay
  unconfirmed — and therefore not eligible — until they confirm or reset their password.
- If the game were split across several independent *deployments* with colliding player ids, guests key on
  `instance + player id` (correct), but two deployments' guests are different players by definition; accounts
  still deduplicate globally by user id.
- Presence is written only by hosts that have the service key; a server started without it contributes no active
  counts (documented in its startup log context: `/admin` reports "not configured").
