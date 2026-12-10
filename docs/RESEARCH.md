# Research: how realistic people and cities are made, and what ABADDON uses

This document records publicly documented techniques that shipped games and engines use, and which of them this
project adopts. It is based on public talks, papers, documentation and open data, not on extracting anything from
commercial games. No proprietary code, models, textures or maps were copied, and no DRM or access control was
bypassed. All assets in the repository are original work or carry a licence recorded in `DATA_SOURCES.md`.

## 1. Realistic human characters

| Technique (where it is publicly described) | What it does | Status in ABADDON |
|---|---|---|
| Parametric body models (MakeHuman; SMPL in research) | One base topology morphed by shape targets, so many body types share one skeleton, one UV layout and one set of skin weights | **Used**: MakeHuman CC0 base mesh and macro targets |
| Auto-fitted skeleton (MakeHuman/MPFB joint cubes) | Joint positions follow the morphed body, so the rig fits every shape | **Used** |
| Motion capture + retargeting (MotionBuilder, Unreal IK Retargeter, Unity Humanoid) | Recorded human motion transferred between skeletons of different proportions | **Used**: CMU database, world-space rotation transfer with T-pose alignment |
| Root-motion extraction and speed matching | Clips play in place; playback rate is matched to ground speed to avoid foot sliding | **Used** (speed measured at build time) |
| Animation blending and state machines (Unreal Animation Blueprints, Unity Mecanim) | Weighted blends of idle/walk/run, one-shot layers for actions | **Used** (three.js `AnimationMixer`) |
| Procedural overlays (additive animation) | Hit reactions and secondary motion added on top of clips | **Used** (hit lean, cape) |
| Foot IK and look-at IK | Feet planted on uneven ground; head tracks targets | Not yet |
| Modular characters with body-part masking (common in RPG and shooter customisation) | Outfit pieces share the skeleton; skin under clothing is hidden to avoid poke-through | **Used**: per-vertex cover bitmask |
| Material ID / palette recolouring | One material, colours chosen per region, so thousands of variants cost nothing | **Used**: vertex material roles + palette uniforms |
| Skin shading: subsurface scattering, detail normal maps, specular lobes (e.g. Activision and Unreal talks on skin) | Realistic skin | Not yet: needs textures (blocked hosts) and a custom shader |
| Hair cards / strand hair | Realistic hair | Not yet: shell hair only |
| Crowd LOD: skinned near, instanced or impostor far; animation baked to textures | Thousands of people at low cost | **Partly**: skinned pool near the camera, instanced figures far away |

## 2. Realistic cities

| Technique | Notes | Status |
|---|---|---|
| GIS footprints + heights (NYC Open Data Building Footprints, OSM) | Real building outlines and heights | In use for Midtown (inherited data, to re-fetch from the primary source) |
| Procedural facades from footprint, height, era and use | Windows, storefronts and materials generated per building | Simple facades in use; needs texture sets |
| Street networks from TIGER/OSM with lanes, signals and sidewalks | Real streets, drivable graph | In use |
| City-scale 3D models (NYC 3D Building Model, LiDAR) | Accurate massing and roofs | Not yet: the hosts are blocked from this environment |
| Photogrammetry tiles (e.g. Google Photorealistic 3D Tiles) | Photographic cities | **Not used**: the licence terms restrict caching, offline use and redistribution in a game |
| Tile streaming, LOD, culling, instancing (Cesium 3D Tiles, Unreal World Partition) | Large worlds in memory budget | Tile streaming and instancing in use; HLOD not yet |
| Physically based sky, time of day, weather | Atmosphere | Basic version in use |

## 3. Constraints met in this environment

* Reachable: GitHub, npm, PyPI. Blocked: Poly Haven, ambientCG, Sketchfab, the MakeHuman asset site, OSM/Overpass,
  NYC Open Data, census.gov, blender.org. CC0 textures, HDRIs, hair and clothing packs, and fresh city data
  therefore could not be fetched. Allowing those hosts in the environment's network settings unblocks them.
* No GPU: verification uses SwiftShader (software WebGL). Frame rates measured here are not representative.

## 4. Next steps this research points to

1. Textures: CC0 PBR skin, fabric and metal sets (Poly Haven, ambientCG) and MakeHuman CC0 skins. Needs those hosts.
2. Mesh LOD for characters (Blender decimate per region), Meshopt/Draco compression of the GLBs.
3. More motion: CMU has crouch, climb, fall, death, pick-up and many more takes. Adding a clip is one line in
   `CLIPS`.
4. Foot IK on the terrain and look-at IK for the head.
5. City data pipeline: re-fetch footprints from NYC Open Data and parks from NYC Parks, then add OSM for other cities.
