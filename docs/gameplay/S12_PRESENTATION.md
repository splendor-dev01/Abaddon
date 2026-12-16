# S-12 pump shotgun (phase 6)

The S-12 retains its heavy weapon recoil, shotgun-specific synthesized report, multi-pellet authority and pump cycle. The pump sound begins with the stroke and a spent hull emerges at the current ejection port partway through the stroke. The blast now includes a short pooled muzzle light; cosmetic pellet impacts sample represented surfaces rather than fabricating open-air impacts. Shell insertion is repeated per shell, with the visible shell following the support hand and one cue per insertion.

The authority credits completed shells on each tick, carrying fractional progress forward. Firing may interrupt a tube reload when a shell is available, retaining the other loaded shells; switching also retains completed shells. The client stops the reload pose and remaining cues on interruption. Observers animate while the authority reports a reload and stop when that flag clears; exact ammunition remains private. Magazine-fed reload behavior is unchanged.

## Verification

- `tests/shotgun-reload.test.ts`: fractional shell timing, incremental reserve accounting, fire interruption, limited reserve, weapon switch, insertion cues and hull delay.
- `tests/shotgun-network.test.mjs`: real server and two protocol clients; seven observed shots, incremental shell credits, fire interruption retaining ammunition, full reload and private kit.
- `tests/shotgun-browser.mjs`: real-input solo shot, heavy camera kick, flash/light/report, moving pump and delayed hull, shell following the hand, incremental reload and firing interruption, refill, switch cancellation and surface/open-air impacts.
- `tests/shotgun-visual-browser.mjs`: shotgun stance, firing and reload frames rendered and inspected. Eight-weapon browser presentation smoke and P-9/K-7/R-16 unit and R-16 network regressions passed.
- Client/server/worker typechecks, production build and diff whitespace check passed; City War 879/879, server 78/78 and Cloudflare 81/81 passed. The build retains its large-chunk warning.

Browser checks used software WebGL; multiplayer was checked using two protocol clients, not two rendered browsers. Subjective speaker quality and physical-device performance were not measured. No deployment was made.
