# Performance and regression test report

## Results, before vs first phase

The benchmark conditions and limitations are in [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md). Raw measurements are in [`results/`](results/); no result here is a hardware-device frame-rate certification.

| Metric | Before | After | Interpretation |
|---|---:|---:|---|
| Pedestrian CPU median, batch-average per update (560 peds) | 1.375 ms | 0.340 ms | Isolated single runs, about 75% lower; scheduling and simulation evolution vary. Does not mean game FPS improved by that amount. |
| Pedestrian CPU mean, batch-average per update | 1.304 ms | 0.397 ms | Same constraints; not a full-frame measurement. |
| Nominal 20 s city sample | 4 intervals / 26.7 s | 6 intervals / 44.3 s | Software rendering produces too few samples for a reliable FPS or 1% low comparison. |
| Observed FPS | 0.150 | 0.135 | SwiftShader on shared CPU, not representative hardware; not evidence of a reliable improvement. |
| p50 / p95 frame interval | 7,516 / 12,983 ms | 6,767 / 12,800 ms | Extremely small sample counts; do not generalize. |
| Over 50 / 100 ms | 4 / 4 | 6 / 5 | Includes severe software stalls; not an acceptance pass. |
| Loading-screen completion | 57.6 s | 58.2 s | Development build/software renderer; includes asset initialization and varies. |
| Browser-reported JS heap | ~212 MB | ~225 MB | Estimates, sparse samples, not leak evidence; no soak test. |
| Registered geometries / textures | 639 / 758 | 634 / 699 | Counts, not memory bytes; dynamic loading differs. |

The original before/after files' `drawCalls` and `triangles` are the final post-process pass, **not whole-frame** totals. They must not be used as scene totals. A subsequent run after adding whole-frame accounting ([`phase2.json`](results/phase2.json)) sampled **780–1,126 draw calls and 2.04–3.66 million submitted triangles** across the scene, shadows and post-processing. This is only four samples on software rendering, includes all passes and is not comparable to the earlier last-pass values. It recorded 0.155 FPS, four intervals over 100 ms and a 12.5 s worst interval; 1% low is null due to insufficient samples. This is a failed software-rendered run, not a device acceptance test.

The in-game Settings stats panel now reports whole-frame render counters and, while the panel is enabled, last-frame main-thread update, traffic, pedestrian, and render submission time. Submission time is not GPU execution time. Frame summaries retain actual foreground stalls over two seconds and return no 1% low below 100 samples; the high-refresh sample buffer is no longer limited to 8,192 entries. Whole-frame GPU time, GPU/texture memory, visible object count, multi-sample per-subsystem CPU distributions and network latency remain unmeasured.

## Functional tests

- `npm run build:cloudflare`: passed TypeScript and production build; existing large-chunk warning.
- After updating police expectations, `npm run test:citywar` passes 879 assertions; see `docs/gameplay/POLICE_THREAT_SYSTEM_OVERHAUL.md`.
- `npm run test:vehicles`: 46 passed, 0 failed.
- `npm run test:road-markings`: passed.
- `npm run typecheck:server` and `npm run typecheck:worker`: passed.
- `npm run test:frame-summary`: passed long-stall, 1% low and 240 Hz sample-window tests.
- `npm run test:ped-render`: real headless browser: normal path 0 hidden-instance writes; debug path 22,400 writes over 10 updates; all 560 pedestrians moved in both runs. Does not establish visual correctness, performance on phones, or every combat/panic path.
- City benchmark: before/after screenshot and browser run; after-run page/shader console error capture reported no errors. This is not full shader validation across GPU drivers.

## Acceptance matrix and outstanding measurement

All ten requested scenarios — residential, busy commercial, crowded shopping, bar/restaurant, heavy traffic, vegetation, night, rain, fast multi-district driving and multiplayer crowd — remain **not validated** for 60/30 FPS, p99, 1% low, long-run memory or network behavior. One initial city spawn was captured only, with a severe software renderer bottleneck. No meaningful desktop/mobile target can be awarded from this setup. Needed: documented physical desktop and mobile devices, stable graphics settings, sustained 60–120 s runs per scenario, a much longer streaming/memory soak, repeat runs and separately recorded network RTT/synchronization, scene-wide draw calls and CPU/GPU timing where supported. Investigate the measured startup/build-step costs, rerun after each targeted fix, and inspect visual pop and collision behavior. Do not claim zero lag or no freezes.

## Incremental tile geometry

The tile CPU builder now processes buildings in bounded steps, keeping the low-detail representation until the high-detail geometry is complete. `npm run test:building-stream` confirmed byte-identical synthetic geometry across 19 incremental steps and three final mesh batches in headless Chromium. This is not a frame-time benchmark. Buffer creation/upload and individual complex buildings remain indivisible, and no physical-device result or FPS improvement is claimed.
