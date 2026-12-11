# 03 — ABADDON visual style guide

Deliverable 5 of the master visual production directive. Governing skill:
`.claude/skills/abaddon-visual-production/SKILL.md`. Approved references: `reference/concepts/`.

## 1. Identity

**A believable contemporary New York City at dusk, seen through a cinematic game camera.**
The world is real-data driven (NYC Open Data, TIGER/Line) with original procedural surface
interpretation. Everything on screen must look like it could be photographed in NYC today.

Keywords: *dusk-warm, wet asphalt, brick and stone, practical light, lived-in, street-level.*

## 2. Colour script

| Role | Colour | Use |
|---|---|---|
| Sky / ambient | #8fa3bd → #404a5c (dusk blue-grey) | environment, fog, far buildings |
| Practical warm | #ffb26b / #ffd25e | shop interiors, lamps, light pools |
| Brick base | #7a4a38 ± tint per building | facades |
| Asphalt | #2e3238 wet / #4a4f56 dry | roads |
| ABADDON purple | #7438e0 | emblem, HUD accents, street pair trim |
| Hero blue/silver | #4a7bd0 / #d8dde6 | Team Save the World |
| Villain crimson/black | #c2333a / #141418 | Team Destroy the World |

Contrast rule: warm practicals against cool dusk is the signature. Never uniform color
temperature across a frame. Saturation lives in light sources.

## 3. Composition (from `target-harlem-dusk.png`)

- Camera: third-person, height ≈ 1.55–1.7 m, slightly low, subject pair centre-left walking
  away down the sidewalk; street and traffic right; storefront anchor left.
- Framing: tree canopy in the upper frame; cornice lines converge to a vanishing point that
  holds a distant landmark silhouette (bridge backdrop).
- Depth layers: storefront detail (near) → pedestrians/props (mid) → traffic + signals →
  far blocks fading in fog → sky.

## 4. Geometry and detail

- Real dimensions, always: floors 3.0–3.4 m, doors 2.1 m, sidewalks 3–5 m, cars ≈ 4.5 m.
- Detail budget follows distance (see `references/performance.md`). Near-camera storefronts get
  full detail: sign band, awning, gate, mullions, interior boxes, light pool.
- Break repetition per block: tint, style, sign family, gate state, scaffold, litter.

## 5. Materials

PBR everywhere (`references/materials-textures.md`). Signature surfaces: wet asphalt with
puddles, warm glass, painted steel, brick with grime gradient. Roughness varies within every
surface; nothing uniformly shiny or uniformly matte.

## 6. Lighting

Dusk default (`references/environmental-lighting.md`). Practical lights leave evidence (pools,
glow). Soft sun shadows shape architecture; bloom restrained; AgX tone mapping at exposure ≈1.4.

## 7. Characters

Realistic humans (`references/character-anatomy.md`, `character-clothing.md`). Street pair:
black/white/purple streetwear, backpacks, natural proportions. Civilians look ordinary.
Heroes readable at 30 m by silhouette.

## 8. UI

Dark translucent panels (rgba(10,10,14,0.7–0.85)), 8–10 px radius, system font stack,
ABADDON purple accents, gold quest colour (#ffd25e). Layout per `target-harlem-dusk.png`:
player+level top-left, quest below, round minimap top-right, chat bottom-left, action row
bottom-right. Icons: simple, white, consistent stroke. No fake 3D chrome.

## 9. What we never do

Cyberpunk neon; oversaturated grading; primitive placeholders presented as final; real brand
logos; claiming stand-ins are real geography; hiding weak geometry with darkness or rain.
