# 00 — Technical audit of the existing game

Branch `arena/c1cff8b4-abaddon`, audit date 2026-12-11. This is deliverable 1 of the master
visual production directive.

## Verdict

**The existing architecture can support the visual target.** Vite + TypeScript + Three.js r187
with AgX tone mapping, PMREM environment lighting, planar reflections and tile streaming is a
capable foundation for a realistic contemporary NYC look in the browser. No engine migration is
recommended or needed; the path to the reference visuals is content and shading work inside the
current modules.

## Engine and pipeline

| Item | Value |
|---|---|
| Engine | Three.js 0.187.0 (pinned), Vite 8.4.2, TypeScript 5.9.3 (non-strict) |
| Entries | `index.html` (game), `street.html` (W 125th St vertical slice) |
| Render features | AgX tone mapping, PCF shadows, PMREM env from RGBE HDRI, planar reflection + blur mips, baked light pools, FogExp2 |
| Languages | TypeScript (≈9,900 LOC in `src/`), Python (data + character pipelines), GLSL via onBeforeCompile chunks |
| Data | `public/data/nyc-midtown.json` (rebuilt from NYC Open Data + TIGER 2024), `public/data/w125.json` (street slice built from NYC Open Data planimetrics, footprints, trees and hydrants + TIGER; not a scan) |
| Characters | 10 GLBs (2 player bodies, 6 civilians, 2 street pair) ≈37 MB, MakeHuman CC0 + MPFB rig + CMU mocap clips |
| Textures | Poly Haven CC0 sets (facade/road/ground 512 px, ARM-packed), HDRI (RGBE-in-PNG), procedural canvas atlases for signs |

## Module status (visual-relevant)

| Module | Status | Notes |
|---|---|---|
| `src/core/renderer.ts` | working | scene, camera, hemi, sun; legacy lighting hook |
| `src/environment/env.ts` | working | sky, sun path, day/night, clouds, rain, quality presets |
| `src/world/` | working | 7,115 footprints, roads, streaming tiles, facades, billboards |
| `src/street/` | working, improving | full slice pipeline: data, ground, facades, props, signs, materials, sky, reflect, wet, lightpool, post, rain, traffic, crowd |
| `src/characters/` | working | GLB loading, palette materials, mocap blending, skins/wardrobe |
| `src/combat/` | working | fighters, attacks, effects, bots, player control |
| `src/ui/` | working | HUD, input, menus, minimap, settings + ABADDON HUD overlay |
| `src/net/` | limited | claude.ai artifact room only; real server still required |
| `scripts/` | working | data rebuild, screenshots (headless Chromium; @sparticuz fallback) |

## What can be reused as-is

- Entire city/world/streaming stack and data pipeline (real, licensed sources).
- Character GLB pipeline and runtime (already follows production animation standards).
- Slice material system (`materials.ts`, `wet.ts`, `reflect.ts`, `lightpool.ts`) — this is
  exactly the realistic-dusk foundation the target image needs; it needs tuning, not replacement.
- Sign/banner canvas atlas system (extensible for new storefront families).
- Screenshot verification loop.

## What needs improvement (visual priority order)

1. **Colour script**: dusk warmth balance — shop interiors and pools stronger, sky/fog cooler.
2. **HUD fidelity**: level ring + XP bar, round minimap with compass, chat tabs (per target).
3. **Composition depth**: distant bridge/backdrop element at the street's far end; canopy framing.
4. **Storefront art**: prominent BODEGA-family anchor near spawn; richer interiors behind glass.
5. **Facade variety**: more per-building variation at play distance (fire escapes, cornices exist
   — density and placement need review against the reference).
6. **Character micro-detail**: face/eye shading upgrades remain pipeline work (docs/CHARACTERS.md).

## What needs replacement

- Nothing structural. The old prototype (`reference/fault-line-nyc.html`) remains the behavioral
  baseline only. `street.html`'s placeholder help panel styling gets replaced by the ABADDON HUD.

## Known limitations (honest)

- Headless verification runs on SwiftShader (CPU); real-GPU numbers still needed for Phase I.
- The distant bridge in the target composition does not exist on real W 125th St; its in-game
  version is an art-directed backdrop and will be labelled as such.
- Multiplayer is not real yet; HUD chat shows sample world messages (labelled demo content).
