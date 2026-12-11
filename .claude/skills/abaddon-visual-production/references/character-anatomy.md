# Character anatomy and proportions

## Bodies

All people are MakeHuman CC0 bodies built in headless Blender by `tools/characters/build_humans.py`: the base mesh
(19,158 vertices) shaped by the macro targets (gender, age, muscle, weight, African/Asian/Caucasian proportions),
the 31-bone MPFB2 `cmu_mb` skeleton with its skin weights, and photographed CC0 skin textures. Proportions come from
those targets, which were built from real body measurements, so they stay natural; do not scale limbs by hand.

| Base | Use | Macro values |
|---|---|---|
| `street_male` | playable (slice) | gender 1.0, age 0.45 (≈ 23 y), muscle 0.62, weight 0.42, ethnicity 0.9/0.03/0.07, skin `young_african_male` |
| `street_female` | playable (slice) | gender 0.0, age 0.44, muscle 0.52, weight 0.36, same ethnicity, skin `young_african_female` |
| `player_male`, `player_female` | playable (game, armour sets) | athletic, mixed proportions |
| `civ_*` (6) | pedestrians | ordinary builds and ages 25–70, three ethnic mixes |

Heights come out at ≈ 1.80 m (male) and ≈ 1.68 m (female), matching NYC adult averages within a few cm.

## Faces, eyes, hands

- Faces are the MakeHuman base topology with the macro shape; eyes are separate meshes with the CC0 brown-eye
  texture; eyebrows and eyelashes are MakeHuman alpha-card proxies.
- Hands have five fingers modelled in the base mesh but the skeleton has one bone for four fingers and one for the
  thumb (`LeftHandFinger1`, `LThumb`), so fingers curl together. Individual finger bones are a planned upgrade.
- No facial rig yet (no blend shapes for expressions or visemes). This is a known gap for close-up shots.

## Rules

- Playable characters and pedestrians use the same body pipeline, so they share one art style. Players stand out
  through clothing and hair, not through different proportions or shading.
- Pedestrians wear ordinary clothes (MakeHuman CC0 outfits or plain palette garments); never give them the players'
  ABADDON streetwear.
- Skin uses the photographed texture as is (`rawSkin`) for the street pair and pedestrians; never tint a light skin
  texture to a dark tone. Choose the matching MakeHuman skin instead.
