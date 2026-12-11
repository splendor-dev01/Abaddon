# 06 — Production folder structure

Deliverable 8 of the master visual production directive. This is the canonical layout; new
visual assets go where this document says, with an inventory row in `05-nyc-asset-inventory.md`.

```
Abaddon/
├── index.html                 # game entry (Vite)
├── street.html                # W 125th St vertical slice entry
├── package.json / vite.config.ts / tsconfig.json
├── CLAUDE.md / HANDOFF.md / README.md      # project instructions and vision
├── DATA_SOURCES.md            # data + asset provenance (always current)
├── ABADDON_PRODUCTION.md      # session production log
├── docs/
│   ├── AUDIT.md               # status vs the reconstruction directive
│   ├── RESEARCH.md            # techniques studied
│   ├── CHARACTERS.md          # character pipeline
│   └── visual/                # ← visual production deliverables (this set)
│       ├── 00-technical-audit.md … 07-vertical-slice-plan.md
├── .claude/skills/
│   ├── abaddon-visual-production/        # ← visual authority skill
│   │   ├── SKILL.md
│   │   └── references/                   # 9 supporting references
│   ├── create-game-assets/ …             # vendored third-party skills
│   └── _third-party/                     # LICENSE + NOTICE
├── reference/
│   ├── concepts/              # approved visual targets (source of truth)
│   ├── fault-line-nyc.html    # original prototype (baseline, unchanged)
│   └── vendor/                # r128 for the baseline
├── src/
│   ├── main.ts / styles.css   # game boot + shared styles
│   ├── core/                  # renderer, state, geometry, viewport
│   ├── data/                  # city JSON loader, projection
│   ├── world/                 # land, streets, buildings, streaming, furniture
│   ├── environment/           # sky, day/night, weather (game)
│   ├── street/                # ← vertical-slice modules (see below)
│   ├── characters/            # humans, skins, rig, pose
│   ├── combat/  camera/  crowds/  traffic/  navigation/  globe/
│   ├── ui/                    # HUD, menus, ABADDON panels
│   └── net/                   # multiplayer hook, recruit
│   street/ modules: data · ground · facades · props · signs · materials ·
│   sky · reflect · wet · lightpool · post · rain · traffic · crowd · player
├── public/
│   ├── data/                  # nyc-midtown.json, w125.json (built files)
│   └── assets/
│       ├── characters/        # built GLBs (player, civ, street pair)
│       ├── street/            # slice textures: tex/ (Poly Haven), hdri/, assets.json
│       ├── textures/          # game surface textures
│       └── abaddon/           # UI portraits + storefront reference art
├── scripts/
│   ├── screenshots.mjs        # game tour capture
│   ├── street-shots.mjs       # slice capture (QA loop)
│   └── data/                  # build_nyc.py, fetch_polyhaven.py, fetch_street_assets.py
├── tools/characters/          # build_humans.py, outfits.py, viewer pages
├── assets-src/                # licensed pipeline inputs (MakeHuman, MPFB2, CMU BVH)
└── shots/                     # capture output (git-ignored)
```

## Rules

1. Generated captures stay in `shots/` (ignored). Never commit screenshot dumps.
2. New textures: Poly Haven–style sets under `public/assets/street/tex/` (slice) or
   `public/assets/textures/` (game), with a `DATA_SOURCES.md` row.
3. New character assets: GLBs via `tools/characters/` into `public/assets/characters/`;
   source inputs only in `assets-src/`.
4. Reference images: only approved targets live in `reference/concepts/`.
5. Skills: project skill stays `abaddon-visual-production`; vendored skills never edited —
   override behaviour in the project skill instead.
