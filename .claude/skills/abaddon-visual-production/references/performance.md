# Performance and optimisation

## Measured (W 125th St slice, headless SwiftShader, 1280×720, default view)

| | Value |
|---|---|
| Draw calls per frame (all passes) | ≈ 4,370 |
| Triangles per frame (all passes) | ≈ 6.5 M |
| Meshes in scene | ≈ 1,600 |
| Vertices in scene | ≈ 2.0 M |
| Frame time, everything on | ≈ 2.1 s (CPU rasteriser) |
| Frame time, no GTAO and no planar reflection | ≈ 0.9 s |
| Download | 8.6 MB street textures + HDRIs, 7.7 MB street character GLBs, 0.17 MB street data, 29 MB pedestrian GLBs |

SwiftShader numbers do not predict GPU frame rates; they show relative cost. The draw-call count is the real
problem: the reflection pass, the GTAO normal pass and the shadow pass each redraw the scene, and every car and
person is several meshes.

## Budgets for the slice on a mid-range GPU (to be confirmed by real-GPU profiling)

| | Budget |
|---|---|
| Draw calls, main pass | ≤ 800 |
| Triangles, main pass | ≤ 2 M |
| Characters with full skinning and shadows | ≤ 12 near the camera |
| Texture memory | ≤ 512 MB at High |

## Work to do, in order

1. Instance parked and moving cars by kind (`InstancedMesh` per body/glass/trim material) and merge their small
   parts; merge props per material (already done for buildings and most props).
2. Exclude small props, cars and people from the reflection pass beyond 25 m; render reflection at quarter
   resolution on Medium.
3. Character LOD: decimated body and outfit at 15 m and 40 m (Blender decimate in the build), impostors beyond;
   shadows only within 20 m (the game already does this).
4. Quality presets: Low (no GTAO, no planar reflection, no rain lines, pixel ratio 1), Medium, High (current), and
   an Ultra 4K preset only after real-GPU profiling.
5. KTX2/Basis texture compression and meshopt/Draco for GLBs (gltf-transform), with the artifact-host constraint
   that `.glb` must be served as `.gltf.json` there.
6. World streaming by block once more than one street exists.
