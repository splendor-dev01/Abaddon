# ABADDON vehicle showroom: research

How racing and open-world games present a car someone is about to choose, buy or use, and what ABADDON takes from
them. The goal is a showroom that is clearly ABADDON's own. No other game's layout, art or wording is copied.

## Sources read

| Source | What it shows |
|---|---|
| Asphalt Legends, "The Showroom feature" – https://asphaltlegends.com/news/the-showroom-feature | A dedicated showroom: the car on a lit turntable, free camera, paint previewed on the car |
| Asphalt 9 – https://en.wikipedia.org/wiki/Asphalt_9:_Legends | Car classes, rank-gated unlocks, a carousel of cars along the bottom |
| CSR Racing 2, Elite Customs – https://www.pocketgamer.com (CSR2 Elite Customs coverage); https://www.naturalmotion.com/csr-racing-2 | Paint finishes (gloss, matte, metallic, pearlescent), rims and calipers previewed live on a 3D car |
| Gran Turismo 7, Brand Central manual – https://www.gran-turismo.com/gb/gt7/manual/brandcentral/01 | A dealership by brand; real specifications shown next to the car; buy is confirmed before credits move |
| Forza Horizon 5 autoshow and garage (GTPlanet discussion threads) | One garage screen for owned cars; filter and sort by class, price and performance; "set as current car" |
| Need for Speed No Limits / Payback (EA modshop Q&A and garage articles; MobyGames screenshots) | A garage of owned cars with a swipe between them; a mod shop reached from the same screen |
| three.js car configurators (discourse.threejs.org threads, "RenderX Car Showroom"); https://github.com/codeagencybe/automotive-configurator | Studio lighting with a PMREM environment, a turntable, orbit limits, material swaps on named glTF materials |
| The six reference images supplied with the brief | (1) a car on a lit round platform with glass panels; (2) a cartoon mobile garage with a big BUY button and fat stat bars, which is the style to avoid; (3) a GT-style showroom with stats on the right and a carousel along the bottom; (4) a yellow supercar on a gold-lit round platform in a dark room with ceiling cove lights; (5) four sports cars in a garage; (6) a configurator scene |

## What works, and what we take

| Pattern | Why it works | In ABADDON |
|---|---|---|
| The car alone on a lit turntable in a dark room | The paint is the brightest thing on screen; nothing competes with it | A brushed-gold turntable with a thin warm ring, a slow light sweep and a ceiling cove ring, in a near-black studio (image 4) |
| A three-quarter front view that slowly turns | It shows the car's shape without any input | Starts at a three-quarter front view and turns once every 40 s. A drag turns it by hand, and it resumes after 4 quiet seconds |
| Swipe between cars, with the next one hinted | It is fast on a phone and needs no list | A flick anywhere, or a drag beside the car, changes car. The neighbours' names sit at the edges, and dots show the position |
| Figures next to the car, as slim bars | Comparison at a glance | Four figures measured in our own driving physics (top speed, 0–100, 100–0 braking distance, cornering grip), with bars normalised to the catalogue |
| Paint and wheels previewed on the car before paying | The player sees exactly what they buy | Colour, finish (gloss, metallic, matte, pearl), rims, calipers and window tint, applied live to the real GLB materials |
| Confirm before credits move | No accidental purchase | The first press arms the button and the second buys. The server refuses a second buy within 3 s |
| One garage screen for owned cars, with "set as current" | One place to manage the collection | The same showroom in a "My garage" tab: Drive / Use vehicle / Release, plus paint, upgrades, insurance and selling |

## What we do differently (better for ABADDON)

- **No invented numbers.** Arcade games show "speed 7/10" or stars. ABADDON measures each class by driving it in
  `src/vehicles/sim.ts`, and a test fails if `ratings.json` no longer matches the physics.
- **The server decides.** Purchases, deliveries and paint jobs are commands to the City War authority. The
  client never sets money or ownership.
- **It is a place in the world.** You buy at the dealer and repaint at a garage. Elsewhere the showroom browses, and
  the button says where to go.
- **Delivery is honest.** "Use vehicle" brings the car to the kerb beside you, at a spot the server checks is clear
  of buildings and other cars. It costs a small delivery fee, and your previous car goes back to the garage.
- **Restraint.** The panels are charcoal glass with a thin white border. Gold is used only for state (active, buy,
  selected). There are no big solid colour panels, no bright green buttons, no rarity rainbows (the economy has no
  rarity) and no cartoon type, unlike reference image 2.

## Final visual direction

A dark, quiet studio. The car is lit by one warm key spot from above the front, with two dim rim lights drifting
behind it and a neutral RoomEnvironment for reflections. It stands on a brushed-gold turntable with concentric
grooves, a champagne inner disc, a thin warm ring at the plinth and a single arc of light sweeping slowly round.

The interface is frosted charcoal glass: white and grey type, small gold accents, line icons. Each part has a fixed
place:

- **Top:** the place name with the location and the collection line beneath it, the tabs, the credits and Close.
- **Left:** the car name and badges.
- **Right:** the figures.
- **Bottom:** the main action, between the tools.

Phones in portrait move the figures into a two-column strip above the action bar. Phones in landscape compress
everything to the edges, so the car keeps the middle of the screen.
