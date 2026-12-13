# Research: better game graphics and detailed textures for ABADDON

Date: 2026-12-13. Scope: what makes real-time graphics look better, how detailed textures are built, and which of
those techniques fit ABADDON (three.js r187, WebGL, phones first, free and CC0 tools only).

This is a research note. None of the recommendations below is implemented yet. Figures quoted from sources are
those sources' claims and have not been measured on ABADDON unless stated.

## 1. Where ABADDON stands today (read from the code)

| Area | Current state | File |
|---|---|---|
| Colour pipeline | sRGB output, AgX tone mapping, exposure 1.4 | `src/core/renderer.ts` |
| Image-based light | RGBE HDRI through `PMREMGenerator` into `scene.environment` | `src/environment/look.ts`, `src/street/sky.ts` |
| Shadows | One directional sun, `PCFShadowMap`, 2048 (desktop) / 1024 (touch), re-rendered on a schedule | `src/core/renderer.ts`, `src/core/governor.ts` |
| Post | Desktop city: bloom + colour grade. Street slice: GTAO + bloom. Phones: no post | `src/environment/look.ts`, `src/street/post.ts` |
| City surfaces | Poly Haven CC0 photo detail textures multiplied over base colour, real-size tiling | `src/world/surfaces.ts` |
| Street slice | Poly Haven PBR sets (diffuse, normal, ARM) at 512 px | `public/assets/street/tex/` |
| Characters | Painted base colour + ORM + normal per garment, WebP inside meshopt GLB | `tools/characters/duo.py`, `tools/characters/compress.sh` |

So the foundations the sources call most important (PBR materials, HDR environment light, a filmic tone mapper)
are already in place. The gains now come from **light detail** (ambient occlusion, contact shadows, baked light),
**surface detail** (normal and roughness variation, decals, breaking up tiling) and **texture memory** (so phones can
afford more detail).

## 2. What makes real-time graphics look better

### 2.1 Light first, then materials

- **HDR environment light matters most for PBR.** Several three.js guides rank the HDR environment map as the
  single biggest factor in a PBR scene, because it supplies reflections and indirect light
  ([slicker.me](https://slicker.me/three_js/lighting_pbr.htm),
  [discoverthreejs](https://github.com/looeee/discoverthreejs-site/blob/main/markdown/en/book/first-steps/physically-based-rendering.md)).
  ABADDON already does this. The refinement: one environment for the whole city reflects the same sky everywhere.
  A street canyon should reflect buildings, not open sky. Options: a second, darker "street-level" environment
  blended in by height, or `LightProbe` spherical-harmonic ambient per district
  ([threejs lighting skill notes](https://skills.sh/openaec-foundation/three.js-claude-skill-package/threejs-impl-lighting)).
- **Ambient occlusion grounds objects.** Without it, objects look pasted on. GTAO is the AO in the official three.js
  examples ([webgpu_postprocessing_ao](https://threejs.org/examples/webgpu_postprocessing_ao)). ABADDON runs
  `GTAOPass` in the street slice but not in the main city. On phones, screen-space AO is too expensive, so the
  cheap substitute is **baked AO**: in vertex colours for buildings, in the ORM texture's red channel for
  characters and props.
- **Baked lighting for static things.** Light maps precompute indirect light for geometry that never moves
  ([threejs lighting skill notes](https://skills.sh/openaec-foundation/three.js-claude-skill-package/threejs-impl-lighting)).
  ABADDON's slice already bakes shop-light pools (`lightpool.ts`). The same idea scales to the city: bake a soft
  "street-canyon darkening" and window-glow into facade vertex colours at build time, at no runtime cost.
- **Contact shadows under characters.** A single sun shadow map at 1024 px over a large area gives soft, blurry
  feet. A small blurred blob or a projected contact-shadow decal under each character is a standard cheap fix and
  works on phones.
- **Tone mapping.** AgX is deliberately less saturated than ACES Filmic, and the three.js maintainers advise that
  swapping tone mappers on a scene lit for another one will not improve it by itself
  ([three.js forum](https://discourse.threejs.org/t/is-agx-tonemapping-implemented-correctly/60609),
  [Tone Mapping Overview](https://discourse.threejs.org/t/tone-mapping-overview/75204)). Khronos PBR Neutral is the
  option for "true colour" product-style rendering
  ([gamedev.net](https://gamedev.net/news/khronos-pbr-neutral-tone-mapper-released-for-true-to-life-color-rendering-of-3d-objects-r2733)).
  **Recommendation: keep AgX** (it is locked by the style guide) and fix saturation in the grade pass, not by
  changing the tone mapper.
- **Colour management checks.** Base-colour textures must be sRGB; normal, ORM, height and detail textures must be
  non-colour (linear) ([three.js forum](https://discourse.threejs.org/t/washed-out-colors-with-acesfilmic-despite-convertsrgbtolinear-and-srgbencoding/14080)).
  ABADDON does this correctly in `surfaces.ts` (`NoColorSpace` for the detail ratio). Any new loader should be
  checked the same way.

### 2.2 Post-processing: worth it, but budgeted

The sources agree that post-processing helps and costs performance
([three.js forum](https://discourse.threejs.org/t/post-processing-recommendation-for-pbr/33855)). ABADDON already
switches post off on phones. For desktop, the high-value passes in order are: AO (GTAO), a subtle bloom (already
there), a colour grade (already there), then optionally SMAA or FXAA when rendering below native resolution.
Screen-space reflections are only worth it for the wet-street look, and the slice already uses a planar reflection
for that.

### 2.3 WebGPU: not now

three.js's `WebGPURenderer` has its own node-based post stack, and the classic `EffectComposer` passes are not
supported on it ([three.js manual](https://threejs.org/manual/en/webgpu-postprocessing.html)). A third-party write-up
says r183 renamed the post class to `RenderPipeline`
([Cinevva](https://app.cinevva.com/news/2026-03-18-threejs-r183-render-pipeline); unverified against the official
notes). Moving ABADDON would mean rewriting every `onBeforeCompile` shader patch (`surfaces.ts`, `look.ts`, `wet.ts`,
facade shader) in TSL. That is a large change for uncertain phone gains, so it stays out of scope unless you ask
for it.

## 3. How detailed textures are built

### 3.1 The standard pipeline

The professional pattern is: model high-poly detail, bake it onto a low-poly game mesh, then layer materials and
hand detail on top, then pack and compress for the engine
([Sketchfab procedural texturing](https://sketchfab.com/blogs/community/tutorial-procedural-texturing-workflows-for-3d-artists),
[Gnomon](https://ccs.thegnomonworkshop.com/workshops/creating-props-for-games-vol-2),
[Creative Bloq](https://creativebloq.com/3d/create-texture-set-games-10-steps-51620492)).

1. **High-poly to low-poly baking.** Sculpt folds, seams, stitches and buckles on a dense copy. Bake normal, AO and
   curvature onto the game mesh. In Blender this is Cycles "Selected to Active", with both meshes aligned and the low
   poly UV-unwrapped first ([Katsbits](https://www.katsbits.com/codex/bake-normal-maps),
   [Blender Artists, 4.5](https://blenderartists.org/t/normal-baking-in-blender-4-5-high-poly-to-low-poly-workflow/1604801),
   [Blender Studio](https://studio.blender.org/training/realistic-human-research/chapter/baking-and-exporting)).
   A normal map cannot change the silhouette, and intersecting high-poly parts cause bake errors, so watch those
   ([Packt](https://subscription.packtpub.com/book/game-development/9781803233567/4/ch04lvl1sec22/baking-the-normal-map)).
2. **Mask maps from the bakes.** Curvature finds edges (wear, lighter fabric on seams). AO finds crevices (dirt,
   darker folds). These masks drive the material layers. This is what makes a texture look "detailed" rather than
   flat.
3. **Material layers.** Each material is built once (procedural or photo-sourced), then mixed through the masks:
   base fabric, then a seam layer, then dirt, then print or logo decals.
4. **Metal/roughness PBR.** Metalness is the industry-standard workflow and is cheaper than specular
   ([Gnomon](https://ccs.thegnomonworkshop.com/workshops/creating-props-for-games-vol-2)). It is also what glTF
   uses. Base colour must contain no baked lighting; light and shadow come from AO and the engine.
5. **Packing.** glTF's ORM: red = AO, green = roughness, blue = metal. ABADDON already exports this.

### 3.2 Environment texturing at city scale

A city cannot give every wall its own unique texture. The techniques that scale:

- **Tiling materials at a consistent texel density.** Pick a pixels-per-metre target and keep it across assets.
  Crytek aimed for about 512 texels per metre on most assets
  ([CRYENGINE docs](https://cryengine.com/docs/static/engines/cryengine-5/categories/23756816/pages/52199429)).
  Density can drop for things the player never gets close to, aiming at roughly one texel per screen pixel
  ([Polycount](https://polycount.com/discussion/comment/2755312)).
- **Trim sheets.** One texture holds strips of cornice, window frame, sill, metal edge and so on. Many meshes map
  their UVs onto those strips, so one texture serves a whole street
  ([Medium: trim kits](https://medium.com/gametextures/unique-uvs-be-damned-make-art-quickly-with-trim-kits-full-tutorial-assets-included-2870dab5c56a),
  [Medium: trim sheet breakdown](https://medium.com/@legacykraft/trim-sheet-detailed-breakdown-bd35c78d16c3),
  [FlippedNormals](https://flippednormals.com/product/trim-sheets-for-game-artists-3292)). This fits ABADDON's
  generated facades well: the facade generator can emit UVs into trim strips instead of solid colours.
- **Breaking up tiling.** Repetition is the biggest giveaway. The fixes are vertex-colour variation, decals and
  layered shaders ([Polycount](https://polycount.com/discussion/comment/2755333)). Concretely for ABADDON:
  - a large, low-frequency "macro" noise that varies colour and roughness every 20–50 m;
  - per-building tint (already done);
  - grime gradients at the base of walls and under sills;
  - rotation or offset of the tile per building.
- **Decals.** Graffiti, posters, puddles, stains, cracks and manhole covers are drawn as small textured quads (or
  three's `DecalGeometry`) on top of the tiling surface. Atlas them into one texture so one draw covers many decals
  ([Skillshare decals course](https://www.skillshare.com/en/classes/creating-custom-decals-for-video-games/1600101443)).

### 3.3 Free tools that fit the rule "no paid services"

| Tool | Use | Licence (per source) |
|---|---|---|
| Blender (already in the pipeline, headless) | Modelling, sculpting, baking normal/AO/curvature, scripted texture painting | GPL |
| Material Maker | Node-based procedural materials (Substance Designer-like) | MIT ([LinuxLinks](https://www.linuxlinks.com/material-maker-procedural-texture-authoring-3d-painting-tool/), [Blender Artists](https://blenderartists.org/t/material-maker-hits-1-0-solid-open-source-alternative-to-substance-designer/1392820)) |
| ArmorPaint | Painting PBR layers on a 3D model (Substance Painter-like) | zlib source ([CG Channel](https://www.cgchannel.com/2020/01/check-out-open-source-3d-painting-tool-armorpaint)). Check whether ready-made binaries are free before relying on it; building from source is free. |
| Poly Haven, ambientCG | CC0 photo-scanned PBR sets and HDRIs (both reachable from this environment) | CC0 |
| gltf-transform (already used) | Packing, resizing, WebP, KTX2 | MIT |

Material Maker and ArmorPaint are desktop GUI apps. In this cloud session the practical route is what ABADDON already
does: **Blender scripted from Python**, with Poly Haven and ambientCG as source materials. You could use Material
Maker or ArmorPaint on your own computer and hand me the exported maps.

## 4. Texture memory: the key to more detail on phones

A JPEG, PNG or WebP is small to download but is decoded to uncompressed RGBA in GPU memory. A 2048 × 2048 texture
then costs about 16 MB of VRAM, plus about a third more for mipmaps. KTX2 with Basis Universal stays compressed on the
GPU. Sources quote roughly **4–8× less GPU memory** than JPEG, PNG or WebP
([three.js forum](https://discourse.threejs.org/t/compressed-textures-using-more-memory-than-uncompressed-textures/30077),
[Don McCurdy](https://www.donmccurdy.com/2024/02/11/web-texture-formats/)).

There are two Basis encodings:

| Encoding | Quality | Size | Suits |
|---|---|---|---|
| ETC1S | Lower | Small | Base colour |
| UASTC | Higher | Larger | Normal maps |

Caveats from the same sources:

- Transcoding can be slow on some phones.
- Many simultaneous loaders have crashed on some devices ([Quest 2 thread](https://discourse.threejs.org/t/loading-multiple-ktx2-files-causes-random-crash-quest2-oculus-browser-not-on-firefox/28559)).
- `KTX2Loader` needs `setTranscoderPath` and `detectSupport(renderer)` ([three.js docs](https://threejs.org/docs/pages/KTX2Loader.html)).

Why this matters for ABADDON: phones have already lost the WebGL context from running out of graphics memory (the
`webglcontextlost` handler in `renderer.ts`). Detailed textures are what use that memory. Switching the duo
characters' 2048 skin and the 1024 garment sets from WebP to KTX2 is the change most likely to let phones afford
more detail. This has not been measured yet. It needs a before/after GPU-memory test on a real phone, not
SwiftShader.

## 5. Recommended plan for ABADDON (ordered by value ÷ risk)

Each step is self-contained, keeps the existing visuals as the fallback, and would be verified with screenshots
before and after at the same framing.

| # | Step | Phones | Desktop | Main files |
|---|---|---|---|---|
| T1 | **KTX2 textures** for characters and street sets (ETC1S colour, UASTC normals), `KTX2Loader` with a WebP fallback | yes | yes | `compress.sh`, `humans.ts`, `street/materials.ts` |
| T2 | **Baked AO and curvature** for the duo garments in Blender, multiplied into ORM red and used as a wear mask in base colour | yes | yes | `duo.py` |
| T3 | **Sculpted cloth detail baked to normal maps** (jacket folds, seams, stitching, hood edge), high-poly made by subdividing and displacing the existing garment | yes | yes | `duo.py`, `outfits.py` |
| T4 | **Contact shadows** under characters (blurred decal) | yes | yes | `humans.ts` |
| T5 | **Macro variation and grime** in the city surface shader (noise-driven colour/roughness, darker wall bases) | yes | yes | `surfaces.ts`, facade shader |
| T6 | **Decal atlas** for NYC street detail (posters, graffiti tags in ABADDON style, stains, puddles, cracks), CC0 or self-made | yes | yes | new `world/decals.ts` |
| T7 | **Trim sheet** for generated facades (cornice, sill, frame, fire escape metal) | yes | yes | facade generator |
| T8 | **GTAO in the main city** on desktop only, reusing the slice's pass | no | yes | `look.ts` |
| T9 | **Street-level environment / light probes** so canyons stop reflecting open sky | yes | yes | `look.ts` |

Suggested texel-density targets (a starting point to agree on, not a standard):

| Asset class | Target |
|---|---|
| Player characters | about 1024 px/m (the duo's 2048 skin over a 1.75 m body is already close) |
| Near props and storefronts | 512 px/m |
| Facades | 256 px/m |
| Distant buildings | facade shader only |

## 6. Sources

- [slicker.me: Lighting and PBR explained](https://slicker.me/three_js/lighting_pbr.htm)
- [discoverthreejs: physically based rendering](https://github.com/looeee/discoverthreejs-site/blob/main/markdown/en/book/first-steps/physically-based-rendering.md)
- [three.js forum: post-processing recommendation for PBR](https://discourse.threejs.org/t/post-processing-recommendation-for-pbr/33855)
- [three.js forum: realistic ambience in architectural scenes](https://discourse.threejs.org/t/achieving-realistic-ambience-in-architectural-three-js-scenes/89753)
- [three.js forum: improving rendering realism](https://discourse.threejs.org/t/i-want-to-improve-the-rendering-improve-the-realism-of-the-rendering-good-lighting-and-shadow-reflections-can-someone-share-some-tips-and-advice/85240)
- [three.js forum: best approach to HDR IBL](https://discourse.threejs.org/t/best-approach-hdr-image-based-lighting-in-three-js/9429/2)
- [Three.js Journey: realistic render](https://threejs-journey.com/lessons/realistic-render)
- [three.js lighting skill notes](https://skills.sh/openaec-foundation/three.js-claude-skill-package/threejs-impl-lighting)
- [three.js manual: WebGPU post-processing](https://threejs.org/manual/en/webgpu-postprocessing.html)
- [three.js example: GTAO](https://threejs.org/examples/webgpu_postprocessing_ao)
- [Cinevva: three.js r183 render pipeline](https://app.cinevva.com/news/2026-03-18-threejs-r183-render-pipeline)
- [three.js releases](https://www.github.com/mrdoob/three.js/releases)
- [three.js forum: is AgX implemented correctly](https://discourse.threejs.org/t/is-agx-tonemapping-implemented-correctly/60609)
- [three.js forum: Tone Mapping Overview](https://discourse.threejs.org/t/tone-mapping-overview/75204)
- [three.js forum: washed-out colours with ACES](https://discourse.threejs.org/t/washed-out-colors-with-acesfilmic-despite-convertsrgbtolinear-and-srgbencoding/14080)
- [gamedev.net: Khronos PBR Neutral](https://gamedev.net/news/khronos-pbr-neutral-tone-mapper-released-for-true-to-life-color-rendering-of-3d-objects-r2733)
- [three.js PR #27413](https://github.com/mrdoob/three.js/pull/27413)
- [Sketchfab: procedural texturing workflows](https://sketchfab.com/blogs/community/tutorial-procedural-texturing-workflows-for-3d-artists)
- [Creative Bloq: texture set in 10 steps](https://creativebloq.com/3d/create-texture-set-games-10-steps-51620492)
- [Gnomon: creating props for games vol 2](https://ccs.thegnomonworkshop.com/workshops/creating-props-for-games-vol-2)
- [Medium: trim kits](https://medium.com/gametextures/unique-uvs-be-damned-make-art-quickly-with-trim-kits-full-tutorial-assets-included-2870dab5c56a)
- [Medium: trim sheet breakdown](https://medium.com/@legacykraft/trim-sheet-detailed-breakdown-bd35c78d16c3)
- [FlippedNormals: trim sheets](https://flippednormals.com/product/trim-sheets-for-game-artists-3292)
- [Udemy: advanced trim sheets](https://www.udemy.com/course/creating-advanced-trim-sheet-textures-for-games/)
- [Skillshare: custom decals](https://www.skillshare.com/en/classes/creating-custom-decals-for-video-games/1600101443)
- [Polycount: trim layout discussion](https://polycount.com/discussion/comment/2707057)
- [Katsbits: bake normal maps](https://www.katsbits.com/codex/bake-normal-maps)
- [Blender Artists: normal baking in 4.5](https://blenderartists.org/t/normal-baking-in-blender-4-5-high-poly-to-low-poly-workflow/1604801)
- [Blender Studio: game asset creation](https://studio.blender.org/training/game-asset-creation/56041551044a2a00d0d7e092)
- [Blender Studio: realistic human, baking and exporting](https://studio.blender.org/training/realistic-human-research/chapter/baking-and-exporting)
- [Packt: baking the normal map](https://subscription.packtpub.com/book/game-development/9781803233567/4/ch04lvl1sec22/baking-the-normal-map)
- [Intel: retopologizing game assets in Blender (PDF)](https://www.intel.com/content/dam/develop/external/us/en/documents/retopologizing-vr-and-game-assets-using-blender.pdf)
- [CRYENGINE: texels per metre](https://cryengine.com/docs/static/engines/cryengine-5/categories/23756816/pages/52199429)
- [Polycount: texel density by view distance](https://polycount.com/discussion/comment/2755312)
- [Polycount: tiling and density](https://polycount.com/discussion/comment/2755333)
- [gamedev.net: prototyping textures](https://ehe.gamedev.net/forums/topic/684203-prototyping-textures)
- [Unreal forum: texel density for FPS](https://forums.unrealengine.com/t/texel-density-standards-for-aaa-first-person-shooter-games/1646118)
- [Foundry Modo: texel density](https://learn.foundry.com/modo/content/help/pages/uving/texel_density.html)
- [Don McCurdy: choosing texture formats for WebGL and WebGPU](https://www.donmccurdy.com/2024/02/11/web-texture-formats/)
- [three.js docs: KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html)
- [three.js forum: compressed textures and memory](https://discourse.threejs.org/t/compressed-textures-using-more-memory-than-uncompressed-textures/30077)
- [three.js forum: compressed texture workflow](https://discourse.threejs.org/t/compressed-texture-workflow-gltf-basis/10039)
- [three.js forum: KTX2 crash on Quest 2](https://discourse.threejs.org/t/loading-multiple-ktx2-files-causes-random-crash-quest2-oculus-browser-not-on-firefox/28559)
- [three.js forum: how to create KTX2](https://discourse.threejs.org/t/how-to-create-ktx2-correctly/40963)
- [salivity: KTX2 and VRAM](https://salivity.github.io/three.js/article/how-ktx2loader-and-basis-universal-reduce-vram-in-three-js)
- [LinuxLinks: Material Maker](https://www.linuxlinks.com/material-maker-procedural-texture-authoring-3d-painting-tool/)
- [Blender Artists: Material Maker 1.0](https://blenderartists.org/t/material-maker-hits-1-0-solid-open-source-alternative-to-substance-designer/1392820)
- [CG Channel: ArmorPaint](https://www.cgchannel.com/2020/01/check-out-open-source-3d-painting-tool-armorpaint)
- [CG Channel: Material Maker 3D painting](https://www.cgchannel.com/2021/07/free-material-authoring-tool-material-maker-now-does-3d-painting/)
- [StraySpark: Substance Painter alternatives 2026](https://www.strayspark.studio/blog/substance-painter-alternatives-blender-2026)
- [LinuxLinks: free material authoring tools](https://www.linuxlinks.com/best-free-open-source-material-texture-authoring-tools/)
