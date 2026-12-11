# 2. Tools for creating assets and rendering

"In use" means the tool ran in this repository and its output is committed. "Recommended" means it is not installed
here yet. Each recommended tool lists the reason for it and the licence to check before using it.

## 2.1 In use

| Tool | Version | Used for | Licence |
|---|---|---|---|
| three.js | 0.187.0 | Renderer, post-processing (`EffectComposer`, `GTAOPass`, `UnrealBloomPass`), glTF loading | MIT |
| Vite + TypeScript | 8.4.2 / 5.9.3 | Build and dev server, multi-page build (`index.html`, `street.html`) | MIT / Apache-2.0 |
| Blender as a Python module (`bpy`) | 5.3.1 | Headless character build: morph, fit clothes, rig, retarget mocap, export GLB (`tools/characters/build_humans.py`) | GPL (the tool). Its output files are ours |
| MakeHuman 1.1 assets + MPFB2 rig | repo commits in `DATA_SOURCES.md` | Base mesh, shape targets, skins, hair, brows, lashes, clothes, the cmu_mb skeleton | CC0 1.0 |
| CMU Motion Capture Database (BVH conversion) | — | Walk, run, idle, jump, boxing, kick | Free for research and commercial use, with credit |
| Poly Haven API | — | PBR textures (diffuse, normal, AO/roughness/metal, height) and HDRIs (`scripts/data/fetch_street_assets.py`) | CC0 1.0 |
| NYC Open Data (SODA API), Census TIGER/Line | — | Footprints, planimetrics, trees, hydrants, street centrelines (`scripts/data/build_w125.py`) | NYC Open Data terms / public domain |
| Playwright + Chromium | pre-installed | Screenshots through the game camera, render statistics, the regression tour (`scripts/screenshots.mjs`) | Apache-2.0 / BSD |
| ImageMagick | system | Image conversion for docs and textures | ImageMagick licence |
| Agent skills (`.claude/skills/`) | commit `38c4a02` | Reviewed checklists for three.js, shaders, cameras, performance and asset provenance (see 03) | Apache-2.0 |

## 2.2 Recommended next

| Need | Tool | Why | Licence / note |
|---|---|---|---|
| Smaller downloads | **glTF-Transform** CLI (`@gltf-transform/cli`) | Meshopt geometry compression, KTX2 textures, deduplication, instancing hints in one pass on our GLBs | MIT |
| GPU texture compression | **KTX-Software** (`toktx`) / Basis Universal | KTX2 textures that stay compressed on the GPU: less memory, faster load | Apache-2.0 |
| Character LOD | Blender Decimate modifier in `build_humans.py` | LOD1/LOD2 meshes for pedestrians at 15 m and 40 m | Already available |
| Wrinkle and detail normal maps for clothes | Blender sculpt + bake (Cycles bake runs headless) | The concept's fabric folds come from normal maps, not from more polygons | Already available. Needs sculpting time per garment |
| Hair cards | Blender hair curves converted to cards | Denser, softer hair than the current braid tubes and coil shells | Already available |
| Texture painting | **ArmorPaint** (open source) or **Material Maker** (MIT) for procedural materials. Adobe Substance 3D Painter only with a paid licence | Paint dirt, wear and logos (our own) onto garments and props | Check each licence. Substance is commercial |
| More CC0 materials | **ambientCG** | A second CC0 source for materials Poly Haven lacks (tiles, sheet metal, signage plastics) | CC0 1.0 |
| CC0 props | Poly Haven models | Benches, bins and planters as a starting point | CC0 1.0 |
| Motion capture of our own | Rokoko or Move.ai (paid), or any optical/IMU suit | Clips that CMU lacks: phone-checking idle, turning on the spot, walking in pairs | Commercial. The data we capture is ours |
| GPU profiling | Chrome DevTools Performance, **Spector.js**, `renderer.info` | Draw calls per pass, overdraw, shader cost on a real GPU | MIT (Spector.js) |
| Future renderer | three.js `WebGPURenderer` + TSL | Compute shaders and better batching (audit option B) | MIT, the same package |

## 2.3 Considered and not used

| Tool or source | Why not |
|---|---|
| Quixel Megascans / Fab content | Their licence ties much of the content to Unreal Engine. Do not use them in this browser game without a licence that covers it |
| Mixamo | Characters and clips come with Adobe terms. CMU mocap already covers our clips without extra terms. Use it only after a licence review |
| Google Street View / Earth imagery, photogrammetry from screenshots | Copyrighted imagery whose terms forbid extraction. Not used as textures or geometry |
| Store-bought or ripped game assets | Forbidden by the owner's rules |
| `npx skills add …` CLI | It was not run. The skill files were read, hashed and copied by hand instead (see 03) |
| AI image generation for textures | Not used. Every texture in the game is a CC0 photograph or our own procedural drawing, so its provenance is clear |
