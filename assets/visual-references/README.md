# ABADDON — Visual Reference Library

**Status: 9 of 12 frames generated (2026-12-11).** `world/npc-intelligence.png`,
`combat/melee-combat.png` and `world/large-scale-city-battle.png` are specified below and
complete at the next generation slot (per-turn image limit reached). This file describes the
full library.

## What this library is

Twelve independent photorealistic scene references — each a standalone full-resolution frame
(1376×768, 16:9) in the style of a high-budget modern open-world action game. They are the
**visual source of truth** for developers, 3D artists, animators, environment artists and VFX
artists building ABADDON.

**Provenance (read before use):** every frame is AI-generated original reference art, created for
this project from the approved identity documents (`reference/concepts/target-character-duo.png`,
`reference/concepts/target-harlem-dusk.png`, `.claude/skills/abaddon-visual-production/`).
They are **not in-engine captures**, not photogrammetry, and not shipped game assets. Any real
product, brand or person resemblance is coincidental; all weapons are fictional game props.

## Locked identity across the collection

- **Primary male player character:** Black man, late twenties, athletic build, short twisted black
  hair; black technical zip jacket with purple accents and white shoulder panels over a white tee
  with a small silver angular chevron emblem; black cargo trousers; black fingerless gloves;
  black-and-white high-top sneakers; black backpack with a silver split-blade chevron logo.
- **Primary female player character:** Black woman, mid-twenties, athletic build, long box braids;
  black cropped bomber jacket with purple trim and white sleeves over a black crop top with the
  chevron emblem; black cargo trousers; fingerless gloves; black-and-white high-tops with purple
  accents; small hoop earrings.
- **NPCs:** ordinary realistic people in everyday clothes — never player skins.
- **World grade:** photoreal present-day Manhattan (brick/limestone, fire escapes, storefronts,
  street furniture), dusk overcast with warm practicals vs cool sky, wet asphalt, 35mm cinematic.

## The scenes

### `combat/boxing-combat.png` — Hand-to-hand boxing combat
- **Represents:** the moment of impact of a straight punch in street boxing; the combat feel of
  `src/combat/` (attack timing, hit reactions).
- **System:** melee combat (punch combos), animation, hit-reaction overlays.
- **Model:** player character + ordinary opponent; jacket/hoodie cloth deformation at shoulders.
- **Animate:** punch wind-up/contact/recovery phases; head snap and guard break on the receiver;
  footwork and weight transfer. Impact frame must read at gameplay camera distance.
- **VFX:** sweat spray at impact, subtle motion blur; no cartoon impact stars.
- **Preserve:** believable boxing stance, facial expressions, cloth response, contact anatomy.

### `combat/wrestling-grappling.png` — Wrestling and grappling
- **Represents:** clinch/takedown potential — throws, reversals, ground combat (future system).
- **System:** grapple state machine (planned), close-range combat.
- **Model:** both characters in the clinch; clothing grip deformation.
- **Animate:** body-lock entries, leg-trip takedown, brace/resist poses, weight-driven balance.
- **VFX:** minimal — shoe scuff, breath vapour in cold air.
- **Preserve:** realistic weight distribution; neither figure floats; both feet/contacts readable.

### `combat/melee-combat.png` *(pending)* — Environmental melee combat
- **Represents:** improvised-weapon fighting in a NYC alley (pipe swing vs forearm block).
- **System:** melee weapon combat (`src/combat/attacks.ts` extensions), environment props.
- **Model:** galvanised pipe prop; alley kit (dumpsters, bags, fire escapes, steam vent).
- **Animate:** overhead/side swing arcs, block reactions, weapon-hold locomotion.
- **VFX:** impact sparks/dust at block, steam, dust motes in the light shaft.
- **Preserve:** natural swing torque and footwork; dramatic single light shaft; wet ground.

### `combat/knockdown-death.png` — Knockdown and incapacitation
- **Represents:** knockdown/ragdoll transition and recovery reference (non-graphic).
- **System:** fighter state (downed), ragdoll blending, future recovery/getup.
- **Model:** ground-contact pose deformation; dropped phone prop.
- **Animate:** loss-of-balance spiral, controlled fall, ground contact slide, getup variants.
- **VFX:** none required; cloth settle micro-motion.
- **Preserve:** non-graphic presentation, natural crumple, believable ground contact.

### `weapons/dynamic-gunfight.png` — Dynamic gunfight
- **Represents:** third-person ranged combat in traffic (future gunplay system).
- **System:** ranged combat, cover awareness, ballistics VFX.
- **Model:** fictional rifle (matte polymer, generic — no real-world branding), brass casings.
- **Animate:** tactical carry/low-ready, peek from cover, recoil impulses, sprint-to-aim.
- **VFX:** muzzle flash (brief, bright), gun smoke drift, impact dust on brick, brass ejection.
- **Preserve:** over-the-shoulder gameplay framing; believable cover behaviour; no giant fireballs.

### `weapons/weapon-showcase.png` — Weapon selection and equipment
- **Represents:** inventory/armory presentation standard for all melee and ranged categories.
- **System:** inventory UI asset rendering, loadout screens.
- **Model:** pistols, revolver, SMG, fictional assault rifle, shotgun, precision rifle; baseball
  bat, steel pipe, crowbar, machete-style blade — PBR metal/polymer/wood with honest wear.
- **Animate:** none (static presentation); in-game inspect-turntable spin.
- **VFX:** studio rim light only.
- **Preserve:** each item clearly distinguishable; wear patterns; consistent scale.

### `world/open-world-exploration.png` — Open-world exploration
- **Represents:** the core third-person gameplay view of the city (the target framing for
  `src/main.ts` gameplay camera and the slice look-dev).
- **System:** traversal, traffic (`src/traffic/`), crowds (`src/crowds/`), streaming world.
- **Model:** full street kit — facades, storefronts, lamps, trees, vehicles, NPC clothing sets.
- **Animate:** walk cycle at gameplay speed, NPC idles/walks, traffic flow.
- **VFX:** wet-road reflections, exhaust vapour, subtle atmospheric haze.
- **Preserve:** follow-camera height/angle; realistic traffic; ordinary pedestrians; dusk grade.

### `world/npc-intelligence.png` *(pending)* — NPC combat intelligence
- **Represents:** reactive crowd behaviour — cover, retreat, aid, freeze (bot AI goals).
- **System:** `src/combat/ai.ts` + crowd scatter behaviour.
- **Model:** five distinct NPC outfits (work jacket, puffer, cardigan, shirt+tie, cyclist).
- **Animate:** crouch-cover peek, flee-and-look-back, help-up interaction, wall-press, freeze.
- **VFX:** none; performance-driven scene.
- **Preserve:** behavioural variety readable in one frame; ordinary faces; no cloned NPCs.

### `world/large-scale-city-battle.png` *(pending)* — Large-scale city battle
- **Represents:** the flagship cinematic for faction war (Times Square control battles, future
  global-war presentation).
- **System:** large-scale combat encounters, emergency services, destruction states.
- **Model:** damaged bus/car, emergency vehicle variants (unmarked), debris sets, fighter crowds
  on both faction palettes (blue/silver vs black/crimson accents).
- **Animate:** group combat staging, fleeing crowds, firefighter/EMT activity.
- **VFX:** smoke plumes, vehicle fire, emergency light sweeps on wet asphalt.
- **Preserve:** wide believable urban staging; both factions readable; civilians in the mix.

### `destruction/building-fire.png` — Building fire
- **Represents:** structural fire during a city conflict (Team Destroy attack states).
- **System:** destruction/repair states, emergency response events.
- **Model:** burnt window variants, fire engine + firefighters, scorched facade decals.
- **Animate:** hose sway, firefighter movement, debris fall.
- **VFX:** window flames with flicker, tall smoke column, firelight bounce on opposite facades,
  ember drift, wet-street fire reflections.
- **Preserve:** believable architecture under damage; fire scale relative to floors; smoke height.

### `destruction/urban-explosion.png` — Explosion and environmental destruction
- **Represents:** the physical reference for explosion VFX — physics, not fireball theatre.
- **System:** explosion/damage volumes, window blowout, debris physics.
- **Model:** damaged SUV, blowout window states, bent streetlight, debris pieces.
- **Animate:** crouch/turn-away reactions, stumble, debris trajectories.
- **VFX:** compact orange core, expanding grey-brown smoke, real debris, dust from facades.
- **Preserve:** blast physics believability; human reaction poses; wet-asphalt fire reflection.

### `destruction/vehicle-damage.png` — Vehicle damage and combat
- **Represents:** vehicle damage states for the traffic fleet (`src/traffic/`).
- **System:** vehicle damage model, damaged-state rendering.
- **Model:** sedan damage variants (fender crumple, spidered glass, broken light, hanging mirror).
- **Animate:** hood smoke drift, flickering headlight, driver/passenger reactions.
- **VFX:** white hood smoke, glass crumbs, wet-road reflections of damaged lights.
- **Preserve:** real contemporary vehicle proportions (no concept cars); damage believability.

## Working with this library

1. Frame every new asset or feature against its scene here before modelling or coding it.
2. Keep the locked identity: same leads, same faction palettes (Save = blue/silver/white,
   Destroy = black/crimson), same dusk grade, same material honesty.
3. Screenshot the game at the scene's framing (`scripts/screenshots.mjs`, `scripts/street-shots.mjs`)
   and compare — QA gate: `.claude/skills/abaddon-visual-production/references/asset-qa.md`.
4. Any deviation must be recorded in `docs/visual/05-nyc-asset-inventory.md`.
