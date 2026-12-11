# Animation standards

## Source and pipeline

- Motion capture from the CMU Graphics Lab database (BVH conversion), retargeted in Blender onto each body's
  skeleton by `build_humans.py` (rotation transfer in world space, hips scaled by leg length, in-place loops found
  automatically, actions exported per clip).
- Clips: `idle` (40_10, waiting for a bus), `walk` (08_01), `run` (09_01), `guard` (14_01), `punch` and `punch_l`
  (13_17, mirrored), `kick` (10_01), `jump` (16_01). Clip ground speeds are stored in each GLB's metadata
  (`clipSpeed`) so playback matches movement speed and feet do not slide.
- The game blends clips with `pose()` in `src/characters/humans.ts`; the slice uses the same function.

## Rules

- Walk 1.75 m/s, run 5.2 m/s for the players (`src/street/player.ts`); pedestrians 1.1–1.5 m/s. Playback rate
  follows the actual speed.
- Every clip must work with every outfit piece: check the run and jump clips for clothing stretch and poke-through
  (see `clothing-skins.md`).
- Rigid accessories are bound to the bone they move with (pocket → thigh, backpack → spine, braids → head then neck
  then spine), never left unskinned.

## Gaps

No interaction clips (doors, phone, sitting, leaning), no turn-in-place, no foot IK on slopes or curbs, no facial
animation, no cloth or hair simulation (braids follow bones rigidly). These are the next animation tasks once the
slice is approved.
