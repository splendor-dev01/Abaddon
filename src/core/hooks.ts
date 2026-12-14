// Hooks between modules that import each other (no imports here, so it is always ready first).
/** menu.ts sets enter: the hub's Play goes straight into the city once the profile is set (camera/flyover.ts). */
export const FLY_HOOK = { enter: null as null | (() => void) };
