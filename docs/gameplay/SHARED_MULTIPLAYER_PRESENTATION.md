# Shared gameplay and multiplayer presentation

## Authority and reconciliation

The authority decides shots, ammunition, selected weapon, reload progress and launcher endpoints. The shooter waits for accepted shot results before presenting gunfire, recoil, civilian reactions and launcher projectiles; rejected requests do not show a shot. Pending requests retain their firing-time weapon, aim and projectile muzzle, so a late response cannot fire the weapon selected afterward or correct the wrong magazine. Equip requests draw immediately but firing waits for acknowledgement and the matching authoritative selection. Reload presentation is cancelled on rejection, and tube-fed shotguns credit completed shells on authority ticks so firing can interrupt a reload with a shell already loaded.

Observers get shot weapon identity, visible empty-action state, and reload start and generation, but not private magazine or reserve counts. Remote reloads begin at the authority's elapsed time without replaying old sounds, and stop when the server reports interruption or completion. Shot counters for a previous weapon are not replayed on a newly equipped weapon. Existing projectile trajectories and damage remain server-decided.

## Verification

- `tests/shared-shooter-browser.mjs`: delayed accepted and rejected shot acknowledgements, switching before an acknowledgement, and ammunition and recoil isolation on a rendered client.
- `tests/shared-multiplayer-browser.mjs`: a rendered observer and independent real-server WebSocket shooter; shotgun shots, reload, interruption, switching, observer weapon and private-ammo checks. This is **not** a two-rendered-browser test: two software-rendered Chromium clients together exhausted the sandbox and stalled.
- Existing P-9, K-7 and S-12 browser tests and both launcher browser tests passed; all eight weapon network tests passed. City War 879/879, Node server 78/78, Cloudflare 81/81, client/server/worker typechecks and build passed during this phase.

The automated browser runs use software rendering. They do not establish physical-device performance, subjective audio quality, or behavior under real-world latency, loss, and disconnection. Two simultaneously rendered clients still need a higher-capacity environment for end-to-end validation.
