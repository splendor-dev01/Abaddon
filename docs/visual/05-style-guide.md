# 5. Visual style guide

ABADDON looks like New York today, seen at street level by someone who lives there. It is a real place, with real
light and materials, in ordinary weather, and the people are dressed the way people dress there. The game's fiction
(the factions, the war for the world) lives in the people, their clothes and the interface. It does not live in neon
or science-fiction architecture.

The approved references are `reference/concepts/abaddon-w125-keyframe.webp` (the street) and
`reference/concepts/abaddon-characters-turnaround.webp` (the two players). Both are AI renders. They set the mood, the
composition and the characters' design. They do not set geography, and they cannot be matched pixel for pixel by a
real-time browser renderer (see `01-technical-audit.md` §1.4).

## 5.1 Pillars

1. **Believable before beautiful.** Every surface has a real-world size and material. If a photograph of the real
   street would contradict it, it is wrong.
2. **Light tells the time.** The sky, the sun, the lamps and the windows must agree about the time and the weather.
3. **Lived-in, not dirty.** Wear on the edges, gum stains, patched asphalt, faded paint. No trash heaps and no
   post-apocalyptic grime.
4. **The players stand out by design, not by glow.** Clean silhouettes, a white or purple accent, and rim light from
   the scene. Never an outline shader or an aura.
5. **Our own marks only.** The ABADDON chevron is the only logo in the world. All other signage uses invented generic
   business names.

## 5.2 Reading the concept keyframe

| Take | Do not take |
|---|---|
| Eye-level third-person framing, a little above the shoulder, with the players walking away from the camera, a bit left of centre | The Manhattan Bridge (it cannot be seen from Harlem) |
| Wet sidewalk mirroring warm shop light and cool sky | MTA route bullets and the station-name sign style (MTA marks) |
| A long one-point perspective down the street, with tree canopies framing the top | The HUD mock-up (quest, chat, minimap, store): build each element only when the system behind it exists |
| Warm, saturated shop interiors against a cool lavender sky | The sneakers' swoosh and Jordan-style panelling |
| A dense crowd at several depths, most of them dark-clothed | Film grain and haze stronger than the "Post" values below |

## 5.3 Time and weather presets

| Preset | Status | Sky | Sun | Lamps and windows | Ground |
|---|---|---|---|---|---|
| **Dusk after rain** (slice default) | Built | Dusk HDRI, clouds, brightest near the horizon | Low, warm, mostly hidden | Lamps on; 42 % of windows lit; shops lit | Wet, puddles, rain falling (R toggles it) |
| Clear dusk (the concept's mood) | Planned next | Lavender-blue above, peach at the horizon | Low WNW, warm rim on people | Lamps on, shops lit | Damp: reflections without rain streaks |
| Day, overcast, night | Planned | Each needs its own HDRI and exposure | | | |

## 5.4 Palette

Colours measured from the concept keyframe (median-cut over the whole frame and over regions; sRGB):

| Area | Concept values | Notes |
|---|---|---|
| Sky | `#cacde2` `#d6d9e9` `#9e9fae` | Lavender-white, the brightest large area in the frame |
| Brick walls | `#412825` `#5e453c` `#2a1512` highlights `#a4886a` | Red-brown brick, dark mortar shadows |
| Shop interior light | `#ddb57f` `#9e6b41` `#683f2b` | Warm, about 3,000 K |
| Wet sidewalk | `#2b201d` `#403533` `#695751` `#968372` | Warm grey-brown, because it reflects the shop light |
| Darks | `#070405` `#100c0d` `#141414` | Near-black with a warm bias, never blue-black |

The same measurement on the slice's pair view gives a sky of `#a9a6a3` (neutral grey) and a sidewalk of `#545d5d`,
`#3c4937` and `#5b6363` (grey with a green cast from the subway globes and green signs). **Target:** move the sky
toward lavender, and the sidewalk toward warm grey-brown, by the light, not by a global tint: warmer lamp and
interior colour, less green spill, and a cooler and brighter sky.

Character palette (from the turnaround, used in `src/characters/skins.ts` `streetLook`):

| Role | Male | Female |
|---|---|---|
| Garment black | `#141418` / `#121215` | `#141418` / `#17171b` |
| Accent | white `#e2e2e4` (tee, sleeve bands) | purple `#6c2ee0` (jacket trim, trouser stripes, shoes, hair tie) |
| Trim | `#e8e8eb` | `#e8e8eb` |
| Metal | brushed silver `#b9bdc5` (zip, eyelets) | brushed silver (buckle, hoops, zip) |
| Hair | `#0d0a08` | `#0d0a08` |

## 5.5 Light (values in `.claude/skills/abaddon-visual-production/references/lighting.md`)

- At dusk the sky is the brightest large area, and the street is lit by lamps and shops. Facades must never look
  evenly lit, as at an overcast noon.
- Colour temperature separates the areas: about 3,000 K shops, 3,000–4,000 K LED lamps, a 7,000 K+ sky. No saturated
  coloured lights except signs.
- Only real emitters glow. The bloom threshold stays above 1.0 in linear HDR.
- Every visible lamp has a matching light pool and reflection.

## 5.6 Materials and surfaces

| Surface | Look | Source |
|---|---|---|
| Brick | Five brick types by building age (red, dark red, brown, tan, buff), 1:1 metric scale | Poly Haven CC0 scans |
| Stone trim | Sills, lintels and cornice bands in pale limestone or brownstone | Poly Haven `concrete_wall_003`, tinted |
| Asphalt | Dark, patched, lane paint worn in the wheel paths, puddles in the low spots of the height map | `asphalt_02` + `wet.ts` |
| Sidewalk | 5 ft concrete flags with joints, darker when wet | `concrete_pavement` |
| Curb | Granite, 15 cm, with chipped arrises | `granite_tile_02` |
| Metal | Fire escapes, gates and railings in black or dark green paint, with rust at the joints | `painted_metal_shutter`, procedural |
| Glass | Storefront glass reflects the street. Interiors are seen through it with depth (interior mapping) | `materials.ts` |
| Wet | Darkening, then a water film, then mirror puddles, in that order as wetness rises | `wet.ts` |

## 5.7 Architecture (Harlem commercial street)

Five-to-six-storey brick tenements and walk-ups from 1890–1930 with stone trim, pressed-metal cornices and black
fire escapes on the front. One- and two-storey "taxpayer" shop buildings. Some post-war buildings in buff or tan
brick with ribbon windows. Water tanks on the roofs. Storefronts fill the whole ground floor: roll-down gates, box
signs above, awnings over some. The real footprints and heights come from data; the facade rules are in the skill's
`references/city-architecture.md`.

## 5.8 Storefronts and signage

- Box signs with a main line and a smaller sub-line ("BODEGA / GROCERIES • DRINKS • SNACKS • ATM"), condensed sans
  lettering, white or yellow on red, green, black or blue.
- Neon OPEN signs in windows; hours and payment stickers are fine.
- **Never** a real business name, a chain, a brand logo, the MTA sign system, or a lookalike.
- Graffiti on gates must be original artwork drawn for ABADDON.

## 5.9 People and crowd

- The crowd dresses for the weather: dark coats and hoodies, jeans, sneakers; a few colours (red, mustard, olive).
- Walking speeds of 1.2–1.5 m/s, pairs and singles, people stepping aside and stopping at shop windows.
- The players read at 10 m by silhouette: his white tee and sleeve bands, her braids and purple trim.

## 5.10 Camera and composition

- The follow camera sits at about shoulder height (pitch 0.08–0.16 rad, distance 3.6–4.5 m), field of view as in
  the game.
- Default view: down the sidewalk, shops on the left, the street on the right, and the vanishing point a little right
  of centre.
- No Dutch angles, no extreme wide-angle lens, no depth-of-field blur during play.

## 5.11 Post-processing

AgX tone mapping. Mild GTAO. Bloom only on emitters. A split-tone grade (cool shadows, warm highlights), +8 %
saturation at most, and a vignette of about 0.4. No chromatic aberration, lens dirt, heavy grain or teal-orange
"movie" grade.

## 5.12 Do and don't

| Do | Don't |
|---|---|
| Build from data, then add generated detail and label it as generated | Invent geography (bridges, skylines and landmarks that cannot be seen from there) |
| Compare every change with the concept and with photographs, through the game camera | Judge an asset in a material viewer and call it finished |
| Keep emissive values physically plausible | Add neon haze or fog to fake mood |
| Use the chevron for ABADDON | Use any third-party mark, livery or lookalike |
| Report what does not match yet | Claim the result matches the concept when it does not |
