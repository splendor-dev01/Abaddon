# Camera and aiming work

The first-person references inform a closer over-the-shoulder framing rather than replacing the game's third-person locomotion. The aim camera blends distance and field of view separately from the player's preferred wheel zoom; scope presentation is gated on the transition and hidden during the kill camera. The current gun movement multiplier remains authoritative to the existing client movement system; no weapon accuracy or server damage calculations were changed. Local left-shoulder and reduced-shake options are available in Settings.

A sampled boom with clearance probes pulls in immediately at represented building geometry and eases back out. The local character is hidden when the camera is inside the head. Aim assist checks represented building geometry from both camera and player before selecting a target; the existing server remains authoritative for line of sight and damage. This is sampling, not exact mesh collision; geometry missing from `buildingAt` and surfaces thinner than the sampling interval cannot be guaranteed. Visual presentation, moving shots, screen edges, cover transitions, real mobile input, performance and multiplayer behavior still require in-game acceptance.

## Verification (2026-12-14)

- `node --experimental-strip-types --no-warnings tests/camera-aim.test.ts`: passed (zoom/FOV transitions, scope switching, mode reset, frame-rate consistency, boom and visibility sampling).
- `npm run build`: passed after the visibility and scope-overlay fixes.
- City War rules 879/879, security 67/67, vehicles 46/46; server and worker typechecks passed. Gun-presentation cue tests passed.
- Browser crashes on the first attempts coincided with six abandoned Vite processes consuming roughly 1.6 GB and exhausted file watchers. They were stopped, and Vite now ignores local asset-source and research folders. The precise crash cause was not independently established.
- `tests/camera-aim-browser.mjs`: passed after resource cleanup, exercising the loaded scene, controlled boom collision, camera math, preferences and blur handling.
- `tests/camera-gameplay-browser.mjs`: passed in solo mode with real browser right-button aim, keyboard orbit and movement, wheel zoom, firing through the local authority, holstering, and a rendered game frame. Simulation steps were driven explicitly because software WebGL is slow. Mouse look was exercised by direct handler in the integration smoke, not established as a reliable natural pointer-lock motion test.
- `tests/camera-touch-browser.mjs`: passed with emulated touch taps on real aim controls, scoped and unscoped transitions, and a real local-authority loadout change. The test revealed and fixed the scope-overlay selector (`#scope`, not `.scope`). A nearby business card was dismissed before tapping as a player would.
- `tests/camera-live-browser.mjs`: passed with the actual game loop and rendering, without WebGL context loss; software rendering was very slow, so this is not device performance evidence.
- These are Chromium/software-rendered solo tests. Real-device visual comfort, natural pointer-lock mouse movement, mobile hardware, multiplayer behavior and collision coverage outside the represented building geometry remain unverified.
