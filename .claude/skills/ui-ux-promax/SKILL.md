# UI / UX PROMAX — ABADDON Visual Interface Authority

## Source
Installed for ABADDON per user directive (2026-12-11). Verified against reference image:
- "Dusk in Harlem_ Subwaybound Adventures.png" (in-game HUD, quest log, minimap, chat, inventory/skills/map/store/settings buttons)
- Character concept: black tactical with purple trim, realistic proportions.

## Visual Identity (locked)
- Theme: Dark cinematic urban, high-contrast white/yellow text on semi-transparent dark panels.
- Fonts: Clean sans-serif; headings bold; quest labels yellow/gold.
- Layout: HUD top-left (player avatar + quest), bottom-left (chat + input), top-right (minimap + street label), bottom-right (radial/edge button grid: Inventory / Skills / Map / Store / Settings).
- Color: White text, yellow quest markers, purple faction accents.
- No generic placeholder interfaces — every button must correspond to working code.

## Reference Matching Rules
- All UI panels must align with the Harlem 125th St scene layout.
- Character portraits in UI must use generated textures (vanguard_ref_exact.jpg, shadow_female_portrait.jpg, etc.).
- Minimap must reference real NYC street labels (W 125 St, Morningside Ave, Frederick Douglass Blvd).
- Chat must show real-world-style messages ("[World] NovaRex: NYC hits different", "[World] Dreamer: Where is best spot?", "[World] KingJay: Join the crew").

## Implementation Order
1. Skill installed (this file)
2. UI layout updated to match reference (index.html / ui/ modules)
3. Build verified
4. Deploy to Vercel

## Quality Check
Reject UI that:
- Uses placeholder icons without code references.
- Has misaligned panels or unreadable text.
- Fails to reference the ABADDON faction identity (Hero = blue/silver; Destroy = black/crimson).
- Does not connect to working menu systems (Command center, Wardrobe, Settings already in src/ui/).
