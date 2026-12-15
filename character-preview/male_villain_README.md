# Male villain — work in progress

This is a separate early study based on the male figure in the supplied character sheet. It is **not** installed in the game and is not an approved final likeness.

- `male_villain_working.glb` is the rigged, uncompressed working build. It retains the 16 generated clips and the game's body-cover attributes and rig metadata; those clips still need animation and gameplay review.
- `male_villain_study.png` and `male_villain_face.png` are studio renders of the working mesh, posed for inspection. The studio pose is not the animation in the GLB.
- The face, hair, jacket, shoes and stance are still approximate. In particular the face/eye materials, fabric shapes, hands, footwear and full movement need further artist-level work and device testing.

To regenerate the working study without replacing any game asset, set `ABADDON_MALE_STUDY=1`, `ABADDON_CHARACTER_OUT` and `ABADDON_DUO_TEX` to temporary folders, and `ABADDON_SKIP_BLEND=1`, then run `tools/characters/build_humans.py --only duo_male` under Blender's Python (`bpy`). Copy the resulting `duo_male.glb` to `male_villain_working.glb`; `tools/preview-male-villain.py` renders the studio view. This study is not the same file as `public/assets/characters/duo_male.glb`.
