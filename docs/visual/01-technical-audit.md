# 1. Technical audit

Status: December 11, 2026, commit after `33d5390`. Every number below was measured in this repository. Frame times
come from headless Chromium with SwiftShader, a CPU rasteriser, because this machine has no GPU. They show what is
expensive, but they say nothing about frame rates on a real graphics card.

## 1.1 What the project is

| | |
|---|---|
| Kind | Browser game. One page for the game (`index.html`) and one for the street slice (`street.html`) |
| Language and build | TypeScript 5.9, Vite 8, about 9,900 lines in `src/` |
| Renderer | three.js 0.187, WebGL2 (`WebGLRenderer`), AgX tone mapping, post-processing with `EffectComposer` |
| Characters | Built offline in headless Blender (`bpy` 5.3.1) from MakeHuman CC0 bodies and CMU motion capture, exported as glTF binary. Skinned in three.js with a shared 31-bone rig |
| World data | NYC Open Data and US Census TIGER/Line 2024, converted by standard-library Python scripts in `scripts/data/` |
| Multiplayer | Live presence through the host's `window.claude.use('room')` (peer messages). There is no authoritative game server. Territory and the global war are client-side, as in the prototype, and labelled as story setup, not live data (see `docs/AUDIT.md`) |
| Baseline | `reference/fault-line-nyc.html`, the original prototype, unchanged |

## 1.2 What the W 125th St slice renders

`street.html` covers W 125th St, Harlem, from Morningside Ave to Frederick Douglass Blvd and the next block east,
inside a 680 × 520 m data window. The player starts on the north sidewalk just east of St Nicholas Ave.

| System | File | How it works |
|---|---|---|
| Street layout | `ground.ts`, `public/data/w125.json` | Sidewalk, roadbed, median and curb polygons from the NYC Planimetric Database. Curbs are 15 cm high with granite faces. Lane markings, crosswalks and the bus lane are drawn from the TIGER centreline and the curb lines |
| Buildings | `facades.ts`, `materials.ts` | 398 real footprints with real roof heights (NYC Building Footprints). Facades are generated from rules by building age and height. They include brick bonds, stone sills and lintels, cornices, fire escapes, water tanks, storefronts, roll-down gates, and shop interiors with shelves and fluorescent ceilings. The facades are not surveyed from the real buildings |
| Signs | `signs.ts` | A canvas atlas of original, generic shop names (BODEGA, JUICE BAR and others) in the style of box signs, and neon OPEN signs. No real business names or logos |
| Props | `props.ts` | 416 street trees (2015 Street Tree Census), 101 hydrants (DEP), and lamps, signals, street-name blades, litter baskets and banners placed by rule along the real curbs. The subway entrance has green globes; its position was set from general knowledge, because the MTA dataset host (data.ny.gov) is blocked here |
| Vehicles | `traffic.ts` | Lofted smooth bodies for sedan, taxi, SUV, van and bus, with clear-coat paint, glass, grille, mirrors, lights and 22-segment wheels. Cars are parked by the curb rules (not within 15 ft of a hydrant, not in crosswalks), and traffic moves in both directions. There is no MTA livery and no taxi medallion graphics |
| People | `crowd.ts`, `src/characters/` | 22 skinned pedestrians (MakeHuman bodies, CC0 clothes, CMU walk/idle), who step aside for the players. Two playable characters (section 6) |
| Light | `main.ts`, `lightpool.ts`, `sky.ts` | HDRI image-based light (Poly Haven `modern_evening_street`), a sky dome (`cedar_bridge_sunset_2`), a low warm sun with shadows, and a light rig that feeds the nearest lamps and shop windows to the wet-ground shader |
| Wet ground | `wet.ts`, `reflect.ts` | Puddles from the textures' height maps, a water film, darkening, and a planar reflection at half resolution |
| Rain | `rain.ts` | Streak particles; R toggles rain and wetness |
| Post | `post.ts` | GTAO ambient occlusion (12 samples), Unreal bloom (0.3, 0.4, 1.3), a grade pass (split tone, slight saturation, vignette 0.42), Output pass |
| Camera | `src/camera/follow.ts` | The game's own follow camera, shared with `index.html` |

URL switches for comparisons: `?ao=0`, `?refl=0`, `?rain=0`, `?peds=0`, `?cars=0`, `?exp=<exposure>`.

## 1.3 Measured cost (SwiftShader, 1280×720, default view)

| | Value |
|---|---|
| Draw calls per frame, all passes | 4,371 |
| Triangles per frame, all passes | 6.49 M |
| Meshes / vertices in the scene | 1,595 / 1.97 M |
| Geometries / textures in memory | 339 / 310 |
| Frame time with everything on | 2.1 s |
| Frame time with GTAO and reflection off | 0.89 s |
| Load to first frame (dev server, warm cache) | 1.4–2.7 s |
| Download for the slice | 8.6 MB textures and HDRIs, 0.17 MB data, 7.6 MB player GLBs, about 28 MB pedestrian GLBs (uncompressed) |

The game itself (`index.html`, Midtown street view) measured 703 draw calls and 2.25 M triangles in the same setup.
All 12 steps of the regression tour (`scripts/screenshots.mjs`) completed with no page errors after the slice was
added.

**Finding:** the draw-call count is the main problem, not the triangle count. The scene is drawn four times per frame:
the main pass, the reflection pass, the GTAO normal pass and the shadow pass. Cars and people are made of several
meshes each. `references/performance.md` in the skill lists the fixes in order: instancing, reflection culling,
character LOD, quality presets and texture compression.

## 1.4 Gap to the concept keyframe

The concept (`reference/concepts/abaddon-w125-keyframe.webp`) is an AI render. It is not a frame from any engine.

| Concept element | In the slice | Gap and what would close it |
|---|---|---|
| Composition: shops on the left, the pair walking away, the subway entrance and a lamp on the right, wet sidewalk | Yes, at the default camera | — |
| Manhattan Bridge at the end of the street | No | The view is impossible: the bridge is about 11 km south of W 125th St and cannot be seen from there. Not built, because the slice is a real place |
| Golden-hour sky, warm rim light on the people | Partly. The sky is a real dusk HDRI, but the default has rain and a cooler grade | A "clear dusk" preset: no rain, a lower and warmer sun, a brighter sky. Lighting presets are cheap and come next (plan stage S5) |
| Skin, hair and cloth at film quality (subsurface scattering, strand hair, wrinkles) | MakeHuman bodies with photographed CC0 skin, geometry clothes, braid tubes | Needs normal and wrinkle maps baked from high-poly sculpts, a skin shader with subsurface approximation, and card or strand hair. That is weeks of work per character, not a setting |
| Many people, layered in depth | 22 pedestrians, spread along the street | More people needs instancing and LOD first (section 1.3) |
| BODEGA awning with graffiti-covered roll-down gate | A BODEGA sign exists further along. Gates are clean painted metal | Add a hero storefront at the start position. Any graffiti has to be original artwork |
| Subway sign with A C B D route bullets | Green globes and railings; no route bullets | Not to be copied: the coloured route bullets and the MTA sign system are MTA trademarks. An original sign is possible |
| Yellow cab, city bus with livery | Yellow taxi body, neutral two-tone bus | No real fleet livery, by rule |
| HUD: quest tracker, chat, minimap, inventory, store | Not on the slice. The game page has its own HUD | Not added. A chat, inventory or store that does not work would be a fake interface, which the directive forbids. They can be built when the systems behind them exist |
| Sneakers with a swoosh (turnaround sheet) | Original chevron side mark | A trademark: never copied |

## 1.5 Can this engine reach the concept? Options with evidence

**What the concept needs:** global illumination, glossy reflections on wet ground, skin with subsurface scattering,
dense hair, cloth detail, many people, and a lot of geometry. A browser engine can approximate all of these. It cannot
match a frame that was never rendered in real time.

| Option | What it gives | Cost and risk | Evidence available here |
|---|---|---|---|
| A. Stay on three.js WebGL2 and optimise (recommended now) | Keeps the game, multiplayer, wardrobe and data pipeline as they are. Approximations already work: image-based light, planar reflection, GTAO, bloom, PBR textures | Limited by draw calls and by WebGL2 having no compute shaders. Character realism is limited by the assets, not by the API | Measured above. The slice runs with no errors; the cost is known per pass |
| B. Add three.js `WebGPURenderer` (TSL node materials) next to WebGL2 | Compute shaders (GPU particles, culling), better batching, and the same scene graph | Shaders must be rewritten from `onBeforeCompile` GLSL to TSL. Browser support is good in Chrome and Edge but varies elsewhere. A WebGL2 fallback stays | None yet: needs a machine with a real GPU to compare |
| C. Unreal Engine 5 with Pixel Streaming | Lumen GI, Nanite geometry, MetaHuman characters, the closest to the concept | It stops being a browser game: every player needs a cloud GPU session, at a recurring cost per hour. The game, the data pipeline and multiplayer would be rewritten (C++/Blueprints). Licences have to be checked: the Unreal EULA (royalty above a revenue threshold), MetaHuman terms, Fab/Megascans terms | None: no GPU and no Windows build machine here. A spike on a cloud GPU would be needed before any decision |
| D. Unity / Godot exported to WebGPU | Mature editors, HDRP-class lighting (Unity), open source (Godot) | A full rewrite. Web exports are large, and web performance is not clearly better than three.js | None |

**Recommendation:** stay on option A. Do the optimisation work, then decide on B after profiling on real GPUs (a
mid-range laptop and a desktop card). Option C is a different product (streamed, not run in the browser). The directive
forbids an engine migration without evidence and a plan, so none is proposed here. If the owner wants to evaluate C,
the first step is a two-week spike: rebuild this one street in UE5 from the same data and the same GLB characters, run
it on a cloud GPU, and compare frame quality, cost per player-hour and the licence terms. Only then decide.

## 1.6 Risks and limits found

- **No GPU here.** All frame times are from SwiftShader. Real-GPU profiling is the next measurement.
- **Ground is flat.** The footprints list ground elevations of 7.6–9.1 m along this stretch, so the real slope is
  small but not zero.
- **The subway entrance position is not from MTA data** (data.ny.gov is blocked here). Facades are generated, not
  surveyed.
- **Characters:** no facial rig, no individual finger bones (the CMU-style rig has one bone for the four fingers and
  one for the thumb), no cloth simulation, rigid braids.
- **Download size:** the pedestrian GLBs are about 28 MB uncompressed. Meshopt and KTX2 compression are planned.
- **Territory ownership is still client-side.** It is labelled as such and must move to an authoritative backend before
  it means anything (an owner rule).
