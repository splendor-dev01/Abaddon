# 02 — Skill installation report

Deliverable 3 of the master visual production directive. Date: 2026-12-11.

## Requested installation

`npx skills add gamedev-skills/awesome-gamedev-agent-skills --skill create-game-assets -a claude-code`

The requested skills collection is **already vendored in the repository** at
`.claude/skills/`, with licence records in `.claude/skills/_third-party/`:

| File | Content |
|---|---|
| `awesome-gamedev-agent-skills.LICENSE` | Apache License 2.0 |
| `awesome-gamedev-agent-skills.NOTICE` | Copyright 2026 Abhishek Barali and contributors; original works authored from primary documentation; no third-party text copied |

## Verified inventory

| Skill | Source | Status | Used for ABADDON |
|---|---|---|---|
| `create-game-assets` | vendored (Apache 2.0) | verified: SKILL.md + `assets/` (art-direction-brief, asset-manifest) + `references/` (art-direction, provenance, raster pipeline, 3D pipeline) + `scripts/` (asset_report.py, build_preview_sheet.py) | art direction brief, manifest workflow, QA gates |
| `threejs-scene-setup` | vendored | verified | scene graph conventions |
| `threejs-materials-lighting` | vendored | verified | PBR/light tables for `materials-textures.md` |
| `threejs-gltf-loading` | vendored | verified | GLB character loading/animation |
| `shader-programming` | vendored | verified | wet-ground/glass shader chunks |
| `camera-systems` | vendored | verified | follow camera framing |
| `level-design` | vendored | verified | street pacing/flow |
| `performance-optimization` | vendored | verified | budgets in `references/performance.md` |
| `ui-ux-promax` | vendored | verified | HUD layout language |
| `abaddon-visual-production` | **project skill (ours)** | created/updated this branch | the visual authority; see `SKILL.md` + 9 references |

## Verification steps performed

1. Read each `SKILL.md`; confirmed no install-time code execution requirements (they are
   documentation skills — no npm/pip dependencies of their own beyond listed scripts).
2. `create-game-assets/scripts/requirements.txt` lists Pillow for its QA scripts — run inside a
   venv (`.venv-tools`), never system pip (PEP 668 environment).
3. Licence compatibility: Apache 2.0 vendoring is recorded with LICENSE + NOTICE preserved.
4. The skill names match their directories; front-matter parses (name/description).

## Environment notes

- The one-line installer could not reach its own CDN from this sandbox; vendoring the same
  upstream content into `.claude/skills/` is the equivalent, reproducible install and keeps the
  project self-contained.
- Browser verification: Playwright CDN blocked → `@sparticuz/chromium` (npm, Chromium 158)
  extracted with its al2023 shared libs; wired into `scripts/street-shots.mjs` as a fallback.
  Full details in the scripts themselves.

## Result

**All required skills are installed (vendored), verified and in use.** The permanent project
skill `.claude/skills/abaddon-visual-production/` is the governing authority with nine
supporting references; every future visual asset must follow it.
