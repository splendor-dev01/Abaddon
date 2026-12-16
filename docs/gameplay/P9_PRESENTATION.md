# P-9 presentation

The P-9 keeps the existing original ABADDON model and two-hand third-person IK, adapted to the supplied first-person reference rather than copying footage or assets. The lower-amplitude weapon kick, immediate slide travel, last-round lock, short muzzle flash and pooled warm light, casing ejection, material effects and synthesized spatial shot sound run with the player's existing camera and the server-authoritative shot rules. The P-9 miss tracer and impact now terminate at the first represented solid on the displayed segment; open air does not generate a fake ground impact. The nearby-business card temporarily hides while aiming or fighting, without changing buying or dismissal behavior.

Tactical and empty reloads use different magazine, support-hand, slide and sound cues. Only the empty reload operates the slide. A switch or rejected reload cancels the presentation clock. The server sends an empty-slide presentation flag for other players without disclosing their exact ammunition; remote shot, empty and reload states use the same gun presentation. Ammunition, reload time, rate and hits remain authoritative.

## Verification

- `tests/pistol-presentation.test.ts`: slide timings, reload phases and cues, open-air/solid impact sampling.
- `tests/pistol-browser.mjs`: natural keyboard select, fire and partial/empty reload through the solo authority; actual slide, flash, casing, generated audio-buffer playback, magazine phases, interruption and no phantom open-air impact. Last-round setup adjusts the solo authority's ammo for the test; the subsequent shot and reload use normal commands.
- `tests/pistol-visual-browser.mjs`: rendered and inspected aimed and firing frames; verifies nearby card is hidden while aiming. Images are test artifacts under `.cache`, not production assets.
- `tests/pistol-network.test.mjs`: two real WebSocket clients against the Node authority verify fire/reload validation, observer shot and empty-slide state, and private exact ammo.
- `tests/gun-presentation-browser.mjs` and `tests/gun-presentation.test.ts`: other weapon cue/animation smoke; City War rules 879/879, security 67/67, server 78/78 and Cloudflare 81/81 (both standalone retries passed after concurrent runs timed out in unrelated incident travel), client/server/worker typechecks and production build passed.

Browser rendering was software Chromium, with deterministic update stepping for the detailed input checks; no physical-phone or subjective audio-listening claim is made. Impact coverage uses the collision geometry available to the game, not a precise mesh raycast. Real network commands and replicated observer state were tested; two rendered multiplayer clients and actual speaker quality were not assessed. Nothing here changes the paused sniper-contract work.
