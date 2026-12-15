// W9: the city looks after its Heroes. A Hero who is broke (cash and bank together under DONATE.broke) can ask the
// people on the street for help. For the next few seconds, while the Hero stays put and nobody is fighting, passers-by
// come up one at a time and press money into their hand. Everything is decided here, by the authority (in the page,
// in Node and in the Cloudflare Durable Object): who may ask, how many people give, how much each gives (more for a
// Hero the city knows, and more when the Heroes hold the city), the daily limits and the cooldown. The page only shows
// people walking up; it never says how much anyone gave. The money is in-game currency, never real money.
import { pay, econ } from './econ.ts';
import { rankOf, xpOf } from './solo.ts';

export const DONATE = {
  broke: 300, // $: cash + bank under this counts as broke
  donors: [3, 7], // people who give, per drive (the authority rolls it)
  gift: [25, 140], // $ one person gives, before the Hero's standing
  gap: [1.1, 1.9], // s between people walking up
  first: 1.4, // s before the first one reaches the Hero
  moveR: 4, // m: walking off ends it
  villainR: 30, // m: nobody comes over with a Destroyer this close
  quiet: 8, // s since the Hero was last hurt
  cool: 600, // s between drives
  perDay: 3, // drives a day
  dayMax: 2000, // $ a Hero can be given in a day
};
type Host = { s: any; rng: () => number; ev(k: string, m: string, o?: any): void };
type R = { ok: boolean; why?: string; a?: any };
const d2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
const between = (A: Host, [a, b]: number[]) => a + A.rng() * (b - a);

/** cash + bank */
export const worth = (A: Host, p: any) => (p.cash || 0) + (econ(A, p).bank || 0);
/** Today's count and total (kept in stats, so they survive a reconnect for accounts). */
export function dnDay(A: Host, p: any) {
  const day = Math.floor(A.s.now / 86400); // the UTC day, as rules.ts dayOf
  const r = p.stats.dnd;
  if (!r || r.day !== day) return { day, n: 0, sum: 0 };
  return { day, n: Math.max(0, Math.floor(Number(r.n) || 0)), sum: Math.max(0, Math.floor(Number(r.sum) || 0)) };
}
/** How much more the city gives a Hero it knows (rank), and while the Heroes hold the city. */
export function standing(A: Host, p: any) {
  const rk = rankOf(xpOf(p.stats));
  const ctl = (A.s.city && A.s.city.control) || 0;
  return 1 + Math.min(0.9, (rk - 1) * 0.1) + Math.max(0, ctl) / 250;
}
function villainNear(A: Host, x: number, z: number) {
  for (const q of Object.values<any>(A.s.players))
    if (q.side === 'v' && q.st === 'ACTIVE' && (q.online || q.bot) && d2(q.x, q.z, x, z) < DONATE.villainR) return q;
  return null;
}
/** Why this Hero cannot ask now ('' if they can). */
export function dnWhy(A: Host, p: any): string {
  const s = A.s;
  if (p.side !== 'h') return 'Only Heroes are helped by the crowd.';
  if (p.st !== 'ACTIVE') return 'You cannot do that now.';
  if (p.veh) return 'Get out of the car first.';
  if (p.dn) return 'People are already coming over.';
  if (worth(A, p) >= DONATE.broke) return `People help Heroes who are broke (under $${DONATE.broke} in cash and bank).`;
  if (s.now - (p.lastHurt || -1e9) < DONATE.quiet) return 'Nobody comes near while you are fighting.';
  const wait = Math.ceil(DONATE.cool - (s.now - (p.dnAt ?? -1e9)));
  if (wait > 0) return `People gave a little while ago. Ask again in ${Math.ceil(wait / 60)} min.`;
  const d = dnDay(A, p);
  if (d.n >= DONATE.perDay || d.sum >= DONATE.dayMax) return 'The city has given you all it can today.';
  if (villainNear(A, p.x, p.z)) return 'Nobody comes over with a Destroyer this close.';
  return '';
}

/** Commands: ask (start), stop. */
export function donateCmd(A: Host, p: any, c: { k?: string }): R {
  if (c.k === 'stop') {
    if (!p.dn) return { ok: false, why: 'Nobody is coming over.' };
    end(A, p, 'stop');
    return { ok: true };
  }
  if (c.k !== 'ask') return { ok: false, why: 'Unknown.' };
  const why = dnWhy(A, p);
  if (why) return { ok: false, why };
  const s = A.s;
  const n = Math.round(between(A, DONATE.donors));
  p.dn = { t0: s.now, x: p.x, z: p.z, n, got: 0, sum: 0, next: s.now + DONATE.first, k: standing(A, p) };
  p.dnAt = s.now;
  const d = dnDay(A, p);
  p.stats.dnd = { day: d.day, n: d.n + 1, sum: d.sum };
  A.ev('donate', `${p.name} asks the street for help.`, { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, by: p.id, a: { st: 'ask' } });
  return { ok: true, a: { n } };
}
function end(A: Host, p: any, st: 'done' | 'stop' | 'scare') {
  const dn = p.dn;
  delete p.dn;
  const m =
    st === 'done'
      ? dn.sum
        ? `${dn.got} ${dn.got === 1 ? 'person' : 'people'} gave ${p.name} $${dn.sum}.`
        : ''
      : st === 'scare'
        ? 'Trouble nearby: the people giving hurry away.'
        : '';
  A.ev('donate', m, { x: dn.x, z: dn.z, by: p.id, a: { st, n: dn.got, sum: dn.sum } });
}
/** Every tick: the next person gives, or it is cut short. */
export function tickDonate(A: Host) {
  const s = A.s;
  for (const p of Object.values<any>(s.players)) {
    const dn = p.dn;
    if (!dn) continue;
    if (p.st !== 'ACTIVE' || p.veh || p.side !== 'h' || d2(p.x, p.z, dn.x, dn.z) > DONATE.moveR) {
      end(A, p, 'stop');
      continue;
    }
    if ((p.lastHurt || -1e9) > dn.t0 || villainNear(A, p.x, p.z)) {
      end(A, p, 'scare');
      continue;
    }
    if (s.now < dn.next) continue;
    const d = dnDay(A, p);
    const room = DONATE.dayMax - d.sum;
    const amt = Math.min(room, Math.round(between(A, DONATE.gift) * dn.k));
    if (amt > 0) {
      pay(A, p, amt, 'c', 'gift', 'Given by a passer-by');
      dn.got++;
      dn.sum += amt;
      p.stats.dnd = { day: d.day, n: d.n, sum: d.sum + amt };
      p.stats.gifted = (p.stats.gifted || 0) + amt;
      A.ev('donate', '', { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, by: p.id, to: p.id, a: { st: 'give', amt, i: dn.got } });
    }
    if (amt <= 0 || dn.got >= dn.n || d.sum + amt >= DONATE.dayMax) {
      p.stats.helped = (p.stats.helped || 0) + 1;
      end(A, p, 'done');
    } else dn.next = s.now + between(A, DONATE.gap);
  }
}
