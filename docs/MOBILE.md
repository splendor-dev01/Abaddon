# Mobile: loading time and memory

Measured 2026-12-12 in headless Chromium with SwiftShader (software rendering), emulating a Pixel 7 in landscape
(touch, phone screen) with the network limited to 10 Mbit/s down and 70 ms latency and the CPU slowed 3x. These are
**simulated** results, not measurements on a physical phone. SwiftShader is slower than a phone GPU at compiling
shaders and drawing, so treat the times as a comparison between builds, not as a phone's real numbers.

| | Before | After |
|---|---|---|
| Loading screen, simulated phone | 42.4 s | 17.1 s (two runs: 17.16, 17.15) |
| Loading screen, fast connection, desktop size | 10.7 s | about 4 s |
| Downloaded before the game shows | 40.7 MB (12 character models) | about 12 MB (2 character models) |
| GPU texture memory in the city (phone profile) | 317 MB | 151 MB |

## What changed

- **Characters load in two stages** (`src/characters/humans.ts`). The loading screen waits only for the Hero and the
  Destroyer (`CORE_BASES`). Their downloads start as soon as the city data has arrived, so they run while the city is
  built. Everything else loads one model at a time after the loading screen (`loadLaterBases`): the passer-by bodies,
  the streetwear pair the bots wear and, on desktop only, the older armour sets. Whoever needs a model that has not
  arrived yet is shown in a loaded one and re-dressed when it lands (`onBaseLoaded`). The crowd starts when its first
  bodies arrive and takes in the others as they come (`growCrowd` in `src/crowds/peds.ts`). On phones the older armour
  sets load only when somebody actually wears one.
- **Phone textures are shrunk before they reach the GPU** (`src/core/texcap.ts`): character, street-material and
  surface textures as they load, and one pass over the scene before the loading screen compiles the shaders. The
  pass that runs during play now also frees the full-size GPU copy of a texture it shrinks (before, the old storage
  stayed allocated).
- **The street district builds fewer detailed blocks behind the loading screen on phones** (60 % of the radius); the
  rest stream in during play, as they already did when walking. It waits at most 3 s (was 8 s) for street textures;
  a late texture simply appears.
- **Shader warm-up has a 4 s budget** (`src/core/warmup.ts`); what is still compiling finishes in the background.
- **Crash recovery** (`src/core/util.ts`). "Aw, Snap!" means the browser killed the page, nearly always for lack of
  memory. While the game is on screen a flag is kept in localStorage; it is cleared when the page is hidden or closed
  normally. If a phone opens the game and finds the flag still set, the last session was killed, so the game starts in
  the lighter mode. Settings shows that the lighter mode is on and has a **Full mode** button. `?lite=off` skips the
  check.
- **Phones that report 4 GB of memory or less** (`navigator.deviceMemory`, Chrome on Android) start at Medium quality,
  2 GB or less at Low.

## How to measure again

The scripts used are simple Playwright runs: time the loading screen's step labels, hook WebGL `texStorage2D` /
`texImage2D` / `bufferData` to sum the real GPU allocations, and walk every feature (wardrobe, settings, world view,
weapons, loadout) while recording memory and page errors. No page errors were recorded in the phone run.

## Limits

- No physical phone was available; the numbers above are emulated.
- On a much slower connection than 10 Mbit/s the loading screen takes longer: about 12 MB must arrive before the city
  can be shown.
- Peak memory on a real phone also depends on its screen resolution (canvas and post-processing buffers grow with it).

## Round 2: freeing copies the page no longer needs (phone emulation, Pixel 7 landscape, SwiftShader)

A heap snapshot in the city showed 87 MB of objects and 156 MB of raw buffers. Most of the buffers were vertex arrays
that three.js keeps in page memory after uploading them to the graphics chip, and the decoded texture images were also kept.

- `src/core/geofree.ts`: once a large static mesh has been drawn, its vertex arrays are replaced with empty ones (the
  pattern three.js documents for `BufferAttribute.onUpload`). Skinned characters, per-frame buffers and the shared shape
  templates are left alone. Applies on phones and desktop; `?geofree=off` turns it off.
- `src/core/texcap.ts` (phones): after a photo texture is uploaded, its image is closed and replaced with a shared
  1 x 1 canvas. Canvases the game draws itself keep their images.

| Measured in the city (same walk: wardrobe, settings, world, firing, loadout, 30 s play) | before | after |
|---|---|---|
| JS heap (used) | 250–300 MB | 137–211 MB |
| Vertex arrays held by the page | 127 MB | 22–26 MB |
| Decoded texture images held by the page | 130 MB | 40 MB |
| Page errors during the walk | 0 | 0 |

These are emulator figures, not a real phone. A real phone may still run out of memory if many other tabs are open; after a crash,
the game reopens in the lighter mode (round 1).
