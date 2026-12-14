# ABADDON roadmap: N7 to N18

Everything the owner has asked for that is not yet shipped, in build order. Each stage ships on its own: rules in
the shared authority (page, Node hub, Cloudflare Durable Object), client view, unit tests, real-browser screenshots on
PC and phone, docs, commit, push and a verified Workers deploy. Nothing is marked done without that evidence.

Rules for every stage: money in dollars and in-game only; the server decides damage, rewards, ownership and outcomes;
no high-frequency state in Supabase; original fictional names and designs (no copied art, brands or agencies);
existing systems stay; mobile first.

| # | Stage | What ships | Builds on |
|---|---|---|---|
| N7a | Heavy weapons | A grenade launcher (fictional "GL-40") in the loadout and at gun stores, with explosive rounds the authority detonates: area damage to players, police units and cars, ammunition bought in dollars | arms.ts, gunplay.ts, burn.ts |
| N7b | Destructible storefronts | Damage sites on real Midtown corners: intact, damaged (broken glass, scorch), burning, ruined (boarded, rubble). Explosions and fire wear them down; state shared by everyone | stores.ts places, burn.ts |
| N7c | Fire and firefighters | Fires on ruined sites and wrecks spread to neighbours unless put out; a fictional fire engine drives in with its siren, firefighters spray, the fire goes out | cops.ts units, emergency.ts |
| N7d | Hero rebuild | Heroes rebuild a ruined site (hold at the site, paid by the city), Destroyers gain for wrecking them; a district damage count on the City Pulse | solo.ts tug of war pattern |
| N8 | Graphics pass | Facade frame mesh split (the N5 leftover), storefront close-up detail, night lighting, material and LOD fixes per docs/visual | district.ts, cityFacade.ts |
| N10 | Living city | NPC daily routines: commuting, queueing at food carts, sitting, phone calls, dog walking, deliveries; places with life (bodegas, cafés, stops) | crowd, places.ts |
| N16 (shipped, docs/product/COMEBACK_LOOP.md) | Come-back loop | One-tap Play into a 3 to 6 minute featured activity, stars and personal bests, next-unlock goal on the home screen, daily featured events, no streak penalties | solo.ts, econ.ts contracts |
| N17 | Black Contracts | Destroyer-only assassination contracts: fictional targets with routines and guards, rooftop route, skippable non-graphic cinematic, witness system (server RNG), police stages, outcomes and rewards, research, architecture, visual-direction and test docs | cops.ts, gunplay.ts |
| N18 | Player Empire | Phone banking app on the existing ledger; homes with interiors and real customisation; garage walk-around of owned cars (showroom reuse); one fully working business first (a restaurant with staff, supply runs, customers, upgrades, capped server-timed offline income), then workshop, logistics, dealership, nightclub; city-event director; reputation tracks; research and architecture docs | econ.ts, stores.ts, solo.ts, trade.ts, pulse |

Order: N7a, N7b, N7c, N7d, N16, N18 (banking, homes, garage, first business, director), N17, N10, N8.
N16 and N18 come before the rest because they give a lone player something to do every session, which the owner
named as the priority for retention.
