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

## W 125th St vertical slice (`street.html`)

`public/data/w125.json` is built by `scripts/data/build_w125.py` (`fetch` then `build`; standard-library Python). Last
build: December 11, 2026. Local frame: metres, origin at the TIGER/Line vertex of W 125th St × St Nicholas Ave
(lon −73.952591, lat 40.810765); +x runs along W 125th St toward Frederick Douglass Blvd (bearing 118.9°). Window
680 × 520 m. The ground is treated as flat: the footprints give ground elevations of 7.6–9.1 m along this stretch.

| Field in the JSON | Content | Source | License / terms |
|---|---|---|---|
| `buildings` | 398 footprints with BIN, roof height, ground elevation and construction year | NYC Open Data **Building Footprints** (`5zhs-2jue`), from the `build_nyc.py` cache | NYC Open Data Terms of Use |
| `sidewalk`, `roadbed`, `median`, `curbs` | 37 sidewalk, 69 roadbed and 16 median polygons; 180 curb lines | NYC Open Data **NYC Planimetric Database**: Sidewalk (`52n9-sdep`), Roadbed (`i36f-5ih7`), Median (`ees7-4ufv`), Curbs (`5xvt-8cbk`) | NYC Open Data Terms of Use |
| `trees` | 416 street trees with species, trunk diameter and condition | NYC Open Data **2015 Street Tree Census** (`uvpi-gqnh`) | NYC Open Data Terms of Use |
| `hydrants` | 101 hydrants | NYC Open Data **DEP Hydrants** (`5bgh-vtsn`) | NYC Open Data Terms of Use |
| `streets` | 22 named centrelines with MTFCC class | US Census **TIGER/Line 2024** roads, New York County | Public domain |

Not from data (generated by rules in `src/street/`, stated in the code comments): facade details, storefronts, shop
interiors and signs (invented generic names), lamps, signals, street-name blades, litter baskets, banners, parked and
moving vehicles, and pedestrians' paths. **The subway entrance position is from general knowledge, not from MTA
data**, because data.ny.gov (MTA datasets) is not reachable from this build environment. The station panel and the
(now optional) bridge backdrop are listed under "Street slice additions" at the end of this file. No MTA logo or vehicle livery is
used.

### Slice textures and HDRIs

`scripts/data/fetch_street_assets.py` downloads these from the Poly Haven API (api.polyhaven.com, dl.polyhaven.org)
into `public/assets/street/`. `public/assets/street/assets.json` lists every file with its authors and page. Diffuse
and normal maps are 1024 px; ARM (AO, roughness, metalness) and height maps are 512 px. All are CC0 1.0.

| Asset | Used on | Real size | Authors (Poly Haven) |
|---|---|---|---|
| `brick_wall_006` | red brick facades | 3 m | Jan Burghardt |
| `red_brick_03` | dark red brick facades | 1 m | Rob Tuytel |
| `brick_wall_10` | brown brick facades | 1.9 m | Dimitrios Savva |
| `factory_brick` | tan brick facades | 1.5 m | Rob Tuytel |
| `brick_wall_003` | buff (post-war) brick facades | 4 m | Rob Tuytel, Dimitrios Savva |
| `concrete_wall_003` | stone trim: sills, lintels, cornices, bases | 3 m | Dimitrios Savva, Rico Cilliers |
| `asphalt_02` (+ height map) | roadway, puddles | 3 m | Rob Tuytel |
| `concrete_pavement` (+ height map) | sidewalk slabs, puddles | 1.8 m | Charlotte Baglioni |
| `granite_tile_02` | curb stones | 1.88 m | Charlotte Baglioni |
| `painted_metal_shutter` | storefront roll-down gates | 2 m | Dario Barresi, Rico Cilliers, Charlotte Baglioni |
| `dirty_concrete` | empty lots, roofs | 3 m | Rob Tuytel |
| HDRI `modern_evening_street` (1K, RGBE PNG) | image-based light | — | Grzegorz Wronkowski |
| HDRI `cedar_bridge_sunset_2` (upper hemisphere, JPEG) | sky dome | — | Dario Barresi |

### ABADDON Duo characters

`duo_male.glb` and `duo_female.glb` (`tools/characters/duo.py`) use the same MakeHuman CC0 body, skins
(`young_african_male`, `young_african_female`), eyelashes and eye texture, the MPFB2 CC0 rig and the CMU clips as the
street characters. Clothes, shoes, hair, accessories and every texture map are original, generated by the build
script. The face colours are projected from the owner's character sheet `reference/concepts/target-character-duo.png`
(an AI render supplied by the owner as the approved target, copied to `assets-src/duo/ref.png`); no other image is used.
Marks are the ABADDON winged-V and chevron, drawn by the script; no commercial logo.


### Character textures for phones (KTX2)

- `public/assets/characters/*.ktx2.glb`: the same models as the `.glb` files, with textures re-encoded as KTX2 /
  Basis Universal (colour, ORM: ETC1S; normal maps: UASTC, capped at 512 px) by `tools/characters/ktx2.sh`.
  Tools: KTX-Software 4.4.2 (Khronos, Apache-2.0, release binary from github.com/KhronosGroup/KTX-Software) and
  glTF-Transform CLI 4.5.1 (MIT). Phones load these; desktops keep the WebP files.
- `public/assets/basis/basis_transcoder.{js,wasm}`: copied unchanged from three.js r187
  (`examples/jsm/libs/basis/`, Apache-2.0, Binomial LLC).
- Duo garments (rebuilt 2026-12-13): ambient occlusion baked with Blender Cycles from the character's own geometry,
  procedural cloth folds and stitched seams painted by `tools/characters/duo.py` (no external data).

### Street characters

`street_male.glb` and `street_female.glb` are built by `tools/characters/build_humans.py` from the MakeHuman CC0
assets and CMU clips in the next section. Their clothes, hair, earrings and backpack are original geometry made by
`tools/characters/outfits.py` (`build_street_outfits`). The sneakers carry the ABADDON chevron, not a commercial mark.
They use the skins `young_african_male` and `young_african_female`. The latter was added for them: MakeHuman 1.1
`young_darkskinned_female_diffuse.png` from download.tuxfamily.org/makehuman/assets/1.1/base/skins, CC0 1.0,
re-encoded to a 1024 px JPEG in `assets-src/makehuman/system/skins/young_african_female/`. The design follows the
owner's concept sheet `reference/concepts/abaddon-characters-turnaround.webp` (an AI render, used as reference only).

Their hair is MakeHuman CC0 hair, from the same 1.1 system assets as the civilians. The male has `short02`, `afro01` and
`short04`; the female has `braid01`, `ponytail01` and `long01`. The wardrobe picks one; the sculpted original-geometry
hair stays as the fourth choice.

**Fabric detail** (`public/assets/characters/fabric/`) comes from `scripts/data/fetch_fabrics.py`. It takes the
normal and ARM (AO/roughness/metal) maps at 512 px from the Poly Haven API. The sizes are those Poly Haven gives,
and the shader tiles the maps at real scale. All are CC0 1.0 (polyhaven.com/license); `fabric.json` lists them.

| Texture | Used on | Real size | Authors (Poly Haven) |
| --- | --- | --- | --- |
| `cotton_jersey` | tees, tops, MakeHuman suits | 0.264 m | colormass, Rico Cilliers |
| `jogging_melange` | joggers, cargo pants | 0.273 m | colormass, Rico Cilliers |
| `bi_stretch` | jackets, backpacks, gloves | 0.265 m | colormass, Rico Cilliers |
| `fabric_leather_02` | sneakers, gloves, belts | 0.5 m | Rob Tuytel |

The skin pores are procedural shader noise, not data. The reduced meshes for distant people are made in the
browser with meshoptimizer 1.3.0 (MIT, Arseny Kapoulkine, npm `meshoptimizer`).

## Characters (human bodies and animation)

Built by `tools/characters/build_humans.py` (headless Blender, pip package `bpy` 5.3.1) into
`public/assets/characters/*.glb`, then compressed by `tools/characters/compress.sh` with the glTF-Transform CLI
4.5.1 (npm `@gltf-transform/cli`, MIT, Don McCurdy; dedup, texture resize and WebP, meshopt). The compression changes
encodings only, not content. The game decodes them with three's WebAssembly meshopt decoder; in browsers with
WebAssembly switched off it uses `src/characters/vendor/meshopt_decoder_reference.js`, the pure-JavaScript reference
decoder copied unchanged from meshoptimizer 1.3.0 (MIT, Arseny Kapoulkine; reference decoder by Jasper St. Pierre).
The script reads the files below as data only.

| Input (in `assets-src/`) | Content | Upstream | License |
|---|---|---|---|
| `makehuman/base.obj`, `makehuman/targets/*.target`, `makehuman/eyes/brown_eye.png` | MakeHuman base mesh (19,158 verts), macro shape targets (gender, age, muscle, weight, African/Asian/Caucasian), eye texture | github.com/makehumancommunity/makehuman @ a8bc2d5 | CC0 1.0 (`makehuman/LICENSE-CC0.md`, from the repo's LICENSE.ASSETS.md) |
| `makehuman/rig/rig.cmu_mb.json`, `makehuman/rig/weights.cmu_mb.json` | 31-bone skeleton (CMU/MotionBuilder names) and skin weights for the base mesh | github.com/makehumancommunity/mpfb2 @ 3dd4b20 | CC0 1.0 (`makehuman/rig/LICENSE-MPFB2-ASSETS-CC0.md`) |
| `mocap/cmu/*.bvh` | CMU Graphics Lab Motion Capture Database, BVH conversion by B. Hahne (2010): 07_01, 08_01 walk; 09_01 run; 10_01 kick; 13_11, 16_01 jump; 13_17, 14_01 boxing; 40_10 idle; for Hero/Destroyer only: 09_06 fast run (sprint), 16_05 jump landing, 69_16 and 69_18 turning in place, 77_09 hit reaction, 90_16 falling down, 111_06 getting up, 139_05 drawing a weapon | github.com/una-dinosauria/cmu-mocap @ 09a07f5 | "free for use in research and commercial projects worldwide" (CMU), no added restrictions by the converter (`mocap/cmu/READMEFIRST.txt`). Credit: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217." |

| `makehuman/system/skins/*` | 8 skin materials and their diffuse textures (young/middle-aged/old; African, Asian, Caucasian), re-encoded to 1024 px JPEG | MakeHuman 1.1 system assets, download.tuxfamily.org/makehuman/assets/1.1/base/skins | CC0 1.0 (see note) |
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
| Bridge backdrop (`src/street/bridge.ts`) | original procedural geometry | original work | **Art-directed stand-in** as composed in `reference/concepts/target-harlem-dusk.png`. Real W 125th St has no bridge at its end; this silhouette is scene composition only and must never be presented as real geography. **Off by default since 2026-12-11**; `street.html?bridge=1` shows it |
| Station panel "125 Street Station South" with routes "A C B D" (`src/street/props.ts`) | original canvas artwork | original work | plain white text since 2026-12-11; the earlier coloured circles copied MTA route colours and were removed. No MTA logo artwork used |
| ABADDON banner/emblem, storefront sign atlas | original canvas artwork | original work | generic business names only, no real brands |
| Street furniture P1 (`src/street/furniture.ts`): manhole covers, sidewalk cellar doors, one sidewalk shed, parking pay stations, a bus stop sign | original geometry and original canvas atlas (cover pattern, diamond plate, sign and kiosk faces) | original work | **Placed by rule, not from data**: no manhole, vault-door, shed, meter or bus-stop dataset was used. The bus routes on the sign (M60-SBS, Bx15, M100, M101) are from general knowledge, not MTA data; the sign uses an original layout with no MTA logo or colours |

## Game districts at street level (`public/data/district_*.json`)

Written by `scripts/data/build_district.py` from the same NYC Open Data layers as the W 125th St slice, but in the
game's own frame (origin of `nyc-midtown.json`, x east, z south). The slice's generators build these districts inside
the game.

| File | Area | Contents | Sources | Licence |
|---|---|---|---|---|
| `district_midtown.json` | The game's whole playable Midtown: its district rectangle (about 29th to 65th St, river to river: 12th Ave to the East River) plus 60 m, from the bounding box lat 40.7386-40.7783, lon -74.0092 to -73.9546, fetched 2026-12-11 | 7,406 building footprints with roof height, ground elevation, year and BIN; 985 sidewalk, 2,024 roadbed and 821 median polygons; 5,658 curb lines; 9,578 live street trees; 2,651 hydrants (3.8 MB) | NYC Open Data 5zhs-2jue, 52n9-sdep, i36f-5ih7, ees7-4ufv, 5xvt-8cbk, uvpi-gqnh, 5bgh-vtsn | NYC Open Data Terms of Use |
| `district_times_square.json` | W 42nd to W 48th St, 6th to 8th Ave (lat 40.7555-40.7625, lon -73.9905 to -73.9800), fetched 2026-12-11 | 546 building footprints with roof height, ground elevation, year and BIN; 55 sidewalk, 111 roadbed and 54 median polygons; 285 curb lines; 349 live street trees (species, trunk diameter); 189 hydrants | NYC Open Data 5zhs-2jue, 52n9-sdep, i36f-5ih7, ees7-4ufv, 5xvt-8cbk, uvpi-gqnh, 5bgh-vtsn | NYC Open Data Terms of Use |

The game's lighting now also uses the slice's two CC0 Poly Haven HDRIs (`public/assets/street/hdri/`, listed above):
"Modern Evening Street" for image-based light and reflections, "Cedar Bridge Sunset 2" for cloud structure in the sky.

## City War (`src/conflict/`, `server/`)

- **Sites, extract points, precinct and the prison location** are points on the district's real street grid,
  placed at the named Midtown intersections (`SITES`, `EXTRACTS`, `PRECINCT` in `src/conflict/rules.ts`). The business
  names (Corner bodega, Midtown Mercantile Bank, Forty-Seventh Gem Exchange) are invented and do not stand for real
  businesses. The Midtown Detention Center is a fictional building, placed in the world away from the district.
- **Prison textures** reuse the Poly Haven CC0 textures already listed above (concrete_wall_003, dirty_concrete,
  asphalt_02, painted_metal_shutter).
- **Server dependency:** `ws` 8.23.2 (MIT, github.com/websockets/ws), no dependencies of its own and no install
  scripts. Dev-only type packages: `@types/node`, `@types/ws` (MIT, DefinitelyTyped).

- **Supply depots** (`DEPOTS` in `src/conflict/arms.ts`) are two street corners from the district's street grid in
  `nyc-midtown.json` (10th Ave and W 46th St, Madison Ave and E 45th St: the avenue lines, with streets 42 and 47 and
  the uniform block spacing between them), moved 11 m into the corner onto the sidewalk. The depots themselves are
  fictional.

## Weapons and armour (F1)

- `public/assets/weapons/weapons.glb`: seven fictional weapons (P-9, K-7, R-16, S-12, L-50, KX-7 knife, riot baton),
  casings and a 12-gauge shell, modelled in code by `tools/weapons/build_weapons.py` (Blender as the `bpy` module,
  procedural PBR materials, no textures, no third-party models), compressed with the project's meshopt step. Names
  and shapes are invented and carry no maker's marks; they are generic firearm forms, not copies of real products.
- Armour pieces (helmets, vests, suit, gloves, knee and thigh guards, boots) are built per body inside the character
  pipeline by `tools/characters/armor.py` from the CC0 MakeHuman bodies already listed above (same method as the
  outfits: shells pushed from the body surface, rigid parts bound to bones).
- Weapon and armour numbers (damage, range, rates, protection, weight) are game-design values, not real ballistics.
- All weapon sounds are synthesized in the browser with WebAudio (`src/combat/guns.ts`); no recorded audio.

## Hero and Destroyer insignia

`public/assets/characters/insignia_hero.png` (globe) and `insignia_destroyer.png` (spiked skull) are original
drawings made by `tools/characters/insignia.py` (Pillow, shapes drawn in code; continent outlines hand-approximated, not
taken from map data). They follow the designs in the owner's key art and contain no third-party marks.

## Drivable vehicles (V1)

- `public/assets/vehicles/sedan.glb` is an **original** four-door sedan built entirely by script in Blender
  (`tools/vehicles/build_car.py`: lofted cross-sections, subdivision, boolean wheel arches, ray-cast lamp, grille and
  trim patches, modelled interior, steering wheel and four wheels). It has no badges or commercial logos and does not
  copy any real car or game asset. Compressed with `tools/vehicles/compress.sh` (gltf-transform dedup + meshopt).
  Source: `assets-src/vehicles/sedan_raw.glb` / `.blend`.
- Handling (`src/vehicles/sim.ts`, `specs.ts`) is our own planar tyre model; its figures are design targets, not
  measurements of a real car.
- Engine and horn sounds are synthesized at runtime with Web Audio; no recorded samples.

## Vehicle classes (V2)

- `public/assets/vehicles/{compact,suv,sports,muscle,van,police,taxi}.glb` come from the same script
  (`CAR_CLASS=<class> tools/vehicles/build_car.py`): each class is modelled with its own greenhouse, roof, door count
  and trunk in the sedan's frame, then deformed to its own length, width, wheelbase and heights, with wheel arches cut
  at its own axles and tyre size. Class extras: a light bar and push bar (police, two-colour stripe), a blank roof
  sign (taxi, no company name or livery), a trunk spoiler (sports), a hood scoop (muscle). All shapes are original,
  with no badges, logos or real-world liveries. The police paint is generic white with a blue stripe; no NYPD marks.
- Class names in the game (Meridian, Kestrel, Ridgeline, Vanta, Brawler, Porter) are invented.
- Handling figures per class (`src/vehicles/specs.ts`) are design targets for the class, not data for any real model.
- Repair garages (`GARAGES` in `src/conflict/rules.ts`) are fictional businesses placed at real intersections
  (11th Ave & W 46th St, 10th Ave & W 38th St, 8th Ave & W 55th St), positioned from the street grid in
  `public/data/nyc-midtown.json`. Their signs are drawn at runtime on a canvas.
- Food spots and pharmacies (`FOOD` in `src/conflict/rules.ts`: a halal cart, a deli, a slice joint, a taco truck, a diner, three pharmacies) are fictional businesses placed at real Midtown intersections from the same street grid; their prices and the health they restore are game rules, not real data.
- Stores (`STORES` and `HOMES` in `src/conflict/stores.ts`: three gun stores, four bodegas, two clothing stores, a realty office and three apartments) are fictional businesses and homes placed at real Midtown intersections from the same street grid. Their names, prices, the health a snack restores, the scratch-ticket odds and the designer colourways are game rules and original designs, not real data. Store signs are drawn at runtime on a canvas (no image assets). Money is in-game only.
- Tyre and engine smoke, skid marks, indicator ticks and the siren are generated at runtime (shaders and Web Audio).
- Havoc (N7, `src/conflict/havoc.ts`): the fourteen storefronts that can be damaged (`HSITES`: a diner, a hardware store, a laundromat, a souvenir shop, a tyre shop, a newsstand, a pawn shop, an electronics store, a florist, a pharmacy annex, a cafe, a wine shop, an auto-glass shop, a bait shop) and the three firehouses (`FIREHOUSES`: "Engine Co. 9 / Ladder 4", "Engine Co. 22", "Rescue Co. 3") are fictional, placed at real Midtown intersections from the same street grid; the company numbers are invented and do not match real FDNY units or houses. The fire engine is the existing van model painted red, with a light bar, ladder rack, roof cannon and "MIDTOWN FIRE · RESCUE" side markings drawn at runtime (an invented service, no FDNY marks). The GL-40 launcher (`makeLauncher` in `src/combat/guns.ts`) is an original procedural three.js model, not a copy of a real product. Scorch marks, broken glass, rubble, the plywood "DANGER · KEEP OUT" board, sawhorses, caution tape, flames, smoke, water and steam are generated at runtime (canvas textures, instanced meshes and points; no image or model files). Blast radius, damage, burn time, spread chance, engine speed and payouts are game rules, not real data.

## Vehicles V3–V6: places, routes and names

- The street grid numbers in `src/vehicles/grid.ts` (the rotated axes, avenue centre lines 12th to 6th Ave, measured
  centre lines of W 30th, 34th, 42nd, 47th, 50th, 53rd, 57th and 59th St, the others interpolated) were measured from
  `public/data/nyc-midtown.json` (NYC street centrelines, above). Police units, the armoured convoy and job and event
  routes drive this grid; road names in witness descriptions come from it.
- Fictional businesses at real intersections: the car dealer "Westside Motor Mart" (11th Ave & W 54th St, where
  Midtown's real dealers cluster), the chop shop "Pier 76 Salvage" (11th Ave & W 38th St) and the impound counter at
  the Midtown North precinct block (8th Ave & W 54th St; the precinct's location is real, the counter is invented).
- Events ("11th Avenue sprint", "Hell's Kitchen loop", "Theatre District drift"), their par and gold times, list
  prices, upgrade prices and job pay are game design numbers, not data. The armoured convoy, its route (11th Ave
  from W 57th St, W 42nd St to 7th Ave) and its cargo are invented.
- Car horns and the police wail for units on the road are generated at runtime with Web Audio oscillators.

## Vehicle showroom (`src/showroom/`)

- **Figures.** Top speed, 0–100 km/h, 100–0 km/h braking distance and cornering grip (`src/vehicles/ratings.json`)
  are **measured** by driving each class in the game's own simulation (`src/vehicles/ratings-measure.ts`, run by
  `scripts/vehicles/rate.ts`). They describe ABADDON's fictional cars as the game drives them, not any real vehicle.
  `tests/vehicle-sim.test.ts` fails if the file no longer matches the physics.
- **Prices and reputation needs** come from `PRICES` / `REP_NEED` in `src/conflict/rules.ts` (game economy, in-game
  credits only).
- **Car models** are the same original script-built GLBs as in the street (see "Vehicle classes (V2)" above). The
  showroom adds no new model.
- **Paint finishes, rims, calipers and tint** (`src/vehicles/look.ts`) are material parameter sets on the models'
  own named materials (clearcoat, metalness, roughness, three.js iridescence for pearl). No texture or asset is added.
- **Studio.**
  - Reflections use three.js `RoomEnvironment` (MIT, part of three r187), prefiltered with PMREM.
  - The floor, walls, the turntable's groove roughness map, the light sweep and the contact shadow are drawn at
    runtime on canvases (`src/showroom/stage.ts`). No external image is used.
- **UI sounds** are synthesised with the Web Audio API at runtime. No audio files are used.

## The Strip and the solo activities (`src/conflict/strip.ts`, `src/conflict/solo.ts`)

- **The Strip's course** (12th Ave, W 32nd to W 40th St, the northbound roadbed): the lanes were placed by sampling
  the district's own road and raised-surface rasters (built from the NYC Planimetric Database and TIGER data above)
  across 12th Ave every 100 m, and by keeping 1 m clear of the signal and lamp poles on the median kerb
  (`src/world/posts.ts`). Parked cars and through traffic are kept off the course; cross-street traffic is not.
- **Race times.** `src/vehicles/strip-times.ts` holds the time each car class takes, flat out from a standstill, to
  each 25 m mark up to 650 m. It is **measured** by driving each class in the game's own simulation
  (`src/vehicles/strip-measure.ts`, run by `scripts/vehicles/strip-times.ts`); `tests/vehicle-sim.test.ts` fails if
  the file no longer matches the physics. Bots race at a pace taken from these curves; stakes, the house's daily cap
  and bot skill steps are game design numbers.
- **Places.** Signal boxes, speed cameras and the six shops stand at real Midtown intersections (or mid-block between
  two of them) taken from `src/conflict/places.ts` (corners from the district's NYC street centrelines). The 17
  landmarks are real places at the corner or block they stand on (for example Times Square at 7th Ave & W 45th St,
  Carnegie Hall at 7th Ave & W 57th St); "Grand Central (Madison Ave side)" is marked at Madison Ave & E 42nd St,
  a block west of the terminal, because the district ends at Madison Ave.
- **Fictional.** The six businesses ("Kitchen Suds Laundromat", "Twelve Corners Deli", "Slice of Hell Pizza",
  "Garment Row Alterations", "Westside Auto Glass", "Fifth Ave Shoe Repair") are invented names; their prices and
  takings, the camera and tag rewards and the rank ladder are game design numbers (in-game credits only).
- **Art.** The signal-box tag, the scrubbed box with its "Clean City" sticker, the plain box, the sandwich boards and
  the "Speed camera in use" sign are drawn on canvases at run time (`src/ui/solo-ui.ts`); the box, camera pole and
  housing are three.js primitives. No image or model file is added.
- Where people walk: each sidewalk path's distance from its street's centre line is measured once, per side, from
  the same NYC road and sidewalk polygons the ground is drawn from, where the street centre-line width disagrees
  with them (12th Ave's divided roadbeds). Before, people walked in 12th Ave's traffic lanes.

## Dance emotes (`src/characters/dances.ts`, `src/ui/dance-ui.ts`)

- The motion is written in code (procedural poses on the game's own skeleton); no motion-capture files or animations
  were copied. "Low Bounce" was studied from two short clips the owner sent (frame by frame: stance, bounce, weight
  shift, arms, camera); the clips are not in the repository and nothing from them (characters, places, logos) is used.
- The beats are synthesized at run time with WebAudio (oscillators and filtered noise); there are no audio files.

## Police, guard and inmate uniforms (`src/characters/gear.ts`, `uniformLook` / `inmateLook` in `src/characters/skins.ts`)

- Bodies, shirt (`top_long`), trousers (`bottom_pants`), shoes and hair are the existing CC0 MakeHuman civilian bodies
  (`civ_male_a`, `civ_female_a`) recoloured: navy duty uniform for police, slate and charcoal for corrections officers,
  one-colour orange for inmates (after the owner's reference photos of duty uniforms and orange jumpsuits).
- Cap, badge, name plate, shoulder patches, duty belt (holster, radio, cuff case, pouch) and the jumpsuit stencils are
  procedural three.js geometry with canvas-drawn textures made at runtime. No downloaded art.
- All markings are fictional and original: "METRO POLICE" with a skyline patch, "CORRECTIONS DEPT", "D.O.C.",
  "MDC" (Midtown Detention Center, the game's own prison). No real agency's patch, shield or lettering. Officer
  surnames are invented and picked at random.
- Every piece is fitted to the body at runtime from the skinned mesh in its bind pose (head, chest over the shirt, waist
  over the trousers, upper arms), so nothing is placed by hand per body.

## Police light bars and sirens (`src/vehicles/emergency.ts`)

- Every police car (the drivable one, patrol and pursuit units, roadblocks and the cars answering a City War incident)
  is the modelled cruiser of the vehicle set; the incident-response cars were grey placeholder boxes before.
- Flash patterns (quad flash alternating sides, double flash, then both sides) and the wail and yelp siren cycles follow
  how real emergency lighting and electronic sirens behave in general; no manufacturer's pattern or recording is copied.
- The siren is synthesised at runtime with WebAudio (no audio files): two oscillators, soft clipping, a horn-speaker
  resonance, distance volume and muffling, stereo pan and Doppler. Glare flares are a canvas-drawn texture.

## Splash screen (`index.html` `#loading`)

| Asset | Source | Licence |
|---|---|---|
| `public/assets/abaddon/splash/vanguard.webp`, `shadow.webp` | Downscaled (700 px / 1100 px tall, WebP) from the project's own `public/assets/abaddon/vanguard_male_portrait.jpg` and `shadow_female_portrait.jpg` (approved ABADDON concept art already used by the HUD) | project art |
| `public/assets/abaddon/faceoff/hero_m.webp`, `hero_f.webp` | Hero pair key art supplied by the project owner (one image, both fighters), backdrop removed with rembg (isnet-general-use, run offline), split into the two fighters, WebP with alpha. Home-screen face-off | project art (owner-supplied) |
| `public/assets/abaddon/faceoff/destroyer_m.webp`, `destroyer_f.webp` | The project's own `vanguard_male_portrait.jpg` / `shadow_female_portrait.jpg` (via `splash/vanguard.webp`, `shadow.webp`), backdrop removed with rembg (u2netp, offline), WebP with alpha. Home-screen face-off | project art |
| `public/assets/abaddon/lobby/midtown-night-1920.webp`, `midtown-night-1024.webp` | A night frame rendered from this game itself (real-data Midtown avenue, the game's own buildings, storefronts, cars and lights) with `tools/splash/midtown-chaos.cjs` in headless Chromium; two frames from the same fixed camera composited so no pedestrian stands in the empty street. Home-screen lobby backdrop | project render |
| `public/assets/abaddon/globe-lights.webp` | City lights on the planet screens (intro, choose your side, home): NASA Black Marble night lights (`earth-night.jpg`, via github.com/vasturiano/three-globe), converted to 2048×1024 greyscale and levelled so only the lights remain. The fractures, shield ripples, lightning and eclipse around it are drawn in `src/globe/globe.ts`; which cities glow for which side is art direction, not data. | NASA imagery: public domain (NASA media guidelines) |
| `public/assets/abaddon/splash/space-2560.webp`, `space-1600.webp` | Earth, Moon, Mars, Jupiter and Saturn in a star field, rendered offline with three.js (`tools/splash/render.html`, `shot.cjs`; params `{"stars":0.7,"cam":[0,0.27,1.64],"look":[0,1.06,0],"sun":[1,0.22,-0.05],"nyc":[-0.3,0.55,0.78],"up":[0.25,1,-0.3]}` plus the bodies listed in the README there). Earth day map and clouds: Solar System Scope 8k maps (via github.com/alsbury/earth-threejs). City lights: NASA Black Marble (`earth-night.jpg`, via github.com/vasturiano/three-globe), only the lights kept. Stars: NASA SVS Deep Star Maps, svs.gsfc.nasa.gov/3895 (`starmap_4k.jpg`, via alsbury/earth-threejs). Moon, Mars, Jupiter, Saturn and its ring: Solar System Scope 2k maps (via github.com/ButteredFire/Astrocelerate and JoseCarlos67/Sistema-Solar). The planets' sizes and positions are art-directed, not to scale. | NASA imagery: public domain (NASA media guidelines). Solar System Scope textures: CC BY 4.0, credited on the splash ("Planet and cloud maps: Solar System Scope (CC BY 4.0)") |
| `public/assets/abaddon/splash/midtown-chaos-1920.webp`, `-1120.webp` | A frame from the game itself (`tools/splash/midtown-chaos.cjs`): 7th Ave at W 41st St at night. It uses the game's NYC Open Data / TIGER Midtown, its MakeHuman/CMU 3D people (a crowd of civilians fleeing the blasts, Hero bots firing), and its fire and blast effects. No photographs. Cropped to the street level. | project render (inherits the licences of the game data and assets listed above) |
| `public/fonts/big-shoulders-display-latin.woff2` | Big Shoulders Display (variable, Latin subset), served by Google Fonts (fonts.gstatic.com), self-hosted so the wordmark renders before any network font arrives | SIL Open Font License 1.1 |
| `public/fonts/nosifer-latin.woff2` | Nosifer (Latin subset) by Typomondo, served by Google Fonts (fonts.gstatic.com), self-hosted for the blood-dripping ABADDON wordmark | SIL Open Font License 1.1 |
| `public/og.jpg`, `public/icon-192.png`, `public/icon-512.png`, `public/apple-touch-icon.png` | Share image (1200×630) and app icons rendered in a headless browser from the game's own splash art (`public/assets/abaddon/splash/` images: the earlier greyscale storefront backdrop, since replaced, and the Vanguard and Shadow figures) and the Nosifer and Big Shoulders fonts above; no new outside assets | as the splash assets and fonts they are made from |
| Smoke, fire glow, lightning, embers, ash, a few twinkling stars, meteors | Drawn at run time with CSS gradients and two small canvases (no image files) | — |

The composition (centred wordmark between the two sides' figures, quiet legal line) takes inspiration from large mobile
sports titles; no assets, logos or colours were copied.

## Prison life: Block D (mess hall, dayroom, the big yard) and the inmates

- Geometry is procedural (`src/conflict/prison.ts`, `buildMessAndYard`): mess tables, benches, trays, serving counter,
  card tables, TV, chairs, payphones, the painted basketball court, hoop, bleachers and pull-up bar are three.js
  primitives and canvas textures drawn at runtime. The court lines and the TV picture are canvas drawings, not images.
  Wall and floor materials reuse the Poly Haven CC0 textures already listed for the prison.
- The layout is invented for the game, not a survey of a real facility.
- The 14 inmates reuse the MakeHuman CC0 bodies in the orange jumpsuit (see the uniforms section). Their daily schedule
  (`src/conflict/yard.ts`) and their poses (`src/characters/acts.ts`: eating, cards, TV, talking, cheering, curls,
  phone, serving, shadow-boxing, squaring up, knocked down) are original to this project. There is no mocap in them.

## White-clothed Hero variants

- `public/assets/characters/hero_male_white.glb` and `hero_female_white.glb` are generated from the project's shipped `male_villain.glb` and `duo_female.glb`, respectively, using `tools/characters/build-white-heroes.py`. Only selected garment base-color textures are recoloured; no external data is added. They inherit the provenance and licences of their source characters.
