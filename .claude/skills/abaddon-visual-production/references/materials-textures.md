# Materials and textures — ABADDON visual reference

Physically based rendering throughout (Three.js `MeshStandardMaterial`/`MeshPhysicalMaterial`,
AgX tone mapping). One material standard per surface family; no ad-hoc shiny defaults.

## Texture maps

| Map | Use | Notes |
|---|---|---|
| Base Color | all | sRGB; no baked lighting except AO from scans |
| Normal | all detail surfaces | tangent-space, OpenGL Y+ |
| Roughness | all | packed ARM (AO-Rough-Metal) where available |
| Metallic | metals only | 0 or 1 for pure metals; 0–0.2 for painted |
| AO | crevices, interiors | multiply on diffuse; never black-crush |

## Size tiers

| Tier | Resolution | Applies |
|---|---|---|
| Hero | up to 4K source, 2K in-game | player bodies/face/hands, hero outfit shells |
| Near | 1K | storefronts, road/sidewalk tiles near camera, vehicles |
| Far | 512 / 256 | skyline tiles, instanced props, crowd |

Sources are normalized to tileable 512 px sets in `public/assets/street/tex/` (Poly Haven CC0,
recorded in `DATA_SOURCES.md`). New sources need a manifest row before use.

## Surface standards

| Surface | Base | Rough | Metal | Notes |
|---|---|---|---|---|
| Concrete | mid grey, slight warm | 0.85–0.95 | 0 | joints in normal map |
| Brick | red/brown range, per-building tint | 0.8–0.9 | 0 | mortar lines, grime gradient at base |
| Asphalt | dark grey-blue | 0.7 dry / 0.25 wet | 0 | patches, manholes |
| Road markings | off-white, worn | 0.6 | 0 | alpha-worn, never crisp |
| Glass | tinted, low diffuse | 0.05–0.15 | 0 | interior emissive behind at dusk |
| Painted metal | colour | 0.35–0.5 | 0.1 | fire escapes, signals, railings |
| Steel | grey | 0.3 | 1.0 | structural |
| Wood (water tower) | warm brown | 0.75 | 0 | staves + iron bands |
| Skin | tone map | 0.45–0.6 | 0 | subtle spec only |
| Hair | dark diffuse | 0.5–0.65 | 0 | alpha cards |
| Denim | indigo | 0.8 | 0 | weave normal |
| Leather | black/brown | 0.5–0.6 | 0.05 | grain |
| Rubber | dark | 0.9 | 0 | soles, tyres |

## Colour discipline

- AgX tone mapping; exposure per scene shot, never per object.
- Signature contrast: warm shop/interior light (≈ 2700–3200 K) against cool dusk sky
  (≈ 6500–8000 K). Saturation is applied at light sources, not in post-soup.
- No oversaturated neon. Emissive signage is bright but clipped naturally by tone mapping.

## Rejection triggers

Uniform roughness; missing normal maps on hero assets; colour-space mistakes (diffuse set to
linear); 4K textures on instanced crowds; tiling seams visible at gameplay distance.
