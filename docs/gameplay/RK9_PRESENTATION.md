# RK-9 rocket launcher presentation (phase 10)

The RK-9 retains its existing shoulder-held stance, heavy movement and recoil, purchase requirement, ammunition, range and authoritative explosive damage. The support hand now carries a visible replacement rocket toward the tube during reload; the loaded warhead is hidden after firing and appears again after reload. The observer-visible empty-action flag lets remote rigs show the empty tube without exposing exact ammunition. Switching weapons cancels remaining reload presentation and cues.

An accepted shot produces the RK-9-specific report, front flash/light and a separate flash, light and smoke at the rear backblast socket. Backblast is presentation only; this change adds no damage mechanic. The rocket has a softened motor glow and smoke trail. Local launch presentation starts on the authority's accepted result, using the firing-time muzzle and the authority-selected, wall/range-clamped endpoint and flight time; rejected shots do not create a predicted rocket or backblast. Blast effects remain authority-event driven.

## Verification

- `tests/rocket-launcher.test.ts`: authoritative range and wall clamping, projectile flight, dry-fire and reload lockout, refill and reload cues.
- `tests/rocket-launcher-network.test.mjs`: real server and two protocol clients; seeded ownership for shooter, unowned loadout rejected, rocket observed at authority endpoint, empty/reloaded state replicated without private ammunition, dry-fire and reload lockout enforced.
- `tests/rocket-launcher-browser.mjs`: real-input solo recoil, launcher report, front and rear lights/flash, rear light exactly at the backblast socket 1.16 m behind the muzzle, projectile from muzzle toward authority endpoint, rocket insertion, full reload and cancellation. Ownership was seeded in the local test fixture.
- `tests/rocket-launcher-visual-browser.mjs`: shoulder stance, launch/backblast and reload frames captured and inspected. GL-40 browser, unit and network regressions, eight-weapon browser smoke and previous-weapon unit regressions passed. Client/server/worker typechecks, build and diff checks passed; City War 879/879, server 78/78 and Cloudflare 81/81 passed. The build retains its existing large-chunk warning.

Local launch effects wait for the authority acknowledgement, so network latency can delay their appearance. Browser checks used software WebGL; multiplayer was checked with protocol clients rather than two rendered browsers. Subjective speaker quality and physical-device performance were not measured. No deployment was made.
