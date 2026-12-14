# N7 — Havoc: the GL-40, storefront fires, the fire department, Hero rebuilds

Status: shipped with this change. Rules: `src/conflict/havoc.ts`. View: `src/ui/havoc-ui.ts`. Tests: the
"Havoc" section of `tests/citywar-rules.test.ts`.

## The loop

1. **Buy.** The GL-40 single-shot 40 mm launcher is $2,500 at any of the three gun stores (`stores.ts`, `k: 'gun'`).
   The authority refuses it in a loadout until it is owned ("Buy the GL-40 at a gun store first").
2. **Fire.** The client sends the point under the crosshair (`shoot` with `x`, `z`). The authority clamps it to the
   95 m range, stops it 1.5 m short of the first wall, and flies the round at 45 m/s. The client never says what
   was hit. Firing adds 3 heat: the police come.
3. **Blast.** On arrival the authority bursts the round: 120 damage falling off over 7 m to enemy players
   (60% to the shooter), officers and police units, plus up to 70 to any storefront within 18 m (40% at the edge).
   A storefront at 75 hp or below is **hit** (scorched, glass out); at 35 or below it **catches fire**.
4. **Fire.** A burning storefront hurts anyone within 5 m (8 hp/s). Every 30 s it has a 30% chance (server RNG) to
   spread to the nearest storefront within 80 m. Left alone for 120 s it is **gutted**, and the Destroyer whose
   round lit it is paid $80.
5. **Fire department.** The nearest of three firehouses sends an engine. It drives the street grid at 16 m/s, sprays
   for 10 s from within 22 m, and leaves the storefront **hit** (or gutted if little was left). Then it drives home.
6. **Rebuild.** A Hero standing at a damaged storefront (not burning) presses Rebuild. They must stay 12 s; walking
   away cancels it. It pays $150.

Destroyer wreck pay and Hero rebuild pay share a cap of 12 paid events per player per day (`hvD`/`hvN` in stats).
Past the cap the work still happens but is unpaid. Every number above lives in `HAVOC` in `havoc.ts`.

## What the client draws

- The round: a dark shell with a hot glow and a smoke trail on a shallow arc. The shooter's own round is drawn at
  once; other players' rounds come from the view's `shells`.
- The blast: the car-explosion fireball, shock ring, sparks and smoke from `burn.ts` (`blastAt`), with no
  lingering fire, plus a scorch decal on the road that fades over a minute.
- Storefronts: scorch and broken glass when hit. When on fire, flames along the front, a flickering glow and a
  black smoke column that turns to white steam under the hose. When gutted, a rubble pile, a plywood board, two
  sawhorses and caution tape. Props are built only within 280 m of the player and removed once rebuilt.
- The engine: the van class painted red, with a flashing red and white light bar, ladder rack, roof cannon and
  "MIDTOWN FIRE · RESCUE" markings. While spraying it throws a ballistic water stream.
- Map: a blinking dot for a fire, a cross for a damaged or gutted storefront, red squares for engines.
- Card: shown at a damaged storefront. Heroes get Rebuild and a progress bar. Others get the state and the
  payout rule. On phones an info-only card shrinks to a strip at the top, clear of the fire controls.
- Activities: under "Storefronts", the nearest storefront to rebuild (Heroes), the nearest intact target and the
  GL-40 price (Destroyers), and the nearest fire.

## Limits (honest)

- Buildings are not physically fractured. Damage is shown with props in front of the storefront: the facade mesh
  itself does not change. That is part of the N8 graphics pass.
- Fourteen fixed storefronts can be damaged, not every shop in Midtown.
- Water and flames are particle sprites, tuned for phones (fewer particles on touch devices). They were checked in
  a software-rendered headless browser; no frame-rate claim is made.
