# City War

City War is ABADDON's main mode. Destroyers start crimes in Midtown Manhattan, civilians panic and call 911, the police
respond, the Heroes are alerted, and whoever wins each incident moves the city's control. Captured Destroyers go to a
prison where they serve a sentence, bribe a guard or break out.

The playable area is the streamed Midtown district only. It is not the whole of Manhattan.

## The loop

1. **Incident.** A Destroyer stands at a marked storefront and presses **F**. The four sites (`SITES` in
   `src/conflict/rules.ts`) are:

   | Site | Location | Incident |
   | --- | --- | --- |
   | Corner bodega | 9th Ave & W 44th St | store robbery |
   | Midtown Mercantile Bank | 7th Ave & W 42nd St | bank robbery |
   | Forty-Seventh Gem Exchange | W 47th St & 6th Ave | gem theft |
   | Transit plaza | 8th Ave & W 41st St | takeover |

   At most two incidents run at once, and each site has a cooldown.
2. **Civilians and police.** Pedestrians near the site run, hide or watch. After `call911` seconds a civilian calls
   911. Patrol cars then drive from the precinct along the street graph, with sirens. The officers take positions and
   fire at Destroyers they can see. If they are beaten, backup is sent and the Heroes are alerted.
3. **Objective.** For a robbery, Destroyers work at the site until the loot is out, then carry it to the getaway van
   and hold there. For a takeover, they hold the plaza. A carrier who is downed drops the loot, and anyone can pick it
   up. A Hero who returns it to the site wins the incident.
4. **Down and arrest.** At 0 hp a Destroyer is down. A Hero (hold **F** next to them) or an officer can arrest them.
   Transport to the Midtown Detention Center follows. A Destroyer nobody arrests gets back up after `downTime`.
5. **Prison.** The sentence is `CFG.sentence` (240 s by default; set `CITYWAR_SENTENCE` on the server). From a
   cell, a prisoner can:
   - **Serve the sentence** and be released at their base.
   - **Bribe the guard** by the office door. The price is in-game credits and falls as the sentence runs down. It
     works with some chance, which drops after repeated attempts. If it works, the back door opens for 45 s. If it
     fails, the prisoner loses half the price, gets 60 s added to the sentence, and the guard won't talk for 120 s.
   - **Dig out.** Find a tool in the yard and dig at the drain while no guard sees you. Patrol positions depend
     only on time, so every client sees the same guards. A fight at the weight bench pulls the guards over for a
     while. Once the tunnel opens, every prisoner can use it for 30 s.
   - Escapers are **wanted** for a while. Getting caught digging costs sentence time and the tool.
6. **City control.** Each finished incident moves Manhattan's control (from -100 for the Destroyers to 100 for the
   Heroes) by the type's weight. The city's status, history and totals are kept. Status is one of Hero-controlled,
   Contested, Destroyer-controlled, Under attack or Recovering.

Bribes and all money use in-game credits only. There are no real-money payments anywhere.

## Who decides

`src/conflict/rules.ts` is the authority. It is plain TypeScript with no imports, and it holds every rule and timer.
It is the only code that changes captures, sentences, money, escapes, incidents or city control. The game sends it
commands (`pos`, `start`, `hit`, `arrest`, `bribe`, `dig`, `distract`, `join`, `leave`) and draws the view it returns.

- **Solo** (`LocalLink` in `src/conflict/link.ts`): the authority runs in the page with bots and saves to
  `localStorage` (`abaddon.citywar.v1`). This is the default, and it is what the claude.ai artifact runs.
- **Online** (`NetLink` → `server/citywar-server.ts`): the same rules module runs in Node. A client only sends
  intents. The server checks each one before applying it:
  - movement speed;
  - prison walls and the locked back door;
  - hit range, rate and damage cap;
  - arrest range and hold;
  - who may start incidents;
  - state checks, for example no bribing outside prison;
  - duplicate or replayed command numbers;
  - side switching (locked while down, in custody or in an operation; a cooldown; team balance).

  Clients cannot register bots. Other players' money and sentences are not sent to them.

### Running the server

```bash
npm run citywar-server
```

If `dist/` exists (`npm run build`), the server also serves the game on the same port, and pages it serves connect
back to it on their own: `http://localhost:8787/` is then the online game, with no URL parameters. It sends built
assets gzipped with long cache headers (their names carry a content hash). `?server=off` gives a solo game on that
page. A game served anywhere else (Vite, the claude.ai artifact) stays solo unless opened with
`?server=ws://localhost:8787`, or built with `VITE_CITYWAR_SERVER=wss://your.host`.

### Hosting it online

The repository has a `Dockerfile` (builds the game, then runs the server on port 8080), a Render blueprint
(`render.yaml`) and a Fly.io config (`fly.toml`). Everyone who opens the host's URL plays in the same city.

#### Free setup (no payment): game files and server on separate hosts

The game is a ~35 MB download per player (browsers cache it after the first visit); the server only sends City War
state. Free server plans have small traffic allowances (Render's Hobby workspace: 5 GB a month, shared by free
services; going over suspends them for the rest of the month), so serve the game files from a static host without a
traffic cap and run only the server on the free plan.

1. **Server on Render (free, no card).** render.com → New → Blueprint → this repository (or
   `https://render.com/deploy?repo=https://github.com/splendor-dev01/Abaddon`). Note its URL, e.g.
   `https://abaddon-xxxx.onrender.com`. Opening `/status` there shows it running.
2. **Game on Cloudflare Pages (free, no traffic cap).** dash.cloudflare.com → Workers & Pages → Create → Pages →
   connect GitHub → this repository. Build command `npm run build`, output directory `dist`. Environment variables:
   `NODE_VERSION` = `22` and `VITE_CITYWAR_SERVER` = `wss://abaddon-xxxx.onrender.com` (the step 1 URL, `wss://`
   instead of `https://`). Every push to `main` redeploys. Share the `*.pages.dev` URL with players.

Any page can also join a server with `?server=wss://host` in its URL; `?server=off` plays solo.

Measured load (30 simulated players walking and sending positions 10 times a second, server on one core of a 2.3 GHz
Xeon): 11% of a core, 91 MB of memory, 5.5 KB/s sent per player. 15 players: 5% of a core, 1.5 KB/s each. State
messages are compressed (permessage-deflate) and players' slow-changing details are sent once a second, so an hour
with 30 players online sends about 0.6 GB; 5 GB covers roughly 250 player-hours a month.

Free-plan limits to know (Render):

- The server sleeps after 15 minutes without players; the next player waits about a minute for it to wake.
- No disk: the city's state (control, prisoners, credits, stats) resets whenever it restarts or sleeps.
- About 0.1 CPU: fine for typical play; 30 players all online at once sits at that limit.

Paid options remove these: a Render paid instance with the disk in `render.yaml`, or Fly.io with a volume.

- **Render (one URL)**: the blueprint also serves the game itself from the server, so its URL alone is a playable
  online game. On the free plan that spends the traffic allowance on game downloads; use the split above instead.
- **Fly.io**: `fly launch --copy-config --no-deploy`, `fly volumes create citywar --size 1`, `fly deploy`. The volume
  keeps the state. Keep one machine: the server holds the whole city in memory.

The claude.ai artifact cannot be the online game: its content security policy blocks WebSocket connections to other
hosts, so it stays solo.

| Env | Default | |
| --- | --- | --- |
| `PORT` | 8787 | HTTP + WebSocket port. `GET /status` returns a JSON status (city control, players online, live incidents); so does `/` when no game folder is served. |
| `CITYWAR_STATIC` | `dist/` | The built game to serve. Nothing is served if it has no `index.html`. |
| `CITYWAR_DATA` | `server/data/citywar-state.json` | World state and player tokens. Written every 2 s and on shutdown, atomically (temp file + rename). |
| `CITYWAR_SENTENCE` | 240 | Prison sentence in seconds (minimum 30). |
| `CITYWAR_TIME_SCALE` | 1 | Testing only: game seconds per real second. |

A player is identified by a random token kept in the browser (`abaddon.token`). Reconnecting with the same token
returns the same player, with the same sentence, money and stats. Messages are capped at 4 KB and about 60 per second
per connection. Chat is limited to one message per 1.5 s and 140 characters, with control characters and markup
stripped. Crew chat reaches only your side.

## Tests

| Command | What it covers |
| --- | --- |
| `npm run test:citywar` | Rules scenarios (81 checks): factions and balance, movement validation, a full robbery (incident, 911, police, heroes, capture, outcome), arrests, prison, bribe success and failure, dig and tunnel, distraction, takeover, concurrent incidents, side-switch exploits, persistence through `save()`. |
| `npm run test:server` | Real WebSocket clients against the server, fast-forwarded ×10 (43 or 44 checks depending on the random bribe outcome, about 1 minute): validation and anti-exploit, two Destroyers captured by two Heroes, Hero victory, disconnect and reconnect, server restart keeping prisoners and the city, locked back door, bribe (success or failure, both handled), serving a sentence, a Destroyer victory and a Hero victory running at the same time. |
| `npm run typecheck:server` | Typecheck of the server and the rules tests. |

Browser checks (headless Chromium, screenshots) were run in both modes.

- **Solo:** robbery, police, arrest, prison, bribe and escape.
- **Server:** the browser plays a Destroyer against the server, fast-forwarded ×3. A scripted Destroyer starts a
  robbery and the browser shows the alert and the police. A scripted Hero downs and arrests the browser player, who
  is moved to a cell with the server's sentence. The Hero is credited with the capture and the reward.
- **Reload:** after a page reload the browser came back as the same player. At ×3 the sentence had already run out
  by then, so sentence persistence across reconnects is shown by `npm run test:server`, not by this browser run.

## Limitations

- Hits are reported by the attacker's client. The server checks range, rate and a damage cap, but it does not
  simulate the swing itself.
- Incidents happen at storefronts. There are no building interiors.
- Players fight hand to hand. Only police officers carry pistols.
- Prisoners keep their own clothes. There is no prison uniform yet.
- Bots exist only in solo play. On the server only real players fight. Police and prison guards are simulated by the
  server in both modes.
- The claude.ai artifact can only run solo City War. Online play needs the Node server hosted somewhere reachable.
- Only Manhattan (the Midtown district) exists. Other cities and countries are not built.
