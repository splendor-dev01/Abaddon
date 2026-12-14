import { LANDMARKS } from './solo.ts';

/** N16 progression helpers. All reward decisions use authority-measured activity results. */
export type ComebackRecord = {
  totalStars: number;
  best: Record<string, { stars: number; seconds: number; damage: number }>;
  unlocks: string[];
  session?: { activity: 'landmark'; started: number; baselineHp: number; minHp: number; baselineEarned: number; target?: string; targetKnown: boolean; eventId?: string; day: number; bonus: number };
  claimed: string[];
  lastSummary?: { activity: string; stars: number; seconds: number; earned: number; totalStars: number; eventId?: string; partial?: boolean };
};
export const UNLOCK_LADDER = [
  { id: 'graphite', at: 3, title: 'Graphite colourway' },
  { id: 'home-discount', at: 8, title: '10% home discount' },
  { id: 'streetwise', at: 15, title: 'Streetwise title' },
] as const;
const asInt = (n: unknown, max = 1_000_000) => (Number.isFinite(n) ? Math.max(0, Math.min(max, Math.floor(Number(n)))) : 0);
export function cleanComeback(raw: any): ComebackRecord {
  const best: ComebackRecord['best'] = {};
  if (raw?.best && typeof raw.best === 'object') for (const [id, b] of Object.entries(raw.best).slice(0, 20)) {
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,32}$/.test(id) || !b || typeof b !== 'object') continue;
    best[id] = { stars: Math.min(3, asInt((b as any).stars)), seconds: asInt((b as any).seconds, 86_400), damage: asInt((b as any).damage, 100) };
  }
  const unlocks: string[] = Array.isArray(raw?.unlocks) ? [...new Set<string>(raw.unlocks.filter((x: unknown): x is string => typeof x === 'string' && UNLOCK_LADDER.some((u) => u.id === x)))] : [];
  const claimed: string[] = Array.isArray(raw?.claimed) ? [...new Set<string>(raw.claimed.filter((x: unknown): x is string => typeof x === 'string' && /^\d{1,10}:[a-z0-9-]{1,32}$/.test(x)))].slice(-30) : [];
  const s = raw?.session;
  const session = s && typeof s.activity === 'string' && (s.activity === 'landmark') && Number.isFinite(s.started)
    ? { activity: s.activity, started: Math.max(0, Number(s.started)), baselineHp: Math.max(0, Math.min(500, Number(s.baselineHp) || 0)), minHp: Math.max(0, Math.min(500, Number.isFinite(s.minHp) ? Number(s.minHp) : Number(s.baselineHp) || 0)), baselineEarned: asInt(s.baselineEarned), ...(typeof s.target === 'string' && /^[a-z0-9-]{1,32}$/.test(s.target) ? { target: s.target } : {}), targetKnown: s.targetKnown === true, ...(typeof s.eventId === 'string' && /^[a-z0-9-]{1,32}$/.test(s.eventId) ? { eventId: s.eventId } : {}), day: asInt(s.day, 50_000), bonus: Math.max(1, Math.min(2, Number(s.bonus) || 1)) }
    : undefined;
  const q = raw?.lastSummary;
  const lastSummary = q && q.activity === 'landmark' ? { activity: q.activity, stars: Math.min(3, asInt(q.stars)), seconds: asInt(q.seconds, 86_400), earned: asInt(q.earned), totalStars: asInt(q.totalStars), ...(typeof q.eventId === 'string' && /^[a-z0-9-]{1,32}$/.test(q.eventId) ? { eventId: q.eventId } : {}), ...(q.partial === true ? { partial: true } : {}) } : undefined;
  return { totalStars: asInt(raw?.totalStars), best, unlocks, claimed, ...(session ? { session } : {}), ...(lastSummary ? { lastSummary } : {}) };
}
/** Fixed UTC-day PRNG seed: identical across servers/players, different on a changed day. */
export function dailySeed(day: number): number {
  let x = (Math.floor(day) ^ 0x16abadd0) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}
/** Three daily landmark routes, shared by everyone and shuffled from the UTC-day seed. */
export function dailyFeatured(day: number) {
  let x = dailySeed(day);
  const next = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x; };
  const pool = [...LANDMARKS].sort((a, b) => a.id.localeCompare(b.id));
  for (let i = pool.length - 1; i > 0; i--) { const j = next() % (i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const multipliers = [1.25, 1.5, 2];
  return { day, seed: dailySeed(day), events: pool.slice(0, 3).map((landmark) => ({ id: landmark.id, activity: 'landmark', title: landmark.name, bonus: multipliers[(next() >>> 8) % multipliers.length] })) };
}
/** Star quality from authority-measured elapsed time and health lost during the run. */
export function activityStars(seconds: number, damage: number): number {
  if (seconds <= 0 || !Number.isFinite(seconds) || !Number.isFinite(damage)) return 0;
  if (seconds <= 210 && damage <= 5) return 3;
  if (seconds <= 300 && damage <= 20) return 2;
  return 1;
}
export function grantUnlocks(record: ComebackRecord): string[] {
  const added: string[] = [];
  for (const reward of UNLOCK_LADDER) if (record.totalStars >= reward.at && !record.unlocks.includes(reward.id)) {
    record.unlocks.push(reward.id);
    added.push(reward.id);
  }
  return added;
}
export function nextUnlock(record: ComebackRecord) {
  return UNLOCK_LADDER.find((u) => !record.unlocks.includes(u.id));
}
