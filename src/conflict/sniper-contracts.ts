/**
 * Live contract rules. This module never awards currency: a valid shot reserves a
 * claim which must be committed by a durable, idempotent settlement before a
 * winner is announced. Kept disabled in Authority until that host exists.
 */
export type SniperConfig = {
  id: string; title: string; target: string; description: string; district: string;
  arrival: { x: number; z: number; radius: number };
  vantage: { x: number; y: number; z: number };
  targetRoute: { x: number; y: number; z: number }[];
  reward: number; duration: number;
};
export const SNIPER_CONFIGS: readonly SniperConfig[] = [
  { id: 'meridian', title: 'The Meridian File', target: 'Cassian Vale', description: 'A fictional broker is meeting a contact.', district: 'Midtown West', arrival: { x: -982, z: 3081, radius: 16 }, vantage: { x: -981, y: 14.3, z: 3114 }, targetRoute: [{ x: -984, y: 0, z: 3044 }, { x: -978, y: 0, z: 3044 }], reward: 250000, duration: 900 },
  { id: 'glass', title: 'The Glass Ledger', target: 'Mara Voss', description: 'A fictional courier is exchanging a ledger.', district: 'Central Midtown', arrival: { x: -822.8, z: 2808.4, radius: 16 }, vantage: { x: -817.8, y: 104.3, z: 2803.4 }, targetRoute: [{ x: -1006, y: 0, z: 2727 }, { x: -1000, y: 0, z: 2727 }], reward: 200000, duration: 780 },
];
export type SniperParticipant = { acceptedAt: number; arrivedAt?: number; lastShot?: number };
export type SniperContract = {
  id: string; configId: string; opened: number; deadline: number; status: 'available' | 'settling' | 'completed' | 'expired';
  participants: Record<string, SniperParticipant>; claim?: { playerId: string; at: number }; winner?: { playerId: string; name: string; at: number };
};
export type SniperPlayer = { id: string; name: string; x: number; z: number; st: string; online: boolean; bot?: boolean; veh?: string };
type Result = { ok: boolean; why?: string; a?: unknown };
export const sniperConfig = (id: string) => SNIPER_CONFIGS.find(c => c.id === id);
export function makeSniperContract(id: string, configId: string, now: number): SniperContract {
  const config = sniperConfig(configId);
  if (!config || !id || !Number.isFinite(now)) throw new Error('Invalid contract');
  return { id, configId, opened: now, deadline: now + config.duration, status: 'available', participants: {} };
}
export function expireSniper(c: SniperContract, now: number): boolean {
  if (c.status !== 'available' || now < c.deadline) return false;
  c.status = 'expired'; c.participants = {}; return true;
}
export function sniperTargetAt(config: SniperConfig, now: number, opened: number) {
  const [a, b] = config.targetRoute;
  // Deterministic slow movement: all clients and authority use the same clock.
  const t = (1 - Math.cos((now - opened) * Math.PI / 12)) / 2;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}
const ready = (p: SniperPlayer) => p && p.online && !p.bot && p.st === 'ACTIVE';
export function acceptSniper(c: SniperContract, p: SniperPlayer, now: number): Result {
  expireSniper(c, now);
  if (c.status !== 'available') return { ok: false, why: 'Contract unavailable.' };
  if (!ready(p)) return { ok: false, why: 'Not eligible now.' };
  c.participants[p.id] ||= { acceptedAt: now };
  return { ok: true };
}
export function arriveSniper(c: SniperContract, p: SniperPlayer, now: number): Result {
  expireSniper(c, now);
  const entry = c.participants[p.id], cfg = sniperConfig(c.configId);
  if (c.status !== 'available' || !cfg || !entry || !ready(p) || p.veh) return { ok: false, why: 'Cannot enter now.' };
  if (Math.hypot(p.x - cfg.arrival.x, p.z - cfg.arrival.z) > cfg.arrival.radius) return { ok: false, why: 'Travel to the arrival area first.' };
  entry.arrivedAt = now;
  return { ok: true };
}
export function fireSniper(c: SniperContract, p: SniperPlayer, now: number, yaw: number, pitch: number, clear3D?: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => boolean): Result {
  expireSniper(c, now);
  const entry = c.participants[p.id], cfg = sniperConfig(c.configId);
  if (c.status !== 'available' || !cfg || !entry || entry.arrivedAt === undefined || !ready(p) || p.veh) return { ok: false, why: 'Contract is not active for you.' };
  if (Math.hypot(p.x - cfg.arrival.x, p.z - cfg.arrival.z) > cfg.arrival.radius) return { ok: false, why: 'You left the arrival area.' };
  if (!Number.isFinite(yaw) || !Number.isFinite(pitch) || Math.abs(pitch) > Math.PI / 2) return { ok: false, why: 'Invalid aim.' };
  if (now - entry.arrivedAt < 3) return { ok: false, why: 'Setup is not complete.' };
  if (entry.lastShot !== undefined && now - entry.lastShot < 2) return { ok: false, why: 'Reloading.' };
  entry.lastShot = now;
  const target = sniperTargetAt(cfg, now, c.opened), origin = cfg.vantage;
  const dx = target.x - origin.x, dy = target.y + 0.9 - origin.y, dz = target.z - origin.z;
  const forward = Math.cos(pitch) * (Math.sin(yaw) * dx + Math.cos(yaw) * dz) + Math.sin(pitch) * dy;
  const d2 = dx * dx + dy * dy + dz * dz;
  // No world geometry means no verified hit. Never trust a client visibility claim.
  const hit = forward > 0 && d2 - forward * forward <= 1.2 * 1.2 && !!clear3D?.(origin.x, origin.y, origin.z, target.x, target.y + 0.9, target.z);
  if (hit) { c.status = 'settling'; c.claim = { playerId: p.id, at: now }; }
  return { ok: true, a: { hit, target } };
}
export function leaveSniper(c: SniperContract, playerId: string) { delete c.participants[playerId]; }
/** Only a successful durable settlement may call this; this is not exposed as a client command. */
export function confirmSniper(c: SniperContract, playerId: string, name: string): boolean {
  if (c.status !== 'settling' || c.claim?.playerId !== playerId) return false;
  c.winner = { playerId, name, at: c.claim.at }; c.status = 'completed'; c.participants = {}; return true;
}
export function sniperView(c: SniperContract, playerId: string, now: number) {
  const cfg = sniperConfig(c.configId);
  if (!cfg) return null;
  return { id: c.id, configId: cfg.id, title: cfg.title, target: cfg.target, description: cfg.description, district: cfg.district, arrival: cfg.arrival, vantage: cfg.vantage, reward: cfg.reward, opened: c.opened, deadline: c.deadline, status: c.status, winner: c.winner, targetRoute: cfg.targetRoute, participation: c.participants[playerId] || null };
}
