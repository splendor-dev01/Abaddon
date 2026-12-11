---
name: abaddon-visual-production
description: >
  Visual authority for ABADDON: THE FINAL CONFLICT. Enforces the locked art direction
  (realistic contemporary New York City, dusk-dominant cinematic look), character and
  environment asset standards, material/lighting rules, QA gates and performance budgets.
  Use for every visual decision: geometry, materials, textures, lighting, weather, animation,
  UI and screenshots. Not for gameplay logic or netcode.
---

# ABADDON Visual Production Skill

**This file is the source of truth for all ABADDON visual assets.** Any asset, scene, material,
light rig or UI element that ships in this project must satisfy the rules below.

## Locked visual identity

Realistic contemporary New York City. Not futuristic, not cyberpunk, not generic American,
not an exaggerated AI look. The world must feel like a place that could exist in NYC today.

Approved source-of-truth references (in `reference/concepts/`):

| Reference | Locks |
|---|---|
| `target-harlem-dusk.png` | Scene composition, dusk colour script (warm shop light vs cool overcast sky), wet pavement with warm light pools, BODEGA storefront, subway entrance with route roundels, street signs, globe lamps, HUD layout |
| `target-character-duo.png` | Player silhouettes, black/purple/white streetwear, backpacks, proportions, fabric character |
| `abaddon-w125-keyframe.webp` | Earlier W 125th St keyframe (lighting study) |
| `abaddon-characters-turnaround.webp` | Character turnaround sheet |
| `public/assets/abaddon/*.jpg` | Portrait and storefront references used by UI |

Factions: Team Save the World = blue/silver/white, defensive, hopeful. Team Destroy the World =
black/crimson, aggressive, corrupted. Purple is the game identity accent (ABADDON emblem, HUD).

## Engine / pipeline (verified on this branch)

- **Engine**: Vite + TypeScript + Three.js r187 (browser). Two entries: `index.html` (game),
  `street.html` (W 125th St vertical slice). Non-strict TS; `npm run typecheck` must stay green.
- **City data**: `scripts/data/build_nyc.py` rebuilds `public/data/nyc-midtown.json` from NYC Open
  Data (footprints, parks, borough boundaries) + Census TIGER/Line 2024 + Natural Earth.
  Every field and licence is recorded in `DATA_SOURCES.md`. Never add unrecorded data.
- **Characters**: MakeHuman CC0 base + MPFB2 CMU rig + CMU mocap, built headless
  (`tools/characters/build_humans.py`, `bpy`) into `public/assets/characters/*.glb`.
  Runtime: `src/characters/humans.ts`, palettes in `src/characters/skins.ts` and
  `src/characters/abaddon_skins.ts`. Pipeline docs: `docs/CHARACTERS.md`.
- **Street slice**: `src/street/` — street data from NYC Open Data and TIGER, not a scan (`public/data/w125.json`), PBR materials
  from Poly Haven CC0 (`public/assets/street/tex/`), RGBE HDRI env (`sky.ts`), wet ground +
  planar reflection (`wet.ts`, `reflect.ts`), baked shop-light pools (`lightpool.ts`), post
  (`post.ts`), props/signs (`props.ts`, `signs.ts`), traffic, crowds, rain.
- **Verification**: real browser screenshots are mandatory. `node scripts/street-shots.mjs`
  captures the slice; `node scripts/screenshots.mjs` tours the game. In sandboxes where the
  Playwright CDN is blocked, `@sparticuz/chromium` provides Chromium (see
  `docs/visual/02-skill-installation-report.md`). SwiftShader frame rates are regression
  signals only, never published as performance numbers.

## Supporting references (read before working in each area)

| File | Covers |
|---|---|
| `references/city-architecture.md` | NYC building typologies, facades, storefronts, signs, street furniture |
| `references/character-anatomy.md` | Body proportions, mesh, faces, hands, skin shading |
| `references/character-clothing.md` | Modular outfit system, fabric, fits, palettes |
| `references/materials-textures.md` | PBR material standards, texture maps and sizes |
| `references/environmental-lighting.md` | Dusk colour script, shop light, street light, shadows |
| `references/weather-atmosphere.md` | Rain, wet surfaces, fog, sky, particles |
| `references/animation-standards.md` | Mocap clips, blending, state machines, foot speed |
| `references/asset-qa.md` | Acceptance checklist and rejection rules |
| `references/performance.md` | LOD, instancing, streaming, budgets, quality tiers |

## Non-negotiable quality rules

1. **Never break gameplay** to improve visuals. Feature freeze list: skins, wardrobe, combat,
   bots, multiplayer hook, streaming, traffic, crowds.
2. **No placeholder claims.** Greybox/procedural stand-ins must be labelled as such in
   `DATA_SOURCES.md` and in any report. The Empire State Building has no spire; the bridge at
   the end of the slice is an art-directed backdrop, not real geography of W 125th St.
3. **Reference before authoring.** No building, character or prop ships without an approved
   reference row in `docs/visual/05-nyc-asset-inventory.md`.
4. **Architectural believability.** Real NYC floor heights (≈3.0–3.4 m), window rhythms, cornices,
   fire escapes, storefront stoops, parapets. Repetition must be broken by per-building tint,
   era style and sign assignment.
5. **Lighting serves architecture.** No neon overload, no crushed blacks, no bloom soup. Warm
   interior light against cool dusk sky is the signature contrast.
6. **QA gate** (`references/asset-qa.md`): compare in-engine screenshots against the approved
   references at the same framing. Fix the asset, do not rationalise the mismatch.

## Production phases

| Phase | Content | Status |
|---|---|---|
| A | Project audit + pipeline | done (`docs/visual/00`) |
| B | Style guide + reference library | done (`docs/visual/03`, `reference/concepts/`) |
| C | Male/female hero characters | first version done (GLB pipeline) |
| D | Clothing/skin customization | first version done (outfits.py + wardrobe) |
| E | One highly detailed NY street | in progress (`street.html` slice) |
| F | Storefronts, sidewalks, traffic, props | in progress (slice) |
| G | NPCs, pedestrians, vehicles, animation | first version done (slice) |
| H | Lighting, weather, atmosphere | in progress (slice) |
| I | 4K + performance optimization | pending (needs real GPU) |
| J | QA + visual comparison | ongoing (shot/compare loop) |

## Author

ABADDON production team (AI-assisted). Branch `arena/c1cff8b4-abaddon`.
