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

#### Cloudflare + Supabase (free, recommended)

One Cloudflare Worker (`abaddon-api`) serves the game files and runs the City War server. Supabase keeps the city,
player accounts and saved progress.

- `cloudflare/worker.ts`: the Worker. Game files come from `dist/` as static assets (free and unlimited on
  Cloudflare). Routes:
  - `/ws`: the online game (WebSocket).
  - `/status`: players online, city state and `saving` (`supabase`, or why saving is off).
  - `/config`: the Supabase URL and **publishable** key, which the game needs for sign-in. Both are public by design.
  - `/admin` and `/admin/api/statistics`: the private admin dashboard and its eight player statistics (a
    signed-in administrator account with a row in `admin_users`; see `docs/ADMIN_DASHBOARD.md`).
  - `POST /api/track`: the traffic beacon from the game pages — accepts only a device id, one row per device
    ever (rate-limited per address); feeds the All-Time Traffic and All-Time Players cards.
  - `/health` and `/supabase-check`: kept from the first `abaddon-api` Worker, same responses.
  - Deployed without the game files, any other path answers like the first Worker did (a welcome JSON on `/`).
- The server is one Durable Object running the same code as the Node server (`server/hub.ts` on top of
  `src/conflict/rules.ts`), so the rules have one implementation. It runs only while someone is connected.
- **Walls, sight and facing (server side).** The server uses the same building footprints as the game
  (`public/data/nyc-midtown.json`, bundled into the Worker, so the walls always match the server code that enforces
  them; `src/conflict/walls.ts`). It refuses a move that ends inside a building, cuts through one,
  or leaves the district. It refuses a hit with a building between the two fighters, or one thrown with the attacker's
  back to the target (the spinning attack hits all round). The tolerances were checked against 2,240 recorded bot
  moves from the solo game: none was refused.
- **Accounts.** Players can create an account with email and password (Supabase Auth) or keep playing as a guest. The
  game sends the Supabase access token with `hello`. The server checks it itself against the project's published
  signing keys (`server/auth.ts`: signature, issuer, audience, expiry, role). A bad token is refused with close code
  4401; it never falls back to someone else's player. Signing in for the first time keeps the guest's player, and the
  same account on another device is the same player. Players stay anonymous to each other (callsign only).
- **Saving.** The Durable Object loads the city from Supabase when it starts and saves it at most every 10 s while it
  changes, and again when the last player leaves (table `citywar_state`, one row). Account players' money and
  stats are saved at most every 30 s, only when they changed (table `player_progress`). If the city row is lost,
  account players still get their money and stats back when they return. If loading fails (wrong key, project
  paused) it keeps running but does not save, so it can never write an empty city over the saved one; `/status`
  then shows why under `saving`.
- **Traffic.** Each player gets nearby players every tick and everyone once a second; static fields (name, side,
  stats) are sent once a second only. Players silent for 30 s are disconnected (the game pings every 14 s). Offline
  players are removed after 24 h (guests) or 2 h (accounts, whose progress is saved), unless they are in prison or
  in an incident.
- `supabase/migrations/20261211120000_citywar.sql`: tables `profiles`, `player_progress` and `citywar_state`, all
  with Row Level Security. Signed-in players can read only their own profile and progress and rename only their own
  profile; they cannot write progress or the city. The public key can read nothing. Only the Worker writes, with the
  secret key.
- `wrangler.jsonc`: the Worker's config (`keep_vars` keeps variables set in the dashboard). `npm run build:cloudflare`
  builds the game so it connects to `/ws` on its own host.

**Settings**

| Name | Where | What |
| --- | --- | --- |
| `SUPABASE_URL` | Worker variable | `https://<ref>.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | Worker variable | the publishable key (`sb_publishable_…`), public |
| `SUPABASE_SERVICE_KEY` | Worker **secret** | a secret key (`sb_secret_…`): only in Cloudflare, never in the game, chat or repository |
| Site URL, Redirect URLs | Supabase → Authentication → URL Configuration | the game's address, for the confirmation email link |

**Setting it up from scratch**

1. Supabase: create a project. SQL Editor → run `supabase/migrations/20261211120000_citywar.sql` (or
   `supabase db push`). Authentication → Sign In / Providers → Email on.
2. Cloudflare: connect the repository to the Worker (Workers & Pages → the Worker → Settings → Builds → Connect →
   GitHub, this repository, branch `main`). Build command `npm run build:cloudflare`, deploy command
   `npx wrangler deploy`. Every push to `main` then builds and deploys the game and the server together, on
   Cloudflare's build machines (free plan: 3,000 build minutes a month; a build takes about a minute). From a
   computer, `npm run build:cloudflare` then `npx wrangler deploy` does the same.
3. Set the three settings above (`npx wrangler secret put SUPABASE_SERVICE_KEY` for the secret).
4. `https://<worker>.workers.dev/status` should show `"saving":"supabase"`.

Free-plan limits (Cloudflare's docs; Supabase's pricing page):

- **Cloudflare requests: 100,000 a day**, reset at 00:00 UTC; past it, new connections fail until the reset. Each
  connection is one request and every 20 messages from players count as one; messages to players are free. The
  game sends its position 5 times a second while moving and once every 10 s standing still, so one moving player
  uses about 900 requests an hour: 30 players moving all the time ≈ 3.7 hours of play a day, more in practice since
  players stop, sit in prison or watch. Workers → the Worker → Metrics shows the count.
- **Cloudflare duration: 13,000 GB-s a day.** The server uses 128 MB while anyone is connected: up to 28 hours a
  day, so this never runs out with one city.
- **Supabase: 500 MB database, 5 GB egress a month, 50,000 monthly active users**; the city is one row of a few
  hundred KB at most. A free project **pauses after a week with no activity**: open the Supabase dashboard and
  restore it (the Worker keeps running meanwhile but does not save; `/status` says so).
- **Supabase's built-in email sends only to the organization's team members**, a few emails an hour (2 on this
  project), so other players cannot confirm new accounts with it. Either set up custom SMTP (Authentication → Emails
  → SMTP settings; several providers have free tiers) or turn off "Confirm email" (Authentication → Sign In /
  Providers → Email). Supabase warns that the second lets anyone sign up with an address they do not own. Guests
  can play without either.
- The Workers Paid plan ($5/month) lifts the request limit if testing grows.

Tested locally: `npm run test:cloudflare` runs the network test against the Worker in wrangler's local runtime with
a stand-in for Supabase's REST API and signing keys (`tests/mock-supabase.mjs`): 50 or 51 checks, including a
restart that reloads the city, accounts, and progress coming back after the city row is lost. The migration was
dry-run on the real project inside a rolled-back transaction before it was applied.

Tested live (2026-12-11), against the deployed `abaddon-api` with the real Supabase project:

- Every route answered as described; `/status` showed `"saving":"supabase"`.
- Two headless browsers ran the game (served locally, `?server=wss://abaddon-api…/ws`). One signed in through the
  game's account panel, the other played as a guest. Each saw the other, and a walk along a street was seen by the
  other player within 0.25 m.
- The guest then reloaded and signed in, and kept the same player.
- A forged sign-in token was refused (4401).
- A raw client that skipped the game was refused when it stepped 0.46 m into a building, teleported 300 m, or left
  the district; the server kept its last legal position.
- The database then held a profile per account (created at sign-up) and the server-written progress of both
  accounts, and the city was saved when the last player left.
- Row Level Security from outside: the public key could neither read nor write any table. A signed-in player saw
  only their own profile and progress, could not write progress or read the city, and could rename only their own
  profile.
- The test accounts were deleted afterwards.

#### Render + Cloudflare Pages (older free setup): game files and server on separate hosts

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

## One shared city

Everyone who plays online is in the same city, wherever they are in the world: the Worker sends every connection to
one Durable Object (`idFromName('city')`), and every player receives every other online player, of both teams.

- **Name tags.** Each other player has a tag over their head: their name on a dark pill edged in their team's colour,
  with HERO or VILLAIN above it. Tags keep a fixed size on screen (a little larger up close) and show up to 300 m away.
- **Map.** Heroes are green dots and villains red, with a white ring for real players. Players beyond the edge of the
  minimap stay on its rim, in their direction, so everyone in the city is always on the map. The Map button opens a
  zoomed-out map with names; tap it to close.
- **Who is here.** The pill on the right counts the heroes and villains online; tap it for the list. The feed and a toast
  announce each player who joins (and their team) and each who leaves.
- **Spawning.** New players (and respawns, releases and side switches) enter at a random clear street spot within
  150 m of their team's base (`CFG.spawnR`), outside every building, so people who join together are spread out and
  never stand inside each other.
- Players who left are not sent to the others (the server keeps them, and their sentences run), except prisoners still
  serving and anyone a live operation still names.

## Street fighting and phones

**Controls.** WASD/joystick move, J punch, K kick, L elbow, H headbutt, E skill, Q dodge, Space jump. On a phone the
same moves are on-screen buttons (Punch, Kick, Elbow, Head, Skill, Dodge, Jump) with the joystick on the left; the
game asks for fullscreen and locks to landscape on the first tap, and shows "turn your phone sideways" in portrait.

**Passers-by.** Any blow hits pedestrians as well as opponents. A pedestrian who is hit gets a health bar over their head,
and then either runs away or fights back (about a third fight, until they drop below 30% health). Pedestrians bleed when
hit; one beaten to death falls, a blood pool spreads under them and the people around run. Bodies are cleared after a
minute once the player is far away.

**Who decides.** The street crowd is simulated on each player's device, so other players do not see your crowd. A
pedestrian punching you back is reported with the `hurt` command: it can only hurt the sender, is capped at 10 and is
rate-limited to one blow per 0.5 s. Your attacks go to the others in the position message (`a`, a sequence number and
the move), so they see you punch, kick, elbow or headbutt; damage between players still goes through `hit` on the
authority.

**Quality and smoothness.** Every device starts on high (phones on a phone-sized high profile). High keeps the long
view, shadows and full textures; what it cost most for least was trimmed: the shadow map is redrawn every 2nd frame
(3rd on phones) instead of every frame, trees are in 160 m cells so far ones skip the shadow pass, parked cars cast
their shadows from boxes within 70 m instead of their full models, 40 full-body people instead of 64. Measured in a
browser: about 3.65 million triangles per frame on average instead of 6.4 million. The frame governor never switches the
preset mid-run any more (that recompiled every material, a visible pause); it lowers the resolution, then redraws shadows
less often, and gives both back when there is headroom. Block streaming uses the same small time slice on every preset.

**Strikes.** The motion-capture clips give each move its rhythm; the limbs are then aimed so each blow lands where a real
one would, at full extension the moment the damage is dealt: punches fully extended at head height with the shoulder and
hips turning in; the kick chambers the knee to hip height and snaps the leg out straight at waist-to-chest height; the
elbow cocks out and swings through at face height with the forearm folded; the headbutt grabs with both hands, pulls
back and snaps the neck and head forward with a step in (src/characters/pose.ts).

**Phones: memory.** Phones give a browser tab far less memory than a desktop, and the full game came to about 400 MB of
textures, enough for Chrome to drop the page (a blank grey tab). On touch devices every texture is scaled to at most
512 x 512 pixels in area (src/core/texcap.ts; `?texcap=off` turns it off for comparison), only two passer-by bodies are
loaded instead of six, and if the 3D context is still lost the game says so and reloads in a lighter mode (no shadows,
a smaller crowd and draw distance, 320 x 320 textures). The loading screen is painted from index.html itself and the
fonts no longer block the first paint, and any startup error shows on the loading screen with a Reload button. Every tap
outside fullscreen asks for fullscreen and landscape again.

**Phones.** On touch devices the game uses the low preset with fewer pedestrians, cars and trees, a shorter draw
distance, no antialiasing, and lets the frame governor drop the resolution further (to 45%).

## Weapons, armour and loadouts

Every player carries a loadout: a melee weapon, a sidearm and a primary, and armour by body part. The numbers are in
`src/conflict/arms.ts`, shared by the authority and the game.

| Weapon | Class | Damage | Range (full / max) | Rate | Magazine / reserve | Reload |
| --- | --- | --- | --- | --- | --- | --- |
| KX-7 combat knife | melee | 26 | 2.2 m reach | 0.42 s | | |
| Riot baton | melee | 34 | 2.7 m reach | 0.78 s | | |
| P-9 service pistol | sidearm | 19 | 14 / 45 m | 0.2 s, semi | 15 / 60 | 1.45 s |
| K-7 compact SMG | primary | 13 | 12 / 40 m | 0.07 s, auto | 32 / 128 | 1.9 s |
| R-16 assault rifle | primary | 19 | 30 / 95 m | 0.105 s, auto | 30 / 120 | 2.35 s |
| S-12 pump shotgun | primary | 9 pellets x 11 | 6 / 26 m | 0.85 s, pump | 7 / 35 | 0.52 s a shell |
| L-50 marksman rifle | primary | 78 | 120 / 220 m | 1.35 s, bolt | 5 / 25 | 3.1 s |

Armour: patrol and ballistic helmets (head), soft body armour and a plate carrier (torso), an armoured tactical suit
(torso, arms, legs), hard-knuckle gloves, knee and thigh guards, combat boots. Each piece protects its body zones by a
share (at most 70% in total on a zone), has durability that what it stops wears down, and weighs something: above 6 kg
carried, every kilogram slows the player by 1.6%, down to 78% at most. The plate carrier is 7.5 kg.

**Who decides.** The client says only "I fire at this target, facing this way" (`shoot {to, ry, aim}`). The authority
checks the weapon in hand, the round in the magazine, the reload, the draw time and the fire rate (a budget refilled by
its clock), range, the aim cone and the line of fire through the buildings, then rolls the hit from the weapon's spread
at that distance (worse moving, better aimed), the body zone, the damage with its range falloff and the zone multiplier,
and the armour's share and wear. Ammunition, reloads (`reload`), slot changes (`equip`), drops and pick-ups are all
the authority's. The loadout (`loadout`) can only change at the player's base, at a supply depot, or in the 30 s after
entering the city, and not within 5 s of being hurt. A Destroyer who fires is wanted by the police for 30 s.

**Supply depots.** Two, at street corners, from the street grid (`src/conflict/arms.ts` `DEPOTS`): 10th Ave and
W 46th St, and Madison Ave and E 45th St. A ring marks them in the street.

**On the street.** Someone who goes down drops their primary and a box of rounds. Weapons and boxes lie in the street
for 3 minutes (40 at most); F picks one up.

**In the game.** The weapons are original models (`tools/weapons/build_weapons.py`, Blender, about 13,000 triangles
for all seven, 195 KB compressed). The characters hold them with two-bone arm IK on top of the motion capture: the right
hand on the grip, the support hand on the handguard (the pump on the shotgun), the upper body turned into a rifle
stance, the head down on the stock when aimed; low ready when not fighting. Recoil kicks the weapon and the camera;
the pistol slide and the bolts cycle, the shotgun pumps and the marksman rifle works its bolt after every shot; reloads
take the magazine out and put a new one in from the belt (the shotgun loads shell by shell). Muzzle flashes, tracers and
ejected casings come from small pools; fire, reload, dry-fire and switch sounds are synthesized (WebAudio) and fall off
with distance. Armour pieces are part of each character model (`tools/characters/armor.py`) and are shown as worn; a
helmet hides the hair. Everyone sees everyone's weapon, shots, reloads and armour from the authority's view.

**Controls.** Desktop: left button or J fires (hold for automatic fire), right button aims (over the shoulder; the
marksman rifle looks through its scope), R reloads, 1-3 pick the melee weapon, sidearm or primary, 4 or X the fists,
G drops the weapon in hand, F picks up, B opens the loadout. Phone: with a gun in hand the Punch button becomes Fire
(hold), Elbow becomes Aim (toggle) and Head becomes Reload; the weapon chips above the ammunition count switch weapons.
Aim assist picks the enemy closest to the crosshair (a wider cone on touch screens). Bots in solo play carry the same
loadouts and shoot through the authority like anyone.

## The global war

Every operation in Midtown also counts toward one war between the factions that never resets (research and plan:
`docs/product/ABADDON_GLOBAL_CONFLICT_RESEARCH.md`; audit: `docs/product/ABADDON_CURRENT_STATE_AUDIT.md`).

- **Only decided outcomes score.** The authority reports what it decided (`Authority.onWar`): an incident it
  resolved, an arrest, an escape, Midtown changing hands. The server's ledger (`server/war.ts`) turns these into
  points. No client message becomes points.

  | Outcome | Points |
  | --- | --- |
  | operation won (shared between the winning players who took part) | the incident's control value: store 10, gem 18, takeover 22, bank 25 |
  | the same, with no human on the other side | half |
  | a Hero arrests a Destroyer (same pair once per 15 min) | 2 to the Heroes |
  | a Destroyer bribes or breaks out (once per 10 min) | 2 to the Destroyers |
  | Midtown changes hands (control past ±30) | 50 to the faction |

  Bots, police arrests and bot-only skirmishes score nothing. Each player can bring their side at most 60 points a
  day as a guest, or 150 with an account. Solo play has no war at all.
- **Players see it.** The command screen shows both totals, the operations won, arrests and escapes, and the latest
  world history. After an outcome, each player who earned points gets a toast ("+12 war points for the Heroes · Bank
  robbery"), and everyone gets the history line in the feed.
- **It never resets.** The totals are kept apart from the city. On Cloudflare they live in Supabase `world_war` and
  `world_history` (migration `supabase/migrations/20261213120000_global_war.sql`). The server adds to them through
  `war_commit()` at most every 10 s, and only when something scored. Triggers refuse any update that lowers a total and
  any delete. If loading the war fails, the server does not commit until it loads. The Node server keeps the same data
  in `war.json` next to its state file (`CITYWAR_WAR`).
- **Public read.** `GET /war` (Worker and Node server) returns the totals and the latest 30 history rows. Supabase
  allows anyone to read both tables and nobody but the server's secret key to write them.

## Tests

| Command | What it covers |
| --- | --- |
| `npm run test:citywar` | Rules scenarios (144 checks), with weapons (loadouts, ammunition, reloads, fire rate, each weapon's damage by distance, hits the client cannot invent, armour wear, melee weapons, pick-ups): factions and balance, movement validation, a full robbery (incident, 911, police, heroes, capture, outcome), arrests, prison, bribe success and failure, dig and tunnel, distraction, takeover, concurrent incidents, side-switch exploits, persistence through `save()`. |
| `npm run test:security` | Server-side checks (57): walls (inside a building, cutting through one, out of the district, a building corner), hits through a building, facing and the spinning attack, sign-in tokens (valid, other key, expired, wrong issuer, anonymous, bad user id, forged user, `alg: none`, key caching), guest-to-account, saved progress, nearby-only updates, idle disconnect, stale-player cleanup. |
| `npm run test:server` | Real WebSocket clients against the server, fast-forwarded ×10 (47 or 48 checks depending on the random bribe outcome, about 2 minutes). The scripted players walk along the streets, since the server refuses moves through buildings. Covers validation and anti-exploit, two Destroyers captured by two Heroes, Hero victory, disconnect and reconnect, server restart keeping prisoners and the city, locked back door, bribe (success or failure, both handled), serving a sentence, a Destroyer victory and a Hero victory running at the same time, and accounts (guest to account, a second device, forged and expired tokens refused). |
| `npm run test:cloudflare` | The same network test against the Cloudflare Worker in wrangler's local runtime, saving to a Supabase stand-in (`tests/mock-supabase.mjs`; needs `npm run build:cloudflare` first). It adds saved progress: only account players are saved, and after the city row is deleted and the Worker restarted, an account gets its money and stats back. |
| `npm run test:war` | The global war ledger (32 checks): what scores and what does not (bots, police arrests, uncontested halves), per-player daily budgets, arrest and escape cooldowns, district changes and milestones, additions-only saving that never lowers a total. The network test also checks the war end to end: points after a real operation, history sent to everyone, forged messages ignored, the war surviving a restart. |
| `npm run typecheck:server` | Typecheck of the server and the rules tests. `npm run typecheck:worker` for the Worker. |

Browser checks (headless Chromium, screenshots) were run in both modes.

- **Solo:** robbery, police, arrest, prison, bribe and escape.
- **Server:** the browser plays a Destroyer against the server, fast-forwarded ×3. A scripted Destroyer starts a
  robbery and the browser shows the alert and the police. A scripted Hero downs and arrests the browser player, who
  is moved to a cell with the server's sentence. The Hero is credited with the capture and the reward.
- **Reload:** after a page reload the browser came back as the same player. At ×3 the sentence had already run out
  by then, so sentence persistence across reconnects is shown by `npm run test:server`, not by this browser run.

## Limitations

- Teammates cannot hit each other; the street crowd is local to each player; the elbow and headbutt are procedural
  poses layered on the punch and guard clips (there are no motion-captured clips for them).

- Hits are reported by the attacker's client. The server checks range, rate, a damage cap, line of sight through
  buildings and which way the attacker faces, but it does not simulate the swing itself.
- The server's walls are the building footprints. Parked cars, trees and street furniture are not walls on the
  server.
- Incidents happen at storefronts. There are no building interiors.
- The authority rolls hits from distance and spread; it does not trace bullets through cars or street furniture, only buildings.
- Prisoners keep their own clothes. There is no prison uniform yet.
- Bots exist only in solo play. On the server only real players fight. Police and prison guards are simulated by the
  server in both modes.
- The claude.ai artifact can only run solo City War. Online play is the Cloudflare Worker (or the Node server hosted
  somewhere reachable).
- Only Manhattan (the Midtown district) exists. Other cities and countries are not built.
