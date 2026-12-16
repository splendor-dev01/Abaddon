# GL-40 grenade launcher presentation (phase 9)

The GL-40 retains its existing purchase requirement, single round, handling/movement factors, heavy recoil, authoritative flight and blast damage. The break-action barrel and muzzle hinge together; the support hand carries a visible 40 mm round into the breech, with opening, insertion and closing cues tied to the reload animation. Switching cancels remaining reload cues. The launcher shot uses the GL-specific synthesized report, muzzle flash, pooled light and brief smoke.

The local GL projectile is created on the authority's accepted shot response, starting at the recorded firing-time muzzle and using the server's range- and wall-clamped endpoint and flight time. Rejected shots do not create a projectile. This avoids a predicted visual flying through a wall or bursting somewhere other than the authority's blast. Other players' flights remain driven by replicated shell state. Projectile glow uses a radial texture rather than a visible rectangular sprite. The blast remains driven by the authoritative blast event, never by the visual projectile.

## Verification

- `tests/grenade-launcher.test.ts`: authoritative launch, range and wall clamping, shell flight, dry-fire/reload lockout, refill and reload cues.
- `tests/grenade-launcher-network.test.mjs`: real server and two protocol clients; seeded ownership for the shooter, unowned loadout rejected, projectile observed at the clamped authority endpoint, dry-fire/reload lockout, refill and private ammunition.
- `tests/grenade-launcher-browser.mjs`: real-input solo firing, recoil, muzzle flash/light, launcher report, projectile from muzzle moving toward authority endpoint, break-action opening, round insertion, refill and cancellation. Ownership was seeded in the local test fixture.
- `tests/grenade-launcher-visual-browser.mjs`: launcher holding, firing and reload frames rendered and inspected. Eight-weapon browser smoke and earlier weapon unit regressions passed. Client/server/worker typechecks, build and diff checks passed; City War 879/879, server 78/78 and Cloudflare 81/81 passed. The first Cloudflare run hung at reconnect and was terminated; a standalone retry passed. The build retains its existing large-chunk warning.

Projectile visuals are acknowledged rather than speculative, so network latency can delay their appearance. Browser checks used software WebGL; multiplayer was checked with protocol clients rather than two rendered browsers. Subjective speaker quality and physical-device performance were not measured. No deployment was made.
