# K-7 compact SMG presentation (phase 4)

The K-7 now has sustained, recoverable burst pressure with alternating lateral camera impulses and reduced aimed recoil. The held weapon reflects that pressure; its bolt cycles on shots. Tactical reloads remove and insert the magazine; empty reloads also operate the bolt and play its cue. Switching weapons cancels the animation and pending cues. Automatic shots use the existing authoritative rate, ammunition, spread and hit rules. The observer-visible empty-action flag contains no exact ammunition count.

Muzzle flashes, a short pooled light, pistol-calibre casings and bounded shot audio are emitted during bursts. Cosmetic impacts sample represented ground/buildings only up to the tracer endpoint, avoiding invented open-air impacts; authoritative hit decisions are unchanged. The existing aim and locomotion system handles movement while firing.

## Verification

- `tests/smg-presentation.test.ts`: pressure accumulation, frame-independent decay, aimed and alternating recoil, magazine phases and both reload cue sequences.
- `tests/smg-browser.mjs`: real keyboard fire while moving produced 15 shots, 15 shot sounds, repeated flashes/lights/casings, camera recoil and recovery; tactical and final-round empty reloads, switch cancellation, ground impact and no open-air phantom impact passed.
- `tests/smg-visual-browser.mjs`: aimed, shot and reload frames rendered and inspected in software WebGL.
- `tests/smg-network.test.mjs`: real server and two WebSocket clients; all 32 shots observed, empty state replicated without private kit, dry-fire and reload lockout enforced, reload completed, impossible fire rate rejected.
- P-9 and eight-weapon presentation regressions, P-9 network, client/server/worker typechecks and production build passed. City War 879/879, server 78/78, Cloudflare 81/81 passed. Build still emits the existing large-chunk warning.

Browser rendering used software WebGL. Network verification used two protocol clients, not two rendered multiplayer browsers. Subjective audio quality and physical-device performance were not assessed. No deployment was made.
