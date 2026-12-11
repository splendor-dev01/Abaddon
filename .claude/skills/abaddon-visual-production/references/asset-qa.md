# Asset quality assurance — ABADDON visual reference

Every visual asset passes this gate before it ships. The gate compares **in-engine screenshots**
against **approved references**, at the same framing, in the real browser.

## Workflow

1. Capture: `node scripts/street-shots.mjs` (slice) or `node scripts/screenshots.mjs` (game).
2. Frame the shot to match the approved reference crop (camera height ≈ 1.55 m, same azimuth).
3. Compare side by side against `reference/concepts/` rows for that asset category.
4. Record verdict in the asset inventory row (`docs/visual/05-nyc-asset-inventory.md`).
5. Fix the asset or the scene. Never "explain" a mismatch away.

## Rejection checklist (any one fails → reject)

- [ ] Generic AI/stock look — could be any city, any game
- [ ] Obvious repetition (same facade texture, same sign, same window grid twice in view)
- [ ] Distorted or non-manifold geometry, visible seams, bad normals
- [ ] Unnatural proportions (floor heights, door sizes, human heights inconsistent in scene)
- [ ] Wrong materials (shiny concrete, matte glass, plastic skin)
- [ ] Fake texture look (painted-on shadows, blur upscaled as detail)
- [ ] Floating or intersecting objects (signs, props, clothing)
- [ ] Incorrect world scale (door 2.5 m tall, car 4 m long — check against real dimensions)
- [ ] Bad lighting (light without source, source without effect)
- [ ] Inconsistent art direction (one asset in a different style/era than its block)

## Functional checks

- [ ] `npm run typecheck` and `npm run build` pass
- [ ] No new console errors in the capture log
- [ ] Draw calls / triangle budget within `references/performance.md`
- [ ] LOD and instancing used where the asset repeats
- [ ] Licence recorded in `DATA_SOURCES.md` or generated-origin noted

## Honesty rules

- Screenshots are labelled with build, date and quality tier.
- SwiftShader numbers are never published as GPU performance.
- Stand-ins (bridge backdrop, far-shore buildings) are labelled as stand-ins everywhere
  they appear in docs or UI.
