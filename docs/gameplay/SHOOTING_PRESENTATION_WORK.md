# Shooting presentation work in progress

This is an incremental pass, not a completed shooting overhaul. The three supplied vertical clips were sampled visually at five-second intervals (and the short pistol clip at one-second intervals); they show first-person camera/weapon presentation. They have not been examined frame by frame or subjectively auditioned. The existing game uses a third-person camera. Neither the supplied clips nor outside footage or audio are included in the game.

## Changes in this pass

- Reload sound cues for all eight firearms use the current presentation clock rather than scheduling an entire reload in Web Audio. A rejected reload or a weapon switch removes future cues. Reload clocks continue while a character is hidden or dancing. Shell-loading cues follow shell count, and the launcher and machine-gun cues are distinct from magazine-fed guns.
- GL-40 barrel and foregrip hinge at the breech during reload, with the muzzle socket attached to the moving barrel.
- RK-9 warhead remains absent after firing until the presentation reload completes, rather than reappearing on a fixed timer even without a reload.
- Pump shotgun and bolt-action rifle hulls eject during their action cycle from the weapon's current port, even if the shooter has moved. Switching away before ejection discards the hull.
- None of these presentation changes alter authoritative weapon stats, ammo, hit decisions, or reload rules.

## Validation and outstanding work

`tests/gun-presentation.test.ts` covers the eight weapons' cue ordering and bounds, shell count, dropped frames and casing timing. `tests/gun-presentation-browser.mjs` exercises weapon models and reload clocks on a local character, the grenade launcher hinge, cancellation, a moved shotgun hull and rocket visual state in headless Chromium. The City War rules and server suites, typechecks and production build have also run. These tests are not a substitute for natural-input gameplay, real multiplayer, subjective audio, mobile testing or visual sign-off.

Remote shotgun reload presentation still estimates four shells because the remote view currently exposes only a reload boolean. The client also currently blocks firing throughout a shotgun reload even though the authority can settle a partial reload. Resolving these needs a coordinated client/server change and multiplayer coverage. First-person camera design, detailed reference/audio analysis, weapon-specific motion/visual polish, reload interruption behavior, and production acceptance across devices remain outstanding.
