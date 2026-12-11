# 6. Character production specification: the street pair

Reference: `reference/concepts/abaddon-characters-turnaround.webp` (AI render, front view of both). Built by
`tools/characters/build_humans.py` and `outfits.py` (`build_street_outfits`). Output:
`public/assets/characters/street_male.glb` and `street_female.glb`. The looks are `streetLook(false|true)` in
`src/characters/skins.ts`. Rebuild both in about 9 s:

```bash
python -I tools/characters/build_humans.py --only street_male,street_female
```

(`python` is a Python with the `bpy` 5.3.1 package installed.)

Preview: `tools/characters/skins.html?mode=street&view=front|back|close&clip=walk`. In play: `street.html` (Tab
switches between the two).

## 6.1 Bodies

| | Male (`street_male`) | Female (`street_female`) |
|---|---|---|
| Base | MakeHuman 1.1 base mesh (CC0), macro targets | same |
| Gender / age / muscle / weight | 1.0 / 0.45 / 0.62 / 0.42 | 0.0 / 0.44 / 0.52 / 0.36 |
| Ethnic mix (African / Asian / Caucasian) | 0.90 / 0.03 / 0.07 | 0.90 / 0.03 / 0.07 |
| Height (measured in the GLB, soles to crown) | 1.81 m | 1.66 m |
| Skin | MakeHuman `young_african_male` diffuse (CC0), 1024 px JPEG | `young_african_female` diffuse (CC0), 1024 px JPEG |
| Eyes, brows, lashes | `brown_eye`, `eyebrow001`, `eyelashes01` | `brown_eye`, `eyebrow006`, `eyelashes02` |
| Body triangles | 27,036 | 27,036 |

## 6.2 Garments (all original geometry from `outfits.py`; no third-party marks)

| Piece | Male | Female | How it is made |
|---|---|---|---|
| Top | White crew-neck tee with an ABADDON chevron print | Black crop top with a chevron print, bare midriff | Shell 6 mm off the body; the print is geometry, so its edges stay sharp |
| Jacket | Black hooded zip jacket, open, white sleeve bands, drawstrings | Black cropped jacket, open, white upper sleeves, purple trim and zip, hood | Shell 2.1 cm plus folds. The front gap is cut open, panels and bands end on exact cut planes. Hood and collar are rigid parts |
| Trousers | Black cargo joggers, white side stripe, cargo pockets, rib cuffs | Black cargo joggers, purple stripes, pockets, belt with a silver buckle | Shell 2.6 cm at the thigh, tapering to a 1.2 cm cuff with bunching; the stripes are cut along the leg's axis |
| Shoes | High-top sneakers, white and black, original chevron side mark | High-tops, purple and white, original chevron side mark | Shell plus a rigid sole; the side mark is geometry |
| Gloves | Black fingerless gloves with a wrist strap | same, with purple accents | Shell 4 mm, palm bones |
| Back | Black backpack with a chevron, straps | — | Rigid parts on the spine |
| Hair | Short twists on top, faded sides (shell, 832 triangles) | Cornrowed scalp, 18 braids in a high ponytail, purple tie, silver hoop earrings (12,070 triangles) | Shells and Catmull-Rom tubes, bound to the head |
| Outfit triangles | 39,645 | 34,855 | |

Total per character, including brows and lashes: about 68,000 triangles (male) and 74,000 (female). They use one
palette material plus the skin, eye, brow and lash textures. The GLBs are 3.7 MB (male) and 3.9 MB (female),
uncompressed.

## 6.3 Materials

One palette shader (`src/characters/humans.ts`) colours a whole character by material role (`SUIT`, `ARMOR`,
`ACCENT`, `TRIM`, `CLOTH`, `CLOTH2`, `LEATHER`, `HAIR`, `DARK`, `SKIN`), with roughness and metalness per role.
`streetLook` sets the colours in `05-style-guide.md` §5.4. Garments are non-metallic fabric (roughness 0.78–0.88),
the sneaker leather is 0.5, and only buckles, zips and earrings are metal. Skin under the clothes is hidden by cover
bits (at most 31 covering pieces per base), so it never shows through.

## 6.4 Rig and animation

- Skeleton: the MPFB2 `cmu_mb` rig (33 joints, including two helper joints, `Cape` and `Emblem`). The hands have one
  bone for the four fingers and one for the thumb. There are no individual finger bones and no facial joints.
- Clips (CMU motion capture, retargeted at build time): `idle`, `walk`, `run`, `jump`, `guard`, `punch`, `punch_l`,
  `kick`. The slice uses idle, walk and run. The game also uses the combat clips.
- In the slice, the player not being controlled follows the other one (`companionUpdate`), and the pedestrians step
  around both.

## 6.5 Acceptance checks (run for every change)

1. Front, back and close-up views in `skins.html` for both, in idle, walk and run: no skin poking through, no floating
   garments, no stair-stepped edges.
2. Both characters in `street.html`, through the follow camera, at the default framing and at the "pair" framing
   (`docs/visual/img/slice-pair.jpg`).
3. The game still runs: `node scripts/screenshots.mjs` completes its tour with no page errors (the street pair is not
   loaded by the game by default, so the game's characters are unchanged).

## 6.6 Gaps to the turnaround (honest list)

| Turnaround | Now | To close it |
|---|---|---|
| Painterly-real skin with soft subsurface light | Photographed CC0 skin on a standard PBR shader | A skin shader with subsurface approximation and a normal map with pores |
| Fabric with wrinkles, seams and stitching | Smooth shells with gentle noise folds | Sculpted wrinkle normal maps per garment, baked in Blender (planned, `02-tools.md`) |
| Soft hair with individual twists and braids | Male: a low-poly shell; female: rigid tube braids | Hair cards with alpha (both); spring-bone motion for the ponytail |
| Face likeness and expression | MakeHuman base face, no expressions | Face sculpt targets plus a facial rig (blend shapes) |
| Hands holding natural poses | Fingers move as one block | A finger-bone rig and hand poses |
| Swoosh-style sneakers | Original chevron sneakers | Deliberately not copied (trademark) |
