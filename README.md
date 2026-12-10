# ABADDON: THE FINAL CONFLICT

<<<<<<< HEAD
Browser-first open-world game where every player joins the **Heroes** or the **Villains**. The playable area today is
=======
(Formerly *Fault Line*.) Browser-first open-world game where every player joins **Team Save the World** or
**Team Destroy the World**. The playable area today is
>>>>>>> origin/main
about 10 km² of real Midtown Manhattan (30th to about 66th Street, river to river). See `HANDOFF.md` for the vision and
priorities and `DATA_SOURCES.md` for data provenance.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build into dist/
npm run preview    # serve dist/
```

## Layout

| Path | What it holds |
|---|---|
| `src/main.ts` | Boot sequence, frame loop, debug hook `window.__fl` |
| `src/core/` | Utilities, renderer/scene/camera/lights, geometry helpers, shared state, viewport |
| `src/data/` | Loads `public/data/nyc-midtown.json`; projection, grid axes, districts and zones |
| `src/world/` | Land and parks, street data and graph, road meshes, building collision, building meshes and facades, tile streaming, street furniture and signals, Times Square billboards, far-shore stand-ins, the Times Square objective marker |
| `src/environment/` | Sky, sun path, day/night, clouds, stars, rain, water, quality presets |
| `src/traffic/` | Cars, taxis and buses on the real street graph with signals |
<<<<<<< HEAD
| `src/crowds/` | Instanced sidewalk pedestrians |
| `src/navigation/` | A* on the street graph, team staging areas |
| `src/characters/` | Skins and presets, procedural rig, animation poses |
=======
| `src/crowds/` | Sidewalk pedestrians: instanced far away, skinned people (pooled) near the camera |
| `src/navigation/` | A* on the street graph, team staging areas |
| `src/characters/` | `humans.ts` (loads the character GLBs, palette material, animation helpers), `skins.ts` (skin sets, faction palettes, civilian outfits), `rig.ts` (fighter rig + emblem), `pose.ts` (mocap blending and overlays) |
>>>>>>> origin/main
| `src/combat/` | Fighters, attacks, effects, bot AI, player control, per-fighter simulation |
| `src/camera/` | Third-person camera and the opening flyover |
| `src/globe/` | The opening Earth and city markers |
| `src/ui/` | HUD, input (keyboard, mouse, touch), character builder and wardrobe, command center, settings and stats, minimap |
| `src/net/` | Live presence through the claude.ai artifact `room` capability (works only inside claude.ai), recruit button |
| `reference/` | The original single-file prototype, kept unchanged as the behavioral baseline |
| `scripts/screenshots.mjs` | Headless browser tour that captures screenshots and render stats |
<<<<<<< HEAD
=======
| `tools/characters/` | Character build pipeline (headless Blender): `build_humans.py`, `outfits.py`; dev pages `viewer.html`, `skins.html` |
| `assets-src/` | Licensed inputs for the pipeline (MakeHuman CC0 mesh/targets, MPFB2 CC0 rig, CMU mocap) |
| `public/assets/characters/` | Built character GLBs (body, skeleton, outfits, animation clips) |
| `docs/` | `AUDIT.md` (status against the directive), `RESEARCH.md` (techniques studied), `CHARACTERS.md` (pipeline) |

## Characters

Players, bots and nearby pedestrians are skinned 3D humans built from MakeHuman's CC0 base mesh and animated with CMU
motion capture. Rebuild them with `python -I tools/characters/build_humans.py` (needs the `bpy` pip package); see
`docs/CHARACTERS.md`.
>>>>>>> origin/main

## Status

The code was split mechanically from the single-file prototype: each module holds the prototype's code for that
section, with module imports instead of one shared closure. TypeScript runs in non-strict mode for now; tightening the
types is incremental work.

Multiplayer still relies on the claude.ai artifact runtime (`window.claude.use('room')`). Run anywhere else, the game
is single-player with bots. A real game server is not built yet.
