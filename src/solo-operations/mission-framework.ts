/* Pure mission state machine. Run this in a trusted mission authority; client events alone are not proof of gameplay. */
export type MissionCategory = 'sniper-investigation' | 'hostage-rescue' | 'pursuit-delivery' | 'infiltration-sabotage' | 'defence-survival' | 'assassination' | 'escort' | 'extraction' | 'investigation' | 'survival' | 'sabotage';
export type ObjectiveEvent = { kind: string; subject: string };
export type Objective = { id: string; text: string; optional?: boolean; requires?: readonly string[]; on: ObjectiveEvent; count?: number; checkpoint?: boolean };
export type MissionDefinition = {
  number: number; title: string; description: string; chapter: string; location: string; category: MissionCategory;
  difficulty: 'standard' | 'challenging' | 'expert'; objectives: readonly Objective[];
  environment: string; artwork: string | null; rewards: readonly string[]; timeLimitSeconds?: number;
  /** True only after the environment, authority, reward settlement and playtest release gates pass. */
  playable: boolean;
};
export type MissionRun = { mission: number; status: 'active' | 'failed' | 'completed'; elapsed: number; counts: Record<string, number>; checkpoint: string | null; failure: string | null };

export function validateMission(m: MissionDefinition): void {
  if (!Number.isInteger(m.number) || m.number < 1 || m.number > 100 || !m.title || !m.environment || !m.objectives.length) throw new Error('Invalid mission definition.');
  if (m.timeLimitSeconds !== undefined && (!Number.isFinite(m.timeLimitSeconds) || m.timeLimitSeconds <= 0)) throw new Error('Invalid mission time limit.');
  const ids = new Set<string>();
  for (const o of m.objectives) {
    if (!/^[a-z][a-z0-9-]{0,63}$/.test(o.id) || ids.has(o.id) || !o.text || !o.on?.kind || !o.on.subject || !Number.isSafeInteger(o.count ?? 1) || (o.count ?? 1) < 1 || (o.count ?? 1) > 10000) throw new Error('Invalid mission objective.');
    ids.add(o.id);
  }
  if (!m.objectives.some(o => !o.optional)) throw new Error('A mission needs a required objective.');
  const byId = new Map(m.objectives.map(o => [o.id, o]));
  const visited = new Set<string>(), visiting = new Set<string>();
  function visit(id: string) {
    if (visiting.has(id)) throw new Error('Objective dependency cycle.');
    if (visited.has(id)) return;
    const objective = byId.get(id); if (!objective) throw new Error('Unknown objective dependency.');
    visiting.add(id); for (const dep of objective.requires || []) visit(dep); visiting.delete(id); visited.add(id);
  }
  for (const id of ids) visit(id);
}
export function beginMission(m: MissionDefinition): MissionRun {
  validateMission(m);
  if (!m.playable) throw new Error('Mission is not released.');
  return { mission:m.number, status:'active', elapsed:0, counts:Object.create(null), checkpoint:null, failure:null };
}
const done = (o: Objective, state: MissionRun) => (state.counts[o.id] || 0) >= (o.count ?? 1);
/** Advance using only authority-observed events; ignore events for objectives whose prerequisites aren't done. */
export function advanceMission(m: MissionDefinition, state: MissionRun, event: ObjectiveEvent): MissionRun {
  if (state.mission !== m.number) throw new Error('Mission state mismatch.');
  if (state.status !== 'active') return state;
  const counts = {...state.counts}; let checkpoint=state.checkpoint;
  // Evaluate prerequisites against the state at entry: a single event cannot satisfy an entire dependency chain.
  for (const o of m.objectives) {
    if (done(o,state) || !(o.requires || []).every(id => { const dependency=m.objectives.find(x=>x.id===id); return !!dependency && done(dependency,state); })) continue;
    if (o.on.kind !== event.kind || o.on.subject !== event.subject) continue;
    counts[o.id] = Math.min(o.count ?? 1, (state.counts[o.id] || 0) + 1);
    if (o.checkpoint && counts[o.id] === (o.count ?? 1)) checkpoint = o.id;
  }
  const next: MissionRun = {...state, counts, checkpoint};
  if (m.objectives.filter(o=>!o.optional).every(o=>done(o,next))) next.status='completed';
  return next;
}
export function tickMission(m: MissionDefinition, state: MissionRun, dt: number): MissionRun {
  if (state.mission !== m.number || !Number.isFinite(dt) || dt < 0) throw new Error('Invalid mission tick.');
  if (state.status !== 'active') return state;
  const elapsed=state.elapsed+dt;
  return m.timeLimitSeconds !== undefined && elapsed >= m.timeLimitSeconds
    ? {...state, elapsed, status:'failed', failure:'time-limit'} : {...state,elapsed};
}
export function failMission(state: MissionRun, reason: string): MissionRun {
  if (!reason) throw new Error('A failure reason is required.');
  return state.status === 'active' ? {...state,status:'failed',failure:reason} : state;
}
/** Only a trusted persistent progression record may be passed here; no client-side completion can grant an unlock. */
export function missionAvailability(number: number, highestUnlocked: number, playable: boolean): 'locked' | 'unavailable' | 'available' {
  if (!Number.isInteger(number) || number < 1 || number > 100 || !Number.isInteger(highestUnlocked) || highestUnlocked < 1 || highestUnlocked > 100) throw new Error('Invalid campaign progression.');
  return number > highestUnlocked ? 'locked' : playable ? 'available' : 'unavailable';
}
