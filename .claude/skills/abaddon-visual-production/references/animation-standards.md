# Animation standards — ABADDON visual reference

All human motion is retargeted CMU motion capture (see `docs/CHARACTERS.md` for the bake
pipeline). Clips live inside the character GLBs; runtime blending is `src/characters/pose.ts`
and `AnimationMixer`.

## Clip set (frozen for the slice)

| Clip | Source | Speed | Use |
|---|---|---|---|
| idle | 40_10 | 0 | default, subtle sway |
| walk | 08_01 | ≈1.4 m/s | locomotion, loops on pose match |
| run | 09_01 | ≈3.6 m/s | sprint |
| guard | 14_01 | 0 | combat stance |
| punch / punch_l | 13_17 (+mirror) | — | combo J |
| kick | 10_01 | — | K |
| jump | 16_01 | — | Space |

## Rules

1. **Foot speed matches ground speed** via clip playback scaling (`clipSpeed` in glTF extras).
   No foot sliding at walk or run.
2. **Blending**: idle↔walk↔run crossfade 0.2–0.35 s; one-shot actions layered over locomotion
   with masked weight (upper body for punches), returning to locomotion on completion.
3. **Root motion removed** at bake; in-place playback. Turning uses mesh yaw smoothing, not
   baked turns.
4. **Hit reactions** are additive lean overlays (procedural), not new mocap.
5. **Cape and backpack** follow with simple secondary motion (lagged bone), never rigid.
6. **Crowd**: same clips at reduced rate far away; pooled skinned near, instanced figures far
   (`src/crowds/peds.ts`, `src/street/crowd.ts`). Animation budget: no per-ped mixer beyond
   the near pool.

## Future (documented, not yet)

Foot IK on sloped/curbed ground, look-at IK for heads, facial overlays, upper/lower body
split masks for interaction anims.

## Rejection triggers

Foot sliding; visible pop between locomotion states; T-pose fallbacks in game; arms rigidly
straight in idle; every pedestrian walking in sync.
