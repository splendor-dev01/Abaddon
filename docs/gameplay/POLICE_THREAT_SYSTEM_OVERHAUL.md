# Police threat overhaul — work in progress

The requested overhaul is incomplete. Automated suites now pass, but live gameplay and the complete graphics/performance request have not been validated. Deployment of this incremental work must not be interpreted as completion of those requirements.

## Previous behavior
The authority created three routine patrols, pursued players for low heat, and used self-reported pedestrian offences and faction-linked conditions to build police attention. Incident officers could target nearby uninvolved Destroyers. Release and bribery could leave wanted state behind.

## Implemented so far
The shared authority now records bounded, deduplicated and decaying threat evidence. Minor client reports cannot by themselves identify a suspect. A validated bank operation and authoritative fire/blast damage can generate evidence; dispatch requires major identified evidence. Units start away from the suspect and use last sightings with line-of-sight recognition. Clearing a case removes targeted cars and roadblocks while retaining incident receipts. Separate public event evidence is saved with the city; district totals and exceptional emergency announcements are derived from it. Location-based investigation cars can respond to reported district incidents without pursuing a suspect, with an expiry and district cooldown. Reported operation progress can alert Heroes without a police pursuit. Release, arrest, pursuit give-up and lie-low use the same cleanup. These changes are preliminary and not a complete implementation of the requested design.

## Verified locally
- `npm run test:police-threat`: passes focused authority checks for passive players, self-reports, arson, deduplication, score decay, save/reload, bank escalation, dispatch and cleanup. The test positions players directly for setup; it is not a live gameplay or multiplayer test.
- Client, server and worker TypeScript checks pass. `npm run build:cloudflare` passes with the existing large-chunk warning.
- Vehicle tests: 46 passed; frame-summary and road-marking tests pass. Security tests: 67 passed. War tests: 32 passed.
- Node WebSocket integration: 78 passed, 0 failed on the latest successful run. Cloudflare Worker integration: 81 passed, 0 failed. Both include real scripted clients, a minor store operation without an automatic chase, captures, prison and reconnect/restart. These are automated scripted clients, not a human gameplay session.
- `npm run test:citywar`: 879 passed, 0 failed after replacing outdated immediate-patrol and low-heat pursuit assumptions. The serious bank operation, response, pursuit, arrest, prison and mission outcomes are still exercised.
- `npm run test:building-stream`: incremental and synchronous building meshes had identical geometry in a browser test (19 steps, three batches); this is correctness, not a device-performance result.

## Required before release
- Validate location-based level-2 investigations and public-emergency response in real gameplay, including multiple concurrent incidents, routing and cleanup. The current response is a single car per affected district, not a complete emergency-services simulation.
- Review event attribution, evidence quality and all destruction/casualty paths; client-only civilian reports are not authoritative casualties. The current camera/witness approximation is not a full witness system.
- Exercise all operation types and reward paths with natural player inputs; the automated City War and scripted multiplayer suites pass, but do not cover every actual gameplay situation.
- Verify bribe and served releases, old incident reactivation, escape, roadblocks, multiple suspects, disconnect/reconnect, storage, multi-client consistency and citywide escalation with end-to-end tests.
- Exercise the working game with real player inputs and multiplayer; validate police visibility, pathing, station dispatch, identification and cleanup in gameplay. Deployment status is tracked separately from this report; the checks above do not verify a production deployment.
