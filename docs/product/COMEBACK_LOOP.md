# N16: the come-back loop

The owner's goal: "not to make them feel like they have another WORK to do, rather a game they enjoy playing is
waiting for them and they immediately want to go and play it." Short sessions, a clear reward, nothing lost by
missing a day.

## What ships

| Piece | Where | What it does |
|---|---|---|
| One-tap Play | Home screen (`#cQuick`, `src/ui/play-ui.ts`) | A big **PLAY** button at the top of the home screen. One tap enters the city and asks the authority for today's first featured play that is not yet at three stars. The three featured plays are tappable cards with today's stars. |
| Plays | `src/conflict/comeback.ts` | Eight short plays (3 to 6 minutes) built on systems that already exist: 11th Avenue sprint, Hell's Kitchen loop, Theatre District drift, Speed trap, Box run (Destroyers) / Clean sweep (Heroes), Landmark hunt, Rush shift (jobs). |
| Stars | `starsFor`, `needOf` | 1 to 3 stars from the authority's own measure: event time against the event's par and gold (or drift score), the fastest speed-camera reading, or a count of its own stats (boxes, landmarks, jobs). Today's best stars per play are kept; replaying only adds stars you did not have today. |
| Pay | `finish` | $60 a new star, doubled on the day's featured plays, paid through the ledger (`econ.ts pay`). |
| Unlock ladder | `LADDER`, `climb` | Lifetime stars unlock real things, once each: $250 (3), **Graphite** colourway (6), title *Midtown Regular* (10), $750 (15), **Gold Leaf** colourway (21), 10% off any home (30), the GL-40 launcher (42, or $1,250 if already owned), title *Headliner* (56), **Midnight Chrome** colourway (75), $5,000 (100). The colourways go into the wardrobe (`stats.shop.looks`) and are not for sale in shops; the home discount applies at the realty office (`stores.ts homePrice`). |
| Featured days | `featuredFor(day)` | Three plays a day from a deterministic seed of the UTC day number: the same for every player all day, different the next. |
| No streak penalty | `rules.ts daily()` | The old day streak, which reset after a missed day, is gone. Each new day played pays $50; coming back after two or more days away pays a $300 welcome back. Nothing is ever taken away. |
| In the city | `play-ui.ts` | A strip under the war bar with the play, progress and clock (and Quit); the objective pinned on the map (start line, nearest camera, box or landmark); a results card with stars, best, pay, unlocks, **Play again** and **Next**; a Quick play section at the top of Activities. |
| Session summary | Home screen | Back on the home screen: plays finished, stars and cash gained this session, and how far the next unlock is. |

## Authority and trust

- The client sends only `{t:'play', k:'go', id?}` or `{t:'play', k:'quit'}` (whitelisted in `server/hub.ts`
  `COMMANDS`). There is no command to report a result: extra fields such as a measure or stars are ignored (tested).
- Measures come from what the authority already decided: `tickRun`'s event time and drift score, `soloMove`'s camera
  speed from accepted positions, and stat counters bumped by its own rules.
- A play in progress lives on the player (`p.play`) and is not saved: a reload ends it with no loss.
- `stats.cb` (today's stars, bests, unlocks, title, plays done) travels with the account and is restored through
  `cleanCb`, which keeps only known ids and sane numbers. `stats.stars`, `stats.days` and `stats.lastDay` are numeric
  and restored by the hub's numeric loop.

## Tests

`npm run test:citywar` section "N16: the come-back loop" (33 checks): featured plays stable for a day and changing
across days; star thresholds for timed, scored and counted plays; forged results ignored; one play at a time; three
stars ends a counted play; pay per new star with the featured double; no double claim on a replay; time up pays
nothing and takes nothing; quit; an event finish only counts for its own play; ladder rungs granted once (cash,
colourways, title, discount, GL-40); star looks cannot be bought; a new day lets a play count again; one tap never
repeats the play just done; `cleanCb` rejects junk; the play is in its owner's view only. The launch section checks
the day bonus and the welcome back.

Browser (production build, headless Chromium, PC 1280x720 and phone 844x390): home screen with PLAY and the three
featured plays; one tap enters the city with a play running and its pin set; quit; a Box run (Destroyer) and a
Landmark hunt (Hero) started from Activities, completed by the authority's own stat counter (the test bumped the
stat the rules count, a shortcut for walking to three boxes), results card with three stars, +$360 / +$180 and the
$250 unlock; Next starts another play; back home shows the session summary. No page errors.

## Tuning notes

- Drift star thresholds (300 / 800 / 1600) are first guesses from the scoring formula, not from play data. Tune them
  once real players have driven the course.
- Event plays need a car; the strip says how far the start line is.
