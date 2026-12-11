# Asset quality assurance

## The gate

An asset is accepted only after it is seen in the game through the follow camera, in the dusk preset, with rain on
and off, and compared side by side with its references. Accepting it means writing down what was compared.

## How to shoot

- Dev server: `npm run dev`, then headless Chromium (SwiftShader here; there is no GPU in this container):
  `chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })`.
- Slice: open `street.html`, wait until `#loading` is hidden, then drive it through `window.__street`
  (`cam`, `male`, `female`, `renderer`, `post`, `sky`, `rig`, `WET`). Wait for real frames with
  `requestAnimationFrame` after each change: under SwiftShader a frame takes about 2 s, so time-based waits are not
  enough.
- Game: `node scripts/screenshots.mjs --url http://localhost:5173/ --out shots/<name>` (12 shots through the whole
  flow plus render stats). Must finish with no page errors.
- 1280×720 at deviceScaleFactor 1 for checks; deviceScaleFactor 2 for images shown to people.

## Reject when you see

Generic AI look (melted signs, nonsense text, warped windows), repeated identical facades side by side, distorted or
stretched geometry, wrong scale (doors under 2 m, curbs over 0.2 m, cars over 2 m wide), floating or sunken objects,
skin through clothes, stair-stepped prints, textures stretched or wrongly scaled, visible seams, bloom haze or
blown-out windows, lighting that hides geometry instead of showing it, anything with a real brand or logo.

## What may be claimed

- "Implemented" means it runs in `street.html` or the game and appears in a screenshot taken from it.
- "Generated" means a file exists; it is not implemented until it is in the game.
- Concept images (`reference/concepts/`) are offline renders. A real-time browser game can match their layout,
  palette, clothing and mood; it cannot be promised to match them pixel for pixel. Say so when comparing.
- Performance numbers from SwiftShader are CPU rasterisation, useful only to compare runs with each other.
