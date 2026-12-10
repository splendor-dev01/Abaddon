# Fault Line — Project Handoff for Claude Code

Read this file fully before doing anything. It carries the context from the planning and prototyping conversation on claude.ai. Do not overwrite an existing CLAUDE.md; if one exists, add a short pointer to this file instead.

## The vision

Fault Line is a browser-first, persistent, global multiplayer game with exactly two factions:

- **Heroes** protect civilization, defend cities, rescue civilians and rebuild what was destroyed.
- **Villains** attack civilization, destroy infrastructure, invade territories and take cities.

Every player in the world joins one of the two sides. Players fight people from other countries in the same shared world, recruit friends to their side, and their actions change the state of the world. A player in Nigeria can fight a player in the UK in the same city.

Visual direction: a clean, cinematic, GTA-like open world with real cities and players fighting in the streets with custom character skins. Reference cities: New York first, then Los Angeles, Miami, Chicago, San Francisco, Las Vegas, Washington DC, Houston, Seattle, Toronto, Vancouver, Montreal, Dubai and Abu Dhabi.

## Development priority (from the owner's directive)

1. **World foundation first**: geography, terrain, roads, water, real building footprints, streaming, lighting, camera.
2. **City detail**: landmarks, districts, waterfronts, street furniture, billboards, traffic, pedestrians, atmosphere.
3. **World interaction**: movement, exploration, enterable locations where feasible, destructible and repairable areas.
4. **Gameplay**: character creation, combat, abilities, multiplayer, faction objectives, global war.

Cosmetics must not displace world work. However, **everything already built must be kept**, including character skins, the wardrobe, combat, bots and live multiplayer. Do not delete existing features.

Rules the owner set: research before coding, use real and properly licensed data, never present placeholders as real, never claim the whole United States exists when only part of New York does, verify every milestone in a real browser with screenshots, and report limitations honestly.

## What exists now

The current playable prototype is a single self-contained file: `fault-line-nyc.html` (about 1.3 MB, Three.js r128 loaded from cdnjs, map data embedded as base64 JSON in a `<script type="application/json" id="nycdata">` tag).

It contains:

- **Opening**: a cinematic Earth built from Natural Earth coastlines, the line "Protect the world or destroy it", and Join the Heroes / Join the Villains. Skippable; returning players go straight to the command center.
- **Command center**: faction badge, active battle status for Times Square, a city list with New York marked playable and the other 13 cities marked as planned, and honest notes that squads, friends and notifications need accounts and a server that are not built yet.
- **Flyover** from the Hudson into Midtown, then the character builder, then gameplay.
- **Real Midtown Manhattan**, about 10 km², from 30th Street to about 66th Street, Hudson shore to East River shore:
  - 7,179 buildings extruded from real NYC Open Data footprints and roof heights.
  - 4,646 more real towers outside the district as a distant skyline layer.
  - Real street network from US Census TIGER/Line, split at intersections into a graph of 3,130 edges and 1,207 nodes.
  - Rivers, seawalls, Roosevelt Island, Queens, Brooklyn and Bronx shorelines from NYC borough boundaries; New Jersey shoreline from Natural Earth 1:10m (coarse).
  - Central Park south section and Bryant Park.
- **Streaming**: buildings are grouped into 300 m tiles. Detailed tiles (textured facades, storefront band, rooftop water towers and HVAC) stream in by distance; low-detail vertex-colored tiles stay loaded at distance.
- **City life**: instanced street trees, lamps, hydrants and traffic signals; car, taxi and bus traffic that follows Manhattan one-way patterns and stops at signals on a 40-second avenue/street cycle; instanced sidewalk crowds that are densest at Times Square and scatter from fights; up to 180 Times Square billboards with original fictional ads.
- **Environment**: day and night cycle with a sun path aligned to the Manhattan grid (sunset lines up with the cross streets), lit windows at night, stars, clouds, rain, animated water. Low, Medium and High quality presets and a performance stats overlay.
- **Gameplay**: third-person control (WASD, mouse or arrow keys to look, Shift to run, Space to jump, J punch combo, K kick, E shockwave skill, Q dodge; touch joystick and buttons on phones). Bots for both factions navigate the real street graph with A* and fight for the Times Square objective; a control meter decides rounds.
- **Characters**: procedural rigged characters with six presets per side, custom suit, trim and glow colors, skin tones, headgear (bare, helmet, mask, horns, hood, halo), capes, builds and chest emblems. Wardrobe works mid-game.
- **Multiplayer**: live presence through the claude.ai artifact `room` capability. Other players appear with their skins and name tags, and player-versus-player hits are exchanged through presence. This only works inside claude.ai artifacts and must be replaced with a real game server.

Measured in a headless WebGL test (not a real GPU): about 1.15 million rendered triangles and 411 draw calls on High after optimization; base load about 5.5 seconds.

## Data sources and licensing

| Data | Source | License and notes |
|---|---|---|
| Building footprints and roof heights | NYC Open Data, Building Footprints (dataset 5zhs-2jue) | Pulled via the GitHub mirror `anchitjaincfa/manhattan-3d`, which has no license file. For production, download directly from NYC Open Data and record its terms. |
| Streets | US Census TIGER/Line roads | Public domain. Pulled via `fillerwriter/nyc-streets` (Unlicense). |
| Borough shorelines | NYC Open Data borough boundaries | Pulled via `dwillis/nyc-maps`. Record NYC Open Data terms. |
| Earth and NJ coastlines | Natural Earth 1:110m and 1:10m land | Public domain. |

Projection used everywhere: local meters from origin lat 40.781489324857006, lon -73.97696290461201; x = east, y = north (world z = -y). Manhattan grid axis: avenues run about 60.9 degrees from east.

## Known limitations to fix

- Buildings are single-height extrusions; no setbacks, spires or landmark tops (the Empire State Building has the right footprint and height but no spire).
- Facades are procedural original textures, not photoreal materials.
- Ground is flat; no elevation data. Central Park has no lakes or reservoir.
- Buildings across the rivers are procedural stand-ins, not real data.
- One-way directions are encoded from known Manhattan patterns, not from a dataset.
- Bots and the control meter are simulated separately on each client; there is no authoritative server.
- Everything is one HTML file, which is fine for a prototype and wrong for a production codebase.

## First milestone for Claude Code

1. Inspect this repository and environment, list available skills and tools, and do not overwrite existing project instructions.
2. Turn the prototype into a real project: Vite and TypeScript, Three.js at a current pinned version, with modules for data, world (land, roads, buildings, streaming), environment, traffic, crowds, navigation, characters, combat, UI and networking. Keep behavior identical before changing anything.
3. Move the data pipeline into scripts: fetch footprints directly from NYC Open Data, streets from TIGER/Line, shorelines from NYC borough boundaries; output compressed tile files instead of one embedded blob; record sources and licenses in a DATA_SOURCES.md.
4. Run the dev server, open the game in a real browser, capture screenshots of the opening, command center, Times Square and an aerial view, and measure real frame rate on desktop and a mid-range phone.
5. Then start the next world work: elevation data, building setbacks from NYC 3D building data if licensing allows, recognizable landmark tops as documented original interpretations, street-level lighting at night, and the planetary map as a real navigation screen.

After each milestone: run tests, run the dev server, inspect in a browser, capture screenshots, fix defects, and report honestly what works and what does not.
