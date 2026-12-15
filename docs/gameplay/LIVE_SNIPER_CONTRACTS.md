# Live Sniper Contracts — implementation in progress

**Not available to players and not deployed.** The authority contains a gated rules foundation; `sniperEnabled` defaults to false and no production host enables it. The candidate locations pass a footprint preflight but are not finished rooftops or verified mission content. The new database settlement is not wired to the host or deployed, so no reward is granted in the running game. Do not enable this feature until a crash-safe settlement, real gameplay, presentation and integration tests are complete.

## Reference review

- [Sniper Elite 5 official overview](https://www.playstation.com/en-gb/games/sniper-elite-5/) describes large locations, traversal, different approaches and an optional cinematic camera. Those principles inform the planned journey and presentation, not copied assets or real-world ballistics.
- [Sniper Elite 5 cinematic-camera announcement](https://steamcommunity.com/games/1029690/announcements/detail/3225151657958368159) describes adjustable playback and frequency, including disabling it. An original ABADDON cinematic should likewise be skippable, brief and non-graphic.
- [HITMAN game modes](https://ioi.dk/hitman/game-modes) describes time-limited unique targets, contracts and environmental context. It informs pacing and objective clarity, not copied characters or assets.

These written pages were reviewed; the trailers/games were not watched or played, so no claim is made about frame-by-frame camera, rigging or animation quality.

## Implemented authority foundation

`src/conflict/sniper-contracts.ts` defines configurable fictional targets, deterministic moving target positions, a contract ID, deadline and bounded lifecycle, acceptance, proximity-checked arrival, setup delay, aim validation, firing cooldown, one reserved claim, expiry and disconnect cleanup. `src/conflict/rules.ts` integrates it with the existing authority and personalized shared views; `server/hub.ts` routes commands through the existing connection and clears disconnected participants after restart. The authority gate defaults off, so normal production games do not announce or expose the draft activity. Claim reservation is serialized only within one running authority; it is **not** a durable cross-instance first-winner transaction. `confirmSniper` does not award money and must only be used by a future durable settlement host.

The production Worker routes `/ws` to one named CityWar Durable Object, but Node hosts, local/solo games, capacity overflow and any additional deployments are separate authorities. A single global competition across those instances has not been implemented. The current periodic city and account writes are independent, and cannot establish exactly-once reward delivery after a crash. Do not pay a $250,000 reward through the existing periodic snapshots and call it atomic.

## Validation

- `npm run test:sniper-contracts`: verifies default-disabled behavior, shared contract identity, acceptance, travel-area validation, setup delay, malformed aim, single in-memory claim, no early payout, wrong claimant, expiry, disconnect and snapshot behavior. These are deterministic authority tests; test setup sets positions directly and does not prove the playable journey.
- Client/server/worker typechecks pass. Existing City War tests: 879 passed. Security tests: 67 passed.
- No performance measurements, two-browser gameplay session, rooftop visual review or real-device validation have been performed for this feature.

## Remaining work before release

- Integrate the database settlement with the host, revision-aware progress writes, in-memory account reconciliation and recovery. Test real concurrent independent-host claims and crash points. Determine guest and overflow eligibility without splitting the competition.
- Integrate scheduling and event-driven global broadcasts, acceptance UX, map navigation, and cleanup for all online game states.
- Build and verify real city-connected rooftops, access transition, animated NPC target and unobstructed authoritative fictional hit validation. Candidate coordinates still require rendered-world, access and navigation verification.
- Create and validate actual character/equipment setup and alignment, scope, desktop/touch controls, sensitivity/accessibility, firing feedback and a brief skippable non-graphic local cinematic. None exists yet for this feature.
- Test with multiple independent browser sessions, persistence failures, latency and physical mobile devices. Measure whole-frame performance and report average, 1% low and frame-time distributions separately from network latency.

### Further geometry validation

The authority now fails closed when a shot cannot be checked against server-owned building geometry. `walls.clear3D` intersects the segment with decoded footprint boundaries and heights; tests cover blocking, roof clearance, a descending ray, corner touches, collinear walls and invalid coordinates. This uses extruded footprints rather than rendered meshes and does not account for other occluders.

The original coordinates failed: Meridian had 67 embedded target samples and Glass 34; all 121 sampled sightlines were obstructed for both. New candidate coordinates pass `node --experimental-strip-types --no-warnings tools/sniper/audit-locations.mjs`, which checks 121 points along each route against the authority footprint data. This is only a preflight: it does not establish playable rooftop access, target navigation, rendered-world alignment, furniture or other occluders.

### Database settlement foundation (not deployed or connected)

`supabase/migrations/20261215120000_sniper_settlement.sql` defines server-only contract opening and settlement functions. Settlement locks the contract and winner's account, inserts a uniquely keyed award and updates the existing bank and ledger in one database transaction. A retry returns the original winner. An economy revision guard rejects an older progress upsert rather than silently replacing a reward. The host currently does not preserve or reconcile that revision, so invoking settlement now could stop ordinary progress saves for that account. **Do not apply or use this migration in production until the host integration and recovery paths are completed and tested.**

`npm run test:sniper-settlement` exercises the migration in embedded PostgreSQL: retry, competing sequential claim, rollback, expiry, role permissions, stale-upsert rejection, and closing/reopening the database. It does not establish actual independent-connection race behavior, Supabase deployment behavior, or crash recovery of the running authority. A validated shot is not yet connected to the SQL functions.
