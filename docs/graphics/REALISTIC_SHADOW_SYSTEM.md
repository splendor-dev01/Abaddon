# ABADDON — Realistic world shadows and dynamic lighting

Status: implemented and tested in the game (see §6 for what was tested, how, and what was not).
Code: `src/environment/shadows.ts` (new), plus changes in `env.ts`, `look.ts`, `core/cull.ts` callers, `ui/settings.ts`,
`world/furniture.ts`, `world/parked.ts`, `traffic/traffic.ts`, `crowds/peds.ts`, `characters/humans.ts`,
`vehicles/drive.ts`, `index.html`.

## 1. Audit of the rendering system before this change

| Area | What the code did | Problem it caused |
|---|---|---|
| Renderer | three r187 `WebGLRenderer`, AgX tone mapping, exposure 1.1–1.5 by hour; desktop renders through an `EffectComposer` (4x MSAA half-float target, bloom, grade); phones render straight to the screen | — |
| Shadow map | `PCFShadowMap`, `autoUpdate = false`, redrawn on a schedule (`core/governor.ts SHADOW`: every 2nd frame on desktop, every frame on phones) | — (kept: it is a good design) |
| Sun | one `DirectionalLight`, 2048² on desktop over ±90 m, 1024² on phones over ±32 m; `bias −0.0006`, `normalBias 0.5` | `normalBias 0.5 m` pushes the lookup half a metre along the normal: shadows of feet, tyres and kerbs start well away from the object (peter-panning, "floating" people and cars) |
| Shadow camera placement | centred on the player every frame, no texel snapping | standing shadow edges crawl and shimmer while the player walks or drives |
| Sun / sky balance | measured on an 18 % grey card in open sky (tool in §6): sunlit / shaded = **2.4× at noon, 2.2× at 09:30, 1.8× at 16:00** | real clear days are about 4–6×; with AgX on top, shadows read as faint smudges — this, more than any filter setting, is why shadows "looked missing" |
| Filtering vs. texel size | 2048 over 180 m = 8.8 cm texels, PCF radius ~2 texels | a person (≈ 40 cm wide) is 4–5 texels; the filter averages most of their shadow away |
| Casters on phones | `core/cull.ts phoneCasters` turned `castShadow` off on everything but skinned meshes, permanently, once a second | could not be undone at run time; parked/driven cars cast nothing on phones |
| Casters on desktop | buildings (hi detail), parked cars (a shadow-only box per car), traffic paint/trim/tyres, people; trees only on the "high" preset; lamps, hydrants, signal poles never | missing street-furniture and tree shadows |
| Weather | rain dims the sun to 35 %; nothing else | no overcast state; shadow edges equally hard in rain |
| Night | moonlight at 0.09; street-lamp and shop light from baked light pools and six player-following point lights without shadows | no real-time shadow from any artificial light |
| Ambient occlusion | per-character contact quads (G2), a baked AO quad under each car | no screen-space AO |
| Quality settings | Low / Medium / High presets: shadows simply on or off | no shadow profiles |

## 2. Design

### 2.1 One sun, stabilised

- **Direction.** `env.ts sunVec()` already moves the sun over the day (20-minute day when "Let time pass" is on), so
  shadow direction and length follow the hour smoothly. Nothing about that changed.
- **Placement (`fitSun`).** The shadow area is centred **ahead of the camera** (45 % of its half-width on HIGH), so the
  map covers what is on screen rather than what is behind the player. The centre is then **snapped to whole shadow
  texels in the light's own frame** (right = up × dir, up′ = dir × right, the same basis three's `lookAt` builds), so a
  static shadow edge lands on the same texels frame after frame: no crawling while walking or driving.
- **Bias.** `normalBias = 1.5 texels` (1.5 × area / map size: 7 cm on HIGH, 8 cm on LOW instead of 50 cm) and
  `bias = −0.00025`. Feet and tyres keep their shadows; no acne was seen in the test scenes (§6).
- **Sun / sky balance (`env.ts`).** Under a clear sky by day the sky fill (hemisphere light and the HDRI
  environment) drops 45 % and the sun rises 40 %. Sunlit surfaces stay as bright as before (+5 % at noon); shade gets
  its real depth. Measured afterwards: **4.6× at noon, 4.1× at 09:30, 3.1× at 16:00**. Clouds and rain bring the old,
  flatter balance back. Night is untouched.

### 2.2 Cascades: evaluated, not used

three r187 ships `examples/jsm/csm/CSM.js`. It was not used:

- it replaces the global `lights_fragment_begin` / `lights_pars_begin` shader chunks and **overwrites each material's
  `onBeforeCompile`**; ABADDON's facade, wet-street and other city shaders rely on their own `onBeforeCompile`;
- every material in the scene (including streamed tiles that appear later) would have to be set up, or it is lit once
  per cascade (N× too bright);
- every lit material gains N directional lights.

What cascades would buy here (sharp near shadows plus long-range building shadows) is obtained instead with a single
**4096² map over 190 m (4.6 cm texels)** placed ahead of the camera on HIGH and ULTRA. The chase camera's useful view
ends in fog and haze well inside that area. Revisit if the camera ever looks much further.

### 2.3 Casters chosen by layers

Every mesh lives on layer 0 (the view). People (`10`), cars (`11`), trees (`12`) and street furniture (`13`) are
also tagged with their own layer (`tagShadow`). The sun's shadow camera sees only the layers the profile allows (three
uses the shadow camera's layers when any bit above 0 is set). Changing the mask recompiles nothing, so **a profile
change applies on the next shadow redraw**. This replaces `phoneCasters`, which permanently switched casters off.

| Kind | Objects | Notes |
|---|---|---|
| person | every MakeHuman character (player, fighters, bots, civilians), instanced crowd figures | crowd figures still don't cast on phones (`peds.ts`), as before |
| car | traffic (paint, trim, tyres), parked cars (one shadow-only box each, a simplified representation), the driven sedan (full model) | the driven sedan now casts on phones too |
| tree | street trees | previously only on the "high" preset |
| prop | street lamps, hydrants, signal poles (glow parts excluded) | new |
| world (layer 0) | buildings, the district's facades, everything untagged | |

Distance control: `core/cull.ts seen()` already drops objects that are neither in view nor inside the sun's shadow
frustum, and the shadow frustum is the profile's area, so a smaller profile also means fewer casters.

### 2.4 Profiles

| | LOW | BALANCED | HIGH | ULTRA |
|---|---|---|---|---|
| Sun map | 1024² | 2048² | 4096² | 4096² |
| Area | 56 m | 88 m | 190 m | 190 m |
| Texel | 5.5 cm | 4.3 cm | 4.6 cm | 4.6 cm |
| Casters | people, cars | + trees, furniture, buildings | all | all |
| Redraw | every frame | every frame | every 2nd frame (governor may slow it) | every frame |
| PCF radius (clear sky) | 1 | 1 | 1.2 | 1 |
| Night key lights | — | lights, no shadows | lights + 512² shadows | lights + 1024² shadows |
| Ambient occlusion | — | — | — | GTAO (desktop post chain) |
| Default for | phones with ≤ 3 GB, or without 8192 textures | phones with ≥ 6 GB and 8192 textures | desktop | (manual) |

- Default: `shadows.ts autoProfile()` from `navigator.deviceMemory` and `maxTextureSize`; the lighter mode after a
  lost graphics context gets **Off**. The player can change it in Settings → Shadows (Off / Low / Balanced / High /
  Ultra); the choice is saved (`localStorage abaddon.shadows`). `?shadows=` in the URL overrides for testing.
- Picking the Low graphics preset while shadows are automatic lowers them to Low (previously Low meant no shadows).
- Turning shadows Off or On recompiles materials once (three needs it); switching between Low…Ultra does not, apart
  from the key lights gaining or losing their shadow maps.

### 2.5 Night

At night the street lamps keep their emissive heads and baked light pools. **Two key lights cast real shadows on
HIGH and ULTRA**, as the brief asks ("selected important light sources"):

- **Headlights** of the car the player drives: one warm-white spot (70 m, 0.55 rad) placed at the front of the car,
  aimed 20 m ahead; on with the car's lights (auto at dusk, `L` to cycle).
- **The street lamp nearest the player** (within 30 m, re-chosen every 0.4 s): a cobra-head spot 7.35 m up at the
  lamp's head, pointing down. People, cars, trees and furniture cast into it (buildings too on ULTRA).

On BALANCED both lights exist without shadows; on LOW neither exists (no per-pixel cost on phones). Both fade in with
the dark (`ENV.night`), so dusk → night is gradual.

### 2.6 Weather

`ENV.cloudy` (new, Settings → Weather → Cloudy) and rain set a cloud cover `SH.cloud` (0.6 cloudy, 0.85 rain) that
eases in over about 4 s. It:

- widens the PCF filter (radius × (1 + 2.2 × cloud)) and lowers `shadow.intensity` (1 − 0.45 × cloud), so overcast
  shadows are soft and faint but present;
- dims the sun (cloudy: × (1 − 0.5 × cloud); rain keeps its 0.35) and restores the flat sky fill (§2.1);
- thickens the cloud layer.

Rain keeps its wet surfaces and reflections (`street/wet.ts`); shadows are not removed.

### 2.7 Contact shading

- Real cast shadows now reach the feet and tyres (small normal bias).
- The G2 per-character contact quads and the baked AO quad under each car stay: they are ambient occlusion (the
  ground darkening where a body blocks sky light), not the shadow, and they are tied to the moving object.
- **GTAO** (three `GTAOPass`) on ULTRA, desktop only: radius 0.9 m, blend 0.55, denoised. It darkens wall-to-pavement
  joints and the ground under cars slightly, and never replaces the sun's shadow. It costs a second scene pass for
  normals and depth, hence ULTRA only.

## 3. What is static and what is dynamic

Nothing that moves has a static shadow. People, the driven car, traffic and parked cars are drawn into the sun's map
on every redraw. Buildings, trees and furniture are drawn into it as well: the sun moves and the map follows the
player, so a baked building shadow would be wrong within minutes. The baked part of the lighting is the night light
pools (`street/lightpool.ts`) for the hundreds of lamps that are not key lights, as before.

## 4. Performance controls

- Map redraws stay on the governor's schedule (`SHADOW.every`, raised when frames are slow) instead of every frame.
- Casters are limited per profile by layer, and by `seen()` to the shadow frustum.
- Phones default to LOW: 1024² and only people and cars. That matches what phones drew before (people), plus cars.
- Map sizes change in place (three resizes the existing target on its next redraw), so no GPU memory is leaked.
- GTAO and 4096² maps are desktop profiles.

## 5. Settings and debugging

- Settings → **Shadows**: Off / Low / Balanced / High / Ultra ("(automatic)" while the default is in force).
- Settings → **Weather**: Clear / Cloudy / Rain.
- `window.__fl.shadowStats()`: profile, map size, area, redraw interval, number of shadow casters, key-light shadows,
  cloud cover. `__fl.setShadowProfile('ultra')`.

## 6. Testing

See §7 for results. The method:

- **Balance measurement** (`ratio.cjs` in the test notes): an 18 % grey card 60 m up in open sky rendered into a float
  target from above, with and without the sun; lit / shaded is (sun + fill) / fill.
- **Scenes** (`sh.cjs`): the real game (production build, `vite preview`), desktop 1280×720 in headless Chromium with
  SwiftShader (software GL). The game's own `update()` is stepped, then real frames render before each screenshot.
- **Top-down debug renders** of the area around the player to check each object's shadow direction.
- **Per-profile counts**: draw calls and triangles of one full frame including all shadow passes (renderer.info),
  number of shadow casters.

SwiftShader is a software renderer: its frame times say nothing about a real GPU, so none are reported as
performance. Real-device measurement (phones, desktop GPUs) has **not** been done in this environment.

## 7. Results

All runs used the production build (`vite preview`) in headless Chromium with SwiftShader (software GPU) at 1280×720.
Draw calls and triangles are exact counts for one frame including the shadow passes (`renderer.info`, autoReset off).
SwiftShader frame times are regression signals only, not performance figures. No real phone or desktop GPU was
available for testing.

**Shadow cost per profile** (same spot, 10:30, clear):

| Profile | Map | Draw calls | Triangles | Casters in the map |
|---|---|---|---|---|
| Low | 1024 | 873 | 3.03 M | 61 (people and cars only) |
| Balanced | 2048 | 914 | 3.49 M | 365 |
| High | 4096 | 1,097 | 4.85 M | 394 |
| Ultra (+ GTAO, every frame) | 4096 | 2,001 | 8.22 M | 408 |

Later scenes (other places, night key lights on): High 1,082–1,258 calls / 6.4–9.3 M triangles, Ultra at dusk 2,022
calls / 16.5 M triangles. Ultra is a desktop option only. Phones are never set to it automatically.

**Light balance.** Measured on an 18% grey card in a float render target, the sunlit/shaded ratio went from 2.4× to
4.59× at noon, 4.09× at 09:30 and 3.12× at 16:00 under a clear sky. Sunlit brightness changed from 0.593 to 0.623,
so the city is not darker overall: the shade is.

**Checked in screenshots:**
- Buildings cast across streets, and the avenue sits in building shadow at 08:00 and 16:30 (a real Midtown street
  canyon). At noon the sidewalk is sunlit on one side.
- Lamp posts, awnings, parked cars, trees and people cast shadows that point away from the sun. A top-down debug view
  at 10:30 confirmed the player's and cars' shadows. They are short at a high sun.
- Night: the nearest street lamp casts soft car shadows onto the sidewalk. The player's car headlights light the
  street ahead.
- No page errors in any run.

**Not yet verified:**
- The cloudy/rain comparison was shot in building shade, where the sun does not reach, so it shows no difference.
  The weather softening (wider filter radius, lower shadow intensity) is confirmed by the code path and the stats
  (`cloud` rises to 0.6/0.85), not by a screenshot.
- The phone profiles (Low/Balanced) were not checked on a real phone.
- GTAO (Ultra) costs about twice the draw calls of High in SwiftShader. Its cost on a real GPU is unmeasured.

**Contact disc.** With real shadows on, the soft disc under each person is now small and faint (0.62 m, 30% opacity).
It only darkens the ground right at the feet, where the shadow map is too coarse. With shadows Off it keeps its
old size as the person's only grounding.
