# 8. Production folder structure

## 8.1 Now

```
fault-line/
├── index.html, street.html          game page and W 125th St slice page (Vite multi-page build)
├── src/
│   ├── main.ts                      game entry
│   ├── camera/follow.ts             the follow camera (game and slice)
│   ├── characters/                  Human loader, palette shader, looks (humans.ts, skins.ts, abaddon_skins.ts)
│   ├── street/                      the slice: ground, facades, materials, signs, props, traffic, crowd, light, post
│   ├── world/ traffic/ crowds/      the game's Midtown world (prototype systems, split into modules)
│   ├── combat/ ui/ net/ globe/ …    gameplay systems
├── public/
│   ├── data/                        nyc-midtown.json, w125.json (built by scripts/data)
│   └── assets/
│       ├── characters/*.glb         built by tools/characters
│       ├── street/                  slice textures (tex/), HDRIs (hdri/), assets.json with authors and licences
│       ├── textures/                Midtown surface textures
│       └── abaddon/                 portraits
├── assets-src/                      inputs for builds: MakeHuman CC0 assets, CMU BVH, with licence files
├── tools/characters/                Blender build scripts and preview pages
├── scripts/                         data builders, screenshot tour, glb-to-gltf-json
├── reference/                       original prototype (unchanged), concepts/ (approved concept images)
├── docs/                            AUDIT, CHARACTERS, RESEARCH, visual/ (these documents)
└── .claude/skills/                  agent skills (ours + reviewed third-party)
```

This works for one street. It will not scale to many streets, quality tiers and LODs without some order.

## 8.2 Proposed (adopt step by step, without breaking paths the game uses)

```
fault-line/
├── src/
│   ├── engine/                      renderer setup, post, quality presets, light rig (shared by game and slices)
│   ├── city/
│   │   ├── kit/                     building, storefront, furniture and vehicle builders (from src/street/*)
│   │   ├── districts/
│   │   │   └── harlem-w125/         district config: data file, style weights, hero placements, presets
│   │   └── streaming/               block loading and unloading, LOD switching
│   ├── characters/                  as now
│   └── …                            gameplay as now
├── public/
│   ├── data/districts/<id>.json     one file per playable district (w125.json moves here)
│   └── assets/
│       ├── characters/<id>/         <id>.glb plus LOD1/LOD2 and a manifest
│       ├── materials/<id>/          d/n/arm/h maps, KTX2 once compression lands, one manifest for all
│       ├── hdri/                    shared HDRIs
│       └── props/<id>.glb           modelled props (bench, mailbox, bus shelter)
├── assets-src/
│   ├── makehuman/ mocap/            as now
│   ├── blender/<asset>.blend        hand-modelled props and sculpts (source of the GLBs)
│   └── LICENSES/                    one licence or provenance file per third-party source
├── tools/
│   ├── characters/                  as now
│   ├── props/                       Blender scripts that export props/*.glb
│   └── optimize/                    gltf-transform and toktx steps
├── tests/visual/                    camera shots per district (JSON: position, yaw, pitch, preset) + reference images
├── reference/concepts/              approved concept images + README (what to take from each, and what not)
└── docs/visual/                     these documents, kept current
```

Rules:

- Every folder in `public/assets/` has a manifest with source, author, licence and URL for each file (the format of
  `public/assets/street/assets.json`). `DATA_SOURCES.md` summarises them.
- Built files (GLBs, district JSON) are never edited by hand; their builders live in `tools/` and `scripts/`.
- `tests/visual/` holds the camera positions the QA gate shoots. The reference images are kept there, and new
  screenshots go to `shots/` (not committed).
- Move `src/street/*` into `src/city/kit/` only when the second street starts, in one commit that changes imports and
  nothing else.
