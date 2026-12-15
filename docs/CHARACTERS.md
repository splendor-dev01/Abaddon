# Characters: pipeline and runtime

## What exists

| Asset | File | Content |
|---|---|---|
| Player bodies | `public/assets/characters/player_male.glb`, `player_female.glb` (≈3.8 MB each) | Athletic MakeHuman body, 33-bone skeleton, 8 animation clips, 5 skin sets, 6 headgear pieces, 2 capes |
| Civilian bodies | `civ_male_a/b/c.glb`, `civ_female_a/b/c.glb` (≈4.1–5.1 MB each) | Six ordinary bodies (different age, height, weight, ancestry mix), same clips, real MakeHuman clothes, shoes and hair plus the palette garments |

Animation clips (all retargeted from CMU motion capture and baked into every GLB): `idle` (40_10, 4 s), `walk`
(08_01, 1.0 s cycle), `run` (09_01, 0.73 s cycle), `guard` (14_01 boxing stance, looped), `punch` (13_17),
`punch_l` (the same punch mirrored left/right), `kick` (10_01), `jump` (16_01).

Each armature carries glTF extras `abaddon`: `hipHeight`, `clipSpeed` (ground speed of each clip in m/s, used to
match foot speed to movement speed), `cover` (bit per piece, see below).

## Build

```bash
python3 -m venv .venv-blender && .venv-blender/bin/pip install bpy   # Blender as a Python module (5.x)
.venv-blender/bin/python -I tools/characters/build_humans.py          # all eight characters, about 30 s
.venv-blender/bin/python -I tools/characters/build_humans.py --only player_male
```

`build_humans.py` reads data only (OBJ, target files, JSON, BVH); it does not run MakeHuman or MPFB2 code.

1. **Body**: MakeHuman `base.obj` + macro targets, mixed the way MakeHuman mixes them (gender × age × muscle ×
   weight, ancestry-weighted). Helper geometry is dropped; eyes are kept.
2. **Skeleton**: MPFB2's `cmu_mb` rig: joint positions come from the morphed mesh's joint cubes, so every body gets a
   fitted skeleton. Skin weights are MPFB2's for that rig. Two extra bones are added: `Cape` and `Emblem`.
3. **Motion**: the BVH files are sampled at 30 fps. For each clip: loop points found by pose matching (walk, run,
   guard), the most active window picked (punch, kick, jump), the heading normalised so the actor faces forward, and
   ground speed measured before the root motion is removed.
4. **Retargeting**: world-space rotation transfer. For every bone, the world rotation is
   `R_src(t) · R_src_rest⁻¹ · R_dst_Tpose`, where `R_dst_Tpose` swings the target's limb bones onto the source
   T-pose. Torso, clavicle and hip-joint bones are not swung: the two skeletons place them differently, and some CMU
   bones are zero-length placeholders. Hip height is scaled by the ratio of leg lengths.
5. **Outfits** (`outfits.py`): original work, generated from the body itself:
   * shells: a body region is copied, its border relaxed, pushed out along normals, given material roles at full
     resolution, split at role borders, decimated and given an inward rim (suits, plates, coats, shirts, trousers,
     shoes, short hair);
   * rigid parts: modelled primitives bound to bones (pauldrons, helmets, horns, hood, halo, wings, skirts, capes).
6. **Export**: glTF binary with skins, actions, custom attributes and extras.
7. **Compression** (`tools/characters/compress.sh <in> <out>`, run on the export): duplicate data removed, eye
   textures to 256 px, textures to WebP (quality 88), vertex data quantized and meshopt-compressed. The ten files went
   from 48.4 MB to 19.1 MB. The game decodes them with three's `MeshoptDecoder`; every current browser reads WebP.

## Runtime (`src/characters/humans.ts`)

* One `MeshStandardMaterial` per character, patched in `onBeforeCompile`. Every piece vertex has a material role
  (`_role`): skin, suit, armour, accent, trim, glow, cloth, cloth 2, leather, hair, dark. The look supplies a palette
  (colour, roughness, metalness, emission per role), so recolouring a character changes uniforms only.
* The body has `_region` (head, neck, torso, pelvis, upper arm, forearm, hand, thigh, shin, foot). A look maps regions
  to roles, which is how players get a full-body suit and gloves without extra geometry. Colour is interpolated across
  region borders.
* The body has `_cover`: bit *k* is set where piece *k* fully covers the skin (eroded two rings from the piece border).
  The equipped pieces' bits form a mask; covered body triangles are discarded, so skin never pokes through clothes.
* A small `RoomEnvironment` PMREM is the characters' environment map, so metal armour reflects something.
* `Human` wraps the cloned skeleton (`SkeletonUtils.clone`) and an `AnimationMixer`: `blend()` for locomotion weights
  and rates, `playOnce()` for attacks (stretched to the game's attack duration), `hold()` for held poses, and
  `addWorldRot()` for procedural overlays (hit reactions, cape swing).

## Skins and factions (`src/characters/skins.ts`)

The saved and networked skin record keeps the prototype's fields and adds `sk` (skin set) and `gd` (body):

| Field | Meaning |
|---|---|
| `sk` | Vanguard, Shadow Operative, Rogue Commander, Dread Knight, Celestial |
| `gd` | Male, Female |
| `su`, `ac`, `gl` | Armour, accent and glow colours (faction presets: blue/silver/white or black/crimson) |
| `tn` | Skin tone |
| `hg` | Headgear: Bare (short hair), Helmet, Mask (respirator), Horns, Hood, Halo |
| `cp` | Cape: none, short, long (swung procedurally on the `Cape` bone) |
| `bd` | Build: slim, standard, heavy (scale) |
| `em` | Chest emblem (on the `Emblem` bone) |

Records saved before skin sets existed load with the faction's default set. Cosmetics change nothing in gameplay.

Silhouettes: Vanguard has rounded plate, double pauldrons, greaves and knee guards. Shadow Operative wears a slim vest
with glowing straps, wraps and a holster. Rogue Commander has a long open coat, a high collar and a single pauldron.
Dread Knight has a heavy cuirass with a burning core, spiked triple pauldrons, tassets and spiked knees. Celestial
has white-and-gold plate, blade wings and a tabard.

Civilians (`civilianLook`) never wear armour. Three in four wear one of their body's real MakeHuman outfits (photographed
fabric textures; casual, work, elegant or sport) with real shoes and hair. The rest wear the original palette-coloured
garments (T-shirt, long sleeves or jacket; trousers, shorts or skirt) with real hair.

## Hero and Destroyer (faction player characters)

Built from the owner's "Choose your side" key art (supplied in chat, December 2026; not saved in the repo). The
image is described in `reference/concepts/README.md`. Both are built by `tools/characters/faction.py` inside the
same headless Blender pipeline (`build_humans.py --only hero,destroyer`, Blender 5.3 as the `bpy` Python module in
`.venv-blender`, about 12 s each).

| Character | File | Body | Outfit |
|---|---|---|---|
| Hero (Team Save the World) | `hero.glb` (1.4 MB compressed) | Male, African ancestry, muscular; short twisted hair, jaw-and-chin stubble beard | Black tactical jacket with white front panel, blue piping, blue back yoke and upper sleeves, white cuffs; moulded white shoulder plates with blue edges; chest harness; gloves with blue wrist straps; belt with metal buckle and pouches; black cargo trousers with blue thigh pockets and straps; knee pads; blue/black high-tops with glowing soles; glowing globe insignia on the chest |
| Destroyer (Team Destroy the World) | `destroyer.glb` (1.5 MB compressed) | Female, mixed ancestry, athletic; very high ponytail of black and red braids, metal earrings | Cropped black jacket with an open high collar, red shoulder plates and sleeve panels; black crop top with red bands (bare midriff); lower-face mask with a red ridge; gloves with red wrist straps; cargo trousers with red slash stripes; belt, hanging strap, thigh holster and pouch; black combat boots with red soles; red spiked skull insignia |

How the outfit is made: every garment is a shell copied from the body surface and pushed out along the normals,
so it inherits the body's skin weights and deforms with it. Panel colours are assigned per face *at rest* (before
the push, `role_at_rest`) and the mesh is cut along planes at each panel border, so borders are straight seams.
Hard parts (buckles, pouches, sole, pockets) are rigid meshes bound to one bone. All parts carry a `_role` vertex
attribute (suit, armour, accent, trim, glow, metal, cloth, leather, hair, dark). The game colours them in one
`MeshStandardMaterial` with per-role colour, roughness and metalness, plus procedural fabric normal detail. The
insignia are 256 px PNGs drawn by `tools/characters/insignia.py` (`insignia_hero.png`, `insignia_destroyer.png`)
and shown on the `Emblem` bone.

Extra clips, baked only into these two GLBs (CMU, retargeted the same way as the others):

| Clip | CMU take | Used for |
|---|---|---|
| `sprint` | 09_06 (fast run, looped) | blended in above 1.25× run speed |
| `land` | 16_05, frames 181–277 | played after a fall of more than 0.35 s |
| `turn_a`, `turn_b` | 69_16, 69_18 (turning in place, hips yaw removed) | standing turns faster than 0.9 rad/s |
| `hit` | 77_09, frames 67–175 | flinch when hurt |
| `down` | 90_16, frames 253–541 | incapacitation (held on the last frame) |
| `getup` | 111_06, frames 649–1009 | rising after being down |
| `draw` | 139_05, frames 61–421 | baked but unused: the game has no weapons |

Selection: the new skin set `faction` (`FACTION_SET`) is the default; `fighterLook` gives Heroes the Hero and
Villains the Destroyer. The skin record is networked, so other players see the correct character. Profiles saved
before this change are moved to the faction set once (profile version 3). The older armour sets stay in the
wardrobe. Bots keep the streetwear bodies.

Eye fix (all characters): the MakeHuman helper eyes used body-atlas UVs, so every character had blank white eyes.
The build now re-projects the eye UVs onto `brown_eye.png`.

## Armour (F1)

`tools/characters/armor.py` adds eight armour pieces to every playable body (hero, hero_f, destroyer, destroyer_m,
street_male, street_female) as hidden parts that the game shows when worn (`ARMORS` in `src/conflict/arms.ts`, the
authority's `ar` list): patrol helmet, ballistic helmet, soft body armour, plate carrier, armoured tactical suit
(sleeves cut across the arm, accent band), hard-knuckle gloves, knee and thigh guards (front plates), combat boots.
Vests have modelled shoulder straps that follow the body's top line and end on the carrier. Female bodies get their
own vest cut (`vest(..., female=True)`: more offset, higher top edge, less front flattening). A helmet hides the hair.
Build all six with `build_humans.py` as above; the pieces add about 0.15-0.25 MB to each compressed file.

## Real MakeHuman assets (CC0)

`tools/characters/mhproxy.py` fits MakeHuman `.mhclo` proxies (clothes, shoes, hair, eyebrows, eyelashes) to every
morphed body. Each proxy vertex is bound to three body vertices plus an offset scaled to the body, so the fit is exact,
and skin weights come from the same three vertices. Every body has a photographed skin texture chosen for its age and
ancestry. In the game, civilians show it as photographed. Players' skin is tinted to the tone picked in the wardrobe
(texture × tone ÷ the texture's mean colour, which the build writes to the GLB as `texAvg`). Hair is tinted the same
way. A player with a bare head wears real hair (male short02, female ponytail01). Mask and halo keep the sculpted
short hair that is part of those pieces. Helmet and hood hide the eyebrows and eyelashes. The asset list and the logo
and trademark edits are in DATA_SOURCES.md.

## ABADDON Duo (the character-sheet pair)

`duo_male.glb` and `duo_female.glb` are the two characters of `reference/concepts/target-character-duo.png`, built by
`tools/characters/duo.py` through `build_humans.py --only duo_male` / `--only duo_female`. They share the game's body,
the 31-bone CMU rig (bone names and orientation unchanged) and all 16 clips with the other bases, so walking, running,
melee, weapon draw, hit and get-up all play on them. In game: Skin "ABADDON Duo" in the character menu; Body picks him
or her. The model downloads the first time somebody wears it (phones keep memory low).

How each part is made:

* **Face.** Five landmarks marked on the sheet per character (eyes, nose tip, mouth, chin) are matched to the same
  points of the 3D head. A similarity fit puts the head in image space, then a radial-basis warp moves the front of
  the face so the 3D landmarks land on the drawn ones (clamped to ±12 mm). The drawing is projected onto the fitted face
  through that mapping and blended into the CC0 skin texture with a feathered mask. The drawing's own shading is partly
  divided out so the game lighting does not shade it twice. The skin of the whole body is re-toned to the drawn face.
  The eyes keep the 3D eyelids; the eye texture is recoloured to the sheet's dark brown irises.
* **Clothes.** The streetwear shells of `outfits.py` (open jacket with white sleeve bands / white upper sleeves and
  purple bands, tee or crop top, cargo joggers with side stripe / diagonal purple strap, belt, gloves, backpack),
  unwrapped and painted into PBR maps (base colour, ORM = occlusion/roughness/metalness, normal) per garment.
  Colour edges are evaluated per texel, from the garment's own coordinates, not per face. Fabric relief (fleece, rib,
  twill, nylon, leather) is a height field turned into the normal map. Underarm membranes that a body-offset shell
  makes between arm and torso are cut away.
* **Shoes.** High-top sneakers lofted on a last (outsole, midsole, upper, padded collar, laces, tongue pull) and
  painted per texel: white toe box and quarter, black mudguard, eyestay and heel; purple collar, chevron and outsole
  for her. The side mark is the ABADDON chevron, not a commercial logo.
* **Hair.** His: 320 coiled twists on the crown over a skin fade painted into the scalp. Hers: 20 scalp rows, a purple tie, a high ponytail and 16 long braids falling behind her shoulder. Hoops (her), a stud (him).
* **Branding.** The chest mark, pocket tags, glove backs and backpack carry the ABADDON winged-V / chevron, drawn by
  the build script.

Mobile figures (measured on the built files):

| | Him | Her |
|---|---|---|
| Triangles (body 27,036 + clothes + hair, without the armour set) | 72,624 | 76,610 |
| Vertices | 52,834 | 57,108 |
| Joints / clips | 33 / 16 | 33 / 16 |
| Shipped GLB (meshopt + WebP) | 2.45 MB | 2.52 MB |
| Uncompressed GLB (`assets-src/duo/*_raw.glb`) | 7.2 MB | 7.5 MB |

Texture sizes per character: skin 2048², jacket and pants 1024², tee, shoes, backpack and hair 512², gloves 256²,
accessories 128², eyes 1024² (resized to 256² in the shipped file). Every garment has base colour + ORM + normal.
On phones the game halves large textures at load (`core/texcap.ts`); distance LOD (16 %) applies as for every person.

Deliverables: `assets-src/duo/duo_male.blend`, `duo_female.blend` (editable, textures linked from `tex/`),
`assets-src/duo/*_raw.glb` (rigged, uncompressed), `assets-src/duo/tex/` (every source map, PNG + JPEG),
`public/assets/characters/duo_*.glb` (shipped). Views and poses: `docs/visual/duo/{male,female}_{views,poses}.png`.

Limits, stated plainly: the sheet shows only the front, so sides and back are interpreted. The faces are 80–90 px wide
in the sheet, so the painted face carries that resolution, and the 3D face shape is the MakeHuman head warped at five
points, not a sculpt: the likeness is close in colour and features, not exact. The jacket is a body-offset shell, so
it hugs the body more than the drawn jacket and its hood is simpler. Hands, laces and the backpack are lower in detail
than the drawing.

### Male villain character

`character-preview/male_villain_working.glb` is an experimental reference-based male with an adjusted nose/jaw,
smaller twist geometry, visible eyes, open collar and revised cargo pockets. It retains the generated skeleton and
clips and is used for the Destroyer faction’s male selection; see `character-preview/male_villain_README.md` for limitations
and rebuild instructions. The male illustration is used as the starting reference, not as proof of final villain art.

### Female reference update and rebuild

The Destroyer faction uses `duo_female` for the female body and `male_villain` for the male body. The Hero faction uses `hero_female_white` and `hero_male_white`, which retain the same respective body, rig and animations with separately generated white garment textures. Other wardrobe sets remain unchanged. Run `tools/characters/build-white-heroes.py` with Pillow/WebP and NumPy to regenerate the white variants from the shipped Destroyer GLBs; skin, eyes, hair, normal/ORM maps and animation data are not recoloured.
The female version has a reshaped lower face and nose, revised scalp rows, an opened jacket collar, a visible chest mark
and hoops, forward-facing cargo pockets, slimmer high-top shoes, lighter laces, smaller dark irises, and a relaxed standing idle. This is an approximation of a single front-facing illustration, not an exact sculpt or a
reconstruction of unseen sides. The previously authored `.blend` and loose `tex/` files predate this update; the
current uncompressed `duo_female_raw.glb` is the authoritative editable/importable source.

To rebuild the shipped file from the current raw GLB (Blender Python `bpy` and glTF-Transform are required):

```sh
python tools/build-female-idle.py
python tools/characters/merge-female-idle.py
bash tools/characters/compress.sh .cache/female-build public/assets/characters
npm run test:female-character
```

To regenerate the raw mesh from the procedural sources, run `build_humans.py --only duo_female` with
`ABADDON_CHARACTER_OUT`, `ABADDON_DUO_TEX` and `ABADDON_SKIP_BLEND=1` pointing to temporary output, then run
`patch-female-eye.py` once on that freshly generated GLB using `ABADDON_FEMALE_RAW`. Copy that result to the raw
source path before running the idle and compression steps above. Do not apply the eye patch twice. Mobile uses the
updated WebP GLB for this character because the older KTX2 asset does not contain these changes.

Character asset downloads retry once after a transient failure and failed requests are not kept in the cache; per-rig
emblem materials are disposed when a fighter is re-dressed. `npm run test:character-cache` checks retry behaviour.
With Vite running, `npm run test:character-browser` checks desktop and simulated touch loading, female clips, and
male-study skeleton sampling. It is an automated smoke test, not a substitute for real-device performance, multiplayer,
and hands-on gameplay testing.

## Limitations

* Skin, clothes and hair have colour textures only: no normal, roughness or AO maps yet. The armour is untextured
  PBR colour. Faces are the MakeHuman base face with no expression shapes, and there is no teeth mesh.
* Hair is alpha-cut cards (MakeHuman), not strands. It is drawn with alpha test, so edges are hard at low resolution.
* No facial animation, no finger animation beyond the mocap's coarse hand bones, no IK (feet can slide when the game
  speed exceeds the clip's natural speed; sprint speed is far above a human run).
* Only the clips listed above exist. Crouch, climb, aim, reload, death and interaction clips are not built yet:
  death, dodge and hit reactions are procedural overlays.
* Every body is full resolution (≈19k vertices). There is no mesh LOD yet, only shadow LOD by distance.
* The GLBs are uncompressed (≈37 MB in total, mostly textures; every civilian GLB carries 2–3 outfits, 2 pairs of
  shoes and 2–3 hairstyles).
* Hero and Destroyer are procedural geometry built from the body surface, not hand-sculpted meshes: fabric folds,
  stitching and wear exist only as normal detail. The Destroyer's slashes are straight oblique bands rather than flame
  shapes. The skull insignia is simpler than the key art.
* CMU has no true sprint or hit-reaction takes; the closest takes are used. `draw` is unused (no weapons in the game).
