// Presentation only. Weapon authority and ammunition remain in conflict/rules.ts.
export type ReloadCue = { at: number; sound: 'magout' | 'magin' | 'slide' | 'bolt' | 'pump' | 'shell' };

/** Cue times are relative to the actual animated reload, not pre-scheduled Web Audio events.
 * This lets weapon changes and rejected reloads cancel future sounds. */
export function reloadCues(id: string, duration: number, shells: number, empty = false): ReloadCue[] {
  const dur = Math.max(0.3, Number.isFinite(duration) ? duration : 0.3);
  if (id === 'pistol') return [
    { at: dur * 0.16, sound: 'magout' }, { at: dur * 0.7, sound: 'magin' },
    ...(empty ? [{ at: dur * 0.84, sound: 'slide' as const }] : []),
  ];
  if (id === 'smg') return [
    { at: dur * 0.14, sound: 'magout' }, { at: dur * 0.69, sound: 'magin' },
    ...(empty ? [{ at: dur * 0.82, sound: 'bolt' as const }] : []),
  ];
  if (id === 'rifle') return [
    { at: dur * 0.16, sound: 'magout' }, { at: dur * 0.72, sound: 'magin' },
    ...(empty ? [{ at: dur * 0.83, sound: 'bolt' as const }] : []),
  ];
  if (id === 'sniper') return [
    { at: dur * .16, sound: 'magout' }, { at: dur * .72, sound: 'magin' },
    ...(empty ? [{ at: dur * .82, sound: 'bolt' as const }] : []),
  ];
  if (id === 'shotgun') {
    const count = Math.max(1, Math.min(32, Math.floor(Number.isFinite(shells) ? shells : 1)));
    return Array.from({ length: count }, (_, i) => ({ at: dur * (i + 0.55) / count, sound: 'shell' as const }));
  }
  if (id === 'gl') return [
    { at: dur * 0.18, sound: 'bolt' }, { at: dur * 0.55, sound: 'shell' }, { at: dur * 0.82, sound: 'slide' },
  ];
  if (id === 'rpg') return [
    { at: dur * 0.35, sound: 'shell' }, { at: dur * 0.78, sound: 'magin' },
  ];
  if (id === 'lmg') return [
    { at: dur * 0.12, sound: 'bolt' }, { at: dur * 0.3, sound: 'magout' },
    { at: dur * 0.66, sound: 'magin' }, { at: dur * 0.84, sound: 'bolt' },
  ];
  return [
    { at: dur * 0.14, sound: 'magout' }, { at: dur * 0.74, sound: 'magin' },
    { at: dur * 0.8, sound: id === 'sniper' || id === 'rifle' || id === 'smg' ? 'bolt' : 'slide' },
  ];
}

/** Return cues crossed in this step; callers retain the returned cursor so no cue repeats. */
export function advanceReloadCues(cues: readonly ReloadCue[], cursor: number, elapsed: number) {
  const start = Math.max(0, Math.min(cues.length, cursor));
  let end = start;
  while (end < cues.length && cues[end].at <= elapsed) end++;
  return { sounds: cues.slice(start, end), cursor: end };
}

/** Visual timing only: manual actions eject after their cycling animation begins. */
export function casingEjectDelay(id: string): number {
  return id === 'shotgun' ? 0.25 : id === 'sniper' ? 0.45 : 0;
}
