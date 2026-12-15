// Pure, advisory selection only: the authority still validates every action and grants every reward.
type Site = { id: string; name: string; where: string; x: number; z: number };
type Incident = { site: string; st: string; alerted: number; by: string[]; heroes: string[] };
type Input = {
  side: 'h' | 'v'; state: string; id: string; x: number; z: number; now: number;
  sites: readonly Site[]; incidents: readonly Incident[]; siteCool: Record<string, number>; maxIncidents: number;
};
export type NextAction = { kind: 'operation' | 'target' | 'jobs' | 'unavailable'; site?: Site; detail: string };

export function recommendNext(input: Input): NextAction {
  const { side, state, id, x, z, sites, now } = input;
  if (state !== 'ACTIVE') return { kind: 'unavailable', detail: 'Recover or finish your sentence before taking on another objective.' };
  const live = input.incidents.filter(i => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(i.st));
  const distance = (s: Site) => Math.hypot(s.x - x, s.z - z);
  const candidate = live
    .filter(i => side === 'v' || !!i.alerted || i.heroes.includes(id))
    .map(i => ({ incident: i, site: sites.find(s => s.id === i.site) }))
    .filter((entry): entry is { incident: Incident; site: Site } => !!entry.site)
    .sort((a, b) => {
      const mine = (i: Incident) => i.by.includes(id) || i.heroes.includes(id) ? 0 : 1;
      return mine(a.incident) - mine(b.incident) || distance(a.site) - distance(b.site);
    })[0];
  if (candidate) return { kind: 'operation', site: candidate.site, detail: side === 'h' ? 'Respond to the alert and stop the Destroyers.' : 'Join the operation and help your side.' };
  if (side === 'v' && live.length < input.maxIncidents) {
    const available = sites.filter(s => !live.some(i => i.site === s.id) && (input.siteCool[s.id] || 0) <= now).slice().sort((a, b) => distance(a) - distance(b))[0];
    if (available) return { kind: 'target', site: available, detail: 'Reach the target and use the action prompt to start an operation.' };
  }
  return { kind: 'jobs', detail: side === 'h' ? 'No reported crime right now. Take a job while you patrol.' : 'No target is available right now. Take a job while the city cools down.' };
}
