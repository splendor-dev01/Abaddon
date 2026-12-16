# R-16 assault rifle presentation (phase 5)

The R-16 retains its automatic authoritative fire rate, ammunition, spread, movement and hit rules. Its presentation adds burst-dependent rifle recoil and weapon climb, alternating lateral impulses, reduced aimed recoil and frame-independent recovery. The existing camera and movement system handles aimed fire and firing on the move. Bolt cycling is visible on shots. Magazine motion and synchronized cues distinguish tactical reloads from empty reloads, which also operate the bolt; switching weapons cancels pending reload presentation. The replicated empty-action state exposes no exact ammunition.

Rifle shots use the rifle-calibre casing, muzzle flash, short pooled light and existing rifle-specific synthesized shot with a burst-safe playback level. Cosmetic impact sampling stops at represented ground or buildings and does not invent an impact in open air; hits remain authoritative.

## Verification

- `tests/rifle-presentation.test.ts`: burst build and recovery, frame-independent decay, aimed and alternating recoil, magazine phases, and tactical/empty cues.
- `tests/rifle-browser.mjs`: real input and solo authority, firing while moving (10 shots, shot sounds, flashes, lights and rifle casings), recovery, both reloads, cancellation, ground impact and no phantom open-air impact.
- `tests/rifle-visual-browser.mjs`: rifle stance, firing and reload frames rendered and inspected. `tests/camera-gameplay-browser.mjs`: actual right-button rifle aiming, FOV 58 to 47.56 and back, aimed movement and rifle fire.
- `tests/rifle-network.test.mjs`: real server with two WebSocket clients, all 30 rounds observed, empty and reloaded state replicated without private kit, reload lockout and impossible fire rate enforced.
- P-9 and K-7 unit and network regressions, K-7 and eight-weapon browser presentation regressions, client/server/worker typechecks, production build and diff whitespace checks passed. City War 879/879, server 78/78 and Cloudflare 81/81 passed. The build reports the existing large-chunk warning.

The browser checks used software WebGL; multiplayer was checked with protocol clients rather than two rendered browsers. Subjective speaker quality and physical-device performance were not measured. No deployment was made.
