# Handoff prompt: ABADDON, everything still to build and ship (from N16 onward)

Copy everything below the line into the next AI builder.

---

You are taking over production work on **ABADDON**, a browser game: a third-person open-world city war in a
realistic contemporary Midtown Manhattan. Heroes ("save the world") fight Destroyers ("destroy the world"), with
police, civilians, cars, shops, races and solo activities. Your job is to build the remaining features **to
production grade**, then merge, deploy and verify each one, one stage at a time. Do not stop at plans or mockups:
each stage ends live in production with evidence.

## 1. Project facts

- Repo: `https://github.com/splendor-dev01/Abaddon.git`, branch `main`. Work on `main`: the owner wants every change
  committed and pushed.
- Stack: Vite + TypeScript + **three.js r187**. Do not replace three.js and do not rebuild the game.
- Live: `https://abaddon-api.splendorbenjamin4.workers.dev/`. **Cloudflare Workers Builds deploys every push to
  `main`.** Do not run `wrangler deploy` by hand. If a push is not picked up, push an empty commit.
- Verify each deploy through the GitHub check run named like "Workers", for example:
  `gh api repos/splendor-dev01/Abaddon/commits/<sha>/check-runs --jq '.check_runs[]|select(.name|test("Workers"))|.status+" "+(.conclusion//"")'`.
  Wait until it reads `completed success`, then fetch the live JS bundle and grep it for a string from your change.
- Persistence: Supabase project `zkcynraxcahtrjzaofhp`, table `player_progress` (a `stats` JSON per player). Only
  slow-changing progress goes there, never per-frame gameplay state.
- Read first: `CLAUDE.md`, `HANDOFF.md`, `DATA_SOURCES.md`, `docs/product/ROADMAP_N7_N18.md`,
  `docs/product/HAVOC.md` (the last shipped stage, use it as the pattern), `docs/product/STRIP_AND_SOLO.md`,
  `docs/CITY_WAR.md`, and the skill `.claude/skills/abaddon-visual-production/SKILL.md` for every visual decision.

### Commands

- `npm run typecheck`, `npm run typecheck:server`, `npm run typecheck:worker`: all three must be clean.
- `npm run test:citywar` (currently **684 passed, 0 failed**), `npm run test:security` (65/0), `npm run test:war`
  (32/0), `npm run test:vehicles` (46/0), `npm run test:server` (60/0). Run the server test on its own: it is
  timing-sensitive and showed false failures when run alongside other suites.
- `npx vite build`, then `npx vite preview --port 5300` for browser tests on the production build.
- Headless Chromium and Playwright are preinstalled (`require('playwright')`; launch with
  `--use-angle=swiftshader --enable-unsafe-swiftshader`). The page exposes `window.__fl` for tests: `CW.link`
  (`.A` is the authority, `.me` the player id, `.send(cmd)`), `player`, `cam`, `GUN_IN`, `STORES`, `HAVOC`, `PUP`,
  `BURN` and more (see the end of `src/main.ts`). Test at 1280x720 and at phone landscape 844x390 (`isMobile`,
  `hasTouch`, deviceScaleFactor 2).
- `Authority.tick(now)` takes an **absolute** time in seconds, not a delta. To fast-forward in a browser test call
  `L.A.tick(L.A.s.now + 0.1)`.

## 2. Architecture you must follow

- **One authority, three hosts.** All game rules live in `src/conflict/rules.ts` (class `Authority`) and shared
  modules that take `A: any`: `solo.ts`, `stores.ts`, `havoc.ts`, `cops.ts`, `econ.ts`, `trade.ts`. The same code
  runs in the page for solo play (LocalLink, `src/conflict/link.ts`), in the Node hub (`server/hub.ts`) and in the
  Cloudflare Durable Object worker (which uses hub.ts).
- New commands: add a case to `Authority.cmd`, add the type to the `Cmd` union, and **whitelist the command name in
  `COMMANDS` in `server/hub.ts`**. Without that step it works offline and silently fails online.
- New stats fields: add them to the `Stats` type in rules.ts. hub.ts restores only numeric stats keys plus
  explicitly cleaned objects (`solo` via `cleanSolo`, `shop` via `cleanShop`). Any new object in stats needs its
  own `cleanX` and restore line, or it is lost on reload.
- World state (`A.s`, `WorldState`) is saved whole. Put per-world state there (as `s.havoc` does).
- Money: `pay(A, p, amt, 'c', kind, detail)` and `charge(A, p, amt, kind, detail)` in `econ.ts` (the ledger).
  Everything is in **dollars, in-game only**.
- Events: `A.ev(kind, message, {to, x, z, a})`. The client handles them in `events(v)` in
  `src/conflict/citywar.ts`. Command results go through `onResult(c, r)` there. View data comes from
  `Authority.view()`; add your module's `xxxView(s)`.
- Client pattern (copy `src/ui/havoc-ui.ts` or `src/ui/stores-ui.ts`):
  - `updX(dt)` called from `src/main.ts`, and `setX(v, me)` from the view handler in citywar.ts;
  - map pins via `MINI_EXTRA.push(drawFn)` (`src/ui/minimap.ts`);
  - props placed with `sidewalkCorner(x, z, maxR)` from `solo-ui.ts`;
  - cards styled with the shared `#soloCard/#shopCard/#hvCard` rules in `src/ui/hud2.css`. Every card needs a close
    button. On phones (max-height 500px) cards must not cover the Fire/Aim/Reload controls;
  - rows in the Activities sheet (`src/ui/activities.ts`) through `row/pin/dist/fmt` callbacks;
  - a `XXX_DEBUG` object on `window.__fl`.
- Places sit at real Midtown intersections: `X(street, avenue)` in stores.ts and havoc.ts (streets 30–59, avenues
  6–12). Check every new place has a sidewalk corner (`sidewalkCorner` returns null otherwise), keep places at least
  60 m apart, and don't collide with existing SHOPS, STORES, HOMES, HSITES, GARAGES or FOOD.
- Visual effects to reuse: `burn.ts` (`blastAt`, `flameAt`, `startBurn`, `boomAt`), `fx.ts` (`emit` smoke),
  `puppets.ts` (server-driven vehicles: push into `PUPPET_IN` in `setPuppets`), and `guns.ts` (`makeHeld`, procedural
  models). The showroom (`docs/architecture/ABADDON_VEHICLE_SHOWROOM.md`) is reusable for the garage.

## 3. Non-negotiable rules from the owner (verbatim intent)

- **Never trust the client** for money, rewards, damage, ammunition, captures, ownership, vehicle transfers, offline
  duration, witness results, contract outcomes or city victories. The client sends intent (an aim point, a button
  press); the server validates position, ownership, cooldowns and funds, and decides.
- "Do not create fake interfaces that imply functionality exists when it does not." No fake banking screens, no fake
  customisation controls, no empty UI, no placeholder animations presented as finished, no fake rewards, no buttons
  that do nothing.
- "Do not claim a test passed unless it was actually executed." Report failures honestly. No performance or device
  claims without measurement (headless SwiftShader frame rates are not performance numbers).
- Keep every existing feature working: skins, wardrobe, combat, bots, multiplayer, cars, showroom, police, prison,
  stores, havoc, races, solo activities, dances. Do not silently remove systems.
- Free tiers only: Cloudflare and Supabase free tier. No Render, no Oracle, no paid services, subscriptions or
  credit-card requirements without the owner's approval. No real-money payments: bribes, gambling and purchases are
  in-game dollars only.
- Original work only: fictional names for businesses, agencies, people and brands (no NYPD/FDNY marks, no real
  brands). Do not copy other games' assets, colours, UI or characters (DLS, GTA, Sleeping Dogs and so on are mood
  references only). Record every new data or asset source in `DATA_SOURCES.md`.
- Keep `reference/fault-line-nyc.html` unchanged. Never print or commit secrets.
- Mobile first: test the phone layout for every UI. Keep particle and mesh counts lower on touch devices (`isTouch`).
- Don't run expensive work (video encoding and the like) on the main gameplay thread.
- Commit messages end with your attribution lines. Push every change.

## 4. What is already done (do not rebuild)

Shipped and live, among others:
- City War core: incidents, arrests, prison with bribe and escape, police units, pursuits and roadblocks, defeating
  and burning police cars, the police giving up after a chase.
- Weapons, armour and loadouts; vehicles with physics, damage, theft, ownership and the showroom; the Strip races;
  five solo activities; City Pulse events; the money counter; dances.
- N6 stores: `src/conflict/stores.ts` and `src/ui/stores-ui.ts`. Three gun stores (ammo $60, armour repair $90,
  GL-40 $2,500), four bodegas (snacks, a $5 scratch ticket with 10 a day), two clothing stores (colourways), a
  realty office, and three homes ($12k studio, $45k loft, $150k penthouse) where you can rest, change loadout and lie
  low.
- **N7 Havoc** (commit `bcd593c`, deployed): the GL-40, 14 destructible storefronts, fire spread, three firehouses
  and a red rescue engine, Hero rebuilds, daily pay cap. Details in `docs/product/HAVOC.md`.
- **N16 come-back loop** (shipped after this prompt was first written): one-tap PLAY on the home screen, eight
  3-6 minute plays with 1-3 server-measured stars, an unlock ladder, three featured plays a day, no streak penalty
  (day bonus and welcome back instead). Details in `docs/product/COMEBACK_LOOP.md`. **Skip Stage 1 below; start at
  Stage 2 (N18).**

## 5. What you must build, in this order

Ship each stage completely before starting the next: rules, client, tests, docs, PC and phone screenshots, commit,
push, verified deploy. Then move on.

### Stage 1 — N16: the come-back loop (DONE: see `docs/product/COMEBACK_LOOP.md`)

Goal, in the owner's words: "the psychology here is not to make them feel like they have another WORK to do, rather
a game they enjoy playing is waiting for them and they immediately want to go and play it." Short, fun, rewarding
sessions. No punishment for missing days.

Build:
1. **One-tap Play.** A prominent button on the home/menu screen drops the player straight into a featured 3–6 minute
   activity, picked from existing ones (a Strip race, a solo activity, a havoc run, a store errand), with the
   objective already pinned on the map.
2. **Stars and personal bests.** Each activity awards 1–3 stars by server-measured results (time, score, damage
   avoided) and keeps a personal best in `stats`. Show them on a results card with "Play again" and "Next" buttons.
3. **Unlock ladder.** Stars add up to unlock real things: colourways, a car paint finish, a home discount, a weapon
   skin, a title. Show the next unlock and progress on the home screen ("4 stars to the Graphite colourway").
   Unlocks are granted by the server and stored in stats (with a `clean` function and a hub restore line).
4. **Daily featured events.** Two or three events a day, chosen by the server from a deterministic daily seed (same
   for every player), with a bonus multiplier. No streaks that punish missing a day; a "welcome back" bonus for
   returning after a gap is fine.
5. **Session summary.** On leaving: money earned, stars, what is close to unlocking.
6. Tests: star thresholds, the unlock grant, no double claim, the daily seed is stable for a day and changes the
   next, client-forged results are refused. Docs: `docs/product/COMEBACK_LOOP.md`.

### Stage 2 — N18: Player Empire (build your own life)

The owner's spec was long and arrived **cut off partway through Part 7** ("Use NPC interactions…"). **Ask the owner
for the rest of it before you finish this stage.** Start with what is clear:

Required docs first:
- `docs/research/ABADDON_PLAYER_EMPIRE_RESEARCH.md`
- `docs/architecture/ABADDON_PLAYER_EMPIRE_ARCHITECTURE.md`

Build in this order:
1. **Banking app** on an in-game smartphone (the phone hub). Wallet balance and bank balance, deposit, withdraw,
   transfer to another player, and transaction history from the existing ledger (`econ.ts`). All server-validated,
   atomic, idempotent: a request id so a retried transfer can't run twice; no negative balances. "Do not create fake
   banking screens": every screen must show real ledger data.
2. **Homes with interiors.** The three homes from N6 get enterable interiors (procedural three.js rooms are fine)
   with real customisation: furniture placement and colours, saved on the server and visible after reload. Rest,
   loadout and lie-low keep working. No fake customisation controls.
3. **Garage.** A walk-around garage showing the player's owned cars, reusing the showroom code. Select a car to spawn
   it outside. Ownership is checked on the server.
4. **One fully working business**, a restaurant or a workshop:
   - buy it, hire staff (NPCs), restock supplies through a supply-run errand, serve customers, upgrade it;
   - income is earned by server time, with **offline income capped and computed from server timestamps** ("Never
     trust a client-provided offline duration");
   - a business panel in the phone app shows takings, stock, staff and upgrades, all real.

   Then, only once the first business works end to end: dealership, nightclub, logistics.
5. **Jobs and errands with NPC interaction**: deliveries, pickups, customer requests.
6. **City-event director**: a server system that schedules city events (rushes, inspections, robberies at your
   business that Heroes or Destroyers can respond to), building on City Pulse.
7. **Reputation tracks** (for example business, street and civic), changed only by server-validated actions, and
   shown in the phone app.
8. Tests for every money path (no duplicates, no negative balances, the offline cap, ownership). Screenshots of the
   phone app on PC and phone. Docs and a test report.

### Stage 3 — N17: Black Contracts (Destroyer-only assassination contracts)

Required docs:
- `docs/research/ABADDON_BLACK_CONTRACT_RESEARCH.md`
- `docs/architecture/ABADDON_BLACK_CONTRACT_ARCHITECTURE.md`
- `docs/research/ABADDON_BLACK_CONTRACT_VISUAL_DIRECTION.md`
- `docs/testing/ABADDON_BLACK_CONTRACT_TEST_REPORT.md`

Build:
- Only Destroyers can take a contract, from a contact (an NPC or the phone).
- Fictional targets with daily routines and guards, an approach (a rooftop route), and a skippable cinematic. The
  cinematic must be **non-graphic**: an X-ray-style moment is allowed only in a stylised, bloodless form. "Do not
  implement graphic anatomical damage, exposed organs, detailed wound simulation or gore."
- **Witness system:** civilians who see the act report it with a **50% chance, rolled by server RNG with no
  rerolls**. A report starts police stages (search, then pursuit).
- Outcomes and rewards decided by the server; Heroes can intervene.
- "No fake systems. No empty UI. No placeholder animations presented as finished work. No fake rewards. No claims of
  successful testing without evidence."
- The owner sent reference images for this feature. **Do not commit them** (they are copyrighted); describe the
  direction in your own words in the visual-direction doc.

### Stage 4 — N10: Living city

NPC daily routines: commuting, queueing at food carts and bodegas, sitting on benches, phone calls, dog walking,
deliveries, waiting at stops. Places with life around the existing stores, food spots and storefronts. Cheap on
phones: instancing, LOD, and simulating only near the player.

### Stage 5 — N8: Graphics pass

Per `.claude/skills/abaddon-visual-production` and `docs/visual`:
- split the facade frame mesh (the leftover from the N5 driving-performance work);
- storefront close-up detail; night lighting (street lights, signs, wet reflections); material and LOD fixes;
- real damaged facades for the N7 storefronts (today damage is shown with props in front, and the facade itself
  doesn't change).

Compare screenshots against the reference concepts in `reference/concepts/`. Measure the frame cost before and after.

### Older items still open on the owner's list (after the five stages, or alongside where they fit)

- UI5: HUD declutter (gold $ balance top-left; remove leftover large cards and bars).
- UI6: third-person gun aiming polish (over-the-shoulder camera, weapon pose).
- UI7: civilian reactions to gunfire (hit reactions, flee, fall).
- UI8: full production-grade HUD redesign with motion.
- UI9: professional splash / title screen (original ABADDON identity).
- Mobile: adaptive quality profiles, a performance monitor, thermal handling; profile and fix phone lag.
- Prison riots; V5 vehicle economy, careers and driving reputation; V6 faction vehicle warfare.
- Squads, invites, profiles, leaderboards and match history; a replay buffer and video studio with native share
  (encoding off the main thread).
- Perf: compress characters and lazy-load them.

## 6. Definition of done for every stage

1. Rules in the shared authority, commands whitelisted in hub.ts, stats restored on reload.
2. Unit tests in `tests/citywar-rules.test.ts` (or a new suite) covering the happy path, refusals, client forgery and
   caps. All suites pass; all three typechecks are clean.
3. Client UI wired to real data, with a close button on every card, phone layout checked, and nothing covering the
   fire controls.
4. Real-browser screenshots on PC and phone of every state, reviewed by you (look at them, fix what looks wrong:
   overlaps, invisible effects, washed-out colours, oversized particles).
5. Docs in `docs/product/` (and research, architecture and test docs where the spec asks for them), and
   `DATA_SOURCES.md` updated.
6. Commit, push to `main`, confirm the Workers check run reads `completed success`, and grep the live bundle for your
   change.
7. Report to the owner exactly what shipped, what was tested and how, and what is still limited. Never claim more
   than you verified.

Start now with Stage 1 (N16). Ask the owner for the rest of the N18 spec when you reach Stage 2.
