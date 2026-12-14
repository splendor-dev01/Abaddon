# The Strip and things to do alone

Rules: `src/conflict/strip.ts`, `src/conflict/solo.ts` (run by the authority: in the page for solo play, in the Node
hub and in the Cloudflare Durable Object online). In the game: `src/vehicles/strip-ui.ts`, `src/ui/solo-ui.ts`, the
Activities sheet (Tab / I, or the Activities button) under "On your own" and "Cars". Credits are in-game only:
nothing here is bought with real money or paid out as real money.

## The Strip: street races for stakes

- **Where.** 12th Ave, northbound roadbed, from just north of W 32nd St to short of W 40th St (600 m). Four lanes,
  chequered start and finish lines, a gold beam at the start. Parked cars and through traffic are kept off the course;
  from the lobby to the flag people on foot wait at the kerb instead of crossing, and anyone caught mid-crossing runs
  for the kerb. The course's traffic lights are not enforced while a race is on. Cross-street traffic still crosses.
- **Lining up.** Drive to the start line, stop, pick a stake (100 to 2,500) and how many bots (none to three). The
  stake is held by the authority. A bot's stake is matched by the house. Other players with a car can join the lobby
  for the same stake (taking a bot's place on a full grid) until the host starts the lights or 20 s pass.
- **Bots.** They race the measured acceleration curve of a car class (`src/vehicles/strip-times.ts`, measured in the
  game's own physics) at a pace set from the host's car, with a human reaction time. Each human win against bots
  makes the next bots a little quicker; each loss, a little slower.
- **Checks.** A car that rolls more than 4 m before green is disqualified (its stake stays in the pot). A car that
  covers ground faster than its class can (beyond 12% for engine upgrades) is disqualified. Leaving the corridor for
  1.5 s, or the car, is a DNF. 60 s is the limit.
- **Pay.** The first human across the line takes the pot. If a bot wins, the house keeps it. If nobody finishes,
  humans who were not disqualified get their stakes back. The house pays a player at most 15,000 credits a day in bot
  stakes; player-only races have no cap. Top five times go on the board.

## Five things to do alone

| Activity | What you do | Who decides | Pay |
|---|---|---|---|
| Signal boxes (tags) | Destroyers spray their mark on the grey signal boxes at 22 Midtown corners; Heroes scrub them clean. 3 s standing at the box. The boxes stay as they are for everyone: a slow tug of war that needs nobody else online. | The authority checks the side, the distance to the corner, that the player stays on foot at the box for 3 s, the fresh-paint lock (3 min) | 25 credits a box, once per box per 20 min, 20 a day |
| Speed cameras | Drive past one of 8 cameras on the long avenues as fast as you dare. | The speed is the authority's own (from accepted positions, never above what the car can do); the client sends no number | +40 to the bank for a personal best, +150 for a camera record; top five per camera |
| Landmarks | Find 17 real Midtown landmarks (Times Square, Bryant Park, Carnegie Hall, the Intrepid, ...). | Being within 35 m, by the authority's position | +100 to the bank each, +1,500 for all |
| Businesses | Buy one of six made-up corner shops with credits; it fills a safe by the hour (capped at 6 hours); go back to empty it. | Buying and collecting only in person; takings computed by the authority from its own clock | 90 to 280 credits an hour, by shop |
| Rank | Twenty ranks from Newcomer to Midtown Royalty. | Experience is counted from stats the authority already keeps (jobs, operations won, races, Strip wins, tags, landmarks, camera bests, shops bought, ...); no command sets it | 50 × the new rank, to the bank, once per rank |

What a player has found, bought and clocked travels with their account (inside the saved stats, cleaned on load:
`cleanSolo`). Who holds each signal box is part of the city's saved state.

## Tests

- `npm run test:citywar`: "The Strip: drag races for stakes on 12th Ave" and "Solo: tags, speed cameras, landmarks,
  businesses, rank" (refusals, escrow, pay, caps, cheating attempts).
- `npm run test:vehicles`: the race curves match the physics.
- In a browser (headless Chromium, SwiftShader, the game clock stepped by the test): a full race against two bots,
  won in 19.86 s against 21.52 and 22.11 s (the measured curve for the SUV is about 19.8 s), the pot paid, no
  pedestrian hit on the course; a box sprayed, a landmark found, a shop bought, a camera clocking 89 km/h with its
  flash and record. Frame rates under SwiftShader are not performance numbers.
