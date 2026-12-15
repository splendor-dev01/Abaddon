# Performance baseline

## Conditions

Local Vite development server, Chromium 158.0.8127.0, headless Linux, 640×360 DPR 1, medium preset, adaptive resolution off, seed 123456789, initial playable city spawn. Sandbox: Intel Xeon @ 2.60 GHz, about 2 CPUs and 3.8 GiB RAM, **no hardware GPU**; ANGLE Vulkan SwiftShader software rasterizer. This environment cannot establish desktop or mobile hardware performance targets. The CPU is shared and its frequency/scheduling uncontrolled.

Reproduce (with an installed Chromium; omit the environment variable to use Playwright's default):

```sh
npm run dev -- --host 0.0.0.0 --port 5181
ABADDON_BASE_URL=http://127.0.0.1:5181 ABADDON_CHROMIUM=/path/to/chromium npm run bench:city -- .cache/city-perf/run.json
ABADDON_BASE_URL=http://127.0.0.1:5181 ABADDON_CHROMIUM=/path/to/chromium npm run bench:peds -- .cache/city-perf/peds.json
```

The first run records a screenshot and JSON; the second isolates pedestrian CPU updates with rendering held. `ABADDON_BENCH_MS` changes the nominal city sampling window. Run outside a production session: this is automated local solo play, not a multiplayer test. Development builds, startup compilation, shared hardware, nondeterministic stream timing and differences in assets already loaded can materially affect results.

## Observed before first-phase changes

Raw records: [`results/before.json`](results/before.json) and [`results/peds-before.json`](results/peds-before.json). Initial loading-screen completion took 57.6 s in this software-rendered environment. In a nominal 20 s frame sample, only **4** frame intervals were observed over 26.7 s (0.15 FPS, p50 7,516 ms, p95/p99 12,983 ms, worst 12,983 ms, four >100 ms stalls). This indicates a severe software-rendering bottleneck; percentiles and 1% low with so few samples are not statistically meaningful and must not be applied to hardware GPUs. The harness's `drawCalls: 1` and `triangles: 1` are the **last post-processing pass**, not total scene work; total calls, visible objects and GPU/texture memory are not measured. Used JS heap reported ~212 MB (browser estimate); 639 geometries and 758 textures were registered at sampling, counts not byte sizes. 560 simulated pedestrians and 140 cars were configured. Startup district `stepMax` was 46.3 ms; it includes loading-screen work and is not proof of a gameplay hitch.

The separate 560-pedestrian benchmark measured 20 batches of 20 updates after 50 warm-ups, with rendering held: median batch-average **1.375 ms/update**, mean 1.304 ms/update, maximum batch-average 2.445 ms/update. These are single-run microbenchmarks, not CPU frame times or confidence intervals. No GPU timer, texture bytes, network RTT, multiplayer synchronization, individual traffic CPU cost, battery, thermal or physical-device metrics were captured in the original baseline. A later diagnostic pass adds whole-frame draw counts and optional main-thread subsystem timing; see the test report.
