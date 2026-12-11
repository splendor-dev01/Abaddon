---
name: abaddon-visual-production
description: >
  ABADDON's visual authority. Use before making, changing or reviewing anything that is seen in the game:
  New York buildings, storefronts, streets, props, vehicles, people, clothes, hair, materials, lighting, weather,
  post-processing, animation, or the screenshots that judge them. Sets the look (contemporary, believable New York,
  not cyberpunk, not "generic AI city"), the data and licence rules, the build pipelines, and the QA gate an asset
  must pass in the real game camera.
---

# ABADDON visual production

ABADDON is a browser game (Vite + TypeScript + three.js/WebGL2). The look we are building toward is a believable
New York of today at street level, with two playable characters in ABADDON streetwear. The first validated piece of
that world is the W 125th St slice (`street.html`, `src/street/`). Every new visual asset follows this skill.

## The non-negotiables

1. **Real place, real data.** Geometry that represents a real thing (a street, a curb line, a building footprint
   and height, a tree, a hydrant) comes from a public dataset with a licence recorded in `DATA_SOURCES.md`. What is
   generated (facade details, interiors, people, cars) is labelled as generated in code comments and docs. Never
   present a generated thing as surveyed.
2. **Licensed assets only.** CC0 / public domain / explicitly licensed sources (Poly Haven, MakeHuman 1.1, CMU
   mocap, NYC Open Data, Census TIGER). No ripped game assets, no store-bought assets without a licence file, no
   brand logos, no real fleet liveries (MTA, NYC taxi medallion graphics), no lookalike trademarks (a sneaker
   "swoosh", three stripes). ABADDON's own mark is the chevron (`src/street/props.ts` `emblem()`, `_chevron()` in
   `tools/characters/outfits.py`).
3. **One street before a city.** Expand the world only after the slice passes QA in the actual game camera.
4. **Judge in the game, not in a viewer.** A screenshot through the follow camera (`src/camera/follow.ts`) at the
   slice's default framing is the test. Compare it side by side with the approved references
   (`reference/concepts/`) and with photographs of the place.
5. **Never break gameplay for visuals.** `index.html` (the game) and `street.html` (the slice) both have to run after
   every change; run `node scripts/screenshots.mjs` for the game.
6. **Say what is true.** Report limitations plainly. Concept art is a target, not a promise; see
   `references/asset-qa.md` for how a result is compared and what may be claimed.

## Where things live

| Area | Code / data | Reference |
|---|---|---|
| Street layout, curbs, sidewalks, markings | `src/street/ground.ts`, `public/data/w125.json` (built by `scripts/data/build_w125.py`) | `references/city-architecture.md` |
| Buildings, storefronts, fire escapes, signs | `src/street/facades.ts`, `signs.ts`, `materials.ts` | `references/city-architecture.md`, `references/materials-textures.md` |
| Street furniture, trees, subway entrance | `src/street/props.ts` | `references/city-architecture.md` |
| Vehicles and traffic | `src/street/traffic.ts` | `references/city-architecture.md` |
| People (players, pedestrians) | `tools/characters/build_humans.py`, `outfits.py`, `mhproxy.py`; `src/characters/humans.ts`, `skins.ts` | `references/character-anatomy.md`, `references/clothing-skins.md`, `references/animation.md` |
| Light, sky, reflections, post | `src/street/sky.ts`, `reflect.ts`, `wet.ts`, `lightpool.ts`, `post.ts`, `main.ts` | `references/lighting.md`, `references/weather-atmosphere.md` |
| Rain, wet ground | `src/street/rain.ts`, `wet.ts` | `references/weather-atmosphere.md` |
| Budgets, LOD | all of the above | `references/performance.md` |
| QA gate | `scripts/screenshots.mjs` (game), headless shots of `street.html` | `references/asset-qa.md` |

## Workflow for any new visual asset

1. **Reference first.** Name the real thing it represents and collect references (photographs you are allowed to
   look at, the concept frames in `reference/concepts/`, measured dimensions). Write the key dimensions down in the
   asset's code comment.
2. **Source or build.** Prefer data (footprints, curb lines) and CC0 scans for surfaces. Model procedurally only where
   variation from rules beats hand placement (facades of hundreds of buildings, parked cars); keep the rules in
   `references/city-architecture.md` so they stay realistic.
3. **Materials to the standard** in `references/materials-textures.md` (metric UVs, real texture size, PBR maps).
4. **Light it in the slice** under the dusk preset and, where relevant, rain (`?rain=0` to compare dry).
5. **Shoot it through the game camera** (headless Chromium, see `references/asset-qa.md`), at 1280×720 for checks and
   at deviceScaleFactor 2 for anything shown to people. Put it next to the reference.
6. **Fix, then record**: update `DATA_SOURCES.md` for any new data or asset, and the docs in `docs/visual/`.

## Look in one paragraph

Late dusk after rain on a Harlem commercial street: a cool blue-grey sky still brighter than the street, warm
3000–3500 K shop interiors and sodium-to-LED street lamps, wet concrete and asphalt that mirror the lights in long
soft streaks, red and brown brick tenements with stone trim, pressed-metal cornices and black fire escapes, busy
storefront signage in plain commercial lettering, green-globe subway lamps, street trees, parked cars at the curb,
people in dark everyday clothes. Restrained bloom (only true light sources glow), no neon haze, no teal-orange
movie grade, no lens dirt. See `docs/visual/05-style-guide.md` for the full guide.
