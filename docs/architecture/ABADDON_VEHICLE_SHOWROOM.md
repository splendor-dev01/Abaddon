# ABADDON vehicle showroom: architecture

There is one showroom for every place a car is chosen: the dealer, the player's garage, the impound counter, the
paint shop at a garage, and choosing a car before a job or an event. It is a real 3D scene drawn by the game's own
renderer, and every action is a command to the City War authority.

## Files

| File | Role |
|---|---|
| `src/showroom/showroom.ts` | Controller and interface: open/close, tabs, the list being browsed, gestures, keyboard, the main action, the paint sheet, compare, camera views, reveal, sounds, the per-frame update |
| `src/showroom/stage.ts` | The studio scene: room, turntable, lights, environment, the car on the deck, the camera orbit; `buildStage` / `disposeStage` / `tickStage` / `renderStage` |
| `src/showroom/catalog.ts` | The models on sale, built from `CLASSES` (specs), `PRICES` and `REP_NEED` (rules) and `ratings.json`; categories; bar normalisation; paint names |
| `src/vehicles/look.ts` | `applyLook(mats, look, color, police)`: paint finish, rims, calipers and tint on a car's named glTF materials. It is shared by the showroom, the cars in the street and other players' cars (puppets) |
| `src/vehicles/ratings-measure.ts`, `scripts/vehicles/rate.ts`, `src/vehicles/ratings.json` | The figures shown, measured by driving each class in `src/vehicles/sim.ts` |
| `src/conflict/rules.ts` | The authority: `buy` (with a look, a double-tap guard and the active car), `useCar`, `spawnSpot`, `paint`, and the view fields `activeCar`, garage `look/km/got/hd/driven` and `parked` |
| `server/hub.ts` | `use` and `paint` added to the command whitelist; `activeCar` restored from saved progress only if the car is still in the garage |

## How it fits in the game

- **One renderer.** While `S.showroom` is set, `main.ts render()` calls `renderShowroom()` instead of drawing the
  city, using the same WebGLRenderer at an exposure suited to the studio, restored after the draw. The world keeps
  updating underneath (`update()` runs as usual), so the authority, other players and the police carry on.
- **Input.** The `#showroom` overlay covers the canvas and the touch controls, so their pointer events cannot reach
  the game. `input.ts` ignores game keys while `S.showroom` is set, and the held keys are cleared on open and on close.
  Game controls come back as they were when the showroom closes.
- **HUD.** `body.sr-open` hides the game's HUD (everything except the canvas and the showroom) with
  `visibility: hidden`, so the HUD's layout and state are untouched.
- **Entry points.**
  - The U key: the showroom everywhere except the chop shop, which keeps its own counter.
  - The touch "Cars" button, shown at a trade place or when the player owns a car.
  - The dealer, garage and impound places in the world.
- **Safety exits.** The showroom closes by itself if the player takes damage, is downed or arrested, or the game
  leaves play.

## Scene and performance

- **Built on demand.** The studio is built when the showroom opens and fully disposed when it closes (geometries,
  materials, canvas textures, the PMREM environment).
- **Shared models.** Car models come from the same `protos` cache as the street (`loadCarModel`), so no GLB is loaded
  twice. Each showroom car clones only its materials, which are disposed when it leaves.
- **Neighbours only.** Only the current car's model and its two neighbours' models are requested.
- **Phones.** On touch devices (`LITE`) the key spot casts no shadow; a soft blob under the car stands in for it.
  On desktop one 1024² spot shadow updates per frame. The game's existing frame governor and 60 Hz cap on phones
  still apply.
- **Hidden tab.** A hidden tab stops `requestAnimationFrame`, so the showroom stops drawing with the game.

## State and authority

The client holds only what it is browsing and previewing (`SR`). It never decides what anyone owns or pays.

| Action | Command | The authority checks |
|---|---|---|
| Buy | `{t:'buy', cls, color, look}` | at the dealer; reputation; garage space; not in a car; credits; not within 3 s of the last buy; the look is sanitised (`cleanLook`) |
| Use vehicle | `{t:'use', id}` | owned; active; on foot; not wanted; not impounded; nobody driving it; the delivery fee; once every 15 s. It finds a spot within 40 m of the player that is clear of buildings, cars, police and roadblocks. The previous car leaves the street |
| Drive (already here) | none (the car is within 40 m) | entering is the normal `veh` command, checked against ownership |
| Paint | `{t:'paint', id, color, look}` | owned; at a garage or the dealer; something changed; nobody else driving; no police watching; credits. A new colour takes the car off the police's description |
| Release, upgrade, insure, sell | existing V5 commands | unchanged |

**Purchase safety**
- The first press arms the button for 4 s and the second sends it.
- While a command is pending, every action button is disabled.
- With no answer in 8 s the interface clears and says so: nothing is charged without an answer, because the
  authority only charges when it answers yes.
- The authority's 3 s gap refuses a duplicate buy.

**Persistence**
- The garage (with `look`, `km` and `got`) and `stats.activeCar` are part of the saved progress (`cleanGarage`, and
  the hub's progress save).
- Reloading the page brings back the same garage and active car.

**Other players**
- Parked owned cars appear in the view's `parked` list, with their paint and wheels, as puppets for everyone else.
- Driven cars carry their look with the driver.

## Figures

The figures are measured, never typed in. `measure(spec)`:

| Figure | How it is measured |
|---|---|
| Top speed | full throttle until the car stops gaining (90 s cap) |
| 0–100 km/h | time to reach 100 km/h from rest |
| 100–0 km/h | braking distance from 100 km/h to rest |
| Cornering grip | the highest steady speed held on a 40 m circle by a PI steering driver, as lateral g |

`tests/vehicle-sim.test.ts` re-measures every class and fails if `ratings.json` is stale.

Bars are normalised to the range of the catalogue, and inverted where less is better. Police cars show their
figures but are marked "Police service only: not for sale".

## Gestures

| Input | Effect |
|---|---|
| Drag that starts on the car (middle of the screen) | turns the turntable; coasts, then auto-rotation resumes |
| Drag that starts beside or below the car | slides the car with the finger; past 18% of the width it changes car |
| Fast horizontal flick anywhere (<300 ms, >60 px, mostly horizontal) | changes car; leaves no spin |
| Pinch or mouse wheel | zoom within limits set by the car's length |
| Double tap | reset the view |
| ← → / A D, + −, 1–5 (360°/front/side/rear/wheel), P (paint), Enter (main action), Esc (close sheet / showroom) | keyboard |
