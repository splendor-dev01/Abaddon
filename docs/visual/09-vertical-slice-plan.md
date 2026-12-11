# 9. First vertical slice: W 125th St

**Goal:** one complete, high-quality New York street, playable with one male and one female character and seen
through the actual game camera. The owner inspects it before the world grows. The street is W 125th St, Harlem, from
Morningside Ave to Frederick Douglass Blvd and the next block east, matching the concept keyframe's setting.

Run it with `npm run dev`, then open `http://localhost:5173/street.html`. Controls: WASD walk, Shift run, Space hop,
mouse or arrow keys to look, wheel to zoom, Tab to switch character, R for rain, H to hide the help.

## 9.1 Stages and status

| Stage | Content | Status | Evidence |
|---|---|---|---|
| S1 Data | Footprints, planimetrics, trees, hydrants, TIGER names in a local metric frame | Done | `scripts/data/build_w125.py`, `public/data/w125.json` |
| S2 Ground | Roadbed, sidewalks, curbs, markings, puddles | Done | `ground.ts`, screenshots |
| S3 Buildings and storefronts | Era-based facades, cornices, fire escapes, shops with interiors and signs | Done (first pass) | `facades.ts`, `materials.ts`, `signs.ts` |
| S4 Props and traffic | Trees, hydrants, lamps, signals, blades, baskets, subway entrance, parked and moving cars | Done (first pass) | `props.ts`, `traffic.ts` |
| S5 Light and weather | Dusk HDRI, sky, sun, lamp rig, wet ground, reflection, rain, post | Dusk after rain: done. Clear dusk: not started | `main.ts`, `post.ts`, `wet.ts` |
| S6 Players | Male and female streetwear characters, the follow camera, companion following, switching | Done (first pass) | `06-character-spec.md` |
| S7 Crowd | Pedestrians with personal space around the players | Done at 22 people; density is short of the concept | `crowd.ts` |
| S8 Performance | Instancing, reflection culling, LOD, presets, compression | Not started (measured only) | `01-technical-audit.md` §1.3 |
| S9 QA and sign-off | Fixed camera shots, side-by-side with the concept, owner review | Shots taken; waiting for owner review | `img/` |

## 9.2 Acceptance tests for the slice

1. `street.html` loads with no page errors, and both characters can walk, run and switch.
2. `index.html` (the game) passes the screenshot tour with no page errors. The game's features are unchanged.
3. Through the follow camera at the default view, a viewer can name the place as a Harlem commercial street at dusk
   after rain, with no visible placeholder (untextured boxes, missing textures, floating props).
4. Every visible asset is either from data or labelled as generated, and every third-party file has a licence entry.
5. No real business names, logos, MTA marks, fleet liveries or lookalike trademarks.
6. Performance budgets from the skill's `references/performance.md` are met on a mid-range GPU. **Not yet
   verified:** no GPU is available here.

## 9.3 Next work, in order (after the owner's review)

1. **Clear-dusk preset**: the concept's mood. Warmer, lower sun and rim light on the players, a lavender sky, damp
   ground without falling rain, and less green spill on the sidewalk (`05-style-guide.md` §5.4 has the measured
   target colours).
2. **Hero bodega at the start position**: awning, box sign, a gate with original graffiti, a produce stand. Plus
   manhole covers, cellar doors, a sidewalk shed, a bus stop and parking meters (the P1 items in
   `07-nyc-asset-inventory.md`).
3. **Performance pass** (S8), so that the crowd can grow to 60–100 people with LOD.
4. **Character detail**: wrinkle normal maps for the garments, hair cards, a skin shader with subsurface
   approximation, finger bones.
5. **Real-GPU profiling** on two machines, then quality presets.
6. Subway entrance position from MTA data once data.ny.gov is reachable.

Each step ends with the same camera shots, a side-by-side with the concept, and an honest list of what still differs.

## 9.4 What will not be done

- The Manhattan Bridge in the view (geographically impossible from W 125th St).
- MTA route bullets and signs, real shop names, the swoosh.
- HUD elements (chat, inventory, store, quests) without the systems behind them.
- More streets before the owner accepts this one.
