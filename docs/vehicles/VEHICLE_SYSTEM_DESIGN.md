# ABADDON vehicle system: design and audit

Status: Phase 0 (research and audit) written 2026-12-13. Implementation proceeds in the stages in section 6; each
stage's real state (working, tested, limits) is kept in section 7, not claimed ahead of time.

## 1. What the reference games do (research)

Sources are listed in section 8. "Confirmed" means stated by the publisher or by independent reviews of the released
game; anything else is marked as unconfirmed.

| Area | GTA V / Online | GTA VI (reviews, Nov 2026) | Others | Lesson for ABADDON |
|---|---|---|---|---|
| Handling | Snappy, forgiving, arcade-leaning | Confirmed by reviews: heavier, between GTA V and GTA IV; trucks heavier and slower to stop than sedans | Forza Horizon: tyre model and weight transfer drive feel; assists make it approachable | Simulate tyres and weight; tune for fun, not for a race sim |
| Taking cars | Street cars can be taken; personal cars stored, insured, recovered | Confirmed: owning a stolen car costs real in-game money; extra vehicle security. Parked-car entry variety and a tracker phone app: **not confirmed** by the reviews found | | Stolen ≠ owned; security tiers; ownership costs money and is server-checked |
| Police | Line of sight; police search the last known location; dispatch knows the colour, make and model last seen; a car swap out of sight is not recognised | Previews describe evidence and hiding vehicles mattering (unconfirmed in detail) | RDR2: witnesses must report before the law knows | Witnesses report descriptions; police search; the car stays flagged after the driver escapes |
| Variety | Classes from compacts to supercars, bikes, utility | Fuel gauges, engine indicators (confirmed) | Forza: class/performance index | Fewer, genuinely different vehicles beat many reskins |

Weaknesses worth avoiding:
- GTA V's wanted level is mostly a timer once you are out of sight. Here the car itself carries the record.
- Garages full of cars with no reason to use them. Here jobs, races and escapes need different vehicles.
- Single-player traffic that ignores the player. Here traffic reacts and remembers.

## 2. ABADDON as it is (audit of the repository)

| System | Where | What exists | Consequence for vehicles |
|---|---|---|---|
| Renderer | `src/core/renderer.ts`, `environment/look.ts` | three.js r187 WebGL, AgX, HDRI, desktop post (MSAA), phone direct render | Car materials reuse the city's PBR and env map |
| World | `world/collision.ts`, `world/streets.ts`, `data/` | Flat ground (y = 0; sidewalks 0.03 m), building footprints as 2D polygons in a 30 m grid (`forNear`, `inBuilding`, `nearestEdge`); street graph `EDGES`/`NODES` with lanes and one-way flags | The world is 2.5D, so 2D collision against footprints is exact for cars |
| Player | `combat/player.ts`, `combat/fighters.ts` | Fighter object (x, z, y, yaw, vx, vz), keyboard / joystick / touch buttons, `pushOut` against buildings and `PUSHERS` | The driver is a fighter flagged as in a vehicle; their position follows the car |
| Camera | `camera/follow.ts` | Orbit follow with building pull-in | A separate chase camera with speed-based distance and look-ahead |
| Traffic | `traffic/traffic.ts` | Cars follow street edges at a target speed, stop at signals (`updSignals`), instanced procedural bodies | V4 makes them react; V2 swaps in the new models |
| Parked cars | `world/parked.ts` | Real curb slots (NYC curb lines, hydrant rule), deterministic plan, nearest few hundred drawn, solid via `PUSHERS` | Every slot is a car that can be entered or stolen; slot index = stable vehicle identity |
| Vehicle models | `street/traffic.ts` | Procedural lofted bodies, wheels merged into the body, no interior | Not enough for a driven car: a new modelled car with separate wheels, interior, lights and steering wheel |
| Police / wanted | `conflict/rules.ts`, `conflict/citywar.ts` | Server-run incidents, police officers dispatched at `policeSpeed`, arrests, prison | Driving crimes become incidents in the same rules |
| Multiplayer | `server/hub.ts` (Node), `cloudflare/worker.ts` (Durable Object), `conflict/link.ts` | Server-authoritative City War rules; `pos` commands rejected above `maxSpeed` 15 m/s or through walls | **Must be extended first**: a player in a car would otherwise be snapped back. The server learns which car a player is in and checks car speeds |
| Persistence | Supabase (`supabase/`) | City War world state saved by the server; accounts | Vehicle ownership, history and money go to Supabase through the server only (V3, V5) |
| Mobile | `ui/input.ts`, `core/governor.ts`, `core/texcap.ts` | Joystick + buttons; frame governor; KTX2 characters | A driving control layout swaps in while driving |

There was no character-to-vehicle interaction before this work.

## 3. Physics: which engine

| Option | For | Against |
|---|---|---|
| Rapier (`@dimforge/rapier3d-compat`, ray-cast vehicle controller) | Maintained, full 3D rigid bodies, ray-cast wheels | About 2 MB minified / 0.8 MB gzipped extra (third-party figure), WebAssembly start-up on phones, and thousands of building colliders to stream. The server (Cloudflare Durable Object, free tier CPU limits) cannot afford to run it for plausibility checks |
| cannon-es | Pure JS | Unmaintained since 2022; slow with many colliders |
| **Own vehicle model (chosen)** | The world is flat with extruded footprints, so a planar rigid body with four tyre contacts, load transfer and a suspension model covers it exactly. Pure TypeScript, a few kB, the same code can run on the server, cheap on phones | We own the maintenance; no stacking or rolling over (cars stay wheels-down) |

The chosen model is `src/vehicles/sim.ts`, with no three.js or DOM dependency:
- **Body**: planar rigid body (x, z, yaw, velocity, yaw rate), mass and yaw inertia per vehicle.
- **Ride**: pitch and roll as spring-damper states driven by acceleration.
- **Tyres**: four of them. The normal load per wheel comes from static weight plus longitudinal and lateral load
  transfer (centre-of-mass height, wheelbase, track). Lateral force is linear in slip angle and saturates at μ·Fz.
  A friction circle combines it with drive and brake force, so a spinning or locked wheel loses side grip. That is
  what makes handbrake turns, power oversteer and understeer happen by themselves.
- **Drivetrain**: engine torque curve, automatic gearbox, final drive; front-, rear- or all-wheel drive.
- **Brakes**: front/rear brake balance; the handbrake works on the rear wheels.
- **Resistance**: aerodynamic drag and rolling resistance.
- **Surfaces**: rain lowers μ (the game's `ENV.rain`).
- **Low speed**: below walking pace a kinematic blend keeps parking manoeuvres stable.
- **Stepping**: a fixed 120 Hz step, independent of frame rate.
- **Collisions**: the car is an oriented box. Its corners and edge points are tested against footprints, building
  corners against the box, and boxes against parked and traffic cars. Impulse response includes friction and spin,
  and the impact speed is reported for damage and incidents.

## 4. Server authority

- The rules (`conflict/rules.ts`) gain vehicle records: id, model, colour, plate, owner, stolen flag, condition,
  driver, position.
- New commands: `enter` (a slot or vehicle id, from within reach), `exit`, and `pos` while driving, checked against
  that vehicle's top speed and the walls instead of running speed.
- Taking a car, ownership changes, money and rewards happen in the rules, never on the client's say-so. A client
  that claims a car it is not near, or a speed its car cannot reach, is refused and put back.
- High-frequency state (positions) stays in the real-time server; Supabase stores durable records (ownership,
  history, money) and is never written per frame.

## 5. Controls

| Action | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Enter / exit | F | Y | Car button (appears near a car) |
| Throttle | W / ↑ | RT | Gas pedal (right) |
| Brake, then reverse | S / ↓ | LT | Brake pedal (right) |
| Steer | A D / ← → | Left stick | Left/right pads or tilt (Settings) |
| Handbrake | Space | A | Handbrake button |
| Horn | H | LB | Horn button |
| Headlights | L | RB | Lights button |
| Camera view | V | R3 | View button |

Steering sensitivity is a setting. The phone layout keeps the centre of the screen clear.

## 6. Stages

1. **V1**: one modelled car; physics; enter/exit; collisions; chase camera; touch/keyboard/gamepad;
   speedometer; server accepts driving.
2. **V2**: classes (compact, sedan, SUV, sports, muscle, van, motorcycle, police) with real handling differences;
   damage that changes handling; lights, indicators, engine audio, tyre smoke, skid marks, drift scoring, repairs.
3. **V3**: parked security tiers, alarms, break-in, carjacking with NPC reactions; vehicle identity and history;
   ownership through the server; garages.
4. **V4**: traffic reactions and personalities; accidents; speeding, red lights, hit-and-run; witness descriptions;
   police search, roadblocks and impound; hiding that does not clear the record by itself.
5. **V5**: buying, selling, insurance, repairs, customisation; taxi, delivery and recovery jobs; races, time trials,
   drift events; driver reputation.
6. **V6**: multiplayer vehicle sync with interpolation and spatial relevance; Hero pursuits, Destroyer getaways,
   convoys.

## 7. Progress log

(Updated as each stage lands, with what was tested and what is still missing.)

## 8. Sources

- [GTA Wiki: Wanted Level in GTA V](https://gta.wiki/wiki/Wanted_Level_in_GTA_V)
- [Prima Games: GTA V evasion tips](https://primagames.com/news/grand-theft-auto-v-evasion-tips)
- [Top Gear: GTA VI review](https://www.topgear.com/car-news/gaming/grand-theft-auto-vi-review-so-it-best-game-all-time-or-what)
- [Driven Car Guide: GTA VI first drive](https://www.drivencarguide.co.nz/reviews/grand-theft-auto-vi-first-drive-a-new-chassis-but-familiar-fun/)
- [Traxion: GTA VI reviews on car handling](https://traxion.gg/grand-theft-auto-6-reviews-praise-series-best-car-handling/)
- [Sirus Gaming: GTA VI review](https://sirusgaming.com/grand-theft-auto-vi-review/)
- [IBTimes: GTA VI police and hiding vehicles (preview)](https://www.ibtimes.co.uk/gta-6-revolutionary-police-system-crime-evasion-1818769)
- [IGGM: GTA VI fuel and anti-theft trackers (pre-release)](https://www.iggm.com/news/gta-6-fuel-mechanics-anti-theft-trackers-more-racing-experience-upgrades-change-series)
- [Rapier ray-cast vehicle controller API](https://cdn.jsdelivr.net/npm/@dimforge/rapier3d@0.19.3/control/ray_cast_vehicle_controller.d.ts)
- [three.js forum: Rapier + three.js](https://discourse.threejs.org/t/physics-rapier3d-js-three-js/25610)
- [depscope: rapier3d-compat size](https://mcp.depscope.dev/pkg/npm/%40dimforge/rapier3d-compat)
