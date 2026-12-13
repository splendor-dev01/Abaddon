# ABADDON vehicle showroom: test report

Everything below was executed on 2026-12-13 against the production build (`npm run build`, served by
`vite preview`). Nothing is reported that was not run.

**Browser setup:** headless Chromium (Playwright) with SwiftShader software rendering. The frame rates of that
renderer are not representative of any real device, so no performance figure is claimed from it.

## Automated suites

| Suite | Result |
|---|---|
| `npm run test:citywar` (rules, including the new section "showroom: buying with paint and wheels, using a car, the paint shop") | 302 passed, 0 failed |
| `npm run test:vehicles` (including "showroom ratings match the physics") | 44 passed, 0 failed |
| `npm run test:server` (Node authoritative server) | 60 passed, 0 failed: alone, alone with the bribe-escape branch forced, and in 3 runs side by side under load (after the walk-helper fix below) |
| `npm run test:war` | 32 passed, 0 failed |
| `npm run test:security` | 57 passed, 0 failed |
| `npm run typecheck`, `typecheck:server`, `typecheck:worker` | clean |

### What the new rules tests check (`tests/citywar-rules.test.ts`)

**Buy**
- Buying with a finish, rims, calipers and tint: kept on the car and in the garage; the new car becomes the one in use.
- Out-of-range options fall back to stock, and unknown fields are dropped.
- A second buy straight after (a double tap) is refused and costs nothing. A buy a few seconds later works.
- The look survives the saved garage (`cleanGarage`).

**Use vehicle**
- Refused for a car that is not yours, and while wanted.
- Brings the car within 40 m for the delivery fee, at a place clear of building footprints and of other cars.
- Sends the previously used car back to the garage.
- Costs nothing when the car is already beside you.
- Refused when repeated straight after.

**Paint**
- Refused in the street.
- Refused when nothing changed.
- Charged at a garage; a new colour stops matching the police description.
- Refused with too few credits, taking nothing.

**View**
- Reports `activeCar` and the look, and lists the parked car with its paint for everyone (multiplayer visibility).

## In-game browser runs

The script, kept in the session scratchpad, plays through the following steps:
1. Enters the game, gives the test player credits and reputation, and stands at Westside Motor Mart.
2. Opens the showroom: with the U key on desktop, or the touch "Cars" button on phones.
3. Waits, drags the car, swipes beside it, and goes with the arrow keys to the sports car.
4. Opens the paint sheet and picks colour, matte, bronze rims, red calipers and dark tint.
5. Tries the wheel and front views, then compare.
6. Buys (press, then confirm), and tries a duplicate buy.
7. Waits through the reveal, closes, moves 400+ m away, opens the garage and presses Use vehicle.

| Check | Desktop 1280×720 | Phone portrait (Pixel 7) | Phone landscape 915×412 |
|---|---|---|---|
| Opens (U key / touch button) | yes (U) | yes (touch button) | yes (touch button) |
| Auto-rotation (turntable angle grows with time) | 0.18 → 0.64 rad over 3 s | yes | yes |
| Drag on the car turns it and does not change car | yes (same car, angle 1.61) | yes | yes |
| Swipe beside the car changes car | Hatchback → Van | yes | yes |
| Arrow keys reach the sports car | yes | yes | yes |
| Paint, finish, rims, calipers, tint previewed on the 3D car | yes (screenshots) | yes | yes |
| Confirm, then buy: credits 30,000 → 26,200 (3,800) | yes | yes | yes |
| Bought car's look stored by the authority (`fin 2, rim 3, cal 1, tint 2`) | yes | yes | yes |
| Duplicate buy straight after refused | yes | yes | yes |
| After buying: My garage tab, the car "In use", main action "Drive" (car 8 m away on the lot) | yes | yes | yes |
| Closing restores the game; the bought car is in the street on the lot with its look | yes | yes | yes |
| Use vehicle from far away: car placed 27 m from the player, 50 credits taken, showroom closes, car active | yes | yes | yes |
| Page errors / console errors | none | none | none |

## Bugs found by these runs and fixed

1. **Confirm button.** The confirm window was timed separately from the label. A second press after 4 s could
   arm the confirm again while the button still read "Confirm". The button now does exactly what it says.
2. **HUD over the showroom.** The game's HUD showed through. It is now hidden while the showroom is open, and
   restored on close.
3. **Washed-out paint.**
   - The studio reflected three's bright RoomEnvironment, and AgX tone mapping turned deep red pink.
   - The studio now has its own dark environment with softboxes, and renders with Neutral tone mapping. The city's
     tone mapping and exposure are restored after every studio frame.
4. **Portrait camera too close.** The car was cropped. The camera now stands back to fit the car's length, the car
   sits above the figures, and the ceiling ring is left out on tall screens.
5. **Prev/next with one car.** The arrows showed for a single car because `display:flex` beat `[hidden]`. Fixed.
6. **Arrow icons invisible.** Fixed by restructuring the buttons.

7. **Police search wandered (found while re-running the suites; a V4 bug, not the showroom's).** With no
   description on file, a unit's sweep was centred on its own previous sweep point, so the search drifted away from
   the sighting. It also used `Math.random`, so the test was flaky: it failed 2 times out of 5. The sweep now stays
   round the sighting and uses the authority's seeded random numbers. 6 runs in a row then gave 302/302.

8. **Server test walk helper (pre-existing flakiness).**
   - Under load, `test:server` sometimes failed at "Get to the storefront first". The last pushed commit (f584f01)
     failed the same way in a side-by-side run.
   - Cause: the bodega's site point sits on the building's edge, so the walker's last step is refused as "blocked"
     about 2 m short. After 6 replans the walker gave up.
   - The helper now treats "stopped by the wall within 3 m of the target" as arrived. The server still checks the
     distance when the player acts.

## Screenshots (`docs/testing/showroom-screens/`)

| File | What it shows |
|---|---|
| `desktop-dealer.jpg` | Dealer: the sports car on the turntable, figures, Buy |
| `desktop-wheel-view.jpg` | Wheel detail view after choosing bronze rims and red calipers |
| `desktop-garage-compare.jpg` | My garage after the purchase: "In use", Drive, compare against the muscle car |
| `phone-portrait-dealer.jpg` | Pixel 7 portrait |
| `phone-landscape-dealer.jpg` | Phone landscape |
| `phone-landscape-paint.jpg` | Phone landscape with the paint sheet open |

## Not covered, or limits

- **Real devices.** No real phone or GPU was used. Frame rate, thermals and memory on real devices were not
  measured.
- **Persistence after reload.** The saved garage keeping its look is tested at the rules level (`cleanGarage`). The existing
  server suite covers progress surviving a restart. The hub restoring `activeCar` (only if the car is still owned) is
  in `server/hub.ts`, but no test exercises it. No browser reload against
  the deployed Worker was done in this run.
- **Multiplayer.** Visibility is covered by the rules test (the `parked` view with its look) and the existing V6
  puppet path. No two-browser session was run for the showroom specifically.
- **Favourites.** There is no favourite-car marker. Collection identity is shown as spaces used, models collected,
  km driven per car and in total, and the car in use.
- **Rarity.** Not shown, because the economy has no rarity.
