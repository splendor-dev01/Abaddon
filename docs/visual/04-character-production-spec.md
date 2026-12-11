# 04 — Character production specification

Deliverable 6 of the master visual production directive. Governing references:
`character-anatomy.md`, `character-clothing.md`, `animation-standards.md`. Pipeline detail:
`docs/CHARACTERS.md`.

## Base characters (separate male and female)

| ID | File | Height | Notes |
|---|---|---|---|
| `player_male` | `public/assets/characters/player_male.glb` | 1.84 m | athletic MakeHuman morph, 33 bones + Cape/Emblem |
| `player_female` | `public/assets/characters/player_female.glb` | 1.72 m | same rig topology |
| `street_male` | `public/assets/characters/street_male.glb` | 1.82 m | street-pair hero (target: `target-character-duo.png`) |
| `street_female` | `public/assets/characters/street_female.glb` | 1.70 m | street-pair hero, braided hair |
| `civ_male_a/b/c`, `civ_female_a/b/c` | `civ_*.glb` | 1.55–1.92 m | ordinary NPCs: age/weight/ancestry morphs, everyday clothes |

Bodies share one topology, one UV layout, one fitted skeleton per body (MPFB2 `cmu_mb` + Cape +
Emblem bones). Any new base body must be a morph of the same topology.

## Facial support (practical level)

- Separate eyeballs + alpha-card brows/lashes baked into the GLB; cornea specular via material.
- Blendshapes are **not** in the current GLBs; interaction feedback uses pose overlays
  (guard, hit lean). Full face rigs are a documented future upgrade, not a claim today.

## Hands

Modelled five-finger hands on all bodies; gloves are shell pieces (fingerless for the street
pair, full for tactical sets). Knuckle deformation comes from the fitted skeleton.

## Modular skin system (runtime)

Categories (slot order): body → top → bottom → shoes → gloves/belt → back item → headgear →
hair → emblem. Implemented in `src/characters/abaddon_skins.ts` (sets) + `outfits.py` (mesh
shells). Per-vertex cover bitmask prevents poke-through. Palette roles: SKIN, SUIT, ARMOR,
ACCENT, TRIM, GLOW, CLOTH, CLOTH2, LEATHER, HAIR, DARK — with per-role roughness/metalness
(`skins.ts` `rm` map).

Sets shipping now: Vanguard, Shadow Operative, Rogue Commander, Dread Knight, Celestial,
Legendary (+ male/female each), street pair (black/purple/white). Faction palettes locked in
the style guide.

## Clothing quality bar

- Fit: 1.5–3 cm offset shells with inward rims; zero intersection at rest pose.
- Fabric: fold geometry at joints; roughness per fabric family; no plastic cloth.
- Footwear: proper sole slabs, laces/panels as trim colours.
- Backpacks/straps: rig-attached (Emblem/backbone bone), lagged secondary motion.

## Animation delivery

8 CMU-retargeted clips per body (idle/walk/run/guard/punch/punch_l/kick/jump), baked at build
time with `clipSpeed` foot-speed matching. State blending per `animation-standards.md`.

## Acceptance

A character ships only when: it matches `target-character-duo.png` silhouette and palette at
gameplay framing; passes `asset-qa.md`; loads in the slice with zero console errors; and its
inventory row (05) is filled with source, licence and verification status.
