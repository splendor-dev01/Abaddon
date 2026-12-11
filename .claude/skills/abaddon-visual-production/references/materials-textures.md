# Materials and textures

## Standard

- three.js `MeshStandardMaterial` / `MeshPhysicalMaterial` (metal-roughness PBR). Colour management is off in this
  project (`src/core/util.ts`): convert sRGB colours to linear with `lin()` (`src/street/mesh.ts`) or `col()`.
- Maps per scanned surface: base colour (`_d.jpg`, sRGB), normal (`_n.jpg`, OpenGL convention), ARM
  (`_arm.jpg`: R = AO, G = roughness, B = metalness), and height (`_h.jpg`) where puddles need it.
- **Metric UVs**: geometry UVs are in metres; `pbr(id)` sets `texture.repeat = 1 / real size` from
  `public/assets/street/assets.json`, so a 3 m brick scan covers exactly 3 m. Never stretch a texture to a face.
- Vertex colours tint a shared material per building (brick tint, stone colour), so one material serves a block.
- Texture resolution: 1K source scans for the slice (they are seen at street distance through a browser). Hero
  characters' skins are 1024 px (MakeHuman). Move to 2K for surfaces the camera gets within 1 m of, and 4K only
  where a measured screenshot shows 1K/2K blur at the target resolution.

## Surfaces in use

| Surface | Asset (Poly Haven, CC0) | Real size | Notes |
|---|---|---|---|
| Red brick | `brick_wall_006` | 3 m | pre-war facades |
| Dark red brick | `red_brick_03` | 1 m | |
| Brown brick | `brick_wall_10` | 1.9 m | |
| Tan brick | `factory_brick` | 1.5 m | |
| Buff brick | `brick_wall_003` | 4 m | post-war |
| Stone trim | `concrete_wall_003` | 3 m | sills, lintels, belt courses, bases |
| Asphalt | `asphalt_02` | 3 m | height map drives puddles |
| Sidewalk | `concrete_pavement` | 1.8 m | plus 5-ft scored joints in the shader |
| Curb | `granite_tile_02` | 1.88 m | |
| Roll-down gates | `painted_metal_shutter` | 2 m | |
| Lots, roofs | `dirty_concrete` | 3 m | |

## Values for generated materials

| Material | Roughness | Metalness | Notes |
|---|---|---|---|
| Window glass | 0.05 | 0 | interior-mapped rooms behind it (`interiorGlass()`): rooms, shops with shelving, blinds, curtains, TV flicker |
| Car paint | 0.3 | 0.35 | clearcoat 1, clearcoat roughness 0.06 |
| Car glass | 0.05 | 0.2 | dark tint |
| Rubber | 0.85 | 0 | |
| Painted steel (fire escapes, poles) | 0.45–0.5 | 0.3–0.75 | |
| Skin | 0.55 | 0 | photographed texture |
| Cotton / twill / nylon | 0.84–0.88 / 0.78 | 0 | |
| Leather (shoes, belt, gloves) | 0.5 | 0.05 | |
| Hair | 0.62 | 0 | |
| Wet ground | roughness × 0.55 when wet, 0.04 in puddles | | plus planar reflection (`wet.ts`) |

## Not allowed

Photographs of real storefronts or signs (they carry real names and logos), textures from games, textures with
baked lighting used as albedo, UV-stretched textures, colour values outside 0.03–0.9 albedo for non-emissive
surfaces (pure black and pure white do not occur in nature).
