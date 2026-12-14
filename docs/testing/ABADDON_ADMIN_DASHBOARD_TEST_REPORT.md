# ABADDON Admin Dashboard — Test Report

**Date:** 14 December 2026
**Build under test:** branch `arena/28f41e9b-abaddon` (dashboard, presence and statistics implementation)
**Command:** `npm run test:admin` (builds the project first, then runs the full suite)
**Result:** **95 passed, 0 failed** — plus 1,064 passing checks from the project's existing suites (see §8).

The suite runs the real stack offline: `tests/mock-supabase.mjs` stands in for Supabase (tables, the two SQL
functions mirrored in-process, GoTrue-compatible sign-in, signing keys), `server/citywar-server.ts` is the real
game server, real WebSocket clients play, and headless Chromium drives the real built dashboard page from
`dist/`. Every displayed number is compared against an **independent recount** of the database rows performed by
the test itself.

Screenshots captured during the run: `docs/testing/admin-screens/`
(`01-signin.png`, `02-dashboard.png`, `03-stale-network.png`, `04-stale-database.png`).

---

## 1. What the dashboard is tested against

| Piece | Implementation |
|---|---|
| Page | `admin.html` + `src/admin/main.ts` (sign-in, 20 s polling, stale handling) |
| Endpoint | `GET /admin/api/statistics` in `server/admin.ts`, served by the Node server and by the Cloudflare Worker |
| Traffic beacon | `POST /api/track` in `server/admin.ts` (`makeTrackHandler`), same route on both hosts; the inline `<head>` beacon in `index.html` / `street.html` |
| SQL | `supabase/migrations/20261214120000_admin_dashboard.sql` — `admin_statistics()` v1, `presence_sync()`, `admin_users`, `player_presence`; `supabase/migrations/20261214140000_game_traffic.sql` — `game_visits`, `game_visit_open()`, `game_visit_play()`, `admin_statistics()` v2 (8 keys) |
| Presence | `server/presence.ts` — heartbeats from the hub's real connected clients (1 s interval in the test, 15 s in production; 120 s validity) |
| Play marking | `server/hub.ts` `onPlayed` → `server/admin.ts` `makePlayReporter` → SQL `game_visit_play()`, fired after an accepted hello that carries a device id |
| Authorization | Supabase access token verified against the project's JWKS, then an `admin_users` row checked with the secret key **on every request** |

## 2. The 20 required scenarios

| # | Scenario | How it was tested | Result |
|---|---|---|---|
| 1 | No registered players | Endpoint on an otherwise empty game (only the administrator's own account exists, nobody online, no device has opened the game) | **PASS** — `active_*` = 0, `all_time_heroes` = 0, `all_time_villains` = 0, `all_time_players` = 0, `all_time_traffic` = 0, `active_accounts` = 1 (the administrator's account must exist to read anything; see §6) |
| 2 | One registered Hero | Seeded one account with `player_progress.side = 'h'` | **PASS** — `all_time_heroes` = 1 |
| 3 | One registered Villain | Seeded one account with `side = 'v'` | **PASS** — `all_time_villains` = 1 |
| 4 | Multiple registered players | Five accounts (2 Heroes, 1 Villain, 1 with no faction, 1 asked-to-confirm but never confirmed) | **PASS** — heroes = 2, villains = 1, the accounts without a faction in neither faction; `all_time_players` stays **0** because accounts-created is no longer that card's basis (device/play-based since 14 Dec 2026) |
| 5 | Multiple simultaneous Heroes | Two real WebSocket players joined as Heroes | **PASS** — `active_heroes` = 2 |
| 6 | Multiple simultaneous Villains | Villain players online at the same time | **PASS** — `active_villains` counts them |
| 7 | Mixture of online and offline players | Three players online plus a seeded row of an offline player (10 min old) | **PASS** — only the online three count; the offline row exists in the table but is excluded by the timeout |
| 8 | A player reconnecting | Same browser token reconnected; also a second tab taking over the first | **PASS** — same player id returned, one heartbeat row, counts unchanged (3 → 3) |
| 9 | A player disconnecting | WebSocket closed, heartbeat interval elapsed | **PASS** — count drops (3 → 2, Villains → 0), and returns on reconnect |
| 10 | A stale presence session | Row with `last_seen` 10 minutes old, deliberately left in the table | **PASS** — not counted; verified the row exists, so the timeout (not absence) excludes it |
| 11 | A player switching factions | The account player reconnected with the opposite side; the authority accepted the switch | **PASS** — active counts moved (Heroes 2→1, Villains 1→2), `active_players` stayed 3, sum preserved |
| 12 | A disabled account | Supabase Auth has no "disabled" flag: its suspension mechanism is `banned_until` — a banned account was seeded; also an account whose confirmation email was sent but never completed | **PASS** — both excluded from `active_accounts` (5 created → 2 eligible); the unconfirmed account's browser sign-in is refused with GoTrue's own "Email not confirmed" |
| 13 | A suspended/banned account | Same as 12, plus a soft-deleted account (`deleted_at`) | **PASS** — both excluded from `active_accounts`; they remain `auth.users` rows but appear in no device metric (traffic/players count opened/played devices, not accounts) |
| 14 | Unauthorized visitor on the dashboard | Browser opened `/admin` with no session | **PASS** — sign-in form only; eight empty "—" slots, no numbers, cards hidden |
| 15 | Unauthorized API call | No token (401), garbage token (401), valid non-admin token (403), and a token-less `fetch` from inside the page (401) | **PASS** |
| 16 | Administrator using the dashboard | Full sign-in through the real auth flow in the browser | **PASS** — eight cards render with live values, sign-out returns to the form, no page errors |
| 17 | Temporary database failure | Supabase stand-in killed mid-session | **PASS** — endpoint answers 503 with an error (never zeroes); the page keeps its numbers, shows the stale banner, recovers by itself when the database returns |
| 18 | Temporary network failure | The page's statistics request aborted by the browser | **PASS** — last real numbers preserved, banner shows "showing data from …", clears on the next success |
| 19 | Multiple game instances | Two real game servers (two processes, two instance ids) with players on both, plus same account present on both instances | **PASS** — one global count across instances (4 players from 7 rows); the second server returns the same global numbers; one account counts once |
| 20 | Traffic vs players (recorded number of traffic) | Three devices seeded through the real `game_visit_open`/`game_visit_play` functions (one splash-only, one played, one account-linked and played); then the real page beacon from a headless browser; then real WebSocket connects whose hellos carry their device ids; malformed beacon ids and a rate-limit burst | **PASS** — traffic = 3, players = 2 (the account device counts as a player: accounts are not subtracted); the beacon added exactly 1 to traffic and 0 to players; repeats deduped; bad id → 400; 70-request burst → 429; the three connected devices were then reported as played through the hello handshake (4 + 3 opened, 2 + 3 played); `all_time_players ≤ all_time_traffic` held in every state |

## 3. All eight displayed values vs the database

After the administrator signed in, the test recounted every metric directly from the database rows (accounts,
faction rows, presence rows with the same dedup/timeout rules) and compared each card's rendered text:

| Card | Page showed | Database recount |
|---|---|---|
| Active Players | 4 | 4 |
| All-Time Players | 7 | 7 |
| All-Time Villains | 1 | 1 |
| Active Villains | 3 | 3 |
| All-Time Heroes | 2 | 2 |
| Active Heroes | 1 | 1 |
| Active Accounts | 2 | 2 |
| All-Time Traffic | 9 | 9 |

**All eight matched** (`ok  all eight displayed values match the underlying database, presence and visit rows`).
The same independent recount was also compared against the raw endpoint response for every scenario group.

## 4. Relationship checks

Verified against actual data during the run:

| Relationship | Result |
|---|---|
| `active_players = active_heroes + active_villains` | **Holds in every state tested** (0=0+0, 3=2+1, 2=1+1, 3=1+2, 4=1+3). Structurally guaranteed: every heartbeat row has exactly one side, and a key seen under two instances is reduced to its freshest side before counting (tested explicitly with conflicting-side rows). |
| `all_time_players ≤ all_time_traffic` | **Holds in every state tested** (0 ≤ 0, 2 ≤ 3, 5 ≤ 7, 7 ≤ 9, and after the beacon/connects 7 ≤ 9). Structurally guaranteed: a player is a device whose row exists because it opened first — both are counts over the same one-row-per-device `game_visits` table. |
| `active_players ≤ all_time_players` | **Holds in every state tested** (e.g. 4 ≤ 7). Presence and play are both written by the same hello handshake, so a connected player's device is always a counted player. Defined edge: a hand-built client that connects *without* a device id (the shipped game always sends one) would be active without being a player — documented in `docs/ADMIN_DASHBOARD.md`, not reachable from the game pages. |
| `all_time_heroes + all_time_villains ≤ all_time_players` | **Holds** (3 ≤ 7; two accounts have no faction row and are counted in neither). Both sides were re-based on 14 Dec 2026 (factions = accounts, players = devices that played); the relationship survives because entering the city is itself a play. |
| `active_heroes ≤ all_time_heroes` | **Holds for registered players** in every state tested (e.g. 1 ≤ 2, 2 ≤ 2). Defined edge: active cards include guests while all-time faction cards are registered-only, so an all-guest session of Heroes can exceed a small registered-Hero total — a definitional consequence of counting everyone actually playing as active, documented in `docs/ADMIN_DASHBOARD.md`. Not a data error; no historical record is modified. |
| `active_villains ≤ all_time_villains` | Held in the early states (1 ≤ 1). In scenario 19 it read 3 > 1 for the two documented reasons combined: two of the three online Villains were **guests** (guest rule), and the registered Villain had switched sides in-game while `player_progress` still held the previous faction (the ≤30 s attribution lag; the Node test server does not write `player_progress` at all). The registered-only, same-moment comparison holds. |
| ~~`active_accounts ≤ all_time_players`~~ | **Removed on 14 Dec 2026 by the metric redesign**: Active Accounts counts accounts in good standing (which may never have opened the game), All-Time Players counts devices that played — different populations by definition, so subtracting one from the other would be meaningless. The test no longer asserts it; the honest bound is `active_accounts ≤ accounts ever created` (internal to the account side). |

## 5. Security checks

| Check | Result |
|---|---|
| No token / forged token / expired token | 401 (signature, issuer, audience, expiry, role verified server-side with the project's JWKS) |
| Valid non-administrator account | 403, checked against `admin_users` with the secret key **on every request** |
| Client-claimed `isAdmin` | Never read; no such claim exists in the protocol |
| Response contents | Exactly 9 fields: eight integers + `updated_at`. No player ids, names, emails or rows (`ok  no extra fields leak into the response`) |
| Service key | Server-side environment only; never sent to the page (verified: the page only ever sees `/config`'s publishable values) |
| RLS | `admin_users`, `player_presence` and `game_visits`: RLS on, no policies (deny-all to anon/authenticated); functions EXECUTE revoked from public/anon/authenticated, granted to `service_role` only — mirrors the existing migration pattern |
| CORS | The statistics route sends no CORS headers; only the same-origin page can read it in a browser |
| Statistics rate limit | A burst of 130 requests was cut off with **429** |
| Traffic beacon endpoint | Valid device id → **204** (and only ever one row per device); malformed id → **400**; non-POST → **405**; >1 KB body → **413**; burst of 70 from one address → **429** (`ok  a flood of track requests …`) |
| Page hygiene | `noindex,nofollow`, no secrets in the bundle, no uncaught page errors during the whole browser run |

## 6. Honest notes and limitations

- **Scenario 1's zeros:** a true all-zero row cannot be read through the endpoint, because the administrator
  reading it is themselves a registered account (`admin_users` has a foreign key to `auth.users`). The test
  therefore verifies all zeros except `active_accounts = 1` (the administrator) — `all_time_players` and
  `all_time_traffic` are now device counts and are legitimately 0 while nobody has opened the game. A literal
  all-zero row would require an empty `auth.users`, which no real project has; the SQL-level verification in
  §9 instead proves the function agrees with independent recounts of the real data.
- **Guests vs all-time factions:** see §4 — the one place where the specification's sanity checks can diverge,
  fully documented rather than hidden. No historical record was modified to make numbers look right.
- **Device, not person:** traffic and All-Time Players count devices (one browser profile), per the user's
  metric definition — a person on two devices counts twice, a shared browser counts once, cleared storage starts
  a new device. The open half is client-reported (a blocked beacon means an uncounted visit); the play half is
  server-confirmed and cannot be faked. Counting starts at the migration date — no historical backfill.
- **Faction-switch lag:** active counts follow the heartbeat (≤15 s); `player_progress.side` follows the
  server's progress save (≤30 s on Cloudflare). The Node server keeps progress in its state file and does not
  write `player_progress`, so on a Node-only deployment all-time faction counts reflect the last Cloudflare save.
- **Email-unconfirmed accounts** cannot sign in, so they do not count in `active_accounts`; they also appear in
  no device metric (they never opened the game as far as the record goes). At live verification (§9) that was
  all three existing accounts; the project has since switched to autoconfirm, so new accounts are confirmed at
  signup, while the three created before the switch remain not-eligible until confirmed (they have never signed
  in).
- **Environmental failures during development (two, both stray processes):** a first run of `npm run test:server`
  failed at the two-incident timing section after a previously killed test run had left a stray process on the
  machine, and a `test:cloudflare` run failed 5 incident/robbery checks while a leftover probe server and
  Supabase stand-in from manual verification were still running. Both passed on a clean re-run after the strays
  were removed (67/67 and 71/71); no mechanism links the dashboard code to incident timing, and neither failure
  reproduced.
- **Real-project verification** of the migration (SQL executed against the actual Supabase project, functions
  and permissions inspected there) is recorded in §9.

## 7. Performance and consistency notes

- The statistics cost **one** database round trip per refresh (one primary-key admin lookup + one aggregate
  RPC), with database-side aggregation — no player records are ever transferred. A 5-second aggregate cache
  shares computations; permission is still re-checked per request.
- Presence costs one small upsert per instance every `PRESENCE_INTERVAL` (15 s in production) plus a debounced
  refresh on join/leave. Two instances in the test contributed to one global count without any cross-talk.
- Traffic costs one beacon per page open and one idempotent upsert per handshake (`game_visits` is keyed by
  device id, so both are single-row writes that repeat safely).
- Indexes added where they matter: `player_presence (last_seen)`, `player_progress (side)`, a partial
  `game_visits (played_at)`; composite primary key `(instance_id, player_id)`; `game_visits` primary key
  `(device_id)`.
- The dashboard polls every 20 s, pauses while the tab is hidden, and never issues a request burst (manual
  refresh is a single button).

## 8. Regression suites (all green on this branch)

| Suite | Result |
|---|---|
| `npm run typecheck` + `typecheck:server` + `typecheck:worker` | pass |
| `npm run build` (tsc + Vite, incl. `admin.html`) | pass |
| `npm run test:admin` (this report) | **95 / 95** |
| `npm run test:citywar` (rules) | 781 / 781 |
| `npm run test:security` (server-side checks) | 67 / 67 |
| `npm run test:server` (network test; now also checks the statistics endpoint in Node mode) | 67 / 67 |
| `npm run test:cloudflare` (same test against the Worker; now also checks `/admin/api/statistics`, `POST /api/track` and Durable-Object presence) | 71 / 71 |
| `npm run test:war` | 32 / 32 |
| `npm run test:vehicles` | 46 / 46 |
| **Total passing checks** | **1,159** |

## 9. Live verification against the real Supabase project

_Status: complete (2026-12-14). Both migrations were applied to the real project and every SQL-level check
below was run there; the Worker was deployed through Cloudflare Workers Builds on merge of PR #9 and the
deployed page was verified live. The one step a machine cannot finish from this build environment is an
interactive browser sign-in (its network policy blocks `workers.dev` and `supabase.co` — `ECONNRESET`); the
identical flow passes in the 95-check suite above, and one human sign-in on the live page completes it._

**Project:** `Abaddon`, ref `zkcynraxcahtrjzaofhp` (eu-west-1, PostgreSQL 17.12, `ACTIVE_HEALTHY`).
**Migrations applied:** `admin_dashboard` (= `supabase/migrations/20261214120000_admin_dashboard.sql`) and
`game_traffic` (= `supabase/migrations/20261214140000_game_traffic.sql`), each created and executed through the
Supabase migration tool; rolled back automatically on failure (neither failed).

| Live check | Result |
|---|---|
| Schema | `public.admin_users`, `public.player_presence` and `public.game_visits` created with RLS enabled; indexes `player_presence_last_seen` and `game_visits_played` in place; pre-existing tables untouched (`citywar_state`, `player_progress`, `profiles`, `world_history`, `world_war`) |
| `admin_statistics(120)` (current) | Returns exactly the **eight** integer keys + `updated_at` (traffic/players = **0/0** after fixture cleanup; `active_accounts` = **1** — the administrator; everything else **0**) |
| Independent recount | Eligible-account recount (the same rule the function applies) = **1** — matches `active_accounts`; `game_visits` = **0 rows** after cleanup — matches both device cards; `player_progress` = **0 rows** — matches both faction cards; no `player_presence` rows — matches all active cards. (Before the 14 Dec device re-basis, `count(auth.users)` matched `all_time_players`; that card no longer counts accounts — see the traffic row below.) |
| Traffic migration (`game_traffic`) fixture | `game_visit_open('livecheckopen0001')` called **twice** → still **one** row (repeat opens never add traffic); `game_visit_play('livecheckplayed001')` → second row with `played_at`; `admin_statistics(120)` then read `all_time_traffic` **2**, `all_time_players` **1** — exactly one opened device and one played device; `delete` of both fixture rows returned both cards to **0**. **No test data left in the project** |
| Beacon/`game_visit_open` semantics | The same device opening twice keeps its original `opened_at` and only refreshes `last_seen` — the traffic number can only grow, and never from repeats |
| Why `active_accounts` = 0 (at first run) | All three accounts that existed then were signed up with "Confirm email" on and had never completed confirmation (`confirmation_sent_at` set, `email_confirmed_at` null) — the eligibility rule of §6, verified against the real data |
| `presence_sync()` round trip | A fixture heartbeat row was written through the real function → `active_players` = 1, `active_villains` = 1 (sum invariant holds live) → row deleted → counts returned to 0. **No test data left in the project** |
| EXECUTE privileges | `has_function_privilege` for `admin_statistics`, `presence_sync`, `game_visit_open`, `game_visit_play`: `anon` **false**, `authenticated` **false**, `service_role` **true** |
| Table access | `has_table_privilege('anon', …)` on `player_presence`, `admin_users` and `game_visits`: **false**; `relrowsecurity` = **true**; `pg_policies` count for each = **0** (deny-all) |
| Accounts inspected | 3 `auth.users` rows, none banned, none deleted, none anonymous — so the anonymous/deleted/banned exclusions are column-guarded for future data, and the unconfirmed rule is what currently drives `active_accounts` |
| Administrator account | Created for `splendorbenjamin4@gmail.com` (confirmed at creation), granted one row in `admin_users`; re-run of `admin_statistics(120)` afterwards: `active_accounts` **1**, everything else **0** — matches independent recounts (exactly 1 eligible account; the device cards read 0 because no device had opened the game yet — they were re-based from accounts to devices later the same day) |
| Project auth settings | Switched to autoconfirm (`mailer_autoconfirm: true`) on the user's decision that a game does not need email confirmation — new signups are confirmed instantly; the three pre-existing unconfirmed accounts remain not-eligible until confirmed (unchanged, not modified) |
| Deployment (part 1) | PR #9 merged to `main` as `d5387a6`; the Cloudflare Workers Builds check on the merge commit completed **success**; the deployed `https://abaddon-api.splendorbenjamin4.workers.dev/admin` serves the sign-in page — correct title, "Authorized administrator accounts only", cards showing `—` (never numbers before sign-in) |
| Deployment (part 2 — traffic metric) | PR #12 merged to `main` as `240d3ed`; Workers Builds on the merge commit **success**; live re-fetch of `/admin` shows **all eight cards** including "All-Time Traffic — Opened the game (incl. splash)" and the new "Played the game" note — production runs the new code. (The check on the branch head `9b67c0d` had failed transiently one minute earlier; the same code built green as the merge commit, and the served page confirms it.) Traffic and players now count real visitors from this deploy onward — no backfill |
| Live sign-in E2E | Not machine-runnable from this environment (egress to `workers.dev`/`supabase.co` is blocked there). The same flow — real GoTrue password grant, JWKS verification, `admin_users` check, eight live cards — passes in the offline suite; one human sign-in with the administrator account completes it on the live page |
| Counting start (no backfill) | Traffic and players start from **0** the moment the traffic migration ships: no device had ever been recorded before it, and nothing is reconstructed or guessed (user rule: real numbers only). The first real visitor after the deploy becomes traffic #1 the moment their page opens |
| First live sign-in attempt | Failed with GoTrue `500 Database error querying schema`: the SQL-created administrator row had NULL in `confirmation_token`, `email_change`, `email_change_token_new` and `recovery_token`, which GoTrue scans into non-nullable strings ([supabase/auth#1940](https://github.com/supabase/auth/issues/1940)) — the password is never reached. **Repair:** all `auth.users` token columns normalised to `''` project-wide (0 NULLs remain) and `identities.provider_id` aligned to GoTrue's own shape (`= user_id`); the row now matches a GoTrue-created account field-for-field, verified by column diff |

## 10. How to re-run

```bash
npm run test:admin          # builds, then runs everything in this report (~2 minutes)
npm run test:cloudflare     # the same server test against the Worker (build:cloudflare first)
```

Screenshots are rewritten on every run into `docs/testing/admin-screens/`.
