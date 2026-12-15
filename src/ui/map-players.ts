/** Active shared-city participants, independent of rendered/nearby character meshes. */
export function mapPlayers(players: Record<string, { id: string; side: string; x: number; z: number; online: boolean; st: string }>, me: string) {
  return Object.values(players).filter(p => p.id !== me && p.online && p.st === 'ACTIVE' && (p.side === 'h' || p.side === 'v') && Number.isFinite(p.x) && Number.isFinite(p.z));
}
