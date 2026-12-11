# 3. Skill installation report

## 3.1 What was asked

The owner asked for `npx skills add gamedev-skills/awesome-gamedev-agent-skills --skill create-game-assets -a claude-code`
and for any other skill that helps reach the concept visuals, verified before use ("Verify each skill's source,
contents, compatibility and installation requirements. Do not install untrusted packages blindly.").

## 3.2 What was done

| | |
|---|---|
| Source | github.com/gamedev-skills/awesome-gamedev-agent-skills |
| Commit | `38c4a0267b7fc7e454a53186992ba30d209f04ac` (pinned; later changes upstream are not picked up) |
| Licence | Apache-2.0. The licence and the NOTICE are kept in `.claude/skills/_third-party/` |
| Method | The repository was cloned, every file of the chosen skills was read, then the files were copied into `.claude/skills/` and hashed with SHA-256 |
| Not run | `npx skills add …`. That command downloads and runs the current `skills` npm package, whose code was not reviewed, and it fetches the skill at whatever commit is current. Copying the reviewed files at a pinned commit installs the same thing (Claude Code loads skills from `.claude/skills/<name>/SKILL.md`) and runs no unreviewed code |
| Compatibility | Each skill is a `SKILL.md` with `name` and `description` front matter plus Markdown references, which is the format Claude Code reads. None needs a network service, API key or install step |
| Re-verified | December 11, 2026: all 24 files match the hashes below (`sha256sum -c`: 24 OK, 0 failed) |

## 3.3 Skills installed and why

| Skill | Why it is here | Files |
|---|---|---|
| `create-game-assets` | Requested by the owner. Art-direction brief, an asset manifest with provenance fields, raster/3D pipeline checklists, two small Pillow scripts | 9 |
| `threejs-scene-setup` | Renderer, colour management and scene-graph checklist for three.js | 2 |
| `threejs-materials-lighting` | PBR material and light reference for three.js | 2 |
| `threejs-gltf-loading` | glTF loading, skinning and animation-mixer checklist (our characters are GLB) | 2 |
| `shader-programming` | GLSL effect patterns (the wet ground, facades and grade are custom shaders) | 2 |
| `camera-systems` | Follow-camera framing (the slice is judged through the follow camera) | 2 |
| `performance-optimization` | Profiling and budgets (draw calls are the slice's main cost) | 2 |
| `level-design` | Pacing and flow for laying out a playable street | 2 |
| `abaddon-visual-production` | **Our own skill**, written for this project (not third-party). The authority for anything seen in the game | 10 |

The collection's skills for other engines (Godot, Unity, Unreal, Phaser and others) were not copied. They do not
apply to a three.js game.

## 3.4 Review findings

- **Scripts.** `create-game-assets/scripts/asset_report.py` and `build_preview_sheet.py` import only the standard
  library and Pillow (`requirements.txt`: `Pillow>=10,<14`). They open only the image paths given on the command line.
  They make no network calls, spawn no processes and do not write outside the given output path. No other skill has
  code.
- **Instructions.** No skill tells the agent to fetch remote content, install packages, run shell commands outside the
  project, change settings or disable checks. The URLs in them are citations of engine documentation (Khronos,
  three.js, Godot, Unity, Unreal). Nothing in them conflicts with the owner's rules. Where `create-game-assets` suggests
  AI image generation, our own skill's rule wins: no generated image is presented as a real asset, and provenance is
  recorded.
- **Licence.** Apache-2.0 allows copying with the licence and the NOTICE, which are kept. The NOTICE says the skills
  are original works written from primary documentation.
- **Accuracy.** The three.js skills match three.js 0.187 for the APIs we use (`ColorManagement`, `outputColorSpace`,
  `GLTFLoader`, `AnimationMixer`, `EffectComposer`).

## 3.5 Used in this project

- `create-game-assets/scripts/asset_report.py` was run on the 35 slice textures (`public/assets/street/tex/`): all
  pass. The diffuse and normal maps are 1024 px (22 files) and the ARM and height maps are 512 px (13 files). The
  `--expect-size 1024x1024` check fails on the 512 px maps, which is intended: those maps are kept smaller on purpose.
- The provenance fields of its asset manifest (source, author, licence, URL) match what `public/assets/street/assets.json`
  and `DATA_SOURCES.md` record.
- The performance and camera skills shaped `references/performance.md` and the follow-camera checks in
  `references/asset-qa.md` of our own skill.

## 3.6 File hashes (SHA-256)

```
d4eae82aeda34969ba1465db9da2bc412eae4e3161418bde7a439fac3c049dae  .claude/skills/camera-systems/references/follow-and-framing.md
21c572deed67fcffd6aadd32a9caf00725b2b6890f9b014b6bbcc4686d4820b7  .claude/skills/camera-systems/SKILL.md
ee6ed7c373e15ffeb8e6b275618482f028279a8146f01b6cfe6a8411cb8a3db4  .claude/skills/create-game-assets/references/three-d-pipeline.md
202f7bdd639eb4c8de8cd32a4cde1e65446afda4cc78e6dae48087aec8a8d5e3  .claude/skills/create-game-assets/references/raster-pipeline.md
19b2ccb827eae0c6c4cd3648ab7febb82e44706bef8515f2e8912de23dec0a5c  .claude/skills/create-game-assets/references/art-direction.md
098d3cf915cd66e8ff0ad3a639964167edf2280f9e23efbae3ea6242d5bea3db  .claude/skills/create-game-assets/references/provenance.md
6d5dc4f9f5fcb24300bab9ce7dbd56d5c948ba41da3cca2d3b3d235fee5fb72c  .claude/skills/create-game-assets/assets/art-direction-brief.md
6cce05638c11b80eb5c8f776cf187f479a2579f1a1729b0970b1cc8e5fab4c8e  .claude/skills/create-game-assets/assets/asset-manifest.json
64149a73a3fc1fad29d41b986b24a10943ac96f78b39aa7818faa7a526511606  .claude/skills/create-game-assets/SKILL.md
4f8821472b7e32c8ca6dc89c02bf79074efb77cfcc115a9b7234f78298ea8f71  .claude/skills/create-game-assets/scripts/asset_report.py
bbced595a25debee9232fbb784d35ee4f04967d3dbc528e8c3073d3e9adbe2ca  .claude/skills/create-game-assets/scripts/requirements.txt
471667e8253898872c7f2b6e2e67c85c3564f482e769cebf88c0dafe9e169cd4  .claude/skills/create-game-assets/scripts/build_preview_sheet.py
5f3aa345ac8c165530598e540dcfa89cb9b8cdfe3c0622dc548c336cce71347c  .claude/skills/level-design/references/pacing-and-flow.md
aa5d7a8f97987e12b7127460735da9ec73141452068c15801965057006ba8bec  .claude/skills/level-design/SKILL.md
f6c42e319f8a36abc9d221bc797b75d62eca22269b075bed238413bcd1740b39  .claude/skills/performance-optimization/references/profiling-and-budgets.md
09d4aecbc31544e8327bc88c66661bd6cf5e9947b7e1f286a9200fb367004bf9  .claude/skills/performance-optimization/SKILL.md
fd09ebb75d6f740665aea14cdc8a3ad22fc12e77adf4d3259d3ece38391a94d5  .claude/skills/shader-programming/references/effects.md
6030cc5f4abbded4c45b5004509228ec7d16dba1dc8e949c8d8680e0d14962ff  .claude/skills/shader-programming/SKILL.md
35b5a8b035d296eec02901aaf0f6324b556e86e7f7df684d933081e52d5cd66c  .claude/skills/threejs-gltf-loading/references/loaders-and-animation.md
53cde522165a263cfc397ddcc5c033099b7130b119f985c6c8c67a632774e1fb  .claude/skills/threejs-gltf-loading/SKILL.md
5f4f34d5955372f0330a64fcff5f365fa247e3d9c22f1061e0b90e0e2424a455  .claude/skills/threejs-materials-lighting/references/materials-lights-table.md
1384f42a7b05571e2c6f22f98fe82084b3021f1900d01144ed01da86aa9aca01  .claude/skills/threejs-materials-lighting/SKILL.md
5fe5c2d797d3cb221c46adc811c13e47a5fd814544d25eac89dc1e0b9f59e85f  .claude/skills/threejs-scene-setup/references/scene-graph.md
9ad1167784df0a99a779169be55fef8614801ee2fcacc80e4219324d510ad99c  .claude/skills/threejs-scene-setup/SKILL.md
```
