# Combat, presence and crowd fixes

## Changes

- Remote fighters' client-side invulnerability now counts down after revival. Previously the remote update returned before decrementing it, so their visual hit detection could ignore melee indefinitely. Combat authority still checks faction, state, reach, facing, walls, shields, armour and health; disconnected people are not valid melee or gun targets.
- Vehicle impacts against an opposing player on foot are resolved by the authority from an accepted, recent movement segment. Damage uses measured speed, with per-target cooldown, and does not accept a client damage amount. Stale position intervals and samples exceeding the car's speed limit are ignored. Movement sampling is approximate and does not provide full lag compensation.
- The minimap reads all active shared-city participants from the authority's view, rather than only nearby rendered actors. It uses green for heroes and red for villains. Distant markers clamp to the edge. Coincident and edge-clamped dots are packed into separate nearby screen positions, so offsets are approximate rather than exact world coordinates. The packing was tested for 80 coincident players, matching the current server capacity.
- The connection hub sends removal IDs in incremental states; clients remove departed actors on the next received update. The existing socket close marks the player offline while retaining persisted progress and sentence state. An open idle tab sends heartbeats, and the idle timeout is 120 seconds to tolerate throttled timers. A suspended or disconnected browser cannot be guaranteed present: detection of a broken connection is bounded by the transport/timeout, not instantaneous.
- Nameplate scale reduced from 0.5 to 0.26. Desktop weapon HUD shows context-sensitive mouse and keyboard controls.
- The artificial cheer and boo sounds were replaced with layered CC0 recordings: a small group shouting “Yay!” and a medium crowd cheering, or a small and a large crowd booing. Their sources and credits are in `public/assets/audio/crowd/CREDITS.md`. The layers start together. Text reflects the generic recording; it does not falsely claim to chant a player's arbitrary name. This is not a custom synchronized name chant; subjective in-game listening and mix verification are still needed.

## Validation

- `node --experimental-strip-types --no-warnings tests/combat-presence.test.ts`: both factions' melee, melee weapon, gun and swept vehicle impacts; disconnected target rejection; repeated leave/rejoin invalidation; 25 in-process connections and full roster; map filtering.
- `tests/combat-ui.test.mjs`: browser check for remote immunity expiration, nameplate scale, desktop help text, and audio decode. Uses software-rendered Chromium, not actual device/subjective audio quality or a natural multiplayer match.
- White Hero gameplay smoke passed; City War 879/879, server 78/78, Cloudflare local runtime 81/81, security 67/67, vehicles 46/46, war 32/32, police threat, client/server/worker typechecks and Cloudflare build passed.
- No physical-device test, 25-person online soak or natural-input multi-browser combat session was completed. Do not infer production frame rates, perfect hit registration or immediate detection of a silent network failure from these tests.

## Follow-up

Production checks for PR #19 reported Cloudflare Workers and Vercel success. The marker-packing and layered-crowd follow-up is separately tested; 80 coincident dots remain distinct and all four audio files decode in Chromium. The marker adjustment is visual and does not change authority positions.
