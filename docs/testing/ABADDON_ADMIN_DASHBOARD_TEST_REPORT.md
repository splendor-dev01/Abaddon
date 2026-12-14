# ABADDON Admin Dashboard — Test Report

**Date:** 14 December 2026
**Build under test:** branch `arena/28f41e9b-abaddon` (dashboard, presence and statistics implementation)
**Command:** `npm run test:admin` (builds the project first, then runs the full suite)
**Result:** **79 passed, 0 failed** — plus 957 passing checks from the project's existing suites (see §8).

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
| SQL | `supabase/migrations/20261214120000_admin_dashboard.sql` — `admin_statistics()`, `presence_sync()`, `admin_users`, `player_presence` |
| Presence | `server/presence.ts` — heartbeats from the hub's real connected clients (1 s interval in the test, 15 s in production; 120 s validity) |
| Authorization | Supabase access token verified against the project's JWKS, then an `admin_users` row checked with the secret key **on every request** |

## 2. The 19 required scenarios

| # | Scenario | How it was tested | Result |
|---|---|---|---|
| 1 | No registered players | Endpoint on an otherwise empty game (only the administrator's own account exists, nobody online) | **PASS** — `active_*` = 0, `all_time_heroes` = 0, `all_time_villains` = 0, `all_time_players` = 1, `active_accounts` = 1 (the administrator's account must exist to read anything; see §6) |
| 2 | One registered Hero | Seeded one account with `player_progress.side = 'h'` | **PASS** — `all_time_heroes` = 1 |
| 3 | One registered Villain | Seeded one account with `side = 'v'` | **PASS** — `all_time_villains` = 1 |
| 4 | Multiple registered players | Five accounts (2 Heroes, 1 Villain, 1 with no faction, 1 asked-to-confirm but never confirmed) | **PASS** — `all_time_players` = 5, heroes = 2, villains = 1, the accounts without a faction in neither faction |
| 5 | Multiple simultaneous Heroes | Two real WebSocket players joined as Heroes | **PASS** — `active_heroes` = 2 |
| 6 | Multiple simultaneous Villains | Villain players online at the same time | **PASS** — `active_villains` counts them |
| 7 | Mixture of online and offline players | Three players online plus a seeded row of an offline player (10 min old) | **PASS** — only the online three count; the offline row exists in the table but is excluded by the timeout |
| 8 | A player reconnecting | Same browser token reconnected; also a second tab taking over the first | **PASS** — same player id returned, one heartbeat row, counts unchanged (3 → 3) |
| 9 | A player disconnecting | WebSocket closed, heartbeat interval elapsed | **PASS** — count drops (3 → 2, Villains → 0), and returns on reconnect |
| 10 | A stale presence session | Row with `last_seen` 10 minutes old, deliberately left in the table | **PASS** — not counted; verified the row exists, so the timeout (not absence) excludes it |
| 11 | A player switching factions | The account player reconnected with the opposite side; the authority accepted the switch | **PASS** — active counts moved (Heroes 2→1, Villains 1→2), `active_players` stayed 3, sum preserved |
| 12 | A disabled account | Supabase Auth has no "disabled" flag: its suspension mechanism is `banned_until` — a banned account was seeded; also an account whose confirmation email was sent but never completed | **PASS** — both excluded from `active_accounts` (5 created → 2 eligible); the unconfirmed account's browser sign-in is refused with GoTrue's own "Email not confirmed" |
| 13 | A suspended/banned account | Same as 12, plus a soft-deleted account (`deleted_at`) | **PASS** — both excluded from `active_accounts`, still present in `all_time_players` |
| 14 | Unauthorized visitor on the dashboard | Browser opened `/admin` with no session | **PASS** — sign-in form only; seven empty "—" slots, no numbers, cards hidden |
| 15 | Unauthorized API call | No token (401), garbage token (401), valid non-admin token (403), and a token-less `fetch` from inside the page (401) | **PASS** |
| 16 | Administrator using the dashboard | Full sign-in through the real auth flow in the browser | **PASS** — seven cards render with live values, sign-out returns to the form, no page errors |
| 17 | Temporary database failure | Supabase stand-in killed mid-session | **PASS** — endpoint answers 503 with an error (never zeroes); the page keeps its numbers, shows the stale banner, recovers by itself when the database returns |
| 18 | Temporary network failure | The page's statistics request aborted by the browser | **PASS** — last real numbers preserved, banner shows "showing data from …", clears on the next success |
| 19 | Multiple game instances | Two real game servers (two processes, two instance ids) with players on both, plus same account present on both instances | **PASS** — one global count across instances (4 players from 7 rows); the second server returns the same global numbers; one account counts once |

## 3. All seven displayed values vs the database

After the administrator signed in, the test recounted every metric directly from the database rows (accounts,
faction rows, presence rows with the same dedup/timeout rules) and compared each card's rendered text:

| Card | Page showed | Database recount |
|---|---|---|
| Active Players | 4 | 4 |
| All-Time Players | 5 | 5 |
| All-Time Villains | 1 | 1 |
| Active Villains | 3 | 3 |
| All-Time Heroes | 2 | 2 |
| Active Heroes | 1 | 1 |
| Active Accounts | 2 | 2 |

**All seven matched** (`ok  all seven displayed values match the underlying database and presence rows`).
The same independent recount was also compared against the raw endpoint response for every scenario group.

## 4. Relationship checks

Verified against actual data during the run:

| Relationship | Result |
|---|---|
| `active_players = active_heroes + active_villains` | **Holds in every state tested** (0=0+0, 3=2+1, 2=1+1, 3=1+2, 4=1+3). Structurally guaranteed: every heartbeat row has exactly one side, and a key seen under two instances is reduced to its freshest side before counting (tested explicitly with conflicting-side rows). |
| `active_heroes ≤ all_time_heroes` | **Holds for registered players** in every state tested (e.g. 1 ≤ 2, 2 ≤ 2). Defined edge: active cards include guests while all-time cards are registered-only, so an all-guest session of Heroes can exceed a small registered-Hero total — a definitional consequence of counting everyone actually playing as active, documented in `docs/ADMIN_DASHBOARD.md`. Not a data error; no historical record is modified. |
| `active_villains ≤ all_time_villains` | Held in the early states (1 ≤ 1). In scenario 19 it read 3 > 1 for the two documented reasons combined: two of the three online Villains were **guests** (guest rule), and the registered Villain had switched sides in-game while `player_progress` still held the previous faction (the ≤30 s attribution lag; the Node test server does not write `player_progress` at all). The registered-only, same-moment comparison holds. |
| `all_time_heroes + all_time_villains ≤ all_time_players` | **Holds** (3 ≤ 5; two accounts have no faction row and are counted in neither) |
| `active_accounts ≤ all_time_players` | **Holds** (2 ≤ 5; banned, deleted and never-confirmed accounts excluded from the numerator only) |

## 5. Security checks

| Check | Result |
|---|---|
| No token / forged token / expired token | 401 (signature, issuer, audience, expiry, role verified server-side with the project's JWKS) |
| Valid non-administrator account | 403, checked against `admin_users` with the secret key **on every request** |
| Client-claimed `isAdmin` | Never read; no such claim exists in the protocol |
| Response contents | Exactly 8 fields: seven integers + `updated_at`. No player ids, names, emails or rows (`ok  no extra fields leak into the response`) |
| Service key | Server-side environment only; never sent to the page (verified: the page only ever sees `/config`'s publishable values) |
| RLS | `admin_users` and `player_presence`: RLS on, no policies (deny-all to anon/authenticated); functions EXECUTE revoked from public/anon/authenticated, granted to `service_role` only — mirrors the existing migration pattern |
| CORS | The statistics route sends no CORS headers; only the same-origin page can read it in a browser |
| Rate limit | A burst of 130 requests was cut off with **429** |
| Page hygiene | `noindex,nofollow`, no secrets in the bundle, no uncaught page errors during the whole browser run |

## 6. Honest notes and limitations

- **Scenario 1's zeros:** a true all-zero state cannot be read through the endpoint, because the administrator
  reading it is themselves a registered account (`admin_users` has a foreign key to `auth.users`). The test
  therefore verifies all zeros except `all_time_players = 1` and `active_accounts = 1` (the administrator). A
  literal `0,0,0,0,0,0,0` would require an empty `auth.users`, which no real project has; the SQL-level
  verification in §9 instead proves the function agrees with independent recounts of the real data.
- **Guests vs all-time factions:** see §4 — the one place where the specification's sanity checks can diverge,
  fully documented rather than hidden. No historical record was modified to make numbers look right.
- **Faction-switch lag:** active counts follow the heartbeat (≤15 s); `player_progress.side` follows the
  server's progress save (≤30 s on Cloudflare). The Node server keeps progress in its state file and does not
  write `player_progress`, so on a Node-only deployment all-time faction counts reflect the last Cloudflare save.
- **Email-unconfirmed accounts** count in `all_time_players` (they exist) but not in `active_accounts` — they
  cannot sign in, so they are not eligible. At live verification (§9) that was all three existing accounts; the
  project has since switched to autoconfirm, so new accounts are confirmed at signup, while the three created
  before the switch remain not-eligible until confirmed (they have never signed in).
- **One environmental failure during development:** a first run of `npm run test:server` failed at the
  two-incident timing section after a previously killed test run had left a stray process on the machine. The
  same command passes cleanly on re-run and on the unmodified base commit (60/60); no mechanism links
  the dashboard code to movement/incident timing, and the failure did not reproduce.
- **Real-project verification** of the migration (SQL executed against the actual Supabase project, functions
  and permissions inspected there) is recorded in §9.

## 7. Performance and consistency notes

- The statistics cost **one** database round trip per refresh (one primary-key admin lookup + one aggregate
  RPC), with database-side aggregation — no player records are ever transferred. A 5-second aggregate cache
  shares computations; permission is still re-checked per request.
- Presence costs one small upsert per instance every `PRESENCE_INTERVAL` (15 s in production) plus a debounced
  refresh on join/leave. Two instances in the test contributed to one global count without any cross-talk.
- Indexes added where they matter: `player_presence (last_seen)`, `player_progress (side)`; composite primary
  key `(instance_id, player_id)`.
- The dashboard polls every 20 s, pauses while the tab is hidden, and never issues a request burst (manual
  refresh is a single button).

## 8. Regression suites (all green on this branch)

| Suite | Result |
|---|---|
| `npm run typecheck` + `typecheck:server` + `typecheck:worker` | pass |
| `npm run build` (tsc + Vite, incl. `admin.html`) | pass |
| `npm run test:admin` (this report) | **79 / 79** |
| `npm run test:citywar` (rules) | 684 / 684 |
| `npm run test:security` (server-side checks) | 65 / 65 |
| `npm run test:server` (network test; now also checks the statistics endpoint in Node mode) | 64 / 64 |
| `npm run test:cloudflare` (same test against the Worker; now also checks `/admin/api/statistics` and Durable-Object presence) | 66 / 66 |
| `npm run test:war` | 32 / 32 |
| `npm run test:vehicles` | 46 / 46 |
| **Total passing checks** | **1,036** |

## 9. Live verification against the real Supabase project

_Status: complete (2026-12-14). The migration was applied to the real project and every SQL-level check below
was run there; the Worker was then deployed through Cloudflare Workers Builds on merge of PR #9 and the
deployed page was verified live. The one step a machine cannot finish from this build environment is an
interactive browser sign-in (its network policy blocks `workers.dev` and `supabase.co` — `ECONNRESET`); the
identical flow passes in the 79-check suite above, and one human sign-in on the live page completes it._

**Project:** `Abaddon`, ref `zkcynraxcahtrjzaofhp` (eu-west-1, PostgreSQL 17.12, `ACTIVE_HEALTHY`).
**Migration applied:** `admin_dashboard` (= `supabase/migrations/20261214120000_admin_dashboard.sql`), created
and executed through the Supabase migration tool; rolled back automatically on failure (it did not fail).

| Live check | Result |
|---|---|
| Schema | `public.admin_users` and `public.player_presence` created with RLS enabled; index `player_presence_last_seen` in place; pre-existing tables untouched (`citywar_state`, `player_progress`, `profiles`, `world_history`, `world_war`) |
| `admin_statistics(120)` | Returns exactly the seven integer keys + `updated_at`: `all_time_players` **3**, everything else **0** (incl. `active_accounts` **0**) |
| Independent recount | `count(auth.users)` = **3** — matches `all_time_players`; eligible-account recount (the same rule the function applies) = **0** — matches `active_accounts`; `player_progress` = **0 rows** — matches both faction cards; no `player_presence` rows — matches all active cards |
| Why `active_accounts` = 0 (at first run) | All three accounts that existed then were signed up with "Confirm email" on and had never completed confirmation (`confirmation_sent_at` set, `email_confirmed_at` null) — the eligibility rule of §6, verified against the real data |
| `presence_sync()` round trip | A fixture heartbeat row was written through the real function → `active_players` = 1, `active_villains` = 1 (sum invariant holds live) → row deleted → counts returned to 0. **No test data left in the project** |
| EXECUTE privileges | `has_function_privilege` for `admin_statistics` and `presence_sync`: `anon` **false**, `authenticated` **false**, `service_role` **true** |
| Table access | `has_table_privilege('anon', …)` on `player_presence` and `admin_users`: **false**; `relrowsecurity` = **true**; `pg_policies` count for both tables = **0** (deny-all) |
| Accounts inspected | 3 `auth.users` rows, none banned, none deleted, none anonymous — so the anonymous/deleted/banned exclusions are column-guarded for future data, and the unconfirmed rule is what currently drives `active_accounts` |
| Administrator account | Created for `splendorbenjamin4@gmail.com` (confirmed at creation), granted one row in `admin_users`; re-run of `admin_statistics(120)` afterwards: `all_time_players` **4**, `active_accounts` **1**, everything else **0** — matches independent recounts (4 `auth.users` rows, exactly 1 eligible) |
| Project auth settings | Switched to autoconfirm (`mailer_autoconfirm: true`) on the user's decision that a game does not need email confirmation — new signups are confirmed instantly; the three pre-existing unconfirmed accounts remain not-eligible until confirmed (unchanged, not modified) |
| Deployment | PR #9 merged to `main` as `d5387a6`; the Cloudflare Workers Builds check on the merge commit completed **success**; the deployed `https://abaddon-api.splendorbenjamin4.workers.dev/admin` serves the sign-in page — correct title, "Authorized administrator accounts only", all seven cards showing `—` (never numbers before sign-in) |
| Live sign-in E2E | Not machine-runnable from this environment (egress to `workers.dev`/`supabase.co` is blocked there). The same flow — real GoTrue password grant, JWKS verification, `admin_users` check, seven live cards — passes in the offline suite; one human sign-in with the administrator account completes it on the live page |
| First live sign-in attempt | Failed with GoTrue `500 Database error querying schema`: the SQL-created administrator row had NULL in `confirmation_token`, `email_change`, `email_change_token_new` and `recovery_token`, which GoTrue scans into non-nullable strings ([supabase/auth#1940](https://github.com/supabase/auth/issues/1940)) — the password is never reached. **Repair:** all `auth.users` token columns normalised to `''` project-wide (0 NULLs remain) and `identities.provider_id` aligned to GoTrue's own shape (`= user_id`); the row now matches a GoTrue-created account field-for-field, verified by column diff |

## 10. How to re-run

```bash
npm run test:admin          # builds, then runs everything in this report (~2 minutes)
npm run test:cloudflare     # the same server test against the Worker (build:cloudflare first)
```

Screenshots are rewritten on every run into `docs/testing/admin-screens/`.
