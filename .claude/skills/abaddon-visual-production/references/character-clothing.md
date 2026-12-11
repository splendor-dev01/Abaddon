# Character clothing and skins — ABADDON visual reference

Modular outfit system: shell meshes over one body topology (see `tools/characters/outfits.py`),
palette-driven recolouring (`src/characters/skins.ts`, `abaddon_skins.ts`), per-vertex cover
bitmask prevents poke-through.

## Modular categories (customisation order)

1. Base body (male/female, build morphs)
2. Tops: tee, crop top, hoodie, jacket, coat, armour plate
3. Bottoms: cargo pants, jeans, shorts, skirt, tactical trousers
4. Shoes: high-top sneakers, boots, dress shoes
5. Gloves, belt, straps
6. Backpack / cape / back item
7. Headgear: bare, hood, cap, helmet, mask, horns, halo
8. Hairstyle + colour (palette role HAIR)
9. Emblem (chest mark; ABADDON split-blade chevron is the game mark)

## Fabric and fit rules

- Every garment is generated from the body region itself, relaxed and offset 1.5–3 cm outward;
  an inward rim hides gaps. No cloth may intersect skin or another cloth at rest.
- Folds: baked into the shell geometry at elbows, knees, waist gather; light smoothing normals.
- Fabric roughness: cotton 0.85–0.9, denim 0.8, technical shell 0.7, leather 0.5–0.6 (spec 0.05),
  metal hardware 0.3–0.4 (metallic 0.9). No uniform roughness across a whole outfit.
- The street pair (target: `reference/concepts/target-character-duo.png`): black jacket/hoodie
  with white panels, purple trim + emblem, cargo pants, high-top sneakers, fingerless gloves,
  backpack. Female: crop jacket over crop top, braided hair, same palette.

## Palettes (frozen)

| Role | Team Save the World | Team Destroy the World | Street pair |
|---|---|---|---|
| SUIT | #d8dde6 | #141418 | #141418 |
| ACCENT | #4a7bd0 | #c2333a | #7438e0 (purple) |
| TRIM | #ffffff | #3a3a42 | #e8e8eb |
| GLOW | #7fa8ff | #ff4a4a | #7438e0 |

Skin tones span the MakeHuman tone set; never recolour a face tone to match clothes.

## Silhouette discipline

- Each hero skin set must be distinguishable in silhouette at 30 m (hood/helmet, cape, bulk).
- NPCs: everyday clothes only — hoodies, puffers, jeans, workwear. Distinct from heroes.

## Rejection triggers

Cloth-skin intersection at rest; floating accessories; wrong skin tones on faces; stretched
texture on shells; glossy cotton; identical outfits on two adjacent NPCs; hero gear on civilians.
