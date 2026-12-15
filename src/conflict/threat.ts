// Authority-owned evidence of actual incidents, never accepted as a client command.
export const THREAT = {
  minor: 1, significant: 20, major: 60, emergency: 180,
  lifetime: 900, evidenceLifetime: 180, receiptLifetime: 3600,
  districtSize: 500, emergencyDistricts: 3, maxEvents: 128, maxReceipts: 512,
};
export type ThreatEvent = { id: string; at: number; points: number; x: number; z: number; reported: boolean; identified: boolean };
export type ThreatState = { events: ThreatEvent[]; receipts: { id: string; at: number }[] };
export const districtKey = (x: number, z: number) => `${Math.floor(x / THREAT.districtSize)},${Math.floor(z / THREAT.districtSize)}`;
export function pruneThreat(t: ThreatState, now: number) {
  t.events = (t.events || []).filter(e => Number.isFinite(e.at) && now - e.at < THREAT.lifetime && now >= e.at);
  t.receipts = (t.receipts || []).filter(e => Number.isFinite(e.at) && now - e.at < THREAT.receiptLifetime && now >= e.at).slice(-THREAT.maxReceipts);
}
export function recordThreat(t: ThreatState, event: ThreatEvent, now: number) {
  pruneThreat(t, now);
  if (!event.id || t.receipts.some(e => e.id === event.id) || !Number.isFinite(event.points) || event.points <= 0 || !Number.isFinite(event.x) || !Number.isFinite(event.z)) return false;
  t.receipts.push({ id: event.id, at: now });
  if (t.receipts.length > THREAT.maxReceipts) t.receipts.shift();
  t.events.push({ ...event, at: now, points: Math.min(100, event.points), identified: !!event.reported && !!event.identified });
  if (t.events.length > THREAT.maxEvents) t.events.shift();
  return true;
}
export function threatView(t: ThreatState, now: number) {
  pruneThreat(t, now);
  const score = t.events.reduce((n, e) => n + e.points * Math.max(0, 1 - (now - e.at) / THREAT.lifetime), 0);
  const districts = new Set(t.events.filter(e => e.points >= 10).map(e => districtKey(e.x, e.z)));
  const level = score >= THREAT.emergency && districts.size >= THREAT.emergencyDistricts ? 4 : score >= THREAT.major ? 3 : score >= THREAT.significant ? 2 : score >= THREAT.minor ? 1 : 0;
  const identifiedScore = t.events.reduce((n, e) => n + (e.reported && e.identified && now - e.at < THREAT.evidenceLifetime ? e.points * Math.max(0, 1 - (now - e.at) / THREAT.lifetime) : 0), 0);
  const identified = identifiedScore >= THREAT.major;
  const reported = t.events.some(e => e.reported && now - e.at < THREAT.evidenceLifetime);
  return { score: Math.round(score * 10) / 10, level, identified, identifiedScore: Math.round(identifiedScore * 10) / 10, reported, districts: districts.size };
}
