# Audit against the ABADDON reconstruction directive

Status on 2026-12-10. "Done" means it works in the actual game and was checked in a real browser (headless
Chromium, screenshots in `shots/`, which is not committed). Everything else is marked as partial or not started.

Update, 2026-12-11: the visual production directive added the W 125th St vertical slice (`street.html`). Its audit
and plan are in `docs/visual/00-technical-audit.md` and `docs/visual/07-vertical-slice-plan.md`; the check of the
merged state is in `docs/visual/08-merge-review-2026-12-11.md`. The table below covers the game (`index.html`).

| Directive milestone | Status | What exists | What does not |
|---|---|---|---|
| 1. Audit | Done | This file; `docs/RESEARCH.md`; `DATA_SOURCES.md` | — |
| 2. Human foundation | Done (first version) | Eight MakeHuman CC0 bodies with fitted skeletons, CMU mocap clips (idle, walk, run, guard, punch, punch mirrored, kick, jump), retargeting pipeline, ordinary NPC people distinct from player skins | Strand hair (hair is MakeHuman alpha cards), faces beyond the base mesh, facial animation, IK, normal/AO maps on bodies and clothes. Now done: photographed CC0 skin textures, real hair, eyebrows and eyelashes, and fitted MakeHuman clothes and shoes (see DATA_SOURCES.md) |
| 3. Playable characters | Done (first version) | Male and female player bodies; five skin sets (Vanguard, Shadow Operative, Rogue Commander, Dread Knight, Celestial) with distinct silhouettes; faction palettes; headgear, cape, build, emblem, tone, colours; saved in localStorage and sent to other players through the existing multiplayer | Legendary and faction-exclusive skins, separate gloves/boots/back slots, unlockable collections, per-part face and hair editing |
| 4. City reconstruction | Partial | `public/data/nyc-midtown.json` is rebuilt by script from NYC Open Data (building footprints with roof heights, Parks properties, borough shorelines) and Census TIGER/Line 2024 streets. Poly Haven CC0 brick, stone, asphalt and concrete textures are on facades, roads and sidewalks | OSM (no response from overpass-api.de here), per-building facade materials and window layouts (facades are procedural styles picked per building), landmarks modelled individually, terrain, other cities. Only Midtown is playable; the rest of Manhattan is a skyline of extruded towers; Brooklyn, Queens and New Jersey are procedural stand-ins |
| 5. World population | Partial | Pedestrians near the camera are skinned people in everyday clothes, walking and running with mocap; traffic as before; day/night and rain as before | Ambient sound, smoke, fire, destruction and repair |
| 6. Game integration | Done for characters | Players, bots and remote players use the new characters; attacks play mocap clips stretched to the game's timing; wardrobe has Skin and Body rows; the game is renamed ABADDON with Team Save the World / Team Destroy the World | Authoritative backend, persistent global war, accounts. Territory ownership is still client-side, as in the prototype, and the command center says the global war state is story setup, not live data |
| 7. Testing and optimisation | Partial | Typecheck and production build pass; the screenshot tour runs with no errors; shadow LOD by distance; pooled skinned crowd | Character mesh LOD, GLB compression, real-GPU profiling (only SwiftShader is available here) |

## Measured (SwiftShader, 1280×720, Medium quality; not representative of a GPU)

| | Before characters | After |
|---|---|---|
| Triangles, street view | ≈1.9 M | ≈2.65 M |
| Draw calls, street view | ≈640 | ≈620 |
| Download | ≈1.3 MB data + JS | ≈1.0 MB data + JS; ≈37 MB character GLBs with textures (uncompressed); 0.35 MB surface textures |

## Compatibility

* Saved profiles (`faultline.nyc.v1`) still load. Records without `sk`/`gd` get the faction's default skin set and the
  male body. The storage keys keep their old names so existing players keep their looks.
* Remote players running an older build send skins without `sk`/`gd`; they are shown with the defaults.
