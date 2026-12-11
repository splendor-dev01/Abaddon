# ABADDON Visual Production Skill

## Authority
This is the source-of-truth for all ABADDON visual assets.

## Target Reference
- Character concept: `public/assets/abaddon/vanguard_ref_exact.jpg` (male tactical, black/purple, VF logo, realistic proportions) and `shadow_female_portrait.jpg` (female Shadow Operative).
- City scene: `public/assets/abaddon/harlem_street_reference.jpg` (Harlem 125th St, Bodega, dusk, wet asphalt, brick architecture, realistic street lighting).
- In-game UI reference: `Dusk in Harlem_ Subwaybound Adventures.png` (player avatar, quest log "Explore Harlem", chat, minimap, world/crew/system buttons, inventory/skills/map/store/settings).

## Engine / Pipeline (verified)
- Engine: Vite + TypeScript + Three.js (browser)
- Character pipeline: `assets-src/makehuman/` (CC0 body targets + CMU rig) + `public/assets/characters/*.glb` (embedded glTF JSON for browsers without .glb support) + `src/characters/humans.ts` (`loadHumans`).
- Skin customization: `src/characters/abaddon_skins.ts` (modular categories + texture refs) + `src/ui/abaddon_skins_panel.html`.
- Build verified: `npm install` → `npx tsc --noEmit` → `npx vite build` passes.

## What is GUARANTEED in this environment
- Production portrait textures matching reference (generated and saved to `public/assets/abaddon/`).
- Modular skin architecture (code) ready for texture application.
- UI customization panel (HTML/JS) integrated into wardrobe.
- Build passes; no merge conflicts; clean `dist/`.
- Honest documentation (`ABADDON_PRODUCTION.md`) stating pipeline limits.

## What requires EXTERNAL 3D AUTHORING (not in this workspace)
- Full realistic 3D human mesh modeling (Blender / Maya) with facial detail, hair cards, clothing simulation.
- PBR texture baking (normal, roughness, metallic, AO) from portraits onto UV-mapped CC0 bodies.
- Photorealistic environment reconstruction (building facades, storefronts, interior spaces) — needs Blender/3ds/photogrammetry.
- Real-time lighting, shadow maps, reflection probes matching reference dusk conditions.
- Animation retargeting (locomotion, combat, interaction) — CMU `.bvh` files are present (`assets-src/mocap/cmu/`) but need retargeting onto custom rigs.

## Quality Rules (enforced by this skill)
- No placeholder claims. Every asset must be verified in browser (`npm run build` + `npm run preview`) or documented as external dependency.
- Reference images must guide geometry, materials, lighting, clothing, architecture. No unrelated random generation.
- NPCs separate from player skins (civilian portraits in `civilian_*`).
- Faction identity preserved (Hero = blue/silver/white defensive; Destroy = black/crimson/aggressive).
- Performance: LOD, streaming (`src/world/streaming.ts`), instance rendering (`crowds/peds.ts`), texture compression.

## Production Phases
Phase A (complete): Audit, rename, portrait generation, architecture, docs, build verify.
Phase B (in progress): Texture application to CC0 bodies via Blender pipeline.
Phase C (pending): Environment reconstruction — Harlem district storefronts, streets, signage.
Phase D (pending): Full 3D character rig + animation retargeting.
Phase E (pending): Performance optimization + 4K target validation.

## Author
AI Assistant (Arena Mode) — Abuja, FCT, Nigeria / /home/user/Abaddon
Branch: arena/8223c23e-abaddon → merged via PR #2
