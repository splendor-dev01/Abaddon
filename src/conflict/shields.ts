// W4: the gun shield and the combat shield, decided by the authority (rules.ts calls in here).
//   Gun shield: a ballistic riot shield. Raised, it stops every round that comes at its face (the front ±84°);
//     the rounds glance off and drop to the street (the clients draw that from the shooter's blocked count).
//   Combat shield: a strapped forearm shield. Raised, it stops punches, kicks and melee weapons from the front
//     (±100°); whoever hits it hurts their own hand or foot: a little damage, and a moment they cannot strike.
// Both are owned once bought (kept with the player's progress) and are timed: up for a few seconds, then a recharge
// before they can be raised again. One at a time. Bots (solo play) carry both without buying them.
import type { Player, Result } from './rules.ts';

export const SHIELDS = {
  g: { name: 'Gun shield', cost: 1500, up: 8, cool: 22, arc: 0.1 },
  c: { name: 'Combat shield', cost: 1100, up: 7, cool: 16, arc: -0.17 },
} as const;
export type ShieldKind = keyof typeof SHIELDS;
/** what hitting a raised combat shield costs the attacker: health, and seconds before they can strike again */
export const RECOIL = { dmg: 8, stun: 1.6 };

type Host = { s: { now: number; players: Record<string, Player> }; ev: (k: string, m: string, o?: any) => any; damage: (t: Player, d: number, by: string) => number };
type Sh = { up: number; rd: number; on: '' | ShieldKind };
function st(p: Player): Sh {
  const q = p as any;
  if (!q.shd) q.shd = { up: 0, rd: 0, on: '' };
  return q.shd;
}
export const owns = (p: Player, k: ShieldKind) => !!p.bot || String((p.stats as any).shd || '').includes(k);
/** the shield up right now, if any */
export function shieldUp(A: Host, p: Player): '' | ShieldKind {
  const h = (p as any).shd as Sh | undefined;
  return h && h.on && A.s.now < h.up && p.st === 'ACTIVE' && !p.veh ? h.on : '';
}
/** is (x, z) in front of the raised shield of kind k? */
export function blocks(A: Host, t: Player, k: ShieldKind, x: number, z: number): boolean {
  if (shieldUp(A, t) !== k) return false;
  const dx = x - t.x,
    dz = z - t.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-3 || !Number.isFinite(t.ry)) return true;
  return (Math.sin(t.ry) * dx + Math.cos(t.ry) * dz) / d > SHIELDS[k].arc;
}

/** { t: 'shield', k: 'buy' | 'up' | 'down', w: 'g' | 'c' } */
export function shieldCmd(A: Host, p: Player, k: unknown, w: unknown): Result {
  if (w !== 'g' && w !== 'c') return { ok: false, why: 'Which shield?' };
  const def = SHIELDS[w];
  if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to act.' };
  const h = st(p);
  const now = A.s.now;
  if (k === 'buy') {
    if (p.bot) return { ok: false, why: 'not for bots' };
    if (owns(p, w)) return { ok: false, why: `You own the ${def.name.toLowerCase()} already.` };
    if (p.cash < def.cost) return { ok: false, why: `The ${def.name.toLowerCase()} is $${def.cost}. You have $${p.cash}.` };
    p.cash -= def.cost;
    (p.stats as any).shd = String((p.stats as any).shd || '') + w;
    A.ev('shop', `${def.name} bought. Raise it with ${w === 'g' ? 'Q' : 'Z'} or its button.`, { to: p.id });
    return { ok: true, a: { own: (p.stats as any).shd, cash: p.cash, price: def.cost } };
  }
  if (k === 'down') {
    if (h.on && now < h.up) h.up = now;
    return { ok: true, a: { up: h.up, rd: h.rd, on: '' } };
  }
  if (k !== 'up') return { ok: false, why: 'unknown' };
  if (!owns(p, w)) return { ok: false, why: `You do not have a ${def.name.toLowerCase()}. Stores sell them (Activities).` };
  if (p.veh) return { ok: false, why: 'Get out of the car first.' };
  if (h.on && now < h.up) return { ok: false, why: 'A shield is up already.' };
  if (now < h.rd) return { ok: false, why: `Recharging: ${Math.ceil(h.rd - now)} s.` };
  h.on = w;
  h.up = now + def.up;
  h.rd = now + def.up + def.cool;
  return { ok: true, a: { on: w, up: h.up, rd: h.rd } };
}

/** rules.hit: a strike on a raised combat shield. The target takes nothing; the attacker pays for it. */
export function shieldMelee(A: Host, a: Player, t: Player, k?: string): Result | null {
  if (!blocks(A, t, 'c', a.x, a.z)) return null;
  const now = A.s.now;
  (a as any).stunTo = now + RECOIL.stun;
  a.lastHit = now;
  const got = A.damage(a, RECOIL.dmg, t.id);
  const foot = k === 'k' || k === 's';
  A.ev('ouch', `${a.name} hit ${t.name}'s shield and hurt their ${foot ? 'foot' : 'hand'}.`, { x: a.x, z: a.z, by: a.id, a: { id: a.id, on: t.id, foot } });
  return { ok: true, a: { hp: t.hp, dmg: 0, blk: 1, ouch: Math.round(got) } };
}
/** rules.hit: still hurting from a shield. */
export const stunned = (A: Host, a: Player) => ((a as any).stunTo || 0) > A.s.now;

/** rules.view: what everyone sees (the shield up and its kind), and the owner's own clock and what they own. */
export function shieldView(A: Host, p: Player, own: boolean) {
  const h = (p as any).shd as Sh | undefined;
  const on = shieldUp(A, p);
  const pub: any = on ? { shu: on } : {};
  if (!own) return pub;
  return { ...pub, shd: { own: owns(p, 'g') ? (owns(p, 'c') ? 'gc' : 'g') : owns(p, 'c') ? 'c' : '', up: h ? h.up : 0, rd: h ? h.rd : 0, on } };
}
/** hub.ts: a saved record of the shields owned (only the two letters, once each). */
export function cleanShd(v: unknown): string {
  const s = String(v || '');
  return (s.includes('g') ? 'g' : '') + (s.includes('c') ? 'c' : '');
}
