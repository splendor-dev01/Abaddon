# Data sources

Status: **inherited from the prototype, not yet re-fetched from the primary sources.** The file
`public/data/nyc-midtown.json` is byte-for-byte the JSON that was embedded in `reference/fault-line-nyc.html`.
Rebuilding it from the primary sources with scripts in `scripts/` is the next pipeline milestone.

Projection: local meters from origin lat 40.781489324857006, lon −73.97696290461201; x = east, y = north
(world z = −y). Manhattan grid axis: avenues run about 60.9° from east.

| Field in the JSON | Content | Upstream source (as recorded in HANDOFF.md) | License / terms | Status |
|---|---|---|---|---|
| `bld` | 7,179 Midtown footprints + roof heights (int16, decimeters) | NYC Open Data, Building Footprints (dataset 5zhs-2jue), via GitHub mirror `anchitjaincfa/manhattan-3d` | NYC Open Data Terms of Use; **the mirror has no license file** | Must be re-fetched directly from NYC Open Data |
| `lod` | 4,646 towers outside the district (distant skyline) | same as above | same | same |
| `roads`, `names` | Street centerlines with class and name | US Census TIGER/Line roads, via `fillerwriter/nyc-streets` (Unlicense) | Public domain (US Government work) | Re-fetch from census.gov |
| `land`, `landNames` | Manhattan, Brooklyn, Queens, Bronx shorelines; New Jersey | NYC borough boundaries via `dwillis/nyc-maps`; NJ from Natural Earth 1:10m land | NYC Open Data Terms of Use; Natural Earth is public domain | NJ is coarse (1:10m) |
| `globe` | World coastlines for the opening globe | Natural Earth 1:110m land | Public domain | OK |
| `parks` | Central Park (south part) and Bryant Park | **Hand-placed 4-corner rectangles, not dataset outlines** | n/a | Replace with NYC Parks properties data |
| `avenues`, `streets`, `district`, `grid` | Grid-axis offsets used for zones and spawn points | Derived by hand from the street data | n/a | Derived values |

One-way street directions are encoded in code (`world/streets.ts`, `AVDIR`) from known Manhattan patterns, not from a
dataset. Buildings across the rivers are procedural stand-ins (`world/filler.ts`), not real data.

Bundled code: `reference/vendor/three-r128.min.js` is three.js r128 (MIT, see `three-LICENSE.txt`), kept so the
original prototype can run where cdnjs is not reachable. Fonts are loaded from Google Fonts (Big Shoulders Display,
Instrument Sans; SIL Open Font License).
