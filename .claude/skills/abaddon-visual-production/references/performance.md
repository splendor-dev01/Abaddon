# Performance and optimization — ABADDON visual reference

High quality must stay playable on mainstream hardware. Budgets below are per frame at
**Medium** quality, 1080p, for the street slice and the main game street view.

## Budgets

| Metric | Target (Medium) | Ceiling (High) |
|---|---|---|
| Triangles | ≤ 1.5 M | ≤ 3 M |
| Draw calls | ≤ 700 | ≤ 1200 |
| Visible textures | ≤ 512 MB | ≤ 1 GB |
| Load to interactive (broadband) | ≤ 8 s | ≤ 15 s |
| JS + data download | ≤ 2 MB | ≤ 2 MB (GLBs stream separately) |

## Techniques in use

- Tile streaming by distance (300 m tiles, `src/world/streaming.ts`)
- Instancing: crowds far, trees, lamps, hydrants, windows
- Skinned pool with distance LOD for near pedestrians
- Shadow LOD: shadow camera follows the player; radius tuned per distance
- Baked light pools instead of many real-time point lights
- Planar reflection at reduced resolution with blur mips

## Techniques planned

- Character mesh LODs + GLB compression (Draco/meshopt) — measure first
- Texture mip streaming; compressed texture formats (KTX2/Basis) on capable targets
- HLOD for skyline tiles; occlusion culling for the dense core

## Quality tiers (player-facing)

| | Low | Medium | High |
|---|---|---|---|
| Shadows | off | 1024 PCF | 2048 PCF + radius |
| Reflections | off | blurred planar | planar + mips |
| Crowd | instanced only | mixed | full skinned pool |
| Rain | off | streaks | streaks + splashes |
| Resolution scale | 0.75 | 1.0 | 1.0–1.25 |

## Rules

1. Profile before enabling any effect. SwiftShader runs are for regression only.
2. 4K is an output target on capable hardware; Low/Medium must stay playable on integrated GPUs
   and mid-range phones (touch controls exist in the game).
3. No effect ships without a quality-tier entry and a measurable cost note.
4. Memory: dispose generated textures/RTs on teardown; the slice keeps one reflection RT pair.
