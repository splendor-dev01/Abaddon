# Environmental lighting — ABADDON visual reference

The signature look is **dusk in the city**: cool overcast sky, warm shop windows and street
lamps pooling light on wet pavement. This is the colour script of
`reference/concepts/target-harlem-dusk.png` and is the default presentation for screenshots
and marketing.

## Colour script

| Time | Sun | Sky | Interior/shop | Street lamp |
|---|---|---|---|---|
| Noon | neutral white, high | light blue | weak | off |
| Golden hour | warm 3000 K, low, long shadows | warm horizon | on | off |
| **Dusk (default)** | low warm glow behind clouds (WNW) | cool blue-grey | **warm, strong** | **warm 2700 K** |
| Night | none/moon | deep blue | warm pockets | full on, light pools |

## Rules

1. **Light tells time.** Dusk: sun provides only shape/shadow direction; the scene is carried by
   practical lights (shops, lamps, signals, windows).
2. **Practical lights must leave evidence.** Every emissive source needs a matching pooled
   light on the ground (`lightpool.ts` bake) or a real point light (budgeted, near-camera).
3. **Shadows**: soft sun shadows (PCF, radius ≥ 3) at dusk; contact shadows from AO. No light
   leaks through solid geometry.
4. **Reflections**: wet ground reflects practical lights vertically smeared (planar reflection
   in `reflect.ts`); roughness increases with dryness, not a uniform gloss.
5. **No bloom soup.** Bloom threshold high; only genuinely bright sources glow. No rainbow
   flares, no cinematic bars.
6. **Windows at dusk**: warm interior colour, blinds/curtain silhouettes, occasional darker
   rooms. Lit-window pattern must be irregular.

## Sky

- Overcast dusk: layered grey-blue cloud dome (`sky.ts` + Poly Haven "Cedar Bridge Sunset 2"
  HDRI as sky), horizon slightly warm where the sun sets behind the buildings.
- Fog: exp2, matched to sky colour, density ≈ 0.004 — the distant blocks must fade believably.

## Quality tiers

| Tier | Shadows | Reflections | Light pools | Practicals |
|---|---|---|---|---|
| Low | none/off | off | baked only | baked only |
| Medium | 1024 PCF | blurred planar | baked | baked + few real |
| High | 2048 PCF radius | planar + blur mips | baked | full |

## Rejection triggers

Flat ambient-only lighting; white sun at dusk; emissive without ground pools; pitch-black
interiors at night; blown-out bloom; shadow acne; mismatched fog/sky colours.
