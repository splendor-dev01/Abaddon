# City architecture — ABADDON visual reference

Target: **real contemporary NYC**. Every building must read as a specific, plausible NYC type.
Source data (footprints, heights, streets) is real; surface detail is original interpretation.

## Building typologies to support

| Typology | Where | Key traits |
|---|---|---|
| Brownstone / rowhouse | Harlem, Brooklyn | 3–5 storeys, brownstone or brick stoop, cornice, parlor-floor windows, area railings |
| Pre-war apartment | Harlem, UWS | 6–12 storeys, brick, limestone banding, fire escapes on side/front, water towers |
| Tenement walk-up | Lower E. Side, Harlem | 4–6 storeys, iron fire escape zig-zag, storefront ground floor |
| Commercial strip | 125th St, avenues | 1–2 storey retail with sign band, awning, roll gate, glass storefront |
| Modern mid-rise | mixed | Curtain wall or punched windows, metal panel, plain parapet |
| Tower (distant skyline) | Midtown extrusions | Setback massing, crown block, antenna block |

## Facade rules

- Floor height 3.0–3.4 m (commercial ground floor 3.6–4.2 m). Never 2 m floors.
- Window rhythm: double-hung sashes ≈ 0.9–1.2 m wide, 1.8–2.1 m tall, stone sills + lintels on
  older styles; ribbon or punched openings on modern.
- Fire escapes: painted steel zig-zag with landings per floor, on brick tenements and pre-wars.
- Cornices and parapets terminate every roof line; no floating flat boxes.
- Per-building variation: tint, era style, window grid, AC unit scatter, satellite dishes,
  rooftop water towers (wooden cylinder + steel legs) and HVAC boxes.

## Storefront system (ground floor)

- Sign band (box sign or channel letters) above the storefront, awning or roll gate below.
- Storefront glazing: 2.8–3.4 m high, mullions every 1.2–1.8 m, bulkhead 0.4 m, door recessed.
- Warm interior visible through glass at dusk (light pool on sidewalk is mandatory).
- Roll gates with graffiti tags on closed shops. Awnings: fabric, slight sag, no clipping walls.
- Signage language: original generic names only ("BODEGA", "DELI & GROCERY", "BARBERSHOP"…).
  No real brands or logos. See `src/street/signs.ts` for the approved name list.

## Street furniture (placement follows real DSNY/DOT patterns)

- Globe lamp posts (historic Harlem style: fluted post, green acorn globe) on the sidewalk edge.
- Green wire litter baskets at corners; fire hydrants at intervals; traffic signals with
  pedestrian heads at every intersection; green blade street-name signs at corners.
- Subway entrance: iron railing around the stair, green globe lamps, station-name panel with
  route roundels (A C B D etc.). No real MTA logo artwork — plain coloured circles with letters.
- Trees in tree pits (litter flap grate), NYC Street Tree Census species: honeylocust, pin oak,
  callery pear, ginkgo.

## Composition rules

- Architecture frames the street view: cornice lines converge on the vanishing point; a canopy
  of street trees in the upper frame; one strong storefront anchor at the near-left.
- Break repetition: never two identical storefronts side by side; vary signs, awnings, gate
  states, litter, scaffolding (sidewalk shed with plywood + pipe) every few lots.
- Construction scaffolding/sheds are part of the NYC look — use them deliberately.

## Rejection triggers

Generic glass boxes labelled "NYC"; European shingle roofs; 2 m floor heights; repeating one
facade texture over a whole block; floating signs; storefronts without interiors at dusk.
