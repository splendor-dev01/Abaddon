# Clothing, hair and skins

## How clothes are made

Two kinds of garment, both skinned to the character's skeleton (`tools/characters/outfits.py`):

- **Shells**: the body surface under the garment, copied, optionally subdivided (`subdiv`), cut along exact planes
  where panels or stripes end (`cuts`), pushed out along the normals by a thickness that can vary with position
  (fit, folds, bunching at cuffs, drape below the chest), decimated, with an optional inward rim. Their borders are
  relaxed into smooth hems. The body skin they cover is recorded and hidden in the game, so the body cannot poke
  through.
- **Rigid parts**: modelled pieces bound to one or a few bones (pockets, buckles, backpack, hood, hair tie, braids,
  earrings, prints).

Every face carries a material role (`SKIN, SUIT, ARMOR, ACCENT, TRIM, GLOW, CLOTH, CLOTH2, LEATHER, HAIR, DARK`), and
the game colours a whole character with one palette material, so a look is a list of pieces plus a palette plus
per-role roughness/metalness (`src/characters/skins.ts`).

## Slots

| Slot | Current pieces |
|---|---|
| Outfit (street pair) | `street_outfit`: tee, open jacket with hood, cargo joggers with pockets, belt (female), high-top sneakers, fingerless gloves, backpack (male) |
| Hair (street pair) | `street_hair`: twists with a faded side (male); cornrowed scalp, braids in a high ponytail with a purple tie, hoop earrings (female) |
| Armour sets (game) | `set_vanguard`, `set_shadow`, `set_rogue`, `set_dread`, `set_celestial`, headgear, capes |
| Pedestrians | MakeHuman CC0 suits and shoes; palette tees, long sleeves, jackets, trousers, shorts, skirts |

Planned split of the street outfit into separate slots (top, jacket, trousers, shoes, gloves, back) so players can mix
them: the shell builder already makes each garment separately; only the cover bits (max 31 covering pieces per base)
limit how many can be offered per base.

## ABADDON streetwear standard (from `reference/concepts/abaddon-characters-turnaround.webp`)

- Palette: near-black garments (#111–#18), white (#e8e8eb) panels on him, purple (#6c2ee0–#7438e0) on her; metal is
  brushed silver (zipper, buckle, earrings).
- Marks: ABADDON's chevron only (a V with swept wings). On sneakers the side mark is the chevron, not any shape that
  resembles a commercial logo.
- Fabric: jackets roughness 0.78, cotton 0.88, twill 0.84, sneaker leather 0.5, all non-metallic.
- Fit: jacket 2.1 cm off the body plus folds; joggers 2.6 cm on the thigh tapering to a 1.2 cm rib cuff with
  bunching above it; tee 6 mm; gloves 4 mm.

## Rejection rules

Reject a garment that shows skin through it in any animation clip, floats off the body by more than its intended
thickness, has stair-stepped print or panel edges (use `cuts` or geometry prints), stretches more than about 2× at
the shoulders or hips in the run clip, or carries any third-party brand.
