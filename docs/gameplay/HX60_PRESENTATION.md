# HX-60 machine gun presentation (phase 8)

The HX-60 retains the authoritative purchase requirement, 100-round box, fire rate, ammunition, spread, damage and movement rules. Its existing nine-kilogram carried weight and weapon movement factor make movement heavier than the R-16. Sustained fire adds accumulating, recoverable weapon and camera pressure, alternating lateral impulses and reduced aimed recoil; neither recoil presentation nor the effects decide hits.

The procedural weapon now has a hinged feed cover and visible linked belt. Reload presentation opens the cover, removes and replaces the ammunition box, places the belt and closes the cover, with corresponding hand targets and animation-relative sounds. Cancelling the reload removes future cues. Sustained shots use rifle-calibre casings, muzzle flashes, a short pooled light, bounded machine-gun-specific audio and cosmetic surface-sampled impacts with no fabricated open-air impact.

## Verification

- `tests/machinegun-presentation.test.ts`: recoil accumulation and frame-independent recovery, aimed/alternating recoil, box/belt/cover phases, cues, weight and spread comparisons.
- `tests/machinegun-browser.mjs`: real-input solo firing while moving, actual movement multiplier 0.7728 versus 0.93 for an R-16 loadout, 14 shots/sounds with flash/light/casings, recoil recovery, full and empty box reloads, box/cover/belt stages, cancellation and ground/open-air impact checks. Ownership was seeded in the local test fixture.
- `tests/machinegun-network.test.mjs`: real server and two protocol clients; seeded ownership for the shooter, unowned loadout rejected, 100 shots observed, empty/reload lockout enforced, full reload, impossible fire rate rejected and private ammo retained.
- `tests/machinegun-visual-browser.mjs`: held, shot and reload frames captured and inspected. Eight-weapon browser smoke and prior-weapon unit regressions passed. Client/server/worker typechecks, build and diff check passed; City War 879/879, server 78/78 on standalone retry and Cloudflare 81/81 passed. The first server run failed an unrelated incident-travel scenario; the standalone retry passed. The build retains its existing large-chunk warning.

Browser checks used software WebGL; multiplayer was checked with two protocol clients rather than two rendered browsers. Subjective speaker quality and physical-device performance were not measured. No deployment was made.
