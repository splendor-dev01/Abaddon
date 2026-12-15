// W8: the Dawnstone, an ancient carved stone that glows when it is raised. Heroes buy one at Wexley & Thorne
// Antiquities (a made-up dealer) and carry it. Raised for RELIC.chant seconds without being knocked down or moving off
// the spot, it restores that part of the city: every storefront and high-rise within RELIC.r metres is mended, every
// fire there goes out, the battle scars fade away, and the Heroes gain ground. The stone is used up.
// The authority decides all of it (in the page, in Node and in the Cloudflare Durable Object): who may buy and raise
// one, how many each carries, when the raising is broken off, and what is restored.
import { PLACES, havocOf, maxHp } from './havoc.ts';
import { scarsOf } from './scars.ts';

export const RELIC = {
  price: 9000,
  max: 1, // carried at once
  chant: 6, // s held up
  moveR: 3, // m: stepping further breaks it off
  r: 220, // m restored round the Hero
  ctrl: 15, // city control to the Heroes
  cool: 300, // s between raisings for one player
};
type Host = { s: any; ev(k: string, m: string, o?: any): void };
type R = { ok: boolean; why?: string; a?: any };
const d2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

/** Bought at the antiquities dealer (stores.ts sells it, this says who may). */
export function relicCanBuy(p: any): string {
  if (p.side !== 'h') return 'Wexley & Thorne only sell the Dawnstone to Heroes.';
  const have = Math.max(0, Math.floor(Number(p.stats.relic) || 0));
  if (have >= RELIC.max) return 'You carry a Dawnstone already.';
  return '';
}

/** Commands: raise (start holding the stone up), lower (stop). */
export function relicCmd(A: Host, p: any, c: { k?: string }): R {
  const s = A.s;
  if (c.k === 'lower') {
    if (!p.relic) return { ok: false, why: 'You are not raising the Dawnstone.' };
    delete p.relic;
    A.ev('relic', '', { x: p.x, z: p.z, by: p.id, a: { st: 'stop' } });
    return { ok: true };
  }
  if (c.k !== 'raise') return { ok: false, why: 'Unknown.' };
  if (p.side !== 'h') return { ok: false, why: 'Only a Hero can raise the Dawnstone.' };
  if (p.st !== 'ACTIVE') return { ok: false, why: 'You cannot do that now.' };
  if (p.veh) return { ok: false, why: 'Get out of the car first.' };
  if (!(Math.floor(Number(p.stats.relic) || 0) > 0)) return { ok: false, why: 'You have no Dawnstone. Wexley & Thorne Antiquities sell them.' };
  if (p.relic) return { ok: false, why: 'You are raising it already.' };
  const wait = Math.ceil(RELIC.cool - (s.now - (p.relicAt ?? -1e9)));
  if (wait > 0) return { ok: false, why: `The stone is still dim. Wait ${wait} s.` };
  p.relic = { t0: s.now, x: p.x, z: p.z };
  A.ev('relic', `${p.name} raises the Dawnstone.`, { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, by: p.id, a: { st: 'raise', t: RELIC.chant, r: RELIC.r } });
  return { ok: true, a: { t: RELIC.chant } };
}

/** Every tick: raisings held, broken off or completed. */
export function tickRelic(A: Host) {
  const s = A.s;
  for (const p of Object.values<any>(s.players)) {
    const rl = p.relic;
    if (!rl) continue;
    if (p.st !== 'ACTIVE' || p.veh || p.side !== 'h' || d2(p.x, p.z, rl.x, rl.z) > RELIC.moveR) {
      delete p.relic;
      A.ev('relic', p.st !== 'ACTIVE' ? `${p.name} was knocked down. The Dawnstone dims.` : 'The Dawnstone dims: hold still while you raise it.', {
        x: rl.x,
        z: rl.z,
        by: p.id,
        a: { st: 'fail' },
      });
      continue;
    }
    if (s.now - rl.t0 < RELIC.chant) continue;
    delete p.relic;
    p.relicAt = s.now;
    p.stats.relic = Math.max(0, Math.floor(Number(p.stats.relic) || 0) - 1);
    p.stats.relics = (p.stats.relics || 0) + 1;
    const n = restore(s, rl.x, rl.z);
    const c = s.city;
    if (c) c.control = Math.min(100, (c.control || 0) + RELIC.ctrl);
    A.ev(
      'relic',
      n.places
        ? `${p.name} raised the Dawnstone. Light rolls across the city: ${n.places} ${n.places === 1 ? 'building' : 'buildings'} restored${n.fires ? `, ${n.fires} ${n.fires === 1 ? 'fire' : 'fires'} out` : ''}.`
        : `${p.name} raised the Dawnstone. Light rolls across the city and the streets are made whole.`,
      { x: Math.round(rl.x * 10) / 10, z: Math.round(rl.z * 10) / 10, by: p.id, a: { st: 'done', r: RELIC.r, n: n.places, f: n.fires, sc: n.scars } },
    );
  }
}

/** Mend everything within RELIC.r of (x, z): storefronts and high-rises, fires, battle scars. */
export function restore(s: any, x: number, z: number) {
  const h = havocOf(s);
  let places = 0,
    fires = 0,
    scars = 0;
  for (const q of PLACES) {
    if (d2(q.x, q.z, x, z) > RELIC.r) continue;
    const st = h.sites[q.id];
    if (!st || st.st === 'ok') continue;
    if (st.st === 'fire') fires++;
    places++;
    h.sites[q.id] = { hp: maxHp(q), st: 'ok', t: s.now };
  }
  // fire engines on their way to a fire that is out go home
  for (const e of Object.values<any>(h.engines)) {
    const q = PLACES.find((o) => o.id === e.site);
    if (q && h.sites[q.id].st !== 'fire' && e.st !== 'back') e.st = 'back';
  }
  const sc = scarsOf(s);
  for (const k of Object.keys(sc))
    if (d2(sc[k].x, sc[k].z, x, z) <= RELIC.r) {
      delete sc[k];
      scars++;
    }
  return { places, fires, scars };
}
