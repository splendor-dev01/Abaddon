# City realism — audit and first implementation phase

## Status and scope

This is an **incremental first phase**, not completion of the requested city overhaul or a claim of DLS-equivalent visuals. The changes run in the real game, do not touch server rules, and use no newly downloaded assets. Detailed findings and limitations below are based on source inspection and the limited measurements in the accompanying performance reports, not a claim to have tested every feature or file in the project.

## Existing systems audited

| Area | Existing implementation | Main gaps / risk |
|---|---|---|
| Renderer and materials | `core/renderer.ts`: Three.js WebGL, AgX, PBR and scheduled shadows; `environment/look.ts`: HDR environment and optional desktop post-processing. | Shader complexity, multiple post passes and first-use shader compilation can be expensive; no hardware GPU profile obtained. |
| City and coordinates | `data/nyc.ts`, `world/collision.ts`, `world/district.ts`, `world/streaming.ts`: NYC-derived geometry, collision index, low-detail tiles and budgeted detailed blocks. | Some expensive individual build/upload steps exceed their budget; no verified fast-driving soak or seamless transition guarantee. |
| Buildings | `world/cityFacade.ts` and `world/buildings.ts` generate material/weathering/window patterns and roofs; `street/facades.ts` builds detailed openings and commercial facades in detailed blocks. | Much of the city uses shader detail rather than geometric interiors; far shore is procedural filler. Windows and shops are not uniformly detailed. |
| Roads | `world/roadMesh.ts`, `roadMarkings.ts`, `street/ground.ts`, `world/surfaces.ts`: road and curb geometry, markings and texture detail. | Real intersection layouts and texture variation need visual and route-by-route review; not all requested damage/roadside detail is present. |
| Vehicles and traffic | `vehicles/sim.ts`, `traffic/traffic.ts`, `street/traffic.ts`, `world/parked.ts`: driving model, lane and signal logic, instanced moving and parked cars. | Traffic still follows road paths and uses simplified following and intersection behavior; no measured vehicle overlap or pedestrian-crossing acceptance run. |
| Pedestrians | `crowds/peds.ts` simulates sidewalks, danger, combat and pooled skinned people. Distant placeholder block figures are normally hidden. | No complete daily routines, convincing conversation groups or shopping behavior; only nearby people use full skinned bodies. |
| Trees and props | `world/furniture.ts` uses instanced trees in spatial cells, lamps and other street furniture; detailed blocks add curb props. | Species, vegetation density, LOD transitions and visual placement need review on actual hardware. |
| Interiors and commerce | `street/materials.ts` provides simulated interior mapping for detailed storefront windows. `conflict/stores.ts` and `ui/stores-ui.ts` implement authoritative commerce. | Window interiors are visual illusions, not enterable. Existing commerce does not establish all requested physically enterable shops, staff, customers or products. |
| Light and weather | `environment/env.ts`, `environment/look.ts`, `environment/shadows.ts`: time, cloudy/rain, shadow profiles, HDR and selective post. | Wetness, night illumination and mobile cost require scene-by-scene hardware review. |
| Multiplayer, accounts | `conflict/link.ts`, `server/`, `cloudflare/`, `net/account.ts`: local/server authority, WebSocket, reconnection and accounts. | This phase does not change replication or server validation; latency/relevance and multi-user soak have not been measured. |
| Loading and storage | `world/district.ts` builds and uploads pieces over frames; `characters/asset-cache.ts` caches character downloads; `core/texcap.ts` caps textures. | Progressive work has indivisible steps and does not guarantee no hitch; resource lifetime needs long-session profiling. |
| Camera, controls, collision, quality | `camera/`, `navigation/`, `vehicles/collide.ts`, `ui/input.ts`, `ui/settings.ts`, `core/governor.ts`. | Three quality presets exist, rather than requested five. Adaptive controls are heuristic and unverified on target phones; no thermal test. |

## Implemented in this phase

1. **Pedestrian CPU work**: `crowds/peds.ts` no longer computes or uploads four transforms per pedestrian for the invisible block-figure debug view. Normal pedestrian state, path progression, panic, combat, and pooled skinned actors still update. `?boxpeds=1` retains the old block-figure path. Browser regression verifies movement in both modes and that only debug mode writes those transforms. An isolated CPU microbenchmark is reported separately; it is not an end-to-end FPS claim.
2. **Commercial facade depth cue**: `world/cityFacade.ts` now adds filtered, varied shelf/product silhouettes behind general procedural storefront glazing, in the existing shared shader. There are no new draw calls, meshes, downloads or interaction controls. These are **flat procedural visual cues**, not 3D products, enterable interiors or a replacement for working stores. Existing detailed-block interior-mapped shop windows are unchanged. Shader GPU cost has not been measured on real hardware.
3. **Frame diagnostics**: `renderer.info` now accumulates scene, shadow and post-processing passes once per frame; the Settings stats panel distinguishes total draw calls and triangle submissions, 1% low FPS (at least 100 frames), p50/p95/p99 frame time, long foreground stalls, and main-thread update/traffic/pedestrian/render-submission timing. GPU time and network delay are not inferred. High-refresh windows no longer overflow the fixed sample buffer.
4. **Incremental building streaming**: the high-detail tile CPU geometry builder can now process one building at a time within a frame budget while retaining the previous low-detail tile until completion. Finished geometry remains batched as before; a browser test compares vertex attributes against the synchronous path. Final geometry upload and a single unusually complex building can still exceed budget, and device performance has not been measured.
5. **Repeatability**: `tools/performance/city-benchmark.mjs`, `ped-cpu-benchmark.mjs`, a real-browser regression test and four requested reports. The benchmark uses deterministic random seeding and a fixed viewport, but dynamic timing and spawn behavior prevent a perfectly identical scene.

## Planned next phases (not implemented here)

- Measure with a real hardware GPU and phones before expanding shader work; instrument complete render passes and asynchronous GPU timer queries where available, plus per-subsystem CPU time and network RTT independently.
- Convert the most expensive indivisible streamed block-building steps to finer units, test resource release and measure a fast driving route and long-session memory.
- Build one genuinely enterable, category-specific shop connected to existing authoritative commerce, with original/reusable optimized shelves and products, accessibility and mobile interaction; then expand by category without fake buttons.
- Build and validate pedestrian interaction state machines and traffic/junction behavior without interfering with combat, danger reactions or multiplayer authority.
- Expand LOD, visibility and quality controls only after profiling real scenes. Validate day, night, rain, interior, crowd and driving scenarios and inspect visual defects before broader rollout.

## Tests and limitations

See `docs/performance/PERFORMANCE_TEST_REPORT.md` and `docs/graphics/VISUAL_QUALITY_REVIEW.md`. There is no evidence yet for the specified 60/30 FPS targets, no full multiplayer or physical-phone performance test, and no zero-stutter guarantee. Current implementation is not a complete city transformation.
