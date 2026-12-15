/** Active shared-city participants, independent of rendered/nearby character meshes. */
export function mapPlayers(players: Record<string, { id: string; side: string; x: number; z: number; online: boolean; st: string }>, me: string) {
  return Object.values(players).filter(p => p.id !== me && p.online && p.st === 'ACTIVE' && (p.side === 'h' || p.side === 'v') && Number.isFinite(p.x) && Number.isFinite(p.z));
}

/** Pack each dot onto a nearby screen-space cell so coincident/rim-clamped players remain individually visible. */
export function separatePlayerDots(points: readonly { x: number; y: number }[], center: number, radius: number) {
  const step = 17, occupied = new Set<string>();
  return points.map(point => {
    const gx = Math.round((point.x - center) / step), gy = Math.round((point.y - center) / step);
    for (let ring = 0; ring <= 30; ring++) {
      let best: { x: number; y: number; k: string; d: number } | null = null;
      for (let ix = -ring; ix <= ring; ix++) for (let iy = -ring; iy <= ring; iy++) {
        if (Math.max(Math.abs(ix), Math.abs(iy)) !== ring) continue;
        const x = center + (gx + ix) * step, y = center + (gy + iy) * step, k = `${gx + ix},${gy + iy}`;
        const r = Math.hypot(x - center, y - center);
        if (r > radius || r < 15 || occupied.has(k)) continue;
        const d = (x - point.x) ** 2 + (y - point.y) ** 2;
        if (!best || d < best.d) best = { x, y, k, d };
      }
      if (best) { occupied.add(best.k); return { x: best.x, y: best.y }; }
    }
    return { x: point.x, y: point.y }; // beyond the map's finite capacity
  });
}
