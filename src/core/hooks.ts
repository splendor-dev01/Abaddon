// Hooks between modules that import each other (no imports here, so it is always ready first).
/** menu.ts sets enter: the hub's Play goes straight into the city once the profile is set (camera/flyover.ts). */
export const FLY_HOOK = { enter: null as null | (() => void) };
/** command.ts sets cover while the home screen's opaque lobby is up: the 3D globe behind it is neither updated nor drawn
 *  (main.ts), so the lobby costs the GPU almost nothing. */
export const LOBBY = { cover: false };
/** An isolated operation owns the frame while active; the city simulation is paused. */
export const SOLO_MISSION = { current: null as null | { update(dt: number): void; render(): void } };
