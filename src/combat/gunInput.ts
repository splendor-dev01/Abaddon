// What the controls ask of the weapon in hand (filled by ui/input.ts, read by conflict/gunplay.ts). Kept apart so the
// input code does not import the game's City War modules.
export const GUN_IN = {
  /** a firearm is in hand: the attack button fires, the second button aims */
  firearm: false,
  /** the fire control is held */
  fire: false,
  /** a single click or tap (fires one shot even when released within the frame) */
  tap: false,
  /** aiming down the sights (held on desktop, toggled on touch) */
  ads: false,
  /** other weapon actions: 'reload', 'slot' (a: -1 fists, 0 melee, 1 sidearm, 2 primary), 'next', 'drop', 'loadout' */
  key: null as null | ((k: string, a?: number) => void),
};
/** Movement speed multiplier from what the player carries and whether they aim (player.ts). */
export const MOVE_MUL = { v: 1 };
