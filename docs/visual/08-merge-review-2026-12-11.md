# 8. Review of the merged state, December 11, 2026

PRs #3, #4 and #5 (other sessions) were merged into `main` while this session was finishing its own set of the same
directive deliverables. This note records what was checked on the merged `main`, the one fix made, and the decisions
left to the owner. The second session's documents (the same nine deliverables, numbered differently) are on the
branch `claude/visual-docs-w125`. They are not merged, so that `main` does not carry two competing copies.

## 8.1 Checks on merged `main` (headless Chromium, SwiftShader, 1280×720)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Passes |
| Game regression tour (`node scripts/screenshots.mjs`) | **Failed** at the first click: the HUD added to `index.html` in PR #4 sat on top of the intro's "Skip intro" button ("`<b>Settings</b>` … intercepts pointer events"). After the fix below: all 12 shots, no page errors, the same 5 driver warnings as before |
| `street.html` load | 2.4 s to the first frame, no page errors |
| Slice render cost, default view | About 4,470 draw calls and 6.5 M triangles per frame, all passes; 2.1 s per frame. The same as before the merge |

## 8.2 Fix made: the mock HUD is hidden in the game page

In `index.html`, `#abaddon-hud` now has the `hidden` attribute. The markup and styles are kept. It was hidden because:

- it covered "Skip intro", so the intro could not be skipped by clicking (it broke existing gameplay);
- its five buttons only call `console.log`, its chat lines are canned text, and its quest has no quest system behind
  it (the owner's rule: no interface that implies functionality that does not exist);
- it showed "W 125 St · Subwaybound · Morningside Ave" over the globe intro and over Midtown, which is false there.

Remove `hidden` once each element is wired to a working system. The HUD in `street.html` was left as merged: it does
not block input there, because its container has `pointer-events: none` and its controls inherit it.

## 8.3 How the merge changed the slice

| | Before the merge | After the merge (`main`) | Concept |
|---|---|---|---|
| Sidewalk colours (median cut) | `#545d5d` `#3c4937` `#5b6363`: grey with a green cast | `#635c5a` `#5a472f` `#6a6260`: warm grey-brown | `#403533` `#695751` `#968372` |
| Sky colours | `#a9a6a3` | `#a8a4a1` `#c0bfb7` | `#cacde2` `#d6d9e9` (lavender) |
| Start view | JUICE BAR sign | BODEGA sign at the start | BODEGA |
| End of the street | Fog and buildings | A grey suspension-bridge silhouette (`bridge.ts`, labelled stand-in) | Manhattan Bridge |

The sidewalk now reads warm, like the concept, but brighter than it. The sky is still neutral grey instead of
lavender.

![Merged main at the default view](img/slice-main-2026-12-11.jpg)

![The same view before the merge](img/slice-before-merge-2026-12-11.jpg)

![Concept (left) and merged main (right)](img/concept-vs-slice-main.jpg)

## 8.4 Decisions for the owner

1. **HUD in `street.html`.** It is a static mock-up: level 12, an XP bar, a quest, canned chat lines, a minimap
   drawn as a generic grid, and buttons that do nothing. It also hides the controls panel (H shows it again). Options:
   keep it as is; label it as a mock-up; or build the systems behind it one at a time (minimap from `w125.json` first).
2. **Subway route bullets.** `props.ts` now draws A, C, B and D in MTA's own route colours (`#0039a6`, `#ff6319`) on
   a "125 Street Station South" panel. The MTA treats its route bullets and colours as its trademarks. Even drawn as
   plain circles, they copy the MTA design. Recommended: plain text ("Uptown & The Bronx · Downtown & Brooklyn") or
   ABADDON's own wayfinding style.
3. **Bridge backdrop.** It is labelled as a stand-in, but the view is impossible from W 125th St, and at the
   default camera it reads as a grey box tower. Options: keep it, improve it, or remove it so the slice stays a real
   place.
4. **Two sets of deliverables.** `main` has `docs/visual/00–07` and one visual skill. Branch `claude/visual-docs-w125`
   has another set, which adds:
   - measured render statistics;
   - an engine-options comparison (WebGPU, Unreal Engine 5 with Pixel Streaming, Unity/Godot) with a migration-spike
     plan;
   - SHA-256 hashes of the third-party skills and a review of their scripts;
   - measured character dimensions and triangle counts;
   - a palette measured from the concept;
   - an asset inventory with priorities.

   They can be merged into the `main` documents if wanted.

## 8.5 Corrections made to the merged documents

`w125.json` was described as "scanned" in `00-technical-audit.md`, `05-nyc-asset-inventory.md` and the skill's
`SKILL.md`. It is not a scan: it is built from NYC Open Data (building footprints, planimetric sidewalk, roadbed,
median and curbs, the street tree census, DEP hydrants) and TIGER/Line 2024 by `scripts/data/build_w125.py`. The three
lines now say so.

## 8.6 Added after the review: the clear-dusk look (`street.html?look=clear`)

This is the concept keyframe's mood. There is no rain (no streaks, no ripples), but the ground stays wet. The sky is
tinted toward lavender (`uTint` in `src/street/sky.ts`) with a peach haze at the horizon, and a lower, warmer and
stronger sun puts rim light on the players. The default look (dusk after rain) is unchanged. The sky now measures
`#cacbd2` / `#bcbfc9` / `#a3a6b4` (median cut), against `#cacde2` / `#9e9fae` in the concept. Still different: the
sidewalk is paler and reflects less than in the concept, and the crowd is much thinner.

![Concept (left) and the clear-dusk look (right)](img/concept-vs-slice-clear-dusk.jpg)

## 8.7 Owner decisions 1–3 applied

The owner said to go ahead with the three recommended changes (2026-12-11):

1. **Street HUD labelled as a mock-up.** `street.html` keeps the layout but now shows a red "HUD MOCK-UP · layout
   only, nothing here works yet" tag. The player card says "Player (mock)" with no level, the quest says
   "Quest (mock)", the canned chat lines are replaced by one line saying there is no chat server, and the chat
   input, send button and five action buttons are `disabled`. The minimap's label says it is static. `?hud=0` hides
   the whole overlay. Only "W 125th St · Harlem · Male/Female" is live.
2. **Subway panel uses plain text.** The A/C/B/D circles in MTA colours are gone; the panel reads
   "125 Street Station South" with "A  C  B  D" in plain white letters.
3. **Bridge backdrop off by default.** `buildBridge` is no longer added to the scene; `?bridge=1` brings it back for
   comparison. `src/street/bridge.ts` is kept, not deleted.

Checked in Chromium (SwiftShader) at `street.html?look=clear`: loads in 1.5–1.8 s with no page errors; the tag,
the disabled controls and the plain-text panel render; the east end of the street now closes on buildings and fog.
`npx tsc --noEmit` passes. `index.html` (the game) was not touched.

![Slice with the labelled HUD mock-up](img/slice-hud-mockup-2026-12-11.jpg)

## 8.8 P1 street furniture added

New module `src/street/furniture.ts`, called from `buildProps`. Everything is placed by rule along the real curbs
and building lines from `w125.json`. The positions are not surveyed.

| Piece | Count in the slice | Notes |
|---|---|---|
| Manhole covers | 14 | In the travel lanes and crossings, about every 28–46 m; cast-iron disc with an original "SEWER" pattern |
| Cellar doors | 37 pairs | Diamond-plate steel leaves in an angle frame, about 0.8 m from the building line, only where the sidewalk is at least 3.5 m wide |
| Sidewalk shed | 1 (18 m) | South sidewalk, x 30–48: green steel posts (collision), plywood deck at 3.3 m, parapet, 4 under-deck lights in the light pool |
| Pay stations | 13 | One or two per block face, 0.7 m in from the curb, none in the opening camera's view |
| Bus stop sign | 1 | North curb at x 44: original panel "BUS · W 125 St · M60-SBS · Bx15 · M100 M101" |

Checked in Chromium (SwiftShader): the slice loads with no page errors; each piece was looked at from the game
camera; `npx tsc --noEmit` passes. Cost: six extra meshes (draw calls) in total. Not done yet: a bus shelter,
shed graffiti and posters, varied cellar-door sizes, and a hero bodega with original graffiti.

![Sidewalk shed on the south side](img/slice-shed-2026-12-11.jpg)
![Bus stop sign on the north curb](img/slice-bus-sign-2026-12-11.jpg)

## 8.9 Performance pass and a bigger crowd

Measured in Chromium (SwiftShader, 1280×720) at the opening camera, by wrapping `renderer.render` and reading
`renderer.info` per pass. The shadow pass is not included in these numbers.

| Pass | Before (22 people) | After (56 people, 38 on screen) |
|---|---|---|
| Wet-street reflection (640×360) | 943 draw calls | 221 draw calls |
| Main view | 1,544 | 693 |
| Ambient occlusion (normals) | 1,543 | 693 |
| **Total** | **4,030** | **1,607** |

What changed:
1. **Parked cars merged** (`traffic.ts`, `bakeParked`). Parked cars never move, so their 984 meshes (body, glass,
   trim, lights, four wheels each) are merged into 16, one per material. `?nobake` turns it off for comparison.
2. **Pedestrian culling** (`crowd.ts`, `cull`). Character meshes have three.js frustum culling switched off,
   because skinned bounds do not follow the animation, so every pedestrian was drawn in every pass even when off
   screen. Each one is now tested as a 2.5 m sphere against the camera and hidden when off screen or more than
   150 m away. Hidden people still walk, but their animation is not updated.
3. **Distant people left out of the reflection.** Beyond 35 m they are not drawn into the half-resolution,
   blurred reflection.
4. **Crowd from 22 to 56**, 60 % of them on the block ahead of the start. `?crowd=N` sets the number.

Not solved: triangles. Each civilian is about 70,000 triangles (27,000 body plus clothes, hair and shoes) and there
are no lower-detail versions, so the main pass went from 1.8 M to 3.7 M triangles with 38 people on screen. Fewer
draw calls helps the CPU on any machine; the triangle count matters on weak GPUs. Next step: a reduced body
(decimated in Blender) for people beyond about 25 m.

![Opening view with the bigger crowd](img/slice-crowd-2026-12-11.jpg)

## 8.10 The slice's look brought into the game (Midtown, streamed by block)

The owner asked for the whole game city to look like `street.html`. What exists now, in the game (`index.html`):

**Whole of the game's playable Midtown, at street level near the player.** This is about 29th to 65th St, river to
river: 7,115 game buildings.
- `src/world/district.ts` loads `public/data/district_midtown.json` (real NYC Open Data layers, 3.8 MB, see
  DATA_SOURCES).
- It builds the real sidewalk, roadbed and median polygons once for the whole area, with 16 cm curbs and the slice's
  PBR asphalt, pavers and granite.
- Buildings, trees, hydrants, lamps and litter baskets are sorted into 150 m blocks. Each block has three versions:
  - **Detailed**, within 230 / 330 / 450 m of the player on low / medium / high quality, built with the slice's own
    generators:
    - storefronts with interiors and signs, windows with reveals, cornices, fire escapes and AC units, up to 14 / 26 /
      40 m, with the slice's shader facade above;
    - census street trees, hydrants, and lamps every 30 m along the real curbs.
  - **The game's textured boxes**, out to the game's usual detail range.
  - **The game's plain boxes** beyond that.
- Detailed blocks are built one at a time as the player moves (one every 0.2 s at most), and dropped behind them.
  In a headless Chromium one block took 40–110 ms to build.
- Light pools from shop windows and lamps are baked into the ground around the player and re-baked as they move. The
  six nearest lights are real point lights.
- People (fighters, the realistic crowd and the distant instanced crowd) stand on the kerb height.

**Whole city: lighting and materials.**
- The slice's dusk HDRI (CC0, Poly Haven) lights the city and fills its reflections, and adds cloud structure to the sky.
- Bloom, a colour grade and ACES tone mapping, except on low quality.
- PBR materials.
- Outside Midtown (the far skyline, the boroughs), the buildings are the game's simple boxes as before.

**Kept from the game:**
- lane markings, crosswalks and signals;
- billboards and the Fault Line core;
- combat, bots, traffic and the crowd;
- multiplayer.

**Left out where the district covers the city:**
- the game's own buildings (its tiles no longer hold them);
- road ribbons, trees, lamps and hydrants.

`?district=0` turns the district off for comparison. `?district=times_square` loads only Times Square.

**Differences from `street.html`:**
- No planar reflection pass, because it would draw the whole city twice. The wet ground reflects a dim share of the
  haze colour, which follows the time of day, plus the light pools.
- No ambient occlusion pass.
- None of the slice's parked cars or P1 furniture (manholes, cellar doors, pay stations, the shed, the bus sign).
- The W 125th St lane markings are not used.

**Cost.** Measured in Chromium (SwiftShader, 1280×720, medium quality, shadows on), summed over two frames:
- **Triangles:** about the same as the old city, because the game's detailed boxes are no longer built for the
  district (6.6–9.9 M against 8.7–10.2 M).
- **Draw calls:** about doubled (1,680–3,000 against 1,000–1,750), as each detailed block has its own meshes.
- **Geometry:** about 230 MB on the GPU for the 16 blocks around Times Square.
- **Loading:** about 1.5 s longer.

This software renderer runs at about 1 frame a second, so it cannot show real frame rates. These need checking on real
hardware.

Earlier the same day, a first version built all of Times Square (546 buildings) in full detail at once. That is the
two pictures below, and it cost +6 M triangles a frame before splitting into cells and 326 MB of geometry. Covering
Midtown that way would have needed several GB, hence the streaming.

Still to do:
- a version of the detailed blocks with less detail at middle distance;
- the slice's parked cars and P1 furniture;
- the realistic crowd and player characters everywhere (task 20);
- a frame-rate check on real hardware.

![In the game: a cross street near W 45th St, Times Square, dusk](img/game-times-square-street-2026-12-11.jpg)
![In the game: the Times Square plaza, with the game's billboards and Fault Line core kept](img/game-times-square-plaza-2026-12-11.jpg)
![In the game, streamed version: the Save the World spawn on Broadway, south of Times Square](img/game-spawn-broadway-2026-12-11.jpg)
![The same, at night](img/game-spawn-broadway-night-2026-12-11.jpg)

## 8.11 Fighters are real people in streetwear (Streetwear skin set)

The owner asked for the game's skins to be real humans, as in `street.html`. The player, other players and bots now
use the same two characters as the street slice (`street_male` / `street_female`):
- MakeHuman bodies with photographed skin;
- real clothes (jacket, tee, cargo joggers, high-tops, gloves) and real hair;
- motion-captured animation.

**How it works:**
- They are a new skin set, **Streetwear** (`SETS` in `humans.ts`, `streetFighterLook` in `skins.ts`). It is the
  default for both teams.
- **Team colours:** the faction colour goes on the trims, the ABADDON mark and a tint of the jacket. Save the World
  takes the preset's suit colour (blue, silver, white); Destroy the World takes its accent (crimson, ember). The health
  bars keep their team colours.
- **Bots:** every bot is in streetwear, half male and half female at random.
- **Saved profiles:** a profile saved before this change moves to Streetwear once (profile field `v: 2`). Afterwards
  the player's own choice is kept.
- **Armour sets kept:** Vanguard, Shadow Operative, Rogue Commander, Dread Knight and Celestial stay in the wardrobe.
- **Wardrobe:** skin tone, headgear and cape only change the armour sets. For Streetwear the wardrobe greys them out
  and says so.

**Still to do:**
- More than two streetwear outfits. Every fighter shares one outfit per body, so the teams differ only in colour.
- Lower-detail versions for distant characters (each is about 70,000 triangles).

![Wardrobe with the Streetwear set](img/game-wardrobe-streetwear-2026-12-11.jpg)
![A Save the World bot in streetwear, Midtown](img/game-bot-streetwear-2026-12-11.jpg)

## 8.12 More human fighters and a crowd of real people

The owner said the skins and people still looked "the old way" and asked for more human 3D characters, better than
the street slice's.

**What changed:**
- **Real hair on the fighters.** `street_male` / `street_female` were rebuilt with MakeHuman CC0 hair cards. A new
  **Hair** row in the wardrobe offers:
  - male: Short, Afro, Crop;
  - female: Braids, Ponytail, Long;
  - Sculpted (the earlier hair) for both.

  Bots pick one of the first three at random.
- **Cloth that reads as cloth.**
  - Every clothing colour role gets real-scale woven detail: CC0 Poly Haven jersey, melange, stretch and leather
    normal and roughness maps, applied triplanar in the bind pose so the weave moves with the body.
  - The MakeHuman suits and shoes get the jersey and leather normals.
  - The clothes also have a soft cloth sheen.
- **Skin.**
  - The body material is now physically based with a warm sheen.
  - Procedural pore detail varies the roughness.
  - MakeHuman hair has a strand sheen.
- **The crowd is real people.**
  - Every visible pedestrian is now a skinned MakeHuman civilian in everyday clothes with mocap walk and run, instead
    of block figures past 70 m.
  - Pool size by quality: low 24, medium 44, high 64. Range: low 80 m, medium 110 m, high 140 m. People in view are
    picked first.
  - Pedestrians far from the player are moved to sidewalks around them, so the streets stay busy wherever they go.
  - The block figures are kept behind `?boxpeds=1`.
- **Distance LOD.**
  - Beyond 28 m every character uses reduced meshes made at load time by meshoptimizer (MIT): body 26,756 → 4,280
    triangles, clothes to about 16 %, hair to about 40 %, brows and lashes dropped.
  - Off-screen people are not animated.
  - Only people within 35 m cast shadows.

**Checks:**
- Regression tour 12/12, no errors.
- Low-quality street: 4.33 M triangles, against 4.2 M before.
- 111 pedestrians within 140 m of the spawn on high.

**Limits:**
- Still two streetwear outfits; fighters differ by hair, body and team colour only.
- The faces are MakeHuman's generic heads with no facial animation.
- In SwiftShader the game runs at about 1 fps, so the frame rate on real GPUs has not been measured here.

![Crowd of skinned people, Midtown](img/game-crowd-people-2026-12-11.jpg)
![Bots with MakeHuman hair among the crowd](img/game-bots-hair-crowd-2026-12-11.jpg)
![Wardrobe hair choices](img/game-wardrobe-hair-2026-12-11.jpg)
![Face close-up](img/game-face-streetwear-2026-12-11.jpg)
