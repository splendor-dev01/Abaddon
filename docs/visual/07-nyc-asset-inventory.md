# 7. New York City asset inventory

Status of each kind of asset in the W 125th St slice. **Data** means its placement or shape comes from a public
dataset, listed in `DATA_SOURCES.md`. **Rule** means it is placed by rules along real curbs and footprints.
**Generated** means its shape comes from our code. Nothing in the slice is a scan of the real object.

Priority: **P1** is needed for the first complete street to read as New York; **P2** completes the street; **P3** is
needed before more streets.

## 7.1 Ground and street

| Asset | Status | Placement / shape | Source | Priority |
|---|---|---|---|---|
| Roadbed, sidewalks, medians | Built | Data | NYC Planimetric Database (`i36f-5ih7`, `52n9-sdep`, `ees7-4ufv`) | — |
| Curbs, 15 cm granite with faces | Built | Data | Planimetric Curbs (`5xvt-8cbk`) + CC0 `granite_tile_02` | — |
| Lane lines, crosswalks, bus-lane legend | Built | Rule, from TIGER centreline and curbs | Generated | — |
| Asphalt patches, wear, puddles | Built | Height map + shader | CC0 `asphalt_02` | — |
| Sidewalk flags and joints | Built | Shader | CC0 `concrete_pavement` | — |
| Tree pits | Built | Data (with each tree) | Street Tree Census | — |
| Manhole covers, catch-basin grates | Missing | Rule | To model (original pattern, no utility logos) | P1 |
| Sidewalk cellar doors (steel hatches) | Missing | Rule, in front of shops | To model | P1 |
| Pedestrian ramps with tactile pads | Missing | Data (Planimetric has ramps) | To fetch + model | P2 |
| Ground slope | Missing (flat) | Data | Footprint ground elevations, or the NYC DEM | P3 |

## 7.2 Street furniture

| Asset | Status | Placement | Source | Priority |
|---|---|---|---|---|
| Street trees (species, trunk size) | Built (generated crowns) | Data, 416 trees | Street Tree Census `uvpi-gqnh` | — |
| Fire hydrants | Built | Data, 101 | DEP Hydrants `5bgh-vtsn` | — |
| Street lamps (cobra-head style) | Built | Rule | Generated | — |
| Traffic signals, pedestrian heads | Built | Rule, at crossings | Generated | — |
| Street-name blades, one-way signs | Built | Rule | Generated; text from TIGER names | — |
| Litter baskets (wire mesh) | Built | Rule, at corners | Generated | — |
| Lamp-post banners | Built | Rule | Generated, ABADDON chevron only | — |
| Subway entrance (stairs, railings, green globes) | Built | **Position from general knowledge** (data.ny.gov blocked) | Generated, no MTA signage | — (data P1) |
| Bus stop sign and shelter | Missing | Data needed (MTA bus stops, blocked here) | To model, no MTA marks | P1 |
| Parking meters (Muni-Meters), parking signs | Missing | Rule | To model, generic signs | P1 |
| Mailbox (blue collection box) | Missing | Rule | To model; avoid the USPS eagle logo | P2 |
| Newsstand, food cart | Missing | Rule | To model, invented names | P2 |
| Bike racks, bike-share dock | Missing | Data exists (NYC DOT racks); no bike-share branding | To fetch + model | P2 |
| Sidewalk shed (scaffolding) | Missing | Rule (one or two per block) | To model | P1 |
| Fire alarm box, standpipe connections | Missing | Rule | To model | P2 |
| Benches, planters, bollards | Missing | Rule | To model | P3 |
| Trash bags, cardboard on collection night | Missing | Rule | To model | P2 |

## 7.3 Buildings

| Asset | Status | Placement | Source | Priority |
|---|---|---|---|---|
| Footprints and roof heights | Built | Data, 398 | NYC Building Footprints `5zhs-2jue` | — |
| Brick walls (5 types by era) | Built | Rule by construction year | CC0 Poly Haven scans | — |
| Windows, sills, lintels, belt courses | Built | Rule | Generated | — |
| Pressed-metal cornices with brackets | Built | Rule | Generated | — |
| Front fire escapes | Built | Rule | Generated | — |
| Window AC units, roof water tanks | Built | Rule | Generated | — |
| Room interiors behind windows (lit, blinds, TVs) | Built | Shader (interior mapping) | Generated | — |
| Post-war / modern facades | Built (simpler) | Rule | Generated | P2 (more detail) |
| Per-building facade likeness (real window counts, real materials) | Missing | Data needed: photos we may use, or the city's landmark records | — | P3 |
| Landmarks along 125th (e.g. a theatre marquee, the state office tower east of the slice) | Missing | Data + modelling; names and marquees are trademarks, so they would be generic | — | P3 |
| Rooftop clutter (bulkheads, vents, antennas) | Partial (tanks only) | Rule | Generated | P2 |

## 7.4 Storefronts

| Asset | Status | Source | Priority |
|---|---|---|---|
| Storefront frames, glass, doors | Built | Generated | — |
| Roll-down gates (painted metal) | Built | CC0 `painted_metal_shutter` | — |
| Shop interiors (shelves, fluorescent ceilings) | Built | Generated shader | — |
| Box signs (invented names), neon OPEN signs | Built | `signs.ts` | — |
| Fabric awnings | Built (some shops) | Generated | — |
| Hero bodega at the start position, like the concept | Missing | To build: awning, sign, gate with original graffiti, produce stand | P1 |
| Gate graffiti, stickers, posters | Missing | Original artwork only | P1 |
| Interior props visible through the glass (counters, fridges, mannequins) | Missing | To model | P2 |

## 7.5 Vehicles

| Asset | Status | Source | Priority |
|---|---|---|---|
| Sedan, SUV, van, taxi (yellow, no medallion graphics) | Built, lofted bodies | Generated | — |
| City bus (neutral two-tone, no livery) | Built | Generated | — |
| Delivery trucks, box trucks, motorbikes, e-bikes | Missing | To model | P2 |
| Emergency vehicles | Missing | To model, generic markings | P3 |
| Interior seats, dashboards seen through the glass | Missing | To model | P2 |

## 7.6 People

| Asset | Status | Source | Priority |
|---|---|---|---|
| Two playable characters (streetwear) | Built | See `06-character-spec.md` | — |
| Pedestrians (6 bodies, CC0 clothes, palette garments) | Built, 22 walking or idle | MakeHuman CC0, CMU mocap | — |
| Denser crowd (60–100 visible), LOD and impostors | Missing | Needs the performance work first | P1 |
| Pedestrian props (phones, bags, umbrellas in rain) | Missing | To model | P2 |
| Seasonal clothing sets (winter coats, summer) | Missing | To build | P3 |

## 7.7 Light and atmosphere

| Asset | Status | Source | Priority |
|---|---|---|---|
| Dusk HDRI, sky dome | Built | Poly Haven CC0 (`modern_evening_street`, `cedar_bridge_sunset_2`) | — |
| Wet ground, puddles, rain | Built | Generated shaders | — |
| Clear-dusk preset (concept mood) | Missing | Same HDRIs, new values | P1 |
| Day, overcast, night presets | Missing | More CC0 HDRIs | P2 |
| Steam from street vents, exhaust | Missing | Particles | P2 |
| Ambient sound (traffic, voices, subway rumble) | Missing | CC0 recordings, e.g. freesound.org filtered to CC0 | P2 |
