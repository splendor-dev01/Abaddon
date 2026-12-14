# N16 — The come-back loop

## Product intent

Make ABADDON feel like a fun city that is ready to play, not another checklist. A player can open Activities and immediately launch one of today's featured Midtown landmark routes. Missing a day does not reduce stars, rewards, or progress.

## Shipped behavior in this branch

- **Three daily featured routes.** The authority derives a UTC-day seed, deterministically shuffles the existing landmark activity destinations, and publishes three distinct routes with a 1.25×–2× payout multiplier. The same seed, destinations, and multipliers are shared by all players for that UTC day.
- **One-tap play.** A persistent Play quick-action and each route in Activities start the featured event. Starting it records the selected landmark, authority time, health baseline, payout baseline, and multiplier, then pins the destination on the map. It uses the existing landmark discovery activity and does not require a car.
- **Server-measured results.** The server completes a run only when its accepted player position reaches the selected landmark. It measures elapsed authority time and the lowest health observed during the run. Stars are awarded as follows:
  - 3 stars: at most 210 seconds and no more than 5 damage;
  - 2 stars: at most 300 seconds and no more than 20 damage;
  - 1 star: any other valid completion.
  Invalid/non-finite measurements award no stars. Client-supplied result, time, damage, or star fields are not used.
- **Rewards and personal bests.** First visits pay through the existing server-owned landmark reward. Repeat visits still make a valid featured run and receive a server-granted in-game bank reward. The daily multiplier applies to the run reward. `stats.comeback` stores total stars, a best result per activity, daily claimed route IDs, unlocks, and the latest summary. The hub cleans this object on account restore.
- **Unlock ladder.** Three stars grant the Graphite Circuit colourway, which is added to the player's wardrobe. Eight stars grant a 10% home purchase discount, enforced by the authority and reflected in the realty UI. Fifteen stars grant the Streetwise badge, shown in progression. Unlock grants are idempotent and saved with stats.
- **Results and leaving.** Completing a route creates an event and persistent summary with money earned, stars, elapsed time, total stars, and next-unlock distance. The Activities sheet offers Play again (next unclaimed daily route) and Next. Leaving during a run records an incomplete session summary with earnings and existing stars, but awards no run stars and consumes no daily claim.
- **No streak punishment.** The N16 system has no streak counter, missed-day penalty, or loss of earned progress. Each daily route can be claimed once; the other two remain available.

## Authority and persistence

- `src/conflict/comeback.ts` holds deterministic daily generation, cleanup, thresholds, and unlock grants.
- `Authority.cmd` accepts `comeback:daily` and `comeback:play`; the latter accepts only a server-selected daily route ID. Completion is detected from authority-owned movement and landmark state, never from a client result payload.
- `Authority.view()` shares the seeded route set. Per-player claim and reward state remains in the player's `stats.comeback`.
- `server/hub.ts` whitelists the command and restores cleaned comeback progress from account stats. Progress is part of the existing slow-changing account persistence path; no per-frame Supabase writes were added.

## Verification performed

- `npm run test:comeback`: **24 passed, 0 failed**. Covers star thresholds, deterministic daily selection, unlock grant/idempotence, cleaned persistence, forged result refusal, one-tap route startup, duplicate daily claims, and server-tick walk-to-landmark completion.
- Existing suites: `test:citywar` **684/0**, `test:security` **65/0**, `test:war` **32/0**, `test:vehicles` **46/0**, `test:server` **61/0** (run alone as required), `test:cloudflare` **64/0**.
- `npm run typecheck`, `npm run typecheck:server`, `npm run typecheck:worker`, `npm run build`, and `git diff --check` passed. Vite emitted its existing large-chunk warning for the 1.28 MB pose bundle.
- Production-build preview UI QA: desktop Chromium at **960×540** confirmed the persistent Play and Activities controls and the route names/bonuses in the Activities DOM. Pixel 7 browser emulation in landscape **844×390** (DPR 2) visibly showed the three route buttons; the shortened sheet leaves the lower touch-control band visible. Screenshots are in ignored workspace artifacts `artifacts/n16/desktop-activities.png` and `artifacts/n16/phone-activities.png`. Browser gameplay emulation reported `CW.on === true`; a route-button click created a server-side active session. SwiftShader/browser emulation only, not a physical-phone test. One generic `ERR_CONNECTION_CLOSED` resource-console message occurred; no page exception was logged.
- No Workers deployment, production check run, or live bundle was verified from this branch. No production deployment is claimed.
