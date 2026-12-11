# Weather and atmosphere

## Rain and wet ground (built)

- Rain: 9,000 GPU line streaks in a box that follows the camera (`rain.ts`), excluded from the reflection pass.
  Toggle with R or `?rain=0`.
- Wet surfaces (`wet.ts`): darkened albedo (asphalt × 0.42, sidewalk × 0.48), roughness × 0.55, a water film that
  mixes in the planar reflection weighted by Fresnel, and puddles from each surface's height map (lower areas fill
  first, clustered by a large-scale variation) that are flat, glossy and rippled by rain rings. Sidewalks keep their
  scored joints visible through the film.
- Planar reflection (`reflect.ts`): a mirrored camera renders layer 0 at half resolution with an oblique clip plane,
  then two separable blurs give a sharp-ish result for puddles and a soft one for the film.

## Atmosphere

- Exponential fog, colour (0.07, 0.085, 0.11), density 0.0042: enough to separate the far end of the street, not a
  haze.
- No volumetric light shafts, no smoke yet.

## Rules

- Wet means reflective and darker, not shiny plastic: keep the film weight below the puddle weight, and let the
  surface texture show through.
- Reflections must be of real things in the scene (lamps, signs, windows, cars), never painted on.
- Avoid haze from bloom; if the far street looks milky, lower bloom before touching fog.

## Planned

Dry, overcast, snow and heavy-rain presets; puddle splashes under feet and tyres; wet character shading (darker,
glossier cloth after rain); steam from manholes.
