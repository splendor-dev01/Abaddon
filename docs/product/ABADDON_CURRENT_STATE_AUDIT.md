# ABADDON current-state audit (Global Conflict)

Written December 2026, before and during the Global Conflict MVP work. It records what the repository actually
does, read from the code, so the MVP builds on working systems rather than replacing them. Status words:
**works** (in the code and covered by a test or a browser check), **partial**, **missing**.

| # | Area | Status | What exists (files) | Gap for the global conflict |
|---|---|---|---|---|
| 1 | Factions | works | Heroes (`h`, Save the World) and Destroyers (`v`, Destroy the World); side choice at start (`src/ui/command.ts`); side lock and balance slack in `src/conflict/rules.ts` (`CFG.sideLock`, `balanceSlack`) | none for the MVP |
| 2 | District / map | works | Midtown Manhattan streamed from NYC Open Data (`public/data/nyc-midtown.json`); building walls enforced on the server (`src/conflict/walls.ts`) | only one district is playable; other cities on the globe are labelled "planned expansion" |
| 3 | Events (operations) | works | four incident types at four real corners; 911, police dispatch, Hero alert, loot, getaway van, takeover hold (`rules.ts` `INCIDENT_TYPES`, `SITES`, `tickIncident`, `end`) | none |
| 4 | District control | works | `city.control` −100..100, status thresholds ±30, recovering state (`rules.ts` `updCity`) | changes of hands were not reported anywhere: **added** `onWar` district events |
| 5 | Global score | **was missing** | the command screen showed a "Global war" bar from local round state and said "story setup, not live data" (`index.html`, old `renderCommand`) | **built**: `server/war.ts`, Supabase `world_war` (increase-only) |
| 6 | World history | partial → built | `city.history` kept the last 20 outcomes inside the city snapshot (lost with the city) | **built**: `world_history` table, per-outcome rows with names, shown on the command screen and in the feed |
| 7 | Server authority | works | one authority (`rules.ts`) run by `server/hub.ts` in a Durable Object (`cloudflare/worker.ts`) or Node (`server/citywar-server.ts`); clients send intents only | none |
| 8 | Anti-cheat / validation | works | speed, wall, range, facing, damage caps, fire-rate budget, flood and chat limits; `tests/citywar-security.test.ts` (57 checks) | war points needed their own limits: **added** budgets, cooldowns, uncontested ×0.5 |
| 9 | Identity: guests | works | random guest token per browser (`link.ts` `token()`); guests play online at once | none |
| 10 | Identity: accounts | works | Supabase Auth sign-in in the menu (`src/net/account.ts`), JWT verified on the server (`server/auth.ts`); the guest player of that browser becomes the account's player | none; the command screen now says so |
| 11 | Persistence | works | city snapshot in `citywar_state`, account progress in `player_progress` (written by the server only, RLS) | war data must survive a lost city: **added** separate tables and an additions-only RPC |
| 12 | Economy | works | ABADDON credits, in-game only (`src/conflict/econ.ts`); rewards decided by the authority | none (war points are separate from credits and buy nothing) |
| 13 | Police / AI | works | officers dispatched along the street graph, firing, arresting (`rules.ts` `tickOfficer`) | police arrests correctly score no war points |
| 14 | Prison and escapes | works | sentence, bribe, tool, tunnel, guards (`src/conflict/prison.ts`, `rules.ts`) | escapes now report to the war (cooldown per player) |
| 15 | Onboarding | partial | intro → faction → command screen → flyover → callsign → play; objective card "Patrol Midtown" | the command screen now explains how points are earned and that solo does not count |
| 16 | Social | partial | world and crew chat (`hub.ts`), online roster (`cwui.ts`) | squads/invites missing; an outdated note claiming no accounts or server existed was **removed** |
| 17 | Hosting / cost | works | Cloudflare Workers + one Durable Object (free plan), Supabase free tier; deploy by Workers Builds on push | war adds ≤1 Supabase call per 10 s while scoring |
| 18 | Tests | works | rules 155, security 57, server network test (4 real WebSocket players), vehicles 16 | **added** `tests/war.test.ts` and war checks in the network test |

## Findings worth noting

- The old `#command` screen showed a percentage computed from `S.ctl`, the local round meter. It looked like a world
  war score but was not one. It said so in small print, but the numbers themselves were misleading. It now shows the
  server's totals, or says plainly that there are none (solo, or the server unreachable).
- `city.history` lives inside the city snapshot, so a new or lost city would have erased the story. The global war
  is now stored apart from the city and can only grow.
- `src/net/multiplayer.ts` is the original prototype's presence layer (kept, behaviour unchanged). Online City War
  goes through `src/conflict/link.ts`.
