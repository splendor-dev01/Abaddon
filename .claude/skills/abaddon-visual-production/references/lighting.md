# Lighting

## Dusk preset (the slice default, `src/street/main.ts`)

| Element | Setting |
|---|---|
| Image-based light | Poly Haven `modern_evening_street` (1K, RGBE PNG pair decoded to half float, PMREM), `scene.environmentIntensity` 0.07 |
| Sky | upper hemisphere of `cedar_bridge_sunset_2`, horizon haze, brightness 0.24 |
| Hemisphere light | 0.03π, cool blue above, warm brown below |
| Sun | 0.06π, warm (1.0, 0.72, 0.5), low in the WNW, behind clouds; shadow camera follows the player |
| Street lamps | warm 3000 K; 6 nearest light sources become real point lights (`LightRig`), all of them are baked into a light-pool texture on the ground (`lightpool.ts`) |
| Shop interiors | emissive interior mapping, warm (1.0, 0.9, 0.74) at 1.25; fluorescent tube rows on the ceiling |
| Room windows | 42 % lit, warm lamps 1.7, blinds and curtains, a few TVs |
| Tone mapping | AgX, exposure 1.4 |
| Post | GTAO (radius 0.6, 12 samples), bloom 0.3 / radius 0.4 / threshold 1.3, split-tone grade (cool shadows, warm highlights, +8 % saturation), vignette 0.42, fine grain |

## Rules

- The sky is the brightest large area at dusk; the street is lit by artificial light. If facades look evenly lit
  like an overcast noon, the image-based light is too strong.
- Only real emitters glow (lamps, signals, signs, neon OPEN signs, lit windows). Bloom threshold stays above 1 in
  linear HDR so white walls never bloom.
- Light sources and their reflections must agree: every lamp head has a light-pool entry and a point light when near.
- Use colour temperature, not saturated colour, to separate warm interiors from the cool sky.
- Change one value at a time and compare screenshots; the debug handle `window.__street` exposes `renderer`,
  `post`, `sky`, `hemi`, `sun`, `rig` and `WET` for quick variants (see `references/asset-qa.md`).

## Other times of day (not built yet)

Daylight, afternoon sun, overcast and full night need their own presets (HDRI, sun angle, lamp state, window
occupancy, exposure). Build them as named presets in `main.ts`, each verified with the same camera frames as dusk.
