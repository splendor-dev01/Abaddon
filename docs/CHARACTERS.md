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

## Real MakeHuman assets (CC0)

`tools/characters/mhproxy.py` fits MakeHuman `.mhclo` proxies (clothes, shoes, hair, eyebrows, eyelashes) to every
morphed body. Each proxy vertex is bound to three body vertices plus an offset scaled to the body, so the fit is exact,
and skin weights come from the same three vertices. Every body has a photographed skin texture chosen for its age and
ancestry. In the game, civilians show it as photographed. Players' skin is tinted to the tone picked in the wardrobe
(texture × tone ÷ the texture's mean colour, which the build writes to the GLB as `texAvg`). Hair is tinted the same
way. A player with a bare head wears real hair (male short02, female ponytail01). Mask and halo keep the sculpted
short hair that is part of those pieces. Helmet and hood hide the eyebrows and eyelashes. The asset list and the logo
and trademark edits are in DATA_SOURCES.md.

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
