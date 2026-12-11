# Data sources

Status: `public/data/nyc-midtown.json` is **rebuilt from the primary sources** by `scripts/data/build_nyc.py`
(`fetch` then `build`; standard-library Python). Last build: December 10, 2026. Some fields are kept from the
prototype's file and are labelled "kept" below.

Projection: local meters from origin lat 40.781489324857006, lon −73.97696290461201; x = east, y = north
(world z = −y), x = (lon − lon0)·111320·cos(lat0), y = (lat − lat0)·110540. Manhattan grid axis: avenues run about 60.9°
from east.

| Field in the JSON | Content | Source | License / terms | Status |
|---|---|---|---|---|
| `bld` | 7,115 footprints whose centroid is in the Midtown play district, with roof heights (int16, decimeters). Footprints are simplified to 0.35 m and rounded to whole meters | NYC Open Data **Building Footprints** (`5zhs-2jue`, NYC Office of Technology and Innovation), SODA API, rows last updated 2026-12-06. Manhattan tax lots only (`base_bbl` 1…); feature codes 2100 building, 5100 under construction and 5110 garage are kept. Skybridges (2110), cantilevers (1006) and minor structures (1000-series) are dropped; 56 rows with no roof height are skipped | NYC Open Data Terms of Use | Rebuilt |
| `lod` | 4,590 Manhattan towers outside the district (roof ≥ 30 m and footprint ≥ 150 m²), used for the distant skyline | same | same | Rebuilt |
| `roads`, `names` | 13,325 street segments with class and name. TIGER chains are split at every shared vertex, so segments meet at intersections. Classes: 1 S1100 highway, 2 S1200 avenue, 3 S1400 local street, 4 S1630 ramp, 5 S1710/S1720/S1820/S1830 walkway, stairs or path, 6 S1730 alley | US Census **TIGER/Line 2024** roads, New York County (`tl_2024_36061_roads.zip`, www2.census.gov) | Public domain (US Government work) | Rebuilt |
| `parks` | 203 NYC Parks properties in Manhattan (≥ 0.3 acre; strips, malls, parkways and lots left out), outer ring simplified to 1.5 m. Central Park and Bryant Park come first because the tree planting uses them | NYC Open Data **Parks Properties** (`enfh-gkve`, NYC Parks) | NYC Open Data Terms of Use | Rebuilt (replaces the old hand-placed rectangles) |
| `land`, `landNames` | Shorelines of Manhattan, Brooklyn, Queens and the Bronx, clipped to the map window | NYC Open Data **Borough Boundaries** (`gthc-hcne`, NYC Department of City Planning, clipped to the shoreline) | NYC Open Data Terms of Use | Rebuilt |
| `land` (New Jersey) | New Jersey shore | Natural Earth 1:10m land | Public domain | Kept (coarse) |
| `globe` | World coastlines for the opening globe | Natural Earth 1:110m land | Public domain | Kept |
| `avenues`, `streets`, `district`, `grid`, `origin` | Projection and grid-axis offsets used for zones and spawn points | Derived by hand in the prototype | n/a | Kept. Checked against the new TIGER centerlines: most avenues are within 3 m; 12th Ave is 7 m off, 9th Ave 19 m and 11th Ave 21 m. The 6th Ave check mixes in segments named "6th Ave" outside Midtown; in Midtown TIGER calls it "Ave of the Americas" |

## City surface textures

`scripts/data/fetch_polyhaven.py` downloads these from the Poly Haven API (api.polyhaven.com, dl.polyhaven.org) into
`public/assets/textures/`. Each is 512 px and normalized so the game can multiply a surface by it
(`src/world/surfaces.ts`).

| Texture | Used on | Real size | Authors (Poly Haven) | License |
|---|---|---|---|---|
| Brick Wall 001 (`brick_wall_001`) | wall areas of the two brick facade styles | 3 m | Dimitrios Savva (photography), Rob Tuytel (processing) | CC0 1.0 |
| Concrete Wall 003 (`concrete_wall_003`) | wall areas of the two stone/concrete facade styles | 3 m | Dimitrios Savva, Rico Cilliers | CC0 1.0 |
| Asphalt 02 (`asphalt_02`) | road surfaces | 3 m | Rob Tuytel | CC0 1.0 |
| Concrete Pavement (`concrete_pavement`) | sidewalks and open ground | 1.8 m | Charlotte Baglioni | CC0 1.0 |

The window layouts on the facades are still the prototype's procedural drawings (original work). They are not
photographs of the real buildings: no per-building facade data is used.

One-way street directions are encoded in code (`world/streets.ts`, `AVDIR`) from known Manhattan patterns, not from a
dataset. Buildings across the rivers are procedural stand-ins (`world/filler.ts`), not real data.

Bundled code: `reference/vendor/three-r128.min.js` is three.js r128 (MIT, see `three-LICENSE.txt`), kept so the
original prototype can run where cdnjs is not reachable. Fonts are loaded from Google Fonts (Big Shoulders Display,
Instrument Sans; SIL Open Font License).

## Characters (human bodies and animation)

Built by `tools/characters/build_humans.py` (headless Blender, pip package `bpy` 5.3.1) into
`public/assets/characters/*.glb`. The script reads the files below as data only.

| Input (in `assets-src/`) | Content | Upstream | License |
|---|---|---|---|
| `makehuman/base.obj`, `makehuman/targets/*.target`, `makehuman/eyes/brown_eye.png` | MakeHuman base mesh (19,158 verts), macro shape targets (gender, age, muscle, weight, African/Asian/Caucasian), eye texture | github.com/makehumancommunity/makehuman @ a8bc2d5 | CC0 1.0 (`makehuman/LICENSE-CC0.md`, from the repo's LICENSE.ASSETS.md) |
| `makehuman/rig/rig.cmu_mb.json`, `makehuman/rig/weights.cmu_mb.json` | 31-bone skeleton (CMU/MotionBuilder names) and skin weights for the base mesh | github.com/makehumancommunity/mpfb2 @ 3dd4b20 | CC0 1.0 (`makehuman/rig/LICENSE-MPFB2-ASSETS-CC0.md`) |
| `mocap/cmu/*.bvh` | CMU Graphics Lab Motion Capture Database, BVH conversion by B. Hahne (2010): 07_01, 08_01 walk; 09_01 run; 10_01 kick; 13_11, 16_01 jump; 13_17, 14_01 boxing; 40_10 idle | github.com/una-dinosauria/cmu-mocap @ 09a07f5 | "free for use in research and commercial projects worldwide" (CMU), no added restrictions by the converter (`mocap/cmu/READMEFIRST.txt`). Credit: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217." |

| `makehuman/system/skins/*` | 7 skin materials and their diffuse textures (young/middle-aged/old; African, Asian, Caucasian), re-encoded to 1024 px JPEG | MakeHuman 1.1 system assets, download.tuxfamily.org/makehuman/assets/1.1/base/skins | CC0 1.0 (see note) |
| `makehuman/system/hair/*` | 10 hair proxies (.mhclo/.obj/.mhmat) and diffuse textures (palette PNG with alpha, 1024 px): afro01, bob01, bob02, braid01, long01, ponytail01, short01–04 | same, `/hair` | CC0 1.0 |
| `makehuman/system/eyebrows/*`, `eyelashes/*` | eyebrow001, eyebrow006, eyelashes01, eyelashes02 (256 px) | same, `/eyebrows`, `/eyelashes` | CC0 1.0 |
| `makehuman/system/clothes/*` | 12 outfits (male casual 01–06, work 01, elegant 01; female casual 01–02, elegant 01, sport 01) and shoes01–03, 1024 px JPEG | same, `/clothes` | CC0 1.0 |

Note on the MakeHuman system assets: the 2016 headers inside the `.mhclo`/`.mhmat` files still say "AGPLv3". The
MakeHuman project later released all its assets under CC0: `LICENSE.md` in github.com/makehumancommunity/makehuman,
section C, says the base mesh, proxies, targets, textures and clothes ("any MHCLO-based asset") are CC0 1.0. The headers
were not updated after that change. `tools/characters/vendor_mh_system.py fetch|vendor` downloads them and copies the
subset we use. It keeps the text files unchanged and changes only the diffuse textures:
- Smaller sizes and different formats.
- The MakeHuman logo on five shirts (female casual 01/02, male casual 02/04/06) is painted over with plain fabric from
  the same texture, because a civilian in the game should not wear another project's brand.
- shoes05 and shoes06 were left out because their stripe and swoosh marks look like commercial trademarks.
Normal and AO maps are not used yet.

`tools/characters/mhproxy.py` (our own code) fits each proxy to each morphed body from the proxy's barycentric binding
and interpolates skin weights from the same reference vertices. Each proxy's `delete_verts` list becomes the skin the
game hides under it.

The armour, the five playable skin sets and the alternative palette-coloured civilian garments are made by the build
script itself (original work).

## Street slice additions (branch arena/c1cff8b4-abaddon)

| Asset | Source | License | Note |
|---|---|---|---|
| Bridge backdrop (`src/street/bridge.ts`) | original procedural geometry | original work | **Art-directed stand-in** as composed in `reference/concepts/target-harlem-dusk.png`. Real W 125th St has no bridge at its end; this silhouette is scene composition only and must never be presented as real geography |
| Station panel "125 Street Station South" + A/C/B/D bullets (`src/street/props.ts`) | original canvas artwork | original work | plain coloured circles with letters; no MTA logo artwork used |
| ABADDON banner/emblem, storefront sign atlas | original canvas artwork | original work | generic business names only, no real brands |
