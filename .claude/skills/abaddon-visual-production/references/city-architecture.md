# City architecture: rules for New York streets and buildings

These are the rules the slice uses (`src/street/facades.ts`, `ground.ts`, `props.ts`, `traffic.ts`). They are typical
values for New York building types, collected from common construction practice and street-design standards. They
are not a survey of individual buildings: real footprints, roof heights and construction years come from NYC Open
Data; the facade details are generated from these rules.

## Street section (W 125th St, measured from NYC planimetrics)

| Element | Value | Source |
|---|---|---|
| Right of way | ≈ 100 ft (30.5 m) | NYC Planimetric sidewalk + roadbed polygons |
| Roadway, curb to curb | 58 ft (17.7 m) | Planimetric roadbed `i36f-5ih7` |
| Sidewalks | ≈ 18 ft (5.5 m) north, 5.3 m south | Planimetric sidewalk `52n9-sdep` |
| Curb height | 6 in (0.15 m; slice uses 0.16 m) | NYC DOT Street Design Manual (typical) |
| Sidewalk flags | 5 × 5 ft (1.524 m) scored joints | NYC DOT standard sidewalk |
| Parking lane | 8 ft (2.4–2.6 m) | DOT typical |
| Bus lane | 11 ft (3.3 m), red-painted, "BUS ONLY" legends | DOT typical (W 125th St has offset bus lanes) |
| Crosswalk bars | 2 ft bars, 4 ft gaps (0.6 / 1.2 m), high-visibility ladder | MUTCD / DOT |
| Hydrants | DEP locations; no parking within 15 ft (4.6 m) | DEP hydrants `5bgh-vtsn`; NYC traffic rules |
| Street trees | Census location, DBH and species; 4 × 4 ft–5 × 10 ft pits | 2015 Street Tree Census `uvpi-gqnh` |

## Building types and dimensions

| Type (by construction year from the footprint data) | Floor-to-floor | Ground floor | Bays | Windows | Trim |
|---|---|---|---|---|---|
| Pre-1940 tenement / walk-up / loft (`y < 1940` or unknown) | 3.15 m | 4.4 m commercial | ≈ 2.15 m | 0.98 × 1.72 m double-hung, 0.22 m reveal | stone sills and lintels, pressed-metal cornice with brackets and dentils, belt course over the storefronts, fire escapes on ≥ 4-storey street fronts |
| Mid-century (1940–1989) | 2.9 m | 4.4 m | ≈ 2.6 m | up to 1.5 × 1.45 m, 0.14 m reveal | flat stone coping, no cornice |
| Modern (≥ 1990 and taller than 14 m) | 3.6 m | 4.4 m | mullion grid | curtain wall / ribbon windows | metal mullions, flat crown |

Rules that make streets look real rather than generated:

- Heights, footprints and years are real; only the openings are generated. Never invent a building where the
  footprint data has none.
- Window count per floor follows the frontage length and bay width; the windows of one building line up vertically
  and share one frame colour; neighbours differ (brick, tint, stone, cornice colour from a per-building seed).
- Party walls show only where a neighbour is lower; they are blank brick (no windows on lot lines).
- Storefronts: 4.4 m tall ground floor, piers between shops, sign band over the glass, roll-down gate box, 0.3–0.45 m
  bulkhead, recessed door. About one in six gates is down after hours; awnings on about a third.
- Sign text is plain generic commercial language (DELI & GROCERY, 99¢ & UP, BARBERSHOP...). No real business names,
  no logos. `src/street/signs.ts` holds the list.
- Fire escapes: platforms at every floor above the first, 0.9 m deep, spanning two bays, with ladder and drop ladder;
  black painted steel.
- Rooftops: parapet, water tanks on older buildings (≈ 3 m diameter cedar tanks on steel stands), bulkheads.

## Street furniture and fixtures

| Item | Dimensions / placement |
|---|---|
| Street lamp | ≈ 9 m davit pole at the curb, ≥ 30 m apart on both sides; warm 3000 K head; ABADDON banners every third pole |
| Traffic signal | at each avenue crossing corner; 3-head vehicle signal, pedestrian head with hand/person |
| Street name blade | green, white letters, on the signal pole at corners |
| Litter basket | DSNY green wire basket, 0.6 m Ø × 0.9 m, at corners |
| Subway entrance | stair opening ≈ 1.8 × 6 m with green-painted railing, two green globe lamps on posts (globe ≈ 0.4 m Ø), station name panel. The slice places it on the north side east of St Nicholas Ave from general knowledge (MTA entrance data was not reachable); see DATA_SOURCES.md |
| Hydrant | DEP location, ≈ 0.8 m tall |

## Vehicles

Generic shapes only: mid-size sedan (4.75 × 1.82 × 1.44 m), compact SUV (4.9 × 1.95 × 1.78 m), van (5.4 × 2.0 × 2.1 m),
40-ft bus (12.2 × 2.59 × 3.1 m). Taxis are plain yellow with a roof light and no medallion graphics. Buses use a
neutral two-tone, not a fleet livery.

## What still has to be learned before other neighbourhoods

Brownstone stoops and areaways (Brooklyn), Bronx courtyard apartments, Queens two-family houses and rail viaducts,
scaffolding (sidewalk sheds), basketball courts, parks. Each needs its own row in this file with measured values
before it is built.
