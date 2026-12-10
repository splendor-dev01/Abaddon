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
