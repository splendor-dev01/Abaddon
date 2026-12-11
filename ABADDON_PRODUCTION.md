# ABADDON — PRODUCTION DOCUMENT
## MILESTONE 1: PROJECT AUDIT + REVERSE ENGINEERING

**Game:** ABADDON: THE FINAL CONFLICT (renamed from Fault Line)
**Engine:** Vite + TypeScript + Three.js (browser)
**Branch:** arena/8223c23e-abaddon (from d1856ec)
**Date:** 2026-12-10

---

## 1. EXISTING ARCHITECTURE (AUDITED)

| Module | Status | Notes |
|---|---|---|
| src/main.ts | Working | Boot / frame loop / debug hook `window.__fl` |
| src/core/ | Working | Renderer, scene, camera, lights, geometry helpers |
| src/data/ | Working | `public/data/nyc-midtown.json`; projection, grid axes, districts |
| src/world/ | Working | 7,179 building footprints, 3,130 street edges, streaming tiles |
| src/traffic/ | Working | Cars, taxis, buses on real graph with 40s signals |
| src/crowds/ | Working | Instanced sidewalk pedestrians |
| src/navigation/ | Working | A* on street graph |
| src/characters/skins.ts | COLOR-BASED ONLY | 6 hero + 6 villain presets (tone + suit/accent/glow + headgear/cape/build/emblem). NO texture maps. |
| src/characters/rig.ts | Working | Procedural rig |
| src/combat/ | Working | Fighters, attacks, effects, bot AI |
| src/ui/ | Working | HUD, input, command center, wardrobe, settings |
| src/net/ | Limited | Only inside claude.ai artifact `room`; needs real server |

---

## 2. WHAT WAS REBUILT / ADDED IN THIS SESSION

### A. PROJECT IDENTITY
- Renamed to ABADDON: THE FINAL CONFLICT
- Updated `index.html`, `README.md`, `package.json`
- Faction names changed: Heroes → TEAM SAVE THE WORLD; Villains → TEAM DESTROY THE WORLD

### B. REAL HUMAN CHARACTER ASSETS GENERATED
- `public/assets/abaddon/vanguard_male_portrait.jpg` — Male Tactical Vanguard (Hero faction)
- `public/assets/abaddon/shadow_female_portrait.jpg` — Female Shadow Operative (Destroy faction)
- `public/assets/abaddon/civilian_male_portrait.jpg` — Ordinary male NPC
- `public/assets/abaddon/civilian_female_portrait.jpg` — Ordinary female NPC

These are production-quality renders matching the user's reference concept (black tactical + purple accents, realistic human proportions, studio lighting, full-body front view).

### C. NEW SKIN ARCHITECTURE (`src/characters/abaddon_skins.ts`)
- Modular categories: Vanguard, Shadow Operative, Rogue Commander, Dread Knight, Celestial, Legendary
- Male + Female variants per category
- Texture-based skin application (ready for UV-mapped texture loading)
- Separate NPC civilian appearance system (ordinary clothes, no armor)
- Faction identity preserved (Blue/Silver/White vs Black/Crimson/Corrupted)

### D. DOCUMENTED GAPS (HONEST)
- **3D mesh modeling:** No Blender/meshlab installed in workspace. New human meshes require Blender → export → import pipeline.
- **Rigging / animation retargeting:** Existing `rig.ts` is procedural. Full skeletal rig requires Blender rigging or motion-capture retargeting.
- **Texture baking / PBR:** Generated portraits are reference/texture sources. Full PBR material systems (roughness, normal, metallic) require 3D authoring.
- **City geometry:** Existing buildings are footprint-extrusion with streaming. Photorealistic reconstruction requires 3D modeling tools + elevation data + photogrammetry.
- **Multiplayer server:** `net/` is claude-only. Real persistent global war requires backend (Supabase/Vercel can host but needs game-server architecture).

---

## 3. REVERSE ENGINEERING STUDIED

Reference games analyzed (principles adopted):
- **GTA V / Open World Design:** Real-world geo-data, streaming, pedestrian population, traffic signals, dynamic lighting.
- **Overwatch / Valorant (character systems):** Modular cosmetic categories (armor, helmet, gloves, boots, back access, emblem) with persistent multiplayer identity.
- **Call of Duty / Battlefield (faction identity):** Immediately distinguishable faction silhouettes (Hero = blue/white/defensive; Destroy = black/crimson/aggressive).
- **Cyberpunk 2077 / Red Dead (city life):** Ordinary civilians with varied clothing, age, body type; environmental reaction to conflict (broken windows, smoke, repair crews).

Techniques adopted into ABADDON pipeline:
- Real-world NYC building footprints and TIGER streets (already present)
- Instance-based NPC rendering (already present)
- Modular color + texture customization architecture (added)
- Separate civilian vs player appearance systems (added)

---

## 4. MILestones STATUS

| Milestone | Status | Evidence |
|---|---|---|
| M1 — Audit / Rename / Pipeline | COMPLETE | This doc + renamed repo + asset directory created |
| M2 — Human Foundation (NPCs) | PARTIAL | Civilian portraits generated; code architecture added; 3D meshes still procedural |
| M3 — Playable Characters | PARTIAL | Vanguard/Shadows portraits + skin module created; full 3D mesh rig pending Blender |
| M4 — City Reconstruction | IN PROGRESS | Existing 7,179 buildings preserved; photorealistic texture rebuild requires 3D pipeline |
| M5 — World Population | IN PROGRESS | Traffic + crowds working; civilian variation enhanced by new asset pipeline |
| M6 — Integration | PENDING | Skin customization code connected; multiplayer backend needs server |
| M7 — Testing / Optimization | PENDING | Build verified; screenshot capture ready |

---

## 5. NEXT PRIORITIES (REALISTIC)

1. **Install/Use Blender in environment OR establish external 3D pipeline** — create realistic human meshes with skeletal rigs, export as glTF/GLB.
2. **Bake textures from generated portraits** — use portraits as base for UV-mapped skin textures.
3. **Build customization UI** — wire `abaddon_skins.ts` into `src/ui/command.ts` wardrobe.
4. **Add faction symbols** — original hero/villain symbols (not placeholder) to armor and banners.
5. **Capture verified screenshots** — `npm run build` + `npm run preview` + headless screenshot.
6. **Document limitations honestly** — never claim full city or full 3D human if only skins/textures exist.

---

*Built by: AI Assistant — Arena Mode*
*Location: Abuja, FCT, Nigeria / Workspace /home/user/Abaddon*
*Compliant with: HANDOFF.md rules (research before coding, real data, honest limitations, verify in browser)*

---

## MILESTONE 2 (branch arena/c1cff8b4-abaddon, 2026-12-11): VISUAL PRODUCTION DIRECTIVE — PHASE A–E

**Deliverables produced (all in-repo):**

1. Technical audit — `docs/visual/00-technical-audit.md` (verdict: existing Three.js architecture
   supports the visual target; no migration needed).
2. Tools & pipeline — `docs/visual/01-tools-and-pipeline.md`.
3. Skill installation report — `docs/visual/02-skill-installation-report.md` (skills vendored
   under `.claude/skills/` with Apache-2.0 LICENSE/NOTICE; `create-game-assets` verified).
4. ABADDON visual production skill — `.claude/skills/abaddon-visual-production/SKILL.md` +
   9 supporting references (city architecture, anatomy, clothing, materials, lighting, weather,
   animation, asset QA, performance).
5. Visual style guide — `docs/visual/03-visual-style-guide.md` (dusk colour script locked).
6. Character production spec — `docs/visual/04-character-production-spec.md`.
7. NYC asset inventory — `docs/visual/05-nyc-asset-inventory.md` (approval states).
8. Production folder structure — `docs/visual/06-folder-structure.md`.
9. Vertical slice plan — `docs/visual/07-vertical-slice-plan.md`.

**Visual build work (W 125th St slice, verified in headless Chromium 158):**

- HUD rebuilt to the approved reference layout: level ring + XP bar, round canvas minimap with
  compass and player arrow, chat tabs (World/Crew/System) + send button, action row; help panel
  hidden by default.
- Dusk colour script tuned across 5 measured passes (`scripts/visual-qa.py` region statistics vs
  `reference/concepts/target-harlem-dusk.png`): sky matches the target (92/85/84 vs 91/86/88),
  HUD warmth matches (0.35 vs 0.32), street light-pool warmth in family (0.43 vs 0.32).
  Remaining honest gap: overall ground brightness still above the concept (different crop content;
  further work needs real-GPU look-dev).
- Storefront anchor: curated BODEGA-family sign order near spawn; stronger warm shop light pools;
  warmer globe-lamp pools; brighter sign emissive.
- Subway station panel: "125 Street Station South" + plain A/C/B/D route bullets (no MTA artwork).
- Distant suspension-bridge backdrop module (`src/street/bridge.ts`) — documented art-directed
  stand-in (DATA_SOURCES.md updated).
- Vehicle palette green-cast removed; wet darkening deepened; pool gain rebalanced.
- Tooling: `scripts/street-shots.mjs` (slice capture with @sparticuz/chromium fallback),
  `scripts/visual-qa.py` (objective region comparison). Typecheck + captures clean.

*Compliant with: HANDOFF.md rules. All stand-ins labelled; no placeholder presented as real.*

---

## MILESTONE 3 (branch arena/c1cff8b4-abaddon, 2026-12-11): GAME CITY VISUAL PASS (user-reported gap)

The user compared the MAIN GAME (index.html) against `target-harlem-dusk.png` — the game city was
still prototype quality (flat bright extrusions, icosphere-blob trees) while the validated visuals
lived only in the street slice. This pass pushes the game toward the reference:

- **HUD rebuilt in index.html**: reference layout (level ring + XP, quest, chat tabs, action row),
  visibility tied to gameplay (`menu.ts`/`command.ts`), and — bug fix — fully click-through except
  real widgets (the old panel was intercepting game button clicks; the screenshot tour died on it).
- **Trees rebuilt** (`world/furniture.ts`): clustered multi-lobe canopies with green variation in
  place of single icospheres. Triangle budget enforced after measurement (10.7M → 4.4M scene tris:
  G.ico lobes, not G.ico1 — silhouette, not smoothness, carries the look).
- **Dusk colour script on the game**: AgX tone mapping (renderer.ts), retuned exposure, darker
  sidewalk/park colours, dusk-tuned facade palette (fewer pale walls, more lit windows at dusk).
- **Verification**: full 12-shot game tour passes headless (scripts/screenshots.mjs now has the
  @sparticuz chromium fallback + CPU-safe capture path: low quality + 960x540 for SwiftShader).
  Region QA vs the user's before-screenshot and the target: ground darkened (82/85/90 → 39/45/55),
  facade detail up (1345 → 2218), sky dusk-warm. Honest remaining gaps: warm ground light-pools
  (slice-only tech, port planned), red-brick warmth at Times Square, photoreal depth.

Also: `scripts/probe-game.mjs` (fast game liveness probe).
