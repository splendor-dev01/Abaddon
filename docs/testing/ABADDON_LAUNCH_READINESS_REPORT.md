# ABADDON launch readiness report

December 2026. Every result below comes from a run made for this report. Browser runs used headless Chromium with
SwiftShader (software graphics), so they show behaviour, not frame rates. Nothing here is a performance or device
compatibility claim.

## Verdict

| Question | Answer | Evidence |
|---|---|---|
| Can the game launch today, with what exists? | **Yes**, for solo play and for an online city of up to 80 players at a time | the tests and browser runs below |
| Does a lone Hero or Destroyer have things to do? | **Yes**: jobs, races, the car trade and showroom, robberies (Destroyers), and now City Pulse surprises every 1–2½ minutes for either side | rules tests, browser run |
| Is anyone left on a dead screen if the online city is full or down? | **No**: they are told and moved to a solo city with bots | browser runs (full and unreachable) |
| Can players clip and share moments? | **Yes**: automatic highlight clips and manual clips; Share where the browser can share video files, Save (download + caption copied) everywhere else | browser runs, MP4 files produced |
| Can the online city hold 1 million players in a day on the free plan? | **No.** The free plan covers about 110 player-hours of online play a day (see the launch plan). Solo play has no such limit: it runs on the player's device and the game files are static | Cloudflare pricing page |

## Automated tests (run on this commit)

| Suite | Command | Result |
|---|---|---|
| Rules (authority) | `npm run test:citywar` | 407 passed, 0 failed; the City Pulse section also passed with 6 other random seeds |
| Server security, accounts, city cap, pulse in state and saves | `npm run test:security` | 65 passed, 0 failed |
| Vehicles | `npm run test:vehicles` | 44 passed, 0 failed |
| Global war | `npm run test:war` | 32 passed, 0 failed |
| Network game (real WebSocket players against the Node server) | `npm run test:server` | 60 passed, 0 failed |
| Typechecks: game, server, worker | `npm run typecheck`, `typecheck:server`, `typecheck:worker` | clean |
| Production build | `npm run build` | built |

What the new checks cover:

- **City Pulse** (`tests/citywar-rules.test.ts`): bots alone get none; the first comes 40 s after a player is in
  the city; it is announced; the next waits 60–140 s; never the same kind twice in 80 draws; all four kinds come up;
  some are Rare and a few Jackpot; bags and crates land on streets inside the district, never in a building, 120–350 m
  from the player. A Destroyer who reaches the bag gets its credits and police heat; a Hero carries it, drops it
  where they go down, picks it up and is paid 130% at the precinct. A crate is a real weapon, cannot be taken from
  30 m, ends the pulse when picked up, and is cleared if nobody reaches it. Hot lap and rush hour multipliers apply
  only to what they name and only while they last. A finished pulse leaves the view.
- **City cap** (`tests/citywar-security.test.ts`): a city of two refuses a third player with code 4503 and does not
  add them; a player already inside can reconnect while it is full; once someone leaves, the next gets in.
- **Pulse on the wire**: the state the hub sends carries the pulse; a saved city restores it.

A bug found by these tests and fixed: picking up a crate's gun when already carrying the same gun (which takes its
rounds) ended the pulse silently instead of announcing the find.

## Browser runs

Desktop 1280×720 and a Pixel 7 profile in landscape (915×412). Screenshots: `docs/testing/launch-screens/`.

| Check | Desktop | Phone (landscape) |
|---|---|---|
| Enter the city through the normal menu, solo | yes | yes |
| A pulse appears: alert, chime, pill with kind, place, distance and countdown | yes ("Lost courier bag · 6th Ave & W 54th St · 321 m · 3:27") | yes |
| Rare tag on a rare pulse | yes ("RARE · Weapons crate") | — |
| The beam is drawn where the pulse is | yes, after a fix (below) | yes |
| A Destroyer reaches the bag: the authority pays (+240 / +177 / +196 credits in three runs), banner "You got it" | yes | yes |
| An automatic highlight clip follows | yes: MP4 (H.264), 24.4 s, 720×406, plays | yes: MP4, 20.7 s, 640×288, plays |
| Clip card with preview; Share hidden where the browser cannot share files; Save downloads the file | yes (file saved and opened) | yes |
| N key makes a clip on demand | yes | yes (Clip button) |
| No page errors | none | none |
| Online city full (server capped at 1, one player inside) | moved to solo with 15 bots in under a second; message "The online city is full right now…" | — |
| Online city unreachable | moved to solo after about 10 s; message "The online city cannot be reached…" | — |
| Normal online join | connected, the local bots left | — |

Fixed during these runs:

- The pulse beam (and the existing job/event beams) faded into the city's haze to a pale column that read as a
  building. Markers now ignore fog.
- On phones the clip card covered the minimap and the World/Wardrobe/Settings row, and the Clip button covered the
  street name. The card now sits top-centre, and the Clip button sits in the World/Wardrobe/Settings row.
- Portrait on phones shows the game's existing "rotate your phone" screen. The game is played in landscape.

## Known limits (honest list)

- **Capacity.** One online city (one Durable Object), 80 players at a time by default. Over the free plan's daily
  quota, online play fails until 00:00 UTC and everyone plays solo. Running more cities at once, or a bigger quota,
  needs Workers Paid, which needs the owner's approval.
- **Clips** are video only (no game sound). They are made by the browser's own encoder; how that affects frame rate
  on a given phone has not been measured on real phones. Settings → "Record highlight clips" turns recording off.
  Browsers without `MediaRecorder` or canvas capture show no Clip button.
- **Share** opens the phone's share sheet only where the browser supports sharing video files. Elsewhere the clip is
  saved and the caption with the link is copied.
- **City Pulse online** runs on the server like everything else; one pulse at a time for the whole city.
- The automated network test (`test:server`) has had an intermittent failure in a scripted walk that predates this
  work (commit f584f01). It passed on this run.
