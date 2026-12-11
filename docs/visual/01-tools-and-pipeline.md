# 01 — Recommended asset creation and rendering tools

Deliverable 2 of the master visual production directive. Chosen for this project's actual
constraints: browser runtime (Three.js), headless CI-style verification, restricted network
(GitHub / npm / PyPI reachable), and one-person-plus-agent production.

## Runtime rendering (in-game)

| Tool | Role | Why |
|---|---|---|
| **Three.js r187** | renderer | Already the engine. AgX tone mapping, PBR, PMREM, WebGL2; no migration needed (see audit) |
| Canvas 2D (`canvasTex`) | sign/banner/UI atlases | Crisp, tiny, original artwork; no font licensing issues |
| GLSL onBeforeCompile chunks | wet ground, glass, pools | Keeps PBR lighting while adding the slice's custom behaviour |

## Asset creation

| Tool | Role | Where |
|---|---|---|
| **Blender (headless `bpy`)** | character build, outfits, retargeting | `tools/characters/` pipeline (already automated) |
| **MakeHuman + MPFB2 (CC0 data)** | parametric bodies, rig, weights | `assets-src/makehuman/` |
| **CMU mocap BVH (public domain)** | animation clips | `assets-src/mocap/` |
| **Python + Pillow/node-canvas** | procedural texture sets (signs, grime, markings) | `scripts/`, `src/street/signs.ts` |
| **Poly Haven CC0 API** | scanned PBR sets + HDRIs | `scripts/data/fetch_polyhaven.py` (recorded licences) |
| NYC Open Data + TIGER/Line | real footprints, streets, parks, shorelines | `scripts/data/build_nyc.py` |

## Image generation (reference and UI art only)

| Tool | Role | Rule |
|---|---|---|
| Arena image generation | portraits, concept frames, HUD icons | Never presented as in-engine captures; provenance in inventory |
| Approved concepts | `reference/concepts/` | Source of truth for look-dev; not shipped as world textures |

Generated imagery may guide geometry, materials and lighting but never ships as a "3D asset"
claim. The game world is built from real data + original procedural interpretation.

## QA and verification

| Tool | Role |
|---|---|
| Playwright + headless Chromium | screenshot tours (`scripts/screenshots.mjs`, `scripts/street-shots.mjs`) |
| `@sparticuz/chromium` | Chromium fallback when Playwright CDN is blocked (npm-shipped binary) |
| `tsc --noEmit` + `vite build` | type and bundle gate |
| Pillow (venv) | screenshot comparison / contact sheets |

## Explicitly rejected

- Photorealistic 3D tile services (licence restricts game use/caching).
- Engine migration (Unreal/Unity): no evidence it beats the current stack for a browser-first
  game; would discard working streaming/data/character pipelines. Revisit only with a written
  migration plan and measured gap analysis.
