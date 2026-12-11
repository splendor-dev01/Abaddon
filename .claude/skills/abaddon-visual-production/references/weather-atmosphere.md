# Weather and atmosphere — ABADDON visual reference

Weather is a mood system layered over the lighting colour script. Default showcase state:
**just-rained dusk** (wet ground, faint drizzle, light pools).

## States

| State | Ground | Sky | Particles | Notes |
|---|---|---|---|---|
| Dry | rough, light | per time of day | none | baseline |
| Overcast | dry | layered grey cloud | none | flattens sun |
| Rain | wet, ripples | dark, low | streak sprites + splash | umbrellas optional |
| After rain (default) | wet film + puddles | breaking cloud | none | best showcase |

## Wet ground model (`wet.ts`)

- Global wetness 0..1 darkens albedo (×0.55) and drops roughness; puddles collect in the
  scanned height map's low spots (litter basins, gutter line).
- Ripples animate only while raining; reflection strength follows Fresnel.
- The gutter line and crosswalk wear stay believable when dry.

## Rain

- Camera-anchored streak volume (resets around the camera so density stays constant).
- Splash rings on puddles; windshield streaks on cars are out of scope for now.

## Fog and haze

- `FogExp2` matched to sky colour; density tuned so the far skyline reads as distance, not fog.
- Heat shimmer, god rays and lens dirt are out of scope — they fight the realistic look.

## Rules

1. Weather never hides geometry problems. If rain is needed to make a scene look good,
   the scene is wrong.
2. Thunder, lightning, snow and wind are future states — do not fake them with flashes.
3. Audio (rain patter, traffic hum) is a separate system; do not synthesize placeholder sound.

## Rejection triggers

Rain inside covered areas without cause; uniform wet gloss with no puddle logic; fog denser
than the visible horizon; particles popping at volume edges; weather state hard-coded to one
camera angle.
