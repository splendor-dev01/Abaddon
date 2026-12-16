# L-50 marksman rifle presentation (phase 7)

The L-50 retains the existing authoritative single-shot cadence, ammunition, spread, damage and hit rules. Scoped aiming uses the existing zoom, scope overlay and aimed movement. The rifle has a heavy shot response, a phased lift/pull/push/close bolt cycle with the support hand reaching for the action, and a delayed casing emitted at the current ejection port. Tactical magazine reloads and empty reloads use separate cues and animation; an empty reload includes a bolt cycle. Switching cancels pending reload cues. Observers receive only an empty-action flag, not exact ammunition.

Shots use the marksman-specific synthesized report, bolt mechanism sound, muzzle flash and brief pooled light. Cosmetic impacts sample represented surfaces along the shot rather than inventing an open-air impact; hit decisions remain authoritative.

## Verification

- `tests/marksman-presentation.test.ts`: bolt phases, magazine motion, reload cue ordering and casing delay.
- `tests/marksman-browser.mjs`: real-input scoped aim (FOV 58 to 18.56 and back), shot recoil and sound, flash/light, delayed casing, bolt travel/lift, both reload types, cancellation and ground/open-air impacts.
- `tests/marksman-network.test.mjs`: real server and two protocol clients; five shots observed, empty/reloaded state propagated without private kit, reload lockout and fire-rate rejection.
- `tests/marksman-visual-browser.mjs`: scope and reload rendering captured. Eight-weapon browser presentation, shotgun authority and earlier-weapon unit regressions passed. Client/server/worker typechecks, build and whitespace checks passed; City War 879/879, server 78/78 and Cloudflare 81/81 passed. Build retains the existing large-chunk warning.

Browser checks used software WebGL; multiplayer was checked with protocol clients rather than two rendered browsers. Subjective speaker quality and physical-device performance were not measured. No deployment was made. The separate default-off live sniper-contract feature was not changed or deployed.
