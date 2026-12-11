# 07 — First vertical slice implementation plan

Deliverable 9 of the master visual production directive. Scope: **one highly detailed New York
street (W 125th St, Harlem) + one male and one female playable character, playable through the
actual game camera**, matching `reference/concepts/target-harlem-dusk.png`.

Per the directive: "Do not generate an entire city before validating one complete street."

## Definition of done (acceptance)

1. `street.html` loads to a playable scene: WASD walk/run, mouse look, Tab switch between the
   male and female street characters, game follow camera (`src/camera/follow.ts`).
2. Framing matches the approved reference: sidewalk left with BODEGA-family storefront anchor,
   subway entrance with station panel + route roundels right, globe lamps, trees canopy,
   traffic (cabs, buses) on wet road, distant bridge silhouette at the street's vanishing point.
3. Dusk colour script: warm shop interiors + light pools on wet pavement vs cool sky; rain
   toggle keeps wet ground.
4. HUD matches the reference layout: player card with level ring + XP bar, Main Quest panel,
   round minimap with compass and player arrow, chat with World/Crew/System tabs, action row
   (Inventory, Skills, Map, Store, Settings).
5. Characters read like `target-character-duo.png`: black/white/purple streetwear, backpacks,
   natural proportions, mocap locomotion without foot sliding.
6. Zero console errors; typecheck + build pass; screenshots captured and compared.

## Implementation steps (this branch)

| # | Step | Module(s) | Status |
|---|---|---|---|
| 1 | Baseline capture + gap analysis vs reference | `scripts/street-shots.mjs` | ✅ done |
| 2 | Colour script: warm dusk balance (env, sun, fog, exposure), stronger shop pools | `street/main.ts`, `lightpool.ts` | 🔨 |
| 3 | HUD rebuild to reference: level ring/XP, minimap canvas, chat tabs, help hidden | `street.html` | layout only, labelled MOCK-UP, controls disabled |
| 4 | Distant bridge backdrop (documented art-directed stand-in) | `street/bridge.ts` (new) | off by default by owner decision, `?bridge=1` |
| 5 | Storefront anchor: BODEGA-family sign near spawn; richer interiors | `street/facades.ts`, `signs.ts` | 🔨 |
| 6 | Subway panel: "125 Street Station South" + A C B D roundels | `street/props.ts` | 🔨 |
| 7 | Character palette/tuning pass vs duo reference | `characters/skins.ts` | ✅ close |
| 8 | Verify: captures, compare, fix loop | shots + this doc | 🔨 |
| 9 | PR → merge → deploy preview | GitHub + Vercel | 🔨 |

## Camera and shot plan (QA)

| Shot | Camera | Compare to |
|---|---|---|
| `01-default-view` | spawn follow camera, east down sidewalk | `target-harlem-dusk.png` full frame |
| `02-walked-forward` | after 2.5 s walk | storefront/interior detail |
| `03-looking-street` | yaw right toward road | traffic, wet road, subway entrance |
| `04-rain-toggled` | dry state | material response |

## Known trade-offs (honest)

- The reference is a stylized concept render; a real-time browser scene matches its
  composition, lighting intent and content, not its every pixel. Per-asset QA compares
  category-by-category (storefront, signage, characters, lighting), not pixel-over-pixel.
- The bridge is an art-directed backdrop: real W 125th St has no bridge at its end.
- Multiplayer chat shows demo world messages until a real server exists (labelled in UI docs).
- Face-level character fidelity is limited by the current GLB pipeline (documented in 04).

## After approval (Phase E+)

Expand along the approved block: second storefront family, scaffolding shed, corner bodega
interiors, then widen to more of Harlem using the same validated asset kit.
