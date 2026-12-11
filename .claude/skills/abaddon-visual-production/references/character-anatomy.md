# Character anatomy and proportions — ABADDON visual reference

Characters are MakeHuman CC0 base meshes (see `docs/CHARACTERS.md`) with fitted skeletons.
This reference locks proportions, face, hands and skin shading targets.

## Proportions

- Hero height: male 1.80–1.88 m, female 1.68–1.76 m. Civilians vary 1.55–1.92 m, age and
  weight morphs allowed (the six civilian bodies already differ).
- Head ≈ 1/7.5 of height (heroes, slightly heroic), 1/7 for civilians; eyes at mid-head.
- Shoulders ≈ 2.3 head widths (male), ≈ 2.0 (female). Natural A-pose, palms inward, fingers
  relaxed with slight curl — never flat "T" hands hanging in gameplay.
- Legs ≈ 47–50 % of height; waist at 0.57–0.60 m for the default hero builds.

## Face

- Base mesh topology retained (MakeHuman edge loops around eyes/mouth). Detail comes from
  textures and materials, not sculpted displacement, at this pipeline stage.
- Eyes: separate eyeball meshes, dark limbal ring, sclera not pure white (0.82 grey), cornea
  highlight from the key light. Eyebrows and eyelashes are alpha cards (MakeHuman sets).
- Neutral mouth, relaxed brow; expressions are handled by animation overlays where practical.

## Hands and feet

- Five fingers, correct knuckle counts; gloves are shell meshes over the hand region.
- Footwear must cover the foot mesh with a sole slab (see `character-clothing.md`).

## Skin material

- Base: photographed CC0 skin diffuse on body UVs; tone variants via palette multiply.
- Roughness 0.45–0.6 on exposed skin; subtle specular only. No plastic sheen.
- Face and hands slightly lighter than forearms (sun exposure) is acceptable via vertex tint.
- Future upgrade path (documented, not yet): normal + AO maps, subsurface approximation.

## Hair

- Current: MakeHuman alpha-card sets (short styles, braids, twists, afro textures).
- Rules: hair must sit on the skull with no gaps; braids/ponytails use the `Cape`-style
  secondary motion where affordable; hair colour = palette role HAIR.

## NPCs vs players

- Pedestrians wear ordinary street clothes (the civilian outfits) — they must NOT look like
  heroes: no armour plates, no glow, no emblems, no capes.
- Silhouette discipline: players read at 30 m by backpack/cape/emblem; civilians do not.

## Rejection triggers

Plastic shiny skin; floating hair cards; mitten hands; wrong joint counts; every NPC in
hero skins; dead "doll" eyes without a highlight; gangly or doll proportions.
