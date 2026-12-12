# 05 — New York city asset inventory

Deliverable 7 of the master visual production directive. Every shipped visual asset category
has a row: role, source, licence, state. Provenance for data: `DATA_SOURCES.md`. This file
tracks **visual/geometry assets** and their approval state against the style guide.

## A. City geometry (real data → original interpretation)

| Asset | Role | Source | Licence | State |
|---|---|---|---|---|
| `bld` footprints (7,115) | Midtown massing | NYC Open Data Building Footprints 5zhs-2jue | NYC Open Data ToU | ✅ rebuilt, in game |
| `lod` towers (4,590) | skyline | same | same | ✅ |
| `roads` (13,325 segs) | street network | Census TIGER/Line 2024 | public domain | ✅ |
| `parks` (203) | parks/plazas | NYC Open Data Parks enfh-gkve | NYC Open Data ToU | ✅ |
| `land` shorelines | rivers/edges | NYC Borough Boundaries + Natural Earth | NYCoU / PD | ✅ |
| `w125.json` | Harlem slice street (not a scan) | NYC Open Data footprints `5zhs-2jue`, Planimetric sidewalk/roadbed/median/curbs, Street Tree Census, DEP hydrants + TIGER/Line 2024 (`scripts/data/build_w125.py`) | NYC Open Data ToU / public domain | ✅ |
| Facade generator | windows, cornices, fire escapes, storefronts | original procedural (`src/street/facades.ts`) | original | ✅ first version |
| Skyline stand-ins (far) | depth filler | original procedural | original, labelled stand-in | ✅ |
| Bridge backdrop | composition depth (target image) | original procedural interpretation | original, **art-directed, not real W 125th geography** | off by default since 2026-12-11 (`?bridge=1`) |

## B. Street furniture (original geometry, real placement rules)

| Asset | Source | Licence | State |
|---|---|---|---|
| Globe lamps, signals, blades, hydrants, litter baskets, trees | original code (`props.ts`); placement per DSNY/DOT patterns + Street Tree Census species | original | ✅ |
| Subway entrance (railing, globes, station panel) | original interpretation of NYC subway entrances | original; routes as plain white text (no MTA artwork or route colours) | ✅ |
| ABADDON banner, storefront signs, OPEN neon | canvas atlas originals (`signs.ts`) | original | ✅ |
| Sidewalk shed (one, 18 m, south side across from the start) | original code (`furniture.ts`): curb-side posts, plywood deck at 3.3 m, parapet, under-deck lights | original | ✅ first version |
| Manhole covers (14), cellar doors (37 pairs), pay stations (13), bus stop sign (1) | original code + original canvas atlas (`furniture.ts`); placed by rule along the real curbs and building lines, not from a dataset. Bus routes M60-SBS, Bx15, M100, M101 from general knowledge | original | ✅ first version |

## C. Surface textures

| Set | Use | Source | Licence | State |
|---|---|---|---|---|
| asphalt_02, concrete_pavement, dirty_concrete | roads/sidewalks | Poly Haven | CC0 | ✅ |
| brick_wall_001/003/006/010, red_brick_03, factory_brick, concrete_wall_003, granite_tile_02, painted_metal_shutter | facades | Poly Haven | CC0 | ✅ |
| modern_evening_street_1k (RGBE) | env lighting/reflections | Poly Haven | CC0 | ✅ |
| cedar_bridge_sunset_2 | visible sky | Poly Haven | CC0 | ✅ |

## D. Characters (see 04)

| Asset | Source | Licence | State |
|---|---|---|---|
| 10 character GLBs | MakeHuman CC0 + MPFB2 CC0 rig + CMU mocap + original outfits | CC0/PD/original | ✅ |
| ABADDON Duo (`duo_male.glb`, `duo_female.glb`) | MakeHuman CC0 body + CMU rig/clips; original clothes, shoes, hair, PBR maps; face projected from the approved sheet `target-character-duo.png` (`tools/characters/duo.py`) | CC0/PD/original | ✅ first version (selectable skin "ABADDON Duo") |
| Portrait JPGs (UI) | generated for UI, labelled as UI art | generated origin | ✅ |

## E. UI

| Asset | Source | State |
|---|---|---|
| ABADDON HUD (player card, quest, chat, minimap, action row) | original HTML/CSS/canvas per `target-harlem-dusk.png` layout | 🔨 upgrading |
| ABADDON emblem (split-blade chevron) | original mark (`props.ts` `emblem`) | ✅ |
| Inventory/Skills/Map/Store/Settings icons | text glyphs first version | 📋 icon pass planned |

## F. Reference library (not shipped as world art)

| File | Role |
|---|---|
| `reference/concepts/target-harlem-dusk.png` | scene target (approved) |
| `reference/concepts/target-character-duo.png` | character target (approved) |
| `reference/concepts/abaddon-w125-keyframe.webp` | lighting study |
| `reference/concepts/abaddon-characters-turnaround.webp` | turnaround |
| `public/assets/abaddon/bodega_storefront_ref.jpg` | storefront reference |

Legend: ✅ approved/first version · 🔨 in progress · 📋 planned.
Approval = passes `asset-qa.md` at gameplay framing.

## G. Combat/action visual reference library (`assets/visual-references/`)

| Set | Role | Source | State |
|---|---|---|---|
| 12 scene frames (combat, weapons, destruction, world) | source-of-truth art references for combat/action systems | AI-generated original reference art (see `assets/visual-references/README.md` provenance); identity locked to `reference/concepts/` | 9 generated 2026-12-11 (1376×768, QC-passed); `npc-intelligence`, `melee-combat`, `large-scale-city-battle` pending next generation slot |

## H. Weapons and armour (F1)

| Asset | Role | Source | State |
|---|---|---|---|
| 7 weapons: P-9 pistol, K-7 SMG, R-16 rifle, S-12 shotgun, L-50 marksman rifle, KX-7 knife, riot baton (+ casings, 12-gauge shell) | held, dropped and fired by every character | original, procedural Blender (`tools/weapons/build_weapons.py`), PBR materials, compressed `public/assets/weapons/weapons.glb` (13,174 tris, 195 KB). Fictional models, no real-world brand marks | ✅ first version |
| 8 armour pieces: patrol and ballistic helmets, soft vest, plate carrier, armoured suit, gloves, knee and thigh guards, combat boots | worn on hero, hero_f, destroyer, destroyer_m, street_male, street_female | original, fitted and skinned per body in Blender (`tools/characters/armor.py`) | ✅ first version |
| Muzzle flash, tracer, casings | weapon effects | canvas-drawn flash sprite, additive streak, casing meshes from weapons.glb | ✅ |
